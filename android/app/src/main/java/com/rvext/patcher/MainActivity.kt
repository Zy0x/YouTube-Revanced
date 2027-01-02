package com.rvext.patcher

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.asRequestBody
import java.io.FileOutputStream
import java.util.concurrent.TimeUnit
import android.view.View
import android.view.Gravity
import android.view.animation.PathInterpolator
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.LinearLayout
import android.widget.ImageView
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import android.graphics.Typeface
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.FileProvider
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import org.json.JSONObject
import rikka.shizuku.Shizuku

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var loadingContainer: LinearLayout
    private lateinit var loadingText: TextView
    private lateinit var progressBar: ProgressBar
    private lateinit var retryButton: android.widget.Button
    private lateinit var daemonManager: DaemonManager

    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var lastBackPressTime: Long = 0L
    private var pendingDirectoryRequest: Pair<String, String>? = null
    private var pendingReinstallAfterUninstall: Triple<String, String, Long>? = null
    private var splashBrandAnimationFinished = false
    private var firstWebPageReady = false
    private var awaitingStoragePermission = false
    private var lastKnownStoragePermission = false
    @Volatile private var pendingSharedStockResultJson: String? = null
    private val sharedImportClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(120, TimeUnit.SECONDS)
        .writeTimeout(120, TimeUnit.SECONDS)
        .build()

    private val stockBrowserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode != RESULT_OK) return@registerForActivityResult
        val filePath = result.data?.getStringExtra(StockBrowserActivity.EXTRA_DOWNLOADED_FILE_PATH)
        if (!filePath.isNullOrBlank()) {
            val displayName = result.data?.getStringExtra(StockBrowserActivity.EXTRA_DISPLAY_NAME).orEmpty().ifBlank { "stock.apk" }
            val pkg = result.data?.getStringExtra(StockBrowserActivity.EXTRA_PACKAGE_NAME).orEmpty()
            val ver = result.data?.getStringExtra(StockBrowserActivity.EXTRA_TARGET_VERSION).orEmpty()
            importLocalTempStockFile(File(filePath), displayName, pkg, ver, isShared = false)
            return@registerForActivityResult
        }
        val raw = result.data?.getStringExtra(StockBrowserActivity.EXTRA_RESULT_JSON) ?: return@registerForActivityResult
        if (::webView.isInitialized && firstWebPageReady) {
            webView.evaluateJavascript("window.rvxOnNativeStockImported?.($raw);", null)
        } else {
            pendingSharedStockResultJson = raw
        }
    }

    private fun importLocalTempStockFile(
        tempFile: File,
        displayName: String,
        expectedPkg: String,
        expectedVer: String,
        isShared: Boolean
    ) {
        if (!isShared) {
            Toast.makeText(this, "Verifying downloaded stock APK…", Toast.LENGTH_SHORT).show()
        }
        lifecycleScope.launch(Dispatchers.IO) {
            try {
                if (!tempFile.isFile || tempFile.length() <= 0L) {
                    throw IllegalStateException("Downloaded APK file is missing or empty.")
                }
                if (!daemonManager.isDaemonAlive()) {
                    val started = daemonManager.startDaemon()
                    if (!started) {
                        throw IllegalStateException("Local helper could not restart to verify the APK.")
                    }
                }
                val tokenFile = File(filesDir, ".daemon_token")
                val token = if (tokenFile.isFile) tokenFile.readText().trim() else ""
                if (token.isEmpty()) throw IllegalStateException("Local helper session not ready.")

                val ext = displayName.substringAfterLast('.', "").lowercase()
                val mediaType = (if (ext == "apk") "application/vnd.android.package-archive" else "application/octet-stream").toMediaTypeOrNull()
                val multipart = MultipartBody.Builder()
                    .setType(MultipartBody.FORM)
                    .addFormDataPart("kind", "custom")
                    .apply {
                        if (expectedPkg.isNotBlank()) addFormDataPart("packageName", expectedPkg)
                        if (expectedVer.isNotBlank()) addFormDataPart("targetVersion", expectedVer)
                    }
                    .addFormDataPart("file", displayName, tempFile.asRequestBody(mediaType))
                    .build()

                val req = Request.Builder()
                    .url("${daemonManager.baseUrl}/api/v1/downloads/import-apk")
                    .header("x-rvx-token", token)
                    .post(multipart)
                    .build()
                val resultJson = sharedImportClient.newCall(req).execute().use { res ->
                    val raw = res.body?.string().orEmpty()
                    val json = try { JSONObject(raw) } catch (_: Exception) { JSONObject() }
                    if (!res.isSuccessful) {
                        throw IllegalStateException(json.optString("error").ifBlank { "HTTP ${res.code}" })
                    }
                    json.put("displayName", displayName)
                    if (isShared) json.put("shared", true)
                    json
                }
                deliverStockImportResult(resultJson.toString(), isShared)
            } catch (e: Exception) {
                val errJson = JSONObject()
                    .put("error", e.message ?: "Failed to verify stock APK.")
                    .put("displayName", displayName)
                    .apply { if (isShared) put("shared", true) }
                    .toString()
                deliverStockImportResult(errJson, isShared)
            } finally {
                try { tempFile.delete() } catch (_: Exception) {}
            }
        }
    }

    private fun deliverStockImportResult(json: String, isShared: Boolean) {
        val fn = if (isShared) "rvxOnNativeStockShared" else "rvxOnNativeStockImported"
        runOnUiThread {
            if (::webView.isInitialized && firstWebPageReady) {
                webView.evaluateJavascript("window.$fn?.($json);", null)
            } else {
                pendingSharedStockResultJson = json
            }
        }
    }

    private val shizukuPermissionListener = Shizuku.OnRequestPermissionResultListener { requestCode, grantResult ->
        if (requestCode != InstallCapabilities.SHIZUKU_PERMISSION_REQUEST_CODE) return@OnRequestPermissionResultListener
        val granted = grantResult == android.content.pm.PackageManager.PERMISSION_GRANTED
        runOnUiThread {
            if (::webView.isInitialized) {
                val payload = JSONObject()
                    .put("granted", granted)
                    .put("capabilities", InstallCapabilities.collect(this, daemonManager.hasVerifiedRootAccess, ""))
                webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('rvx:shizuku_permission', { detail: $payload }));", null)
            }
        }
    }

    private fun hideSplashWhenReady() {
        if (!splashBrandAnimationFinished || !firstWebPageReady || loadingContainer.visibility != View.VISIBLE) return
        webView.animate().alpha(1f).setDuration(180L).start()
        loadingContainer.animate()
            .alpha(0f)
            .setDuration(180L)
            .withEndAction {
                loadingContainer.visibility = View.GONE
                loadingContainer.alpha = 1f
            }
            .start()
    }

    private fun sendDirectoryResult(requestId: String, result: JSONObject) {
        result.put("requestId", requestId)
        webView.evaluateJavascript("window.rvxStorageDirectoryResult?.($result)", null)
    }

    private fun deviceDirectoryPath(uri: Uri): String {
        require(uri.authority == "com.android.externalstorage.documents") {
            "Choose a folder on device storage. Cloud folders cannot be used by the build engine."
        }
        val documentId = DocumentsContract.getTreeDocumentId(uri)
        val volume = documentId.substringBefore(':')
        val relative = documentId.substringAfter(':', "")
        val root = if (volume.equals("primary", true)) {
            android.os.Environment.getExternalStorageDirectory()
        } else {
            require(volume.matches(Regex("[A-Za-z0-9-]+"))) { "Unrecognized storage volume." }
            File("/storage", volume)
        }.canonicalFile
        val directory = File(root, relative).canonicalFile
        require(directory == root || directory.path.startsWith(root.path + File.separator)) {
            "Folder path is outside the storage volume."
        }
        return directory.path
    }

    private val directoryPickerLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val pending = pendingDirectoryRequest ?: return@registerForActivityResult
        pendingDirectoryRequest = null
        val uri = result.data?.data
        if (result.resultCode != RESULT_OK || uri == null) {
            sendDirectoryResult(pending.second, JSONObject().put("cancelled", true))
            return@registerForActivityResult
        }
        try {
            val path = deviceDirectoryPath(uri)
            val granted = (result.data?.flags ?: 0) and
                (Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
            contentResolver.takePersistableUriPermission(uri, granted)
            getSharedPreferences("storage-picker", MODE_PRIVATE).edit().putString(pending.first, uri.toString()).apply()
            sendDirectoryResult(pending.second, JSONObject().put("path", path).put("uri", uri.toString()))
        } catch (error: Exception) {
            sendDirectoryResult(pending.second, JSONObject().put("error", error.message ?: "Folder cannot be used."))
        }
    }

    private val filePickerLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (filePathCallback != null) {
            val uriResult = WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
            filePathCallback?.onReceiveValue(uriResult)
            filePathCallback = null
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        daemonManager = DaemonManager(this)
        lastKnownStoragePermission = hasStoragePermissionNow()
        try {
            Shizuku.addRequestPermissionResultListener(shizukuPermissionListener)
        } catch (_: Throwable) {}

        setupLayout()
        setupWebView()
        setupBackHandler()
        // Remove stale browser/share temp files left behind by prior interrupted runs.
        lifecycleScope.launch(Dispatchers.IO) {
            val cutoff = System.currentTimeMillis() - 3_600_000L
            cacheDir.listFiles()?.forEach { f ->
                if ((f.name.startsWith("browser-stock-") || f.name.startsWith("shared-stock-")) && f.lastModified() < cutoff) {
                    try { f.delete() } catch (_: Exception) {}
                }
            }
        }
        handleIncomingStockIntent(intent)
        bootDaemonWithRetry()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingStockIntent(intent)
    }

    private fun handleIncomingStockIntent(incoming: Intent?) {
        if (incoming == null) return
        val uri: Uri = when (incoming.action) {
            Intent.ACTION_VIEW -> incoming.data
            Intent.ACTION_SEND -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                incoming.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
            } else {
                @Suppress("DEPRECATION")
                incoming.getParcelableExtra(Intent.EXTRA_STREAM)
            }
            else -> null
        } ?: return
        val scheme = uri.scheme?.lowercase().orEmpty()
        if (scheme != "content" && scheme != "file") return
        if (scheme == "file") {
            val filePath = uri.path ?: return
            val f = try { File(filePath).canonicalFile } catch (_: Exception) { return }
            if (!f.isFile || !isAllowedUserPath(f)) return
        }

        lifecycleScope.launch(Dispatchers.IO) {
            val displayName = resolveDisplayName(uri)
            val ext = displayName.substringAfterLast('.', "").lowercase()
                .takeIf { it in setOf("apk", "xapk", "apkm", "apks") } ?: "apk"
            val tempFile = File(cacheDir, "shared-stock-${System.currentTimeMillis()}.$ext")
            try {
                contentResolver.openInputStream(uri)?.use { input ->
                    FileOutputStream(tempFile).use { out ->
                        val buf = ByteArray(64 * 1024)
                        var written = 0L
                        while (true) {
                            val r = input.read(buf)
                            if (r < 0) break
                            written += r
                            if (written > 1_500_000_000L) {
                                throw IllegalStateException("Shared file exceeds the 1.5 GB safety limit.")
                            }
                            out.write(buf, 0, r)
                        }
                        if (written <= 0L) throw IllegalStateException("Shared file is empty.")
                    }
                } ?: throw IllegalStateException("Could not open shared file.")

                // Wait briefly for daemon boot on cold start.
                var attempts = 0
                while (!daemonManager.isDaemonAlive() && attempts < 30) {
                    kotlinx.coroutines.delay(400)
                    attempts++
                }
                val tokenFile = File(filesDir, ".daemon_token")
                val token = if (tokenFile.isFile) tokenFile.readText().trim() else ""
                if (token.isEmpty()) throw IllegalStateException("Local helper session not ready.")

                val mediaType = (if (ext == "apk") "application/vnd.android.package-archive" else "application/octet-stream").toMediaTypeOrNull()
                val body = MultipartBody.Builder()
                    .setType(MultipartBody.FORM)
                    .addFormDataPart("kind", "custom")
                    .addFormDataPart("file", displayName, tempFile.asRequestBody(mediaType))
                    .build()
                val req = Request.Builder()
                    .url("${daemonManager.baseUrl}/api/v1/downloads/import-apk")
                    .header("x-rvx-token", token)
                    .post(body)
                    .build()
                val resultJson = sharedImportClient.newCall(req).execute().use { res ->
                    val raw = res.body?.string().orEmpty()
                    val json = try { JSONObject(raw) } catch (_: Exception) { JSONObject() }
                    if (!res.isSuccessful) {
                        throw IllegalStateException(json.optString("error").ifBlank { "HTTP ${res.code}" })
                    }
                    json.put("displayName", displayName).put("shared", true)
                }
                deliverSharedStockResult(resultJson.toString())
            } catch (e: Exception) {
                val errJson = JSONObject()
                    .put("error", e.message ?: "Failed to import shared APK.")
                    .put("displayName", displayName)
                    .put("shared", true)
                    .toString()
                deliverSharedStockResult(errJson)
            } finally {
                try { tempFile.delete() } catch (_: Exception) {}
            }
        }
    }

    private fun resolveDisplayName(uri: Uri): String {
        if (uri.scheme == "content") {
            try {
                contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
                    if (cursor.moveToFirst()) {
                        val name = cursor.getString(0)
                        if (!name.isNullOrBlank()) {
                            return name.replace(Regex("""[\\/:*?"<>|\r\n]+"""), "_").take(120)
                        }
                    }
                }
            } catch (_: Exception) {}
        }
        return (uri.lastPathSegment ?: "shared.apk")
            .substringAfterLast('/')
            .replace(Regex("""[\\/:*?"<>|\r\n]+"""), "_")
            .take(120)
            .ifBlank { "shared.apk" }
    }

    private fun deliverSharedStockResult(json: String) {
        runOnUiThread {
            if (::webView.isInitialized && firstWebPageReady) {
                webView.evaluateJavascript("window.rvxOnNativeStockShared?.($json);", null)
            } else {
                pendingSharedStockResultJson = json
            }
        }
    }

    private fun bootDaemonWithRetry() {
        lifecycleScope.launch {
            retryButton.visibility = View.GONE
            progressBar.visibility = View.VISIBLE
            loadingText.text = getString(R.string.daemon_starting)
            val ready = daemonManager.startDaemon()
            if (ready) {
                webView.visibility = View.VISIBLE
                webView.loadUrl(daemonManager.baseUrl)
            } else {
                loadingText.text = getString(R.string.daemon_failed)
                progressBar.visibility = View.GONE
                retryButton.visibility = View.VISIBLE
            }
        }
    }

    override fun onConfigurationChanged(newConfig: android.content.res.Configuration) {
        super.onConfigurationChanged(newConfig)
        if (::webView.isInitialized) {
            webView.post {
                webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('rvx:viewport_changed'));", null)
            }
        }
    }

    private fun setupLayout() {
        val uiPrefs = getSharedPreferences("ui-prefs", MODE_PRIVATE)
        val savedThemeColor = uiPrefs.getString("surface_color", null)
        val initialBg = try {
            if (savedThemeColor != null && savedThemeColor.matches(Regex("^#[0-9A-Fa-f]{6}$"))) {
                Color.parseColor(savedThemeColor)
            } else {
                getColor(R.color.background_dark)
            }
        } catch (_: Exception) {
            getColor(R.color.background_dark)
        }
        val initialLightBg = (Color.red(initialBg) * 0.299 + Color.green(initialBg) * 0.587 + Color.blue(initialBg) * 0.114) > 150
        val splashInk = if (initialLightBg) Color.parseColor("#211D19") else getColor(R.color.white)
        val splashSubInk = if (initialLightBg) Color.parseColor("#5C534A") else getColor(R.color.on_surface_variant)
        window.statusBarColor = initialBg
        window.navigationBarColor = initialBg

        val root = android.widget.FrameLayout(this).apply {
            setBackgroundColor(initialBg)
        }

        webView = WebView(this).apply {
            visibility = View.GONE
            alpha = 0f
            setBackgroundColor(initialBg)
        }
        root.addView(webView, android.widget.FrameLayout.LayoutParams.MATCH_PARENT, android.widget.FrameLayout.LayoutParams.MATCH_PARENT)

        loadingContainer = android.widget.LinearLayout(this).apply {
            orientation = android.widget.LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(dp(32), dp(24), dp(32), dp(24))
            setBackgroundColor(initialBg)
        }

        val splashContent = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
        }

        val appIcon = ImageView(this).apply {
            setImageResource(R.mipmap.ic_launcher)
            contentDescription = null
            scaleType = ImageView.ScaleType.FIT_CENTER
        }
        splashContent.addView(appIcon, LinearLayout.LayoutParams(dp(64), dp(64)).apply {
            bottomMargin = dp(18)
        })

        fun brandText(value: String) = TextView(this).apply {
            text = value
            setTextColor(splashInk)
            textSize = 19f
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }

        val brandTitle = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            contentDescription = getString(R.string.app_name)
        }
        val brandRv = brandText("RV")
        val brandExt = brandText("ext")
        val brandPatcher = brandText(" Patcher")
        brandTitle.addView(brandRv)
        brandTitle.addView(brandExt)
        brandTitle.addView(brandPatcher)

        // Keep the opening wordmark readable as "RV Patcher". The three
        // TextViews already reserve the final "ext" slot, so split that slot
        // evenly between RV and Patcher until the reveal begins.
        val extWidth = brandExt.paint.measureText("ext")
        brandRv.translationX = extWidth / 2f
        brandExt.alpha = 0f
        brandExt.translationY = dp(3).toFloat()
        brandPatcher.translationX = -extWidth / 2f

        splashContent.addView(brandTitle, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ))
        brandTitle.postDelayed({
            if (loadingContainer.visibility != View.VISIBLE) return@postDelayed
            val motion = PathInterpolator(.2f, 0f, 0f, 1f)
            brandRv.animate().translationX(0f).setDuration(320L).setInterpolator(motion).start()
            brandPatcher.animate().translationX(0f).setDuration(320L).setInterpolator(motion).start()
            brandExt.animate()
                .translationY(0f)
                .alpha(1f)
                .setDuration(320L)
                .setInterpolator(motion)
                .withEndAction {
                    splashBrandAnimationFinished = true
                    hideSplashWhenReady()
                }
                .start()
        }, 120L)

        loadingText = TextView(this).apply {
            text = getString(R.string.daemon_starting)
            setTextColor(splashSubInk)
            textSize = 13f
            setPadding(0, dp(6), 0, 0)
            gravity = Gravity.CENTER
            maxWidth = dp(280)
        }
        splashContent.addView(loadingText, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ))

        progressBar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            isIndeterminate = true
            indeterminateTintList = android.content.res.ColorStateList.valueOf(getColor(R.color.accent_blue))
            progressTintList = android.content.res.ColorStateList.valueOf(getColor(R.color.accent_blue))
            minimumHeight = dp(2)
            maxHeight = dp(2)
        }
        splashContent.addView(progressBar, LinearLayout.LayoutParams(dp(44), dp(2)).apply {
            topMargin = dp(22)
        })

        retryButton = android.widget.Button(this).apply {
            text = "Retry"
            isAllCaps = false
            visibility = View.GONE
            minHeight = dp(48)
            minWidth = dp(120)
            setOnClickListener { bootDaemonWithRetry() }
        }
        splashContent.addView(retryButton, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply {
            topMargin = dp(18)
        })

        loadingContainer.addView(splashContent, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ))

        root.addView(loadingContainer, android.widget.FrameLayout.LayoutParams.MATCH_PARENT, android.widget.FrameLayout.LayoutParams.MATCH_PARENT)
        setContentView(root)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupWebView() {
        if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true)
        val settings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.allowFileAccess = true
        settings.allowContentAccess = true
        settings.cacheMode = WebSettings.LOAD_NO_CACHE
        settings.setSupportZoom(true)
        settings.builtInZoomControls = true
        settings.displayZoomControls = false
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true

        // Append custom token for native app bridge detection
        val currentUa = settings.userAgentString
        settings.userAgentString = "$currentUa RVXPatcherApp/${BuildConfig.VERSION_NAME}"

        webView.addJavascriptInterface(AndroidBridge(), "RVXNativeBridge")

        webView.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                firstWebPageReady = true
                hideSplashWhenReady()
                val pending = pendingSharedStockResultJson
                if (pending != null) {
                    view?.postDelayed({
                        val current = pendingSharedStockResultJson ?: return@postDelayed
                        pendingSharedStockResultJson = null
                        val fn = if (current.contains("\"shared\":true")) "rvxOnNativeStockShared" else "rvxOnNativeStockImported"
                        view.evaluateJavascript("window.$fn?.($current);", null)
                    }, 350L)
                }
            }

            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val navigation = request ?: return true
                val uri = navigation.url
                if (isTrustedDaemonUrl(uri)) {
                    return false
                }
                // The JavaScript bridge is privileged. Never let another origin load
                // inside this WebView (including an iframe).
                if (!navigation.isForMainFrame) return true
                // Open external links in system browser
                try {
                    if (uri.scheme == "https" || uri.scheme == "http") {
                        startActivity(Intent(Intent.ACTION_VIEW, uri))
                    }
                } catch (_: Exception) {}
                return true
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                wv: WebView?,
                filePathCb: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                filePathCallback?.onReceiveValue(null)
                filePathCallback = filePathCb

                val acceptTypes = fileChooserParams?.acceptTypes?.filter { it.isNotBlank() }.orEmpty()
                val needsWildcard = acceptTypes.any {
                    it.contains("json", ignoreCase = true) ||
                        it.contains("apk", ignoreCase = true) ||
                        it.contains("xapk", ignoreCase = true) ||
                        it.contains("apkm", ignoreCase = true) ||
                        it.contains("apks", ignoreCase = true) ||
                        it.contains("keystore", ignoreCase = true) ||
                        it.contains("mpp", ignoreCase = true) ||
                        it.contains("reseam", ignoreCase = true) ||
                        it.contains("android.package-archive", ignoreCase = true)
                }
                val intent = if (needsWildcard) {
                    Intent(Intent.ACTION_GET_CONTENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "*/*"
                    }
                } else {
                    fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                        type = "*/*"
                    }
                }
                try {
                    filePickerLauncher.launch(intent)
                } catch (e: Exception) {
                    filePathCallback = null
                    return false
                }
                return true
            }
        }
    }

    private fun isTrustedDaemonUrl(uri: Uri): Boolean {
        val daemonUri = Uri.parse(daemonManager.baseUrl)
        return uri.scheme == "http" &&
            uri.host == "127.0.0.1" &&
            uri.port == daemonUri.port
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private fun setupBackHandler() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                try {
                    // Query JavaScript master back handler for hierarchical back navigation
                    webView.evaluateJavascript("(function(){ return Boolean(window.RVXHandleBackGesture && window.RVXHandleBackGesture()); })()") { result ->
                        val handled = result?.trim()?.equals("true", ignoreCase = true) == true
                        if (!handled) {
                            val currentTime = System.currentTimeMillis()
                            if (currentTime - lastBackPressTime < 2000) {
                                finish()
                            } else {
                                lastBackPressTime = currentTime
                                Toast.makeText(this@MainActivity, "Press back again to exit", Toast.LENGTH_SHORT).show()
                            }
                        }
                    }
                } catch (_: Exception) {
                    val currentTime = System.currentTimeMillis()
                    if (currentTime - lastBackPressTime < 2000) {
                        finish()
                    } else {
                        lastBackPressTime = currentTime
                        Toast.makeText(this@MainActivity, "Press back again to exit", Toast.LENGTH_SHORT).show()
                    }
                }
            }
        })
    }

    override fun onDestroy() {
        super.onDestroy()
        try {
            Shizuku.removeRequestPermissionResultListener(shizukuPermissionListener)
        } catch (_: Throwable) {}
        if (isFinishing) {
            PatchForegroundService.stop(this)
            daemonManager.stopDaemon(stopHostBridge = true)
        }
    }

    inner class AndroidBridge {
        @JavascriptInterface
        fun getDaemonToken(): String {
            return try {
                val tokenFile = File(filesDir, ".daemon_token")
                if (tokenFile.isFile) tokenFile.readText().trim() else ""
            } catch (_: Exception) {
                ""
            }
        }

        @JavascriptInterface
        fun setBuildActive(active: Boolean, label: String) {
            runOnUiThread {
                if (active) {
                    PatchForegroundService.start(
                        this@MainActivity,
                        label.ifBlank { "Patch build in progress…" }
                    )
                } else {
                    PatchForegroundService.stop(this@MainActivity)
                }
            }
        }

        @JavascriptInterface
        fun setSystemBars(color: String, useDarkIcons: Boolean) {
            if (!color.matches(Regex("^#[0-9A-Fa-f]{6}$"))) return
            getSharedPreferences("ui-prefs", MODE_PRIVATE).edit()
                .putString("surface_color", color)
                .apply()
            runOnUiThread {
                val surface = Color.parseColor(color)
                window.statusBarColor = surface
                window.navigationBarColor = surface
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    window.isStatusBarContrastEnforced = false
                    window.isNavigationBarContrastEnforced = false
                }
                val lightFlags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or
                    (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR else 0)
                val currentFlags = window.decorView.systemUiVisibility
                window.decorView.systemUiVisibility = if (useDarkIcons) {
                    currentFlags or lightFlags
                } else {
                    currentFlags and lightFlags.inv()
                }
            }
        }

        @JavascriptInterface
        fun installApk(filePath: String) {
            launchApkInstaller(filePath)
        }

        @JavascriptInterface
        fun launchApp(packageName: String): Boolean {
            return try {
                val intent = packageManager.getLaunchIntentForPackage(packageName) ?: return false
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                startActivity(intent)
                true
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun getInstallCapabilities(targetPackage: String): String {
            return InstallCapabilities.collect(
                this@MainActivity,
                daemonManager.hasVerifiedRootAccess,
                targetPackage,
            ).toString()
        }

        @JavascriptInterface
        fun checkApkSignatureConflict(apkPath: String, targetPackage: String): String {
            return try {
                val file = File(apkPath).canonicalFile
                if (!file.isFile || !isAllowedUserPath(file)) {
                    JSONObject().put("compatible", true).toString()
                } else {
                    InstallCapabilities.checkApkSignatureCompatibility(this@MainActivity, file.absolutePath, targetPackage).toString()
                }
            } catch (_: Throwable) {
                JSONObject().put("compatible", true).toString()
            }
        }

        @JavascriptInterface
        fun replaceConflictingApk(filePath: String, targetPackage: String, preferredMethod: String) {
            lifecycleScope.launch(Dispatchers.IO) {
                val file = try {
                    File(filePath).canonicalFile
                } catch (_: Exception) {
                    null
                }
                val pkg = targetPackage.trim()
                if (file == null || !file.isFile || !file.name.endsWith(".apk", ignoreCase = true) || !isAllowedUserPath(file) || pkg.isEmpty()) {
                    val err = JSONObject()
                        .put("ok", false)
                        .put("method", preferredMethod)
                        .put("message", "Invalid APK file or package name.")
                    withContext(Dispatchers.Main) {
                        if (::webView.isInitialized) {
                            webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('rvx:smart_install_result', { detail: $err }));", null)
                        }
                    }
                    return@launch
                }

                val method = preferredMethod.trim().lowercase()
                val shizukuReady = InstallCapabilities.isShizukuGranted()
                val suReady = daemonManager.hasVerifiedRootAccess && InstallCapabilities.findSuBinary() != null
                val chosen = when {
                    method == "shizuku" && shizukuReady -> "shizuku"
                    method == "root" && suReady -> "root"
                    method == "system" -> "system"
                    method.isEmpty() && shizukuReady -> "shizuku"
                    method.isEmpty() && suReady -> "root"
                    else -> "system"
                }

                if (chosen == "system") {
                    withContext(Dispatchers.Main) {
                        pendingReinstallAfterUninstall = Triple(file.absolutePath, pkg, System.currentTimeMillis())
                        try {
                            val uninstallIntent = Intent(Intent.ACTION_DELETE).apply {
                                data = Uri.parse("package:$pkg")
                                flags = Intent.FLAG_ACTIVITY_NEW_TASK
                            }
                            startActivity(uninstallIntent)
                        } catch (e: Exception) {
                            pendingReinstallAfterUninstall = null
                            Toast.makeText(this@MainActivity, "Failed to open uninstaller: ${e.message}", Toast.LENGTH_LONG).show()
                        }
                    }
                    return@launch
                }

                val (removed, removeMsg) = if (chosen == "shizuku") {
                    InstallCapabilities.uninstallViaShizuku(pkg)
                } else {
                    InstallCapabilities.uninstallViaRootShell(pkg)
                }
                if (!removed) {
                    val caps = InstallCapabilities.collect(this@MainActivity, daemonManager.hasVerifiedRootAccess, pkg)
                    val detail = JSONObject()
                        .put("ok", false)
                        .put("method", chosen)
                        .put("package", pkg)
                        .put("signatureConflict", true)
                        .put("message", "Failed to remove previous version: $removeMsg")
                        .put("capabilities", caps)
                    withContext(Dispatchers.Main) {
                        if (::webView.isInitialized) {
                            webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('rvx:smart_install_result', { detail: $detail }));", null)
                        }
                    }
                    return@launch
                }

                val (ok, msg) = if (chosen == "shizuku") {
                    InstallCapabilities.installViaShizuku(file, pkg)
                } else {
                    InstallCapabilities.installViaRootShell(file, pkg)
                }
                val caps = InstallCapabilities.collect(this@MainActivity, daemonManager.hasVerifiedRootAccess, pkg)
                val detail = JSONObject()
                    .put("ok", ok)
                    .put("method", chosen)
                    .put("package", pkg)
                    .put("signatureConflict", !ok && InstallCapabilities.isSignatureConflictOutput(msg))
                    .put("message", if (ok) "Previous version removed & new APK installed successfully." else msg)
                    .put("capabilities", caps)
                withContext(Dispatchers.Main) {
                    if (!ok) {
                        installApk(file.absolutePath)
                        detail.put("fallbackOpened", true)
                    }
                    if (::webView.isInitialized) {
                        webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('rvx:smart_install_result', { detail: $detail }));", null)
                    }
                }
            }
        }

        @JavascriptInterface
        fun requestShizukuPermission(): Boolean {
            return try {
                if (!InstallCapabilities.isShizukuRunning()) {
                    val shizukuIntent = packageManager.getLaunchIntentForPackage(InstallCapabilities.SHIZUKU_PACKAGE)
                    if (shizukuIntent != null) {
                        shizukuIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        startActivity(shizukuIntent)
                    } else {
                        runOnUiThread {
                            Toast.makeText(this@MainActivity, "Shizuku service is not running or not installed.", Toast.LENGTH_SHORT).show()
                        }
                    }
                    false
                } else if (InstallCapabilities.isShizukuGranted()) {
                    val payload = JSONObject()
                        .put("granted", true)
                        .put("capabilities", InstallCapabilities.collect(this@MainActivity, daemonManager.hasVerifiedRootAccess, ""))
                    runOnUiThread {
                        if (::webView.isInitialized) {
                            webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('rvx:shizuku_permission', { detail: $payload }));", null)
                        }
                    }
                    true
                } else {
                    Shizuku.requestPermission(InstallCapabilities.SHIZUKU_PERMISSION_REQUEST_CODE)
                    true
                }
            } catch (_: Throwable) {
                false
            }
        }

        @JavascriptInterface
        fun installApkSmart(filePath: String, targetPackage: String, preferredMethod: String) {
            lifecycleScope.launch(Dispatchers.IO) {
                val file = try {
                    File(filePath).canonicalFile
                } catch (_: Exception) {
                    null
                }
                if (file == null || !file.isFile || !file.name.endsWith(".apk", ignoreCase = true) || !isAllowedUserPath(file)) {
                    val err = JSONObject()
                        .put("ok", false)
                        .put("method", preferredMethod)
                        .put("message", "APK file not found or in a disallowed location.")
                    withContext(Dispatchers.Main) {
                        if (::webView.isInitialized) {
                            webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('rvx:smart_install_result', { detail: $err }));", null)
                        }
                    }
                    return@launch
                }

                val method = preferredMethod.trim().lowercase()
                val shizukuReady = InstallCapabilities.isShizukuGranted()
                val suReady = daemonManager.hasVerifiedRootAccess && InstallCapabilities.findSuBinary() != null
                val chosen = when {
                    method == "shizuku" && shizukuReady -> "shizuku"
                    method == "root" && suReady -> "root"
                    method == "system" -> "system"
                    method.isEmpty() && shizukuReady -> "shizuku"
                    method.isEmpty() && suReady -> "root"
                    else -> "system"
                }

                if (chosen == "system") {
                    installApk(file.absolutePath)
                    val detail = JSONObject()
                        .put("ok", true)
                        .put("method", "system")
                        .put("opened", true)
                        .put("package", targetPackage)
                    withContext(Dispatchers.Main) {
                        if (::webView.isInitialized) {
                            webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('rvx:smart_install_result', { detail: $detail }));", null)
                        }
                    }
                    return@launch
                }

                val (ok, msg) = if (chosen == "shizuku") {
                    InstallCapabilities.installViaShizuku(file, targetPackage)
                } else {
                    InstallCapabilities.installViaRootShell(file, targetPackage)
                }

                val signatureConflict = !ok && InstallCapabilities.isSignatureConflictOutput(msg)
                val caps = InstallCapabilities.collect(this@MainActivity, daemonManager.hasVerifiedRootAccess, targetPackage)
                val detail = JSONObject()
                    .put("ok", ok)
                    .put("method", chosen)
                    .put("package", targetPackage)
                    .put("signatureConflict", signatureConflict)
                    .put("message", msg)
                    .put("capabilities", caps)

                withContext(Dispatchers.Main) {
                    if (!ok && !signatureConflict) {
                        installApk(file.absolutePath)
                        detail.put("fallbackOpened", true)
                    }
                    if (::webView.isInitialized) {
                        webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('rvx:smart_install_result', { detail: $detail }));", null)
                    }
                }
            }
        }

        @JavascriptInterface
        fun isRootAvailable(): Boolean {
            return daemonManager.hasVerifiedRootAccess
        }

        @JavascriptInterface
        fun installApkRoot(filePath: String) {
            lifecycleScope.launch(Dispatchers.IO) {
                try {
                    val file = File(filePath).canonicalFile
                    if (!file.isFile || !file.name.endsWith(".apk", ignoreCase = true) || !isAllowedUserPath(file)) {
                        withContext(Dispatchers.Main) {
                            Toast.makeText(this@MainActivity, "APK not found or in a disallowed location.", Toast.LENGTH_LONG).show()
                        }
                        return@launch
                    }
                    withContext(Dispatchers.Main) {
                        Toast.makeText(this@MainActivity, "Installing directly with root permissions...", Toast.LENGTH_SHORT).show()
                    }
                    val suCandidates = arrayOf("/system/bin/su", "/system/xbin/su", "/system_ext/bin/su", "/data/adb/ap/bin/su", "/data/adb/ksu/bin/su", "/data/adb/magisk/su", "su")
                    val suBin = suCandidates.firstOrNull { bin ->
                        try {
                            val p = ProcessBuilder(bin, "-c", "id").start()
                            val out = p.inputStream.bufferedReader().readText()
                            p.waitFor()
                            out.contains("uid=0")
                        } catch (_: Exception) {
                            false
                        }
                    } ?: "su"

                    val cmd = "cp -f -- ${shellQuote(file.absolutePath)} /data/local/tmp/install_temp.apk && chmod 644 /data/local/tmp/install_temp.apk && pm install -r -d /data/local/tmp/install_temp.apk; ret=\$?; rm -f /data/local/tmp/install_temp.apk; exit \$ret"
                    val p = ProcessBuilder(suBin, "-c", cmd).start()
                    val finished = p.waitFor(120, java.util.concurrent.TimeUnit.SECONDS)
                    if (!finished) {
                        p.destroyForcibly()
                    }
                    val out = p.inputStream.bufferedReader().readText() + "\n" + p.errorStream.bufferedReader().readText()
                    val exitCode = if (finished) p.exitValue() else -1

                    withContext(Dispatchers.Main) {
                        if (exitCode == 0 && out.contains("Success")) {
                            Toast.makeText(this@MainActivity, "App installed successfully with root permissions!", Toast.LENGTH_LONG).show()
                            webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('rvx:root_install_success'));", null)
                        } else {
                            val isSignatureConflict = out.contains("INSTALL_FAILED_UPDATE_INCOMPATIBLE", ignoreCase = true) ||
                                    out.contains("signatures do not match", ignoreCase = true) ||
                                    out.contains("signatures differ", ignoreCase = true)
                            if (isSignatureConflict) {
                                Toast.makeText(
                                    this@MainActivity,
                                    "Signature mismatch with Play Store app!\nUse 'Root Module (Bind-Mount)' or enable CorePatch.",
                                    Toast.LENGTH_LONG
                                ).show()
                                webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('rvx:signature_mismatch'));", null)
                            } else {
                                Toast.makeText(this@MainActivity, "Root install failed: $out\nOpening system installer...", Toast.LENGTH_LONG).show()
                                installApk(filePath)
                            }
                        }
                    }
                } catch (e: Exception) {
                    withContext(Dispatchers.Main) {
                        Toast.makeText(this@MainActivity, "Root install error: ${e.message}", Toast.LENGTH_LONG).show()
                    }
                }
            }
        }

        @JavascriptInterface
        fun copyOrMoveFile(sourcePath: String, destDirPath: String, isMove: Boolean) {
            lifecycleScope.launch(Dispatchers.IO) {
                try {
                    val src = File(sourcePath).canonicalFile
                    if (!src.isFile || !isAllowedUserPath(src)) {
                        withContext(Dispatchers.Main) {
                            Toast.makeText(this@MainActivity, "Source file not found or in a disallowed location.", Toast.LENGTH_LONG).show()
                        }
                        return@launch
                    }
                    val destDir = File(destDirPath)
                    if (!destDir.exists() && !destDir.mkdirs()) throw IllegalStateException("Target folder could not be created.")
                    val canonicalDestDir = destDir.canonicalFile
                    if (!canonicalDestDir.isDirectory || !isAllowedUserPath(canonicalDestDir)) {
                        throw SecurityException("Target folder is in a disallowed location.")
                    }
                    val destFile = File(canonicalDestDir, src.name).canonicalFile
                    if (!isAllowedUserPath(destFile)) throw SecurityException("Target file is in a disallowed location.")

                    val success = try {
                        if (isMove) {
                            if (!src.renameTo(destFile)) {
                                src.copyTo(destFile, overwrite = true)
                                if (!src.delete()) {
                                    destFile.delete()
                                    throw IllegalStateException("Source file could not be removed after copying.")
                                }
                            }
                            true
                        } else {
                            src.copyTo(destFile, overwrite = true)
                            true
                        }
                    } catch (_: Exception) {
                        if (!daemonManager.hasVerifiedRootAccess) {
                            false
                        } else {
                            val suBin = InstallCapabilities.findSuBinary() ?: "su"
                            val opCmd = if (isMove) "mv -f -- ${shellQuote(src.absolutePath)} ${shellQuote(destFile.absolutePath)}" else "cp -f -- ${shellQuote(src.absolutePath)} ${shellQuote(destFile.absolutePath)}"
                            val proc = ProcessBuilder(suBin, "-c", opCmd).start()
                            val ok = proc.waitFor(60, java.util.concurrent.TimeUnit.SECONDS)
                            if (!ok) proc.destroyForcibly()
                            ok && proc.exitValue() == 0 && destFile.exists()
                        }
                    }

                    withContext(Dispatchers.Main) {
                        if (success) {
                            val actionName = if (isMove) "moved" else "copied"
                            Toast.makeText(this@MainActivity, "File $actionName successfully to: ${destFile.absolutePath}", Toast.LENGTH_LONG).show()
                        } else {
                            Toast.makeText(this@MainActivity, "Failed to process file into: ${destDir.absolutePath}", Toast.LENGTH_LONG).show()
                        }
                    }
                } catch (e: Exception) {
                    withContext(Dispatchers.Main) {
                        Toast.makeText(this@MainActivity, "File error: ${e.message}", Toast.LENGTH_LONG).show()
                    }
                }
            }
        }

        @JavascriptInterface
        fun setKeepScreenOn(enabled: Boolean) {
            runOnUiThread {
                if (enabled) {
                    window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                    PatchForegroundService.start(this@MainActivity, "Patch build in progress…")
                } else {
                    window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                    PatchForegroundService.stop(this@MainActivity)
                }
            }
        }

        @JavascriptInterface
        fun isPackageInstalled(packageName: String): Boolean {
            return try {
                packageManager.getPackageInfo(packageName, 0)
                true
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun getInstalledAppVersion(packageName: String): String {
            return try {
                val pInfo = packageManager.getPackageInfo(packageName, 0)
                pInfo.versionName ?: ""
            } catch (e: Exception) {
                ""
            }
        }

        @JavascriptInterface
        fun getInstalledApkInfo(packageName: String): String {
            return try {
                val info = packageManager.getPackageInfo(packageName, 0)
                val app = info.applicationInfo ?: return JSONObject().put("available", false).toString()
                val source = File(app.publicSourceDir ?: app.sourceDir)
                val split = !app.splitSourceDirs.isNullOrEmpty()
                JSONObject().put("available", source.isFile && source.canRead() && !split)
                    .put("packageName", info.packageName).put("versionName", info.versionName ?: "")
                    .put("path", if (!split) source.absolutePath else JSONObject.NULL)
                    .put("size", source.length()).put("split", split).toString()
            } catch (_: Exception) {
                JSONObject().put("available", false).toString()
            }
        }

        @JavascriptInterface
        fun openBrowser(url: String) {
            runOnUiThread {
                try {
                    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK
                    }
                    startActivity(intent)
                } catch (e: Exception) {
                    Toast.makeText(this@MainActivity, "Failed to open link: ${e.message}", Toast.LENGTH_SHORT).show()
                }
            }
        }

        @JavascriptInterface
        fun openStockBrowser(url: String, packageName: String, targetVersion: String) {
            val safe = url.trim()
            if (!safe.startsWith("https://", ignoreCase = true)) return
            runOnUiThread {
                try {
                    val intent = Intent(this@MainActivity, StockBrowserActivity::class.java).apply {
                        putExtra(StockBrowserActivity.EXTRA_URL, safe)
                        putExtra(StockBrowserActivity.EXTRA_PACKAGE_NAME, packageName.trim())
                        putExtra(StockBrowserActivity.EXTRA_TARGET_VERSION, targetVersion.trim())
                        putExtra(StockBrowserActivity.EXTRA_DAEMON_BASE_URL, daemonManager.baseUrl)
                    }
                    stockBrowserLauncher.launch(intent)
                } catch (e: Exception) {
                    openBrowser(safe)
                }
            }
        }

        @JavascriptInterface
        fun consumePendingSharedStockResult(): String {
            val value = pendingSharedStockResultJson ?: return ""
            pendingSharedStockResultJson = null
            return value
        }

        @JavascriptInterface
        fun isNativeWrapper(): Boolean = true

        @JavascriptInterface
        fun pickStorageDirectory(kind: String, requestId: String) {
            if (kind !in setOf("workspace", "output") || requestId.length > 128) return
            runOnUiThread {
                if (pendingDirectoryRequest != null) return@runOnUiThread
                pendingDirectoryRequest = kind to requestId
                val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION or
                        Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION or Intent.FLAG_GRANT_PREFIX_URI_PERMISSION)
                    getSharedPreferences("storage-picker", MODE_PRIVATE).getString(kind, null)?.let {
                        putExtra(DocumentsContract.EXTRA_INITIAL_URI, Uri.parse(it))
                    }
                }
                try { directoryPickerLauncher.launch(intent) }
                catch (error: Exception) {
                    pendingDirectoryRequest = null
                    sendDirectoryResult(requestId, JSONObject().put("error", error.message ?: "Files picker is unavailable."))
                }
            }
        }

        @JavascriptInterface
        fun requestStoragePermission() {
            runOnUiThread {
                checkStoragePermissions()
            }
        }

        @JavascriptInterface
        fun hasStoragePermission(): Boolean {
            return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                android.os.Environment.isExternalStorageManager()
            } else {
                checkSelfPermission(android.Manifest.permission.WRITE_EXTERNAL_STORAGE) == android.content.pm.PackageManager.PERMISSION_GRANTED
            }
        }
    }

    private fun isAllowedUserPath(file: File): Boolean {
        val candidate = file.canonicalFile.toPath()
        val roots = mutableListOf<java.nio.file.Path>()
        roots.add(filesDir.canonicalFile.toPath())
        getExternalFilesDir(null)?.canonicalFile?.toPath()?.let { roots.add(it) }
        roots.add(File("/storage/emulated/0").canonicalFile.toPath())
        roots.add(File("/sdcard").canonicalFile.toPath())
        File("/storage").listFiles()?.forEach { vol ->
            if (vol.isDirectory && vol.name.matches(Regex("[A-Za-z0-9-]+"))) {
                try {
                    roots.add(vol.canonicalFile.toPath())
                } catch (_: Exception) {}
            }
        }
        return roots.any { candidate == it || candidate.startsWith(it) }
    }

    private fun shellQuote(value: String): String = "'${value.replace("'", "'\\''")}'"

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 1001 && grantResults.isNotEmpty() &&
            grantResults.all { it == android.content.pm.PackageManager.PERMISSION_GRANTED }
        ) {
            awaitingStoragePermission = false
            lastKnownStoragePermission = true
            handleStoragePermissionBecameGranted()
        }
    }

    override fun onResume() {
        super.onResume()
        val nowGranted = hasStoragePermissionNow()
        if (nowGranted && (!lastKnownStoragePermission || awaitingStoragePermission)) {
            awaitingStoragePermission = false
            lastKnownStoragePermission = true
            handleStoragePermissionBecameGranted()
        } else {
            lastKnownStoragePermission = nowGranted
        }
        pendingReinstallAfterUninstall?.let { (apkPath, targetPkg, startedAt) ->
            if (System.currentTimeMillis() - startedAt > 120_000L) {
                pendingReinstallAfterUninstall = null
            } else if (!InstallCapabilities.isPackageInstalled(packageManager, targetPkg)) {
                pendingReinstallAfterUninstall = null
                launchApkInstaller(apkPath)
            }
        }
        if (::webView.isInitialized && firstWebPageReady) {
            val caps = InstallCapabilities.collect(this, daemonManager.hasVerifiedRootAccess, "")
            webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('rvx:app_resumed', { detail: $caps }));", null)
        }
    }

    private fun launchApkInstaller(filePath: String) {
        runOnUiThread {
            try {
                val file = File(filePath)
                if (!file.exists()) {
                    Toast.makeText(this, "APK file not found: $filePath", Toast.LENGTH_LONG).show()
                    return@runOnUiThread
                }

                val uri: Uri = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    FileProvider.getUriForFile(this, "${packageName}.provider", file)
                } else {
                    Uri.fromFile(file)
                }

                val intent = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(uri, "application/vnd.android.package-archive")
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION
                }
                startActivity(intent)
            } catch (e: Exception) {
                Toast.makeText(this, "Failed to open installer: ${e.message}", Toast.LENGTH_LONG).show()
            }
        }
    }

    private fun hasStoragePermissionNow(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            android.os.Environment.isExternalStorageManager()
        } else {
            checkSelfPermission(android.Manifest.permission.WRITE_EXTERNAL_STORAGE) == android.content.pm.PackageManager.PERMISSION_GRANTED
        }
    }

    private fun handleStoragePermissionBecameGranted() {
        lifecycleScope.launch {
            val ready = daemonManager.restartDaemon()
            if (ready && ::webView.isInitialized) {
                webView.evaluateJavascript("window.rvxStoragePermissionUpdated?.(true)", null)
            }
        }
    }

    private fun checkStoragePermissions() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            if (android.os.Environment.isExternalStorageManager()) {
                awaitingStoragePermission = false
                lastKnownStoragePermission = true
                handleStoragePermissionBecameGranted()
                return
            }
            awaitingStoragePermission = true
            try {
                val intent = Intent(android.provider.Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION).apply {
                    data = Uri.parse("package:$packageName")
                }
                startActivity(intent)
            } catch (_: Exception) {
                try {
                    val intent = Intent(android.provider.Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION)
                    startActivity(intent)
                } catch (_: Exception) {}
            }
        } else {
            if (hasStoragePermissionNow()) {
                handleStoragePermissionBecameGranted()
                return
            }
            awaitingStoragePermission = true
            val permissions = arrayOf(
                android.Manifest.permission.READ_EXTERNAL_STORAGE,
                android.Manifest.permission.WRITE_EXTERNAL_STORAGE
            )
            requestPermissions(permissions, 1001)
        }
    }
}
