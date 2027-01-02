//! Pure-Rust binary AndroidManifest.xml (AXML) compatibility SDK patcher and
//! alignment-preserving APK manifest rewriter.
//!
//! Used by the optional `hide_compat_dialog` post-pass (default OFF) to cap
//! `targetSdkVersion`, `compileSdkVersion`, and `platformBuildVersionCode`
//! (plus unshared `"DEV"` codenames -> `"REL"`) down to the target Android API
//! level so newer APKs (e.g. YouTube 21.51.370, targetSdk 37) do not trigger
//! Android 14's compatibility warning dialog on launch.

use std::io::{Read, Write};
use std::path::Path;

const RES_STRING_POOL_TYPE: u16 = 0x0001;
const RES_XML_TYPE: u16 = 0x0003;
const RES_XML_START_ELEMENT_TYPE: u16 = 0x0102;
const RES_XML_CDATA_TYPE: u16 = 0x0104;
const TYPE_STRING: u8 = 0x03;
const TYPE_INT_DEC: u8 = 0x10;
const TYPE_INT_HEX: u8 = 0x11;
const NO_INDEX: u32 = 0xFFFF_FFFF;

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct ManifestSdkChange {
    pub modified: bool,
    pub min_sdk: Option<u32>,
    pub effective_cap: u32,
    pub original_target_sdk: Option<u32>,
    pub new_target_sdk: Option<u32>,
    pub original_compile_sdk: Option<u32>,
    pub new_compile_sdk: Option<u32>,
    pub original_platform_code: Option<u32>,
    pub new_platform_code: Option<u32>,
    pub codename_updated: bool,
}

fn read_u16(bytes: &[u8], at: usize) -> Result<usize, String> {
    let slice = bytes
        .get(at..at.checked_add(2).ok_or("Manifest offset overflow")?)
        .ok_or("Truncated AndroidManifest.xml")?;
    Ok(u16::from_le_bytes([slice[0], slice[1]]) as usize)
}

fn read_u32(bytes: &[u8], at: usize) -> Result<u32, String> {
    let slice = bytes
        .get(at..at.checked_add(4).ok_or("Manifest offset overflow")?)
        .ok_or("Truncated AndroidManifest.xml")?;
    Ok(u32::from_le_bytes([slice[0], slice[1], slice[2], slice[3]]))
}

fn read_len8(bytes: &[u8], at: &mut usize) -> Result<usize, String> {
    let first = *bytes.get(*at).ok_or("Truncated manifest string length")? as usize;
    *at += 1;
    if first & 0x80 == 0 {
        return Ok(first);
    }
    let second = *bytes.get(*at).ok_or("Truncated manifest string length")? as usize;
    *at += 1;
    Ok(((first & 0x7f) << 8) | second)
}

struct StringPoolEntry {
    text: String,
    data_offset: usize,
    data_len_bytes: usize,
    utf8: bool,
}

fn parse_string_pool(
    bytes: &[u8],
    start: usize,
    size: usize,
) -> Result<Vec<StringPoolEntry>, String> {
    let end = start
        .checked_add(size)
        .ok_or("String pool offset overflow")?;
    let chunk = bytes
        .get(start..end)
        .ok_or("Truncated manifest string pool")?;
    let header_size = read_u16(chunk, 2)?;
    let count = read_u32(chunk, 8)? as usize;
    let flags = read_u32(chunk, 16)?;
    let strings_start = read_u32(chunk, 20)? as usize;
    let utf8 = (flags & 0x100) != 0;

    let offsets_end = header_size
        .checked_add(count.checked_mul(4).ok_or("String pool count overflow")?)
        .ok_or("String pool header overflow")?;
    if count > 200_000 || offsets_end > size || strings_start > size {
        return Err("Invalid manifest string pool header".into());
    }

    let mut out = Vec::with_capacity(count);
    for idx in 0..count {
        let rel = read_u32(chunk, header_size + idx * 4)? as usize;
        let mut at = strings_start
            .checked_add(rel)
            .ok_or("String pool entry offset overflow")?;
        if utf8 {
            read_len8(chunk, &mut at)?; // UTF-16 char count
            let byte_len = read_len8(chunk, &mut at)?;
            let data_end = at
                .checked_add(byte_len)
                .ok_or("UTF-8 string offset overflow")?;
            let raw = chunk
                .get(at..data_end)
                .ok_or("Truncated UTF-8 manifest string")?;
            let text = String::from_utf8(raw.to_vec())
                .map_err(|_| "Invalid UTF-8 in AndroidManifest.xml")?;
            out.push(StringPoolEntry {
                text,
                data_offset: start + at,
                data_len_bytes: byte_len,
                utf8: true,
            });
        } else {
            let first = read_u16(chunk, at)?;
            at += 2;
            let char_len = if first & 0x8000 != 0 {
                let second = read_u16(chunk, at)?;
                at += 2;
                ((first & 0x7fff) << 16) | second
            } else {
                first
            };
            let byte_len = char_len
                .checked_mul(2)
                .ok_or("UTF-16 string length overflow")?;
            let data_end = at
                .checked_add(byte_len)
                .ok_or("UTF-16 string offset overflow")?;
            let raw = chunk
                .get(at..data_end)
                .ok_or("Truncated UTF-16 manifest string")?;
            let words: Vec<u16> = raw
                .chunks_exact(2)
                .map(|b| u16::from_le_bytes([b[0], b[1]]))
                .collect();
            let text = String::from_utf16(&words)
                .map_err(|_| "Invalid UTF-16 in AndroidManifest.xml")?;
            out.push(StringPoolEntry {
                text,
                data_offset: start + at,
                data_len_bytes: byte_len,
                utf8: false,
            });
        }
    }
    Ok(out)
}

#[derive(Clone)]
struct AttrLocation {
    offset: usize,
    name: String,
    raw_value: u32,
    data_type: u8,
    data: u32,
}

fn read_element_attrs(
    bytes: &[u8],
    at: usize,
    header_size: usize,
    size: usize,
    strings: &[StringPoolEntry],
) -> Result<(String, Vec<AttrLocation>), String> {
    let elem_end = at.checked_add(size).ok_or("Element chunk overflow")?;
    if elem_end > bytes.len() || header_size > size || size < 36 {
        return Err("Invalid XML start element chunk".into());
    }
    let name_idx = read_u32(bytes, at + 20)? as usize;
    let tag_name = strings
        .get(name_idx)
        .map(|s| s.text.clone())
        .unwrap_or_default();
    let attr_start = read_u16(bytes, at + 24)?;
    let attr_size = read_u16(bytes, at + 26)?;
    let attr_count = read_u16(bytes, at + 28)?;
    let attrs_end = header_size
        .checked_add(attr_start)
        .and_then(|v| v.checked_add(attr_count.checked_mul(attr_size)?))
        .ok_or("XML attribute table overflow")?;
    if (attr_count > 0 && attr_size < 20) || attrs_end > size {
        return Err("Invalid XML attribute table bounds".into());
    }
    let mut attrs = Vec::with_capacity(attr_count);
    for i in 0..attr_count {
        let a = at + header_size + attr_start + i * attr_size;
        let attr_name_idx = read_u32(bytes, a + 4)? as usize;
        let raw_value = read_u32(bytes, a + 8)?;
        let data_type = *bytes.get(a + 15).ok_or("Truncated XML attribute type")?;
        let data = read_u32(bytes, a + 16)?;
        let name = strings
            .get(attr_name_idx)
            .map(|s| s.text.clone())
            .unwrap_or_default();
        attrs.push(AttrLocation {
            offset: a,
            name,
            raw_value,
            data_type,
            data,
        });
    }
    Ok((tag_name, attrs))
}

fn parse_attr_int(attr: &AttrLocation, strings: &[StringPoolEntry]) -> Option<u32> {
    if matches!(attr.data_type, TYPE_INT_DEC | TYPE_INT_HEX) {
        return Some(attr.data);
    }
    if attr.data_type == TYPE_STRING {
        if let Some(entry) = strings.get(attr.data as usize) {
            return entry.text.trim().parse::<u32>().ok();
        }
    }
    if attr.raw_value != NO_INDEX {
        if let Some(entry) = strings.get(attr.raw_value as usize) {
            return entry.text.trim().parse::<u32>().ok();
        }
    }
    None
}

fn write_int_attr(buf: &mut [u8], attr: &AttrLocation, new_val: u32) {
    // Clear rawValue so Android always reads the typed integer data cleanly.
    buf[attr.offset + 8..attr.offset + 12].copy_from_slice(&NO_INDEX.to_le_bytes());
    buf[attr.offset + 12..attr.offset + 14].copy_from_slice(&8u16.to_le_bytes());
    buf[attr.offset + 14] = 0;
    buf[attr.offset + 15] = TYPE_INT_DEC;
    buf[attr.offset + 16..attr.offset + 20].copy_from_slice(&new_val.to_le_bytes());
}

/// Caps `targetSdkVersion`, `compileSdkVersion`, and `platformBuildVersionCode`
/// in a compiled binary `AndroidManifest.xml` without shifting chunk offsets.
/// Never lowers the cap below `minSdkVersion`. If any SDK value is capped and
/// `compileSdkVersionCodename` / `platformBuildVersionName` point to an
/// unshared `"DEV"` string pool entry, rewrites those 3 chars to `"REL"` in-place.
pub(crate) fn cap_android_manifest_sdk(
    bytes: &[u8],
    cap_sdk: u32,
) -> Result<(Vec<u8>, ManifestSdkChange), String> {
    if bytes.len() < 8 || read_u16(bytes, 0)? != RES_XML_TYPE as usize {
        return Err("AndroidManifest.xml is not valid Android binary XML".into());
    }
    let end = read_u32(bytes, 4)? as usize;
    if end > bytes.len() || end < 8 {
        return Err("Truncated AndroidManifest.xml".into());
    }

    let mut at = read_u16(bytes, 2)?;
    let mut strings = Vec::new();
    let mut min_sdk: Option<u32> = None;
    let mut ref_counts: Vec<usize> = Vec::new();
    let mut codename_string_indices: Vec<usize> = Vec::new();
    let mut manifest_attrs: Vec<AttrLocation> = Vec::new();
    let mut uses_sdk_attrs: Vec<AttrLocation> = Vec::new();

    while at + 8 <= end {
        let kind = read_u16(bytes, at)?;
        let header_size = read_u16(bytes, at + 2)?;
        let size = read_u32(bytes, at + 4)? as usize;
        if size < 8 || header_size > size || at.checked_add(size).is_none_or(|v| v > end) {
            return Err("Invalid chunk inside AndroidManifest.xml".into());
        }
        if kind == RES_STRING_POOL_TYPE as usize {
            strings = parse_string_pool(bytes, at, size)?;
            ref_counts = vec![0; strings.len()];
        } else if kind == RES_XML_START_ELEMENT_TYPE as usize {
            let ns_idx = read_u32(bytes, at + 16)? as usize;
            let name_idx = read_u32(bytes, at + 20)? as usize;
            if let Some(c) = ref_counts.get_mut(ns_idx) {
                *c += 1;
            }
            if let Some(c) = ref_counts.get_mut(name_idx) {
                *c += 1;
            }
            let (tag, attrs) = read_element_attrs(bytes, at, header_size, size, &strings)?;
            for attr in &attrs {
                let a = attr.offset;
                let attr_ns = read_u32(bytes, a)? as usize;
                let attr_name_i = read_u32(bytes, a + 4)? as usize;
                if let Some(c) = ref_counts.get_mut(attr_ns) {
                    *c += 1;
                }
                if let Some(c) = ref_counts.get_mut(attr_name_i) {
                    *c += 1;
                }
                if attr.raw_value != NO_INDEX {
                    if let Some(c) = ref_counts.get_mut(attr.raw_value as usize) {
                        *c += 1;
                    }
                }
                if attr.data_type == TYPE_STRING {
                    if let Some(c) = ref_counts.get_mut(attr.data as usize) {
                        *c += 1;
                    }
                }
            }
            if tag == "manifest" {
                for attr in &attrs {
                    if matches!(
                        attr.name.as_str(),
                        "compileSdkVersionCodename" | "platformBuildVersionName"
                    ) {
                        if attr.data_type == TYPE_STRING {
                            codename_string_indices.push(attr.data as usize);
                        }
                        if attr.raw_value != NO_INDEX {
                            codename_string_indices.push(attr.raw_value as usize);
                        }
                    }
                }
                manifest_attrs = attrs;
            } else if tag == "uses-sdk" {
                for attr in &attrs {
                    if attr.name == "minSdkVersion" {
                        if let Some(v) = parse_attr_int(attr, &strings) {
                            min_sdk = Some(min_sdk.map_or(v, |prev| prev.max(v)));
                        }
                    }
                }
                uses_sdk_attrs.extend(attrs);
            }
        } else if kind == RES_XML_CDATA_TYPE as usize && size >= 20 {
            let data_idx = read_u32(bytes, at + 16)? as usize;
            if let Some(c) = ref_counts.get_mut(data_idx) {
                *c += 1;
            }
        }
        at += size;
    }

    let effective_cap = cap_sdk.max(min_sdk.unwrap_or(0));
    let mut out = bytes.to_vec();
    let mut change = ManifestSdkChange {
        min_sdk,
        effective_cap,
        ..Default::default()
    };

    for attr in &uses_sdk_attrs {
        if attr.name == "targetSdkVersion" {
            if let Some(orig) = parse_attr_int(attr, &strings) {
                change.original_target_sdk = Some(orig);
                if orig > effective_cap {
                    write_int_attr(&mut out, attr, effective_cap);
                    change.new_target_sdk = Some(effective_cap);
                    change.modified = true;
                } else {
                    change.new_target_sdk = Some(orig);
                }
            }
        }
    }

    for attr in &manifest_attrs {
        if attr.name == "compileSdkVersion" {
            if let Some(orig) = parse_attr_int(attr, &strings) {
                change.original_compile_sdk = Some(orig);
                if orig > effective_cap {
                    write_int_attr(&mut out, attr, effective_cap);
                    change.new_compile_sdk = Some(effective_cap);
                    change.modified = true;
                } else {
                    change.new_compile_sdk = Some(orig);
                }
            }
        } else if attr.name == "platformBuildVersionCode" {
            if let Some(orig) = parse_attr_int(attr, &strings) {
                change.original_platform_code = Some(orig);
                if orig > effective_cap {
                    write_int_attr(&mut out, attr, effective_cap);
                    change.new_platform_code = Some(effective_cap);
                    change.modified = true;
                } else {
                    change.new_platform_code = Some(orig);
                }
            }
        }
    }

    // Flip `"DEV"` -> `"REL"` when the string pool entry is exclusively referenced
    // by manifest codename/platformVersionName and either we capped an SDK value
    // or the target cap represents a release Android API (<= 36).
    if (change.modified || cap_sdk <= 36) && !codename_string_indices.is_empty() {
        let mut codename_counts = std::collections::HashMap::<usize, usize>::new();
        for &idx in &codename_string_indices {
            *codename_counts.entry(idx).or_insert(0) += 1;
        }
        for (idx, own_refs) in codename_counts {
            let total_refs = ref_counts.get(idx).copied().unwrap_or(usize::MAX);
            if total_refs != own_refs {
                continue;
            }
            let Some(entry) = strings.get(idx) else {
                continue;
            };
            if entry.text != "DEV" {
                continue;
            }
            if entry.utf8 && entry.data_len_bytes == 3 {
                out[entry.data_offset..entry.data_offset + 3].copy_from_slice(b"REL");
                change.codename_updated = true;
                change.modified = true;
            } else if !entry.utf8 && entry.data_len_bytes == 6 {
                let rel_utf16 = [b'R', 0, b'E', 0, b'L', 0];
                out[entry.data_offset..entry.data_offset + 6].copy_from_slice(&rel_utf16);
                change.codename_updated = true;
                change.modified = true;
            }
        }
    }

    Ok((out, change))
}

fn is_v1_signature_entry(name: &str) -> bool {
    let upper = name.to_ascii_uppercase();
    if !upper.starts_with("META-INF/") {
        return false;
    }
    let file = &upper["META-INF/".len()..];
    if file.contains('/') {
        return false;
    }
    file == "MANIFEST.MF"
        || file.ends_with(".SF")
        || file.ends_with(".RSA")
        || file.ends_with(".DSA")
        || file.ends_with(".EC")
        || file.ends_with(".SIG")
}

fn stored_alignment_for(name: &str) -> u16 {
    let lower = name.to_ascii_lowercase();
    if lower.starts_with("lib/") && lower.ends_with(".so") {
        16384
    } else {
        4
    }
}

/// Reads `AndroidManifest.xml` from an APK without modifying the file.
pub(crate) fn read_apk_manifest(apk_path: &Path) -> Result<Vec<u8>, String> {
    let file = std::fs::File::open(apk_path)
        .map_err(|e| format!("Failed to open APK for manifest inspection: {}", e))?;
    let mut zip = zip::ZipArchive::new(file)
        .map_err(|e| format!("Invalid APK archive: {}", e))?;
    let mut entry = zip
        .by_name("AndroidManifest.xml")
        .map_err(|_| "APK is missing AndroidManifest.xml".to_string())?;
    if entry.size() > 8 * 1024 * 1024 {
        return Err("AndroidManifest.xml exceeds maximum supported size".into());
    }
    let mut buf = Vec::with_capacity(entry.size() as usize);
    entry
        .read_to_end(&mut buf)
        .map_err(|e| format!("Failed reading AndroidManifest.xml: {}", e))?;
    Ok(buf)
}

/// Copies `input_apk` to `output_apk` with an updated `AndroidManifest.xml`,
/// stripping stale v1 `META-INF` signatures and preserving compression method
/// plus ZIP data alignment (4 bytes for `resources.arsc`/stored entries, 16 KB
/// for `lib/**/*.so`).
pub(crate) fn rewrite_apk_manifest_preserving_alignment(
    input_apk: &Path,
    output_apk: &Path,
    new_manifest: &[u8],
) -> Result<(), String> {
    let in_file = std::fs::File::open(input_apk)
        .map_err(|e| format!("Failed to open APK for manifest patch: {}", e))?;
    let mut zin = zip::ZipArchive::new(in_file)
        .map_err(|e| format!("Invalid APK archive: {}", e))?;
    let out_file = std::fs::File::create(output_apk)
        .map_err(|e| format!("Failed to create output APK: {}", e))?;
    let mut zout = zip::ZipWriter::new(out_file);
    let mut replaced_manifest = false;

    for i in 0..zin.len() {
        let mut entry = zin
            .by_index(i)
            .map_err(|e| format!("Failed reading APK entry {}: {}", i, e))?;
        let name = entry
            .name()
            .map_err(|e| format!("Invalid APK entry name: {}", e))?
            .into_owned();
        if is_v1_signature_entry(&name) {
            continue;
        }
        let method = entry.compression();
        let mut options = zip::write::SimpleFileOptions::default().compression_method(method);
        if let Some(mtime) = entry.last_modified() {
            options = options.last_modified_time(mtime);
        }
        if let Some(mode) = entry.unix_mode() {
            options = options.unix_permissions(mode);
        }
        if method == zip::CompressionMethod::Stored && !entry.is_dir() {
            options = options.with_alignment(stored_alignment_for(&name));
        }

        if entry.is_dir() {
            zout.add_directory(&name, options)
                .map_err(|e| format!("Failed writing directory {}: {}", name, e))?;
            continue;
        }
        if name == "AndroidManifest.xml" {
            zout.start_file(&name, options)
                .map_err(|e| format!("Failed writing AndroidManifest.xml: {}", e))?;
            zout.write_all(new_manifest)
                .map_err(|e| format!("Failed writing patched manifest bytes: {}", e))?;
            replaced_manifest = true;
            continue;
        }
        // Stored entries must go through start_file so with_alignment emits exact padding.
        if method == zip::CompressionMethod::Stored {
            let mut data = Vec::with_capacity(entry.size() as usize);
            entry
                .read_to_end(&mut data)
                .map_err(|e| format!("Failed reading stored entry {}: {}", name, e))?;
            zout.start_file(&name, options)
                .map_err(|e| format!("Failed writing stored entry {}: {}", name, e))?;
            zout.write_all(&data)
                .map_err(|e| format!("Failed writing payload for {}: {}", name, e))?;
        } else {
            drop(entry);
            let raw_entry = zin
                .by_index_raw(i)
                .map_err(|e| format!("Failed opening raw entry {}: {}", name, e))?;
            zout.raw_copy_file(raw_entry)
                .map_err(|e| format!("Failed copying entry {}: {}", name, e))?;
        }
    }

    if !replaced_manifest {
        return Err("APK is missing AndroidManifest.xml".into());
    }
    zout.finish()
        .map_err(|e| format!("Failed finalizing manifest-patched APK: {}", e))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn push_utf8_string_pool(out: &mut Vec<u8>, strings: &[&str]) {
        let mut sdata = Vec::new();
        let mut offsets = Vec::new();
        for s in strings {
            offsets.push(sdata.len() as u32);
            sdata.push(s.len() as u8);
            sdata.push(s.len() as u8);
            sdata.extend_from_slice(s.as_bytes());
            sdata.push(0);
        }
        while sdata.len() % 4 != 0 {
            sdata.push(0);
        }
        let header_size = 28u16;
        let strings_start = header_size as u32 + (strings.len() as u32) * 4;
        let chunk_size = strings_start + sdata.len() as u32;
        out.extend_from_slice(&RES_STRING_POOL_TYPE.to_le_bytes());
        out.extend_from_slice(&header_size.to_le_bytes());
        out.extend_from_slice(&chunk_size.to_le_bytes());
        out.extend_from_slice(&(strings.len() as u32).to_le_bytes());
        out.extend_from_slice(&0u32.to_le_bytes()); // styleCount
        out.extend_from_slice(&0x100u32.to_le_bytes()); // UTF-8 flag
        out.extend_from_slice(&strings_start.to_le_bytes());
        out.extend_from_slice(&0u32.to_le_bytes()); // stylesStart
        for off in offsets {
            out.extend_from_slice(&off.to_le_bytes());
        }
        out.extend_from_slice(&sdata);
    }

    fn push_start_element(out: &mut Vec<u8>, name_idx: u32, attrs: &[(u32, u32, u8, u32)]) {
        let header_size = 16u16;
        let attr_ext = 20usize + attrs.len() * 20;
        let chunk_size = header_size as u32 + attr_ext as u32;
        out.extend_from_slice(&RES_XML_START_ELEMENT_TYPE.to_le_bytes());
        out.extend_from_slice(&header_size.to_le_bytes());
        out.extend_from_slice(&chunk_size.to_le_bytes());
        out.extend_from_slice(&1u32.to_le_bytes()); // line
        out.extend_from_slice(&NO_INDEX.to_le_bytes()); // comment
        out.extend_from_slice(&NO_INDEX.to_le_bytes()); // ns
        out.extend_from_slice(&name_idx.to_le_bytes());
        out.extend_from_slice(&20u16.to_le_bytes()); // attrStart
        out.extend_from_slice(&20u16.to_le_bytes()); // attrSize
        out.extend_from_slice(&(attrs.len() as u16).to_le_bytes());
        out.extend_from_slice(&0u16.to_le_bytes()); // idIndex
        out.extend_from_slice(&0u16.to_le_bytes()); // classIndex
        out.extend_from_slice(&0u16.to_le_bytes()); // styleIndex
        for &(a_name, a_raw, a_type, a_data) in attrs {
            out.extend_from_slice(&NO_INDEX.to_le_bytes()); // attr ns
            out.extend_from_slice(&a_name.to_le_bytes());
            out.extend_from_slice(&a_raw.to_le_bytes());
            out.extend_from_slice(&8u16.to_le_bytes());
            out.push(0);
            out.push(a_type);
            out.extend_from_slice(&a_data.to_le_bytes());
        }
    }

    fn build_fake_manifest(
        min_sdk: u32,
        target_sdk: u32,
        target_as_string: bool,
        compile_sdk: u32,
        platform_code: u32,
        share_dev_string: bool,
    ) -> Vec<u8> {
        let strings = [
            "manifest",                  // 0
            "uses-sdk",                  // 1
            "compileSdkVersion",         // 2
            "compileSdkVersionCodename", // 3
            "platformBuildVersionCode",  // 4
            "platformBuildVersionName",  // 5
            "minSdkVersion",             // 6
            "targetSdkVersion",          // 7
            "DEV",                       // 8
            "37",                        // 9
            "package",                   // 10
            "com.google.android.youtube",// 11
            "label",                     // 12
        ];
        let mut body = Vec::new();
        push_utf8_string_pool(&mut body, &strings);
        let mut m_attrs = vec![
            (2, NO_INDEX, TYPE_INT_DEC, compile_sdk),
            (3, 8, TYPE_STRING, 8),
            (4, NO_INDEX, TYPE_INT_DEC, platform_code),
            (5, 8, TYPE_STRING, 8),
            (10, 11, TYPE_STRING, 11),
        ];
        if share_dev_string {
            m_attrs.push((12, 8, TYPE_STRING, 8));
        }
        push_start_element(&mut body, 0, &m_attrs);
        let target_attr = if target_as_string {
            (7, 9, TYPE_STRING, 9)
        } else {
            (7, NO_INDEX, TYPE_INT_DEC, target_sdk)
        };
        push_start_element(
            &mut body,
            1,
            &[(6, NO_INDEX, TYPE_INT_DEC, min_sdk), target_attr],
        );
        let mut out = Vec::with_capacity(8 + body.len());
        out.extend_from_slice(&RES_XML_TYPE.to_le_bytes());
        out.extend_from_slice(&8u16.to_le_bytes());
        out.extend_from_slice(&((8 + body.len()) as u32).to_le_bytes());
        out.extend_from_slice(&body);
        out
    }

    #[test]
    fn caps_youtube_like_manifest_and_flips_unshared_dev_codename() {
        let orig = build_fake_manifest(32, 37, false, 37, 37, false);
        let (patched, change) = cap_android_manifest_sdk(&orig, 34).unwrap();
        assert!(change.modified);
        assert_eq!(change.original_target_sdk, Some(37));
        assert_eq!(change.new_target_sdk, Some(34));
        assert_eq!(change.original_compile_sdk, Some(37));
        assert_eq!(change.new_compile_sdk, Some(34));
        assert_eq!(change.original_platform_code, Some(37));
        assert_eq!(change.new_platform_code, Some(34));
        assert!(change.codename_updated);
        assert_eq!(patched.len(), orig.len());

        // Re-running is a strict no-op.
        let (_, second) = cap_android_manifest_sdk(&patched, 34).unwrap();
        assert!(!second.modified);
        assert_eq!(second.new_target_sdk, Some(34));
        assert_eq!(second.new_compile_sdk, Some(34));
        assert_eq!(second.new_platform_code, Some(34));
        assert!(patched.windows(3).any(|w| w == b"REL"));
    }

    #[test]
    fn respects_min_sdk_and_string_target_and_shared_dev() {
        let shared = build_fake_manifest(32, 37, true, 37, 37, true);
        let (patched, change) = cap_android_manifest_sdk(&shared, 34).unwrap();
        assert!(change.modified);
        assert_eq!(change.new_target_sdk, Some(34));
        assert!(!change.codename_updated); // "DEV" is also used by label!
        assert!(patched.windows(3).any(|w| w == b"DEV"));

        let high_min = build_fake_manifest(35, 37, false, 37, 37, false);
        let (_, ch2) = cap_android_manifest_sdk(&high_min, 34).unwrap();
        assert_eq!(ch2.effective_cap, 35);
        assert_eq!(ch2.new_target_sdk, Some(35));

        let already_ok = build_fake_manifest(29, 34, false, 34, 34, false);
        let (_, ch3) = cap_android_manifest_sdk(&already_ok, 34).unwrap();
        // Unshared DEV codename is normalized to REL on release API caps even when numbers match.
        assert!(ch3.modified);
        assert!(ch3.codename_updated);
        let (norm_ok, _) = cap_android_manifest_sdk(&already_ok, 34).unwrap();
        let (_, ch4) = cap_android_manifest_sdk(&norm_ok, 34).unwrap();
        assert!(!ch4.modified);
        assert!(!ch4.codename_updated);
    }

    #[test]
    fn rejects_invalid_or_truncated_manifest() {
        assert!(cap_android_manifest_sdk(b"not xml", 34).is_err());
        assert!(cap_android_manifest_sdk(&[3, 0, 8, 0, 100, 0, 0, 0], 34).is_err());
    }

    #[test]
    fn rewrites_apk_preserving_alignment_and_stripping_old_v1_sigs() {
        let dir = std::env::temp_dir().join(format!("rvx-axml-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let in_apk = dir.join("in.apk");
        let out_apk = dir.join("out.apk");
        let manifest = build_fake_manifest(32, 37, false, 37, 37, false);
        {
            let f = std::fs::File::create(&in_apk).unwrap();
            let mut z = zip::ZipWriter::new(f);
            let def = zip::write::SimpleFileOptions::default()
                .compression_method(zip::CompressionMethod::Deflated);
            let sto4 = zip::write::SimpleFileOptions::default()
                .compression_method(zip::CompressionMethod::Stored)
                .with_alignment(4);
            let sto16k = zip::write::SimpleFileOptions::default()
                .compression_method(zip::CompressionMethod::Stored)
                .with_alignment(16384);
            z.start_file("AndroidManifest.xml", def).unwrap();
            z.write_all(&manifest).unwrap();
            z.start_file("resources.arsc", sto4).unwrap();
            z.write_all(b"ARSC").unwrap();
            z.start_file("lib/arm64-v8a/libtest.so", sto16k).unwrap();
            z.write_all(b"\x7fELF").unwrap();
            z.start_file("META-INF/CERT.RSA", def).unwrap();
            z.write_all(b"oldsig").unwrap();
            z.start_file("META-INF/MANIFEST.MF", def).unwrap();
            z.write_all(b"oldmf").unwrap();
            z.start_file("classes.dex", def).unwrap();
            z.write_all(b"dex\n035\0").unwrap();
            z.finish().unwrap();
        }
        let (new_manifest, change) = cap_android_manifest_sdk(&manifest, 34).unwrap();
        assert!(change.modified);
        rewrite_apk_manifest_preserving_alignment(&in_apk, &out_apk, &new_manifest).unwrap();

        let f = std::fs::File::open(&out_apk).unwrap();
        let mut z = zip::ZipArchive::new(f).unwrap();
        assert!(z.by_name("META-INF/CERT.RSA").is_err());
        assert!(z.by_name("META-INF/MANIFEST.MF").is_err());
        let arsc = z.by_name("resources.arsc").unwrap();
        assert_eq!(arsc.compression(), zip::CompressionMethod::Stored);
        assert_eq!(arsc.data_start().unwrap() % 4, 0);
        drop(arsc);
        let so = z.by_name("lib/arm64-v8a/libtest.so").unwrap();
        assert_eq!(so.compression(), zip::CompressionMethod::Stored);
        assert_eq!(so.data_start().unwrap() % 16384, 0);
        drop(so);
        let read_back = read_apk_manifest(&out_apk).unwrap();
        let (_, after) = cap_android_manifest_sdk(&read_back, 34).unwrap();
        assert!(!after.modified);
        assert_eq!(after.new_target_sdk, Some(34));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    #[ignore = "requires RVX_COMPAT_TEST_APK and RVX_COMPAT_TEST_OUT"]
    fn verifies_real_apk_manifest_cap_and_alignment() {
        let in_apk = std::path::PathBuf::from(std::env::var("RVX_COMPAT_TEST_APK").unwrap());
        let out_apk = std::path::PathBuf::from(std::env::var("RVX_COMPAT_TEST_OUT").unwrap());
        let cap: u32 = std::env::var("RVX_COMPAT_TEST_CAP")
            .ok()
            .and_then(|s| s.parse().ok())
            .unwrap_or(34);
        let manifest = read_apk_manifest(&in_apk).unwrap();
        let (patched, change) = cap_android_manifest_sdk(&manifest, cap).unwrap();
        println!("CHANGE={change:?} orig_len={} new_len={}", manifest.len(), patched.len());
        assert!(change.modified);
        assert_eq!(patched.len(), manifest.len());
        rewrite_apk_manifest_preserving_alignment(&in_apk, &out_apk, &patched).unwrap();
        let verify_manifest = read_apk_manifest(&out_apk).unwrap();
        let (_, second) = cap_android_manifest_sdk(&verify_manifest, cap).unwrap();
        assert!(!second.modified, "Expected idempotent result, got {second:?}");
    }
}
