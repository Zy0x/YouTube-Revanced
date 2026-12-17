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
