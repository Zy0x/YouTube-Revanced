[CmdletBinding()]
param(
    [string]$AndroidSdk = $env:ANDROID_SDK_ROOT,
    [string]$JavaHome = $env:JAVA_HOME,
    [string]$GradleExecutable,
    [switch]$SkipNativeBuild,
    [switch]$IncludeDeviceTestVariant,
    [switch]$IncludeEmulatorVariant,
    [int]$KeepReleases = 2,
    [switch]$KeepBuildCache
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$sharedManifestPath = 'E:\Data\GitHub\Shared\AndroidToolchain\toolchain.json'
$sharedTc = $null
$sharedBp = $null
if (Test-Path -LiteralPath $sharedManifestPath) {
    $sharedManifest = Get-Content -LiteralPath $sharedManifestPath -Raw | ConvertFrom-Json
    $sharedTc = $sharedManifest.toolchain
    $sharedBp = $sharedManifest.buildProfile
}

if (-not $PSBoundParameters.ContainsKey('AndroidSdk')) {
    $AndroidSdk = if ($sharedTc -and $sharedTc.androidSdkDir) { $sharedTc.androidSdkDir } elseif ($env:ANDROID_SDK_ROOT) { $env:ANDROID_SDK_ROOT } else { $env:ANDROID_HOME }
}
if (-not $AndroidSdk) { throw 'Set ANDROID_SDK_ROOT or pass -AndroidSdk.' }
$toolchains = Split-Path $AndroidSdk -Parent
if (-not $PSBoundParameters.ContainsKey('JavaHome')) {
    $preferredJdk = if ($sharedTc -and $sharedTc.jdkDir -and (Test-Path -LiteralPath (Join-Path $sharedTc.jdkDir 'bin/java.exe'))) {
        $sharedTc.jdkDir
    } else {
        $jdk25 = Join-Path $toolchains 'jdk-25'
        if (Test-Path -LiteralPath (Join-Path $jdk25 'bin/java.exe')) { $jdk25 } else { Join-Path $toolchains 'jdk-17' }
    }
    $JavaHome = $preferredJdk
}
if (-not $GradleExecutable) {
    $gradleVer = if ($sharedTc -and $sharedTc.gradleVersion) { $sharedTc.gradleVersion } else { '9.9.4' }
    $gradleCacheBase = if ($sharedTc -and $sharedTc.gradleCacheDir) { $sharedTc.gradleCacheDir } else { 'F:\Dev\build-cache\gradle' }
    $sharedGradleDist = Get-ChildItem (Join-Path $gradleCacheBase "wrapper\dists\gradle-$gradleVer-bin") -Filter 'gradle.bat' -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
    $installedGradle = Get-Command gradle -ErrorAction SilentlyContinue
    $GradleExecutable = if ($sharedGradleDist) { $sharedGradleDist.FullName } elseif ($installedGradle) { $installedGradle.Source } else { Join-Path $toolchains 'gradle-8.7/bin/gradle.bat' }
}
if (-not (Test-Path -LiteralPath (Join-Path $JavaHome 'bin/java.exe'))) { throw "JDK was not found at $JavaHome." }
if (-not (Test-Path -LiteralPath $GradleExecutable)) { throw 'Gradle was not found; pass -GradleExecutable.' }

# Guard against stale user-level env vars leaking to F:\AutoGram (Rules 17/20/21)
$gradleCacheDir = if ($sharedTc -and $sharedTc.gradleCacheDir) { $sharedTc.gradleCacheDir } else { 'F:\Dev\build-cache\gradle' }
$androidUserHome = if ($sharedTc -and $sharedTc.androidUserHome) { $sharedTc.androidUserHome } else { 'F:\Dev\build-cache\android-user-home' }
$tempRoot = if ($sharedTc -and $sharedTc.tempRoot) { $sharedTc.tempRoot } else { 'F:\Dev\temp' }
$projectTempDir = Join-Path $tempRoot 'YouTubeRevanced\gradle-tmp'
$launcherXmxMb = if ($sharedBp -and $sharedBp.launcherXmxMb) { [int]$sharedBp.launcherXmxMb } else { 1024 }
New-Item -ItemType Directory -Force -Path $gradleCacheDir, $androidUserHome, $projectTempDir | Out-Null

$env:JAVA_HOME = $JavaHome
$env:ANDROID_SDK_ROOT = $AndroidSdk
$env:ANDROID_HOME = $AndroidSdk
$env:GRADLE_USER_HOME = $gradleCacheDir
$env:ANDROID_USER_HOME = $androidUserHome
$env:ANDROID_AVD_HOME = Join-Path $androidUserHome 'avd'
$env:GRADLE_OPTS = "-Djava.io.tmpdir=$projectTempDir -Xmx${launcherXmxMb}m -XX:+UseG1GC"
if ($env:RUSTUP_HOME -match 'F:[\\/]AutoGram') { Remove-Item Env:RUSTUP_HOME -ErrorAction SilentlyContinue }
if ($env:CARGO_HOME -match 'F:[\\/]AutoGram') { Remove-Item Env:CARGO_HOME -ErrorAction SilentlyContinue }

# Rule 21: BelowNormal priority & adaptive worker count
try { [System.Diagnostics.Process]::GetCurrentProcess().PriorityClass = [System.Diagnostics.ProcessPriorityClass]::BelowNormal } catch {}
$twoWorkersMinRamGb = if ($sharedBp -and $sharedBp.adaptiveTwoWorkersMinFreeRamGb) { [double]$sharedBp.adaptiveTwoWorkersMinFreeRamGb } else { 5.0 }
$maxWorkersCap = if ($sharedBp -and $sharedBp.maxWorkersCap) { [int]$sharedBp.maxWorkersCap } else { 2 }
$freeRamGb = [math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1MB, 2)
$javaCount = @(Get-Process -Name java -ErrorAction SilentlyContinue).Count
$gradleWorkers = if ($freeRamGb -ge $twoWorkersMinRamGb -and $javaCount -le 2) { $maxWorkersCap } else { 1 }
$versionMatch = [regex]::Match((Get-Content (Join-Path $projectRoot 'android/app/build.gradle') -Raw), 'versionName\s+"([^"]+)"')
if (-not $versionMatch.Success) { throw 'Android versionName was not found.' }
$version = $versionMatch.Groups[1].Value
$releaseDirectory = Join-Path $projectRoot "build_out/releases/$version"
New-Item -ItemType Directory -Force -Path $releaseDirectory | Out-Null

$cargoTargetDir = if ($env:CARGO_TARGET_DIR) {
    $env:CARGO_TARGET_DIR
} elseif (Test-Path -LiteralPath 'F:\Dev') {
    $devTarget = 'F:\Dev\temp\YouTubeRevanced\cargo-target'
    New-Item -ItemType Directory -Force -Path $devTarget | Out-Null
    $env:CARGO_TARGET_DIR = $devTarget
    $devTarget
} else {
    Join-Path $projectRoot 'daemon/target'
}

function Invoke-Checked([string]$Executable, [string[]]$Arguments) {
    & $Executable @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Executable failed with exit code $LASTEXITCODE" }
}

# Prefer the centralized E:\Data\GitHub\_Signing directory (Rule 17) so builds across
# Windows accounts use the same persistent release key. Never regenerate an existing key or commit secrets.
$centralSigningDirectory = 'E:\Data\GitHub\_Signing\rvx-patcher'
$sharedSigningDirectory = Join-Path $toolchains 'signing/rvx-patcher'
$userSigningDirectory = Join-Path $env:USERPROFILE '.android/rvx-patcher'
$signingDirectory = if ($env:RVX_SIGNING_DIR) {
    $env:RVX_SIGNING_DIR
} elseif (Test-Path -LiteralPath (Join-Path $centralSigningDirectory 'release.p12')) {
    $centralSigningDirectory
} elseif (Test-Path -LiteralPath (Join-Path $sharedSigningDirectory 'release.p12')) {
    $sharedSigningDirectory
} elseif (Test-Path -LiteralPath (Join-Path $userSigningDirectory 'release.p12')) {
    $userSigningDirectory
} else {
    $centralSigningDirectory
}
$keystore = Join-Path $signingDirectory 'release.p12'
$signingProperties = Join-Path $signingDirectory 'signing.properties'
if ((Test-Path -LiteralPath $keystore) -xor (Test-Path -LiteralPath $signingProperties)) {
    throw "Signing files are incomplete in $signingDirectory. Restore the original pair; do not replace the key."
}
if (-not (Test-Path -LiteralPath $keystore)) {
    New-Item -ItemType Directory -Force -Path $signingDirectory | Out-Null
    $acl = New-Object System.Security.AccessControl.DirectorySecurity
    $acl.SetAccessRuleProtection($true, $false)
    $identity = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
    $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($identity, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
    $systemSid = New-Object System.Security.Principal.SecurityIdentifier('S-1-5-18')
    $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($systemSid, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
    Set-Acl -LiteralPath $signingDirectory -AclObject $acl
    $randomBytes = New-Object byte[] 32
    $generator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $generator.GetBytes($randomBytes)
    $generator.Dispose()
    $password = [BitConverter]::ToString($randomBytes).Replace('-', '')
    $env:RVX_KEY_SETUP_PASSWORD = $password
    try {
        Invoke-Checked (Join-Path $JavaHome 'bin/keytool.exe') @('-genkeypair', '-storetype', 'PKCS12', '-keystore', $keystore, '-alias', 'rvx-patcher', '-keyalg', 'RSA', '-keysize', '3072', '-validity', '10000', '-dname', 'CN=RVext Patcher', '-storepass:env', 'RVX_KEY_SETUP_PASSWORD', '-keypass:env', 'RVX_KEY_SETUP_PASSWORD')
        $settings = @(
            "storeFile=$($keystore.Replace('\', '/'))",
            "storePassword=$password",
            'keyAlias=rvx-patcher',
            "keyPassword=$password"
        ) -join "`n"
        [System.IO.File]::WriteAllText($signingProperties, $settings)
    } finally {
        Remove-Item Env:RVX_KEY_SETUP_PASSWORD -ErrorAction SilentlyContinue
        $password = $null
        $settings = $null
    }
    Write-Output "Created the fixed release signing key: $keystore"
} else {
    Write-Output "Using the existing release signing key: $keystore"
}

Push-Location $projectRoot
try {
    Invoke-Checked 'node' @('tools/build-single-html.mjs')
    Invoke-Checked 'node' @('--test', 'tools/test-ui.mjs')
    Invoke-Checked 'node' @('tools/sync-web-assets.mjs')
    $runtimeNdk = Get-ChildItem (Join-Path $AndroidSdk 'ndk') -Directory | Sort-Object { [version]$_.Name } -Descending | Select-Object -First 1
    if (-not $runtimeNdk) { throw 'Android NDK was not found.' }
    $abiTargets = @(
        @{ Abi = 'arm64-v8a'; Triple = 'aarch64-linux-android'; CxxLib = 'aarch64-linux-android/libc++_shared.so'; AssetsFallback = $true }
    )
    if ($IncludeEmulatorVariant) {
        $abiTargets += @{ Abi = 'x86_64'; Triple = 'x86_64-linux-android'; CxxLib = 'x86_64-linux-android/libc++_shared.so'; AssetsFallback = $false }
    }

    if (-not $SkipNativeBuild) {
        $env:ANDROID_NDK_HOME = $runtimeNdk.FullName
        $cargoTools = Join-Path $toolchains 'cargo-tools/bin'
        if (Test-Path -LiteralPath $cargoTools) { $env:PATH = "$cargoTools;$env:PATH" }
        foreach ($entry in $abiTargets) {
            $abi = $entry.Abi
            $triple = $entry.Triple
            $sysroot = (& rustc --print sysroot 2>$null | Select-Object -First 1)
            if (-not ($sysroot -and (Test-Path -LiteralPath (Join-Path $sysroot.Trim() "lib/rustlib/$triple")))) {
                & rustup target add $triple | Out-Null
            }
            $nativeLog = Join-Path $releaseDirectory "native-build-$abi.log"
            Push-Location (Join-Path $projectRoot 'daemon')
            $nativeErrorPreference = $ErrorActionPreference
            try {
                # Windows PowerShell 5 treats redirected native stderr as errors.
                # Cargo writes progress there even when the build succeeds.
                $ErrorActionPreference = 'Continue'
                & cargo ndk -t $abi --platform 26 build --release *> $nativeLog
                $nativeExit = $LASTEXITCODE
            } finally {
                $ErrorActionPreference = $nativeErrorPreference
                Pop-Location
            }
            if ($nativeExit -ne 0) { throw "Native $abi build failed. See $nativeLog" }
            Write-Output "Native $abi release build completed."

            $reseamLib = Join-Path $projectRoot "android/app/src/main/jniLibs/$abi/libreseam.so"
            if (-not (Test-Path -LiteralPath $reseamLib)) {
                & (Join-Path $PSScriptRoot 'build-reseam-cli.ps1') -AndroidSdk $AndroidSdk -JavaHome $JavaHome -Abis @($abi)
            }
        }
    }

    foreach ($entry in $abiTargets) {
        $abi = $entry.Abi
        $triple = $entry.Triple
        $native = Join-Path $cargoTargetDir "$triple/release/rvx-daemon"
        if (-not (Test-Path -LiteralPath $native)) { throw "Build the $abi native core first ($native)." }
        $jniDirectory = Join-Path $projectRoot "android/app/src/main/jniLibs/$abi"
        New-Item -ItemType Directory -Force -Path $jniDirectory | Out-Null
        Copy-Item -LiteralPath $native -Destination (Join-Path $jniDirectory 'librvx_daemon.so') -Force
        $cxxRuntime = Join-Path $runtimeNdk.FullName "toolchains/llvm/prebuilt/windows-x86_64/sysroot/usr/lib/$($entry.CxxLib)"
        if (-not (Test-Path -LiteralPath $cxxRuntime)) { throw "Android C++ runtime was not found for $abi." }
        Copy-Item -LiteralPath $cxxRuntime -Destination (Join-Path $jniDirectory 'libc++_shared.so') -Force
        $reseamLib = Join-Path $projectRoot "android/app/src/main/jniLibs/$abi/libreseam.so"
        if (-not (Test-Path -LiteralPath $reseamLib)) {
            throw "Missing Reseam native binary for $abi ($reseamLib). Run tools/build-reseam-cli.ps1 -Abis @('$abi')."
        }
        if ($entry.AssetsFallback) {
            $binDirectory = Join-Path $projectRoot 'android/app/src/main/assets/bin'
            New-Item -ItemType Directory -Force -Path $binDirectory | Out-Null
            Copy-Item -LiteralPath $native -Destination (Join-Path $binDirectory 'rvx-daemon') -Force
            Copy-Item -LiteralPath $reseamLib -Destination (Join-Path $binDirectory 'reseam') -Force
        }
    }

    $buildTools = Get-ChildItem (Join-Path $AndroidSdk 'build-tools') -Directory | Sort-Object { [version]$_.Name } -Descending | Select-Object -First 1
    $apkSigner = Join-Path $buildTools.FullName 'apksigner.bat'
    $artifacts = @()
    Push-Location (Join-Path $projectRoot 'android')
    try {
        Invoke-Checked $GradleExecutable @(':app:assembleRelease', '-PrvxAbis=arm64-v8a', '--no-daemon', "--max-workers=$gradleWorkers", '--console=plain')
        $releaseApk = Join-Path $releaseDirectory "RVext-Patcher-$version-release.apk"
        Copy-Item -LiteralPath 'app/build/outputs/apk/release/app-release.apk' -Destination $releaseApk -Force
        Invoke-Checked $apkSigner @('verify', '--verbose', '--print-certs', $releaseApk)
        $artifacts += $releaseApk
        if ($IncludeDeviceTestVariant) {
            Invoke-Checked $GradleExecutable @(':app:assembleRelease', '-PrvxAbis=arm64-v8a', '-PrvxApplicationId=com.rvext.patcher.qa', '-PrvxAppLabel=RVext Patcher Uji', '-PrvxPreferRoot=false', '--no-daemon', "--max-workers=$gradleWorkers", '--console=plain')
            $testApk = Join-Path $releaseDirectory "RVext-Patcher-$version-infinix-test-release.apk"
            Copy-Item -LiteralPath 'app/build/outputs/apk/release/app-release.apk' -Destination $testApk -Force
            Invoke-Checked $apkSigner @('verify', '--verbose', '--print-certs', $testApk)
            $artifacts += $testApk
        }
        if ($IncludeEmulatorVariant) {
            Invoke-Checked $GradleExecutable @(':app:assembleRelease', '-PrvxAbis=x86_64', '-PrvxPreferRoot=true', '--no-daemon', "--max-workers=$gradleWorkers", '--console=plain')
            $emuApk = Join-Path $releaseDirectory "RVext-Patcher-$version-emulator-x86_64-release.apk"
            Copy-Item -LiteralPath 'app/build/outputs/apk/release/app-release.apk' -Destination $emuApk -Force
            Invoke-Checked $apkSigner @('verify', '--verbose', '--print-certs', $emuApk)
            $artifacts += $emuApk
        }
    } finally { Pop-Location }
    $hashes = $artifacts | ForEach-Object {
        $stream = [System.IO.File]::OpenRead($_)
        $sha256 = [System.Security.Cryptography.SHA256]::Create()
        try {
            $digest = [BitConverter]::ToString($sha256.ComputeHash($stream)).Replace('-', '').ToLowerInvariant()
        } finally {
            $stream.Dispose()
            $sha256.Dispose()
        }
        "$digest  $([System.IO.Path]::GetFileName($_))"
    }
    $hashes | Set-Content -LiteralPath (Join-Path $releaseDirectory 'SHA256SUMS.txt')
    Remove-Item -Path (Join-Path $releaseDirectory 'native-build-*.log') -Force -ErrorAction SilentlyContinue
    if (-not $KeepBuildCache) {
        & (Join-Path $PSScriptRoot 'clean-workspace.ps1') -KeepReleases $KeepReleases
    }
    Write-Output "Release artifacts: $releaseDirectory"
} finally { Pop-Location }
