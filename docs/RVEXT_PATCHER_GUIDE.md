# RVext Patcher Handbook

A structured manual for using **RVext Patcher** — an on-device Android patcher built primarily for **YouTube RVext** while supporting **1,200+ other Android apps** depending on the selected engine and patch source.

---

## 1. Supported Apps, Engines & Patch Sources

RVext Patcher is **not tied to a single hardcoded patch repository or engine**:
- **Primary Target:** **YouTube** (`com.google.android.youtube`), with dedicated helpers for **GmsCore**, **Play Store Guard**, and **`YouTube-RVext`** Root modules.
- **Other Apps:** YouTube Music, Reddit, X/Twitter, TikTok, Instagram, Spotify, and any other package supported by your selected patch source.
- **Dual Patching Engine:**
  - **Reseam (`.reseam` bundles):** Runs natively on Android ART without requiring an external Java runtime.
  - **Morphe CLI (`.mpp` bundles):** Runs via the managed OpenJDK runtime + Morphe CLI engine, with configurable bytecode/keystore/add-on options.

You can switch sources, add custom GitHub/GitLab patch repositories, or switch versions anytime without modifying the app.

---

## 2. The 4-Stage Configuration Wizard

### Stage 1 — Application & Patch Source
1. **Pick App:** Search or browse the catalog (e.g., **YouTube**, **YouTube Music**, etc.).
2. **Pick Source & Release Tag:** Choose any available patch source and release channel (`Stable` or `Dev`). Sources resolve dynamically with cached metadata and conditional `ETag` sync to avoid GitHub API rate limits.
3. **Pick Target APK Version:** Pick a recommended version, an already-installed version on your device, or download a matching standalone APK from supported mirrors / local import.

### Stage 2 — Mode & Patch Selection
1. **Install Mode:**
   - **Non-Root:** Changes package identity and automatically enforces the **GmsCore support** patch so the app runs alongside stock YouTube.
   - **Root:** Keeps original package name for systemless **bind-mount** over stock YouTube (includes a two-step guard if toggling GmsCore in Root mode).
2. **Patches & Options:**
   - Sort patches (`A–Z`, `Z–A`, selected, or configurable options), filter by status, or edit per-patch options via smart dropdowns/toggles.
   - Use **Presets** (`Rekomendasi`, `Minimalis`, `Lengkap`) or import a JSON/text preset generated from `patch_log.txt`.
   - Selections auto-save per app and source.

### Stage 3 — Advanced Engine & Storage
1. **Engine Options (Advanced):**
   - **Keystore:** Defaults to a persistent `morphe.keystore` inside `Workspace/keystore/` so Non-Root updates share the same signature across builds (no package conflicts).
   - **Architecture & Runtime:** Choose architectures to keep (`arm64-v8a` etc.), compiler flags, and optional **GitHub Update Notifier** (on supported Morphe Non-Root builds).
2. **Storage (`Workspace` & `Output`):**
   - **`Workspace/`** holds caches, stock APKs, provenance JSON metadata, Module Maker profile, and `keystore/`.
   - **`Output/<App>/`** holds only your clean final artifacts: patched APKs, flashable `.zip` modules, and `.log` patch logs.

### Stage 4 — Review & Patch Execution
1. **Review Summary:** Shows exact verified sizes (cached vs download), patch count, GmsCore status, and resource integrity before starting.
2. **Single-Stage Progress:** Verifies/downloads resources with per-item progress bars → streams clean live logs → signs APK (`RVext-Patcher` / `morphe.keystore`) → presents smart **Post-Build Actions**:
   - **Non-Root:** Direct install via **Shizuku**, **Root**, or Android System Installer + **Replace Conflicting APK** if a different signature exists + **Open App**.
   - **Root:** One-tap **Mount (Now / On Boot)**, **Export Module ZIP**, or **Customize in Module Maker**.

---

## 3. Module Maker (`*-RVext` & Multi-App `Suite-RVext`)

Open **⋮ Menu → Module Maker (`*-RVext`)** (or tap **Customize Module** after a build) to tailor your Magisk / KernelSU / APatch ZIP:
- **Standardized Naming:** Single-app modules default to **`<App>-RVext`** (e.g., `YouTube-RVext`, `YTMusic-RVext`). Selecting 2+ patched APKs bundles them into **`Suite-RVext`**. Legacy `YouTube-RVX` / `rvx_patcher_*` modules are cleaned up automatically during flash.
- **Dynamic `module.prop`:** Customize `id`, `name`, `version`, suffix (`R1`, etc.), `versionCode` (defaults to `YYYYMMDD`), `author`, `updateJson`, and `description` with live tokens (`{app}`, `{apps}`, `{version}`, `{source}`, `{tag}`, `{engine}`, `{patch_count}`, `{date}`).
- **Optional `update.json` Generator:** Generates a companion `update.json` next to your ZIP in `Output/` for OTA distribution.
- **Profile Persistence:** **Simpan Profil** saves your preferences to `Workspace/metadata/module-maker-profile.json` and reuses them automatically on future ZIP exports and Root mounts. Leaving fields empty safely uses automatic `*-RVext` defaults.

---

## 4. 4-Layer Cascading Play Store Guard (`auto` mode)

Root bind-mount modules need protection so Google Play Store does not overwrite your mounted APK. In default **`Auto Bertingkat`** mode, `customize.sh`, `service.sh`, and `action.sh` apply four progressive layers:

1. **Layer 1 — `zygisk-detach` (if installed & active):** Syncs your target packages into `detach.txt` / CLI so Play Store RPCs never see pending updates.
2. **Layer 2 — `localappstate.db` (`appstate`):** Finds `sqlite3` across Magisk/KSUN/APatch/system paths, stops Play Store, and sets `auto_update=2`, `desired_version=-1`, and `update_discovered_version_code=0` across primary and work-profile Play Store databases (with WAL checkpoint).
3. **Layer 3 — `library.db` (`ownership`) auto-fallback:** When `zygisk-detach` is absent or disabled, backs up each app's `ownership` SQL rows to `$MODPATH/.rvx-backup/ownership-<pkg>.sql` and removes them from `library.db` so the Play Store Update button disappears cleanly. Uninstalling the module via `uninstall.sh` restores those backed-up rows with `INSERT OR IGNORE`.
4. **Layer 4 — Bundled Stock APK (`ori/`) & `action.sh`:** Ensures a matching standalone base APK can always be re-installed and re-mounted at boot or manually via the **Action** button.
