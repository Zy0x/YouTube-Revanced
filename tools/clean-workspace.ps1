[CmdletBinding()]
param(
    [int]$KeepReleases = 2,
    [switch]$KeepCargoTarget,
    [switch]$KeepTemp
)

$ErrorActionPreference = 'Continue'
$projectRoot = Split-Path $PSScriptRoot -Parent

function Remove-IfExists([string]$Path) {
    if (Test-Path -LiteralPath $Path) {
        Remove-Item -LiteralPath $Path -Recurse -Force -ErrorAction SilentlyContinue
        if (-not (Test-Path -LiteralPath $Path)) {
            Write-Output "Cleaned: $Path"
        }
    }
}

$repoDisposables = @(
    'daemon/target',
    'android/app/build',
    'android/reseam-sdk/build',
    'android/.gradle',
    'android/.kotlin',
    'android/app/src/main/assets/bin',
    'build_out/release-validation',
    'build_out/patching-validation',
    'build_out/ci_artifacts',
    'build_out/daemon-8088.err.log',
    'build_out/daemon-8088.out.log',
    'build_out/ui-audit-index.txt',
    'build_out/storage-preview.py',
    'build_out/standalone-syntax.js',
    'tools/__pycache__',
    'web/.vercel',
    'imported-xisr',
    'ci_build'
)

foreach ($rel in $repoDisposables) {
    Remove-IfExists (Join-Path $projectRoot $rel)
}

Get-ChildItem -LiteralPath $projectRoot -Directory -Filter 'build_artifacts*' -ErrorAction SilentlyContinue | ForEach-Object {
    Remove-IfExists $_.FullName
}

$releasesRoot = Join-Path $projectRoot 'build_out/releases'
if ((Test-Path -LiteralPath $releasesRoot) -and ($KeepReleases -ge 1)) {
    $versionedDirs = @(Get-ChildItem -LiteralPath $releasesRoot -Directory | ForEach-Object {
        $parsed = $null
        if ([version]::TryParse($_.Name, [ref]$parsed)) {
            [PSCustomObject]@{ Dir = $_; Ver = $parsed }
        }
    } | Sort-Object Ver -Descending)

    if ($versionedDirs.Count -gt $KeepReleases) {
        $versionedDirs | Select-Object -Skip $KeepReleases | ForEach-Object {
            Remove-IfExists $_.Dir.FullName
        }
    }
}

if (-not $KeepCargoTarget) {
    Remove-IfExists 'F:\Dev\temp\YouTubeRevanced\cargo-target'
    Remove-IfExists 'F:\Dev\temp\reseam-src\target'
    Remove-IfExists 'F:\Dev\build-cache\reseam-src\target'
}

if (-not $KeepTemp) {
    Remove-IfExists 'F:\Dev\temp\YouTubeRevanced'
    Remove-IfExists 'F:\Dev\build-cache\temp'
}
