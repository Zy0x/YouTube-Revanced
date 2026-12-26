package com.rvext.patcher

import android.content.Context
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import android.os.ParcelFileDescriptor
import moe.shizuku.server.IRemoteProcess
import moe.shizuku.server.IShizukuService
import org.json.JSONObject
import rikka.shizuku.Shizuku
import java.io.File
import java.security.MessageDigest

internal object InstallCapabilities {
    const val SHIZUKU_PACKAGE = "moe.shizuku.privileged.api"
    const val SHIZUKU_PERMISSION_REQUEST_CODE = 4201

    private val SU_CANDIDATES = arrayOf(
        "/system/bin/su",
        "/system/xbin/su",
        "/system_ext/bin/su",
        "/sbin/su",
        "/data/adb/ap/bin/su",
        "/data/adb/ksu/bin/su",
        "/data/adb/magisk/su",
        "/debug_ramdisk/su",
    )

    private val GMS_PACKAGES = arrayOf(
        "app.revanced.android.gms",
        "app.morphe.android.gms",
        "app.reseam.android.gms",
        "com.mgoogle.android.gms",
    )

    fun findSuBinary(): String? {
        SU_CANDIDATES.firstOrNull { File(it).isFile }?.let { return it }
        val path = System.getenv("PATH") ?: return null
        return path.split(':')
            .map { File(it, "su") }
            .firstOrNull { it.isFile }
            ?.absolutePath
    }

    fun isPackageInstalled(pm: PackageManager, pkg: String): Boolean {
        if (pkg.isBlank()) return false
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageInfo(pkg, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageInfo(pkg, 0)
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    fun getInstalledVersion(pm: PackageManager, pkg: String): String {
        if (pkg.isBlank()) return ""
        return try {
            val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageInfo(pkg, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageInfo(pkg, 0)
            }
            info.versionName ?: ""
        } catch (_: Exception) {
            ""
        }
    }

    @Suppress("DEPRECATION")
    private fun signingFlag(): Int = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        PackageManager.GET_SIGNING_CERTIFICATES
    } else {
        PackageManager.GET_SIGNATURES
    }

    @Suppress("DEPRECATION")
    private fun extractSigningSha256(info: PackageInfo?): String {
        if (info == null) return ""
        val sigBytes: ByteArray? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val signingInfo = info.signingInfo
            val certs = signingInfo?.apkContentsSigners ?: signingInfo?.signingCertificateHistory
            certs?.firstOrNull()?.toByteArray()
        } else {
            info.signatures?.firstOrNull()?.toByteArray()
        }
        if (sigBytes == null || sigBytes.isEmpty()) return ""
        return MessageDigest.getInstance("SHA-256").digest(sigBytes)
            .joinToString("") { "%02x".format(it) }
    }

    @Suppress("DEPRECATION")
    fun getInstalledSigningSha256(pm: PackageManager, pkg: String): String {
        if (pkg.isBlank()) return ""
        return try {
            val flag = signingFlag()
            val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageInfo(pkg, PackageManager.PackageInfoFlags.of(flag.toLong()))
            } else {
                pm.getPackageInfo(pkg, flag)
            }
            extractSigningSha256(info)
        } catch (_: Exception) {
            ""
        }
    }

    @Suppress("DEPRECATION")
    fun getApkSigningSha256(pm: PackageManager, apkPath: String): String {
        if (apkPath.isBlank()) return ""
        return try {
            val flag = signingFlag()
            val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageArchiveInfo(apkPath, PackageManager.PackageInfoFlags.of(flag.toLong()))
            } else {
                pm.getPackageArchiveInfo(apkPath, flag)
            }
            extractSigningSha256(info)
        } catch (_: Exception) {
            ""
        }
    }

    fun checkApkSignatureCompatibility(context: Context, apkPath: String, targetPackage: String): JSONObject {
        val pm = context.packageManager
        val pkg = targetPackage.trim()
        val installed = pkg.isNotEmpty() && isPackageInstalled(pm, pkg)
        val installedCert = if (installed) getInstalledSigningSha256(pm, pkg) else ""
        val apkCert = if (apkPath.isNotBlank() && File(apkPath).isFile) getApkSigningSha256(pm, apkPath) else ""
        val compatible = if (!installed || installedCert.isEmpty() || apkCert.isEmpty()) {
            true
        } else {
            installedCert.equals(apkCert, ignoreCase = true)
        }
        return JSONObject()
            .put("targetPackage", pkg)
            .put("targetInstalled", installed)
            .put("installedCertSha256", installedCert)
            .put("apkCertSha256", apkCert)
            .put("compatible", compatible)
    }

    fun isSignatureConflictOutput(output: String): Boolean {
        return output.contains("INSTALL_FAILED_UPDATE_INCOMPATIBLE", ignoreCase = true) ||
            output.contains("signatures do not match", ignoreCase = true) ||
            output.contains("signatures differ", ignoreCase = true) ||
            output.contains("INSTALL_FAILED_VERSION_DOWNGRADE", ignoreCase = true)
    }

    fun uninstallViaShizuku(targetPackage: String): Pair<Boolean, String> {
        val pkg = targetPackage.trim()
        if (!isValidPackageName(pkg)) return false to "Invalid package name."
        if (!isShizukuGranted()) return false to "Shizuku permission is not granted yet."
        val service = IShizukuService.Stub.asInterface(Shizuku.getBinder())
            ?: return false to "Shizuku binder service is unavailable."
        var proc: IRemoteProcess? = null
        return try {
            proc = service.newProcess(arrayOf("cmd", "package", "uninstall", pkg), null, null)
                ?: return false to "Shizuku failed to start the uninstall process."
            val stdout = ParcelFileDescriptor.AutoCloseInputStream(proc.inputStream).bufferedReader().readText()
            val stderr = ParcelFileDescriptor.AutoCloseInputStream(proc.errorStream).bufferedReader().readText()
            val code = proc.waitFor()
            val combined = "$stdout\n$stderr".trim()
            if (code == 0 && combined.contains("Success")) {
                true to "Previous version uninstalled via Shizuku."
            } else {
                false to (combined.ifBlank { "Failed to uninstall package via Shizuku (code $code)" })
            }
        } catch (t: Throwable) {
            false to (t.message ?: "Shizuku did not respond.")
        } finally {
            try { proc?.destroy() } catch (_: Throwable) {}
        }
    }

    fun uninstallViaRootShell(targetPackage: String): Pair<Boolean, String> {
        val pkg = targetPackage.trim()
        if (!isValidPackageName(pkg)) return false to "Invalid package name."
        val suBin = findSuBinary() ?: return false to "su binary not found."
        return try {
            val proc = ProcessBuilder(suBin, "-c", "pm uninstall ${shellQuote(pkg)}").start()
            val out = proc.inputStream.bufferedReader().readText() + "\n" +
                proc.errorStream.bufferedReader().readText()
            val code = proc.waitFor()
            val trimmed = out.trim()
            if (code == 0 && trimmed.contains("Success")) {
                true to "Previous version uninstalled via root access."
            } else {
                false to (trimmed.ifBlank { "Failed to uninstall package via root (code $code)" })
            }
        } catch (t: Throwable) {
            false to (t.message ?: "Failed to open root session.")
        }
    }

    fun detectRootManager(pm: PackageManager, rootAvailable: Boolean): String {
        if (!rootAvailable) return ""
        return when {
            isPackageInstalled(pm, "com.rifsxd.ksunext") -> "KernelSU Next"
            isPackageInstalled(pm, "com.sukisu.ultra") -> "SukiSU"
            isPackageInstalled(pm, "me.bmax.apatch") -> "APatch"
            isPackageInstalled(pm, "me.weishu.kernelsu") -> "KernelSU"
            isPackageInstalled(pm, "com.topjohnwu.magisk") -> "Magisk"
            else -> "Root"
        }
    }

    fun isShizukuRunning(): Boolean = try {
        Shizuku.pingBinder()
    } catch (_: Throwable) {
        false
    }

    fun isShizukuGranted(): Boolean = try {
        isShizukuRunning() && !Shizuku.isPreV11() &&
            Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED
    } catch (_: Throwable) {
        false
    }

    fun collect(
        context: Context,
        hasVerifiedRoot: Boolean,
        targetPackage: String?,
    ): JSONObject {
        val pm = context.packageManager
        val suPresent = findSuBinary() != null
        val rootAvailable = hasVerifiedRoot
        val shizukuInstalled = isPackageInstalled(pm, SHIZUKU_PACKAGE)
        val shizukuRunning = isShizukuRunning()
        val shizukuGranted = if (shizukuRunning) isShizukuGranted() else false
        val gmsPkg = GMS_PACKAGES.firstOrNull { isPackageInstalled(pm, it) } ?: ""
        val pkg = targetPackage?.trim().orEmpty()
        val targetInstalled = pkg.isNotEmpty() && isPackageInstalled(pm, pkg)
        val targetVersion = if (targetInstalled) getInstalledVersion(pm, pkg) else ""

        return JSONObject()
            .put("isAndroid", true)
            .put("rootAvailable", rootAvailable)
            .put("rootVerified", hasVerifiedRoot)
            .put("suBinaryPresent", suPresent)
            .put("rootManager", detectRootManager(pm, rootAvailable))
            .put("shizukuInstalled", shizukuInstalled)
            .put("shizukuRunning", shizukuRunning)
            .put("shizukuPermissionGranted", shizukuGranted)
            .put("gmsCoreInstalled", gmsPkg.isNotEmpty())
            .put("gmsCorePackage", gmsPkg)
            .put("targetPackage", pkg)
            .put("targetInstalled", targetInstalled)
            .put("targetVersion", targetVersion)
    }

    fun installViaShizuku(apkFile: File, targetPackage: String?): Pair<Boolean, String> {
        if (!isShizukuGranted()) {
            return false to "Shizuku permission is not granted yet."
        }
        val service = IShizukuService.Stub.asInterface(Shizuku.getBinder())
            ?: return false to "Shizuku binder service is unavailable."
        var proc: IRemoteProcess? = null
        return try {
            val size = apkFile.length()
            proc = service.newProcess(
                arrayOf("cmd", "package", "install", "-r", "-d", "-S", size.toString()),
                null,
                null,
            ) ?: return false to "Shizuku failed to start the installer process."
            ParcelFileDescriptor.AutoCloseOutputStream(proc.outputStream).use { out ->
                apkFile.inputStream().use { input ->
                    input.copyTo(out, bufferSize = 64 * 1024)
                }
                out.flush()
            }
            val stdout = ParcelFileDescriptor.AutoCloseInputStream(proc.inputStream).bufferedReader().readText()
            val stderr = ParcelFileDescriptor.AutoCloseInputStream(proc.errorStream).bufferedReader().readText()
            val code = proc.waitFor()
            val combined = "$stdout\n$stderr".trim()
            if (code == 0 && combined.contains("Success")) {
                grantAccountsViaShizuku(service, targetPackage)
                true to "APK installed instantaneously via Shizuku."
            } else {
                false to (combined.ifBlank { "Shizuku install failed (code $code)" })
            }
        } catch (t: Throwable) {
            false to (t.message ?: "Shizuku did not respond.")
        } finally {
            try { proc?.destroy() } catch (_: Throwable) {}
        }
    }

    private fun grantAccountsViaShizuku(service: IShizukuService, targetPackage: String?) {
        val pkg = targetPackage?.trim().orEmpty()
        if (pkg.isEmpty() || !isValidPackageName(pkg)) return
        var proc: IRemoteProcess? = null
        try {
            proc = service.newProcess(
                arrayOf("pm", "grant", pkg, "android.permission.GET_ACCOUNTS"),
                null,
                null,
            )
            proc?.waitFor()
        } catch (_: Throwable) {
        } finally {
            try { proc?.destroy() } catch (_: Throwable) {}
        }
    }

    fun installViaRootShell(apkFile: File, targetPackage: String?): Pair<Boolean, String> {
        val suBin = findSuBinary() ?: return false to "su binary not found."
        return try {
            val tmpPath = "/data/local/tmp/rvx_nonroot_install.apk"
            val pkg = targetPackage?.trim().orEmpty()
            val grantBlock = if (isValidPackageName(pkg)) {
                " && pm grant ${shellQuote(pkg)} android.permission.GET_ACCOUNTS 2>/dev/null || true"
            } else {
                ""
            }
            val cmd = "cp -f -- ${shellQuote(apkFile.absolutePath)} $tmpPath && chmod 644 $tmpPath && " +
                "pm install -r -d $tmpPath; ret=\$?; rm -f $tmpPath; " +
                (if (grantBlock.isNotEmpty()) "if [ \$ret -eq 0 ]; then pm grant ${shellQuote(pkg)} android.permission.GET_ACCOUNTS 2>/dev/null || true; fi; " else "") +
                "exit \$ret"
            val proc = ProcessBuilder(suBin, "-c", cmd).start()
            val out = proc.inputStream.bufferedReader().readText() + "\n" +
                proc.errorStream.bufferedReader().readText()
            val code = proc.waitFor()
            val trimmed = out.trim()
            if (code == 0 && trimmed.contains("Success")) {
                true to "APK installed instantaneously via root access."
            } else {
                false to (trimmed.ifBlank { "Root installation failed (code $code)" })
            }
        } catch (t: Throwable) {
            false to (t.message ?: "Failed to open root session.")
        }
    }

    private fun isValidPackageName(pkg: String): Boolean =
        pkg.matches(Regex("^[a-zA-Z0-9_]+(\\.[a-zA-Z0-9_]+)+$"))

    private fun shellQuote(value: String): String = "'${value.replace("'", "'\\''")}'"
}
