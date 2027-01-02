package com.rvext.patcher

import android.content.Context
import android.os.Build
import android.os.Environment
import android.util.Log
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.BufferedReader
import java.io.File
import java.io.FileOutputStream
import java.io.InputStreamReader
import java.util.concurrent.TimeUnit
import org.json.JSONObject

class DaemonManager(private val context: Context) {
    companion object {
        private const val TAG = "RVX-Daemon"
        const val DEFAULT_PORT = 8088
        private val startMutex = Mutex()
        @Volatile private var process: Process? = null
        @Volatile private var sharedReseamHostServer: ReseamHostServer? = null
        @Volatile private var restartInProgress: Boolean = false
        @Volatile private var sharedVerifiedRootAccess: Boolean = false
        @Volatile private var sharedActivePort: Int = -1
    }

    private fun getReseamHostServer(): ReseamHostServer {
        val existing = sharedReseamHostServer
        if (existing != null) return existing
        return synchronized(DaemonManager::class.java) {
            sharedReseamHostServer ?: ReseamHostServer(context.applicationContext).also {
                sharedReseamHostServer = it
            }
        }
    }

    var hasVerifiedRootAccess: Boolean
        get() = sharedVerifiedRootAccess
        private set(value) { sharedVerifiedRootAccess = value }

    private var activePort: Int
        get() = if (sharedActivePort > 0) sharedActivePort else {
            val defaultPort = if (context.packageName.endsWith(".qa")) 8098 else DEFAULT_PORT
            sharedActivePort = defaultPort
            defaultPort
        }
        set(value) { sharedActivePort = value }

    private val httpClient = OkHttpClient.Builder()
        .connectTimeout(1500, TimeUnit.MILLISECONDS)
        .readTimeout(1500, TimeUnit.MILLISECONDS)
        .build()

    val baseUrl: String
        get() = "http://127.0.0.1:$activePort"

    private fun hasExternalStoragePermission(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Environment.isExternalStorageManager()
        } else {
            context.checkSelfPermission(android.Manifest.permission.WRITE_EXTERNAL_STORAGE) ==
                android.content.pm.PackageManager.PERMISSION_GRANTED
        }
    }

    private fun storagePermPrefs() = context.getSharedPreferences("daemon-runtime", Context.MODE_PRIVATE)

    private fun requestRemoteDaemonShutdown(port: Int) {
        try {
            val tokenFile = File(context.filesDir, ".daemon_token")
            val token = if (tokenFile.isFile) tokenFile.readText().trim() else ""
            if (token.isEmpty()) return
            val emptyBody = "{}".toRequestBody("application/json".toMediaType())
            val request = Request.Builder()
                .url("http://127.0.0.1:$port/api/v1/system/shutdown")
                .header("x-rvx-token", token)
                .post(emptyBody)
                .build()
            httpClient.newCall(request).execute().use { _ -> }
        } catch (e: Exception) {
            Log.w(TAG, "Remote daemon shutdown request failed: ${e.message}")
        }
    }

    private fun findWorkingSu(): Pair<String, Boolean>? {
        if (!BuildConfig.PREFER_ROOT) return null
        val suCandidates = arrayOf(
            "/system/bin/su",
            "/system/xbin/su",
            "/system_ext/bin/su",
            "/sbin/su",
            "/data/adb/ap/bin/su",
            "/data/adb/ksu/bin/su",
            "/data/adb/magisk/su",
            "/debug_ramdisk/su",
            "su"
        )
        for (bin in suCandidates) {
            try {
                val masterProc = ProcessBuilder(bin, "-M", "-c", "id").start()
                val masterOut = masterProc.inputStream.bufferedReader().readText()
                masterProc.waitFor()
                if (masterOut.contains("uid=0")) return bin to true
                val p = ProcessBuilder(bin, "-c", "id").start()
                val out = p.inputStream.bufferedReader().readText()
                p.waitFor()
                if (out.contains("uid=0")) return bin to false
            } catch (_: Exception) {}
        }
        return null
    }

    private suspend fun waitForDaemonExit(port: Int, maxWaitMs: Long): Boolean {
        val deadline = System.currentTimeMillis() + maxWaitMs
        while (System.currentTimeMillis() < deadline) {
            if (!isDaemonAlive(port)) return true
            kotlinx.coroutines.delay(120)
        }
        return !isDaemonAlive(port)
    }

    private fun killStaleDaemonProcesses(workingSu: Pair<String, Boolean>?, modPath: String) {
        val killCmd = "for p in /proc/[0-9]*; do [ -r \"\$p/cmdline\" ] || continue; set -- \$(tr '\\0' ' ' < \"\$p/cmdline\" 2>/dev/null); case \"\$1:\$2:\$3\" in */librvx_daemon.so:--modpath:$modPath) kill -9 \"\${p#/proc/}\" 2>/dev/null || kill \"\${p#/proc/}\" 2>/dev/null || true ;; esac; done"
        try {
            val proc = if (workingSu != null) {
                val args = if (workingSu.second) arrayOf(workingSu.first, "-M", "-c", killCmd) else arrayOf(workingSu.first, "-c", killCmd)
                ProcessBuilder(*args).start()
            } else {
                ProcessBuilder("sh", "-c", killCmd).start()
            }
            if (!proc.waitFor(2, TimeUnit.SECONDS)) {
                proc.destroyForcibly()
            }
        } catch (_: Exception) {}
    }

    private fun healAppDirOwnershipIfRoot(workingSu: Pair<String, Boolean>?, modPath: String) {
        if (workingSu == null) return
        val uid = android.os.Process.myUid()
        val healCmd = "for d in \"$modPath/app\" \"$modPath/cache\" \"$modPath/config\" \"$modPath/build_out\" \"$modPath/web\"; do [ -d \"\$d\" ] && chown -R $uid:$uid \"\$d\" 2>/dev/null || true; done; " +
            "if [ -d \"$modPath/keystore\" ]; then chown -R $uid:$uid \"$modPath/keystore\" 2>/dev/null || true; chmod 700 \"$modPath/keystore\" 2>/dev/null || true; find \"$modPath/keystore\" -type f -exec chmod 600 {} + 2>/dev/null || true; fi; " +
            "for f in \"$modPath/.daemon_port\" \"$modPath/.daemon_token\" \"$modPath/reseam-trusted-keys.json\"; do [ -f \"\$f\" ] && chown $uid:$uid \"\$f\" 2>/dev/null && chmod 600 \"\$f\" 2>/dev/null || true; done"
        try {
            val args = if (workingSu.second) arrayOf(workingSu.first, "-M", "-c", healCmd) else arrayOf(workingSu.first, "-c", healCmd)
            val proc = ProcessBuilder(*args).start()
            if (!proc.waitFor(2, TimeUnit.SECONDS)) {
                proc.destroyForcibly()
            }
        } catch (_: Exception) {}
    }

    suspend fun restartDaemon(): Boolean = withContext(Dispatchers.IO) {
        if (restartInProgress) {
            return@withContext pollUntilReady(maxWaitMs = 8000)
        }
        restartInProgress = true
        try {
            stopDaemon()
            if (isDaemonAlive(activePort)) {
                Log.i(TAG, "Requesting graceful shutdown of existing daemon on port $activePort")
                requestRemoteDaemonShutdown(activePort)
                if (!waitForDaemonExit(activePort, 3000L)) {
                    killStaleDaemonProcesses(findWorkingSu(), context.filesDir.absolutePath)
                    waitForDaemonExit(activePort, 1500L)
                }
            }
            startDaemon(forceRestart = true)
        } finally {
            restartInProgress = false
        }
    }

    suspend fun startDaemon(forceRestart: Boolean = false): Boolean = withContext(Dispatchers.IO) {
        startMutex.withLock {
        try {
            // Refresh the on-disk UI even when this app's helper is already alive.
            extractWebAssets()
            val hasStoragePerm = hasExternalStoragePermission()
            val prevStoragePerm = storagePermPrefs().getBoolean("storage_perm_granted", false)
            val curNativeLibDir = context.applicationInfo.nativeLibraryDir
            val prevNativeLibDir = storagePermPrefs().getString("last_native_libdir", null)
            val apkUpdateTime = try {
                context.packageManager.getPackageInfo(context.packageName, 0).lastUpdateTime
            } catch (_: Exception) { 0L }
            val prevUpdateTime = storagePermPrefs().getLong("last_apk_update_time", -1L)
            val workingSu = findWorkingSu()
            if (isDaemonAlive()) {
                val accessModeMismatch = (workingSu == null && hasVerifiedRootAccess) || (workingSu != null && !hasVerifiedRootAccess)
                val staleApkOrBridge = (process == null) ||
                    (prevNativeLibDir != null && prevNativeLibDir != curNativeLibDir) ||
                    (prevUpdateTime >= 0L && prevUpdateTime != apkUpdateTime)
                val needsFreshNamespace = forceRestart || accessModeMismatch || staleApkOrBridge || (hasStoragePerm && !prevStoragePerm)
                if (!needsFreshNamespace) {
                    Log.i(TAG, "Daemon is already running on port $activePort")
                    return@withContext true
                }
                if (staleApkOrBridge) {
                    Log.i(TAG, "Stale daemon detected (ownedProcess=${process != null}, libDirChanged=${prevNativeLibDir != curNativeLibDir}, apkUpdated=${prevUpdateTime != apkUpdateTime}); restarting daemon cleanly")
                } else if (accessModeMismatch) {
                    Log.i(TAG, "Root access changed (su=${workingSu != null}, daemonRoot=$hasVerifiedRootAccess); restarting daemon cleanly")
                } else {
                    Log.i(TAG, "Storage permission changed ($prevStoragePerm -> $hasStoragePerm); restarting daemon for fresh mount namespace")
                }
                stopDaemon()
                requestRemoteDaemonShutdown(activePort)
                if (!waitForDaemonExit(activePort, 3000L)) {
                    killStaleDaemonProcesses(workingSu, context.filesDir.absolutePath)
                    waitForDaemonExit(activePort, 1500L)
                }
                hasVerifiedRootAccess = false
            } else {
                // Reap any orphaned daemon from a previous app version holding our default port.
                killStaleDaemonProcesses(workingSu, context.filesDir.absolutePath)
                waitForDaemonExit(activePort, 1000L)
            }

            val daemonFile = getDaemonExecutable()
            if (!daemonFile.exists() || !daemonFile.canExecute()) {
                Log.e(TAG, "Daemon binary not executable at ${daemonFile.absolutePath}")
                return@withContext false
            }

            val (reseamHostUrl, reseamHostToken) = getReseamHostServer().ensureStarted()
            val workingDir = context.filesDir
            val builder = ProcessBuilder(
                daemonFile.absolutePath,
                "--modpath", workingDir.absolutePath,
                "server",
                "--port", activePort.toString()
            )
            builder.directory(workingDir)
            builder.environment()["RVX_STANDALONE_APP"] = "1"
            builder.environment()["RVX_APP_PACKAGE"] = context.packageName
            builder.environment()["RVX_NATIVE_LIBDIR"] = context.applicationInfo.nativeLibraryDir
            builder.environment()["MODPATH"] = workingDir.absolutePath
            builder.environment()["HOME"] = workingDir.absolutePath
            builder.environment()["TMPDIR"] = context.cacheDir.absolutePath
            builder.environment()["RVX_RESEAM_ANDROID_HOST_URL"] = reseamHostUrl
            builder.environment()["RVX_RESEAM_ANDROID_HOST_TOKEN"] = reseamHostToken
            builder.environment()["RVX_DEVICE_SDK_INT"] = android.os.Build.VERSION.SDK_INT.toString()
            builder.redirectErrorStream(true)

            val proc = if (workingSu != null) {
                Log.i(TAG, "Root available (${workingSu.first}, mountMaster=${workingSu.second}). Spawning daemon via root shell.")
                val modPath = workingDir.absolutePath
                healAppDirOwnershipIfRoot(workingSu, modPath)
                val suCmd = "export LD_LIBRARY_PATH=\"${context.applicationInfo.nativeLibraryDir}:/system/lib64\"; export RVX_NATIVE_LIBDIR=\"${context.applicationInfo.nativeLibraryDir}\"; export MODPATH=\"$modPath\"; export HOME=\"$modPath\"; export TMPDIR=\"${context.cacheDir.absolutePath}\"; export RVX_STANDALONE_APP=1; export RVX_APP_PACKAGE=\"${context.packageName}\"; export RVX_RESEAM_ANDROID_HOST_URL=\"$reseamHostUrl\"; export RVX_RESEAM_ANDROID_HOST_TOKEN=\"$reseamHostToken\"; export RVX_DEVICE_SDK_INT=\"${android.os.Build.VERSION.SDK_INT}\"; exec \"${daemonFile.absolutePath}\" --modpath \"$modPath\" server --port $activePort"
                val suArgs = if (workingSu.second) arrayOf(workingSu.first, "-M", "-c", suCmd) else arrayOf(workingSu.first, "-c", suCmd)
                ProcessBuilder(*suArgs)
                    .directory(workingDir)
                    .redirectErrorStream(true)
                    .start()
            } else {
                Log.i(TAG, "Spawning daemon process: ${daemonFile.absolutePath}")
                builder.start()
            }
            process = proc

            // Read daemon logs in background thread
            Thread {
                try {
                    val reader = BufferedReader(InputStreamReader(proc.inputStream))
                    var line: String?
                    while (reader.readLine().also { line = it } != null) {
                        Log.d(TAG, "[Core] $line")
                        val currentLine = line ?: ""
                        if (currentLine.contains("http://127.0.0.1:")) {
                            Regex("""http://127\.0\.0\.1:(\d+)""").find(currentLine)?.let { m ->
                                val detected = m.groupValues[1].toIntOrNull()
                                if (detected != null) {
                                    activePort = detected
                                }
                            }
                        }
                    }
                } catch (e: Exception) {
                    Log.w(TAG, "Log stream closed: ${e.message}")
                }
            }.start()

            // Poll until daemon is responsive
            val ready = pollUntilReady(maxWaitMs = 12000)
            if (ready) {
                storagePermPrefs().edit()
                    .putBoolean("storage_perm_granted", hasStoragePerm)
                    .putString("last_native_libdir", curNativeLibDir)
                    .putLong("last_apk_update_time", apkUpdateTime)
                    .apply()
                Log.i(TAG, "Daemon started successfully and is listening on $baseUrl")
            } else {
                Log.e(TAG, "Daemon failed to become ready within timeout")
            }
            ready
        } catch (e: Exception) {
            Log.e(TAG, "Failed to start daemon", e)
            false
        }
        }
    }

    private fun getDaemonExecutable(): File {
        // 1. Android nativeLibraryDir (Primary & SELinux-compliant on Android 10+)
        val nativeLibDir = File(context.applicationInfo.nativeLibraryDir)
        val bundledLib = File(nativeLibDir, "librvx_daemon.so")
        if (bundledLib.exists() && bundledLib.canExecute()) {
            Log.i(TAG, "Using native binary from nativeLibraryDir: ${bundledLib.absolutePath}")
            return bundledLib
        }

        // 2. Fallback: filesDir/bin/rvx-daemon
        val binDir = File(context.filesDir, "bin")
        if (!binDir.exists()) binDir.mkdirs()

        val targetFile = File(binDir, "rvx-daemon")

        if (bundledLib.exists()) {
            copyFile(bundledLib, targetFile)
        } else {
            // Try extracting from assets
            try {
                context.assets.open("bin/rvx-daemon").use { input ->
                    FileOutputStream(targetFile).use { output ->
                        input.copyTo(output)
                    }
                }
            } catch (e: Exception) {
                Log.w(TAG, "Asset bin/rvx-daemon not found: ${e.message}")
            }
        }

        // Ensure executable permissions
        if (targetFile.exists()) {
            targetFile.setReadable(true, false)
            targetFile.setExecutable(true, false)
            try {
                Runtime.getRuntime().exec(arrayOf("chmod", "755", targetFile.absolutePath)).waitFor()
            } catch (_: Exception) {}
        }
        return targetFile
    }

    private fun copyFile(src: File, dst: File) {
        src.inputStream().use { input ->
            dst.outputStream().use { output ->
                input.copyTo(output)
            }
        }
    }

    private fun extractWebAssets() {
        try {
            val webDir = File(context.filesDir, "web")
            val stampFile = File(webDir, ".web-assets-stamp")
            val apkUpdateTime = try {
                context.packageManager.getPackageInfo(context.packageName, 0).lastUpdateTime
            } catch (_: Exception) { 0L }
            val expectedStamp = "${BuildConfig.VERSION_CODE}-${BuildConfig.VERSION_NAME}-$apkUpdateTime"
            if (stampFile.isFile && File(webDir, "index.html").isFile) {
                val existing = try { stampFile.readText().trim() } catch (_: Exception) { "" }
                if (existing == expectedStamp) {
                    Log.i(TAG, "Web assets already up to date ($expectedStamp); skipping re-extraction.")
                    return
                }
            }
            val tmpDir = File(context.filesDir, "web.tmp")
            if (tmpDir.exists()) {
                tmpDir.deleteRecursively()
            }
            tmpDir.mkdirs()
            copyAssetTree("web", tmpDir)
            if (File(tmpDir, "index.html").isFile) {
                val backupDir = File(context.filesDir, "web.old")
                if (backupDir.exists()) {
                    backupDir.deleteRecursively()
                }
                val hadExisting = webDir.exists()
                val movedToBackup = hadExisting && webDir.renameTo(backupDir)
                if (movedToBackup || !hadExisting) {
                    File(tmpDir, ".web-assets-stamp").writeText(expectedStamp)
                    if (tmpDir.renameTo(webDir)) {
                        if (backupDir.exists()) backupDir.deleteRecursively()
                    } else {
                        Log.w(TAG, "Atomic rename web.tmp -> web failed; restoring/copying safely")
                        if (movedToBackup && !webDir.exists() && backupDir.renameTo(webDir)) {
                            // Existing web dir restored cleanly; keep old assets rather than leaving a gap.
                            tmpDir.deleteRecursively()
                        } else {
                            // Fallback copy if rename fails across filesystem boundaries;
                            // write stamp ONLY after copy succeeds so a partial write forces retry next launch.
                            File(tmpDir, ".web-assets-stamp").delete()
                            webDir.mkdirs()
                            File(webDir, ".web-assets-stamp").delete()
                            val copied = tmpDir.copyRecursively(webDir, overwrite = true)
                            if (copied && File(webDir, "index.html").isFile) {
                                File(webDir, ".web-assets-stamp").writeText(expectedStamp)
                                if (backupDir.exists()) backupDir.deleteRecursively()
                            }
                            tmpDir.deleteRecursively()
                        }
                    }
                } else {
                    Log.w(TAG, "Could not stage existing web directory as web.old; copying in place")
                    webDir.mkdirs()
                    File(webDir, ".web-assets-stamp").delete()
                    val copied = tmpDir.copyRecursively(webDir, overwrite = true)
                    if (copied && File(webDir, "index.html").isFile) {
                        File(webDir, ".web-assets-stamp").writeText(expectedStamp)
                    }
                    tmpDir.deleteRecursively()
                }
            } else {
                tmpDir.deleteRecursively()
                Log.w(TAG, "Extracted web assets missing index.html; keeping existing web directory")
            }
        } catch (e: Exception) {
            Log.w(TAG, "Failed extracting web assets: ${e.message}")
        }
    }

    private fun copyAssetTree(assetPath: String, targetDir: File) {
        val list = context.assets.list(assetPath) ?: return
        if (list.isEmpty()) {
            val file = File(targetDir, File(assetPath).name)
            try {
                context.assets.open(assetPath).use { input ->
                    FileOutputStream(file).use { output ->
                        input.copyTo(output)
                    }
                }
            } catch (_: Exception) {}
        } else {
            val destSubDir = if (assetPath == "web") targetDir else File(targetDir, File(assetPath).name)
            if (!destSubDir.exists()) destSubDir.mkdirs()
            for (item in list) {
                copyAssetTree("$assetPath/$item", destSubDir)
            }
        }
    }

    suspend fun isDaemonAlive(port: Int = activePort): Boolean = withContext(Dispatchers.IO) {
        val request = Request.Builder()
            .url("http://127.0.0.1:$port/api/v1/system/health")
            .build()
        try {
            httpClient.newCall(request).execute().use { response ->
                if (!response.isSuccessful) return@use false
                val status = JSONObject(response.body?.string() ?: return@use false)
                val owned = status.optString("status") == "online" &&
                    status.optString("daemon_version") == BuildConfig.VERSION_NAME &&
                    File(status.optString("modpath")).canonicalPath == context.filesDir.canonicalPath
                if (owned) hasVerifiedRootAccess = status.optBoolean("root_available", false)
                owned
            }
        } catch (_: Exception) {
            false
        }
    }

    private suspend fun pollUntilReady(maxWaitMs: Long): Boolean {
        val startTime = System.currentTimeMillis()
        while (System.currentTimeMillis() - startTime < maxWaitMs) {
            if (isDaemonAlive(activePort)) return true
            kotlinx.coroutines.delay(200)
        }
        return false
    }

    fun stopDaemon(stopHostBridge: Boolean = false) {
        try {
            process?.let {
                Log.i(TAG, "Stopping daemon process")
                it.destroy()
                if (it.isAlive) {
                    it.destroyForcibly()
                }
            }
            process = null
            if (stopHostBridge) {
                try { sharedReseamHostServer?.stop() } catch (_: Exception) {}
                sharedReseamHostServer = null
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error stopping daemon", e)
        }
    }
}
