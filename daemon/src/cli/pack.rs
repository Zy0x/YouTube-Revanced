use std::fs::File;
use std::io::Write;
use std::path::{Path, PathBuf};
use zip::write::SimpleFileOptions;
use zip::CompressionMethod;

pub async fn run_pack(modpath: PathBuf, output: Option<PathBuf>) -> anyhow::Result<()> {
    let out_zip = output.unwrap_or_else(|| modpath.join("YouTube-RVX-Flashable.zip"));
    println!("📦 [Pack] Packaging flashable Magisk/KernelSU/APatch module...");
    println!("  Source: {}", modpath.display());
    println!("  Output: {}", out_zip.display());

    if let Some(parent) = out_zip.parent() {
        std::fs::create_dir_all(parent)?;
    }

    let tmp_zip = out_zip.with_extension("zip.tmp");
    let _ = std::fs::remove_file(&tmp_zip);
    let pack_result = (|| -> anyhow::Result<()> {
        let file = File::create(&tmp_zip)?;
        let mut zip = zip::ZipWriter::new(file);

        let default_options = SimpleFileOptions::default()
            .compression_method(CompressionMethod::Deflated)
            .compression_level(Some(6));

        // Essential items to include in module ZIP
        let items_to_pack = [
            "module.prop",
            "app_manifest.tsv",
            "skip_mount",
            "customize.sh",
            "service.sh",
            "action.sh",
            "uninstall.sh",
            "META-INF",
            "bin",
            "webroot",
            "app",
            "ori",
            "youtube",
        ];

        for item in items_to_pack {
            let src_path = modpath.join(item);
            if src_path.exists() {
                if src_path.is_file() {
                    add_file_to_zip(&mut zip, &src_path, item, default_options)?;
                } else if src_path.is_dir() {
                    add_dir_to_zip(&mut zip, &src_path, item, default_options)?;
                }
            }
        }

        zip.finish()?;
        Ok(())
    })();

    if let Err(err) = pack_result {
        let _ = std::fs::remove_file(&tmp_zip);
        return Err(err);
    }
    if out_zip.exists() {
        let _ = std::fs::remove_file(&out_zip);
    }
    std::fs::rename(&tmp_zip, &out_zip)?;
    let metadata = std::fs::metadata(&out_zip)?;
    let size_mb = metadata.len() as f64 / (1024.0 * 1024.0);
    println!(
        "✅ [Pack] Module ZIP created successfully! ({:.2} MB)",
        size_mb
    );
    Ok(())
}

fn add_file_to_zip<W: Write + std::io::Seek>(
    zip: &mut zip::ZipWriter<W>,
    src: &Path,
    archive_name: &str,
    options: SimpleFileOptions,
) -> anyhow::Result<()> {
    let mut file = File::open(src)?;
    let clean_name = archive_name.replace('\\', "/");
    let mut opts = options;
    if clean_name.to_ascii_lowercase().ends_with(".apk") {
        // APKs are already ZIP-compressed; Stored requires compression_level(None) in zip 2.4.
        opts = opts
            .compression_method(CompressionMethod::Stored)
            .compression_level(None);
    }

    let is_exec = clean_name.ends_with(".sh")
        || clean_name.contains("bin/")
        || clean_name.ends_with("META-INF/com/google/android/update-binary")
        || clean_name.contains("update-binary");

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = if is_exec {
            0o755
        } else {
            src.metadata()
                .map(|m| m.permissions().mode() | 0o644)
                .unwrap_or(0o644)
        };
        opts = opts.unix_permissions(mode);
    }
    #[cfg(not(unix))]
    {
        opts = opts.unix_permissions(if is_exec { 0o755 } else { 0o644 });
    }

    zip.start_file(clean_name, opts)?;
    std::io::copy(&mut file, zip)?;
    Ok(())
}

fn add_dir_to_zip<W: Write + std::io::Seek>(
    zip: &mut zip::ZipWriter<W>,
    src_dir: &Path,
    base_prefix: &str,
    options: SimpleFileOptions,
) -> anyhow::Result<()> {
    for entry in std::fs::read_dir(src_dir)? {
        let entry = entry?;
        let path = entry.path();
        let file_name = entry.file_name();
        let name_str = file_name.to_string_lossy();
        let rel_name = format!("{}/{}", base_prefix, name_str);

        if path.is_dir() {
            add_dir_to_zip(zip, &path, &rel_name, options)?;
        } else if path.is_file() {
            add_file_to_zip(zip, &path, &rel_name, options)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::run_pack;
    use std::io::Read;

    #[tokio::test]
    async fn packs_module_with_stored_apk_and_deflated_scripts() {
        let base = std::env::temp_dir().join(format!(
            "rvx_pack_test_{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos()
        ));
        std::fs::create_dir_all(base.join("app")).unwrap();
        std::fs::write(base.join("module.prop"), b"id=YouTube-RVext\n").unwrap();
        std::fs::write(
            base.join("app_manifest.tsv"),
            b"com.google.android.youtube|21.45.90|app/YouTube-RVext-21.45.90.apk|\n",
        )
        .unwrap();
        std::fs::write(
            base.join("app/YouTube-RVext-21.45.90.apk"),
            b"PK\x03\x04dummyapk",
        )
        .unwrap();

        let out = base.join("out.zip");
        run_pack(base.clone(), Some(out.clone())).await.unwrap();
        assert!(out.is_file());

        let file = std::fs::File::open(&out).unwrap();
        let mut archive = zip::ZipArchive::new(file).unwrap();
        assert_eq!(
            archive
                .by_name("app/YouTube-RVext-21.45.90.apk")
                .unwrap()
                .compression(),
            zip::CompressionMethod::Stored
        );
        let mut manifest_text = String::new();
        archive
            .by_name("app_manifest.tsv")
            .unwrap()
            .read_to_string(&mut manifest_text)
            .unwrap();
        assert!(manifest_text.contains("YouTube-RVext-21.45.90.apk"));

        let _ = std::fs::remove_dir_all(base);
    }
}
