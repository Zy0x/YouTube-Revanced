#!/usr/bin/env bash
set -e

# ==============================================================================
# YouTube RVX Dynamic Cloud Builder
# ==============================================================================

TARGET_VERSION="${1:-recommended}"
PATCH_SOURCE="${2:-anddea}"
PATCH_TAG="${3:-dev}"
BUILD_MODE="${4:-test}"
CONFIG_JSON_PATH="${5:-config/golden-preset.json}"

echo "=========================================================="
echo "🚀 Starting Dynamic YouTube RVX Build"
echo "  Target Version : $TARGET_VERSION"
echo "  Patch Source   : $PATCH_SOURCE"
echo "  Patch Tag      : $PATCH_TAG"
echo "  Build Mode     : $BUILD_MODE"
echo "  Config File    : $CONFIG_JSON_PATH"
echo "=========================================================="

WORKDIR="$(pwd)"
BUILD_DIR="$WORKDIR/build_out"
mkdir -p "$BUILD_DIR"

# ------------------------------------------------------------------------------
# 1. Download Morphe CLI
# ------------------------------------------------------------------------------
echo "📦 Downloading Morphe CLI..."
CLI_JAR="$BUILD_DIR/morphe-cli.jar"
if [ ! -f "$CLI_JAR" ]; then
    CLI_RELEASE_URL="https://api.github.com/repos/MorpheApp/morphe-cli/releases"
    CLI_ASSET_URL=$(curl -sL "$CLI_RELEASE_URL" | jq -r '.[0].assets[] | select(.name | endswith(".jar")) | .browser_download_url' | head -n 1)
    if [ -z "$CLI_ASSET_URL" ] || [ "$CLI_ASSET_URL" = "null" ]; then
        CLI_ASSET_URL="https://github.com/MorpheApp/morphe-cli/releases/download/v1.18.0/morphe-desktop-1.18.0-all.jar"
    fi
    echo "  Downloading CLI from: $CLI_ASSET_URL"
    curl -sL -o "$CLI_JAR" "$CLI_ASSET_URL"
fi

# ------------------------------------------------------------------------------
# 2. Download Patch Bundle (.mpp) & Manifest According to Source
# ------------------------------------------------------------------------------
echo "📦 Downloading Patch Bundle ($PATCH_SOURCE)..."
PATCH_MPP="$BUILD_DIR/patches.mpp"
MANIFEST_JSON="$BUILD_DIR/patches-list.json"

# Read source metadata from config/sources.json
SOURCE_REPO=$(jq -r --arg src "$PATCH_SOURCE" '.[] | select(.id == $src) | .repository' "$WORKDIR/config/sources.json")
SOURCE_MANIFEST_URL=$(jq -r --arg src "$PATCH_SOURCE" '.[] | select(.id == $src) | .manifestUrl' "$WORKDIR/config/sources.json")

if [ -z "$SOURCE_REPO" ] || [ "$SOURCE_REPO" = "null" ]; then
    SOURCE_REPO="anddea/revanced-patches"
    SOURCE_MANIFEST_URL="https://raw.githubusercontent.com/anddea/revanced-patches/refs/heads/main/patches-list.json"
fi

echo "  Source Repository: $SOURCE_REPO"
echo "  Downloading Manifest: $SOURCE_MANIFEST_URL"
curl -sL -o "$MANIFEST_JSON" "$SOURCE_MANIFEST_URL"

if [ "$PATCH_TAG" = "dev" ] || [ "$PATCH_TAG" = "prerelease" ]; then
    echo "  Patch Channel: Prerelease (Dev)..."
    PATCH_RELEASE_URL="https://api.github.com/repos/$SOURCE_REPO/releases"
    PATCH_ASSET_URL=$(curl -sL "$PATCH_RELEASE_URL" | jq -r '.[] | select(.prerelease == true) | .assets[] | select(.name | (endswith(".mpp") or endswith(".jar") or endswith(".rvp"))) | .browser_download_url' | head -n 1)
    TAG_NAME=$(curl -sL "$PATCH_RELEASE_URL" | jq -r '.[] | select(.prerelease == true) | .tag_name' | head -n 1)
elif [ "$PATCH_TAG" = "latest" ] || [ "$PATCH_TAG" = "stable" ] || [ -z "$PATCH_TAG" ]; then
    echo "  Patch Channel: Stable (Latest)..."
    PATCH_RELEASE_URL="https://api.github.com/repos/$SOURCE_REPO/releases/latest"
    PATCH_ASSET_URL=$(curl -sL "$PATCH_RELEASE_URL" | jq -r '.assets[] | select(.name | (endswith(".mpp") or endswith(".jar") or endswith(".rvp"))) | .browser_download_url' | head -n 1)
    TAG_NAME=$(curl -sL "$PATCH_RELEASE_URL" | jq -r '.tag_name')
else
    # Specific release tag selected by user (e.g. v4.3.0, v4.3.1-dev.1)
    echo "  Fetching specific release tag: $PATCH_TAG..."
    PATCH_RELEASE_URL="https://api.github.com/repos/$SOURCE_REPO/releases/tags/$PATCH_TAG"
    PATCH_ASSET_URL=$(curl -sL "$PATCH_RELEASE_URL" | jq -r '.assets[] | select(.name | (endswith(".mpp") or endswith(".jar") or endswith(".rvp"))) | .browser_download_url' | head -n 1)
    TAG_NAME="$PATCH_TAG"
fi

# Fallback to latest if tag asset is not found or null
if [ -z "$PATCH_ASSET_URL" ] || [ "$PATCH_ASSET_URL" = "null" ]; then
    echo "  ⚠️ Patch asset not found for tag '$PATCH_TAG', falling back to latest release..."
    PATCH_RELEASE_URL="https://api.github.com/repos/$SOURCE_REPO/releases/latest"
    PATCH_ASSET_URL=$(curl -sL "$PATCH_RELEASE_URL" | jq -r '.assets[] | select(.name | (endswith(".mpp") or endswith(".jar") or endswith(".rvp"))) | .browser_download_url' | head -n 1)
    TAG_NAME=$(curl -sL "$PATCH_RELEASE_URL" | jq -r '.tag_name')
fi

echo "  Patch Release Tag: $TAG_NAME"
echo "  Downloading patch bundle file from: $PATCH_ASSET_URL..."
curl -sL -o "$PATCH_MPP" "$PATCH_ASSET_URL"

# ------------------------------------------------------------------------------
# 3. Dynamic YouTube Version Resolution
# ------------------------------------------------------------------------------
if [ "$TARGET_VERSION" = "recommended" ] || [ -z "$TARGET_VERSION" ]; then
    echo "🔍 Dynamically detecting recommended YouTube version..."
    python3 -m pip install -q packaging
    TARGET_VERSION=$(python3 "$WORKDIR/tools/patch_orchestrator.py" detect_version "$MANIFEST_JSON" "21.13.164")
    echo "  ✅ Detected version: $TARGET_VERSION"
fi

echo "🎯 Final Target Version: $TARGET_VERSION"
TODAY_CODE=$(date +"%Y%m%d")

if [ -z "${RVX_RELEASE_TAG:-}" ]; then
    RELEASE_TAG="$TARGET_VERSION"
else
    RELEASE_TAG="$RVX_RELEASE_TAG"
fi
if [[ "$RELEASE_TAG" != v* && "$RELEASE_TAG" != V* ]]; then
    RELEASE_TAG="v$RELEASE_TAG"
fi
if [[ ! "$RELEASE_TAG" =~ ^[vV][0-9]+(\.[0-9]+){1,3}(-R[0-9]+)?$ ]]; then
    echo "❌ Invalid RVX release tag: $RELEASE_TAG"
    exit 1
fi
RELEASE_BASE="${RELEASE_TAG#v}"
RELEASE_BASE="${RELEASE_BASE#V}"
RELEASE_BASE="${RELEASE_BASE%-R*}"
TARGET_BASE="${TARGET_VERSION#v}"
TARGET_BASE="${TARGET_BASE#V}"
if [ "$RELEASE_BASE" != "$TARGET_BASE" ]; then
    echo "❌ RVX release tag $RELEASE_TAG must use the selected YouTube version $TARGET_VERSION"
    exit 1
fi
RVX_RELEASE_TAG="$RELEASE_TAG"
export RVX_RELEASE_TAG
echo "  Release Identity: $RELEASE_TAG"

# ------------------------------------------------------------------------------
# 4. Download Stock YouTube APK (Multi-Fallback)
# ------------------------------------------------------------------------------
STOCK_APK="$BUILD_DIR/youtube-$TARGET_VERSION.apk"
if [ ! -f "$STOCK_APK" ]; then
    if [ -f "$WORKDIR/stock-youtube.apk" ]; then
        echo "📂 Using local stock APK provided..."
        cp "$WORKDIR/stock-youtube.apk" "$STOCK_APK"
    else
        echo "📥 Downloading Stock YouTube APK v$TARGET_VERSION..."
        python3 "$WORKDIR/tools/download-stock.py" "$TARGET_VERSION" "$STOCK_APK" || {
            echo "❌ Error: Failed to download Stock APK."
            exit 1
        }
    fi
fi

# ------------------------------------------------------------------------------
# 5. Build Dynamic Morphe CLI Arguments from Config
# ------------------------------------------------------------------------------
UPDATER_MPP="$BUILD_DIR/updater-check.mpp"
cp "$WORKDIR/updater-check-addon/bin/update-check.mpp" "$UPDATER_MPP"
UPDATE_CHECK_MPP="$UPDATER_MPP" RVX_RELEASE_TAG="$RVX_RELEASE_TAG" python3 "$WORKDIR/updater-check-addon/build_patch.py"

NONROOT_ARGS_FILE="$BUILD_DIR/nonroot_args.txt"
ROOT_ARGS_FILE="$BUILD_DIR/root_args.txt"

python3 "$WORKDIR/tools/patch_orchestrator.py" generate_args \
    "$MANIFEST_JSON" \
    "$TARGET_VERSION" \
    "$CONFIG_JSON_PATH" \
    "nonroot" \
    "$NONROOT_ARGS_FILE"

python3 "$WORKDIR/tools/patch_orchestrator.py" generate_args \
    "$MANIFEST_JSON" \
    "$TARGET_VERSION" \
    "$CONFIG_JSON_PATH" \
    "root" \
    "$ROOT_ARGS_FILE"

# ------------------------------------------------------------------------------
# 6. Execute Patching for Non-Root & Root
# ------------------------------------------------------------------------------
NONROOT_OUT="$BUILD_DIR/YouTube.RVX.$RELEASE_TAG-NonRoot.apk"
ROOT_PATCHED_APK="$BUILD_DIR/$TARGET_VERSION-Anddea.apk"

KEYSTORE_ARGS=()
CI_KEYSTORE="$BUILD_DIR/ci-nonroot.keystore"
if [ -n "${RVX_NONROOT_KEYSTORE_B64:-}" ]; then
    printf '%s' "$RVX_NONROOT_KEYSTORE_B64" | base64 -d > "$CI_KEYSTORE"
    chmod 600 "$CI_KEYSTORE"
    KEYSTORE_ARGS+=(--keystore="$CI_KEYSTORE")
    [ -n "${RVX_NONROOT_KEYSTORE_PASSWORD:-}" ] && KEYSTORE_ARGS+=(--keystore-password="$RVX_NONROOT_KEYSTORE_PASSWORD")
    [ -n "${RVX_NONROOT_KEYSTORE_ALIAS:-}" ] && KEYSTORE_ARGS+=(--keystore-entry-alias="$RVX_NONROOT_KEYSTORE_ALIAS")
    [ -n "${RVX_NONROOT_KEYSTORE_ENTRY_PASSWORD:-}" ] && KEYSTORE_ARGS+=(--keystore-entry-password="$RVX_NONROOT_KEYSTORE_ENTRY_PASSWORD")
    echo "🔑 Using persistent Non-Root signing keystore from CI secret."
fi

echo "⚡ Starting Non-Root patching process..."
mapfile -t NONROOT_ARGS < "$NONROOT_ARGS_FILE"
java -jar "$CLI_JAR" \
    patch \
    -f \
    -p "$PATCH_MPP" \
    -p "$UPDATER_MPP" \
    "${KEYSTORE_ARGS[@]}" \
    -o "$NONROOT_OUT" \
    -e "j-hc Update Check" \
    "${NONROOT_ARGS[@]}" \
    "$STOCK_APK" > "$BUILD_DIR/patch_nonroot.log" 2>&1 || {
        rm -f "$CI_KEYSTORE"
        echo "❌ Non-Root patch failed. Log:"
        cat "$BUILD_DIR/patch_nonroot.log"
        exit 1
    }
rm -f "$CI_KEYSTORE"
echo "✅ Non-Root APK completed: $NONROOT_OUT"

echo "⚡ Starting Root patching process..."
mapfile -t ROOT_ARGS < "$ROOT_ARGS_FILE"
java -jar "$CLI_JAR" \
    patch \
    -f \
    -p "$PATCH_MPP" \
    -o "$ROOT_PATCHED_APK" \
    "${ROOT_ARGS[@]}" \
    "$STOCK_APK" > "$BUILD_DIR/patch_root.log" 2>&1 || {
        echo "❌ Root patch failed. Log:"
        cat "$BUILD_DIR/patch_root.log"
        exit 1
    }
echo "✅ Root APK completed: $ROOT_PATCHED_APK"

# ------------------------------------------------------------------------------
# 7. Package Flashable Magisk/KernelSU/APatch .zip Module
# ------------------------------------------------------------------------------
echo "📦 Packaging Flashable Magisk/KernelSU/APatch .zip module..."
MODULE_DIR="$BUILD_DIR/magisk_package"
rm -rf "$MODULE_DIR"
mkdir -p "$MODULE_DIR/youtube"
mkdir -p "$MODULE_DIR/META-INF/com/google/android"

LEGACY_TPL="$WORKDIR/tools/legacy-module-template"
cp "$LEGACY_TPL/customize.sh" "$MODULE_DIR/"
cp "$LEGACY_TPL/service.sh" "$MODULE_DIR/"
cp "$LEGACY_TPL/action.sh" "$MODULE_DIR/"
cp "$LEGACY_TPL/uninstall.sh" "$MODULE_DIR/"
cp "$LEGACY_TPL/META-INF/com/google/android/update-binary" "$MODULE_DIR/META-INF/com/google/android/"
cp "$LEGACY_TPL/META-INF/com/google/android/updater-script" "$MODULE_DIR/META-INF/com/google/android/"

mkdir -p "$MODULE_DIR/webroot"
# The root module must serve the real WebUI from the daemon's disk-first path.
# The old webroot/index.html was only an iframe launcher and looped back to itself.
cp -r "$WORKDIR/web/." "$MODULE_DIR/webroot/"

if [ -d "$WORKDIR/bin" ]; then
    mkdir -p "$MODULE_DIR/bin"
    cp -r "$WORKDIR/bin/"* "$MODULE_DIR/bin/" 2>/dev/null || true
fi

cp "$STOCK_APK" "$MODULE_DIR/youtube/$TARGET_VERSION.apk"
cp "$ROOT_PATCHED_APK" "$MODULE_DIR/$TARGET_VERSION-Anddea.apk"

cat <<EOF > "$MODULE_DIR/module.prop"
id=YouTube-RVX
name=YouTube RVX
version=$RELEASE_TAG
versionCode=$TODAY_CODE
author=ReVanced Team
description=YouTube RVX ($TAG_NAME) magisk module build with ReVanced Builder by Noir (@ThuandMuda)
updateJson=https://raw.githubusercontent.com/Zy0x/YouTube-Revanced/main/update.json
EOF

MODULE_ZIP="$BUILD_DIR/YouTube.RVX.$RELEASE_TAG.zip"
rm -f "$MODULE_ZIP"

if [ -f "$WORKDIR/bin/rvx-daemon" ]; then
    echo "⚡ Creating Flashable Module ZIP via native Rust Pack..."
    "$WORKDIR/bin/rvx-daemon" pack --modpath "$MODULE_DIR" --output "$MODULE_ZIP"
elif cargo --version >/dev/null 2>&1; then
    echo "⚡ Creating Flashable Module ZIP via native Rust Pack..."
    cargo run --release --manifest-path "$WORKDIR/daemon/Cargo.toml" -- pack --modpath "$MODULE_DIR" --output "$MODULE_ZIP"
else
    echo "📦 Packaging Flashable Module ZIP via fallback zip..."
    (cd "$MODULE_DIR" && zip -r9 -q "$MODULE_ZIP" .)
fi

echo "✅ Flashable Module completed: $MODULE_ZIP"

echo "=========================================================="
echo "🎉 Build Successfully Completed!"
echo "  Non-Root APK: $(ls -lh "$NONROOT_OUT" | awk '{print $5}')"
echo "  Root Module : $(ls -lh "$MODULE_ZIP" | awk '{print $5}')"
echo "=========================================================="
