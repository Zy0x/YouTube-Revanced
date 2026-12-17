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

## v2.2.11 (2026-12-16)
- **Penyeragaman Output `*-RVext` & Matcher Auto-Update Fleksibel:** Menyeragamkan penamaan output APK patcher menjadi `{App}-RVext-v{ver}-Root.apk` dan `{App}-RVext-v{ver}-NonRoot.apk` agar selaras dengan modul ZIP `*-RVext-v{ver}.zip`, sekaligus memperbarui pencocokan aset Non-Root di daemon & add-on pengecek update agar fleksibel mengenali pemisah versi (`.v` / `-v` / `_v` maupun angka versi langsung) dan variasi penamaan `RVext`/`RVX`/umum.

## v2.2.10 (2026-12-16)
- **Play Store Guard Mode Auto Bertingkat (4 Lapisan):** Memperkuat mode `auto` pada **Module Maker** agar otomatis berjenjang: Lapisan 1 (**Zygisk-Detach** aktif) → Lapisan 2 (**SQLite `localappstate.db`** `auto_update=2` lintas profil pengguna + *WAL checkpoint*) → Lapisan 3 (**SQLite `library.db`** pelepasan *ownership* otomatis bila *Zygisk-Detach* tidak terpasang/nonaktif, lengkap dengan cadangan `.sql` per aplikasi yang dipulihkan kembali di `uninstall.sh`) → Lapisan 4 (**APK dasar `ori/`** & `action.sh`).

## v2.2.9 (2026-12-16)
- **Perbaikan Koneksi Same-Origin & Tata Letak Modal Module Maker:** Memperbaiki deteksi koneksi lokal pada jendela **Module Maker (`*-RVext`)** agar langsung memuat daftar APK, menyimpan profil (`Simpan Profil`), dan mengekspor ZIP modul pada runtime aplikasi Android (`same-origin`), serta membuat header modal tetap terjepit rapi saat isi formulir digulir di layar ponsel.

## v2.2.8 (2026-12-16)
- **Module Maker `*-RVext`, Kustomisasi `module.prop`, Multi-App Bundle, & Play Store Guard:** Menyeragamkan identitas modul root menjadi `*-RVext` (`YouTube-RVext`, `YTMusic-RVext`, dst.) beserta pembersihan otomatis modul lama agar tidak bentrok, menghadirkan jendela **Module Maker** untuk mengubah `id`, `name`, `version`/suffix, `versionCode` otomatis (`YYYYMMDD`), `author`, `description` (dengan token & preset siap pakai), serta `updateJson` beserta ekspor `update.json` opsional, mendukung pengemasan Multi-App ZIP (`Suite-RVext`), menyatukan generator pemasangan langsung Root dengan modul ZIP, memperbaiki pengecualian pembaruan Play Store pada skrip modul (`appstate` + deteksi jalur `sqlite3` + integrasi *Zygisk-Detach*), dan memastikan deteksi pembaruan Non-Root serta Root Manager tetap kompatibel dengan rilis maupun modul versi sebelumnya.

## v2.2.7 (2026-12-15)
- **Pengelompokan Output Per Aplikasi & Isolasi Penuh `Workspace` / `Output`:** Mengelompokkan hasil build ke sub-folder per aplikasi di dalam folder **Output** terpilih (mis. `Output/YouTube/`) agar hanya berisi **APK hasil (+ Modul ZIP jika Root)** beserta file **log patch (`.log`)**, memindahkan provenance JSON dan berkas sementara ke dalam **Workspace** (`Workspace/metadata/`, `Workspace/cache/tmp/`), memusatkan penyimpanan keystore sepenuhnya di `Workspace/keystore/` (dengan auto-impor satu kali dari lokasi lama tanpa membuat folder di luar direktori terpilih), menghapus penyalinan otomatis ke `/sdcard/Download`, serta membersihkan berkas kunci sementara `.pk8`/`.der` Reseam pasca-signing.

## v2.2.6 (2026-12-15)
- **Penyelarasan Keystore Reseam ↔ Morphe / Revancify-Xisr & Deteksi Konflik Tanda Tangan Non-Root**: Menyatukan penandatanganan mesin **Reseam** agar memprioritaskan `morphe.keystore` (`/sdcard/RVX-Patcher/keystore/morphe.keystore` atau impor otomatis dari `/sdcard/Revancify-Xisr/morphe.keystore`) beserta dukungan keystore BKS/PKCS12/JKS pada host Android, sehingga APK hasil patch Reseam kini memiliki tanda tangan identik dan dapat langsung menimpa (*update in-place*) APK Non-Root dari Morphe maupun `Revancify-Xisr` tanpa bentrok paket. Sekaligus menambahkan deteksi pra-pemasangan konflik tanda tangan di mode **Non-root** beserta tombol **Hapus Versi Lama & Pasang**, serta dukungan keystore tetap opsional pada workflow CI.

## v2.2.5 (2026-12-15)
- **Otomatisasi Pembersihan Build & Retensi Artefak Rilis**: Menambahkan skrip `tools/clean-workspace.ps1`, panduan pembersihan `AGENTS.md`, serta pembaruan skrip rilis sehingga target kompilasi dan berkas build sementara diarahkan ke folder temp terpisah di luar repositori, direktori build intermediate otomatis dibersihkan setelah rilis terverifikasi, dan folder rilis lama dipangkas otomatis untuk menjaga maksimal 2 versi terbaru.

## v2.2.4 (2026-12-14)
- **Pembaruan Mesin Morphe CLI v2.7.0 & Bootstrap Keystore Persisten Otomatis**: Memperbarui mesin Morphe CLI ke `morphe-desktop v2.7.0` (`SHA-256` terpin) agar bundel `.mpp` terbaru (`Anddea v4.4.0-dev.9` beserta add-on `j-hc Update Check`) berjalan tanpa galat `NoClassDefFoundError`, menghapus flag usang `--bytecode-mode` yang sudah tidak didukung CLI baru, serta menyempurnakan manajemen keystore persisten sehingga keystore baru otomatis tersimpan setelah build pertama di perangkat baru tanpa membatalkan proses patch.

## v2.2.3 (2026-12-14)
- **Opsi Notifikasi Update GitHub Non-Root & Auto-Cek Rilis Anti-Limit**: Menambahkan opsi **Sertakan Notifikasi Update GitHub** (*j-hc Update Check*, bundel offline bawaan) di **Pengaturan lanjutan** khusus mode **Non-root** pada sumber **Morphe** agar pengguna dapat memilih menyertakannya per aplikasi (misalnya aktif untuk YouTube dan nonaktif untuk aplikasi yang tidak dirilis di GitHub) serta tersimpan otomatis per aplikasi. Sekaligus mengoptimalkan klien pengecek update agar memprioritaskan jalur zero-API-quota (**Fastly CDN `update.json` + `releases.atom` & cache `expanded_assets`** dengan `ETag`) sebelum cadangan REST API ber-backoff anti-limit, serta menambahkan pemeriksaan pembaruan **RVext Patcher** otomatis 24 jam & tombol **Cek pembaruan** di jendela **Informasi aplikasi**.

## v2.2.2 (2026-12-14)
- **Progress UI Unduhan Per Resource & Pengemasan Modul ZIP Bind-Mount Penuh**: Menambahkan progress bar real-time, persentase, serta rincian ukuran (`MB / MB`) untuk setiap dependencies (`Java Runtime`, `Mesin Morphe`/`Reseam`, `Bundle patch`) dan `APK asli` langsung pada kartu **Kesiapan resource**, serta merombak pengemasan modul ZIP root (`export_zip`) agar selalu menyertakan **APK dasar stok (`ori/`)**, `skip_mount`, `action.sh`, dan `uninstall.sh` dengan skrip `customize.sh` & `service.sh` berbasis **bind-mount** penuh (validasi `versionName` & APK tunggal, pasang otomatis APK dasar via `pm install -r -d` bila belum cocok, unmount mount lama, `chcon`, `mount -o bind`, dan verifikasi inode `stat -c '%d:%i'`) untuk seluruh aplikasi target.

## v2.2.1 (2026-12-14)
- **Perbaikan Kesiapan Step 8 Saat Instalasi Baru & Pemulihan Layanan Otomatis**: Memastikan proses startup serta restart layanan lokal menunggu proses lama berhenti sempurna sebelum siap dipakai, menambahkan percobaan ulang (*retry*) otomatis saat inisialisasi maupun ketika membuka halaman **Tinjau pilihan** agar tombol **Mulai patch** tidak hilang dengan status browser palsu, memvalidasi ulang folder penyimpanan secara otomatis bila layanan baru pulih, serta memperjelas label dan sorotan kotak persetujuan ukuran unduhan (**Setujui unduhan di atas dulu**) agar tidak terpotong di layar ponsel.

## v2.2.0 (2026-12-13)
- **Alur Pasca-Build Cerdas (Non-root Tanpa Modul + Deteksi Shizuku/Root/Status Terpasang Real-Time)**: Menyembunyikan opsi modul ZIP sepenuhnya di mode **Non-root** agar kartu hasil hanya berfokus pada **Pasang APK** → **Buka Aplikasi**, menambahkan integrasi **Shizuku SDK** (`dev.rikka.shizuku`) dan helper `InstallCapabilities` di wrapper Android untuk mendeteksi ketersediaan Root, Shizuku aktif/berizin, serta status paket terpasang secara real-time saat `onResume`. Mode Non-root otomatis memilih **Pasang Instan (Shizuku)** / **Pasang Instan (Root)** (disertai pintasan pemasang standar Android) atau **Pasang APK** biasa, lalu otomatis mempromosikan **Buka Aplikasi** menjadi tombol utama begitu aplikasi terpasang. Untuk mode **Root**, tombol **Pasang APK (Root)** hanya tampil jika akses root tersedia dan otomatis beralih memprioritaskan **Simpan modul ZIP** pada perangkat non-root.

## v2.1.99 (2026-12-13)
- **Alur Fokus 1-Tahap (*Single-Stage Progress*), Double-Bezel Hasil APK & Konfirmasi Pasang Saat Boot**: Merombak halaman **Proses patch** (`#screenProgress`) agar setiap tahap (*Resource* → *Patch / Log langsung* → *Signing / APK siap digunakan*) tampil lapang dalam satu ruang fokus tanpa kartu bertumpuk, menambahkan tombol **`Lihat log patch`** / **`← Kembali ke hasil`** serta stepper interaktif untuk beralih cepat antara kartu hasil akhir berbingkai *double-bezel* dan konsol log, menghadirkan sheet konfirmasi **Pemasangan APK Saat Boot** (*Pasang + Aktifkan Saat Boot* vs *Pasang Sesi Ini Saja* melalui `install_on_boot` pada `/api/v1/patch/mount` maupun modul ZIP), memperbaiki ekspor ZIP flashable dari APK output mandiri serta deteksi biner `su` (`/system_ext/bin/su`), dan menambahkan pintasan **Buka Aplikasi** langsung setelah instalasi.

## v2.1.98 (2026-12-13)
- **Integrasi Penuh Runtime Android Reseam Native + Kotlin 2.2 ABI + Perombakan Tampilan Proses Patch**: Mengintegrasikan host runtime Android langsung ke mesin Reseam (`ReseamAndroidHost` + JNI SDK) serta menyelaraskan ABI Kotlin `2.2.21` (`-jvm-default=no-compatibility`) sehingga bundle `.reseam` berjalan penuh di perangkat (mode Non-root maupun Root), memperbaiki pengunduhan APK stok APKMirror (`APKUpdater` + pemilihan varian APK standalone), meneruskan `--ignore-versions` otomatis untuk versi eksternal, serta merombak total halaman **Proses patch** (`#screenProgress`) agar pertama kali memeriksa **Kesiapan resource** terlebih dahulu, lalu otomatis menyembunyikan panel resource begitu terverifikasi lengkap dan menampilkan **Log langsung** yang bersih tanpa spam debug, berbatas kapasitas stream besar (`8192`) dan sinkronisasi status akhir otomatis hingga APK selesai tervalidasi.

## v2.1.97 (2026-12-13)
- **Pengunduhan APK Stok Universal Multi-Sumber (Aptoide API + APKMirror 20+ Aplikasi + Cache Persisten & Impor APK Lokal) + Hilangkan Overlay Blur**: Menambahkan resolver & pengunduh APK stok universal via **Aptoide WS75 API** untuk seluruh aplikasi Android (YouTube, YouTube Music, Instagram, TikTok, Spotify, Reddit, Twitter/X, Telegram, Facebook, Twitch, dll.) beserta deteksi ukuran APK nyata di Step 8, memperluas pemetaan fallback **APKMirror** ke 20+ aplikasi populer, memastikan APK yang sudah terunduh/terimpor tersimpan permanen di cache (`<workspace>/cache/<pkg>-<ver>.apk`) untuk patch berulang tanpa mengunduh ulang, menambahkan tombol **Pilih APK dari perangkat** (`POST /api/v1/downloads/import-apk`) langsung di kartu error progres, serta menghapus popup overlay blur (`#smartRecoveryModal`) yang sebelumnya menutupi layar progres setelah menekan **Mulai patch**.

## v2.1.96 (2026-12-13)
- **Total Estimasi Ukuran di Paling Bawah & Dock Step 8 Lebih Ringkas (Tanpa Tombol Simpan Saja)**: Memindahkan ringkasan **Total estimasi ukuran** (`#downloadPlanTotal`) ke footer paling bawah kartu **Resource yang diperlukan**, menghapus tombol redundan **Simpan saja** (`#btnWizardFinish`) sehingga dock bawah cukup menampilkan 1 baris rapi (**`Kembali`** + **`Mulai patch`**), serta menjalankan penyimpanan konfigurasi & opsi patch secara otomatis di latar belakang setiap kali pengguna melangkah dan meninjau pilihan.

## v2.1.95 (2026-12-13)
- **Tampilkan Ukuran Nyata Seluruh Resource di Halaman Tinjau Pilihan (Step 8)**: Menampilkan ukuran aktual (`storedBytes` & `downloadBytes`) untuk setiap item termasuk **Metadata kompatibilitas**, **Bundle patch** (lokal maupun unduhan dengan fallback ukuran aset rilis GitHub & `Range: bytes=0-0`), **Mesin Reseam Native / Mesin Morphe**, **Java Runtime**, serta **APK target** (termasuk deteksi ukuran APK dari APKMirror saat belum ada di cache lokal).

## v2.1.94 (2026-12-13)
- **Simpan & Muat Otomatis Pilihan Patch + Opsi Lintas Sesi**: Memperbaiki seluruh alur penyimpanan otomatis sehingga pilihan patch dan seluruh opsi kustom langsung tersimpan saat menekan **Lanjut · Pengaturan lanjutan**, saat memuat preset JSON (kini opsi ikut tersimpan setelah diterapkan), saat mengubah opsi/toggle, maupun saat aplikasi ditutup (`pagehide` / `visibilitychange`). Saat membuka ulang RVext Patcher, pemilihan mode **Root / Non-root** di Langkah 4 tidak lagi menimpa pilihan yang sudah dipulihkan, dan Langkah 5 otomatis memulihkan pilihan tersimpan (termasuk fallback per aplikasi) sebelum memakai bawaan.

## v2.1.93 (2026-12-13)
- **Kotak Persetujuan Unduhan di Paling Bawah & Lebih Mencolok (Step 8)**: Memindahkan kotak centang **Saya setuju mengunduh berkas...** (`#unknownSizeConsent`) ke panel dock paling bawah tepat di atas tombol **Mulai patch**, dengan bingkai aksen tebal, judul tegas (*Persetujuan unduhan diperlukan*), kotak centang `22 px` yang mudah ditekan, serta transisi warna hijau konfirmasi saat dicentang sehingga selalu terlihat tanpa perlu menggulir dan tidak terlewat.

## v2.1.92 (2026-12-13)
- **Rombak Total Tata Letak Halaman Tinjau Pilihan (Step 8)**: Memperbaiki selector `#wizardStep8 .wizard-pane-scrollable` sehingga jarak vertikal antar bagian lapang dan tidak saling menempel, mengganti baris ringkasan 3-kolom sempit rata kanan menjadi baris 2-kolom rata kiri (`summary-item-copy`: label di atas nilai yang utuh + tombol pill `Ubah` `44 px` di kanan), merapikan daftar **Resource yang diperlukan** dengan badge status pill semantik (`Tersedia` / `Perlu diunduh`) tanpa titik dekoratif berlebih, serta menghilangkan kotak peringatan duplikat ketika yang tersisa hanya persetujuan ukuran berkas.

## v2.1.91 (2026-12-13)
- **Perombakan Halaman Tinjau Pilihan (Step 8) & Perbaikan Double-Start Build**: Menghapus listener ganda pada tombol `#btnWizardStartBuild` di `app.js`, menambahkan banner pemeriksaan konflik cerdas (**Mode Root + GmsCore aktif** dengan tombol 1-ketuk *Matikan GmsCore otomatis*, serta **Non-root + GmsCore belum terpasang**), meringkas kartu ringkasan dari 9 baris menjadi 6 grup datar `18 px` tanpa duplikasi, menyembunyikan resource `not-needed` (seperti *Java Runtime* pada Reseam), memindahkan checkbox persetujuan ukuran berkas ke posisi jelas di dalam panel resource, serta menampilkan alasan langsung pada subtitle tombol **Mulai patch** bila belum siap.

## v2.1.90 (2026-12-13)
- **Hotfix `selectApp` Draft Restore**: Memperbaiki referensi `foundApp.packageName` saat memulihkan draft pilihan patch di `web/js/api.js`.

## v2.1.89 (2026-12-13)
- **Perbaikan Muat Preset JSON, Auto-Save Pilihan Patch, & Anti `Failed to fetch` Saat Restart Daemon**: Memperbaiki `handleSmartOutsideDismiss` agar tidak memblokir klik terprogram (`isTrusted === false`) dari `<input type="file">` dan mengizinkan semua file manager memilih berkas `.json` di `MainActivity.kt`, menambahkan penyimpanan otomatis (*auto-save draft*) pilihan patch & opsi per aplikasi+sumber sehingga tidak hilang saat berpindah halaman atau membuka ulang aplikasi, serta menambahkan guard `restartInProgress` di `DaemonManager.kt` + retry otomatis di validasi lokasi penyimpanan agar tidak pernah muncul `Failed to fetch` saat daemon sedang memuat ulang izin file.

## v2.1.88 (2026-12-13)
- **Tutup Cerdas Saat Ketuk di Luar Menu & Overlay**: Menambahkan penutupan cerdas pada fase *capture* untuk seluruh menu mengambang (`•••` header, `Pilihan •••` patch) serta backdrop modal, sehingga ketukan di luar langsung menutup menu/overlay tanpa tidak sengaja menekan atau mengubah toggle patch di belakangnya (dan ikut menutup saat halaman mulai digulir).

## v2.1.87 (2026-12-12)
- **Pengurutan Daftar Patch A–Z Bawaan & Opsi Urut Cepat**: Mengurutkan seluruh daftar patch di Langkah 5 (**Fitur patch**) secara otomatis berdasarkan abjad **A–Z** agar mudah dipindai dan posisinya tetap stabil saat dicentang, serta menambahkan pilihan urut cepat (`A–Z`, `Z–A`, `Aktif`, `Beropsi`) di menu **Pilihan •••**.

## v2.1.86 (2026-12-12)
- **Proteksi GmsCore untuk Mode Root & Non-root**: Menambahkan dialog **konfirmasi 2 tahap** (`Konfirmasi 1 dari 2` → `Konfirmasi 2 dari 2`) setiap kali pengguna mencoba mengaktifkan patch **GmsCore/MicroG** pada mode **Root**, serta mengunci patch **GmsCore** agar selalu **wajib tercentang** (dengan badge **`Wajib Non-root`**) pada mode **Non-root** di seluruh daftar patch maupun saat memuat preset.

## v2.1.85 (2026-12-12)
- **Perbaikan Verifikasi Izin Akses Semua File (Android 11+)**: Memperbaiki bug di mana proses daemon lokal tetap membawa *mount namespace* FUSE lama setelah pengguna mengaktifkan izin **Kelola semua file** (*All Files Access*). Kini aplikasi otomatis mendeteksi perubahan izin pada `onResume` maupun saat tombol izin ditekan, memuat ulang daemon dengan *mount namespace* baru, dan langsung memverifikasi folder **Workspace** & **Output** secara otomatis.

## v2.1.84 (2026-12-12)
- **Perapian Halaman Lokasi Penyimpanan (Step 7)**: Memperbaiki kartu **Workspace** dan **Output** menjadi kartu utuh berpadding `16 px` dengan radius `18 px`, memperbarui tombol pintasan **Gunakan folder bawaan** dengan ikon dan badge status aktif (`Rekomendasi` / `✓ Aktif`), mengubah indikator status menjadi badge pill semantik (`Belum dipilih` / `Dipilih` / `Terverifikasi`), meredupkan teks path kosong, menyeragamkan tombol **Pilih folder** dan **Pakai bawaan** ke tombol pill `44 px`, serta membungkus status dan tombol izin file dalam banner peringatan yang jelas.

## v2.1.83 (2026-12-12)
- **Desain Grup Datar & Progressive Disclosure Pengaturan Lanjutan (Step 6)**: Menghilangkan border kartu berlapis dengan gaya grouped list datar berpemisah tipis, menambahkan bilah ringkasan konfigurasi aktif + tombol **Atur ulang**, menyembunyikan chip arsitektur CPU saat toggle pemangkasan nonaktif, melipat pengaturan keystore detail dan **Opsi pengembang & debug** dalam disclosure rapi, memperbaiki path keystore agar tidak terpotong (dilengkapi tombol **Salin** `44 px`), menyederhanakan bahasa untuk pengguna umum, serta meluruskan tombol `< Kembali` pada dock bawah agar rata kiri penuh.

## v2.1.82 (2026-12-12)
- **Perombakan Total Halaman Pengaturan Lanjutan (Step 6)**: Memperbaiki kontras warna teks (judul memakai warna utama dan deskripsi memakai warna sekunder yang nyaman dibaca), menyelaraskan radius kartu `18px`, menambahkan tombol aksi pill `44px` untuk **Cadangkan / Salin Path** dan **Impor Keystore** (otomatis beralih ke mode Kustom saat berkas dipilih), mengganti typo `Auto-Sync Xisr` menjadi `Sinkron otomatis`, mengubah sakelar menjadi pill switch seragam dengan ikon centang `✓` pada chip arsitektur, menyembunyikan opsi khusus Morphe CLI (`--bytecode-mode` dan bundle `.mpp`) saat sumber **Reseam** aktif, serta mengganti seluruh `alert()`/`confirm()` dengan toast aplikasi.

## v2.1.81 (2026-12-12)
- **Segarkan Cache Manifest v2 untuk Preset Opsi Reseam**: Menaikkan kunci cache manifest ke `rvx_manifest_cache_v2` agar perangkat yang sebelumnya sudah menyimpan manifest Anddea/Reseam otomatis memuat ulang seluruh daftar `option.presets` sebagai dropdown pilihan / preview visual asli.

## v2.1.80 (2026-12-12)
- **Normalisasi Preset Opsi Reseam, Dropdown Cerdas & Penghapusan `alert()` Bawaan**: Membaca seluruh daftar `option.presets` dan `allows_custom` dari manifest Reseam (Anddea/Morphe) sehingga opsi seperti **Custom Shorts action buttons**, **Overlay buttons**, **Settings for YouTube**, **Theme**, dan **SponsorBlock** langsung tampil sebagai dropdown pilihan / preview visual asli dari sumber (serta opsi *Kustom (ketik manual)…* bila diizinkan), mengganti popup `alert()` (`http://127.0.0.1 menyatakan`) dengan toast mengambang aplikasi (`showRvxToast` / `showToast`), serta langsung menyinkronkan jumlah patch aktif dan daftar kartu setelah memuat preset JSON.

## v2.1.79 (2026-12-12)
- **Perbaikan Cache CSS `editorial.css` & Input Kustom `Clone app`**: Menyelaraskan parameter versi `?v=` di `web/css/editorial.css` (yang sebelumnya tertahan di `2.1.44` sehingga di-cache *immutable* oleh WebView), menonaktifkan `outline` siku pada `:focus` maupun `:focus-visible`, serta mengganti dropdown tunggal `Default` pada **Clone app → Package name** menjadi kontrol kombinasi chip preset `Default` + kolom teks agar pengguna bisa langsung memasukkan nama paket kustom.

## v2.1.78 (2026-12-11)
- **Perbaikan Border Fokus Mengikuti Sudut Membulat pada Modal Opsi**: Mengganti `outline: 3px solid ... !important` dari `material3-tokens.css` pada kontrol di dalam `#patchOptionsModal` dengan `outline: none !important` + `border-color` & `box-shadow` membulat agar tidak pernah terpotong siku di tepi kiri/kanan.

## v2.1.77 (2026-12-11)
- **Perbaikan Border Fokus Modal Opsi & Validasi `Default` Clone App**: Menambahkan ruang padding horizontal pada `.patch-options-card .modal-body` dan mengatur `outline-offset: 0` agar garis fokus input/dropdown tidak terpotong di tepi kiri/kanan, serta mengizinkan pilihan bawaan sumber (`Default`) pada opsi `Package name` di **Clone app** tanpa memicu error format package.

## v2.1.76 (2026-12-11)
- **Pembukaan Modal Opsi Patch Instan & Tanpa Keyboard Otomatis**: Merender seluruh opsi patch secara langsung saat modal `⚙ Atur` dibuka sambil memuat preview aset di latar belakang (menghilangkan jeda *Memeriksa aset...*), mengarahkan fokus awal ke tombol tutup agar keyboard Android tidak langsung muncul menutupi layar, dan mempertahankan posisi gulir `#wizardPatchesScroll` saat menyimpan.

## v2.1.75 (2026-12-11)
- **Perapian Modal Opsi Patch (`⚙ Atur`)**: Mengubah tinggi modal `#patchOptionsModal` menjadi `height: auto` (`max-height: 90dvh`) agar tidak menyisakan ruang kosong besar saat opsi sedikit, menyamakan font header `Opsi patch` & metadata ke sans-serif, memformat daftar poin `- item` di deskripsi opsi menjadi baris terstruktur (`• item`), menyusun input & tombol `Pilih folder / gambar / berkas` dalam satu baris 2 kolom (`minmax(0, 1fr) auto`), serta memastikan tinggi target sentuh kontrol minimal `44 px`.

## v2.1.74 (2026-12-11)
- **Audit & Perapian Halaman Fitur Patch (Step 5)**: Menyematkan (*sticky*) baris filter `Semua / Aktif / Beropsi`, `Pilihan •••`, kelompok fitur, serta penghitung patch aktif saat daftar digulir, menambah ruang aman bawah (`84px`) serta memperkecil tombol `↑` (`44×44 px`) agar tidak menutupi tombol `⚙ Atur`, meredupkan tombol `⚙ Atur` pada patch yang nonaktif, dan menerapkan `.wizard-nav-dock-stacked` pada footer `#wizardStep5`.

## v2.1.73 (2026-12-11)
- **Perapian Tata Letak Modal GmsCore & Detail Rilis**: Menata ulang kartu varian GmsCore dengan grid 3 kolom (`radio | info | tombol ⓘ tanpa bingkai`), meringkas teks agar seragam 2 baris tanpa sesak, memperluas ruang daftar agar tidak terpotong di bawah, mengubah metadata detail rilis menjadi grid 2×2 yang rapi, serta memformat catatan rilis GitHub agar bersih tanpa sintaks markdown mentah.

## v2.1.72 (2026-12-11)
- **Tombol Info & Detail Rilis GmsCore**: Menambahkan tombol info (`ⓘ`) pada setiap kartu varian di **Pengelola MicroG / GmsCore** untuk membuka lembar detail berisi repositori, ID paket, versi & tanggal rilis, catatan rilis GitHub, serta daftar aset APK lengkap beserta ukuran file (seperti varian Universal, `arm64-v8a`, atau `-noicon`) yang dapat diunduh langsung.

## v2.1.71 (2026-12-11)
- **Perbaikan Tampilan Kartu & Badge Modal GmsCore**: Memastikan badge rekomendasi `Morphe & RVX` pada kartu **Morphe MicroG RE** tampil penuh di layar mobile dan mencegah kartu varian di dalam daftar modal tertekan/terpotong saat digulir (`flex: 0 0 auto`).

## v2.1.70 (2026-12-11)
- **Pembaruan Pengelola GmsCore & Resolusi Rilis GitHub Dinamis**: Menambahkan varian resmi **Morphe MicroG RE** (`MorpheApp/MicroG-RE`) dan **Reseam GmsCore** (`Reseam/gmscore`) ke pengelola GmsCore mode **Non-root**, mengganti seluruh tautan unduhan statis yang kedaluwarsa/404 dengan resolver rilis terbaru GitHub API + cache lokal & fallback aman ke `/releases/latest`, memilih rekomendasi GmsCore otomatis sesuai engine aktif, serta memperluas `<queries>` paket GmsCore di Android manifest.

## v2.1.69 (2026-12-11)
- **Audit & Perbaikan Halaman Cara Pemasangan**: Menyelaraskan lingkaran radio `.install-mode-radio` agar sejajar vertikal di tengah kartu (bukan melayang di pojok), menerapkan footer `.wizard-nav-dock-stacked` agar teks petunjuk tidak terpotong, menyeragamkan header kompak satu baris, memperbaiki deteksi dan tombol `Periksa GmsCore` (min. `44 px`) saat memilih mode **Non-root** sebelum masuk ke langkah **Fitur patch**, menjaga fokus tetap pada kartu terpilih, serta menghilangkan render daftar patch prematur.

## v2.1.68 (2026-12-11)
- **Audit & Penyempurnaan Halaman Versi APK**: Menambahkan umpan balik error validasi untuk input versi manual, menyinkronkan ulang tab ke `Direkomendasikan` saat ganti aplikasi/sumber serta menjaga isi kotak pencarian tetap sinkron saat kembali, memperbaiki visibilitas tombol `Muat berikutnya` pada katalog besar, menyatukan gaya kartu radio tanpa panah palsu `›`, memindahkan akordeon versi manual ke dalam area gulir, menambah pintasan ke `Katalog APK` / versi terpasang bagi sumber universal, serta menaikkan target sentuh tab filter minimal `44 px`.

## v2.1.67 (2026-12-07)
- **Navigasi & Pemilihan Instan tanpa Lompatan Urutan Lintas Halaman**: Menghapus pengurutan ulang item terpilih ke baris teratas dan menjaga posisi gulir di halaman **Sumber**, memperbarui status pilihan radio secara langsung di tempat (*in-place*) pada langkah **Rilis** dan **Versi APK** tanpa merombak DOM, mengaktifkan transisi instan **Sumber → Rilis** dan **Rilis → Versi APK** menggunakan data cache lokal serta prefetch latar belakang manifest patch terdeduplikasi.

## v2.1.66 (2026-12-07)
- **Penyimpanan Cache Permanen & Sinkronisasi ETag untuk Rilis & Patch**: Menyimpan hasil penyegaran daftar rilis, aset tag, dan metadata patch secara permanen di cache lokal maupun penyimpanan perangkat sehingga tidak hilang saat aplikasi dimulai ulang, serta menambahkan sinkronisasi bersyarat `If-None-Match` (`304 Not Modified`) untuk memverifikasi pembaruan tanpa membuang kuota API secara berulang.

## v2.1.65 (2026-12-07)
- **Rombak Tata Letak Versi APK & Pencarian Katalog Penuh**: Merampingkan langkah **Versi APK** agar selaras dengan halaman Sumber dan Rilis — header 1 baris dengan meta inline, tab **`Direkomendasikan`** dan **`Katalog APK`** tanpa duplikasi label, filter `Rilis [ Semua | Stabil | Beta ]` satu baris di tab katalog, kartu versi terpisah yang seragam tanpa kotak luar ganda, footer bertumpuk rapi, serta pencarian versi yang langsung menelusuri seluruh katalog (termasuk entri halaman selanjutnya yang belum dimuat dan awalan `v`).

## v2.1.64 (2026-12-07)
- **Tab `Direkomendasikan` & `Semua` pada Langkah Pilih Versi APK**: Mengganti overlay terpisah *Lihat versi lainnya* dengan tab langsung `Direkomendasikan` dan `Semua` yang seragam dengan halaman Sumber/Rilis, lengkap dengan sub-filter `Semua / Stabil / Beta`, kotak pencarian dengan tombol hapus `×` + ikon pencarian header tersemat, akordeon input versi manual, dan konfirmasi risiko kompatibilitas sebelum memilih versi di luar rekomendasi sumber.

## v2.1.63 (2026-12-07)
- **Pencarian Rilis Seragam dengan Halaman Sumber**: Menyamakan tata letak bilah pencarian di langkah **Rilis** dengan langkah **Sumber** — filter `Semua / Stabil / Pra-rilis` tetap tersemat di atas, kotak pencarian versi beserta tombol hapus `×` berada di bagian atas daftar gulir, ikon pencarian header `🔍` muncul saat daftar digulir, dan menekan ikon tersebut menyematkan kotak pencarian secara terus-menerus hingga tombol `×` ditekan.

## v2.1.62 (2026-12-07)
- **Muat Rilis Lebih Lama di Langkah Pemilihan Rilis**: Menambahkan pagination bertahap (`Muat rilis lebih lama`) di daftar rilis melalui halaman HTML rilis GitHub maupun API tanpa mengorbankan batas rate-limit awal, menghapus batas tampilan 30 entri, mempertahankan riwayat yang sudah dimuat saat penyegaran latar belakang, dan tetap menampilkan tombol muat lanjutan ketika filter `Stabil` belum menemukan kecocokan di 10 entri terbaru.

## v2.1.61 (2026-12-07)
- **Dukungan Hyperlink Penuh pada Catatan Rilis**: Mendekode atribut `&quot;` dan `&apos;` pada feed Atom GitHub agar tautan (`Add to Reseam Manager`, tag perbandingan rilis, nomor issue/PR, dan hash commit) serta URL mentah pada catatan rilis tetap aktif sebagai hyperlink yang jelas bergaris bawah dan dapat langsung ditekan ke browser sistem atau aplikasi tujuan tanpa ketergantungan hover.

## v2.1.60 (2026-12-07)
- **Format Catatan Rilis Konsisten di Semua Dialog**: Memindahkan konversi HTML feed Atom GitHub (`normalizeReleaseBodyToMarkdown`) ke helper bersama `renderReleaseNotesMarkdown` sehingga modal catatan rilis di langkah **Rilis** (`Release Notes`) juga tampil rapi tanpa tag HTML mentah, dilengkapi penanda kanal `Stabil` / `Dev` pada lencana versinya.

## v2.1.59 (2026-12-07)
- **Informasi Sumber (`ⓘ`) Lengkap & Transparan**: Merombak modal informasi sumber dengan dua tab (`Rilis & Ringkasan` serta `Daftar Patch`), menampilkan kartu rilis **Stabil terbaru** vs **Pra-rilis / Dev** beserta catatan rilis berlabel versi dan kanal agar tidak tertukar, kecocokan serta versi APK rekomendasi untuk aplikasi terpilih, dan daftar patch yang dapat difilter/dicari dengan rincian opsi (judul, nilai bawaan, pilihan, dan deskripsi) ditampilkan secara terbuka di setiap kartu.

## v2.1.58 (2026-12-07)
- **Label Sumber & Pencarian Header Tersemat**: Menyederhanakan label `Sumber patch` menjadi `Sumber` pada tahap pemilihan sumber dan ringkasan, serta menjaga ikon pencarian di header beserta bilah pencarian tetap tersemat di layar setelah ditekan hingga pengguna menekan tombol hapus `×`.

## v2.1.57 (2026-12-07)
- **Perbaikan Fokus Kotak Pencarian & Pengindeksan Pencarian Sumber Patch**: Menghapus garis fokus persegi di dalam input `.tag-search-input` / `.patch-search-input` sehingga hanya bingkai pil luar yang menyorot rapi, serta menambahkan pemeringkatan relevansi pencarian sumber (`getSourceSearchScore`) dan penyegaran rilis otomatis bagi hasil pencarian agar nama sumber yang cocok persis (seperti `Morphe Official`) selalu berada di urutan teratas dengan tanggal rilis terbaru.

## v2.1.56 (2026-12-07)
- **Pembaruan Rilis Sumber Patch Otomatis, Anti-Limit, dan Non-Disruptif**: Saat modal **Sumber patch** atau **Rilis** dibuka, aplikasi langsung menyegarkan rilis terbaru sumber kompatibel di latar belakang menggunakan cache bersyarat `ETag` (`304 Not Modified`) dan cache aset per-tag tanpa membakar kuota 60/jam REST API GitHub, mendukung refresh manual menyeluruh di Tahap 2, menangani cooldown rate-limit (`403`/`429`) dengan status jujur, dan menjaga pilihan sumber, tag, versi, serta daftar patch aktif tidak pernah terganggu atau ter-reset saat pengguna melanjut ke tahap build.
- **Tata Letak Opsi A Sumber Patch, Tombol Ikon Header Ramping, & FAB `↑` Konsisten**: Memindahkan kotak **Cari sumber…** ke bawah filter di dalam area gulir sehingga ikut tersembunyi ke ikon `🔍` header atas saat daftar digulir, memindahkan tombol tambah `+` ke sebelah ikon pemulihan sumber bawaan yang berbeda bentuk di header atas agar bilah bawah simetris, merapikan tombol `⚙ Atur` (`44 px`) dan pil jumlah patch non-tombol di Fitur patch, serta menyediakan FAB `↑` kembali ke atas dengan auto-hide pintar di seluruh halaman gulir wizard.

## v2.1.55 (2026-12-06)
- **Perapian Jarak & Penyelarasan Kontrol Halaman Patch**: Memberi jarak vertikal yang bersih antar bilah kontrol atas (`Cari nama patch`, filter segmen, pengelompokan, dan pil preset) agar tidak saling menempel, menyelaraskan lebar kolom tombol `Pilihan •••` dengan penghitung patch aktif serta membagi rata tiga tombol preset, serta menambah jarak antara daftar gulir dan bilah aksi bawah.

## v2.1.54 (2026-12-06)
- **Perombakan Total Tahap 2 Patch (Material 3 Terpadu)**: Menyelaraskan sub-halaman Sumber Patch, Rilis, Versi APK, Cara Pemasangan, dan Fitur Patch dengan kartu tonal Material 3 tanpa bingkai ganda, scrollbar netral, pill filter rilis simetris (`Semua | Stabil | Dev`), perbaikan kartu tanggal rilis agar tidak terpotong, penyatuan tombol `< Kembali` di bilah bawah halaman Rilis, serta pemisahan tombol `Reset` dari ikon Muat ulang di header.
- **Ruang Pemilihan Patch Jauh Lebih Lega**: Memadatkan kontrol pencarian & filter di Sumber Patch serta menonaktifkan sticky header pada kontrol Fitur Patch agar seluruh area gulir menampilkan jauh lebih banyak daftar patch, dilengkapi tombol FAB `↑` dengan auto-hide pintar.

## v2.1.53 (2026-12-06)
- **FAB Panah Atas Pintar dengan Auto-Hide Saat Diam**: Tombol `↑` di Langkah 1 otomatis bersembunyi secara halus setelah pengguna diam selama ~1,8 detik agar tidak menutupi radio pilihan kartu aplikasi, dan langsung muncul kembali saat pengguna mulai menggeser daftar (terutama gestur gulir naik) tanpa mengganggu penekanan atau fokus keyboard.

## v2.1.52 (2026-12-06)
- **Tombol Kembali ke Atas (FAB `↑`) Daftar Aplikasi**: Menambahkan tombol aksi mengambang Material 3 di sudut kanan bawah di atas bilah navigasi Langkah 1 yang otomatis muncul saat daftar digulir jauh agar pengguna dapat kembali ke aplikasi populer paling atas dalam satu ketukan.

## v2.1.51 (2026-12-06)
- **Perbaikan Scroll & Pencarian Langkah 1 (Aplikasi)**: Memindahkan tombol pencarian kompak (`#wizardAppSearchToggle`) ke bilah header atas tepat di sebelah tombol muat ulang saat daftar aplikasi digulir melewati bilah pencarian.
- **Menghilangkan Celah Kosong & Lompatan Scroll**: Menghapus ruang kosong di bawah tab langkah saat menggulir daftar aplikasi dan menghentikan reset posisi scroll otomatis agar gulir daftar terasa mulus.

## v2.1.50 (2026-12-06)
- **Dukungan Dual-Engine Dua Arah — Morphe (`.mpp`) + Reseam (`.reseam`)**: Menambahkan integrasi penuh untuk rilis sumber patch terbaru berbasis **Reseam** (seperti `anddea/revanced-patches v5.0.0-dev.1+`) berdampingan dengan sumber **Morphe (`.mpp`)** tanpa menghapus kompatibilitas rilis lama.
- **Arsitektur 1 Daemon Residen + Eksekusi On-Demand**: Tetap menjalankan hanya satu daemon latar belakang (`rvx-daemon`), sementara engine `morphe-cli` maupun native binary ARM64 `libreseam.so` dijalankan secara *on-demand* (single-shot) hanya ketika build berjalan agar bebas beban RAM/CPU saat idle.
- **Native Reseam Tanpa Ketergantungan Java Runtime**: Rilis `.reseam` berjalan langsung melalui biner native Rust dengan verifikasi kunci publik (`--trust`), dukungan mode Root (`--mount`), keystore persisten, dan tanpa kewajiban mengunduh OpenJDK 21.
- **Normalizer Manifest & Katalog Lintas Ekosistem**: Memperbarui parser katalog sumber dan manifest agar mengenali aset rilis `patches.json` maupun `patches-list.json`, menambahkan proxy manifest lokal (`/api/v1/sources/manifest`) untuk aset rilis GitHub tanpa hambatan CORS WebView, lencana engine (`Reseam` / `Morphe`) di pemilih rilis, serta pemeriksaan kesiapan adaptif pada Preflight Doctor dan layar ringkasan.

## v2.1.49 (2026-12-02)
- **Identitas & Antarmuka Baru — RVext Patcher (Material 3)**: Memperbarui identitas aplikasi Android (`com.rvext.patcher`), animasi splash wordmark RVext Patcher, serta sistem tema Material 3 terang/gelap yang mengikuti preferensi sistem atau pilihan manual pengguna.
- **Alur Wizard 4-Tahap & Katalog Sumber Terstruktur**: Menyederhanakan navigasi wizard menjadi 4 tahap utama (Aplikasi & Sumber, Versi & Mode, Kurasi Patch, Tinjau & Build), lengkap dengan laci tambah sumber kustom, konfirmasi dua-ketuk tanpa dialog browser bawaan, filter rilis, dan pratinjau detail patch per sumber.
- **Verifikasi Provenance & Integritas Artefak Build**: Menambahkan pemeriksaan SHA-256 sidecar registry/bundle, pencatatan sidik jari konfigurasi (`configuration_fingerprint`), laporan provenance build JSON, serta penampilan status `BUNDLE_PROVENANCE` / `BUILD_PROVENANCE` secara real-time di log progres UI.
- **Kepatuhan Modularitas Ketat (< 1.000 Baris)**: Memecah komponen stylesheet (`material3-tokens.css`, `material3.css`), modul UI wizard (`ui-wizard-apps.js`, `ui-source-details.js`, `ui-microg.js`), modul I/O daemon (`patcher_io.rs`), dan kelas Java add-on pembaruan agar seluruh berkas sumber tetap ringkas dan mudah dipelihara.
- **Penyempurnaan Stabilitas & Sinkronisasi Cache**: Menyelaraskan daftar aset Service Worker PWA, bundel tunggal offline `rvx-local.html`, serta dukungan deteksi status paket `com.rvext.patcher` di daemon lokal.

## v2.1.48 (2026-11-08)
- **100% End-to-End Build Pipeline Success**: Memverifikasi keberhasilan penuh proses build patch YouTube di perangkat Infinix NOTE 10 Pro tanpa kegagalan: seluruh 85 patch berhasil diaplikasikan langsung via Morphe CLI smali engine, menghasilkan berkas `YouTubeRevanced.apk` (106 MB) dan modul Magisk/KernelSU/APatch `RVX-MultiApp-Flashable.zip` (83 MB) ke direktori `/storage/emulated/0/Rvext/Output/`.
- **Wired Step 8 Build Trigger & Navigation Handlers**: Menyambungkan event listener tombol `#btnWizardStartBuild` (`Unduh resource & mulai build`), `#btnWizardFinish` (`Simpan konfigurasi`), serta tombol kembali Step 8 (`#btnWizStep8Back`) pada `ui-wizard-flow.js` untuk transisi mulus ke layar progres kompilasi.
- **Intelligent Local Stock APK Discovery**: Memperluas pemindaian stok APK lokal pada `daemon/src/apk.rs` untuk secara otomatis mencari dan memvalidasi berkas APK yang cocok dari `/sdcard/Download` dan direktori cache Revancify-Xisr, menghindari kendala bot protection Cloudflare 403 saat scraping daring.
- **Active Preflight Doctor Runtime Probing**: Menambahkan fallback probe aktif (`probe_java` & `cli_valid`) pada daemon `/api/v1/system/status` sehingga status Java OpenJDK 21 dan Morphe CLI langsung terverifikasi hijau (*Terverifikasi*) sejak awal tanpa menunggu build dijalankan.
- **Default Recommended Preset Auto-Selection**: Mengaktifkan preset kurasi *Rekomendasi* (86 patch) secara otomatis saat memasuki Langkah 5 bila belum ada patch yang dipilih, menghilangkan hambatan tombol lanjut non-aktif.
- **Strict Codebase Line-Count Compliance (< 1.000 Baris)**: Merapikan dan memadatkan `web/index.html` dari 2.565 baris menjadi 891 baris, serta memisahkan logika APK dari `daemon/src/patcher.rs` ke `daemon/src/apk.rs`, memastikan 100% seluruh berkas source code dalam proyek berada di bawah batas ketat 1.000 baris.
- **Temporary CI/CD Push Workflow Suspension**: Menonaktifkan pemicu push otomatis pada GitHub Actions workflow untuk memfokuskan pengembangan iteratif lokal dan pengujian stabilitas perangkat.

## v2.1.39 (2026-11-01)
- **Modular MicroG & Stock APK Downloader Engine**: Memisahkan logika manajemen MicroG dan pengunduh stock APK ke modul mandiri (`ui-microg.js`) untuk menjaga modularitas kode dan kepatuhan penuh terhadap batas ukuran berkas.
- **Wizard Quick Dashboard & Diagnostic Access**: Menambahkan tombol pintas navigasi langsung ke Beranda dan Diagnostik Sistem Preflight dari menu header wizard untuk memudahkan pemantauan kesiapan perangkat setiap saat.
- **Offline Cache & Service Worker Sync**: Memperbarui manifes Service Worker dan precache shell untuk mencakup seluruh modul baru (MicroG Manager, Presets, dan Smart Recovery) demi keandalan penuh saat offline.

## v2.1.38 (2026-11-01)
- **Preflight System Doctor**: Menambahkan kartu diagnostik kesiapan sistem otomatis real-time di Dashboard Beranda untuk memantau status Java Runtime (JRE), Morphe CLI Engine, Hak Akses Perangkat (Root/Non-Root), Kapasitas Sisa Memori Penyimpanan, dan Kesiapan MicroG/GmsCore sebelum proses patch dimulai.
- **MicroG & GmsCore Manager Terintegrasi**: Menyediakan pengelola MicroG lengkap dengan rekomendasi varian resmi (🌟 ReVanced GmsCore [Rekomendasi Utama], ⚡ mMicroG by Inotia00, 📱 Huawei/Honor GmsCore, dan 🏛️ Vanced MicroG Legacy), deteksi otomatis instalasi paket di HP, serta opsi 1-klik unduh & pasang untuk menjamin stabilitas mode Non-Root.
- **In-App Recommended Stock APK Downloader**: Menambahkan tombol unduh langsung APK stok unpatched versi rekomendasi resmi pada Langkah 3 (Versi Target) dengan integrasi background downloader daemon (`/api/v1/downloads/stock-apk`).
- **Smart Signature Mismatch Interceptor**: Menambahkan pendeteksian cerdas error konflik signature (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`) pada instalasi root, dengan peringatan dan panduan otomatis untuk beralih ke Live Hot-Mount atau mengaktifkan modul CorePatch.
- **Curated Patch Presets (1-Sentuh)**: Menambahkan tombol preset kurasi instan: *🌟 Rekomendasi Utama (Balanced)*, *⚡ Minimalis & Performa (Adblock & Background Play)*, serta *🛠️ Power User (Lengkap)* pada kurasi patch Langkah 4.
- **Keep-Screen-On & Process Stability**: Mengintegrasikan `FLAG_KEEP_SCREEN_ON` pada Android native bridge selama proses kompilasi smali Morphe CLI untuk mencegah OS Android mematikan proses akibat sleep/hemat daya.
- **Storage Junk & Cache Cleaner**: Menambahkan endpoint backend (`/api/v1/storage/clean-cache`) dan tombol antarmuka untuk membersihkan berkas dex, smali sementara, dan cache yang membebani memori internal.

## v2.1.37 (2026-10-31)
- **Direct Silent Root Installation**: Menambahkan opsi instalasi langsung dengan hak akses root (`pm install -r -d`) yang dieksekusi secara senyap di background melalui penyalinan sementara ke `/data/local/tmp` untuk menghindari pembatasan SELinux FUSE, dengan fallback mulus ke Package Installer jika hak root tidak tersedia.
- **Fixed Automatic Package Installer Popup**: Memperbaiki evaluasi kondisi status root pada antarmuka patcher (`ui-morphe.js`) agar proses selesai di mode root tidak lagi salah membuka jendela Package Installer sistem secara otomatis.
- **Integrated Output File Management (Copy & Move)**: Menambahkan modal antarmuka dan endpoint backend (`/api/v1/storage/file-op` serta `copyOrMoveFile` native bridge) untuk memudahkan pengguna menyalin atau memindahkan APK hasil patch maupun modul ZIP flashable ke folder Download (`/sdcard/Download`), folder Revancify-Xisr, atau direktori kustom lainnya.

## v2.1.36 (2026-10-31)
- **Morphe CLI v1.20.0 ABI Compatibility Upgrade**: Memperbarui URL rilis Morphe CLI engine dari v1.18.0 ke versi resmi terbaru v1.20.0 (`morphe-desktop-1.20.0-all.jar`). Menyelesaikan error runtime kritis `java.lang.NoSuchMethodError: 'void app.morphe.patcher.patch.Compatibility.<init>(..., FormFactor, ...)'` akibat ketidakcocokan ABI antara bundle patch Kotlin (`patches.mpp`) dan CLI patcher.
- **Robust Multi-Path SU & Termux JRE Integration**: Memperbarui mekanisme deteksi dan sinkronisasi runtime Java pada `daemon/src/jre.rs` dengan resolusi dinamis binary root (`/system/bin/su`, `/data/adb/ap/bin/su`) sehingga sinkronisasi OpenJDK 21 dari lingkungan Termux ke internal module partition berjalan mulus tanpa terhalang isolasi permission Bionic.
- **Direct Full-Patch Verification**: Memverifikasi keberhasilan end-to-end patching langsung pada perangkat Infinix NOTE 10 Pro dengan 84 patches diaplikasikan tanpa error dan menghasilkan berkas APK 194MB valid dan ter-sign.

## v2.1.35 (2026-10-31)
- **Automatic Installed & Local Stock APK Prioritization**: Wizard langkah 3 (Versi APK) kini secara otomatis mendeteksi versi aplikasi yang telah terpasang di perangkat (PackageManager) serta berkas stock APK lokal yang tersedia di penyimpanan (/sdcard/Revancify-Xisr, /sdcard/RVX-Patcher, /sdcard/Download), menempatkannya di posisi teratas dengan label Terpasang di HP dan otomatis memilihnya agar proses patching berjalan instan tanpa perlu unduhan 180MB.
- **Intelligent Stock APK Local Fallback**: Memperluas mekanisme pencarian stock APK pada daemon patcher untuk secara otomatis menggunakan berkas APK lokal yang valid dari penyimpanan jika versi target daring tidak ditemukan atau terhalang Cloudflare.
- **Native Android Bridge Enhancements**: Menambahkan method getInstalledAppVersion dan openBrowser pada AndroidBridge (MainActivity.kt) untuk pembacaan paket Android instan tanpa latency dan dukungan pembukaan tautan unduh APKMirror langsung via browser sistem.
- **Daemon Process Root Elevation Support**: DaemonManager.kt kini memeriksa ketersediaan shell su dan menjalankan binary librvx_daemon.so di bawah konteks root jika diizinkan, memberikan akses menyeluruh terhadap namespace mount dan storage tanpa limitasi Bionic linker.
- **Full Path SU Binary Resolution**: Memperbarui deteksi su pada daemon (utils.rs) untuk memeriksa jalur absolut (/system/bin/su, /data/adb/ap/bin/su, dsb.) untuk kompatibilitas penuh dengan manajer root modern (APatch, KernelSU, Magisk).

## v21.13.164-R1 (2026-10-24)

### Update
- Patched with Revancify Xisr Tool v1.4.6
- Based on [Anddea Patch v4.4.0-dev.8](https://github.com/anddea/revanced-patches/releases/tag/v4.4.0-dev.8) (thanks to Anddea)
- All patch included!
- Cek this [Log Patch](https://github.com/Zy0x/YouTube-Revanced/blob/main/patch_log.txt) if u want

### Fix & Problem
- For Non-Root Devices, If you encounter a "Playback ID: XXXXX" error or experience problems while seeking video, try going to RVX - Misc and disabling the PoToken Provider, then spoofing the video stream with another client.
- For Another fix & problem Read in [here](https://github.com/Zy0x/YouTube-Revanced/tree/main#%EF%B8%8F-fix--problem)

`Note: Always Read README.MD first!` 

