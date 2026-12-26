[CmdletBinding()]
param(
    [string]$AndroidSdk = $env:ANDROID_SDK_ROOT,
    [string]$JavaHome = $env:JAVA_HOME,
    [string]$SourceDir = $(Join-Path $env:TEMP 'reseam-src'),
    [string]$ReseamTag = 'v1.7.0',
    [string[]]$Abis = @('arm64-v8a'),
    [switch]$KeepTarget
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
if (-not $AndroidSdk) { $AndroidSdk = $env:ANDROID_HOME }
if (-not $AndroidSdk) { throw 'Set ANDROID_SDK_ROOT or pass -AndroidSdk.' }
$toolchains = Split-Path $AndroidSdk -Parent
if (-not $JavaHome) {
    $jdk25 = Join-Path $toolchains 'jdk-25'
    $JavaHome = if (Test-Path -LiteralPath (Join-Path $jdk25 'bin/java.exe')) { $jdk25 } else { Join-Path $toolchains 'jdk-17' }
}
$env:JAVA_HOME = $JavaHome
$env:ANDROID_SDK_ROOT = $AndroidSdk
$env:ANDROID_HOME = $AndroidSdk

if (-not $PSBoundParameters.ContainsKey('SourceDir') -and (Test-Path -LiteralPath 'F:\Dev')) {
    $SourceDir = 'F:\Dev\temp\reseam-src'
}
$ndk = Get-ChildItem (Join-Path $AndroidSdk 'ndk') -Directory | Sort-Object { [version]$_.Name } -Descending | Select-Object -First 1
if (-not $ndk) { throw 'Android NDK was not found.' }
$env:ANDROID_NDK_HOME = $ndk.FullName
$cargoTools = Join-Path $toolchains 'cargo-tools/bin'
if (Test-Path -LiteralPath $cargoTools) { $env:PATH = "$cargoTools;$env:PATH" }

if (-not (Test-Path -LiteralPath (Join-Path $SourceDir 'Cargo.toml'))) {
    git clone --depth 1 --branch $ReseamTag https://git.reseam.app/reseam/reseam.git $SourceDir
    if ($LASTEXITCODE -ne 0) { throw 'Failed to clone Reseam/reseam' }
}

Push-Location $SourceDir
try {
    $boltffiVersion = (Get-Content '.boltffi-version' -Raw).Trim()
    if (-not (Get-Command boltffi -ErrorAction SilentlyContinue)) {
        & cargo install --root (Join-Path $toolchains 'cargo-tools') boltffi_cli --version "=$boltffiVersion" --locked
        if ($LASTEXITCODE -ne 0) { throw 'Failed to install boltffi_cli' }
    }
    if (-not (Test-Path -LiteralPath 'patch-api/generated/jni/registration.c')) {
        & cargo xtask regen patch-api
        if ($LASTEXITCODE -ne 0) { throw 'Failed to generate Reseam JNI bridge' }
    }
    if (-not (Test-Path -LiteralPath 'build/runtime/app/reseam-app-runtime.dex')) {
        $prevErr = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        & ./gradlew.bat :app-runtime:stage --no-daemon --console=plain
        $gradExit = $LASTEXITCODE
        $ErrorActionPreference = $prevErr
        if ($gradExit -ne 0) { throw 'Failed to stage reseam-app-runtime.dex' }
    }

    $targetMap = @{
        'arm64-v8a' = 'aarch64-linux-android'
        'x86_64'    = 'x86_64-linux-android'
    }

    foreach ($abi in $Abis) {
        $triple = $targetMap[$abi]
        if (-not $triple) { throw "Unsupported Reseam ABI: $abi" }
        & rustup target add $triple | Out-Null
        $prevErr = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        & cargo ndk -t $abi --platform 26 build --release -p reseam-cli --bin reseam
        $ndkExit = $LASTEXITCODE
        $ErrorActionPreference = $prevErr
        if ($ndkExit -ne 0) { throw "Failed to build reseam-cli for $abi" }

        $built = Join-Path $SourceDir "target/$triple/release/reseam"
        $jniDir = Join-Path $projectRoot "android/app/src/main/jniLibs/$abi"
        New-Item -ItemType Directory -Force -Path $jniDir | Out-Null
        Copy-Item -LiteralPath $built -Destination (Join-Path $jniDir 'libreseam.so') -Force
        if ($abi -eq 'arm64-v8a') {
            $binDir = Join-Path $projectRoot 'android/app/src/main/assets/bin'
            New-Item -ItemType Directory -Force -Path $binDir | Out-Null
            Copy-Item -LiteralPath $built -Destination (Join-Path $binDir 'reseam') -Force
        }
        Write-Output "Built libreseam.so for $abi"
    }
} finally {
    Pop-Location
    if (-not $KeepTarget) {
        Remove-Item -LiteralPath (Join-Path $SourceDir 'target') -Recurse -Force -ErrorAction SilentlyContinue
    }
}
