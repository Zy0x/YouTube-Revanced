# Architecture & Repository Structure

Technical overview of the **`Zy0x/YouTube-Revanced`** repository combining **YouTube RVext** release automation with the **RVext Patcher** application.

---

## Directory Layout

| Path | Role |
|---|---|
| [`android/`](../android/) | Android Kotlin wrapper (`MainActivity`, `DaemonManager`, `ReseamHostServer`, `Shizuku`, `ApkSigner`, WebView host) |
| [`daemon/`](../daemon/) | Rust native core (`rvx-daemon`): HTTP API, dependency downloader, Reseam/Morphe runner, `module_maker`, `pack` ZIP builder, release proxy |
| [`web/`](../web/) | Mobile-first M3 WebUI (`index.html`, `js/`, `css/`, `registry/` catalog) + single-file HTML generator target (`rvx-local.html`) |
| [`updater-check-addon/`](../updater-check-addon/) | Optional Non-Root in-app GitHub release update checker add-on (Etag/Atom/CDN anti-rate-limit) |
| [`tools/`](../tools/) | Build, asset-sync, UI test suite (`test-ui.mjs`), registry seeders, workspace cleanup, and legacy module templates |
| [`presets/`](../presets/) | Curated reference preset exports |
| [`.github/workflows/`](../.github/workflows/) | Release `update.json` / `changelog.md` updater, cloud patch workflow, daemon/app CI checks |
| [`docs/`](./) | User handbooks, changelogs, and internal engineering specs |

---

## Build & Verification Commands

### Run Tests
```powershell
# WebUI & workflow regression tests
node --test tools/test-ui.mjs

# Verify Android WebView assets match web/
node tools/sync-web-assets.mjs --check

# Rust daemon unit tests (set CARGO_TARGET_DIR outside repo per AGENTS.md)
cargo test --offline --manifest-path daemon/Cargo.toml
```

### Build Android Release APK
```powershell
powershell -ExecutionPolicy Bypass -File tools/build-android-release.ps1
```
This builds `web/rvx-local.html`, syncs Android WebView assets, compiles `rvx-daemon` via `cargo ndk`, builds and verifies the signed APK into `build_out/releases/<version>/`, trims old releases to the latest 2 versions, and cleans temporary intermediates via [`tools/clean-workspace.ps1`](../tools/clean-workspace.ps1).

---

## Engineering Specifications Index

Detailed design and troubleshooting notes from earlier development phases:
* [Android Release Pipeline](android-release.md)
* [Artifact Integrity & Verification](artifact-integrity.md)
* [Dependency Recovery Flow](dependency-recovery.md)
* [Universal Local Runtime](universal-local-runtime.md)
* [Wizard Stage Architecture](wizard-eight-steps.md)
* [Storage & UI Design Notes](storage-ui-review.md) &bull; [UI Design](ui-design.md)
