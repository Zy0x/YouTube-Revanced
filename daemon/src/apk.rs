//! Read APK identity from the manifest instead of trusting filenames or pm output.
use crate::state::AppState;
use std::io::Read;
use std::path::{Path, PathBuf};

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ApkIdentity {
    pub package: String,
    pub version: String,
}

fn u16_at(bytes: &[u8], at: usize) -> Result<usize, String> {
    bytes
        .get(at..at + 2)
        .map(|v| u16::from_le_bytes([v[0], v[1]]) as usize)
        .ok_or_else(|| "Manifest APK terpotong".into())
}
fn u32_at(bytes: &[u8], at: usize) -> Result<usize, String> {
    bytes
        .get(at..at + 4)
        .map(|v| u32::from_le_bytes(v.try_into().unwrap()) as usize)
        .ok_or_else(|| "Manifest APK terpotong".into())
}
fn length8(bytes: &[u8], at: &mut usize) -> Result<usize, String> {
    let first = *bytes.get(*at).ok_or("String manifest terpotong")? as usize;
    *at += 1;
    if first & 0x80 == 0 {
        return Ok(first);
    }
    let second = *bytes.get(*at).ok_or("String manifest terpotong")? as usize;
    *at += 1;
    Ok(((first & 0x7f) << 8) | second)
}
fn string_pool(bytes: &[u8], start: usize, size: usize) -> Result<Vec<String>, String> {
    let header = u16_at(bytes, start + 2)?;
    let count = u32_at(bytes, start + 8)?;
    let utf8 = u32_at(bytes, start + 16)? & 0x100 != 0;
    let data = u32_at(bytes, start + 20)?;
    if count > 100_000 || header + count * 4 > size {
        return Err("Invalid manifest string pool".into());
    }
    let mut strings = Vec::with_capacity(count);
    let chunk = bytes
        .get(start..start + size)
        .ok_or("Truncated manifest string pool")?;
    for index in 0..count {
        let mut at = data
            .checked_add(u32_at(chunk, header + index * 4)?)
            .ok_or("Invalid string offset")?;
        let value = if utf8 {
            length8(chunk, &mut at)?;
            let len = length8(chunk, &mut at)?;
            String::from_utf8(
                chunk
                    .get(at..at + len)
                    .ok_or("Truncated manifest string")?
                    .to_vec(),
            )
            .map_err(|_| "Invalid UTF-8 in manifest")?
        } else {
            let first = u16_at(chunk, at)?;
            at += 2;
            let len = if first & 0x8000 != 0 {
                let second = u16_at(chunk, at)?;
                at += 2;
                ((first & 0x7fff) << 16) | second
            } else {
                first
            };
            if len > chunk.len() / 2 {
                return Err("Invalid manifest string length".into());
            }
            let words = chunk
                .get(at..at + len * 2)
                .ok_or("Truncated manifest string")?
                .chunks_exact(2)
                .map(|b| u16::from_le_bytes([b[0], b[1]]))
                .collect::<Vec<_>>();
            String::from_utf16(&words).map_err(|_| "Invalid UTF-16 in manifest")?
        };
        strings.push(value);
    }
    Ok(strings)
}

pub fn manifest_identity(bytes: &[u8]) -> Result<ApkIdentity, String> {
    if u16_at(bytes, 0)? != 3 {
        return Err("AndroidManifest is not Android binary XML".into());
    }
    let end = u32_at(bytes, 4)?;
    if end > bytes.len() {
        return Err("Truncated AndroidManifest".into());
    }
    let mut at = u16_at(bytes, 2)?;
    let mut strings = Vec::new();
    while at + 8 <= end {
        let kind = u16_at(bytes, at)?;
        let header = u16_at(bytes, at + 2)?;
        let size = u32_at(bytes, at + 4)?;
        if size < 8 || header > size || at + size > end {
            return Err("Invalid manifest chunk".into());
        }
        if kind == 1 {
            strings = string_pool(bytes, at, size)?;
        }
        if kind == 0x0102
            && strings.get(u32_at(bytes, at + 20)?).map(String::as_str) == Some("manifest")
        {
            let offset = u16_at(bytes, at + 24)?;
            let stride = u16_at(bytes, at + 26)?;
            let count = u16_at(bytes, at + 28)?;
            if stride < 20 || header + offset + count * stride > size {
                return Err("Invalid manifest attributes".into());
            }
            let mut package = None;
            let mut version = None;
            for i in 0..count {
                let attr = at + header + offset + i * stride;
                let name = strings
                    .get(u32_at(bytes, attr + 4)?)
                    .map(String::as_str)
                    .unwrap_or("");
                let raw = u32_at(bytes, attr + 8)?;
                let data = u32_at(bytes, attr + 16)?;
                let value = strings
                    .get(raw)
                    .or_else(|| {
                        if bytes.get(attr + 15) == Some(&3) {
                            strings.get(data)
                        } else {
                            None
                        }
                    })
                    .cloned();
                if name == "split" && value.as_deref().is_some_and(|v| !v.is_empty())
                    || name == "isSplitRequired" && data == 1
                {
                    return Err("Split APKs require the full bundle; select a universal APK".into());
                }
                if name == "package" {
                    package = value.clone();
                }
                if name == "versionName" {
                    version = value;
                }
            }
            return match (package, version) {
                (Some(package), Some(version)) if !package.is_empty() && !version.is_empty() => {
                    Ok(ApkIdentity { package, version })
                }
                _ => Err("APK package name or version could not be verified from manifest".into()),
            };
        }
        at += size;
    }
    Err("APK manifest element not found".into())
}

fn read_manifest_from_zip<R: std::io::Read + std::io::Seek>(
    zip: &mut zip::ZipArchive<R>,
) -> Result<ApkIdentity, String> {
    let mut manifest = Vec::new();
    {
        let mut entry = zip
            .by_name("AndroidManifest.xml")
            .map_err(|_| "File is not a standalone APK. Select a universal APK, not an APKM/split APK.")?;
        if entry.size() > 4 * 1024 * 1024 {
            return Err("APK manifest is too large".into());
        }
        entry
            .read_to_end(&mut manifest)
            .map_err(|e| format!("Corrupted APK manifest: {}", e))?;
    }
    manifest_identity(&manifest)
}

fn find_base_entry_name<R: std::io::Read + std::io::Seek>(
    zip: &mut zip::ZipArchive<R>,
) -> Result<String, String> {
    let manifest_text = {
        if let Ok(mut manifest_json) = zip.by_name("manifest.json") {
            if manifest_json.size() <= 2 * 1024 * 1024 {
                let mut text = String::new();
                if manifest_json.read_to_string(&mut text).is_ok() {
                    Some(text)
                } else {
                    None
                }
            } else {
                None
            }
        } else {
            None
        }
    };
    if let Some(text) = manifest_text {
        if let Ok(val) = serde_json::from_str::<serde_json::Value>(&text) {
            if let Some(splits) = val.get("split_apks").and_then(|v| v.as_array()) {
                for item in splits {
                    let is_base = item.get("id").and_then(|v| v.as_str()) == Some("base");
                    let file = item.get("file").and_then(|v| v.as_str()).unwrap_or("");
                    if is_base && !file.is_empty() {
                        return Ok(file.to_string());
                    }
                }
            }
            if let Some(pkg) = val.get("package_name").and_then(|v| v.as_str()) {
                let expected = format!("{}.apk", pkg);
                if zip.by_name(&expected).is_ok() {
                    return Ok(expected);
                }
            }
        }
    }

    let mut apk_names = Vec::new();
    for i in 0..zip.len() {
        if let Ok(entry) = zip.by_index(i) {
            if !entry.is_dir() && entry.name().to_ascii_lowercase().ends_with(".apk") {
                apk_names.push(entry.name().to_string());
            }
        }
    }
    if apk_names.is_empty() {
        return Err("File is not a valid APK or split APK bundle.".into());
    }
    apk_names.sort_by_key(|name| {
        let lower = name.to_ascii_lowercase();
        let file = lower.rsplit('/').next().unwrap_or(&lower);
        if file == "base.apk" || file == "base-master.apk" {
            0
        } else if !file.starts_with("config.") && !file.starts_with("split_") {
            1
        } else {
            2
        }
    });
    Ok(apk_names[0].clone())
}

struct TempFileGuard(PathBuf);
impl Drop for TempFileGuard {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

fn read_manifest_from_container<R: std::io::Read + std::io::Seek>(
    zip: &mut zip::ZipArchive<R>,
) -> Result<(ApkIdentity, bool), String> {
    if zip.by_name("AndroidManifest.xml").is_ok() {
        return read_manifest_from_zip(zip).map(|id| (id, false));
    }

    let base_name = find_base_entry_name(zip)?;
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let temp_base = std::env::temp_dir().join(format!("rvx-base-{}-{}.apk", std::process::id(), nanos));
    let _guard = TempFileGuard(temp_base.clone());

    {
        let mut entry = zip
            .by_name(&base_name)
            .map_err(|_| "Split bundle is missing its base APK.".to_string())?;
        let mut out = std::fs::File::create(&temp_base)
            .map_err(|e| format!("Failed to inspect base APK: {}", e))?;
        std::io::copy(&mut entry, &mut out)
            .map_err(|e| format!("Corrupted split bundle base APK: {}", e))?;
    }

    let base_file =
        std::fs::File::open(&temp_base).map_err(|e| format!("APK cannot be read: {}", e))?;
    let mut base_zip = zip::ZipArchive::new(base_file)
        .map_err(|e| format!("Base APK inside bundle is corrupted: {}", e))?;
    read_manifest_from_zip(&mut base_zip).map(|id| (id, true))
}

pub fn detect_stock_extension(path: &Path) -> &'static str {
    let Ok(file) = std::fs::File::open(path) else {
        return "apk";
    };
    let Ok(mut zip) = zip::ZipArchive::new(file) else {
        return "apk";
    };
    if zip.by_name("AndroidManifest.xml").is_ok() {
        return "apk";
    }
    if zip.by_name("manifest.json").is_ok() {
        return "xapk";
    }
    if zip.by_name("info.json").is_ok() {
        return "apkm";
    }
    "apks"
}

pub fn prepare_reseam_split_inputs(
    stock_path: &Path,
    extract_dir: &Path,
) -> Result<(PathBuf, Vec<String>), String> {
    let file = std::fs::File::open(stock_path)
        .map_err(|e| format!("Stock APK cannot be read: {}", e))?;
    let mut zip = zip::ZipArchive::new(file)
        .map_err(|e| format!("Stock APK archive is invalid: {}", e))?;
    if zip.by_name("AndroidManifest.xml").is_ok() {
        return Ok((stock_path.to_path_buf(), Vec::new()));
    }

    let base_entry = find_base_entry_name(&mut zip)?;
    std::fs::create_dir_all(extract_dir)
        .map_err(|e| format!("Failed to prepare split APK workspace: {}", e))?;

    let mut base_path: Option<PathBuf> = None;
    let mut split_paths = Vec::new();
    for i in 0..zip.len() {
        let mut entry = zip
            .by_index(i)
            .map_err(|e| format!("Corrupted split APK bundle: {}", e))?;
        if entry.is_dir() {
            continue;
        }
        let name = entry.name().to_string();
        if !name.to_ascii_lowercase().ends_with(".apk") {
            continue;
        }
        let file_name = Path::new(&name)
            .file_name()
            .and_then(|s| s.to_str())
            .filter(|s| !s.is_empty() && !s.contains(".."))
            .unwrap_or("split.apk");
        let dest = extract_dir.join(format!("{:02}_{}", i, file_name));
        let mut out = std::fs::File::create(&dest)
            .map_err(|e| format!("Failed to extract split APK {}: {}", file_name, e))?;
        std::io::copy(&mut entry, &mut out)
            .map_err(|e| format!("Failed to unpack split APK {}: {}", file_name, e))?;
        if name == base_entry {
            base_path = Some(dest);
        } else {
            split_paths.push(dest.to_string_lossy().to_string());
        }
    }

    let base = base_path.ok_or_else(|| "Base APK not found inside split bundle".to_string())?;
    Ok((base, split_paths))
}

pub fn inspect_apk_identity_fast(path: &Path) -> Result<ApkIdentity, String> {
    let file = std::fs::File::open(path).map_err(|e| format!("APK cannot be read: {}", e))?;
    let mut zip = zip::ZipArchive::new(file)
        .map_err(|e| format!("APK is corrupted or download incomplete: {}", e))?;
    read_manifest_from_container(&mut zip).map(|(id, _)| id)
}

pub fn inspect_apk(path: &Path) -> Result<ApkIdentity, String> {
    let file = std::fs::File::open(path).map_err(|e| format!("APK cannot be read: {}", e))?;
    let mut zip = zip::ZipArchive::new(file)
        .map_err(|e| format!("APK is corrupted or download incomplete: {}", e))?;
    let (identity, _) = read_manifest_from_container(&mut zip)?;
    for i in 0..zip.len() {
        let mut entry = zip
            .by_index(i)
            .map_err(|e| format!("Corrupted APK contents: {}", e))?;
        if !entry.is_dir() {
            std::io::copy(&mut entry, &mut std::io::sink())
                .map_err(|e| format!("Invalid APK CRC: {}", e))?;
        }
    }
    Ok(identity)
}

pub fn validate_target(path: &Path, package: &str, version: &str) -> Result<(), String> {
    let identity = inspect_apk(path)?;
    if identity.package != package || identity.version != version {
        return Err(format!(
            "APK contains {} v{}, while you selected {} v{}",
            identity.package, identity.version, package, version
        ));
    }
    Ok(())
}

pub const STOCK_ARCHIVE_EXTENSIONS: &[&str] = &["apk", "xapk", "apkm", "apks"];

pub fn cache_path(cache: &Path, package: &str, version: &str) -> std::path::PathBuf {
    cache.join(format!("{}-{}.apk", package, version))
}

pub fn cache_path_with_ext(
    cache: &Path,
    package: &str,
    version: &str,
    ext: &str,
) -> std::path::PathBuf {
    cache.join(format!("{}-{}.{}", package, version, ext.trim_start_matches('.')))
}

pub fn is_supported_stock_extension(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .is_some_and(|ext| STOCK_ARCHIVE_EXTENSIONS.contains(&ext.as_str()))
}

pub async fn find_local_stock(
    state: &AppState,
    package_name: &str,
    version: &str,
    build_dir: &Path,
    input: Option<&str>,
) -> Option<PathBuf> {
    let alias = match package_name {
        "com.google.android.youtube" => "youtube",
        "com.google.android.apps.youtube.music" => "ytmusic",
        _ => package_name,
    };
    let mut candidates = Vec::new();
    for ext in STOCK_ARCHIVE_EXTENSIONS {
        candidates.push(cache_path_with_ext(build_dir, package_name, version, ext));
        candidates.push(build_dir.join(format!("{}-{}.{}", alias, version, ext)));
        candidates.push(
            PathBuf::from("/sdcard/Rvext/Workspace/cache")
                .join(format!("{}-{}.{}", package_name, version, ext)),
        );
    }
    if let Some(path) = input.filter(|path| !path.is_empty()) {
        candidates.push(PathBuf::from(path));
    }
    candidates.push(state.modpath.join(format!("stock-{}.apk", alias)));

    // Fallback directories on Android shared storage
    let dl_dir = Path::new("/sdcard/Download");
    let xisr_cache = Path::new("/sdcard/Revancify-Xisr/cache");
    for ext in STOCK_ARCHIVE_EXTENSIONS {
        candidates.push(dl_dir.join(format!("{}-{}.{}", alias, version, ext)));
        candidates.push(dl_dir.join(format!("{}-{}.{}", package_name, version, ext)));
        candidates.push(xisr_cache.join(format!("{}-{}.{}", alias, version, ext)));
        candidates.push(xisr_cache.join(format!("{}-{}.{}", package_name, version, ext)));
    }

    if let Ok(mut entries) = tokio::fs::read_dir(dl_dir).await {
        while let Ok(Some(entry)) = entries.next_entry().await {
            let p = entry.path();
            if is_supported_stock_extension(&p) && !candidates.contains(&p) {
                let name = p
                    .file_name()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .to_lowercase();
                if name.contains(alias) || name.contains(package_name) {
                    candidates.push(p);
                }
            }
        }
    }

    for candidate in candidates {
        if !candidate.is_file() {
            continue;
        }
        let path = candidate.clone();
        let package = package_name.to_string();
        let target = version.to_string();
        match tokio::task::spawn_blocking(move || validate_target(&path, &package, &target)).await {
            Ok(Ok(())) => return Some(candidate),
            Ok(Err(error)) => state.log(format!(
                "DEPENDENCY_STATUS|apk|invalid|{}",
                error.replace('|', " ")
            )),
            Err(error) => state.log(format!("DEPENDENCY_STATUS|apk|invalid|{}", error)),
        }
    }
    None
}

pub async fn locate_or_download_stock(
    state: &AppState,
    package_name: &str,
    version: &str,
    build_dir: &Path,
    input: Option<&str>,
) -> Result<PathBuf, String> {
    if !package_name
        .split('.')
        .all(|part| !part.is_empty() && part.chars().all(|c| c.is_ascii_alphanumeric() || c == '_'))
        || version.is_empty()
        || !version
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "._-".contains(c))
    {
        return Err("Invalid APK package or version".into());
    }
    let default_target = cache_path(build_dir, package_name, version);
    if let Some(source) = find_local_stock(state, package_name, version, build_dir, input).await {
        let ext = detect_stock_extension(&source);
        let target = cache_path_with_ext(build_dir, package_name, version, ext);
        if source != target {
            state.log("DEPENDENCY_STATUS|apk|preparing|Copying matching installed/local APK");
            let part = target.with_extension("import.part");
            tokio::fs::copy(&source, &part)
                .await
                .map_err(|e| format!("Installed APK could not be copied: {}", e))?;
            tokio::fs::rename(&part, &target)
                .await
                .map_err(|e| format!("Failed to cache APK: {}", e))?;
        }
        return Ok(target);
    }
    state.log("DEPENDENCY_STATUS|apk|downloading|No matching local APK found; searching download for selected version");
    match crate::apkmirror::download_stock_apk_multi_source(
        state,
        package_name,
        version,
        &default_target,
    )
    .await
    {
        Ok(path) => match validate_target(&path, package_name, version) {
            Ok(()) => return Ok(path),
            Err(error) => {
                return Err(format!(
                    "Stock APK {} v{} failed verification: {}. Select a universal APK file from your device or try another version.",
                    package_name, version, error
                ));
            }
        },
        Err(error) => Err(format!(
            "Stock APK {} v{} could not be downloaded automatically ({}). You can pick an APK file from your device or select another version available in the repository.",
            package_name, version, error
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    fn le16(out: &mut Vec<u8>, n: u16) {
        out.extend(n.to_le_bytes());
    }
    fn le32(out: &mut Vec<u8>, n: u32) {
        out.extend(n.to_le_bytes());
    }
    fn manifest(package: &str, version: &str) -> Vec<u8> {
        let strings = ["manifest", "package", "versionName", package, version];
        let mut text = vec![];
        let mut offsets = vec![];
        for s in strings {
            offsets.push(text.len() as u32);
            text.push(s.len() as u8);
            text.push(s.len() as u8);
            text.extend(s.as_bytes());
            text.push(0);
        }
        while text.len() % 4 != 0 {
            text.push(0);
        }
        let mut pool = vec![];
        le16(&mut pool, 1);
        le16(&mut pool, 28);
        le32(&mut pool, (28 + 20 + text.len()) as u32);
        le32(&mut pool, 5);
        le32(&mut pool, 0);
        le32(&mut pool, 0x100);
        le32(&mut pool, 48);
        le32(&mut pool, 0);
        for offset in offsets {
            le32(&mut pool, offset);
        }
        pool.extend(text);
        let mut tag = vec![];
        le16(&mut tag, 0x0102);
        le16(&mut tag, 16);
        le32(&mut tag, 76);
        le32(&mut tag, 1);
        le32(&mut tag, u32::MAX);
        le32(&mut tag, u32::MAX);
        le32(&mut tag, 0);
        le16(&mut tag, 20);
        le16(&mut tag, 20);
        le16(&mut tag, 2);
        le16(&mut tag, 0);
        le16(&mut tag, 0);
        le16(&mut tag, 0);
        for (name, value) in [(1, 3), (2, 4)] {
            le32(&mut tag, u32::MAX);
            le32(&mut tag, name);
            le32(&mut tag, value);
            le16(&mut tag, 8);
            tag.push(0);
            tag.push(3);
            le32(&mut tag, value);
        }
        let mut xml = vec![];
        le16(&mut xml, 3);
        le16(&mut xml, 8);
        le32(&mut xml, (8 + pool.len() + tag.len()) as u32);
        xml.extend(pool);
        xml.extend(tag);
        xml
    }
    fn fixture() -> std::path::PathBuf {
        std::env::temp_dir().join(format!(
            "rvx-apk-test-{}-{}.apk",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ))
    }
    #[test]
    fn reads_identity_and_rejects_wrong_version_without_trusting_filename() {
        let path = fixture();
        let mut zip = zip::ZipWriter::new(std::fs::File::create(&path).unwrap());
        zip.start_file(
            "AndroidManifest.xml",
            zip::write::SimpleFileOptions::default(),
        )
        .unwrap();
        zip.write_all(&manifest("com.example.app", "1.2.3"))
            .unwrap();
        zip.start_file("classes.dex", zip::write::SimpleFileOptions::default())
            .unwrap();
        zip.write_all(b"dex\n035\0test").unwrap();
        zip.finish().unwrap();
        assert!(validate_target(&path, "com.example.app", "1.2.3").is_ok());
        assert!(validate_target(&path, "com.example.app", "2.0")
            .unwrap_err()
            .contains("1.2.3"));
        assert!(validate_target(&path, "com.wrong.package", "1.2.3").is_err());
        let len = std::fs::metadata(&path).unwrap().len();
        std::fs::OpenOptions::new()
            .write(true)
            .open(&path)
            .unwrap()
            .set_len(len / 2)
            .unwrap();
        assert!(inspect_apk(&path).is_err());
        std::fs::remove_file(path).unwrap();
    }
    #[test]
    fn rejects_truncated_and_non_android_manifests() {
        assert!(manifest_identity(b"<html>error</html>").is_err());
        let bytes = manifest("com.example.app", "1.2.3");
        assert!(manifest_identity(&bytes[..bytes.len() - 5]).is_err());
    }
    #[test]
    fn validates_and_extracts_split_xapk_container() {
        let base_path = fixture();
        let mut base_zip = zip::ZipWriter::new(std::fs::File::create(&base_path).unwrap());
        base_zip
            .start_file("AndroidManifest.xml", zip::write::SimpleFileOptions::default())
            .unwrap();
        base_zip
            .write_all(&manifest("com.twitter.android", "12.53.0-prod.01"))
            .unwrap();
        base_zip.finish().unwrap();
        let base_bytes = std::fs::read(&base_path).unwrap();
        std::fs::remove_file(&base_path).unwrap();

        let xapk_path = fixture().with_extension("xapk");
        let mut container = zip::ZipWriter::new(std::fs::File::create(&xapk_path).unwrap());
        container
            .start_file("manifest.json", zip::write::SimpleFileOptions::default())
            .unwrap();
        container
            .write_all(br#"{"package_name":"com.twitter.android","split_apks":[{"file":"com.twitter.android.apk","id":"base"},{"file":"config.arm64_v8a.apk","id":"config.arm64_v8a"}]}"#)
            .unwrap();
        container
            .start_file("com.twitter.android.apk", zip::write::SimpleFileOptions::default())
            .unwrap();
        container.write_all(&base_bytes).unwrap();
        container
            .start_file("config.arm64_v8a.apk", zip::write::SimpleFileOptions::default())
            .unwrap();
        container.write_all(&base_bytes).unwrap();
        container.finish().unwrap();

        assert!(validate_target(&xapk_path, "com.twitter.android", "12.53.0-prod.01").is_ok());
        assert_eq!(detect_stock_extension(&xapk_path), "xapk");

        let extract_dir = std::env::temp_dir().join(format!("rvx-split-test-{}", std::process::id()));
        let (base, splits) = prepare_reseam_split_inputs(&xapk_path, &extract_dir).unwrap();
        assert!(base.is_file());
        assert_eq!(splits.len(), 1);
        let _ = std::fs::remove_dir_all(&extract_dir);
        let _ = std::fs::remove_file(&xapk_path);
    }

    #[test]
    #[ignore = "requires RVX_VALIDATION_APK and optional package/version overrides"]
    fn verifies_real_apk_target() {
        let path = std::env::var("RVX_VALIDATION_APK").expect("Set RVX_VALIDATION_APK");
        let package = std::env::var("RVX_VALIDATION_PACKAGE")
            .unwrap_or_else(|_| "com.google.android.youtube".to_string());
        let version =
            std::env::var("RVX_VALIDATION_VERSION").unwrap_or_else(|_| "21.13.164".to_string());
        validate_target(Path::new(&path), &package, &version).unwrap();
    }
}
