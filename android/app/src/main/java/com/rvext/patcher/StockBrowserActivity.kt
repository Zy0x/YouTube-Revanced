package com.rvext.patcher

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Message
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.URLUtil
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.Call
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.asRequestBody
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.TimeUnit

/**
 * Visible, user-controlled in-app browser for downloading stock APKs directly
 * from upstream websites that require interactive browser verification.
 *
 * Strictly exposes zero JavascriptInterface bridges to external pages, enforces
 * HTTPS-only navigation, streams downloads into app cacheDir (never cluttering
 * public Downloads/), and validates files through the local daemon before returning.
 */
class StockBrowserActivity : AppCompatActivity() {

    companion object {
        const val EXTRA_URL = "extra_url"
        const val EXTRA_PACKAGE_NAME = "extra_package_name"
        const val EXTRA_TARGET_VERSION = "extra_target_version"
        const val EXTRA_DAEMON_BASE_URL = "extra_daemon_base_url"
        const val EXTRA_RESULT_JSON = "extra_result_json"

        private const val MAX_DOWNLOAD_BYTES = 1_500_000_000L // 1.5 GB cap
        private val SUPPORTED_EXTS = setOf("apk", "xapk", "apkm", "apks")
    }

    private lateinit var webView: WebView
    private lateinit var pageProgress: ProgressBar
    private lateinit var titleText: TextView
    private lateinit var subtitleText: TextView
    private lateinit var backBtn: Button
    private lateinit var downloadBar: LinearLayout
    private lateinit var downloadStatus: TextView
    private lateinit var downloadProgress: ProgressBar
    private lateinit var downloadActionBtn: Button

    private var targetPackage: String = ""
    private var targetVersion: String = ""
    private var daemonBaseUrl: String = "http://127.0.0.1:8088"
    private var currentDownloadJob: Job? = null
    private var activeCall: Call? = null
    private var activeTempFile: File? = null

    private val httpClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(120, TimeUnit.SECONDS)
        .writeTimeout(60, TimeUnit.SECONDS)
        .callTimeout(10, TimeUnit.MINUTES)
        .followRedirects(true)
        .followSslRedirects(true)
        .build()

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val initialUrl = intent.getStringExtra(EXTRA_URL)?.trim().orEmpty()
        targetPackage = intent.getStringExtra(EXTRA_PACKAGE_NAME)?.trim().orEmpty()
        targetVersion = intent.getStringExtra(EXTRA_TARGET_VERSION)?.trim().orEmpty()
        daemonBaseUrl = intent.getStringExtra(EXTRA_DAEMON_BASE_URL)?.trim().takeUnless { it.isNullOrEmpty() }
            ?: "http://127.0.0.1:8088"

        if (!isSafeHttpsUrl(initialUrl)) {
            Toast.makeText(this, "Only HTTPS URLs are supported.", Toast.LENGTH_SHORT).show()
            finish()
            return
        }

        buildLayout()
        configureWebView()

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    cancelActiveDownload()
                    setResult(RESULT_CANCELED)
                    finish()
                }
            }
        })

        webView.loadUrl(initialUrl)
    }

    private fun isSafeHttpsUrl(url: String): Boolean {
        return try {
            val uri = Uri.parse(url)
            uri.scheme.equals("https", ignoreCase = true) && !uri.host.isNullOrBlank()
        } catch (_: Exception) {
            false
        }
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private fun buildLayout() {
        val bg = Color.parseColor("#151412")
        val surface = Color.parseColor("#1d1c19")
        val line = Color.parseColor("#34302b")
        val ink = Color.parseColor("#f0eee9")
        val ink2 = Color.parseColor("#c2bdb4")
        val accent = Color.parseColor("#f07866")

        window.statusBarColor = surface
        window.navigationBarColor = surface

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(bg)
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        val toolbar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(surface)
            setPadding(dp(4), dp(4), dp(4), dp(4))
        }

        fun toolbarButton(label: String, desc: String, onClick: () -> Unit): Button {
            return Button(this).apply {
                text = label
                contentDescription = desc
                setTextColor(ink)
                textSize = 18f
                minWidth = dp(48)
                minHeight = dp(48)
                minimumWidth = dp(48)
                minimumHeight = dp(48)
                setPadding(dp(6), 0, dp(6), 0)
                background = null
                setOnClickListener { onClick() }
            }
        }

        val closeBtn = toolbarButton("×", "Close browser") {
            cancelActiveDownload()
            setResult(RESULT_CANCELED)
            finish()
        }
        backBtn = toolbarButton("←", "Back") {
            if (webView.canGoBack()) webView.goBack()
        }.apply {
            alpha = 0.4f
            isEnabled = false
        }

        val titleWrap = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(6), 0, dp(6), 0)
        }
        titleText = TextView(this).apply {
            text = "Browser"
            setTextColor(ink)
            textSize = 14f
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }
        val subtitleLabel = when {
            targetVersion.isNotEmpty() -> "Tap Download for v$targetVersion"
            targetPackage.isNotEmpty() -> targetPackage
            else -> "Tap Download to capture APK"
        }
        subtitleText = TextView(this).apply {
            text = subtitleLabel
            setTextColor(ink2)
            textSize = 11.5f
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }
        titleWrap.addView(titleText)
        titleWrap.addView(subtitleText)

        val reloadBtn = toolbarButton("↻", "Reload page") {
            webView.reload()
        }
        val externalBtn = toolbarButton("↗", "Open in external browser") {
            val url = webView.url ?: intent.getStringExtra(EXTRA_URL) ?: return@toolbarButton
            if (isSafeHttpsUrl(url)) {
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    })
                } catch (e: Exception) {
                    Toast.makeText(this, "Failed to open browser: ${e.message}", Toast.LENGTH_SHORT).show()
                }
            }
        }

        toolbar.addView(closeBtn, LinearLayout.LayoutParams(dp(48), dp(48)))
        toolbar.addView(backBtn, LinearLayout.LayoutParams(dp(48), dp(48)))
        toolbar.addView(titleWrap, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        toolbar.addView(reloadBtn, LinearLayout.LayoutParams(dp(48), dp(48)))
        toolbar.addView(externalBtn, LinearLayout.LayoutParams(dp(48), dp(48)))

        val divider = View(this).apply { setBackgroundColor(line) }

        pageProgress = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100
            progress = 0
            visibility = View.GONE
            progressTintList = android.content.res.ColorStateList.valueOf(accent)
        }

        val webContainer = FrameLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
        }
        webView = WebView(this).apply {
            setBackgroundColor(Color.WHITE)
        }
        webContainer.addView(
            webView,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )

        downloadBar = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(surface)
            setPadding(dp(14), dp(12), dp(14), dp(12))
            visibility = View.GONE
        }
        val dlRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        downloadStatus = TextView(this).apply {
            text = ""
            setTextColor(ink)
            textSize = 13f
            maxLines = 3
            ellipsize = TextUtils.TruncateAt.END
        }
        downloadActionBtn = Button(this).apply {
            text = "Cancel"
            setTextColor(accent)
            textSize = 12.5f
            isAllCaps = false
            minWidth = dp(48)
            minHeight = dp(44)
            background = null
            setOnClickListener {
                if (currentDownloadJob?.isActive == true) {
                    cancelActiveDownload()
                    downloadBar.visibility = View.GONE
                } else {
                    downloadBar.visibility = View.GONE
                }
            }
        }
        dlRow.addView(downloadStatus, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        dlRow.addView(downloadActionBtn, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(44)))

        downloadProgress = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100
            progress = 0
            progressTintList = android.content.res.ColorStateList.valueOf(accent)
        }
        downloadBar.addView(dlRow)
        downloadBar.addView(
            downloadProgress,
            LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(4)).apply {
                topMargin = dp(8)
            }
        )

        root.addView(toolbar)
        root.addView(divider, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1)))
        root.addView(pageProgress, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(3)))
        root.addView(webContainer)
        root.addView(downloadBar)

        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }

        setContentView(root)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
        val settings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.allowFileAccess = false
        settings.allowContentAccess = false
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        settings.setSupportMultipleWindows(true)
        settings.javaScriptCanOpenWindowsAutomatically = true
        settings.setSupportZoom(true)
        settings.builtInZoomControls = true
        settings.displayZoomControls = false
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            settings.safeBrowsingEnabled = true
        }

        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(webView, true)

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val uri = request?.url ?: return true
                return !uri.scheme.equals("https", ignoreCase = true)
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                val host = try { Uri.parse(url).host.orEmpty() } catch (_: Exception) { "" }
                titleText.text = view?.title?.takeIf { it.isNotBlank() } ?: host.ifEmpty { "Browser" }
                val canBack = view?.canGoBack() == true
                backBtn.isEnabled = canBack
                backBtn.alpha = if (canBack) 1f else 0.4f
                pageProgress.visibility = View.GONE
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                if (newProgress in 1..99) {
                    pageProgress.visibility = View.VISIBLE
                    pageProgress.progress = newProgress
                } else {
                    pageProgress.visibility = View.GONE
                }
            }

            override fun onReceivedTitle(view: WebView?, title: String?) {
                if (!title.isNullOrBlank()) titleText.text = title
            }

            override fun onCreateWindow(
                view: WebView?,
                isDialog: Boolean,
                isUserGesture: Boolean,
                resultMsg: Message?
            ): Boolean {
                val targetWebView = WebView(this@StockBrowserActivity)
                targetWebView.webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(wv: WebView?, req: WebResourceRequest?): Boolean {
                        val uri = req?.url
                        if (uri != null && uri.scheme.equals("https", ignoreCase = true)) {
                            webView.loadUrl(uri.toString())
                        }
                        wv?.post { try { wv.destroy() } catch (_: Exception) {} }
                        return true
                    }
                }
                val transport = resultMsg?.obj as? WebView.WebViewTransport ?: return false
                transport.webView = targetWebView
                resultMsg.sendToTarget()
                return true
            }
        }

        webView.setDownloadListener { url, userAgent, contentDisposition, mimetype, contentLength ->
            if (!isSafeHttpsUrl(url)) {
                Toast.makeText(this, "Blocked non-HTTPS download URL.", Toast.LENGTH_SHORT).show()
                return@setDownloadListener
            }
            val guessed = URLUtil.guessFileName(url, contentDisposition, mimetype)
                .replace(Regex("""[\\/:*?"<>|\r\n]+"""), "_")
                .take(120)
                .ifBlank { "stock.apk" }
            val ext = guessed.substringAfterLast('.', "").lowercase()
            val mimeLower = mimetype.orEmpty().lowercase()
            val looksLikeApk = ext in SUPPORTED_EXTS ||
                mimeLower.contains("android.package-archive") ||
                mimeLower.contains("apkm") ||
                mimeLower.contains("xapk") ||
                mimeLower.contains("zip") ||
                mimeLower.contains("octet-stream")
            if (!looksLikeApk) {
                showDownloadError("Unsupported file type: $guessed ($mimeLower). Pick an APK, XAPK, APKM, or APKS.")
                return@setDownloadListener
            }
            val referer = webView.url?.takeIf { isSafeHttpsUrl(it) }
            val cookies = CookieManager.getInstance().getCookie(url)
            startDownloadAndVerify(url, guessed, ext.takeIf { it in SUPPORTED_EXTS } ?: "apk", userAgent, referer, cookies, contentLength)
        }
    }

    private fun startDownloadAndVerify(
        url: String,
        displayName: String,
        ext: String,
        userAgent: String?,
        referer: String?,
        cookies: String?,
        expectedLength: Long
    ) {
        cancelActiveDownload()
        downloadBar.visibility = View.VISIBLE
        downloadActionBtn.text = "Cancel"
        downloadProgress.isIndeterminate = expectedLength <= 0
        downloadProgress.progress = 0
        downloadStatus.text = "Downloading $displayName…"

        currentDownloadJob = lifecycleScope.launch(Dispatchers.IO) {
            val tempFile = File(cacheDir, "browser-stock-${System.currentTimeMillis()}.$ext")
            activeTempFile = tempFile
            try {
                val reqBuilder = Request.Builder().url(url)
                if (!userAgent.isNullOrBlank()) reqBuilder.header("User-Agent", userAgent)
                if (!referer.isNullOrBlank()) reqBuilder.header("Referer", referer)
                if (!cookies.isNullOrBlank()) reqBuilder.header("Cookie", cookies)

                val call = httpClient.newCall(reqBuilder.build())
                activeCall = call
                call.execute().use { res ->
                    if (!res.isSuccessful) {
                        throw IllegalStateException("Server returned HTTP ${res.code}. Complete any verification in the page and tap Download again.")
                    }
                    val body = res.body ?: throw IllegalStateException("Empty download response.")
                    val total = if (body.contentLength() > 0) body.contentLength() else expectedLength
                    if (total > MAX_DOWNLOAD_BYTES) {
                        throw IllegalStateException("File is larger than the 1.5 GB safety limit.")
                    }

                    var written = 0L
                    var lastUiUpdate = 0L
                    FileOutputStream(tempFile).use { out ->
                        body.byteStream().use { input ->
                            val buf = ByteArray(64 * 1024)
                            while (true) {
                                if (!isActive) throw java.util.concurrent.CancellationException("Cancelled")
                                val read = input.read(buf)
                                if (read < 0) break
                                written += read
                                if (written > MAX_DOWNLOAD_BYTES) {
                                    throw IllegalStateException("File exceeded the 1.5 GB safety limit.")
                                }
                                out.write(buf, 0, read)
                                val now = System.currentTimeMillis()
                                if (now - lastUiUpdate >= 200L || (total > 0 && written >= total)) {
                                    lastUiUpdate = now
                                    withContext(Dispatchers.Main) {
                                        if (total > 0) {
                                            val pct = ((written * 100L) / total).toInt().coerceIn(0, 100)
                                            downloadProgress.isIndeterminate = false
                                            downloadProgress.progress = pct
                                            downloadStatus.text = "Downloading $displayName · $pct% (${formatMb(written)} / ${formatMb(total)})"
                                        } else {
                                            downloadProgress.isIndeterminate = true
                                            downloadStatus.text = "Downloading $displayName · ${formatMb(written)}"
                                        }
                                    }
                                }
                            }
                        }
                    }
                    if (written <= 0L) throw IllegalStateException("Downloaded file is empty.")
                }

                withContext(Dispatchers.Main) {
                    downloadProgress.isIndeterminate = true
                    downloadStatus.text = "Verifying clean stock APK…"
                }

                val tokenFile = File(filesDir, ".daemon_token")
                val token = if (tokenFile.isFile) tokenFile.readText().trim() else ""
                if (token.isEmpty()) throw IllegalStateException("Local helper session not ready.")

                val mediaType = when (ext) {
                    "apk" -> "application/vnd.android.package-archive"
                    else -> "application/octet-stream"
                }.toMediaTypeOrNull()

                val multipart = MultipartBody.Builder()
                    .setType(MultipartBody.FORM)
                    .addFormDataPart("kind", "custom")
                    .addFormDataPart("packageName", targetPackage)
                    .addFormDataPart("targetVersion", targetVersion)
                    .addFormDataPart("file", displayName, tempFile.asRequestBody(mediaType))
                    .build()

                val importReq = Request.Builder()
                    .url("$daemonBaseUrl/api/v1/downloads/import-apk")
                    .header("x-rvx-token", token)
                    .post(multipart)
                    .build()

                val importCall = httpClient.newCall(importReq)
                activeCall = importCall
                val responseJson = importCall.execute().use { res ->
                    val raw = res.body?.string().orEmpty()
                    val json = try { JSONObject(raw) } catch (_: Exception) { JSONObject() }
                    if (!res.isSuccessful) {
                        val errMsg = json.optString("error").ifBlank { "HTTP ${res.code}" }
                        throw IllegalStateException(errMsg)
                    }
                    json.put("displayName", displayName)
                }

                withContext(Dispatchers.Main) {
                    val data = Intent().putExtra(EXTRA_RESULT_JSON, responseJson.toString())
                    setResult(RESULT_OK, data)
                    finish()
                }
            } catch (_: java.util.concurrent.CancellationException) {
                // Handled silently on cancel
            } catch (e: Exception) {
                withContext(Dispatchers.Main) {
                    showDownloadError(e.message ?: "Download failed.")
                }
            } finally {
                activeCall = null
                try { tempFile.delete() } catch (_: Exception) {}
                if (activeTempFile == tempFile) activeTempFile = null
            }
        }
    }

    private fun showDownloadError(message: String) {
        downloadBar.visibility = View.VISIBLE
        downloadProgress.isIndeterminate = false
        downloadProgress.progress = 0
        downloadStatus.text = message
        downloadActionBtn.text = "Dismiss"
    }

    private fun formatMb(bytes: Long): String {
        val mb = bytes / (1024.0 * 1024.0)
        return String.format(java.util.Locale.US, "%.1f MB", mb)
    }

    private fun cancelActiveDownload() {
        try { activeCall?.cancel() } catch (_: Exception) {}
        activeCall = null
        currentDownloadJob?.cancel()
        currentDownloadJob = null
        try { activeTempFile?.delete() } catch (_: Exception) {}
        activeTempFile = null
    }

    override fun onDestroy() {
        cancelActiveDownload()
        if (::webView.isInitialized) {
            try {
                webView.stopLoading()
                (webView.parent as? ViewGroup)?.removeView(webView)
                webView.destroy()
            } catch (_: Exception) {}
        }
        super.onDestroy()
    }
}
