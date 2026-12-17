# Storage & Build Hygiene Guidelines (`YouTube-Revanced`)

Mandatory rules for agents and local developers so repository size and disk usage remain minimal:

1. **Keep Build Targets & Scratch Artifacts Out of the Repository (`E:\Data\GitHub\YouTube Revanced\`)**
   - Always point `CARGO_TARGET_DIR` to `F:\Dev\temp\YouTubeRevanced\cargo-target` when running `cargo test` or `cargo ndk` locally on Windows. Never leave `daemon\target\` inside the repository.
   - Store test APKs, experimental `.mpp`/`.jar` bundles, debug logs, and temporary screenshots in `F:\Dev\temp\YouTubeRevanced\`, **not** in the repo root.

2. **Release & Artifact Retention Limit (`build_out\`)**
   - Keep **at most the 2 latest release versions** in `build_out\releases\` (active release + 1 previous fallback).
   - Remove stale validation folders (`build_out\*-validation`, `ci_artifacts`) and duplicate `build_artifacts*` directories after verification completes.

3. **Mandatory Post-Task Auto-Cleanup**
   - `tools\build-android-release.ps1` automatically routes `CARGO_TARGET_DIR` to `F:\Dev\temp\YouTubeRevanced\cargo-target`, trims `build_out\releases\` to the 2 latest releases, and invokes `tools\clean-workspace.ps1` after the APK is verified.
   - After finishing any testing/debugging session (including AVD/device `adb` tests), run `powershell -ExecutionPolicy Bypass -File tools\clean-workspace.ps1` and clean temporary files in `/data/local/tmp` on the device and any conversation `scratch/` directory before wrapping up.
