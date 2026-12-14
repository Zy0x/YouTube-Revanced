# Panduan Kebersihan Penyimpanan & Build (`YouTube Revanced`)

Aturan wajib untuk setiap Agent maupun pengembang lokal agar ukuran repo dan disk tidak membengkak:

1. **Dilarang Menumpuk Target & Sampah di Dalam Repo (`E:\Data\GitHub\YouTube Revanced\`)**
   - Selalu arahkan `CARGO_TARGET_DIR` ke `F:\Dev\temp\YouTubeRevanced\cargo-target` saat menjalankan `cargo test` atau `cargo ndk` di Windows lokal. Jangan biarkan `daemon\target\` menumpuk di repo.
   - Simpan APK uji, file `.mpp`/`.jar` eksperimen, log debug, dan screenshot sementara di `F:\Dev\temp\YouTubeRevanced\`, **bukan** di root repo.

2. **Batas Retensi Rilis & Artefak (`build_out\`)**
   - Simpan **maksimal 2 versi rilis terbaru** di `build_out\releases\` (versi aktif + 1 fallback).
   - Jangan menyisakan folder validasi lama (`build_out\*-validation`, `ci_artifacts`) atau duplikat `build_artifacts*` setelah verifikasi selesai.

3. **Auto-Cleanup Wajib Setiap Selesai Tugas**
   - `tools\build-android-release.ps1` secara otomatis merutekan `CARGO_TARGET_DIR` ke `F:\Dev\temp\YouTubeRevanced\cargo-target`, memangkas `build_out\releases\` ke 2 versi terbaru, dan memanggil `tools\clean-workspace.ps1` setelah APK terverifikasi.
   - Setelah sesi testing/debugging selesai (termasuk uji AVD/perangkat via `adb`), wajib jalankan `powershell -ExecutionPolicy Bypass -File tools\clean-workspace.ps1` serta bersihkan berkas sementara di `/data/local/tmp` perangkat dan `scratch/` konversasi sebelum menutup tugas.
