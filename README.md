<div align="center">

<img src="web/assets/branding/rvext-patcher-logo.png" alt="YouTube RVext & RVext Patcher Logo" width="108"/>

# YouTube RVext & RVext Patcher

### Ad-free **YouTube RVext** releases (Root & Non-Root) & an on-device dual-engine Android patcher (`Reseam` + `Morphe`).

[![Latest Release](https://img.shields.io/github/v/release/Zy0x/YouTube-Revanced?style=flat-square&color=E11D48&label=YouTube%20RVext)](https://github.com/Zy0x/YouTube-Revanced/releases/latest)
[![Android](https://img.shields.io/badge/Android-8.0%2B-10B981?style=flat-square&logo=android&logoColor=white)](https://developer.android.com)
[![Root](https://img.shields.io/badge/Root-Magisk%20%7C%20KernelSU%20%7C%20APatch-F59E0B?style=flat-square)](https://github.com/topjohnwu/Magisk)
[![Engines](https://img.shields.io/badge/Engine-Reseam%20%2B%20Morphe-6366F1?style=flat-square)](#documentation-book)

[**Download Releases**](https://github.com/Zy0x/YouTube-Revanced/releases/latest) &nbsp;&bull;&nbsp; [**GmsCore (Required for Non-Root)**](#-gmscore--microg-non-root-requirement) &nbsp;&bull;&nbsp; [**Quick Start**](#-quick-start) &nbsp;&bull;&nbsp; [**Documentation Book**](#-documentation-book) &nbsp;&bull;&nbsp; [**Fix & Problem**](#%EF%B8%8F-fix--problem)

</div>

> **Disclaimer:** Built primarily for personal use. Flash, patch, and use at your own risk.

---

## 🎯 What's Inside

This repository (`Zy0x/YouTube-Revanced`) provides two core components:

* **YouTube RVext (Pre-built Releases)** — Ready-to-use **Non-Root APKs** and **Root Bind-Mount Modules (`YouTube-RVext-*.zip`)**. The exact engine and patch source used in each release are listed directly inside the release notes and [`patch_log.txt`](patch_log.txt).
* **RVext Patcher (Android App + Native Rust Core)** — On-device patcher designed around **YouTube** while also supporting **other Android apps** depending on the chosen engine (**Reseam** native or **Morphe CLI**) and patch source. Includes built-in **Module Maker (`*-RVext` & Multi-App `Suite-RVext`)** and a **4-Layer Cascading Play Store Guard**.

---

## 🔑 GmsCore / MicroG (Non-Root Requirement)

Non-Root **YouTube RVext** cannot use Google Play Services directly. You **must install GmsCore / MicroG** before opening Non-Root YouTube RVext (or your Google account login and playback will fail).

| Variant | Notes | Download |
|---|---|---|
| **MicroG-RE (Morphe)** | Recommended for Morphe / Reseam builds | [Latest Release](https://github.com/MorpheApp/MicroG-RE/releases/latest) |
| **MicroG-RE (WSTxda)** | Alternative UI & builds | [Latest Release](https://github.com/wstxda/microg-re/releases/latest) |
| **ReVanced GmsCore** | Official ReVanced GmsCore | [Latest Release](https://github.com/revanced/gmscore/releases/latest) |
| **GmsCore (YT-Advanced)** | Community / Huawei-friendly builds | [Latest Release](https://github.com/yt-advanced/gmscore/releases/latest) |

> **Root users:** GmsCore is **not** needed when mounting the **Root** module over stock YouTube.

---

## 🚀 Quick Start

### 🌈 Non-Root (`YouTube-RVext-*-NonRoot.apk`)
1. Install **GmsCore** from the table above.
2. Download and install the latest **`-NonRoot.apk`** from [Releases](https://github.com/Zy0x/YouTube-Revanced/releases/latest).
3. Launch **YouTube RVext** and sign in ✨

### 🎭 Root (`YouTube-RVext-*.zip`)
> Requires **Magisk 24.2+**, **KernelSU / KSUN 11425+**, or **APatch**. **Do not** flash via TWRP.

1. Download **`YouTube-RVext-*.zip`** from [Releases](https://github.com/Zy0x/YouTube-Revanced/releases/latest).
2. Flash in **Magisk / KernelSU / APatch**, then reboot *(or tap **Action** in your root manager)*.
3. Stock base APK fallback (`ori/`), legacy module cleanup, and the **4-Layer Play Store Guard** are built in.

### 📱 RVext Patcher (Self-Patch on Device)
Install `RVext-Patcher-*-release.apk` to patch **YouTube** or other compatible apps directly on Android using your preferred engine and patch source. See **[RVext Patcher Handbook](docs/RVEXT_PATCHER_GUIDE.md)**.

---

## 📚 Documentation Book

Detailed manuals are kept outside `README.md` inside [`docs/`](docs/):

| Guide | Topics Covered |
|---|---|
| **[Installation Guide](docs/INSTALL.md)** | GmsCore setup, Non-Root vs Root module installation, OTA `update.json` |
| **[RVext Patcher Handbook](docs/RVEXT_PATCHER_GUIDE.md)** | 4-Stage Wizard, multi-app support, engines & sources, Module Maker `*-RVext`, Play Store Guard |
| **[Architecture & Internals](docs/ARCHITECTURE.md)** | Android wrapper, Rust `rvx-daemon`, WebUI, build scripts & technical docs index |
| **[FAQ & Troubleshooting](docs/FAQ.md)** | GmsCore issues, buffering/PoToken fixes, backup format changes, root mount checks |
| **[YouTube RVext Changelog](changelog.md)** | Release history for YouTube RVext APKs and Root modules |
| **[RVext Patcher Changelog](docs/PATCHER_CHANGELOG.md)** | Version history for the RVext Patcher app |

---

## 🛠️ Fix & Problem

* **Playback ID error / buffering / seeking issues (Non-Root):** Open **Settings → RVX → Misc**, disable **PoToken Provider**, then switch **Spoof client** (e.g., *Android VR*, *iOS*, or *Android TV*).
* **Non-Root `"Package incompatible"` error:** Uninstall the older version first if its signing certificate differs, then install cleanly.
* **Root module unmounted or Play Store prompts an update:** Tap **Action** on the `YouTube-RVext` module card in Magisk / KernelSU / APatch to re-mount and re-apply the 4-layer Play Store Guard.
* **Settings backup fails to import on newer patch sources:** Newer patch releases switched backup formats from `.txt` to `.json`; re-configure or re-export in `.json` if needed.

> More answers in **[FAQ & Troubleshooting](docs/FAQ.md)** &bull; Patch list per release in **[patch_log.txt](patch_log.txt)**.

---

## 📜 Sources & Credits

* **[ReVanced Ecosystem](https://github.com/revanced)** &bull; **[Reseam](https://reseam.app/)** &bull; **[Morphe CLI](https://github.com/MorpheApp/morphe-cli)**
* **[Revancify](https://github.com/decipher3114/Revancify)** &bull; **[Revancify-Xisr](https://github.com/Xisrr1/Revancify-Xisr)**
* **Patch source authors** are credited directly in each individual [GitHub Release](https://github.com/Zy0x/YouTube-Revanced/releases).
