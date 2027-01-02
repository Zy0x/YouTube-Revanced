# RVext Patcher Changelog

> Release history for the **RVext Patcher** application (Android APK, Rust daemon, & WebUI). For **YouTube RVext** APK/module release notes, see [changelog.md](../changelog.md).

## v2.2.38 (2027-01-02)
- **Process-Scoped Daemon Lifecycle Fix (Prevents Port 8089 Origin Switch & Asset Races):**
  - **Shared `DaemonManager` State (`DaemonManager.kt`):** Moved `startMutex`, `process`, `sharedReseamHostServer`, `restartInProgress`, `sharedVerifiedRootAccess`, and `sharedActivePort` into `companion object` so Activity recreations (rotation or Light/Dark mode changes) no longer race `extractWebAssets()` on `web.tmp` or falsely restart the healthy daemon on `127.0.0.1:8088` onto `127.0.0.1:8089` (which caused saved WebView configurations to appear missing/stale).

## v2.2.37 (2027-01-02)
- **Light Mode & Navigation Polish, Splash Icon Contrast, Stamp Safety & Landscape Layout:**
  - **Light-Mode Splash System Bars (`MainActivity.kt`):** Extracted `applySystemBars(color, useDarkIcons)` and invoked it during `setupLayout()` so Light-mode cold launches and theme-switch recreations use dark status/navigation bar icons instead of invisible white icons on cream backgrounds.
  - **Step 1 Back Button Returns Returning Users to Home (`web/js/ui-navigation.js`):** Fixed `RVXHandleBackGesture()` so pressing Android Back on Step 1 returns returning users (`STATE.setupCompleted === true`) straight to Home instead of showing `"Press back again to exit"` over the bottom dock.
  - **Configured-App Hydration Indicator & Cleaner Menu Labels:** Added a centered `Loading saved configuration…` pill on `#wizardStep2.is-hydrating-saved` so opening a configured app never shows a blank screen, and simplified wizard menu copy (`Home`, `Terminal view`, `Export offline WebUI`, `App info`) to match Home.
  - **Landscape Home & Light-Mode `Settings` Contrast:** Tightened short-height landscape Home spacing (preserving 44px minimum touch targets) so `Search apps…` and the full `All | Configured · N | N apps` filter bar sit cleanly above the dock; fixed `Settings` `.runtime-summary-panel` and section header contrast in Light mode; added a crisp custom SVG chevron on Step 2's `Sort` selector for both themes.
  - **Fallback Stamp Safety (`DaemonManager.kt`):** In `extractWebAssets()` fallback copy branches, `.web-assets-stamp` is now deleted before copying and written only after copying completes so a partial write can never prevent re-extraction on the next launch.

## v2.2.36 (2027-01-02)
- **Full Audit Follow-Up: Atomic Asset Swaps, Stable Source Ordering, Safe Configured-App Hydration & Simpler UX:**
  - **Atomic Web Asset Swap (`DaemonManager.kt`):** Staged existing `web/` as `web.old` before renaming `web.tmp` into place, restoring `web.old` automatically if `renameTo` fails instead of deleting `web/` first.
  - **No Mid-View Source Reordering & Full 360dp Version Visibility:** Froze the visible Step 2 source order while the picker modal is open so background metadata refreshes no longer shift `Anddea Patches` below `Morphe Official`, broke timestamp ties with `isDefault` first, and allowed `.source-item-latest` / `.source-item-latest-version` to wrap cleanly so long local bundle versions (e.g. `5.0.0-yt21.51.370`) are never cut off at `360dp`.
  - **Prevented Accidental Tap on `Start patching` When Opening Configured Apps:** Added `skipAutoOpenPicker` during `openAppSetupWizard` hydration so the Step 2 Source Picker modal no longer flashes open while loading a saved config and jumps directly to Step 8 (where `Start patching` sits at the same bottom-right position).
  - **Accurate Global `Sources` Counts & Pinned Sheet Footers:** Fixed the global `Sources` modal displaying `0` patches when not yet cached for the current app (now checks `sourceManifestCache` and displays `—` when unloaded) and displaying all catalog apps instead of the active source's supported app count. Pinned `App info` and `Settings` headers/footers so `Close` stays accessible without scrolling.
  - **Landscape Home Ergonomics & Complete English Localization:** Compacted Home header, `Build readiness`, and bottom dock in short-height landscape mode (`max-height: 560px`) so the app list remains visible and scrollable. Translated the last two Indonesian strings (`daemon/src/api/releases.rs` rate-limit error and `web/js/api-releases.js` API limit status) and simplified `App info` / `Settings` copy (`Clean cache`, `GitHub token (optional)`, `Morphe Engine` / `Reseam Engine`, clearer local connection hint).

## v2.2.35 (2027-01-02)
- **Live-Device Critical Fixes & Simpler, Cleaner UX:**
  - **Stale Root Daemon Fix on In-Place APK Upgrades (`DaemonManager.kt`):** Tracked `nativeLibraryDir` and APK `lastUpdateTime` alongside process ownership so upgrading or reinstalling the APK (even with the same version string) cleanly restarts any surviving root daemon with the new `RVX_NATIVE_LIBDIR` (`libreseam.so`) and fresh `ReseamHostServer` bridge — fixing false `Reseam unavailable` readiness warnings after upgrades. Web asset extraction now also stages into `web.tmp` before replacing `web/` atomically.
  - **Fixed `Source Details` Local Bundle Crash & 360dp Horizontal Clipping:** Local bundle overrides no longer attempt to fetch `local:<slug>-<hash>/patches-list.json` from `raw.githubusercontent.com`; both `Compatibility` and `Patch List` tabs now read patches directly from the local bundle (or prompt clearly to tap `Load patches`). Fixed implicit CSS Grid overflow in `.source-details-panel` and local override cards so `Remove`, filenames, and `Load local bundle` stay completely visible and tappable on `360dp` phones.
  - **Zero Raw `local:` Hash Leaks & Simpler Labels:** Routed Step 2 `Releases` footer (`Selected:`) and release dropdown options through `formatReleaseDisplayTag`, shortened Step 2 source release prefixes (`Latest ·` / `Local ·`) so version numbers remain legible, simplified Step 2 local release subtitles (no duplicate filename/hash clutter), changed cryptic `Partial` header badge to `Cached`, and simplified standalone APK environment labels (`On-device (Root)` / `On-device (Non-root)`).
  - **Light Theme, Landscape & Modal Polish:** Fixed `Version` label/value collision in the global `Sources` modal; made bottom navigation docks opaque in both Dark & Light modes and Portrait & Landscape so scrolled cards no longer bleed through; darkened modal backdrops; combined Home `All | Configured` filter chips and comma-formatted app count onto a single row; fixed muddy grey `.btn-card-edit` button in Light mode; added breathing room around `App Info` action pills and `Release Notes` inline code; softened double focus outline on `Settings` theme selector; and updated Step 7 Output copy for both modes.
  - **Complete English Localization:** Translated remaining leftover strings across WebUI and daemon (`Guest`, `GitHub temporarily rate-limited requests`, `Not an RVX Root WebUI`, `signing.keystore`, `Invalid module JSON payload`, `Saved location`).

## v2.2.34 (2027-01-02)
- **Full Live-Device UI/UX Audit & Patching Workflow Polish:**
  - **Home Screen Brand Header, Balanced Readiness Grid & Configured Filter:** Restored the RVext Patcher logo and title in the Home top bar, balanced the 5-card Build readiness grid (spanning the odd trailing card full width), added quick `All` / `Configured` filter chips when configured apps exist, added a search icon with neutral placeholder contrast, and tightened configured app subtitles onto clean single lines.
  - **Searchable Global Sources Modal & Modal Breathing Room:** Added live search and clear controls inside the global Sources modal (for browsing 300+ sources), moved active source details above the list, switched the source list to single-column cards so names never truncate harshly, and added scroll padding in Sources/Settings modals so bottom actions never clip tightly against the footer.
  - **Clean Local Bundle Display Labels (No Raw Hashes):** Added a shared `formatReleaseDisplayTag` formatter so Step 2 source cards, active source details, Source Details, Release Notes, App Info, Step 3 APK Version subtitles, and Step 8 Review display clean local release labels instead of synthetic `local:<slug>-<hash>` identifiers.
  - **Preserved Version & Selection on Re-Confirming Active Release:** Fixed a workflow bug where returning to Releases on Step 2 and confirming the already-loaded release cleared the selected APK version and patch selections.
  - **Hydration Guard, Visual Consistency & Complete English Localization:** Guarded Step 2 while opening a configured app to prevent accidental clicks during auto-hydration to Step 8; fixed Step 5 `With Options` segmented filter overflow on narrow `360dp` phones and ensured `All` keeps a `>=44px` hit width; fixed distorted checked `.morphe-switch` thumbs in Sources modal; aligned App Info key/value rows cleanly; compacted Home `All | Configured` filter pills; increased modal backdrop/z-index so bottom dock never bleeds through; prevented mid-word path wraps in Step 8 Storage location; removed redundant `(Local) · Local bundle` label in Step 8; keyed Android `DaemonManager` web-asset extraction stamp by APK `lastUpdateTime` so reinstalled builds always refresh UI assets; converted Step 3's `Installed on device` badge to a theme-aware rounded pill (Dark & Light contrast); reshaped Step 6's `Hide Android compatibility dialog` and `Include GitHub Update Notifier` toggles so descriptions span full card width with styled pills; aligned Home filter bar ARIA semantics (`role="group"`), widened the header dropdown menu to avoid awkward line wraps; centered Step 8's `Start patching` CTA, matched Back button geometry across steps, removed duplicate `Final output` copy, and cleaned up remaining untranslated strings (`Guest`, `Options:`, `Stable`, `Opening download/GitHub`) and `(s)`/`(es)` pluralization across the WebUI.

## v2.2.33 (2027-01-02)
- **Per-Source Local Patch Bundle Overrides & Standalone Local Sources:**
  - **Attach Local `.mpp` / `.reseam` Bundles Per Source:** Attach custom or self-built patch bundles directly onto any existing source (e.g., Anddea Patches) or add standalone local sources, with patch/option/version lists parsed directly from the local bundle, isolated local key pinning that preserves upstream keys, and one-tap revert/cleanup when removing overrides or custom sources.
  - **Accurate Morphe CLI v2.8+ Parsing & Runtime Retry:** Fixed parser handling for the first `INFO: Name:` line, `Possible values:` presets, multiline option descriptions, and `Version codes:` subsections. Uninspected local bundles now stay in the Releases modal with a clear `Load patches` action (`>=44px` touch target) instead of advancing with an empty patch list or overwriting cached upstream manifests.
- **Optional Android Compatibility Dialog Adjustment (Default Off):**
  - **Opt-In Manifest SDK Cap:** Added an optional `hideCompatDialog` patcher toggle (default OFF) that caps `targetSdkVersion` / `compileSdkVersion` to avoid Android's first-launch compatibility dialog on preview-SDK target APKs (e.g., `targetSdk 37` on Android 14), followed by 16 KB-aligned repackaging and re-signing with clear feedback when re-signing is unavailable in Ephemeral keystore mode.

## v2.2.32 (2026-12-29)
- **Universal Cross-Engine GitHub Update Notifier & Dynamic DEX-Safe Release Tagging:**
  - **Works on Both Morphe & Reseam (Non-root):** Extended the optional `GitHub Update Notifier` (`j-hc Update Check`) beyond `.mpp`-only builds. When enabled with Reseam in Non-root mode, the daemon automatically runs a lightweight ~8-second Morphe post-pass (`--exclusive -f`) using the same signing keystore (preserving/applying APK v2 signatures and consistent upgrade keys).
  - **Dynamic Release Revision / Tag (Zero On-Device Compiler Needed):** Converted `update-check.mpp` to use a fixed 32-byte DEX-safe tag slot (`__RVXTAG:~~~~~~~~~~~~~~~~~~~~~~~`). At build time, the Rust daemon validates and writes the release tag (e.g. `v21.45.90` or `v21.45.90-R1`) directly into `extensions/jhc.mpe` and recomputes DEX SHA-1 & Adler-32 headers — no `javac`/`d8` required on Android.
  - **Optional Tag Input & Preflight Readiness:** Added a `Release revision / tag (optional)` input (`maxlength="23"`, `>=44px` touch target) in Step 6 across all engines and updated dependency preflight planning to report `Morphe Update-Check Helper` and `Java Runtime` when Reseam runs with Update Notifier enabled.

## v2.2.31 (2026-12-27)
- **Morphe Desktop v2.8.0 Upgrade & Cross-Mode Keystore Ownership Fix:**
  - **Morphe CLI v2.8.0 (SHA-256 Pinned):** Upgraded the default Morphe patching engine from `v2.7.0` to `v2.8.0` with its official pinned release digest, automatically refreshing older cached engines on the next check.
  - **Cross-Mode App Ownership Healing:** Ensured `morphe.keystore` (`0600`), `keystore/` (`0700`), runtime metadata files (`.daemon_port`, `.daemon_token`, `reseam-trusted-keys.json`), and app directories (`config`, `build_out`, `web`) are consistently owned by the app UID when created or healed in Root mode, preventing permission errors when switching to Non-root mode.

## v2.2.30 (2026-12-27)
- **Morphe CLI Option Binding Order Fix:**
  - **Corrected `-e` Before `-O` Ordering:** Updated per-patch option serialization so each enabled patch emits `-e <patch>` immediately before its scoped `-O<key>=<value>` options, matching Morphe CLI v2.7.0 runtime parsing verified live on device and eliminating cross-patch `"option does not exist"` warnings when multiple patches carry custom options.

## v2.2.29 (2026-12-27)
- **Morphe CLI Option Scoping & Add-on Bundle Isolation + `360px` Mobile Polish:**
  - **Per-Patch Morphe `-O` Ordering Fix:** Added `morphe_options` scoping so Morphe CLI v2.7+ receives each patch's `-O<key>=<value>` arguments immediately before its matching `-e <patch>` (preventing options from binding onto the last enabled patch in picocli repeating groups).
  - **Update Notifier Bundle Isolation:** Moved the optional non-root `update-check.mpp` (`j-hc Update Check`) and secondary bundle `-p` groups after the primary bundle's `-d`/`-e`/`-O` flags so patch selections and options never spill across bundles.
  - **Narrow Phone (`360px`) UI Polish:** Added the missing icon glyph to **Open Dashboard & Diagnostics**, kept Step 5 preset (`Recommended · 91`) and `With Options` filter pills comfortably padded on single lines, and trimmed narrow header status width so `RVext Patcher` stays readable.

## v2.2.28 (2026-12-26)
- **Zero-Copy Reuse of Verified Imported Stock APKs in Automatic Mode:**
  - **Automatic Discovery of Captured APKs:** When `Automatic` stock mode runs (and `Re-download` is not toggled), the daemon now also checks `cache/stock/custom/` after strict manifest, clean-stock, and official-signer verification (`StockSourceKind::ImportedCustom`), reusing previously captured in-app browser/shared/custom APKs in place without duplicating 200+ MB on device storage.
  - **Active-Build Safety:** Prevented imported-APK callbacks from interrupting a running build session and surfaced clear Step 8 status (`Verified imported stock APK ready in cache`).

## v2.2.27 (2026-12-26)
- **Resilient In-App Browser Capture After Low-Memory Daemon Restart:**
  - **Zero Lost Downloads:** `StockBrowserActivity` now hands the completed download file directly back to `MainActivity` instead of uploading to `127.0.0.1:8088` while the browser Activity is active. If Android kills the local daemon under memory pressure while heavy upstream pages are open, `MainActivity` automatically restarts the daemon (serialized with a `Mutex`) and validates/imports the downloaded APK without losing it.
  - **Temp Cache Hygiene:** Automatically cleans up orphaned `browser-stock-*` / `shared-stock-*` cache files older than 1 hour on app startup while always deleting active temp files after verification or cancellation.

## v2.2.26 (2026-12-26)
- **Interactive In-App Browser with Auto-Capture, Open With / Share Import & FAB Polish:**
  - **User-Controlled In-App Stock Browser (`StockBrowserActivity`):** When a mirror requires browser verification (e.g., APKMirror Cloudflare challenge), **Download in browser** opens the release page inside a visible, interactive in-app browser (toolbar with Close, Back, Reload, and External Browser; zero privileged JS bridges; HTTPS-only navigation; DPI & rotation safe). When you tap Download, the app captures the file directly into app cache, validates package/version/clean-stock signature via the local daemon, stores it in `cache/stock/custom/`, and returns straight to Step 8 ready to patch — with inline errors if the wrong variant is picked and automatic temp-file cleanup.
  - **Open With / Share → RVext Patcher:** Added Android `ACTION_VIEW` and `ACTION_SEND` handlers for `.apk`, `.xapk`, `.apkm`, and `.apks` files so downloads from Chrome or any file manager can be sent straight into RVext Patcher (supporting both cold-start and warm-start delivery).
  - **Step 8 FAB Clearance:** Increased bottom padding and adjusted the floating Back-to-Top button inset so resource badges stay clear when scrolled.

## v2.2.25 (2026-12-26)
- **Live Non-Root Switch Fix & UI Polish:**
  - **Automatic Root ↔ Non-Root Daemon Switch:** `DaemonManager` now detects when root access is revoked or granted while a daemon instance is still alive, gracefully shuts down the stale daemon via the local session token (no root required to stop it), and respawns in the matching access mode.
  - **Accurate Non-Root App Info Labels:** Added `'nonroot-app'` (`Non-root app sandbox`), switched `Local Root WebUI` / `Root/native` labels to `Local Non-root WebUI` / `Non-root/native` when running without root, displayed the active engine (`Reseam` vs `Morphe`), and showed `Not selected` instead of `Checking...` when no app is chosen.
  - **Patch Count & Overlay Clearance Fixes:** Cleared stale auto-loaded patch count subtitles when switching to an app without a saved draft, and lifted floating toast notifications above the bottom navigation dock.

## v2.2.24 (2026-12-26)
- **Non-Root Stock APK Resilience, Browser Verification Handoff & Clean Installed-App Reuse:**
  - **Clean Installed Stock Reuse (No Root Required):** Added optional read-only `installed_apk_path` detection for clean, non-split installed APKs matching the selected package and version (copied into isolated `cache/stock/` after full manifest/signature/clean-stock validation). Bind-mounted or already-patched `base.apk` files are safely skipped without deletion.
  - **Legacy Root Backup Compatibility:** Extended module `ori/` backup lookup to check both `<package>-<version>.apk` and legacy `<version>.apk` (strictly validated before use; silently skipped when running without root).
  - **Clear Mirror Verification Detection & 1-Tap Browser Handoff:** Detected upstream browser-verification (Cloudflare challenge) responses immediately instead of failing with opaque `HTTP 403` errors, surfaced `directDownloadAvailable` and `manualDownloadUrl` in Step 8 Review and build failure recovery, and added **Open APKMirror** (`#btnReviewOpenManualStock` / `#btnOpenManualStockUrl`) buttons so users can download older releases in their own browser and import them via **Custom file**.

## v2.2.23 (2026-12-26)
- **Hardening, DPI & Display-Size Resilience, Startup Speed, UX Polish & Offline PWA Fix:**
  - **Security & Build Integrity:** Strengthened local session verification, restricted static file serving strictly to WebUI assets, validated package identifiers and module notification text, tightened custom keystore upload handling (private `0600` storage, zero plaintext password persistence in browser storage), enforced signing verification across split APK bundles (`.xapk`/`.apkm`/`.apks`), and fixed AAPT2 `isSplitRequired` detection.
  - **Reliability & Storage Hygiene:** Added automatic patching-state recovery on unexpected errors, 20-minute build execution timeouts, UTF-8-safe HTML slicing, ring-buffer patch logs (latest 5,000 lines retained), workspace-aware stock downloads/imports/cache cleanup (blocked while patching), concurrent-safe ZIP staging with Unix execute permissions (`0755`), microSD storage support, and self-protection preventing root installs from deleting the active daemon module directory or clobbering unrelated apps.
  - **Android DPI, Font-Scale & Lifecycle Survival:** Added `PatchForegroundService` (`dataSync`) so builds stay alive when backgrounded; added `smallestScreenSize|uiMode|density|fontScale` to `configChanges` so changing Android DPI, Display Size, Font Scale, or Dark/Light theme never kills an active build; enabled WebView accessibility zoom with `viewport-fit=cover`; added a Retry button on startup failure; respected theme color on splash (faster reveal); added APK/bundle/keystore file-chooser compatibility; detected KernelSU Next & SukiSU; and skipped re-extracting unchanged web assets on launch while excluding ~2.8 MB of web-only files from APK assets.
  - **UX, Navigation, Touch Targets (`>=44px`), Contrast & PWA:** Fixed Step 2 Back-gesture & Escape stacking, Step 5 sticky search pinning, scroll locking on classic version/patch screens & TUI, landscape height layout, safe-area inset preservation, Light & Dark Mode WCAG contrast issues, `>=44×44px` mobile touch targets, mobile modal performance (`backdrop-filter` off + `prefers-reduced-motion`), unified JSON preset import/export, Morphe shared patch option forwarding & build-key tracking, Module Maker per-app defaults & validation, Reseam GmsCore recommendation, full English localization (`en-US` dates), and offline PWA caching (`ignoreSearch: true`, synced `?v=2.2.23`, separate `any`/`maskable` manifest icons).

## v2.2.22 (2026-12-26)
- **Full Dependency & Toolchain Upgrade (Android Catalog, Rust Crates & NDK r30 LTS):**
  - **Android Dependencies & Portable Version Catalog:** Added `android/gradle/libs.versions.toml` (aligned with `AGP 9.5.3` / `Kotlin 2.5.0`) and upgraded all libraries to latest stable: `core-ktx 1.20.0`, `appcompat 1.8.0`, `lifecycle-runtime-ktx 2.11.1`, `webkit 1.18.0`, `material 1.14.0`, `kotlinx-coroutines-android 1.11.0`, `okhttp 5.5.1`, `apksig 9.5.3`, and `shizuku 13.1.5`.
  - **Rust Daemon Crates:** Upgraded `axum 0.8.9`, `tower-http 0.7.1`, `rust-embed 8.14.0`, `zip 9.10.1`, `sha2 0.11.3`, `getrandom 0.4.4`, `clap 4.6.x`, `flate2 1.1.x`, `tar 0.4.47`, `tracing 0.1.45`, `tokio-stream 0.1.19`, and `anyhow 1.0.105` (adapted `getrandom::fill`, `zip` `Result<Cow<str>, ZipError>` entry names, and `sha2 0.11` hex formatting). Kept `reqwest 0.12` (`rustls-tls` / `ring`) intentionally because `reqwest 0.13` mandates `rustls-platform-verifier` (JVM JNI init) and `aws-lc-sys`/`cmake`, whereas the standalone daemon runs without a JVM.
  - **Build Script Defaults & NDK:** Updated `build-android-release.ps1` and `build-reseam-cli.ps1` to default to `JDK 25` and Gradle `9.9.4` (with fallback), and installed Android NDK `30.0.16248370` (r30 LTS) alongside `r27`.

## v2.2.21 (2026-12-26)
- **Root-to-Non-Root File Ownership Healing, Closed Preset Guard & Progress Screen Polish:**
  - **Root → Non-Root Transition Fix:** Added `ensure_app_owned_path` across `patcher.rs` (`files/app/` & staged Root APK), `release_cache.rs` (`files/cache/*.json`), and `DaemonManager.healAppDirOwnershipIfRoot` so files written while running with Root never lock out a later non-root daemon (`u0_a438`) with `Permission denied`.
  - **Closed Preset Guard (`iconType`):** Updated `ReseamHostServer.parsePatchOptions` to validate `iconType` preset values even when an upstream `.reseam` manifest omits `allows_custom = false`, preventing legacy imported presets (`iconType = "cairo"`) from breaking `overlayButtonsPatch`.
  - **Stale Reap Safety:** `DaemonManager.killStaleDaemonProcesses` now forcefully stops any `/proc` scan process that exceeds its 2s timeout so it cannot race against a newly spawned daemon.
  - **Progress UI & Localization Polish:** Updated the completed/failed/cancelled progress title (`Build completed` / `Build failed` / `Build cancelled`), displayed `${applied} applied` on completion to match summary counters, allowed `.progress-title-row` to wrap cleanly on narrow mobile viewports, and translated `Patch log saved:` and `Cancelled`.

## v2.2.20 (2026-12-26)
- **Per-Patch Option Scoping (`overlayButtonsPatch` Fix), Stale Daemon Reaping & UI Localization Polish:**
  - **Critical Fix (Cross-Patch Option Key Collision):** Scoped patch options per patch (`selectedOptionsByPatch`) across option editing, preset export/import, draft persistence, and payload generation instead of flattening all defaults into `STATE.selectedOptions`. Previously, `Shorts icon style`'s default `iconType = "cairo"` leaked into `Overlay buttons` (which only accepts `bold`, `rounded`, or `thin`), causing `overlayButtonsPatch` to skip its PNG drawables and fail with `drawable/playlist_repeat_button: @drawable/yt_outline_arrow_repeat_1_white_24 is not defined in the resource table`.
  - **Host Option Validation (Defense-in-Depth):** Added allowed-value checks in `ReseamHostServer.parsePatchOptions` when a patch option specifies `validValues` or closed `presets` (`allowsCustom = false`), logging a warning and falling back to the patch default instead of crashing.
  - **Stale Daemon Cleanup on App Upgrade:** `DaemonManager.startDaemon()` now reaps any orphaned `librvx_daemon.so` process for the same `modpath` left behind by a previous app version before spawning the new daemon, keeping the default port `8088` clean across updates.
  - **English Localization & Copy Polish:** Translated remaining Indonesian strings (`Resource readiness`, `Resetting dependent patch(es)`, `patches selected`, `Choice for`, `Use Android package format`, `Applied preset`, `Refreshing…`, `Processing:`), pluralized `patch`/`patches` counters, and kept Step 8's start button subtitle compact and cache-aware (`Build APK from cache` / `Download & build APK`).

## v2.2.19 (2026-12-26)
- **Reseam Kotlin 2.5 ABI Fix (`NoSuchMethodError: PointMatch.invoke$default`), Unconditional TOFU Pinning & UI Polish:**
  - **Critical Fix (`android/reseam-sdk/build.gradle`):** Restored `-jvm-default=no-compatibility` (reverted `-jvm-default=disable` introduced during the AGP 9.5.3 / Kotlin 2.5.0 toolchain migration) so `app.reseam.patch.PointMatch.invoke$default` and interface default methods match `.reseam` bundles (fixing `conversionContextPatch` failures on Root & Non-Root).
  - **Unconditional TOFU Pinning:** Updated `ReseamHostServer` so Ed25519 signing keys are always verified and pinned in `reseam-trusted-keys.json` even when the upstream release manifest supplies `reseamPublicKey`.
  - **Keystore `chown` Guard:** Guarded `ensure_private_file_for_app` to skip missing files (eliminating `chown: No such file or directory` noise before first-run key generation) and paths outside private app storage (protecting user-selected custom keystores).
  - **English Localization & Review Polish:** Translated remaining Indonesian labels across Home/Wizard/Advanced Settings/Review resource rows (`Configured`, `Root mode`, `Reseam Engine`, `Patch bundle`, `Compatibility metadata`, `Final output`, `GitHub Update Notifier`), and made the Step 8 start button subtitle reflect cache readiness (`Build APK from cache` vs `Download & build APK`).

## v2.2.18 (2026-12-25)
- **Security Hardening, Official Stock Verification, ABI Visibility & Reliability Polish:**
  - **Private Signing Keys:** Moved persistent `morphe.keystore` and Reseam `reseam.pk8`/`reseam.der` into private app storage (`filesDir/keystore/`, `0600`) with one-time migration from legacy shared paths, and eliminated `chmod 0444` world-readable permissions on signing keys (`chown` to app UID when running as root).
  - **TOFU Bundle Key Pinning:** Added Trust-On-First-Use Ed25519 public-key pinning (`reseam-trusted-keys.json`, `0600`) in `ReseamHostServer`, blocking tampered or unexpectedly re-signed `.reseam` bundles.
  - **Curated Stock Sources & Signer Verification:** Reordered automatic stock APK downloads to prioritize **APKMirror → APKPure → F-Droid → Aptoide → Appteka**; added pure-Rust APK Signing Block v2/v3 SHA-256 verification rejecting known patcher keys (`CN=Morphe`) and mismatched official signatures (e.g., YouTube & YT Music).
  - **Disk-Streamed Container Scan & Stock ABI Badges:** Replaced in-memory `.xapk`/`.apkm`/`.apks` scanning with disk-streamed temporary files to avoid OOM on low-RAM devices, and exposed detected stock ABIs (`Universal · 4 ABIs` vs partial/single-ABI warning) in Step 8 Review.
  - **Failure Logs, Cache Auto-Prune & Cleanup:** Saved failure logs automatically to `Workspace/logs/last-failed-<App>.log` (`FAILED_LOG_PATH|`), auto-pruned old cached stock APK versions after successful builds, preserved `cache/stock/` during routine cache cleanup, localized remaining Indonesian log messages to English, and resolved all daemon `dead_code` warnings.

## v2.2.17 (2026-12-25)
- **Strict Stock vs. Patched APK Isolation, Direct Custom Picker & Re-download Option:** Prevented already-patched APKs (e.g., bind-mounted `*-RVext` `base.apk` containing `assets/reseam/` or `assets/morphe/`) from ever being copied or reused as clean stock APKs; isolated automatic stock caches into `Workspace/cache/stock/` and user-picked custom APKs into `Workspace/cache/stock/custom/` with automatic cleanup of poisoned legacy cache entries; allowed automatic Root mode to recover untouched backups from `/data/adb/modules/*-RVext/ori/` instead of mounted `base.apk`; replaced blind folder scanning in custom mode with a direct **Automatic / Custom file** picker on Step 8 Review; and added a one-tap **Re-download** control (with **Use cached** cancel) when a valid cached stock APK exists in Automatic mode.

## v2.2.16 (2026-12-25)
- **Reseam Engine & Android SDK Upgrade (`v1.4.0` → `v1.7.0`):** Upgraded the embedded Reseam Kotlin SDK (`patch-api`, `sdk-kotlin`, generated `ReseamSdk.kt` / `ReseamPatcher.kt`), runtime string tables, and native Android binaries (`libreseam-sdk-native.so` and `libreseam.so` for `arm64-v8a` and `x86_64`) to **`v1.7.0`**, adding full support for newer `.reseam` patch bundles (including `SettingCodeKt.onOptionImage` required by `anddea/revanced-patches v5.0.0+`). Preserved the `v2.2.15` universal CPU ABI preservation fix and logged `nativeAbi` in patch completion events.

## v2.2.15 (2026-12-25)
- **Universal CPU ABI Preservation Fix (ARMv7 / 32-bit Support):** Fixed a bug where Reseam builds silently stripped `armeabi-v7a`, `x86`, and `x86_64` native libraries down to `arm64-v8a` only—even when architecture trimming was disabled or all 4 ABIs were checked. Removed the `Build.SUPPORTED_ABIS` fallback in `ReseamHostServer`, normalized all-4-ABI selections to empty (`[]` = keep all ABIs) across WebUI, daemon (`reseam_runner.rs` & `patcher.rs`), and Android host bridge, fixed `state.js` so `stripLibs` defaults to `false` on fresh installs, logged `CPU ABI preservation` explicitly during patching, and clarified the Reseam ABI note in Advanced Settings.

## v2.2.14 (2026-12-22)
- **Progress Screen Scrolling Fix, Split APK Bundle (`.xapk`/`.apkm`/`.apks`) Support & Android W^X Java Launcher:** Fixed `#screenProgress.active` viewport overflow so failure notices, dependency cards, result actions, and logs scroll smoothly above the bottom dock on mobile screens; enabled APKPure `.xapk` resolution when no standalone `.apk` exists (e.g., Twitter/X `12.53.0-prod.01`); added split container inspection, local cache detection, and `Pick APK / Bundle from device` support across **Morphe** and **Reseam** (`splitPaths`); replaced `/system/bin/linker64` Java launch with an in-process `JLI_Launch` shim via `librvx_daemon.so` to prevent Android 14 `linker64` re-exec failures (`error: expected absolute path`); and standardized the dependency failure badge text to `Stopped`.

## v2.2.13 (2026-12-22)
- **Multi-Source Stock APK Resolver (Appteka, APKPure, F-Droid, Aptoide, & Resilient APKMirror):** Added **Appteka** (`appteka.store/api/1/app/info`), **APKPure** (`tapi.pureapk.com/v3/get_app_his_version` standalone `APK` filter), and **F-Droid** (`f-droid.org/api/v1/packages`) resolvers alongside **Aptoide** (`getMeta`/`getVersions`/`listAppVersions` with malware rank filtering) and **APKMirror**; switched APKMirror requests from `APKUpdater` to a standard mobile browser User-Agent to prevent HTTP 403 rejections; added alternate slug + release-list fallback discovery (e.g., `x-corp/twitter` → `x-corp/x`) for apps such as `com.twitter.android`; enforced explicit connect/metadata timeouts to eliminate stalls; and parallelized stock APK size probing across repositories for Step 8 review.

## v2.2.12 (2026-12-17)
- **Full English Localization & Universal Documentation Overhaul:** Translated the entire WebUI, setup wizard, Module Maker, smart recovery, TUI, Rust daemon messages, Android Kotlin wrapper, Python helper tools, root module scripts, and documentation guides (`README.md`, `docs/RVEXT_PATCHER_GUIDE.md`, `docs/FAQ.md`) into clean, universal English; separated `YouTube RVext` build changelogs (`changelog.md`) from `RVext Patcher` app changelogs (`docs/PATCHER_CHANGELOG.md`); and removed hardcoded patch-source references in shared documentation and templates.

## v2.2.11 (2026-12-16)
- **Unified `*-RVext` Outputs & Flexible Auto-Update Matching:** Standardized patcher output filenames to `{App}-RVext-v{ver}-Root.apk` and `{App}-RVext-v{ver}-NonRoot.apk` to match `*-RVext-v{ver}.zip` modules, and updated Non-Root asset matching in the daemon and update-check add-on to handle `.v` / `-v` / `_v` or bare version tokens alongside `RVext`/`RVX`/generic asset naming.

## v2.2.10 (2026-12-16)
- **4-Layer Cascading Auto Play Store Guard:** Upgraded **Module Maker** `auto` mode into a cascading 4-layer guard: Layer 1 (active **Zygisk-Detach**) → Layer 2 (**SQLite `localappstate.db`** `auto_update=2` across user profiles + WAL checkpoint) → Layer 3 (**SQLite `library.db`** automatic `ownership` detach when `Zygisk-Detach` is absent or disabled, with per-app `.sql` backups cleanly restored by `uninstall.sh`) → Layer 4 (bundled stock APK `ori/` & `action.sh`).

## v2.2.9 (2026-12-16)
- **Module Maker Same-Origin Connection & Layout Fixes:** Fixed local daemon readiness checks in **Module Maker (`*-RVext`)** so APK candidates, **Save Profile**, and ZIP export work reliably in the Android WebView (`same-origin`), kept modal headers pinned cleanly while scrolling, and fixed `RVXNativeBridge.getInstallCapabilities` invocation so live `module.prop` preview renders properly.

## v2.2.8 (2026-12-16)
- **Module Maker `*-RVext`, Dynamic `module.prop`, Multi-App Bundles & Play Store Guard:** Standardized root module IDs to `*-RVext` (`YouTube-RVext`, `YTMusic-RVext`, etc.) with automatic cleanup of legacy conflicting modules, added the **Module Maker** modal (`id`, `name`, `version`/suffix, `YYYYMMDD` `versionCode`, `author`, tokenized `description` + presets, `updateJson` & companion `update.json` export), added Multi-App ZIP bundling (`Suite-RVext`), unified direct root installation with module ZIP script generation, fixed Play Store update guard (`appstate` + multi-path `sqlite3` + Zygisk-Detach), and kept Non-Root & root manager OTA detection compatible with earlier releases.

## v2.2.7 (2026-12-15)
- **Per-App Output Grouping & Full `Workspace` / `Output` Isolation:** Grouped build outputs into per-app subfolders inside the selected **Output** directory (e.g., `Output/YouTube/`) containing only patched APKs (+ module ZIPs) and `.log` patch logs, moved provenance JSON & temp files to `Workspace/metadata/` and `Workspace/cache/tmp/`, centralized keystores in `Workspace/keystore/` (with one-time legacy import), removed `/sdcard/Download` copies, and cleaned ephemeral `.pk8`/`.der` Reseam keys after signing.

## v2.2.6 (2026-12-15)
- **Reseam ↔ Morphe / Legacy Keystore Alignment & Non-Root Signature Conflict Detection:** Unified **Reseam** signing to prioritize persistent `morphe.keystore` (with BKS/PKCS12/JKS support on Android) so Reseam Non-Root builds share identical certificates for seamless in-place updates, added pre-install signature conflict detection with **Uninstall Old & Install**, and kept CI keystores optional.

## v2.2.5 (2026-12-15)
- **Build Cleanup Automation & Release Retention:** Added `tools/clean-workspace.ps1`, storage hygiene rules, and release script cleanup so compilation targets route outside the repo, build intermediates auto-clean after verification, and `build_out/releases/` retains at most the 2 latest releases.

## v2.2.4 (2026-12-14)
- **Morphe CLI v2.7.0 Upgrade & Persistent Keystore Bootstrap:** Updated Morphe CLI to `morphe-desktop v2.7.0` (`SHA-256` pinned) for newer `.mpp` bundle compatibility, removed deprecated `--bytecode-mode` flags, and improved first-run persistent keystore creation.

## v2.2.3 (2026-12-14)
- **Optional Non-Root GitHub Update Notifier & Rate-Limit-Free Release Checks:** Added the per-app **Include GitHub Update Notification** toggle in Advanced Settings for Morphe Non-Root builds, prioritized zero-quota `update.json` CDN & `releases.atom` + `expanded_assets` with `ETag` before REST fallbacks, and added 24h RVext Patcher self-update checks in App Info.

## v2.2.2 (2026-12-14)
- **Per-Resource Download Progress UI & Full Bind-Mount ZIP Packaging:** Added real-time progress bars, percentages, and byte counters for each dependency and target APK on the resource readiness card, and overhauled root ZIP packaging (`export_zip`) with bundled stock `ori/`, `skip_mount`, `action.sh`, `uninstall.sh`, and full inode-verified bind-mount scripts.

## v2.2.1 (2026-12-14)
- **Fresh-Install Step 8 Readiness & Daemon Recovery:** Ensured daemon restarts wait cleanly for old processes to exit, added automatic retry when initializing or entering Review & Build, re-validated storage automatically upon daemon recovery, and clarified the download-size consent prompt.

## v2.2.0 (2026-12-13)
- **Smart Post-Build Flow (Non-Root Without Modules + Real-Time Shizuku/Root/Install Detection):** Hid module ZIP options in Non-Root mode to focus strictly on **Install APK → Open App**, integrated **Shizuku SDK** (`dev.rikka.shizuku`) and real-time `InstallCapabilities` on `onResume`, prioritized instant Shizuku/Root installs, and dynamically promoted **Open App** once installed.

## v2.1.99 (2026-12-13)
- **Single-Stage Progress Flow, Double-Bezel Output Card & Install-on-Boot Confirmation:** Redesigned `#screenProgress` into spacious single-stage views (*Resources → Patching / Live Log → Signing / Ready*), added quick log/result switching, added the **Install on Boot** prompt, fixed standalone APK-to-ZIP export & `/system_ext/bin/su` detection, and added one-tap app launch.

## v2.1.98 (2026-12-13)
- **Full Native Reseam Android Host Runtime + Kotlin 2.2 ABI + Clean Progress Screen:** Integrated `ReseamAndroidHost` + JNI SDK with Kotlin `2.2.21` ABI alignment so `.reseam` bundles run natively on-device, improved standalone APKMirror downloads, passed `--ignore-versions` for external picks, and hid resource checklists automatically once verified.

## v2.1.97 (2026-12-13)
- **Universal Stock APK Downloader (Aptoide + APKMirror) & Persistent Cache:** Added universal stock APK resolution via Aptoide API across Android apps with real download-size detection, expanded APKMirror fallbacks, persistent `<workspace>/cache/` reuse, local APK import button on failures, and removed blocking blur overlays.

## v2.1.96 (2026-12-13)
- **Bottom Total Estimate & Cleaner Step 8 Dock:** Moved **Estimated total size** to the footer of the Resources card, removed redundant save-only buttons in favor of **Back + Start Patch**, and persisted patch/option changes automatically in the background.

## v2.1.95 (2026-12-13)
- **Real Per-Resource Sizes in Review Summary:** Displayed actual `storedBytes` and `downloadBytes` for compatibility metadata, patch bundles (including GitHub asset / `Range: bytes=0-0` fallbacks), engines, runtimes, and target APKs.

## v2.1.94 (2026-12-13)
- **Cross-Session Patch & Option Auto-Save:** Saved selected patches, custom options, and imported JSON presets automatically across navigation, mode switches, and app restarts.

## v2.1.93 (2026-12-13)
- **Bottom Highlighted Download Consent Box (Step 8):** Moved the download-size agreement checkbox into the bottom action dock directly above **Start Patch** with clear visual focus.

## v2.1.92 (2026-12-13)
- **Step 8 Review Layout Overhaul:** Improved spacing, two-column aligned summary rows with 44px **Edit** pills, semantic resource status pills, and cleaner validation alerts.

## v2.1.91 (2026-12-13)
- **Review Conflict Guard & Duplicate Listener Fix:** Removed duplicate build click listeners in `app.js`, added smart Root+GmsCore and Non-Root missing-GmsCore banners, and hid `not-needed` resources (such as Java Runtime for Reseam).

## v2.1.90 (2026-12-13)
- **Hotfix `selectApp` Draft Restore:** Fixed `foundApp.packageName` reference during patch selection draft restoration in `web/js/api.js`.

## v2.1.89 (2026-12-13)
- **JSON Preset Loading, Draft Auto-Save & Daemon Restart Guard:** Prevented `handleSmartOutsideDismiss` from blocking programmatic `<input type="file">` clicks, allowed `.json` selection across file managers, saved per-app/source drafts automatically, and added `restartInProgress` protection in `DaemonManager.kt`.

## v2.1.88 (2026-12-13)
- **Smart Outside-Tap Dismiss for Floating Menus & Overlays:** Added capture-phase outside-tap dismissal for menus and modals so accidental clicks never toggle underlying controls.

## v2.1.87 (2026-12-12)
- **Default A–Z Patch Sorting & Quick Sort Menu:** Sorted patch lists alphabetically A–Z by default with quick toggles for `Z–A`, `Enabled`, and `With Options`.

## v2.1.86 (2026-12-12)
- **Root & Non-Root GmsCore Protection:** Added a 2-step confirmation dialog before enabling GmsCore in Root mode and locked GmsCore enabled (`Required Non-root`) in Non-Root mode.

## v2.1.85 (2026-12-12)
- **All Files Access Verification Fix (Android 11+):** Automatically restarted the local daemon mount namespace when `MANAGE_EXTERNAL_STORAGE` is granted and re-verified `Workspace` & `Output`.

## v2.1.84 (2026-12-12)
- **Storage Page Polish (Step 7):** Refined `Workspace` and `Output` cards (`16px` padding, `18px` radius), added semantic status pills, dimmed empty paths, and aligned 44px shortcut buttons.

## v2.1.83 (2026-12-12)
- **Flat Grouped List & Progressive Disclosure for Advanced Settings (Step 6):** Simplified card borders, added an active config summary bar + Reset, hid arch chips when library stripping is off, collapsed keystore/developer details, and added a 44px **Copy** keystore path button.

## v2.1.82 (2026-12-12)
- **Advanced Settings Overhaul (Step 6):** Improved dark/light contrast, added custom keystore import & copy actions, hid Morphe-only flags when Reseam is active, and replaced native browser `alert()`/`confirm()` calls with in-app toasts.

## v2.1.81 (2026-12-12)
- **Manifest Cache v2 Refresh for Reseam Option Presets:** Bumped manifest cache key to `rvx_manifest_cache_v2` to ensure existing devices reload `option.presets` dropdown metadata cleanly.

## v2.1.80 (2026-12-12)
- **Reseam Option Presets, Smart Dropdowns & Toast Notifications:** Rendered `option.presets` and `allows_custom` from Reseam/Morphe manifests as smart selectors and visual previews, replaced native browser popups with floating toasts, and synced patch counters after JSON preset imports.

## v2.1.79 (2026-12-12)
- **CSS Cache Version Alignment & `Clone app` Custom Package Input:** Aligned `editorial.css?v=` busting, removed square focus outlines, and combined preset chips + text input on `Clone app → Package name`.

## v2.1.78 (2026-12-11)
- **Rounded Focus Borders on Option Modals:** Replaced rectangular `:focus` outlines inside `#patchOptionsModal` with rounded `border-color` & `box-shadow`.

## v2.1.77 (2026-12-11)
- **Option Modal Padding & `Default` Validation in `Clone app`:** Added horizontal padding to prevent focus ring clipping and permitted source `Default` values without triggering package-format errors.

## v2.1.76 (2026-12-11)
- **Instant Patch Options Modal Opening:** Rendered options immediately on open while fetching visual previews asynchronously, avoiding unintended soft-keyboard popups and preserving scroll position on save.

## v2.1.75 (2026-12-11)
- **Patch Options Modal Layout Polish:** Auto-sized `#patchOptionsModal` to content height (`max-height: 90dvh`), formatted `- item` lists cleanly, and aligned file/folder picker controls with 44px minimum touch targets.

## v2.1.74 (2026-12-11)
- **Patch Curation Page Audit (Step 5):** Made filter/search controls sticky, added bottom scroll clearance (`84px`), resized back-to-top FAB (`44×44 px`), and applied stacked bottom navigation.

## v2.1.73 (2026-12-11)
- **GmsCore Modal & Release Details Layout Polish:** Redesigned GmsCore variant cards with a clean 3-column grid, 2×2 release metadata layout, and formatted markdown release notes.

## v2.1.72 (2026-12-11)
- **GmsCore Info Button & Release Asset Inspector:** Added an info button (`ⓘ`) on every GmsCore card to inspect repo details, release notes, and direct variant APK asset downloads with sizes.

## v2.1.71 (2026-12-11)
- **GmsCore Card & Badge Overflow Fixes:** Prevented recommendation badges and scrolling variant cards from clipping on narrow mobile viewports.

## v2.1.70 (2026-12-11)
- **Updated GmsCore Manager & Dynamic GitHub Release Resolution:** Added official Morphe MicroG RE and Reseam GmsCore variants, replaced stale download links with cached GitHub release lookups, and expanded `<queries>` in `AndroidManifest.xml`.

## v2.1.69 (2026-12-11)
- **Install Mode Page Alignment & Pre-Step-5 GmsCore Check:** Centered `.install-mode-radio` controls, applied `.wizard-nav-dock-stacked`, added `Check GmsCore` before entering patches in Non-Root mode, and eliminated premature patch-list renders.

## v2.1.68 (2026-12-11)
- **APK Version Picker Polish:** Added manual version validation feedback, synced tab/search state across steps, fixed `Load more` visibility on large catalogs, and enforced 44px filter targets.

## v2.1.67 (2026-12-07)
- **Instant Cross-Page Navigation Without Order Jumps:** Preserved natural order and scroll positions across **Source → Release → APK Version** transitions using local caches and deduplicated manifest prefetches.

## v2.1.66 (2026-12-07)
- **Persistent Cache & `If-None-Match` ETag Sync:** Saved release feeds, tag assets, and patch manifests across restarts and validated updates using `304 Not Modified`.

## v2.1.65 (2026-12-07)
- **APK Version Layout & Full-Catalog Search:** Added **Recommended** vs **APK Catalog** tabs with release channel filters and search across paginated entries (normalizing leading `v`).

## v2.1.64 (2026-12-07)
- **Unified `Recommended` & `All` Tabs on Version Step:** Replaced separate version overlays with inline tabs, clearable search, manual version accordion, and compatibility risk confirmations.

## v2.1.63 (2026-12-07)
- **Unified Search Bar on Release Picker:** Matched Source Picker layout with pinned channel filters, scrollable search box, and sticky header search toggle.

## v2.1.62 (2026-12-07)
- **Older Release Pagination:** Added incremental **Load older releases** pagination via GitHub HTML/API without burning initial rate-limit budgets.

## v2.1.61 (2026-12-07)
- **Full Hyperlink Support in Release Notes:** Decoded `&quot;`/`&apos;` entities in GitHub Atom feeds so issue, PR, compare, and commit links remain tappable.

## v2.1.60 (2026-12-07)
- **Consistent Markdown Formatting Across Release Modals:** Shared `renderReleaseNotesMarkdown` across source and release pickers with `Stable` / `Dev` badges.

## v2.1.59 (2026-12-07)
- **Transparent Source Details Modal (`ⓘ`):** Added two tabs (**Releases & Summary** and **Patch List**) showing latest Stable vs Dev notes, recommended APK versions, and filterable patch option schemas.

## v2.1.58 (2026-12-07)
- **Simplified Source Labels & Pinned Header Search:** Unified source labels and kept header search inputs pinned until cleared.

## v2.1.57 (2026-12-07)
- **Search Focus Ring Fix & Exact Source Ranking:** Removed nested focus borders inside search pills and ranked exact source matches (`getSourceSearchScore`) at the top.

## v2.1.56 (2026-12-07)
- **Non-Disruptive ETag Release Refresh & Consistent Back-to-Top FAB:** Refreshed releases in the background via `ETag` (`304 Not Modified`) without resetting active selections, handled `403`/`429` cooldowns cleanly, and aligned header icons & FABs.

## v2.1.55 (2026-12-06)
- **Patch Page Control Spacing & Preset Pill Alignment:** Added clean vertical breathing room across search, filter segments, presets, and action docks.

## v2.1.54 (2026-12-06)
- **Stage 2 Material 3 Visual Refresh:** Standardized tonal M3 cards without nested double borders, symmetric `All | Stable | Dev` filters, and freed more vertical space in the patch list.

## v2.1.53 (2026-12-06)
- **Auto-Hide Scroll-to-Top FAB:** Automatically hid the Step 1 `↑` button after ~1.8s of idle time so it never obscures radio rows.

## v2.1.52 (2026-12-06)
- **Back-to-Top FAB on App List:** Added a floating Material 3 `↑` button to jump back to top apps in one tap.

## v2.1.51 (2026-12-06)
- **Step 1 Header Search Toggle & Scroll Stability:** Moved compact search toggle into the top header when scrolled past the search bar and removed scroll-jump gaps.

## v2.1.50 (2026-12-06)
- **Bidirectional Dual-Engine Support — Morphe (`.mpp`) + Reseam (`.reseam`):** Added full support for `.reseam` patch bundles alongside `.mpp`, running native ARM64 `libreseam.so` / `morphe-cli` on demand without requiring OpenJDK 21 for Reseam.

## v2.1.49 (2026-12-02)
- **RVext Patcher Brand & Material 3 Identity:** Introduced `com.rvext.patcher`, splash wordmark animation, adaptive light/dark M3 themes, 4-stage wizard, SHA-256 artifact provenance, and strict `< 1,000`-line file modularity.

## v2.1.48 (2026-11-08)
- **End-to-End Pipeline Milestone & Preflight Active Probing:** Verified full on-device patching on Infinix NOTE 10 Pro, added local stock APK discovery, active Java/CLI preflight probing, and compact HTML restructuring.

## v2.1.39 (2026-11-01)
- **Modular MicroG/Stock Downloader & Offline Service Worker Sync:** Extracted `ui-microg.js`, added quick Dashboard & Preflight shortcuts from the wizard header, and aligned PWA shell precaching.

## v2.1.38 (2026-11-01)
- **Preflight System Doctor, MicroG Manager & Curated Presets:** Added real-time system readiness diagnostics, 1-click GmsCore variant installs, in-app stock APK downloaders, `FLAG_KEEP_SCREEN_ON`, and cache cleaners.

## v2.1.37 (2026-10-31)
- **Silent Root Installs & Output File Operations:** Added silent root APK installation (`pm install -r -d`), fixed root popup logic, and added output copy/move controls.

## v2.1.36 (2026-10-31)
- **Morphe CLI v1.20.0 ABI Upgrade & Multi-Path Root JRE Sync:** Upgraded Morphe CLI to v1.20.0 and added multi-path `su` JRE resolution.

## v2.1.35 (2026-10-31)
- **Installed/Local Stock APK Prioritization & Android Bridge Enhancements:** Prioritized installed/local matching APKs in Step 3, added daemon root elevation in `DaemonManager.kt`, and expanded `su` path detection for APatch/KernelSU/Magisk.
