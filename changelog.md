## v21.45.90-R1 (2026-12-29)

### Update
- Built with **RVext Patcher** (**Reseam** native engine + **Morphe v2.8.0** update-check post-pass)
- Revision **`R1`** rebuild for YouTube **`v21.45.90`** (`versionCode 20261229`)
- Upgraded to **[Anddea Patches v5.0.0](https://github.com/anddea/revanced-patches/releases/tag/v5.0.0)** (**Stable**, `.reseam` — upgraded from `v5.0.0-dev.2`)
- **Universal 4-ABI support:** Preserves complete native libraries across `arm64-v8a`, `armeabi-v7a`, `x86`, and `x86_64` to resolve 32-bit ARMv7 installation failures (e.g., One UI) — fixes **[Issue #3](https://github.com/Zy0x/YouTube-Revanced/issues/3)**
- **Non-Root (`YouTube-RVext-v21.45.90-R1-NonRoot.apk`):**
  - Added **`WebView sign-in`**, allowing you to sign in directly via WebView **without requiring GmsCore** (while keeping **GmsCore support** included so you can use whichever sign-in method works best on your device).
  - Included in-app **`GitHub Update Notifier`** (`j-hc Update Check`, tagged `v21.45.90-R1`) using `update.json` CDN & `releases.atom` to avoid GitHub API rate limits and accurately detect `-R1` → `-R2` revision updates.
  - Signed with **APK Signature Scheme v2** using the persistent release keystore (identical to all previous releases for seamless in-place updates), and aligned for 4B & 16KB page sizes.
- **Root (`YouTube-RVext-v21.45.90-R1.zip`):**
  - No change on module, just rebuild for upgrade patch to Latest **[Anddea Patches v5.0.0](https://github.com/anddea/revanced-patches/releases/tag/v5.0.0)**

### Notes & Fixes
- **`WebView sign-in` (No GmsCore required):** You can now use YouTube Non-Root and sign in through the built-in WebView without installing GmsCore. **Security notice:** per upstream patch guidance, be aware that apps sharing the same signing certificate may access WebView session data; if you prefer isolated auth, keep using **GmsCore** (still support).
- **In-place upgrade compatible:** Non-Root builds share the exact same release signing certificate as all prior releases — update directly without uninstalling.
- **Root module note:** `Override certificate pinning` is enabled for debugging/network compatibility on this build; keep this in mind if you require strict default TLS pinning. A few legacy sub-features targeting older YouTube versions (`<=21.04`) are safely skipped on `v21.45.90`.
- **Settings backup (`Anddea v5.0.0+`):** Settings export/import uses `.json` format instead of legacy `.txt`.
- **Non-Root playback/seek error:** Disable **PoToken Provider** under **RVX → Misc** and spoof video stream to another client.
- More fixes: read the **[README](https://github.com/Zy0x/YouTube-Revanced/tree/main#%EF%B8%8F-fix--problem)**.

﻿## v21.45.90-R1 (2026-12-29)

### Update
- Built with **RVext Patcher** (**Reseam** native engine + **Morphe v2.8.0** update-check post-pass)
- Revision **`R1`** rebuild for YouTube **`v21.45.90`** (`versionCode 20261229`)
- Upgraded to **[Anddea Patches v5.0.0](https://github.com/anddea/revanced-patches/releases/tag/v5.0.0)** (**Stable**, `.reseam` — upgraded from `v5.0.0-dev.2`)
- **Universal 4-ABI support:** Preserves complete native libraries across `arm64-v8a`, `armeabi-v7a`, `x86`, and `x86_64` to resolve 32-bit ARMv7 installation failures (e.g., One UI) — fixes **[Issue #3](https://github.com/Zy0x/YouTube-Revanced/issues/3)**
- **Non-Root (`YouTube-RVext-v21.45.90-R1-NonRoot.apk`):**
  - Added **`WebView sign-in`**, allowing you to sign in directly via WebView **without requiring GmsCore** (while keeping **GmsCore support** included so you can use whichever sign-in method works best on your device).
  - Included in-app **`GitHub Update Notifier`** (`j-hc Update Check`, tagged `v21.45.90-R1`) using `update.json` CDN & `releases.atom` to avoid GitHub API rate limits and accurately detect `-R1` → `-R2` revision updates.
  - Signed with **APK Signature Scheme v2** using the persistent release keystore (identical to all previous releases for seamless in-place updates), and aligned for 4B & 16KB page sizes.
- **Root (`YouTube-RVext-v21.45.90-R1.zip`):**
  - No change on module, just rebuild for upgrade patch to Latest **[Anddea Patches v5.0.0](https://github.com/anddea/revanced-patches/releases/tag/v5.0.0)**

### Notes & Fixes
- **`WebView sign-in` (No GmsCore required):** You can now use YouTube Non-Root and sign in through the built-in WebView without installing GmsCore. **Security notice:** per upstream patch guidance, be aware that apps sharing the same signing certificate may access WebView session data; if you prefer isolated auth, keep using **GmsCore** (still support).
- **In-place upgrade compatible:** Non-Root builds share the exact same release signing certificate as all prior releases — update directly without uninstalling.
- **Root module note:** `Override certificate pinning` is enabled for debugging/network compatibility on this build; keep this in mind if you require strict default TLS pinning. A few legacy sub-features targeting older YouTube versions (`<=21.04`) are safely skipped on `v21.45.90`.
- **Settings backup (`Anddea v5.0.0+`):** Settings export/import uses `.json` format instead of legacy `.txt`.
- **Non-Root playback/seek error:** Disable **PoToken Provider** under **RVX → Misc** and spoof video stream to another client.
- More fixes: read the **[README](https://github.com/Zy0x/YouTube-Revanced/tree/main#%EF%B8%8F-fix--problem)**.

## v21.45.90 (2026-12-16)

### Update
- Built with **RVext Patcher v2.2.9 (BETA)** released soon for public access (**with Reseam and Morphe** engine)
- Bumped YouTube to **`v21.45.90`**
- Based on **[Anddea Patches v5.0.0-dev.2](https://github.com/anddea/revanced-patches/releases/tag/v5.0.0-dev.2)** (`.reseam`)
- **Non-Root (`YouTube.RVX.v21.45.90-NonRoot.apk`):** Full patches (excl. *Change installer package name*, *Change version code*, *Custom branding*), signed with persistent Morphe keystore for direct updates. Requires **GmsCore**.
- **Root (`YouTube-RVext-v21.45.90.zip`):** **`YouTube-RVext`** standalone bind-mount module (Magisk / KernelSU / APatch) with Play Store Guard & auto-cleanup for legacy `YouTube-RVX` modules.
- Highlights from Anddea: Reseam migration, **Glass menus**, **Use app theme color**, Voice-over & IPv6 fixes. Check [Log Patch](https://github.com/Zy0x/YouTube-Revanced/blob/main/patch_log.txt).

### Notes & Fixes
- **Breaking (Anddea v5.0.0+):** Settings backup format changed from `.txt` to `.json`.
- **Non-Root playback/seek error:** Disable **PoToken Provider** under **RVX → Misc** and spoof video stream to another client.
- More fixes: read the **[README](https://github.com/Zy0x/YouTube-Revanced/tree/main#%EF%B8%8F-fix--problem)**.

## v21.13.164-R1 (2026-10-24)

### Update
- Patched with Revancify Xisr Tool v1.4.6
- Based on [Anddea Patch v4.4.0-dev.8](https://github.com/anddea/revanced-patches/releases/tag/v4.4.0-dev.8) (thanks to Anddea)
- All patch included!
- Check the [Log Patch](https://github.com/Zy0x/YouTube-Revanced/blob/main/patch_log.txt) if needed

### Fix & Problem
- For Non-Root Devices, If you encounter a "Playback ID: XXXXX" error or experience problems while seeking video, try going to RVX - Misc and disabling the PoToken Provider, then spoofing the video stream with another client.
- For additional fixes and troubleshooting, read more [here](https://github.com/Zy0x/YouTube-Revanced/tree/main#%EF%B8%8F-fix--problem)

`Note: Always Read README.MD first!`
