//! Read APK identity from the manifest instead of trusting filenames or pm output.
use crate::state::AppState;
use std::io::Read;
use std::path::{Path, PathBuf};

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ApkIdentity {
    pub package: String,
    pub version: String,
}

struct TempFileGuard(PathBuf);
impl Drop for TempFileGuard {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

fn u16_at(bytes: &[u8], at: usize) -> Result<usize, String> {
    bytes
        .get(at..at + 2)
        .map(|v| u16::from_le_bytes([v[0], v[1]]) as usize)
        .ok_or_else(|| "Truncated APK manifest".into())
}
fn u32_at(bytes: &[u8], at: usize) -> Result<usize, String> {
    bytes
        .get(at..at + 4)
        .map(|v| u32::from_le_bytes(v.try_into().unwrap()) as usize)
        .ok_or_else(|| "Truncated APK manifest".into())
}
fn length8(bytes: &[u8], at: &mut usize) -> Result<usize, String> {
    let first = *bytes.get(*at).ok_or("Truncated manifest string")? as usize;
    *at += 1;
    if first & 0x80 == 0 {
        return Ok(first);
    }
    let second = *bytes.get(*at).ok_or("Truncated manifest string")? as usize;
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
    manifest_identity_inner(bytes, false)
}

fn manifest_identity_inner(bytes: &[u8], allow_split_base: bool) -> Result<ApkIdentity, String> {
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
                    || (!allow_split_base && name == "isSplitRequired" && data != 0)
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
    read_manifest_from_zip_inner(zip, false)
}

fn read_manifest_from_zip_inner<R: std::io::Read + std::io::Seek>(
    zip: &mut zip::ZipArchive<R>,
    allow_split_base: bool,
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
    manifest_identity_inner(&manifest, allow_split_base)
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
            if !entry.is_dir() {
                if let Ok(name) = entry.name() {
                    if name.to_ascii_lowercase().ends_with(".apk") {
                        apk_names.push(name.into_owned());
                    }
                }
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
    read_manifest_from_zip_inner(&mut base_zip, true).map(|id| (id, true))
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
        let Ok(name_cow) = entry.name() else {
            continue;
        };
        let name = name_cow.into_owned();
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

pub fn detect_patched_apk_marker_in_zip<R: Read + std::io::Seek>(
    zip: &mut zip::ZipArchive<R>,
) -> Option<String> {
    const MARKERS: &[&str] = &[
        "assets/reseam/",
        "assets/morphe/",
        "assets/revanced/",
        "assets/rvx/",
    ];
    for i in 0..zip.len() {
        let Ok(entry) = zip.by_index_raw(i) else {
            continue;
        };
        let Ok(name_cow) = entry.name() else {
            continue;
        };
        let lower = name_cow.to_ascii_lowercase();
        for marker in MARKERS {
            if lower.starts_with(marker) {
                return Some((*marker).trim_end_matches('/').to_string());
            }
        }
        if lower.contains("revanced-integrations") || lower.contains("morphe-extensions") {
            return Some(name_cow.into_owned());
        }
    }
    None
}

/// Known official signing certificate SHA-256 digests for popular stock apps.
pub fn known_official_signer_sha256(package: &str) -> Option<&'static str> {
    match package {
        "com.google.android.youtube" => {
            Some("3d7a1223019aa39d9ea0e3436ab7c0896bfb4fb679f4de5fe7c23f326c8f994a")
        }
        "com.google.android.apps.youtube.music" => {
            Some("a2a1ad7ba7f41dfca4514e2afeb90691719af6d0fdbed4b09bbf0ed897701ceb")
        }
        _ => None,
    }
}

/// Known third-party patcher signing certificate SHA-256 digests that must never be
/// accepted as unmodified stock APKs.
const KNOWN_PATCHED_SIGNER_SHA256: &[&str] = &[
    "40b7780a6d7d36ec32228603f5cefee106bb52c710c2436455e6011fa10c2e5a", // CN=Morphe
];

/// Extract the first signer X.509 certificate SHA-256 digest from the APK Signing Block (v2/v3)
/// using streaming reads (zero full-APK buffering in RAM).
pub fn extract_apk_signer_sha256(path: &Path) -> Option<String> {
    use sha2::{Digest, Sha256};
    use std::io::{Seek, SeekFrom};

    let mut file = std::fs::File::open(path).ok()?;
    let file_len = file.metadata().ok()?.len();
    if file_len < 64 {
        return None;
    }
    // Locate ZIP EOCD within the trailing 65,557 bytes.
    let tail_len = file_len.min(65_557) as usize;
    let tail_start = file_len - tail_len as u64;
    file.seek(SeekFrom::Start(tail_start)).ok()?;
    let mut tail = vec![0u8; tail_len];
    file.read_exact(&mut tail).ok()?;
    let eocd_rel = tail
        .windows(4)
        .rposition(|w| w == [0x50, 0x4b, 0x05, 0x06])?;
    if eocd_rel + 20 > tail.len() {
        return None;
    }
    let cd_offset = u32::from_le_bytes(tail[eocd_rel + 16..eocd_rel + 20].try_into().ok()?) as u64;
    if cd_offset < 32 || cd_offset > file_len {
        return None;
    }

    // Check APK Signing Block magic immediately before Central Directory.
    file.seek(SeekFrom::Start(cd_offset - 24)).ok()?;
    let mut footer = [0u8; 24];
    file.read_exact(&mut footer).ok()?;
    if &footer[8..24] != b"APK Sig Block 42" {
        return None;
    }
    let block_size = u64::from_le_bytes(footer[0..8].try_into().ok()?);
    if block_size < 24 || block_size + 8 > cd_offset || block_size > 16 * 1024 * 1024 {
        return None;
    }
    let block_start = cd_offset - block_size - 8;
    file.seek(SeekFrom::Start(block_start)).ok()?;
    let mut block = vec![0u8; (block_size + 8) as usize];
    file.read_exact(&mut block).ok()?;

    // Walk length-prefixed ID-value pairs: prefer v3 (0xf05368c0), fallback v2 (0x7109871a).
    let pairs_end = block.len().checked_sub(24)?;
    let mut pos = 8usize;
    let mut v2_val: Option<&[u8]> = None;
    let mut v3_val: Option<&[u8]> = None;
    while pos + 12 <= pairs_end {
        let pair_len = u64::from_le_bytes(block[pos..pos + 8].try_into().ok()?) as usize;
        pos += 8;
        if pair_len < 4 || pos + pair_len > pairs_end {
            break;
        }
        let id = u32::from_le_bytes(block[pos..pos + 4].try_into().ok()?);
        let value = &block[pos + 4..pos + pair_len];
        if id == 0x7109_871a {
            v2_val = Some(value);
        } else if id == 0xf053_68c0 {
            v3_val = Some(value);
        }
        pos += pair_len;
    }

    let scheme_val = v3_val.or(v2_val)?;
    fn read_slice<'a>(buf: &'a [u8], off: &mut usize) -> Option<&'a [u8]> {
        let len = u32::from_le_bytes(buf.get(*off..*off + 4)?.try_into().ok()?) as usize;
        *off += 4;
        let end = off.checked_add(len)?;
        let out = buf.get(*off..end)?;
        *off = end;
        Some(out)
    }
    let mut off = 0usize;
    let signers = read_slice(scheme_val, &mut off)?;
    let mut s_off = 0usize;
    let signer = read_slice(signers, &mut s_off)?;
    let mut d_off = 0usize;
    let signed_data = read_slice(signer, &mut d_off)?;
    let mut sd_off = 0usize;
    let _digests = read_slice(signed_data, &mut sd_off)?;
    let certs = read_slice(signed_data, &mut sd_off)?;
    let mut c_off = 0usize;
    let first_cert = read_slice(certs, &mut c_off)?;
    let digest = Sha256::digest(first_cert);
    Some(digest.iter().map(|b| format!("{:02x}", b)).collect())
}

fn extract_bundle_base_signer_sha256(path: &Path) -> Option<String> {
    let file = std::fs::File::open(path).ok()?;
    let mut zip = zip::ZipArchive::new(file).ok()?;
    if zip.by_name("AndroidManifest.xml").is_ok() {
        return None;
    }
    let base_name = find_base_entry_name(&mut zip).ok()?;
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let temp_base =
        std::env::temp_dir().join(format!("rvx-sig-{}-{}.apk", std::process::id(), nanos));
    let _guard = TempFileGuard(temp_base.clone());
    {
        let mut entry = zip.by_name(&base_name).ok()?;
        let mut out = std::fs::File::create(&temp_base).ok()?;
        std::io::copy(&mut entry, &mut out).ok()?;
    }
    extract_apk_signer_sha256(&temp_base)
}

pub fn verify_stock_signer(path: &Path, package: &str) -> Result<(), String> {
    let actual_opt = extract_apk_signer_sha256(path)
        .or_else(|| extract_bundle_base_signer_sha256(path));
    let Some(actual) = actual_opt else {
        return Ok(());
    };
    if KNOWN_PATCHED_SIGNER_SHA256.contains(&actual.as_str()) {
        return Err(format!(
            "APK is signed by a known patcher key ({}…) rather than the original developer",
            &actual[..12]
        ));
    }
    if let Some(expected) = known_official_signer_sha256(package) {
        if actual != expected {
            return Err(format!(
                "APK signing certificate mismatch for {} (expected {}…, got {}…). Refusing unofficial or tampered APK.",
                package,
                &expected[..12],
                &actual[..12]
            ));
        }
    }
    Ok(())
}

/// Inspect actual CPU ABIs present in an APK or split bundle container.
pub fn inspect_apk_abis(path: &Path) -> Vec<String> {
    use std::collections::BTreeSet;
    let Ok(file) = std::fs::File::open(path) else {
        return Vec::new();
    };
    let Ok(mut zip) = zip::ZipArchive::new(file) else {
        return Vec::new();
    };
    let mut abis = BTreeSet::new();
    for i in 0..zip.len() {
        let Ok(entry) = zip.by_index_raw(i) else {
            continue;
        };
        let Ok(name) = entry.name() else {
            continue;
        };
        if let Some(rest) = name.strip_prefix("lib/") {
            if let Some((abi, file_name)) = rest.split_once('/') {
                if !abi.is_empty() && file_name.ends_with(".so") {
                    abis.insert(abi.to_string());
                }
            }
        }
        // Also recognize ABI split APKs inside .xapk / .apkm / .apks containers
        let lower = name.to_ascii_lowercase();
        if lower.ends_with(".apk") {
            if lower.contains("arm64_v8a") || lower.contains("arm64-v8a") {
                abis.insert("arm64-v8a".to_string());
            }
            if lower.contains("armeabi_v7a") || lower.contains("armeabi-v7a") {
                abis.insert("armeabi-v7a".to_string());
            }
            if lower.contains("x86_64") {
                abis.insert("x86_64".to_string());
            } else if lower.contains("config.x86") || lower.contains("split_config.x86") {
                abis.insert("x86".to_string());
            }
        }
    }
    abis.into_iter().collect()
}

pub fn detect_patched_apk_marker(path: &Path) -> Option<String> {
    let file = std::fs::File::open(path).ok()?;
    let mut zip = zip::ZipArchive::new(file).ok()?;
    if let Some(marker) = detect_patched_apk_marker_in_zip(&mut zip) {
        return Some(marker);
    }
    // Stream nested base/split APKs to a temporary disk file instead of buffering hundreds of MB in RAM.
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    for i in 0..zip.len() {
        let name = {
            let Ok(entry) = zip.by_index_raw(i) else {
                continue;
            };
            let Ok(raw_name) = entry.name() else {
                continue;
            };
            raw_name.to_ascii_lowercase()
        };
        if !name.ends_with(".apk") || (name.contains('/') && !name.starts_with("base")) {
            continue;
        }
        let Ok(mut entry) = zip.by_index(i) else {
            continue;
        };
        let tmp_path = std::env::temp_dir().join(format!("rvx-scan-{}-{}-{}.apk", std::process::id(), stamp, i));
        let _guard = TempFileGuard(tmp_path.clone());
        let Ok(mut tmp_file) = std::fs::File::create(&tmp_path) else {
            continue;
        };
        if std::io::copy(&mut entry, &mut tmp_file).is_ok() {
            drop(tmp_file);
            if let Ok(read_back) = std::fs::File::open(&tmp_path) {
                if let Ok(mut inner) = zip::ZipArchive::new(read_back) {
                    if let Some(marker) = detect_patched_apk_marker_in_zip(&mut inner) {
                        return Some(marker);
                    }
                }
            }
        }
    }
    None
}

pub fn validate_target(path: &Path, package: &str, version: &str) -> Result<(), String> {
    let identity = inspect_apk(path)?;
    if identity.package != package || identity.version != version {
        return Err(format!(
            "APK contains {} v{}, while you selected {} v{}",
            identity.package, identity.version, package, version
        ));
    }
    if let Some(marker) = detect_patched_apk_marker(path) {
        return Err(format!(
            "APK is already patched (found {}) and cannot be used as a clean stock APK",
            marker
        ));
    }
    verify_stock_signer(path, package)?;
    Ok(())
}

pub fn validate_clean_stock_fast(path: &Path, package: &str, version: &str) -> Result<(), String> {
    let identity = inspect_apk_identity_fast(path)?;
    if identity.package != package || identity.version != version {
        return Err(format!(
            "APK contains {} v{}, while you selected {} v{}",
            identity.package, identity.version, package, version
        ));
    }
    if let Some(marker) = detect_patched_apk_marker(path) {
        return Err(format!(
            "APK is already patched (found {}) and cannot be used as a clean stock APK",
            marker
        ));
    }
    verify_stock_signer(path, package)?;
    Ok(())
}

pub const STOCK_ARCHIVE_EXTENSIONS: &[&str] = &["apk", "xapk", "apkm", "apks"];

pub fn stock_cache_dir(cache: &Path) -> std::path::PathBuf {
    cache.join("stock")
}

pub fn custom_stock_cache_dir(cache: &Path) -> std::path::PathBuf {
    cache.join("stock").join("custom")
}

pub fn cache_path(cache: &Path, package: &str, version: &str) -> std::path::PathBuf {
    stock_cache_dir(cache).join(format!("{}-{}.apk", package, version))
}

pub fn cache_path_with_ext(
    cache: &Path,
    package: &str,
    version: &str,
    ext: &str,
) -> std::path::PathBuf {
    stock_cache_dir(cache).join(format!("{}-{}.{}", package, version, ext.trim_start_matches('.')))
}

pub fn custom_cache_path_with_ext(
    cache: &Path,
    package: &str,
    version: &str,
    ext: &str,
) -> std::path::PathBuf {
    custom_stock_cache_dir(cache).join(format!("{}-{}.{}", package, version, ext.trim_start_matches('.')))
}

#[allow(dead_code)]
pub fn is_supported_stock_extension(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .is_some_and(|ext| STOCK_ARCHIVE_EXTENSIONS.contains(&ext.as_str()))
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum StockSourceKind {
    Custom,
    ImportedCustom,
    Cached,
    ModuleOri,
    InstalledStock,
}

impl StockSourceKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Custom => "custom",
            Self::ImportedCustom => "imported",
            Self::Cached => "cached",
            Self::ModuleOri => "module-ori",
            Self::InstalledStock => "installed",
        }
    }
}

fn is_allowed_installed_apk_path(path: &Path) -> bool {
    if !path.is_absolute() {
        return false;
    }
    #[cfg(target_os = "android")]
    {
        const PREFIXES: &[&str] = &[
            "/data/app/",
            "/system/",
            "/product/",
            "/system_ext/",
            "/vendor/",
            "/apex/",
            "/mnt/expand/",
        ];
        let s = path.to_string_lossy();
        PREFIXES.iter().any(|prefix| s.starts_with(prefix))
    }
    #[cfg(not(target_os = "android"))]
    {
        true
    }
}

fn collect_module_ori_candidates(
    modules_dir: &Path,
    package_name: &str,
    version: &str,
) -> Vec<PathBuf> {
    let mut found = Vec::new();
    let Ok(mods) = std::fs::read_dir(modules_dir) else {
        return found;
    };
    for entry in mods.flatten() {
        let mod_name = entry.file_name().to_string_lossy().to_ascii_lowercase();
        if !(mod_name.ends_with("-rvext") || mod_name.ends_with("-rvx")) {
            continue;
        }
        let ori_dir = entry.path().join("ori");
        for name in [
            format!("{}-{}.apk", package_name, version),
            format!("{}.apk", version),
        ] {
            let ori_file = ori_dir.join(name);
            if ori_file.is_file() {
                found.push(ori_file);
            }
        }
    }
    found
}

pub async fn remove_cached_stock_files(cache: &Path, package_name: &str, version: &str) {
    let alias = match package_name {
        "com.google.android.youtube" => "youtube",
        "com.google.android.apps.youtube.music" => "ytmusic",
        _ => package_name,
    };
    for ext in STOCK_ARCHIVE_EXTENSIONS {
        for p in [
            cache_path_with_ext(cache, package_name, version, ext),
            stock_cache_dir(cache).join(format!("{}-{}.{}", alias, version, ext)),
            cache.join(format!("{}-{}.{}", package_name, version, ext)),
            cache.join(format!("{}-{}.{}", alias, version, ext)),
        ] {
            if p.is_file() {
                let _ = tokio::fs::remove_file(&p).await;
            }
        }
    }
}

fn is_under_cache_dir(path: &Path, cache: &Path) -> bool {
    path.starts_with(cache)
}

pub async fn find_local_stock_with_kind(
    state: &AppState,
    package_name: &str,
    version: &str,
    build_dir: &Path,
    custom_input: Option<&str>,
    installed_apk_path: Option<&str>,
    force_redownload: bool,
) -> Option<(PathBuf, StockSourceKind)> {
    // Explicit custom stock file mode: only inspect the exact user-picked file.
    if let Some(raw) = custom_input.map(str::trim).filter(|s| !s.is_empty()) {
        let candidate = PathBuf::from(raw);
        if candidate.is_file() {
            let check = candidate.clone();
            let package = package_name.to_string();
            let target = version.to_string();
            match tokio::task::spawn_blocking(move || validate_target(&check, &package, &target))
                .await
            {
                Ok(Ok(())) => return Some((candidate, StockSourceKind::Custom)),
                Ok(Err(error)) => state.log(format!(
                    "DEPENDENCY_STATUS|apk|invalid|{}",
                    error.replace('|', " ")
                )),
                Err(error) => state.log(format!("DEPENDENCY_STATUS|apk|invalid|{}", error)),
            }
        }
        return None;
    }

    if force_redownload {
        return None;
    }

    let alias = match package_name {
        "com.google.android.youtube" => "youtube",
        "com.google.android.apps.youtube.music" => "ytmusic",
        _ => package_name,
    };

    let mut candidates: Vec<(PathBuf, StockSourceKind)> = Vec::new();
    // 1. Dedicated clean auto-stock cache (Workspace/cache/stock/)
    for ext in STOCK_ARCHIVE_EXTENSIONS {
        candidates.push((
            cache_path_with_ext(build_dir, package_name, version, ext),
            StockSourceKind::Cached,
        ));
        candidates.push((
            stock_cache_dir(build_dir).join(format!("{}-{}.{}", alias, version, ext)),
            StockSourceKind::Cached,
        ));
    }
    // 1b. Previously imported clean stock APKs (Workspace/cache/stock/custom/).
    // Reused read-only in place after full validation so users never re-download
    // or duplicate a 200+ MB APK they already captured via in-app browser or picker.
    for ext in STOCK_ARCHIVE_EXTENSIONS {
        candidates.push((
            custom_cache_path_with_ext(build_dir, package_name, version, ext),
            StockSourceKind::ImportedCustom,
        ));
    }
    // 2. Legacy flat cache (accepted only if verified clean; poisoned entries are auto-deleted)
    for ext in STOCK_ARCHIVE_EXTENSIONS {
        candidates.push((
            build_dir.join(format!("{}-{}.{}", package_name, version, ext)),
            StockSourceKind::Cached,
        ));
        candidates.push((
            build_dir.join(format!("{}-{}.{}", alias, version, ext)),
            StockSourceKind::Cached,
        ));
    }
    // 3. Verified untouched root module ori/ backups (never mounted base.apk!)
    let pkg_owned = package_name.to_string();
    let ver_owned = version.to_string();
    if let Ok(ori_paths) = tokio::task::spawn_blocking(move || {
        collect_module_ori_candidates(Path::new("/data/adb/modules"), &pkg_owned, &ver_owned)
    })
    .await
    {
        for ori_file in ori_paths {
            candidates.push((ori_file, StockSourceKind::ModuleOri));
        }
    }
    // 4. Optional clean non-split installed app APK (strictly verified read-only;
    //    bind-mounted or already-patched base.apk files are rejected and never deleted).
    if let Some(raw_installed) = installed_apk_path
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        let installed_path = PathBuf::from(raw_installed);
        if is_allowed_installed_apk_path(&installed_path) && installed_path.is_file() {
            candidates.push((installed_path, StockSourceKind::InstalledStock));
        }
    }

    for (candidate, kind) in candidates {
        if !candidate.is_file() {
            continue;
        }
        let path = candidate.clone();
        let package = package_name.to_string();
        let target = version.to_string();
        match tokio::task::spawn_blocking(move || validate_target(&path, &package, &target)).await {
            Ok(Ok(())) => return Some((candidate, kind)),
            Ok(Err(error)) => {
                // Auto-purge stale/poisoned (e.g. already-patched) stock cache files
                // so they can never be reused again.
                if kind == StockSourceKind::Cached && is_under_cache_dir(&candidate, build_dir) {
                    let _ = tokio::fs::remove_file(&candidate).await;
                    state.log(format!(
                        "DEPENDENCY_STATUS|apk|invalid|Removed invalid cached stock APK: {}",
                        error.replace('|', " ")
                    ));
                } else if kind == StockSourceKind::InstalledStock {
                    state.log(format!(
                        "Skipping installed app APK (not clean stock): {}",
                        error.replace('|', " ")
                    ));
                } else {
                    state.log(format!(
                        "DEPENDENCY_STATUS|apk|invalid|{}",
                        error.replace('|', " ")
                    ));
                }
            }
            Err(error) => state.log(format!("DEPENDENCY_STATUS|apk|invalid|{}", error)),
        }
    }
    None
}

pub async fn prune_old_stock_apks(cache: &Path, package_name: &str, keep_version: &str) -> usize {
    let stock_dir = stock_cache_dir(cache);
    let prefix = format!("{}-", package_name);
    let keep_prefix = format!("{}-{}.", package_name, keep_version);
    let mut removed = 0usize;
    if let Ok(mut entries) = tokio::fs::read_dir(&stock_dir).await {
        while let Ok(Some(entry)) = entries.next_entry().await {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with(&prefix) && !name.starts_with(&keep_prefix) {
                if tokio::fs::remove_file(&path).await.is_ok() {
                    removed += 1;
                }
            }
        }
    }
    removed
}

#[allow(dead_code)]
pub async fn find_local_stock(
    state: &AppState,
    package_name: &str,
    version: &str,
    build_dir: &Path,
    input: Option<&str>,
) -> Option<PathBuf> {
    find_local_stock_with_kind(state, package_name, version, build_dir, input, None, false)
        .await
        .map(|(path, _)| path)
}

pub async fn locate_or_download_stock(
    state: &AppState,
    package_name: &str,
    version: &str,
    build_dir: &Path,
    custom_input: Option<&str>,
    installed_apk_path: Option<&str>,
    force_redownload: bool,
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

    let stock_dir = stock_cache_dir(build_dir);
    tokio::fs::create_dir_all(&stock_dir)
        .await
        .map_err(|e| format!("Failed to create stock cache folder: {}", e))?;

    // Strict custom stock file mode: validate and return error loudly instead of falling back.
    if let Some(raw) = custom_input.map(str::trim).filter(|s| !s.is_empty()) {
        let candidate = PathBuf::from(raw);
        if !candidate.is_file() {
            return Err(format!(
                "Selected custom stock APK was not found: {}. Pick the file again.",
                candidate.display()
            ));
        }
        let check = candidate.clone();
        let pkg = package_name.to_string();
        let ver = version.to_string();
        tokio::task::spawn_blocking(move || validate_target(&check, &pkg, &ver))
            .await
            .map_err(|e| e.to_string())??;
        return Ok(candidate);
    }

    let default_target = cache_path(build_dir, package_name, version);
    if force_redownload {
        state.log("DEPENDENCY_STATUS|apk|downloading|Re-downloading a fresh clean stock APK");
        remove_cached_stock_files(build_dir, package_name, version).await;
    } else if let Some((source, kind)) =
        find_local_stock_with_kind(
            state,
            package_name,
            version,
            build_dir,
            None,
            installed_apk_path,
            false,
        )
        .await
    {
        if kind == StockSourceKind::ImportedCustom {
            state.log("DEPENDENCY_STATUS|apk|preparing|Using verified imported stock APK from cache");
            return Ok(source);
        }
        let ext = detect_stock_extension(&source);
        let target = cache_path_with_ext(build_dir, package_name, version, ext);
        if source != target {
            let msg = match kind {
                StockSourceKind::ModuleOri => {
                    "DEPENDENCY_STATUS|apk|preparing|Restoring clean original stock APK from module backup"
                }
                StockSourceKind::InstalledStock => {
                    "DEPENDENCY_STATUS|apk|preparing|Copying clean installed app APK into isolated stock cache"
                }
                _ => {
                    "DEPENDENCY_STATUS|apk|preparing|Moving verified clean stock APK into isolated stock cache"
                }
            };
            state.log(msg);
            let part = target.with_extension("import.part");
            tokio::fs::copy(&source, &part)
                .await
                .map_err(|e| format!("Clean stock APK could not be copied: {}", e))?;
            tokio::fs::rename(&part, &target)
                .await
                .map_err(|e| format!("Failed to cache stock APK: {}", e))?;
            // Clean up legacy flat cache copy once moved into cache/stock/
            if kind == StockSourceKind::Cached && is_under_cache_dir(&source, build_dir) {
                let _ = tokio::fs::remove_file(&source).await;
            }
        }
        return Ok(target);
    }

    state.log("DEPENDENCY_STATUS|apk|downloading|No clean cached stock APK found; downloading selected version");
    match crate::apkmirror::download_stock_apk_multi_source(
        state,
        package_name,
        version,
        &default_target,
    )
    .await
    {
        Ok(path) => {
            let check = path.clone();
            let pkg_owned = package_name.to_string();
            let ver_owned = version.to_string();
            let validated = tokio::task::spawn_blocking(move || {
                validate_target(&check, &pkg_owned, &ver_owned)
            })
            .await
            .map_err(|e| format!("Stock verification task failed: {}", e))?;
            match validated {
                Ok(()) => return Ok(path),
                Err(error) => {
                    let _ = tokio::fs::remove_file(&path).await;
                    return Err(format!(
                        "Downloaded stock APK {} v{} failed verification: {}. Try picking a clean custom stock APK or another version.",
                        package_name, version, error
                    ));
                }
            }
        }
        Err(error) => Err(format!(
            "Stock APK {} v{} could not be downloaded automatically ({}). You can pick a clean custom stock APK or select another version.",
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
    fn rejects_already_patched_apk_as_stock_source() {
        let path = fixture();
        let mut zip = zip::ZipWriter::new(std::fs::File::create(&path).unwrap());
        zip.start_file(
            "AndroidManifest.xml",
            zip::write::SimpleFileOptions::default(),
        )
        .unwrap();
        zip.write_all(&manifest("com.google.android.youtube", "21.45.90"))
            .unwrap();
        zip.start_file(
            "assets/reseam/rvx-patches/settings.json",
            zip::write::SimpleFileOptions::default(),
        )
        .unwrap();
        zip.write_all(b"{}").unwrap();
        zip.finish().unwrap();

        assert_eq!(
            detect_patched_apk_marker(&path).as_deref(),
            Some("assets/reseam")
        );
        let err = validate_target(&path, "com.google.android.youtube", "21.45.90").unwrap_err();
        assert!(err.contains("already patched"));
        let fast_err =
            validate_clean_stock_fast(&path, "com.google.android.youtube", "21.45.90").unwrap_err();
        assert!(fast_err.contains("already patched"));
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn isolates_auto_and_custom_stock_cache_paths() {
        let cache = Path::new("/tmp/ws/cache");
        assert_eq!(
            cache_path(cache, "com.google.android.youtube", "21.45.90"),
            PathBuf::from("/tmp/ws/cache/stock/com.google.android.youtube-21.45.90.apk")
        );
        assert_eq!(
            custom_cache_path_with_ext(cache, "com.google.android.youtube", "21.45.90", "apk"),
            PathBuf::from("/tmp/ws/cache/stock/custom/com.google.android.youtube-21.45.90.apk")
        );
    }

    #[test]
    fn inspects_apk_and_container_abis_cleanly() {
        let apk_path = fixture();
        let mut z = zip::ZipWriter::new(std::fs::File::create(&apk_path).unwrap());
        z.start_file("lib/arm64-v8a/libfoo.so", zip::write::SimpleFileOptions::default()).unwrap();
        z.write_all(b"elf").unwrap();
        z.start_file("lib/armeabi-v7a/libfoo.so", zip::write::SimpleFileOptions::default()).unwrap();
        z.write_all(b"elf").unwrap();
        z.finish().unwrap();
        assert_eq!(inspect_apk_abis(&apk_path), vec!["arm64-v8a", "armeabi-v7a"]);
        std::fs::remove_file(apk_path).unwrap();

        let xapk_path = fixture().with_extension("xapk");
        let mut c = zip::ZipWriter::new(std::fs::File::create(&xapk_path).unwrap());
        c.start_file("config.arm64_v8a.apk", zip::write::SimpleFileOptions::default()).unwrap();
        c.write_all(b"x").unwrap();
        c.start_file("config.x86.apk", zip::write::SimpleFileOptions::default()).unwrap();
        c.write_all(b"x").unwrap();
        c.start_file("config.x86_64.apk", zip::write::SimpleFileOptions::default()).unwrap();
        c.write_all(b"x").unwrap();
        c.finish().unwrap();
        assert_eq!(inspect_apk_abis(&xapk_path), vec!["arm64-v8a", "x86", "x86_64"]);
        std::fs::remove_file(xapk_path).unwrap();
    }

    #[test]
    fn extracts_v2_signer_sha256_and_checks_official_pins() {
        use sha2::{Digest, Sha256};
        // Build a minimal length-prefixed APK Signing Block v2 holding a fake cert.
        let fake_cert = b"fake-der-certificate-bytes";
        let expected_sha: String = Sha256::digest(fake_cert)
            .iter()
            .map(|b| format!("{:02x}", b))
            .collect();
        let lp = |data: &[u8]| -> Vec<u8> {
            let mut out = (data.len() as u32).to_le_bytes().to_vec();
            out.extend_from_slice(data);
            out
        };
        let certs = lp(&lp(fake_cert));
        let digests = lp(&[]);
        let mut signed_data_inner = Vec::new();
        signed_data_inner.extend_from_slice(&digests);
        signed_data_inner.extend_from_slice(&certs);
        let signers = lp(&lp(&lp(&signed_data_inner)));
        let mut pair_val = 0x7109_871au32.to_le_bytes().to_vec();
        pair_val.extend_from_slice(&signers);
        let mut pairs = (pair_val.len() as u64).to_le_bytes().to_vec();
        pairs.extend_from_slice(&pair_val);
        let block_size = (pairs.len() + 24) as u64;
        let mut block = block_size.to_le_bytes().to_vec();
        block.extend_from_slice(&pairs);
        block.extend_from_slice(&block_size.to_le_bytes());
        block.extend_from_slice(b"APK Sig Block 42");

        // Create minimal ZIP and inject signing block right before Central Directory.
        let path = fixture();
        let mut buf = std::io::Cursor::new(Vec::new());
        {
            let mut z = zip::ZipWriter::new(&mut buf);
            z.start_file("classes.dex", zip::write::SimpleFileOptions::default()).unwrap();
            z.write_all(b"dex").unwrap();
            z.finish().unwrap();
        }
        let zip_bytes = buf.into_inner();
        let eocd_pos = zip_bytes.windows(4).rposition(|w| w == [0x50, 0x4b, 0x05, 0x06]).unwrap();
        let cd_offset = u32::from_le_bytes(zip_bytes[eocd_pos + 16..eocd_pos + 20].try_into().unwrap()) as usize;
        let new_cd_offset = (cd_offset + block.len()) as u32;
        let mut out = Vec::new();
        out.extend_from_slice(&zip_bytes[..cd_offset]);
        out.extend_from_slice(&block);
        out.extend_from_slice(&zip_bytes[cd_offset..eocd_pos + 16]);
        out.extend_from_slice(&new_cd_offset.to_le_bytes());
        out.extend_from_slice(&zip_bytes[eocd_pos + 20..]);
        std::fs::write(&path, out).unwrap();

        assert_eq!(extract_apk_signer_sha256(&path).as_deref(), Some(expected_sha.as_str()));
        let err = verify_stock_signer(&path, "com.google.android.youtube").unwrap_err();
        assert!(err.contains("mismatch"));
        assert!(verify_stock_signer(&path, "com.example.unknown").is_ok());
        std::fs::remove_file(path).unwrap();
    }

    #[tokio::test]
    async fn prunes_older_stock_versions_without_touching_custom() {
        let root = std::env::temp_dir().join(format!("rvx-prune-{}", std::process::id()));
        let cache = root.join("cache");
        let stock = stock_cache_dir(&cache);
        let custom = custom_stock_cache_dir(&cache);
        std::fs::create_dir_all(&custom).unwrap();
        std::fs::write(stock.join("com.google.android.youtube-21.39.0.apk"), b"old").unwrap();
        std::fs::write(stock.join("com.google.android.youtube-21.45.90.apk"), b"cur").unwrap();
        std::fs::write(stock.join("com.twitter.android-12.0.apk"), b"other").unwrap();
        std::fs::write(custom.join("com.google.android.youtube-21.39.0.apk"), b"custom").unwrap();

        let removed = prune_old_stock_apks(&cache, "com.google.android.youtube", "21.45.90").await;
        assert_eq!(removed, 1);
        assert!(!stock.join("com.google.android.youtube-21.39.0.apk").exists());
        assert!(stock.join("com.google.android.youtube-21.45.90.apk").exists());
        assert!(stock.join("com.twitter.android-12.0.apk").exists());
        assert!(custom.join("com.google.android.youtube-21.39.0.apk").exists());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn is_split_required_rejects_standalone_aapt2_bool_true() {
        // Construct minimal AXML with manifest package, versionName, and isSplitRequired=0xFFFFFFFF.
        let mut pool = Vec::new();
        let strings = ["manifest", "package", "versionName", "isSplitRequired", "com.example.split", "1.0.0"];
        let mut offsets = Vec::new();
        let mut data = Vec::new();
        for s in strings {
            offsets.push(data.len() as u32);
            data.push(s.len() as u8);
            data.push(s.len() as u8);
            data.extend_from_slice(s.as_bytes());
            data.push(0);
        }
        while data.len() % 4 != 0 {
            data.push(0);
        }
        let header_size = 28u16;
        let strings_start = header_size as u32 + (strings.len() as u32) * 4;
        let chunk_size = strings_start + data.len() as u32;
        le16(&mut pool, 1);
        le16(&mut pool, header_size);
        le32(&mut pool, chunk_size);
        le32(&mut pool, strings.len() as u32);
        le32(&mut pool, 0);
        le32(&mut pool, 1 << 8); // UTF-8
        le32(&mut pool, strings_start);
        le32(&mut pool, 0);
        for off in offsets {
            le32(&mut pool, off);
        }
        pool.extend_from_slice(&data);

        let mut elem = Vec::new();
        let attr_count = 3u16;
        let elem_hdr = 16u16;
        let attr_start = 20u16;
        let attr_stride = 20u16;
        let elem_size = (elem_hdr + attr_start + attr_count * attr_stride) as u32;
        le16(&mut elem, 0x0102);
        le16(&mut elem, elem_hdr);
        le32(&mut elem, elem_size);
        le32(&mut elem, 1);
        le32(&mut elem, u32::MAX);
        le32(&mut elem, u32::MAX);
        le32(&mut elem, 0); // "manifest"
        le16(&mut elem, attr_start);
        le16(&mut elem, attr_stride);
        le16(&mut elem, attr_count);
        le16(&mut elem, 0);
        le16(&mut elem, 0);
        le16(&mut elem, 0);
        // package = "com.example.split"
        le32(&mut elem, u32::MAX); le32(&mut elem, 1); le32(&mut elem, 4); le32(&mut elem, 0x0300_0008); le32(&mut elem, 4);
        // versionName = "1.0.0"
        le32(&mut elem, u32::MAX); le32(&mut elem, 2); le32(&mut elem, 5); le32(&mut elem, 0x0300_0008); le32(&mut elem, 5);
        // isSplitRequired = true (AAPT2 encodes true as 0xFFFFFFFF)
        le32(&mut elem, u32::MAX); le32(&mut elem, 3); le32(&mut elem, u32::MAX); le32(&mut elem, 0x1200_0008); le32(&mut elem, u32::MAX);

        let mut axml = Vec::new();
        let total = 8 + pool.len() + elem.len();
        le16(&mut axml, 3);
        le16(&mut axml, 8);
        le32(&mut axml, total as u32);
        axml.extend_from_slice(&pool);
        axml.extend_from_slice(&elem);

        assert!(manifest_identity_inner(&axml, false).is_err());
        let id = manifest_identity_inner(&axml, true).unwrap();
        assert_eq!(id.package, "com.example.split");
        assert_eq!(id.version, "1.0.0");
    }

    #[test]
    fn collects_both_named_and_legacy_module_ori_backups() {
        let root = std::env::temp_dir().join(format!(
            "rvx-ori-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let ori_rvx = root.join("YouTube-RVX").join("ori");
        let ori_other = root.join("RandomModule").join("ori");
        std::fs::create_dir_all(&ori_rvx).unwrap();
        std::fs::create_dir_all(&ori_other).unwrap();
        let legacy = ori_rvx.join("21.13.164.apk");
        let named = ori_rvx.join("com.google.android.youtube-21.13.164.apk");
        std::fs::write(&legacy, b"legacy").unwrap();
        std::fs::write(&named, b"named").unwrap();
        std::fs::write(ori_other.join("21.13.164.apk"), b"ignored").unwrap();

        let found = collect_module_ori_candidates(&root, "com.google.android.youtube", "21.13.164");
        assert_eq!(found, vec![named, legacy]);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[tokio::test]
    async fn installed_stock_reuses_clean_apk_and_skips_patched_without_deleting() {
        let root = std::env::temp_dir().join(format!(
            "rvx-installed-stock-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let cache = root.join("cache");
        std::fs::create_dir_all(&cache).unwrap();

        let clean_apk = root.join("clean-base.apk");
        {
            let mut z = zip::ZipWriter::new(std::fs::File::create(&clean_apk).unwrap());
            z.start_file("AndroidManifest.xml", zip::write::SimpleFileOptions::default()).unwrap();
            z.write_all(&manifest("com.example.app", "1.2.3")).unwrap();
            z.start_file("classes.dex", zip::write::SimpleFileOptions::default()).unwrap();
            z.write_all(b"dex\n035\0clean").unwrap();
            z.finish().unwrap();
        }
        let patched_apk = root.join("patched-base.apk");
        {
            let mut z = zip::ZipWriter::new(std::fs::File::create(&patched_apk).unwrap());
            z.start_file("AndroidManifest.xml", zip::write::SimpleFileOptions::default()).unwrap();
            z.write_all(&manifest("com.example.app", "1.2.3")).unwrap();
            z.start_file("assets/reseam/settings.json", zip::write::SimpleFileOptions::default()).unwrap();
            z.write_all(b"{}").unwrap();
            z.finish().unwrap();
        }

        let state = AppState::new(root.clone(), String::new());
        let found = find_local_stock_with_kind(
            &state,
            "com.example.app",
            "1.2.3",
            &cache,
            None,
            clean_apk.to_str(),
            false,
        )
        .await;
        assert_eq!(found, Some((clean_apk.clone(), StockSourceKind::InstalledStock)));

        let skipped = find_local_stock_with_kind(
            &state,
            "com.example.app",
            "1.2.3",
            &cache,
            None,
            patched_apk.to_str(),
            false,
        )
        .await;
        assert_eq!(skipped, None);
        assert!(patched_apk.is_file(), "already-patched installed base.apk must never be deleted");

        let _ = std::fs::remove_dir_all(&root);
    }

    #[tokio::test]
    async fn auto_mode_reuses_verified_imported_custom_without_duplicating() {
        let root = std::env::temp_dir().join(format!(
            "rvx-imported-reuse-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let cache = root.join("cache");
        let custom_dir = custom_stock_cache_dir(&cache);
        std::fs::create_dir_all(&custom_dir).unwrap();
        let imported_apk = custom_cache_path_with_ext(&cache, "com.example.app", "1.2.3", "apk");
        {
            let mut z = zip::ZipWriter::new(std::fs::File::create(&imported_apk).unwrap());
            z.start_file("AndroidManifest.xml", zip::write::SimpleFileOptions::default()).unwrap();
            z.write_all(&manifest("com.example.app", "1.2.3")).unwrap();
            z.start_file("classes.dex", zip::write::SimpleFileOptions::default()).unwrap();
            z.write_all(b"dex\n035\0clean").unwrap();
            z.finish().unwrap();
        }
        let state = AppState::new(root.clone(), String::new());
        let found = find_local_stock_with_kind(&state, "com.example.app", "1.2.3", &cache, None, None, false).await;
        assert_eq!(found, Some((imported_apk.clone(), StockSourceKind::ImportedCustom)));

        let resolved = locate_or_download_stock(&state, "com.example.app", "1.2.3", &cache, None, None, false).await.unwrap();
        assert_eq!(resolved, imported_apk);
        assert!(!cache_path(&cache, "com.example.app", "1.2.3").exists(), "must not duplicate imported APK into auto cache");

        let skipped = find_local_stock_with_kind(&state, "com.example.app", "1.2.3", &cache, None, None, true).await;
        assert_eq!(skipped, None);
        let _ = std::fs::remove_dir_all(&root);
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
