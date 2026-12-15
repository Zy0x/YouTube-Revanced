package com.rvext.patcher

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.DocumentsContract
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
    private lateinit var daemonManager: DaemonManager

    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var lastBackPressTime: Long = 0L
    private var pendingDirectoryRequest: Pair<String, String>? = null
    private var pendingReinstallAfterUninstall: Pair<String, String>? = null
    private var splashBrandAnimationFinished = false
    private var firstWebPageReady = false
    private var awaitingStoragePermission = false
    private var lastKnownStoragePermission = false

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
            "Pilih folder pada penyimpanan perangkat. Folder cloud belum dapat digunakan oleh mesin build."
        }
        val documentId = DocumentsContract.getTreeDocumentId(uri)
        val volume = documentId.substringBefore(':')
        val relative = documentId.substringAfter(':', "")
        val root = if (volume.equals("primary", true)) {
            android.os.Environment.getExternalStorageDirectory()
        } else {
            require(volume.matches(Regex("[A-Za-z0-9-]+"))) { "Volume penyimpanan tidak dikenali." }
            File("/storage", volume)
        }.canonicalFile
        val directory = File(root, relative).canonicalFile
        require(directory == root || directory.path.startsWith(root.path + File.separator)) {
            "Alamat folder berada di luar volume penyimpanan."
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
            sendDirectoryResult(pending.second, JSONObject().put("error", error.message ?: "Folder tidak dapat digunakan."))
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

        lifecycleScope.launch {
            loadingText.text = getString(R.string.daemon_starting)
            val ready = daemonManager.startDaemon()
            if (ready) {
                webView.visibility = View.VISIBLE
                webView.loadUrl(daemonManager.baseUrl)
            } else {
                loadingText.text = getString(R.string.daemon_failed)
                progressBar.visibility = View.GONE
            }
        }
    }

    private fun setupLayout() {
        val root = android.widget.FrameLayout(this).apply {
            setBackgroundColor(getColor(R.color.background_dark))
        }

        webView = WebView(this).apply {
            visibility = View.GONE
            alpha = 0f
            setBackgroundColor(getColor(R.color.background_dark))
        }
        root.addView(webView, android.widget.FrameLayout.LayoutParams.MATCH_PARENT, android.widget.FrameLayout.LayoutParams.MATCH_PARENT)

        loadingContainer = android.widget.LinearLayout(this).apply {
            orientation = android.widget.LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(dp(32), dp(24), dp(32), dp(24))
            setBackgroundColor(getColor(R.color.background_dark))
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
            setTextColor(getColor(R.color.white))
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
            brandRv.animate().translationX(0f).setDuration(780L).setInterpolator(motion).start()
            brandPatcher.animate().translationX(0f).setDuration(780L).setInterpolator(motion).start()
            brandExt.animate()
                .translationY(0f)
                .alpha(1f)
                .setDuration(780L)
                .setInterpolator(motion)
                .withEndAction {
                    splashBrandAnimationFinished = true
                    hideSplashWhenReady()
                }
                .start()
        }, 500L)

        loadingText = TextView(this).apply {
            text = getString(R.string.daemon_starting)
            setTextColor(getColor(R.color.on_surface_variant))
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
        settings.setSupportZoom(false)
        settings.builtInZoomControls = false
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
                val wantsJson = acceptTypes.any { it.contains("json", ignoreCase = true) }
                val intent = if (wantsJson) {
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
                                Toast.makeText(this@MainActivity, "Tekan sekali lagi untuk keluar", Toast.LENGTH_SHORT).show()
                            }
                        }
                    }
                } catch (_: Exception) {
                    val currentTime = System.currentTimeMillis()
                    if (currentTime - lastBackPressTime < 2000) {
                        finish()
                    } else {
                        lastBackPressTime = currentTime
                        Toast.makeText(this@MainActivity, "Tekan sekali lagi untuk keluar", Toast.LENGTH_SHORT).show()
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
        daemonManager.stopDaemon()
    }

    inner class AndroidBridge {
        @JavascriptInterface
        fun setSystemBars(color: String, useDarkIcons: Boolean) {
            if (!color.matches(Regex("^#[0-9A-Fa-f]{6}$"))) return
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
                        .put("message", "Berkas APK atau nama paket tidak valid.")
                    withContext(Dispatchers.Main) {
                        if (::webView.isInitialized) {
                            webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('rvx:smart_install_result', { detail: $err }));", null)
                        }
                    }
                    return@launch
                }

                val method = preferredMethod.trim().lowercase()
                val shizukuReady = InstallCapabilities.isShizukuGranted()
                val suReady = InstallCapabilities.findSuBinary() != null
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
                        pendingReinstallAfterUninstall = file.absolutePath to pkg
                        try {
                            val uninstallIntent = Intent(Intent.ACTION_DELETE).apply {
                                data = Uri.parse("package:$pkg")
                                flags = Intent.FLAG_ACTIVITY_NEW_TASK
                            }
                            startActivity(uninstallIntent)
                        } catch (e: Exception) {
                            pendingReinstallAfterUninstall = null
                            Toast.makeText(this@MainActivity, "Gagal membuka penghapus paket: ${e.message}", Toast.LENGTH_LONG).show()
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
                        .put("message", "Gagal menghapus versi lama: $removeMsg")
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
                    .put("message", if (ok) "Versi lama dihapus & APK baru berhasil dipasang." else msg)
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
                            Toast.makeText(this@MainActivity, "Layanan Shizuku belum berjalan atau belum terpasang.", Toast.LENGTH_SHORT).show()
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
                        .put("message", "File APK tidak ditemukan atau berada di lokasi yang tidak diizinkan.")
                    withContext(Dispatchers.Main) {
                        if (::webView.isInitialized) {
                            webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('rvx:smart_install_result', { detail: $err }));", null)
                        }
                    }
                    return@launch
                }

                val method = preferredMethod.trim().lowercase()
                val shizukuReady = InstallCapabilities.isShizukuGranted()
                val suReady = InstallCapabilities.findSuBinary() != null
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
                            Toast.makeText(this@MainActivity, "APK tidak ditemukan atau berada di lokasi yang tidak diizinkan.", Toast.LENGTH_LONG).show()
                        }
                        return@launch
                    }
                    withContext(Dispatchers.Main) {
                        Toast.makeText(this@MainActivity, "Memasang langsung dengan hak root...", Toast.LENGTH_SHORT).show()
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
                    val out = p.inputStream.bufferedReader().readText() + "\n" + p.errorStream.bufferedReader().readText()
                    val exitCode = p.waitFor()

                    withContext(Dispatchers.Main) {
                        if (exitCode == 0 && out.contains("Success")) {
                            Toast.makeText(this@MainActivity, "Aplikasi berhasil dipasang dengan hak root!", Toast.LENGTH_LONG).show()
                            webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('rvx:root_install_success'));", null)
                        } else {
                            val isSignatureConflict = out.contains("INSTALL_FAILED_UPDATE_INCOMPATIBLE", ignoreCase = true) ||
                                    out.contains("signatures do not match", ignoreCase = true) ||
                                    out.contains("signatures differ", ignoreCase = true)
                            if (isSignatureConflict) {
                                Toast.makeText(
                                    this@MainActivity,
                                    "Perbedaan tanda tangan (Signature Mismatch) dengan YouTube Play Store!\nGunakan 'Metode A • Live Hot-Mount' atau aktifkan CorePatch.",
                                    Toast.LENGTH_LONG
                                ).show()
                                webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('rvx:signature_mismatch'));", null)
                            } else {
                                Toast.makeText(this@MainActivity, "Root install gagal: $out\nMembuka installer sistem...", Toast.LENGTH_LONG).show()
                                installApk(filePath)
                            }
                        }
                    }
                } catch (e: Exception) {
                    withContext(Dispatchers.Main) {
                        Toast.makeText(this@MainActivity, "Kesalahan root install: ${e.message}", Toast.LENGTH_LONG).show()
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
                            Toast.makeText(this@MainActivity, "Berkas sumber tidak ditemukan atau berada di lokasi yang tidak diizinkan.", Toast.LENGTH_LONG).show()
                        }
                        return@launch
                    }
                    val destDir = File(destDirPath)
                    if (!destDir.exists() && !destDir.mkdirs()) throw IllegalStateException("Folder tujuan tidak dapat dibuat.")
                    val canonicalDestDir = destDir.canonicalFile
                    if (!canonicalDestDir.isDirectory || !isAllowedUserPath(canonicalDestDir)) {
                        throw SecurityException("Folder tujuan berada di lokasi yang tidak diizinkan.")
                    }
                    val destFile = File(canonicalDestDir, src.name).canonicalFile
                    if (!isAllowedUserPath(destFile)) throw SecurityException("Berkas tujuan berada di lokasi yang tidak diizinkan.")

                    val success = try {
                        if (isMove) {
                            if (!src.renameTo(destFile)) {
                                src.copyTo(destFile, overwrite = true)
                                if (!src.delete()) {
                                    destFile.delete()
                                    throw IllegalStateException("Berkas sumber tidak dapat dihapus setelah disalin.")
                                }
                            }
                            true
                        } else {
                            src.copyTo(destFile, overwrite = true)
                            true
                        }
                    } catch (_: Exception) {
                        val suCandidates = arrayOf("/system/bin/su", "/system/xbin/su", "/system_ext/bin/su", "/data/adb/ap/bin/su", "/data/adb/ksu/bin/su", "/data/adb/magisk/su", "su")
                        val suBin = suCandidates.firstOrNull { File(it).exists() } ?: "su"
                        val opCmd = if (isMove) "mv -f -- ${shellQuote(src.absolutePath)} ${shellQuote(destFile.absolutePath)}" else "cp -f -- ${shellQuote(src.absolutePath)} ${shellQuote(destFile.absolutePath)}"
                        val proc = ProcessBuilder(suBin, "-c", opCmd).start()
                        proc.waitFor() == 0 && destFile.exists()
                    }

                    withContext(Dispatchers.Main) {
                        if (success) {
                            val actionName = if (isMove) "dipindahkan" else "disalin"
                            Toast.makeText(this@MainActivity, "Berkas berhasil $actionName ke: ${destFile.absolutePath}", Toast.LENGTH_LONG).show()
                        } else {
                            Toast.makeText(this@MainActivity, "Gagal memproses berkas ke: ${destDir.absolutePath}", Toast.LENGTH_LONG).show()
                        }
                    }
                } catch (e: Exception) {
                    withContext(Dispatchers.Main) {
                        Toast.makeText(this@MainActivity, "Error berkas: ${e.message}", Toast.LENGTH_LONG).show()
                    }
                }
            }
        }

        @JavascriptInterface
        fun setKeepScreenOn(enabled: Boolean) {
            runOnUiThread {
                if (enabled) {
                    window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                } else {
                    window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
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
                    Toast.makeText(this@MainActivity, "Gagal membuka tautan: ${e.message}", Toast.LENGTH_SHORT).show()
                }
            }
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
                    sendDirectoryResult(requestId, JSONObject().put("error", error.message ?: "Pemilih Files tidak tersedia."))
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
        val roots = listOfNotNull(
            filesDir.canonicalFile.toPath(),
            getExternalFilesDir(null)?.canonicalFile?.toPath(),
            File("/storage/emulated/0").canonicalFile.toPath(),
            File("/sdcard").canonicalFile.toPath(),
        )
        return roots.any { candidate == it || candidate.startsWith(it) }
    }

    private fun shellQuote(value: String): String = "'${value.replace("'", "'\\''")}'"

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
        pendingReinstallAfterUninstall?.let { (apkPath, targetPkg) ->
            if (!InstallCapabilities.isPackageInstalled(packageManager, targetPkg)) {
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
                    Toast.makeText(this, "File APK tidak ditemukan: $filePath", Toast.LENGTH_LONG).show()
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
                Toast.makeText(this, "Gagal membuka installer: ${e.message}", Toast.LENGTH_LONG).show()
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
