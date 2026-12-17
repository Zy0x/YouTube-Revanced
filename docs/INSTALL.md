# Installation Guide

Complete setup instructions for **YouTube RVext** (Non-Root & Root) and the **RVext Patcher** app.

---

## 1. Non-Root Installation (`YouTube RVext`)

### Prerequisites
- **Android 8.0+**
- **GmsCore / MicroG** installed on the device (**mandatory** for Google sign-in, notifications, and playback).

### Step 1 — Install GmsCore
Pick one GmsCore provider below and install its APK first:

| Provider | Best For | Link |
|---|---|---|
| **MicroG-RE (Morphe)** | General Android devices (recommended) | [Download](https://github.com/MorpheApp/MicroG-RE/releases/latest) |
| **MicroG-RE (WSTxda)** | Material UI & custom preferences | [Download](https://github.com/wstxda/microg-re/releases/latest) |
| **ReVanced GmsCore** | Standard ReVanced ecosystem | [Download](https://github.com/revanced/gmscore/releases/latest) |
| **GmsCore (YT-Advanced)** | Huawei / Honor devices without Google services | [Download](https://github.com/yt-advanced/gmscore/releases/latest) |

After installing GmsCore, disable battery optimization for it in Android Settings so background login tokens are not killed.

### Step 2 — Install YouTube RVext APK
1. Download **`YouTube-RVext-*-NonRoot.apk`** (or legacy **`YouTube.RVX.*-NonRoot.apk`**) from [GitHub Releases](https://github.com/Zy0x/YouTube-Revanced/releases/latest).
2. Install the APK normally.
3. If upgrading from a release signed with a different keystore (`Package incompatible` / signature conflict), uninstall the previous Non-Root APK first and then install the new build. Future builds signed with the persistent keystore update in-place.

---

## 2. Root Module Installation (`YouTube-RVext-*.zip`)

### Prerequisites
- **Magisk** `24.2+` (`24200`), **KernelSU / KernelSU Next** `11425+`, or **APatch**.
- **Do not** flash the module ZIP from TWRP or any custom recovery.

### Flashing Steps
1. Download **`YouTube-RVext-*.zip`** from [GitHub Releases](https://github.com/Zy0x/YouTube-Revanced/releases/latest).
2. Open **Magisk / KernelSU / APatch → Modules → Install from storage** and flash the ZIP.
3. During flashing, `customize.sh` automatically:
   - Cleans up legacy conflicting modules (`YouTube-RVX`, old `rvx_patcher_*` mounts).
   - Verifies or installs the matching standalone base APK from `ori/` (removing incompatible split-APK mismatches).
   - Binds the patched APK onto `/data/app/.../base.apk` with inode verification and SELinux `apk_data_file` labeling.
   - Runs the **4-Layer Play Store Guard** (`Zygisk-Detach` → `localappstate.db` → `library.db` fallback).
4. **Reboot** your device (or tap **Action** in your root manager if prompted).

### OTA Module Updates
Modules include `updateJson` pointing to [`update.json`](../update.json). Magisk, KernelSU, and APatch can detect and flash new **`YouTube-RVext`** releases directly from the Modules tab.

---

## 3. RVext Patcher App (`RVext-Patcher-*-release.apk`)

Install **RVext Patcher** to build **YouTube RVext** or patch **other supported Android apps** locally on your phone:
1. Download **`RVext-Patcher-*-release.apk`** from [Releases](https://github.com/Zy0x/YouTube-Revanced/releases/latest) or build locally via [`tools/build-android-release.ps1`](../tools/build-android-release.ps1).
2. Grant **All files access** (`MANAGE_EXTERNAL_STORAGE`) so RVext Patcher can manage its `Workspace/` and `Output/` folders cleanly.
3. (Optional) Grant **Root** in Magisk/KSU/APatch or **Shizuku** permission for one-tap APK/module installation.
