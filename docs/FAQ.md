# FAQ & Troubleshooting

---

## General & GmsCore

### Do I need GmsCore / MicroG?
- **Non-Root YouTube RVext:** **Yes, mandatory.** Without GmsCore installed, YouTube RVext will crash on launch or fail to sign in to Google accounts.
- **Root (`YouTube-RVext` module):** **No.** Root bind-mounts run on top of stock YouTube using official Google Play Services.

### Can RVext Patcher patch apps other than YouTube?
Yes. **YouTube** is the primary focus of this repository's pre-built releases, while **RVext Patcher** includes a catalog of **1,200+ Android apps** (YouTube Music, Reddit, X, TikTok, Instagram, Spotify, etc.). Availability of patches for each app depends on the **engine** (`Reseam` or `Morphe`) and **patch source** you select.

---

## Playback, Buffering & Login Fixes

### Video buffers infinitely, stops after ~1 minute, or shows `"Playback ID: XXXXX"`
1. Open **Settings → RVX → Misc** (or the equivalent patch settings menu for your chosen source).
2. Turn off **PoToken Provider** (if enabled).
3. Open **Spoof client** and switch to another client profile (e.g., **Android VR**, **iOS**, or **Android TV**).
4. Force-close YouTube and reopen it.

### Exporting / importing RVX settings fails after updating
Recent major patch updates (e.g., migrating to newer Reseam-based releases) changed settings backup formats from `.txt` to `.json`. Older `.txt` backups may only partially restore; reconfigure affected toggles and export a fresh `.json` backup.

---

## Non-Root Installation & Updates

### `"App not installed as package appears to be invalid"` or `"Package incompatible"`
This happens when upgrading a Non-Root APK signed with a different keystore than the currently installed APK:
1. Export your settings if needed.
2. **Uninstall** the currently installed Non-Root YouTube app (or tap **Uninstall Old Version & Install** inside RVext Patcher).
3. Install the new Non-Root APK. Future builds created with your persistent `Workspace/keystore/morphe.keystore` will upgrade in-place cleanly.

### Why didn't an old Non-Root build detect a newer release automatically?
- Builds before `v2.2.8` required `RVX` inside the Non-Root APK filename for the in-app update checker, and the in-app update checker add-on currently targets Morphe `.mpp` builds (Reseam builds can check updates via **RVext Patcher** directly or GitHub Releases).
- From **RVext Patcher `v2.2.11+`**, asset matching supports flexible `RVext` / `RVX` filenames and `-v` / `.v` / `_v` version formats.

---

## Root Module & Play Store Auto-Update

### Play Store still shows an Update button or overwrote my Root YouTube
- In **Module Maker**, keep Play Store Guard on **`Auto Cascading`** (default).
- If `zygisk-detach` is not installed, `YouTube-RVext` automatically uses Layer 2 (`localappstate.db`) + Layer 3 (`library.db` ownership backup/detach) as long as `sqlite3` is present in Magisk/KSU/APatch/system paths.
- Tap the **Action** button on the `YouTube-RVext` module card in **Magisk / KernelSU / APatch** to force-stop Play Store, re-apply the database guard, and re-bind the patched APK immediately.
- If Play Store updated YouTube in the background before reboot, rebooting or running **Action** restores the bundled stock APK from `ori/` and re-mounts cleanly.

### Where are my files saved in RVext Patcher?
All files stay cleanly isolated inside your selected directory:
- **Workspace:** caches, stock APKs, provenance JSON metadata, Module Maker profile, and persistent `keystore/`.
- **Output (`Output/<App>/`):** final patched APKs, flashable module `.zip` files, optional `update.json`, and `.log` patch logs. Nothing is scattered into `/sdcard/Download/`.
