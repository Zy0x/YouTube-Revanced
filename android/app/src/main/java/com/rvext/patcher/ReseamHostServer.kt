package com.rvext.patcher

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.util.Log
import app.reseam.patch.Device
import app.reseam.patch.InstalledPackage
import app.reseam.sdk.ClosureRunEvent
import app.reseam.sdk.InspectRequest
import app.reseam.sdk.InstallMethod
import app.reseam.sdk.OptionType
import app.reseam.sdk.OptionValue
import app.reseam.sdk.PatchArtifact
import app.reseam.sdk.PatchOutput
import app.reseam.sdk.PatchPhase
import app.reseam.sdk.PatchPreset
import app.reseam.sdk.PatchRequest
import app.reseam.sdk.PatchSelection
import app.reseam.sdk.PatchSpec
import app.reseam.sdk.PatchStatus
import app.reseam.sdk.ReseamAndroidHost
import app.reseam.sdk.RunEvent
import app.reseam.sdk.SdkError
import app.reseam.sdk.SigningIdentity
import app.reseam.sdk.Trust
import app.reseam.sdk.abiNamed
import app.reseam.sdk.inspect
import app.reseam.sdk.patch
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.BufferedWriter
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.OutputStreamWriter
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import com.android.apksig.ApkSigner
import java.security.KeyFactory
import java.security.KeyStore
import java.security.MessageDigest
import java.security.PrivateKey
import java.security.SecureRandom
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.security.interfaces.ECPrivateKey
import java.security.spec.PKCS8EncodedKeySpec
import java.util.UUID
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * In-process Android ART host bridge for Reseam SDK (`libreseam-sdk-native.so`).
 * Exposes an authenticated loopback HTTP endpoint consumed by `rvx-daemon` so
 * `.reseam` bundles load and execute via Android's DexClassLoader regardless of
 * whether `rvx-daemon` runs as `uid=0` (root) or `u0_a*` (non-root).
 */
class ReseamHostServer(private val appContext: Context) {

    companion object {
        private const val TAG = "ReseamHostServer"
        private const val HEADER_TOKEN = "X-RVX-Host-Token"
    }

    private val authToken: String = ByteArray(24).also { SecureRandom().nextBytes(it) }
        .joinToString("") { "%02x".format(it) }

    private val acceptExecutor: ExecutorService = Executors.newSingleThreadExecutor()
    private val workerExecutor: ExecutorService = Executors.newCachedThreadPool()

    @Volatile
    private var serverSocket: ServerSocket? = null

    @Volatile
    private var hostInitialized = false

    @Volatile
    var port: Int = 0
        private set

    val baseUrl: String
        get() = "http://127.0.0.1:$port"

    val token: String
        get() = authToken

    @Synchronized
    fun ensureStarted(): Pair<String, String> {
        initReseamHost()
        if (serverSocket == null || serverSocket?.isClosed == true) {
            val socket = ServerSocket(0, 8, InetAddress.getByName("127.0.0.1"))
            serverSocket = socket
            port = socket.localPort
            acceptExecutor.execute { acceptLoop(socket) }
            Log.i(TAG, "Reseam host bridge listening on 127.0.0.1:$port")
        }
        return baseUrl to authToken
    }

    @Synchronized
    private fun initReseamHost() {
        if (hostInitialized) return
        ReseamAndroidHost.setClassLoader(appContext.classLoader)
        ReseamAndroidHost.setDevice(object : Device {
            override fun installedPackage(packageName: String): InstalledPackage? {
                return try {
                    val pm = appContext.packageManager
                    val flags = PackageManager.GET_META_DATA
                    val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        pm.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(flags.toLong()))
                    } else {
                        @Suppress("DEPRECATION")
                        pm.getPackageInfo(packageName, flags)
                    }
                    val metaMap = mutableMapOf<String, String>()
                    val metaBundle = info.applicationInfo?.metaData
                    if (metaBundle != null) {
                        for (key in metaBundle.keySet()) {
                            val value = metaBundle.get(key)
                            if (value != null) {
                                metaMap[key] = value.toString()
                            }
                        }
                    }
                    val versionCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                        info.longVersionCode
                    } else {
                        @Suppress("DEPRECATION")
                        info.versionCode.toLong()
                    }
                    InstalledPackage(
                        versionCode = versionCode,
                        versionName = info.versionName,
                        firstInstallTime = info.firstInstallTime,
                        lastUpdateTime = info.lastUpdateTime,
                        metaData = metaMap
                    )
                } catch (_: Exception) {
                    null
                }
            }
        })
        hostInitialized = true
        Log.i(TAG, "Initialized ReseamAndroidHost classLoader & device bridge")
    }

    fun stop() {
        try {
            serverSocket?.close()
        } catch (_: Exception) {
        }
        serverSocket = null
        port = 0
    }

    private fun acceptLoop(socket: ServerSocket) {
        while (!socket.isClosed) {
            try {
                val client = socket.accept()
                workerExecutor.execute { handleClient(client) }
            } catch (e: Exception) {
                if (!socket.isClosed) {
                    Log.w(TAG, "Accept error: ${e.message}")
                }
            }
        }
    }

    private fun handleClient(client: Socket) {
        client.use { socket ->
            socket.soTimeout = 0
            val input = BufferedInputStream(socket.getInputStream())
            val output = socket.getOutputStream()

            val requestLine = readAsciiLine(input) ?: return
            val parts = requestLine.trim().split(' ')
            if (parts.size < 2) {
                writeSimpleResponse(output, 400, "Bad Request", "Invalid HTTP request")
                return
            }
            val method = parts[0].uppercase()
            val path = parts[1].substringBefore('?')

            val headers = mutableMapOf<String, String>()
            while (true) {
                val line = readAsciiLine(input) ?: break
                if (line.isEmpty()) break
                val idx = line.indexOf(':')
                if (idx > 0) {
                    headers[line.substring(0, idx).trim().lowercase()] = line.substring(idx + 1).trim()
                }
            }

            if (headers[HEADER_TOKEN.lowercase()] != authToken) {
                writeSimpleResponse(output, 401, "Unauthorized", "Missing or invalid host token")
                return
            }

            val contentLength = headers["content-length"]?.toIntOrNull()?.coerceAtLeast(0) ?: 0
            val bodyBytes = ByteArray(contentLength)
            var readTotal = 0
            while (readTotal < contentLength) {
                val n = input.read(bodyBytes, readTotal, contentLength - readTotal)
                if (n <= 0) break
                readTotal += n
            }

            when {
                method == "GET" && path == "/health" -> {
                    val ok = JSONObject()
                        .put("status", "ok")
                        .put("initialized", hostInitialized)
                        .toString()
                    writeSimpleResponse(output, 200, "OK", ok, "application/json; charset=utf-8")
                }
                method == "POST" && path == "/reseam/patch" -> {
                    val writer = BufferedWriter(OutputStreamWriter(output, Charsets.UTF_8))
                    writer.write("HTTP/1.1 200 OK\r\n")
                    writer.write("Content-Type: application/x-ndjson; charset=utf-8\r\n")
                    writer.write("Cache-Control: no-cache\r\n")
                    writer.write("Connection: close\r\n\r\n")
                    writer.flush()
                    executePatchRequest(String(bodyBytes, Charsets.UTF_8), writer)
                }
                method == "POST" && path == "/apk/resign" -> {
                    handleResignApk(String(bodyBytes, Charsets.UTF_8), output)
                }
                else -> {
                    writeSimpleResponse(output, 404, "Not Found", "Unknown endpoint")
                }
            }
        }
    }

    private fun executePatchRequest(rawJson: String, writer: BufferedWriter) {
        val lock = Any()
        fun emit(obj: JSONObject) {
            synchronized(lock) {
                try {
                    writer.write(obj.toString())
                    writer.write("\n")
                    writer.flush()
                } catch (_: Exception) {
                }
            }
        }

        try {
            initReseamHost()
            val json = JSONObject(rawJson)
            val apkPath = json.getString("apkPath")
            val splitPaths = jsonArrayToStrings(json.optJSONArray("splitPaths"))
            val bundlePaths = jsonArrayToStrings(json.optJSONArray("bundlePaths"))
            require(bundlePaths.isNotEmpty()) { "bundlePaths cannot be empty" }
            val localBundleFileNames = jsonArrayToStrings(json.optJSONArray("localBundlePaths"))
                .map { File(it).name.lowercase() }
                .filter { it.isNotEmpty() }
                .toSet()

            val trustKeys = jsonArrayToStrings(json.optJSONArray("trustKeys"))
            val requestedAbis = jsonArrayToStrings(json.optJSONArray("abis"))
                .map { it.trim() }
                .filter { it.isNotEmpty() }
            val allStandardAbis = setOf("arm64-v8a", "armeabi-v7a", "x86_64", "x86")
            // Empty deviceAbis tells Reseam SDK to preserve every ABI in the APK.
            // Never fall back to Build.SUPPORTED_ABIS, otherwise builds on arm64-v8a devices
            // silently drop armeabi-v7a / x86 / x86_64 and break 32-bit devices.
            val effectiveAbis = if (requestedAbis.isEmpty() || requestedAbis.containsAll(allStandardAbis)) {
                emptyList()
            } else {
                requestedAbis
            }
            val deviceAbis = effectiveAbis.mapNotNull { abiNamed(it) }

            val presetName = json.optString("preset", "none").lowercase()
            val preset = when (presetName) {
                "recommended" -> PatchPreset.RECOMMENDED
                "all" -> PatchPreset.ALL
                else -> PatchPreset.NONE
            }
            val enablePatches = jsonArrayToStrings(json.optJSONArray("enablePatches"))
            val disablePatches = jsonArrayToStrings(json.optJSONArray("disablePatches"))
            val ignoreVersions = json.optBoolean("ignoreVersions", false)
            val leaveOutFailed = json.optBoolean("leaveOutFailed", false)
            val isMount = json.optBoolean("isMount", false)

            val requestedOutputPath = json.getString("outputPath")
            val effectiveOutputPath = resolveWritableOutputPath(requestedOutputPath)

            val keystorePath = json.optString("keystorePath", "").trim()
            val keystorePassword = json.optString("keystorePassword", "")
            val keystoreAlias = json.optString("keystoreAlias", "").trim()
            val keystoreEntryPassword = json.optString("keystoreEntryPassword", "")
            val signingKeyPath = json.optString("signingKeyPath", "").trim()
            val signingCertPath = json.optString("signingCertPath", "").trim()
            val isUnsigned = json.optBoolean("unsigned", false)

            var postResignMaterial: ResolvedKeystoreMaterial? = null
            val signing: SigningIdentity? = if (isUnsigned) {
                null
            } else {
                val resolved = resolveSigningIdentity(
                    keystorePath = keystorePath,
                    keystorePassword = keystorePassword,
                    keystoreAlias = keystoreAlias,
                    keystoreEntryPassword = keystoreEntryPassword,
                    signingKeyPath = signingKeyPath,
                    signingCertPath = signingCertPath,
                    emit = ::emit,
                )
                postResignMaterial = resolved.second
                resolved.first
            }

            // Inspect bundle specs so option values map cleanly to the exact OptionType
            // (STRING, BOOL, INT, FLOAT, STRING_LIST, PATH) expected by the engine.
            val specByName = mutableMapOf<String, PatchSpec>()
            val inspectResponse = inspect(
                InspectRequest(
                    apkPath = apkPath,
                    splitPaths = splitPaths,
                    bundlePaths = bundlePaths,
                    deviceAbis = deviceAbis,
                    trust = Trust(trustKeys)
                )
            )
            val bundleProblem = inspectResponse.bundles.firstOrNull { it.problem != null }?.problem
            if (bundleProblem != null) {
                throw IllegalStateException("Corrupted .reseam bundle or invalid signature: $bundleProblem")
            }
            val effectiveTrustKeys = resolveTofuTrustKeys(
                bundles = inspectResponse.bundles,
                requestedKeys = trustKeys,
                localBundleFileNames = localBundleFileNames,
                emit = ::emit,
            )
            for (meta in inspectResponse.patches) {
                val spec = meta.spec
                specByName["${spec.bundle}/${spec.id}".lowercase()] = spec
                specByName[spec.id.lowercase()] = spec
                specByName[spec.name.lowercase()] = spec
            }

            val optionsMap = parsePatchOptions(json.opt("options"), specByName, ::emit)
            val abiLabel = if (deviceAbis.isEmpty()) "ALL (universal)" else deviceAbis.joinToString(",")
            Log.i(TAG, "Executing patch apk=$apkPath preset=$presetName ignoreVersions=$ignoreVersions leaveOutFailed=$leaveOutFailed mount=$isMount abis=$abiLabel enable=${enablePatches.size} disable=${disablePatches.size} options=${optionsMap.size}")
            emit(
                JSONObject()
                    .put("type", "event")
                    .put("kind", "info")
                    .put("message", "CPU ABI preservation: $abiLabel")
            )
            val request = PatchRequest(
                apkPath = apkPath,
                splitPaths = splitPaths,
                bundlePaths = bundlePaths,
                trust = Trust(effectiveTrustKeys),
                selection = PatchSelection(
                    preset = preset,
                    enable = enablePatches,
                    disable = disablePatches,
                    options = optionsMap,
                    ignoreVersions = ignoreVersions
                ),
                output = PatchOutput.SingleFile(effectiveOutputPath),
                deviceAbis = deviceAbis,
                signing = signing,
                dryRun = false,
                installMethod = if (isMount) InstallMethod.MOUNT else InstallMethod.INSTALL,
                leaveOutFailed = leaveOutFailed,
                trace = false
            )

            emit(
                JSONObject()
                    .put("type", "event")
                    .put("kind", "info")
                    .put("message", "Reseam Android Host: processing ${bundlePaths.size} bundle(s) on ART VM")
            )

            val resignMaterial = postResignMaterial
            val outcome = try {
                patch(request, ClosureRunEvent { event ->
                    emit(runEventToJson(event))
                })
            } finally {
                if (resignMaterial != null) {
                    cleanupEphemeralReseamKeys(File(effectiveOutputPath))
                }
            }

            val rawArtifactPath = when (val artifact = outcome.output) {
                is PatchArtifact.SingleFile -> artifact.path
                is PatchArtifact.SplitDir -> artifact.path
                is PatchArtifact.SplitArchive -> artifact.path
            }
            if (resignMaterial != null && outcome.output is PatchArtifact.SingleFile) {
                resignApkWithMaterial(File(rawArtifactPath), resignMaterial, ::emit)
            }
            val artifactPath = rawArtifactPath

            var appliedCount = 0
            var failedCount = 0
            var skippedCount = 0
            var unmountableCount = 0
            val resultsArray = JSONArray()
            for (res in outcome.results) {
                val item = JSONObject()
                    .put("bundle", res.patch.bundle)
                    .put("id", res.patch.id)
                    .put("hidden", res.hidden)
                when (val status = res.status) {
                    is PatchStatus.Applied -> {
                        appliedCount += 1
                        item.put("status", "applied")
                    }
                    is PatchStatus.Skipped -> {
                        skippedCount += 1
                        item.put("status", "skipped").put("reason", status.reason)
                    }
                    is PatchStatus.Unmountable -> {
                        unmountableCount += 1
                        item.put("status", "unmountable").put("reason", status.reason)
                    }
                    is PatchStatus.Failed -> {
                        failedCount += 1
                        item.put("status", "failed").put("reason", status.reason)
                    }
                }
                resultsArray.put(item)
            }

            emit(
                JSONObject()
                    .put("type", "done")
                    .put("outputPath", artifactPath)
                    .put("requestedOutputPath", requestedOutputPath)
                    .put("applied", appliedCount)
                    .put("failed", failedCount)
                    .put("skipped", skippedCount)
                    .put("unmountable", unmountableCount)
                    .put("nativeAbi", outcome.nativeAbi?.name ?: "ALL")
                    .put("totalDurationMs", outcome.metrics.totalDurationMs.toLong())
                    .put("results", resultsArray)
            )
        } catch (err: SdkError) {
            Log.e(TAG, "Reseam SdkError: ${err.problem} - ${err.message}", err)
            emit(
                JSONObject()
                    .put("type", "error")
                    .put("problem", err.problem.javaClass.simpleName)
                    .put("message", err.message)
            )
        } catch (err: Throwable) {
            Log.e(TAG, "Reseam host execution error", err)
            emit(
                JSONObject()
                    .put("type", "error")
                    .put("problem", err.javaClass.simpleName)
                    .put("message", err.message ?: err.toString())
            )
        }
    }

    private fun resolveWritableOutputPath(requestedPath: String): String {
        val target = File(requestedPath)
        val parent = target.parentFile
        if (parent != null) {
            try {
                if (!parent.exists()) parent.mkdirs()
                val probe = File(parent, ".rvx-write-probe-${UUID.randomUUID()}")
                probe.writeText("ok")
                probe.delete()
                return target.absolutePath
            } catch (_: Exception) {
            }
        }
        val stageDir = File(appContext.cacheDir, "reseam-stage-out").apply { mkdirs() }
        return File(stageDir, "${UUID.randomUUID()}-${target.name}").absolutePath
    }

    private fun runEventToJson(event: RunEvent): JSONObject = when (event) {
        is RunEvent.Info -> JSONObject()
            .put("type", "event")
            .put("kind", "info")
            .put("message", event.message)
        is RunEvent.PhaseStarted -> JSONObject()
            .put("type", "event")
            .put("kind", "phase")
            .put("phase", event.phase.name)
            .put("label", phaseDisplayLabel(event.phase))
        is RunEvent.PatchStarted -> JSONObject()
            .put("type", "event")
            .put("kind", "patch_started")
            .put("bundle", event.patch.bundle)
            .put("id", event.patch.id)
        is RunEvent.PatchLog -> JSONObject()
            .put("type", "event")
            .put("kind", "patch_log")
            .put("level", event.field0.level.name)
            .put("bundle", event.field0.patch.bundle)
            .put("id", event.field0.patch.id)
            .put("message", event.field0.message)
        is RunEvent.PatchFinished -> {
            val obj = JSONObject()
                .put("type", "event")
                .put("kind", "patch_finished")
                .put("bundle", event.patch.bundle)
                .put("id", event.patch.id)
            when (val status = event.status) {
                is PatchStatus.Applied -> obj.put("status", "applied")
                is PatchStatus.Skipped -> obj.put("status", "skipped").put("reason", status.reason)
                is PatchStatus.Unmountable -> obj.put("status", "unmountable").put("reason", status.reason)
                is PatchStatus.Failed -> obj.put("status", "failed").put("reason", status.reason)
            }
        }
        is RunEvent.PatchesReverted -> {
            val arr = JSONArray()
            for (p in event.patches) {
                arr.put("${p.bundle}/${p.id}")
            }
            JSONObject()
                .put("type", "event")
                .put("kind", "patches_reverted")
                .put("patches", arr)
        }
    }

    private fun phaseDisplayLabel(phase: PatchPhase): String = when (phase) {
        PatchPhase.OPEN_APK -> "Opening source APK"
        PatchPhase.LOAD_BUNDLES -> "Loading runtime & patch bundles"
        PatchPhase.VALIDATE_PATCHES -> "Validating patch compatibility & options"
        PatchPhase.APPLY_PATCHES -> "Applying bytecode & resource patches"
        PatchPhase.WRITE_UNSIGNED_ARTIFACTS -> "Writing patched artifacts"
        PatchPhase.LOAD_SIGNING_KEY -> "Preparing signing key"
        PatchPhase.REWRITE_OUTPUT -> "Assembling final APK package"
        PatchPhase.SIGN_ARTIFACTS -> "Signing patched APK"
    }

    private fun parsePatchOptions(
        rawOptions: Any?,
        specByName: Map<String, PatchSpec>,
        emit: ((JSONObject) -> Unit)? = null,
    ): Map<String, Map<String, OptionValue>> {
        val result = linkedMapOf<String, MutableMap<String, OptionValue>>()
        fun acceptOption(patchName: String, key: String, rawVal: Any) {
            val spec = specByName[patchName.lowercase()]
            val optionDecl = spec?.options?.firstOrNull { it.key == key }
            val typedValue = convertOptionValue(rawVal, optionDecl?.optionType) ?: return
            if (optionDecl != null && typedValue is OptionValue.Text) {
                val explicitValidValues = optionDecl.validValues
                val isClosedPresetOption = !optionDecl.allowsCustom || optionDecl.key.equals("iconType", ignoreCase = true)
                val allowedValues: Set<String>? = when {
                    explicitValidValues != null -> explicitValidValues.toSet()
                    isClosedPresetOption && optionDecl.presets.isNotEmpty() ->
                        optionDecl.presets.mapNotNull { preset ->
                            when (val v = preset.value) {
                                is OptionValue.Text -> v.field0
                                else -> null
                            }
                        }.toSet()
                    else -> null
                }
                if (allowedValues != null && allowedValues.isNotEmpty() && typedValue.field0 !in allowedValues) {
                    val warning = "Skipping unsupported option value '$key=${typedValue.field0}' for '$patchName' (using patch default)."
                    Log.w(TAG, warning)
                    emit?.invoke(
                        JSONObject()
                            .put("type", "event")
                            .put("kind", "info")
                            .put("message", warning)
                    )
                    return
                }
            }
            val map = result.getOrPut(patchName) { linkedMapOf() }
            map[key] = typedValue
        }
        if (rawOptions is JSONArray) {
            for (i in 0 until rawOptions.length()) {
                val entry = rawOptions.optJSONObject(i) ?: continue
                val patchName = entry.optString("patch", "").trim()
                val key = entry.optString("key", "").trim()
                if (patchName.isEmpty() || key.isEmpty() || !entry.has("value") || entry.isNull("value")) continue
                acceptOption(patchName, key, entry.get("value"))
            }
        } else if (rawOptions is JSONObject) {
            val patchKeys = rawOptions.keys()
            while (patchKeys.hasNext()) {
                val patchName = patchKeys.next()
                val nested = rawOptions.optJSONObject(patchName) ?: continue
                val optKeys = nested.keys()
                while (optKeys.hasNext()) {
                    val key = optKeys.next()
                    if (nested.isNull(key)) continue
                    acceptOption(patchName, key, nested.get(key))
                }
            }
        }
        return result
    }

    private fun convertOptionValue(raw: Any, expectedType: OptionType?): OptionValue? {
        return when (expectedType) {
            OptionType.BOOL -> when (raw) {
                is Boolean -> OptionValue.Bool(raw)
                is String -> raw.trim().lowercase().let {
                    when (it) {
                        "true", "1", "yes" -> OptionValue.Bool(true)
                        "false", "0", "no" -> OptionValue.Bool(false)
                        else -> null
                    }
                }
                else -> null
            }
            OptionType.INT -> when (raw) {
                is Number -> OptionValue.Int(raw.toLong())
                is String -> raw.trim().toLongOrNull()?.let { OptionValue.Int(it) }
                else -> null
            }
            OptionType.FLOAT -> when (raw) {
                is Number -> OptionValue.Float(raw.toDouble())
                is String -> raw.trim().toDoubleOrNull()?.let { OptionValue.Float(it) }
                else -> null
            }
            OptionType.PATH -> OptionValue.Path(raw.toString())
            OptionType.STRING_LIST -> when (raw) {
                is JSONArray -> OptionValue.TextList(jsonArrayToStrings(raw))
                is String -> OptionValue.TextList(
                    raw.split('\n', ',').map { it.trim() }.filter { it.isNotEmpty() }
                )
                else -> OptionValue.TextList(listOf(raw.toString()))
            }
            OptionType.STRING, null -> when (raw) {
                is Boolean -> OptionValue.Bool(raw)
                is Int -> OptionValue.Int(raw.toLong())
                is Long -> OptionValue.Int(raw)
                is Float -> OptionValue.Float(raw.toDouble())
                is Double -> OptionValue.Float(raw)
                is JSONArray -> OptionValue.TextList(jsonArrayToStrings(raw))
                else -> OptionValue.Text(raw.toString())
            }
        }
    }

    private fun jsonArrayToStrings(arr: JSONArray?): List<String> {
        if (arr == null) return emptyList()
        val list = ArrayList<String>(arr.length())
        for (i in 0 until arr.length()) {
            val s = arr.optString(i, "").trim()
            if (s.isNotEmpty()) list.add(s)
        }
        return list
    }

    private fun readAsciiLine(input: BufferedInputStream): String? {
        val baos = ByteArrayOutputStream()
        var b = input.read()
        if (b == -1) return null
        while (b != -1 && b != '\n'.code) {
            if (b != '\r'.code) baos.write(b)
            b = input.read()
        }
        return baos.toString("ISO-8859-1")
    }

    private data class ResolvedKeystoreMaterial(
        val privateKey: PrivateKey,
        val certificates: List<X509Certificate>,
        val certSha256: String,
        val subjectName: String,
        val sourceName: String,
    )

    private fun cleanupEphemeralReseamKeys(apkFile: File) {
        val parent = apkFile.parentFile ?: return
        val stem = apkFile.nameWithoutExtension
        parent.listFiles()?.forEach { candidate ->
            val name = candidate.name
            if (candidate.isFile && name.startsWith("$stem.") && (name.endsWith(".pk8") || name.endsWith(".der"))) {
                candidate.delete()
            }
        }
    }

    private fun isEcP256Key(key: PrivateKey): Boolean {
        val ecKey = key as? ECPrivateKey ?: return false
        return try {
            ecKey.params.curve.field.fieldSize == 256
        } catch (_: Throwable) {
            false
        }
    }

    private fun resignApkWithMaterial(
        apkFile: File,
        material: ResolvedKeystoreMaterial,
        emit: (JSONObject) -> Unit,
    ) {
        if (!apkFile.isFile) {
            throw IllegalStateException("Reseam output APK not found for signing: ${apkFile.absolutePath}")
        }
        val parent = apkFile.parentFile ?: appContext.cacheDir
        val signedTmp = File(parent, ".resign-${UUID.randomUUID()}.apk")
        try {
            emit(
                JSONObject()
                    .put("type", "event")
                    .put("kind", "info")
                    .put("message", "🔑 Signing APK with ${material.sourceName} (${material.subjectName} · SHA-256 ${material.certSha256.take(12)}…)…")
            )
            val signerConfig = ApkSigner.SignerConfig.Builder(
                material.sourceName,
                material.privateKey,
                material.certificates,
            ).build()
            ApkSigner.Builder(listOf(signerConfig))
                .setInputApk(apkFile)
                .setOutputApk(signedTmp)
                .setV1SigningEnabled(true)
                .setV2SigningEnabled(true)
                .setV3SigningEnabled(true)
                .setV4SigningEnabled(false)
                .setCreatedBy("RVext Patcher")
                .build()
                .sign()

            if (!signedTmp.isFile || signedTmp.length() <= 0L) {
                throw IllegalStateException("ApkSigner did not produce a valid signed APK.")
            }
            if (apkFile.exists() && !apkFile.delete()) {
                signedTmp.inputStream().use { input ->
                    apkFile.outputStream().use { output ->
                        input.copyTo(output)
                    }
                }
            } else if (!signedTmp.renameTo(apkFile)) {
                signedTmp.inputStream().use { input ->
                    apkFile.outputStream().use { output ->
                        input.copyTo(output)
                    }
                }
            }
        } finally {
            if (signedTmp.exists()) {
                signedTmp.delete()
            }
        }
    }

    private fun resolveSigningIdentity(
        keystorePath: String,
        keystorePassword: String,
        keystoreAlias: String,
        keystoreEntryPassword: String,
        signingKeyPath: String,
        signingCertPath: String,
        emit: (JSONObject) -> Unit,
    ): Pair<SigningIdentity?, ResolvedKeystoreMaterial?> {
        if (keystorePath.isNotEmpty()) {
            val ksFile = File(keystorePath)
            if (!ksFile.isFile) {
                throw IllegalStateException("Keystore file not found: $keystorePath")
            }
            val ksBytes = ksFile.readBytes()
            val ext = ksFile.extension.lowercase()
            val storeTypes = if (ext == "p12" || ext == "pfx") {
                listOf("PKCS12", "BKS", "JKS")
            } else {
                listOf("BKS", "PKCS12", "JKS")
            }
            val storePasses = if (keystorePassword.isNotEmpty()) {
                listOf(keystorePassword)
            } else {
                listOf("", "Morphe", "s3cur3p@ssw0rd", "ReVanced", "revanced", "android")
            }

            var openedStore: KeyStore? = null
            var usedStorePass = ""
            for (storeType in storeTypes) {
                val ks = try {
                    KeyStore.getInstance(storeType)
                } catch (_: Throwable) {
                    continue
                }
                for (pass in storePasses) {
                    try {
                        ksBytes.inputStream().use { ks.load(it, pass.toCharArray()) }
                        openedStore = ks
                        usedStorePass = pass
                        break
                    } catch (_: Throwable) {
                    }
                }
                if (openedStore != null) break
            }

            val ks = openedStore
                ?: throw IllegalStateException("Failed to open keystore (${ksFile.name}): check file format (.keystore/.p12/.jks) or password.")

            val alias = if (keystoreAlias.isNotEmpty()) {
                keystoreAlias
            } else {
                ks.aliases().toList().firstOrNull { ks.isKeyEntry(it) } ?: ""
            }
            if (alias.isEmpty() || !ks.containsAlias(alias)) {
                throw IllegalStateException("Key alias not found in keystore (${ksFile.name}).")
            }

            val entryPasses = if (keystoreEntryPassword.isNotEmpty()) {
                listOf(keystoreEntryPassword)
            } else {
                listOf(usedStorePass, "", "Morphe Key", "Morphe", "s3cur3p@ssw0rd", "ReVanced", "android").distinct()
            }
            var privateKey: PrivateKey? = null
            for (ep in entryPasses) {
                try {
                    val key = ks.getKey(alias, ep.toCharArray())
                    if (key is PrivateKey) {
                        privateKey = key
                        break
                    }
                } catch (_: Throwable) {
                }
            }
            val unlockedKey = privateKey
                ?: throw IllegalStateException("Failed to unlock private key for alias '$alias' in ${ksFile.name}.")
            val chain = ks.getCertificateChain(alias)
                ?.mapNotNull { it as? X509Certificate }
                ?.takeIf { it.isNotEmpty() }
                ?: listOfNotNull(ks.getCertificate(alias) as? X509Certificate)
            val cert = chain.firstOrNull()
                ?: throw IllegalStateException("X.509 certificate not found for alias '$alias'.")
            val certBytes = cert.encoded
            val certSha = sha256Hex(certBytes)
            val subjectName = cert.subjectX500Principal.name

            if (isEcP256Key(unlockedKey)) {
                val privBytes = unlockedKey.encoded
                    ?: throw IllegalStateException("ECDSA private key does not support PKCS#8 export.")
                val cacheDir = File(appContext.filesDir, "reseam-signing").apply { mkdirs() }
                val prefix = "ks-${certSha.take(16)}"
                val pk8File = File(cacheDir, "$prefix.pk8")
                val derFile = File(cacheDir, "$prefix.der")
                pk8File.writeBytes(privBytes)
                pk8File.setReadable(false, false)
                pk8File.setReadable(true, true)
                derFile.writeBytes(certBytes)
                derFile.setReadable(false, false)
                derFile.setReadable(true, true)

                emit(
                    JSONObject()
                        .put("type", "event")
                        .put("kind", "info")
                        .put("message", "🔑 APK Signature: $subjectName (SHA-256 ${certSha.take(12)}…) from ${ksFile.name}")
                )
                return SigningIdentity.Files(pk8File.absolutePath, derFile.absolutePath) to null
            }

            // Reseam native signer only accepts ECDSA P-256; for RSA/other keys (e.g. Morphe/Revancify BKS),
            // let Reseam emit the patched APK and re-sign it cleanly via Google's apksig after patching.
            emit(
                JSONObject()
                    .put("type", "event")
                    .put("kind", "info")
                    .put("message", "🔑 Preparing ${unlockedKey.algorithm} signature ($subjectName · SHA-256 ${certSha.take(12)}…) from ${ksFile.name}")
            )
            val material = ResolvedKeystoreMaterial(
                privateKey = unlockedKey,
                certificates = chain,
                certSha256 = certSha,
                subjectName = subjectName,
                sourceName = ksFile.name,
            )
            return null to material
        }

        if (signingKeyPath.isNotEmpty() && signingCertPath.isNotEmpty()) {
            val keyFile = File(signingKeyPath)
            val certFile = File(signingCertPath)
            val keyParent = keyFile.parentFile
            if (certFile.isFile) {
                val certSha = sha256Hex(certFile.readBytes())
                emit(
                    JSONObject()
                        .put("type", "event")
                        .put("kind", "info")
                        .put("message", "🔑 APK Signature: local certificate (SHA-256 ${certSha.take(12)}…)")
                )
            }
            val identity = if (keyParent != null && (!keyParent.exists() || !keyParent.canWrite())) {
                val fallbackDir = File(appContext.filesDir, "reseam-signing").apply { mkdirs() }
                SigningIdentity.Files(
                    File(fallbackDir, keyFile.name).absolutePath,
                    File(fallbackDir, certFile.name).absolutePath
                )
            } else {
                SigningIdentity.Files(signingKeyPath, signingCertPath)
            }
            return identity to null
        }
        return null to null
    }

    private fun loadSigningMaterialFromPk8Der(keyPath: String, certPath: String): ResolvedKeystoreMaterial {
        val keyFile = File(keyPath)
        val certFile = File(certPath)
        require(keyFile.isFile && certFile.isFile) { "Signing key/cert files not found for re-signing." }
        val keyBytes = keyFile.readBytes()
        val certBytes = certFile.readBytes()
        val cert = CertificateFactory.getInstance("X.509")
            .generateCertificate(certBytes.inputStream()) as X509Certificate
        val spec = PKCS8EncodedKeySpec(keyBytes)
        val privKey = listOf("EC", "RSA").firstNotNullOfOrNull { alg ->
            try {
                KeyFactory.getInstance(alg).generatePrivate(spec)
            } catch (_: Throwable) {
                null
            }
        } ?: throw IllegalStateException("Unsupported PKCS#8 private key algorithm.")
        return ResolvedKeystoreMaterial(
            privateKey = privKey,
            certificates = listOf(cert),
            certSha256 = sha256Hex(cert.encoded),
            subjectName = cert.subjectX500Principal.name,
            sourceName = certFile.name,
        )
    }

    private fun handleResignApk(rawJson: String, output: java.io.OutputStream) {
        var stagedTarget: File? = null
        try {
            val json = JSONObject(rawJson)
            val apkPath = json.getString("apkPath").trim()
            val requestedOut = json.optString("outputPath", apkPath).trim().ifEmpty { apkPath }
            val inputFile = File(apkPath)
            require(inputFile.isFile) { "APK not found for re-signing: $apkPath" }

            val isEphemeral = json.optBoolean("ephemeral", false)
            val keystorePath = json.optString("keystorePath", "").trim()
            val keystorePassword = json.optString("keystorePassword", "")
            val keystoreAlias = json.optString("keystoreAlias", "").trim()
            val keystoreEntryPassword = json.optString("keystoreEntryPassword", "")
            val signingKeyPath = json.optString("signingKeyPath", "").trim()
            val signingCertPath = json.optString("signingCertPath", "").trim()
            if (isEphemeral && keystorePath.isEmpty() && signingKeyPath.isEmpty()) {
                throw IllegalArgumentException(
                    "Compatibility dialog patch cannot re-sign with Ephemeral keystore mode. Switch Keystore mode to Persistent, Custom, or Unsigned."
                )
            }

            var lastMsg = ""
            val emitInfo: (JSONObject) -> Unit = { obj ->
                val m = obj.optString("message", "")
                if (m.isNotEmpty()) lastMsg = m
            }
            val (identity, ksMaterial) = resolveSigningIdentity(
                keystorePath = keystorePath,
                keystorePassword = keystorePassword,
                keystoreAlias = keystoreAlias,
                keystoreEntryPassword = keystoreEntryPassword,
                signingKeyPath = signingKeyPath,
                signingCertPath = signingCertPath,
                emit = emitInfo,
            )
            val material = ksMaterial ?: when (identity) {
                is SigningIdentity.Files -> loadSigningMaterialFromPk8Der(identity.key, identity.cert)
                else -> throw IllegalArgumentException("No signing keystore or identity available to re-sign patched APK.")
            }

            val targetPath = resolveWritableOutputPath(requestedOut)
            val targetFile = File(targetPath)
            if (targetFile.absolutePath != inputFile.absolutePath) {
                stagedTarget = targetFile
                inputFile.copyTo(targetFile, overwrite = true)
            }
            resignApkWithMaterial(targetFile, material, emitInfo)
            stagedTarget = null
            val ok = JSONObject()
                .put("status", "ok")
                .put("outputPath", targetFile.absolutePath)
                .put("message", lastMsg.ifEmpty { "🔑 Re-signed compatibility-patched APK cleanly (v1/v2/v3)." })
                .toString()
            writeSimpleResponse(output, 200, "OK", ok, "application/json; charset=utf-8")
        } catch (err: IllegalArgumentException) {
            stagedTarget?.delete()
            Log.w(TAG, "APK re-sign bad request: ${err.message}")
            val body = JSONObject()
                .put("error", err.message ?: err.javaClass.simpleName)
                .toString()
            writeSimpleResponse(output, 400, "Bad Request", body, "application/json; charset=utf-8")
        } catch (err: Throwable) {
            stagedTarget?.delete()
            Log.e(TAG, "APK re-sign error", err)
            val body = JSONObject()
                .put("error", err.message ?: err.javaClass.simpleName)
                .toString()
            writeSimpleResponse(output, 500, "Internal Server Error", body, "application/json; charset=utf-8")
        }
    }

    private fun resolveTofuTrustKeys(
        bundles: List<app.reseam.sdk.BundleMetadata>,
        requestedKeys: List<String>,
        localBundleFileNames: Set<String> = emptySet(),
        emit: (JSONObject) -> Unit,
    ): List<String> {
        val pinFile = File(appContext.filesDir, "reseam-trusted-keys.json")
        val pins = synchronized(this) {
            try {
                if (pinFile.isFile) JSONObject(pinFile.readText(Charsets.UTF_8)) else JSONObject()
            } catch (_: Throwable) {
                JSONObject()
            }
        }
        val normalizedRequested = requestedKeys.map { it.trim().lowercase() }.filter { it.isNotEmpty() }.toSet()
        val approved = linkedSetOf<String>()
        var dirty = false
        for (bundle in bundles) {
            val pubKey = bundle.publicKey.trim().lowercase()
            if (pubKey.isEmpty()) continue
            val label = bundle.name.ifEmpty { bundle.fileName }
            if (normalizedRequested.isNotEmpty() && pubKey !in normalizedRequested) {
                throw SecurityException(
                    "Reseam bundle '$label' key (${pubKey.take(12)}…) does not match the source's expected signing key."
                )
            }
            val isLocalBundle = File(bundle.fileName).name.lowercase() in localBundleFileNames
            val pinId = if (isLocalBundle) {
                "local:${File(bundle.fileName).name.lowercase()}"
            } else {
                label.trim().lowercase()
            }
            val pinned = pins.optString(pinId, "").trim().lowercase()
            if (pinned.isEmpty()) {
                pins.put(pinId, pubKey)
                dirty = true
                emit(
                    JSONObject()
                        .put("type", "event")
                        .put("kind", "info")
                        .put("message", "TOFU: pinned signing key for $label (${pubKey.take(12)}…)")
                )
            } else if (pinned != pubKey) {
                throw SecurityException(
                    "Reseam bundle signing key changed for '$label'! " +
                        "Expected pinned key ${pinned.take(12)}…, got ${pubKey.take(12)}…. " +
                        "Patching blocked to protect against tampered bundles."
                )
            } else {
                emit(
                    JSONObject()
                        .put("type", "event")
                        .put("kind", "info")
                        .put("message", "Verified pinned bundle signing key for $label (${pubKey.take(12)}…)")
                )
            }
            approved.add(pubKey)
        }
        if (dirty) {
            synchronized(this) {
                pinFile.writeText(pins.toString(2), Charsets.UTF_8)
                pinFile.setReadable(false, false)
                pinFile.setReadable(true, true)
                pinFile.setWritable(false, false)
                pinFile.setWritable(true, true)
            }
        }
        return if (approved.isNotEmpty()) approved.toList() else requestedKeys
    }

    private fun sha256Hex(bytes: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

    private fun writeSimpleResponse(
        output: java.io.OutputStream,
        code: Int,
        reason: String,
        body: String,
        contentType: String = "text/plain; charset=utf-8"
    ) {
        val bodyBytes = body.toByteArray(Charsets.UTF_8)
        val headers = "HTTP/1.1 $code $reason\r\nContent-Type: $contentType\r\nContent-Length: ${bodyBytes.size}\r\nConnection: close\r\n\r\n"
        output.write(headers.toByteArray(Charsets.US_ASCII))
        output.write(bodyBytes)
        output.flush()
    }
}
