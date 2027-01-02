use crate::state::AppState;
use crate::utils::get_java_binary_in;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use tokio::io::{AsyncBufReadExt, BufReader};

pub const MORPHE_CLI_URL: &str = "https://github.com/MorpheApp/morphe-desktop/releases/download/v2.8.0/morphe-desktop-2.8.0-all.jar";
pub(crate) const EMBEDDED_UPDATE_CHECK_MPP: &[u8] =
    include_bytes!("../../updater-check-addon/bin/update-check.mpp");

#[derive(Debug, Deserialize, Serialize, Clone, Default)]
pub struct MorpheEngineOptions {
    #[serde(default)]
    pub keystore_mode: Option<String>,
    #[serde(default)]
    pub custom_keystore_path: Option<String>,
    #[serde(default)]
    pub keystore_password: Option<String>,
    #[serde(default)]
    pub keystore_alias: Option<String>,
    #[serde(default)]
    pub keystore_entry_password: Option<String>,
    #[serde(default)]
    pub signer_name: Option<String>,
    #[serde(default)]
    pub unsigned: bool,
    #[serde(default)]
    pub strip_libs: Vec<String>,
    #[serde(default)]
    pub bytecode_mode: Option<String>,
    #[serde(default)]
    pub continue_on_error: Option<bool>,
    #[serde(default)]
    pub force: Option<bool>,
    #[serde(default)]
    pub disable_purge: Option<bool>,
    #[serde(default)]
    pub secondary_bundle_path: Option<String>,
    #[serde(default)]
    pub include_update_notifier: bool,
    #[serde(default)]
    pub update_notifier_tag: Option<String>,
    #[serde(default)]
    pub hide_compat_dialog: bool,
    #[serde(default)]
    pub compat_target_sdk: Option<u32>,
}

pub(crate) fn should_include_update_notifier(req: &PatchRequest, _is_reseam: bool) -> bool {
    !req.is_root
        && req
            .morphe_engine_options
            .as_ref()
            .is_some_and(|opts| opts.include_update_notifier)
}

pub(crate) fn should_hide_compat_dialog(req: &PatchRequest) -> bool {
    req.morphe_engine_options
        .as_ref()
        .is_some_and(|opts| opts.hide_compat_dialog)
}

pub(crate) fn resolve_compat_target_sdk(req: &PatchRequest) -> u32 {
    let explicit = req
        .morphe_engine_options
        .as_ref()
        .and_then(|opts| opts.compat_target_sdk);
    if let Some(sdk) = explicit {
        return sdk.clamp(26, 36);
    }
    if let Ok(raw) = std::env::var("RVX_DEVICE_SDK_INT") {
        if let Ok(parsed) = raw.trim().parse::<u32>() {
            return parsed.clamp(26, 36);
        }
    }
    34
}

const UPDATE_CHECK_TAG_PREFIX: &[u8] = b"__RVXTAG:";
const UPDATE_CHECK_TAG_PLACEHOLDER: &[u8] = b"__RVXTAG:~~~~~~~~~~~~~~~~~~~~~~~";
const UPDATE_CHECK_TAG_MAX_VALUE: usize = 23;

pub(crate) fn normalize_update_notifier_tag(target_version: &str, raw_tag: Option<&str>) -> String {
    let base = target_version.trim().trim_start_matches(['v', 'V']);
    let raw = raw_tag.unwrap_or("").trim();
    if raw.is_empty() {
        return format!("v{}", base);
    }
    let candidate = if let Some(rest) = raw.strip_prefix("-R").or_else(|| raw.strip_prefix("-r")) {
        format!("v{}-R{}", base, rest)
    } else if (raw.starts_with('R') || raw.starts_with('r'))
        && raw.len() > 1
        && raw[1..].bytes().all(|b| b.is_ascii_digit())
    {
        format!("v{}-R{}", base, &raw[1..])
    } else if raw.starts_with('v') || raw.starts_with('V') {
        format!("v{}", &raw[1..])
    } else {
        format!("v{}", raw)
    };
    let sanitized: String = candidate
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
        .take(UPDATE_CHECK_TAG_MAX_VALUE)
        .collect();
    if sanitized.len() <= 1 {
        format!("v{}", base)
    } else {
        sanitized
    }
}

fn adler32(data: &[u8]) -> u32 {
    const MOD_ADLER: u32 = 65_521;
    let mut a: u32 = 1;
    let mut b: u32 = 0;
    for &byte in data {
        a = (a + byte as u32) % MOD_ADLER;
        b = (b + a) % MOD_ADLER;
    }
    (b << 16) | a
}

/// Pure-Rust FIPS 180-4 SHA-1 used only to refresh DEX header signatures after
/// in-place placeholder replacement inside `update-check.mpp`.
fn sha1_digest(data: &[u8]) -> [u8; 20] {
    let mut h0: u32 = 0x6745_2301;
    let mut h1: u32 = 0xEFCD_AB89;
    let mut h2: u32 = 0x98BA_DCFE;
    let mut h3: u32 = 0x1032_5476;
    let mut h4: u32 = 0xC3D2_E1F0;

    let bit_len = (data.len() as u64) * 8;
    let mut msg = data.to_vec();
    msg.push(0x80);
    while (msg.len() % 64) != 56 {
        msg.push(0x00);
    }
    msg.extend_from_slice(&bit_len.to_be_bytes());

    let mut w = [0_u32; 80];
    for chunk in msg.chunks_exact(64) {
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                chunk[i * 4],
                chunk[i * 4 + 1],
                chunk[i * 4 + 2],
                chunk[i * 4 + 3],
            ]);
        }
        for i in 16..80 {
            w[i] = (w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]).rotate_left(1);
        }
        let (mut a, mut b, mut c, mut d, mut e) = (h0, h1, h2, h3, h4);
        for (i, &wi) in w.iter().enumerate() {
            let (f, k) = match i {
                0..=19 => ((b & c) | ((!b) & d), 0x5A82_7999),
                20..=39 => (b ^ c ^ d, 0x6ED9_EBA1),
                40..=59 => ((b & c) | (b & d) | (c & d), 0x8F1B_BCDC),
                _ => (b ^ c ^ d, 0xCA62_C1D6),
            };
            let temp = a
                .rotate_left(5)
                .wrapping_add(f)
                .wrapping_add(e)
                .wrapping_add(k)
                .wrapping_add(wi);
            e = d;
            d = c;
            c = b.rotate_left(30);
            b = a;
            a = temp;
        }
        h0 = h0.wrapping_add(a);
        h1 = h1.wrapping_add(b);
        h2 = h2.wrapping_add(c);
        h3 = h3.wrapping_add(d);
        h4 = h4.wrapping_add(e);
    }

    let mut out = [0_u8; 20];
    out[0..4].copy_from_slice(&h0.to_be_bytes());
    out[4..8].copy_from_slice(&h1.to_be_bytes());
    out[8..12].copy_from_slice(&h2.to_be_bytes());
    out[12..16].copy_from_slice(&h3.to_be_bytes());
    out[16..20].copy_from_slice(&h4.to_be_bytes());
    out
}

pub(crate) fn build_update_check_mpp_bytes(release_tag: &str) -> Result<Vec<u8>, String> {
    use std::io::{Cursor, Read, Write};

    if release_tag.len() > UPDATE_CHECK_TAG_MAX_VALUE
        || !release_tag
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'_'))
    {
        return Err(format!("Invalid update notifier tag: {}", release_tag));
    }

    let mut replacement = Vec::with_capacity(UPDATE_CHECK_TAG_PLACEHOLDER.len());
    replacement.extend_from_slice(UPDATE_CHECK_TAG_PREFIX);
    replacement.extend_from_slice(release_tag.as_bytes());
    while replacement.len() < UPDATE_CHECK_TAG_PLACEHOLDER.len() {
        replacement.push(b'~');
    }

    let cursor = Cursor::new(EMBEDDED_UPDATE_CHECK_MPP);
    let mut zin = zip::ZipArchive::new(cursor)
        .map_err(|e| format!("Invalid embedded update-check bundle: {}", e))?;
    let mut out_buf = Cursor::new(Vec::with_capacity(EMBEDDED_UPDATE_CHECK_MPP.len() + 256));
    {
        let mut zout = zip::ZipWriter::new(&mut out_buf);
        let mut replaced = false;
        for i in 0..zin.len() {
            let mut entry = zin
                .by_index(i)
                .map_err(|e| format!("Failed reading update-check entry: {}", e))?;
            let name = entry
                .name()
                .map_err(|e| format!("Invalid update-check entry name: {}", e))?
                .into_owned();
            let options = zip::write::SimpleFileOptions::default()
                .compression_method(zip::CompressionMethod::Deflated);
            if entry.is_dir() {
                zout.add_directory(name, options)
                    .map_err(|e| format!("Failed writing directory entry: {}", e))?;
                continue;
            }
            let mut data = Vec::with_capacity(entry.size() as usize);
            entry
                .read_to_end(&mut data)
                .map_err(|e| format!("Failed extracting {}: {}", name, e))?;
            if name == "extensions/jhc.mpe" {
                if data.len() < 32 || !data.starts_with(b"dex\n") {
                    return Err("Embedded extensions/jhc.mpe is not a valid DEX file".to_string());
                }
                let matches: Vec<usize> = data
                    .windows(UPDATE_CHECK_TAG_PLACEHOLDER.len())
                    .enumerate()
                    .filter_map(|(idx, w)| (w == UPDATE_CHECK_TAG_PLACEHOLDER).then_some(idx))
                    .collect();
                if matches.len() != 1 {
                    return Err(format!(
                        "Expected 1 release-tag slot in update-check DEX, found {}",
                        matches.len()
                    ));
                }
                let pos = matches[0];
                data[pos..pos + replacement.len()].copy_from_slice(&replacement);
                let sig = sha1_digest(&data[32..]);
                data[12..32].copy_from_slice(&sig);
                let csum = adler32(&data[12..]);
                data[8..12].copy_from_slice(&csum.to_le_bytes());
                replaced = true;
            }
            zout.start_file(name, options)
                .map_err(|e| format!("Failed writing update-check entry: {}", e))?;
            zout.write_all(&data)
                .map_err(|e| format!("Failed writing update-check payload: {}", e))?;
        }
        if !replaced {
            return Err("Missing extensions/jhc.mpe inside update-check.mpp".to_string());
        }
        zout.finish()
            .map_err(|e| format!("Failed finalizing update-check.mpp: {}", e))?;
    }
    Ok(out_buf.into_inner())
}

async fn prepare_update_check_addon(
    state: &AppState,
    req: &PatchRequest,
    build_dir: &Path,
) -> Result<(PathBuf, String), String> {
    let raw_tag = req
        .morphe_engine_options
        .as_ref()
        .and_then(|o| o.update_notifier_tag.as_deref());
    let release_tag = normalize_update_notifier_tag(&req.target_version, raw_tag);
    let mpp_bytes = build_update_check_mpp_bytes(&release_tag)?;
    let addon_path = build_dir.join("update-check.mpp");
    tokio::fs::write(&addon_path, mpp_bytes)
        .await
        .map_err(|e| format!("Failed to prepare GitHub Update Notification bundle: {}", e))?;
    validate_downloaded_patch_bundle(&addon_path).await?;
    state.log(format!(
        "🔔 Including GitHub Update Notifier (j-hc Update Check · tag {})",
        release_tag
    ));
    Ok((addon_path, release_tag))
}

#[derive(Debug, Deserialize, Serialize, Clone)]
pub struct PatchRequest {
    pub package_name: String,
    pub target_version: String,
    pub patch_source: String,
    pub patch_tag: String,
    #[serde(default)]
    pub bundle_format: Option<String>,
    #[serde(default)]
    pub reseam_public_key: Option<String>,
    #[serde(default)]
    pub patch_bundle_url: Option<String>,
    #[serde(default)]
    pub patch_bundle_size: Option<u64>,
    #[serde(default)]
    pub manifest_url: Option<String>,
    #[serde(default)]
    pub manifest_bytes: Option<u64>,
    #[serde(default)]
    pub patch_bundle_sha256: Option<String>,
    #[serde(default)]
    pub source_commit: Option<String>,
    #[serde(default)]
    pub manifest_sha256: Option<String>,
    #[serde(default)]
    pub is_root: bool,
    #[serde(default)]
    pub excluded_patches: Vec<String>,
    #[serde(default)]
    pub included_patches: Vec<String>,
    #[serde(default)]
    pub options: HashMap<String, serde_json::Value>,
    #[serde(default)]
    pub morphe_options: Option<Vec<crate::reseam_runner::ReseamOptionEntry>>,
    #[serde(default)]
    pub reseam_options: Vec<crate::reseam_runner::ReseamOptionEntry>,
    #[serde(default)]
    pub download_plan_id: Option<String>,
    #[serde(default)]
    pub workspace_location_id: Option<String>,
    #[serde(default)]
    pub output_location_id: Option<String>,
    #[serde(default)]
    pub morphe_engine_options: Option<MorpheEngineOptions>,
    #[serde(default)]
    pub input_apk_path: Option<String>,
    #[serde(default)]
    pub installed_apk_path: Option<String>,
    #[serde(default)]
    pub stock_mode: Option<String>,
    #[serde(default)]
    pub force_redownload_stock: bool,
    #[serde(skip)]
    pub prepared_workspace: Option<PathBuf>,
    #[serde(skip)]
    pub prepared_output: Option<PathBuf>,
}

impl PatchRequest {
    /// Stable fingerprint for all choices that can change the produced APK.
    /// The preflight plan binds to this so a reviewed plan cannot be reused
    /// after changing the mode, bundle, patch set, options, or input.
    pub(crate) fn configuration_fingerprint(&self) -> Result<String, String> {
        let options = self
            .options
            .iter()
            .collect::<std::collections::BTreeMap<_, _>>();
        let canonical = serde_json::json!({
            "packageName": self.package_name,
            "targetVersion": self.target_version,
            "patchSource": self.patch_source,
            "patchTag": self.patch_tag,
            "bundleFormat": self.bundle_format,
            "reseamPublicKey": self.reseam_public_key,
            "patchBundleUrl": self.patch_bundle_url,
            "patchBundleSha256": self.patch_bundle_sha256,
            "manifestUrl": self.manifest_url,
            "manifestSha256": self.manifest_sha256,
            "sourceCommit": self.source_commit,
            "isRoot": self.is_root,
            "includedPatches": self.included_patches,
            "excludedPatches": self.excluded_patches,
            "options": options,
            "morpheOptions": self.morphe_options,
            "reseamOptions": self.reseam_options,
            "morpheEngineOptions": self.morphe_engine_options,
            "inputApkPath": self.input_apk_path,
            "installedApkPath": self.installed_apk_path,
            "stockMode": self.stock_mode,
            "forceRedownloadStock": self.force_redownload_stock,
        });
        let bytes = serde_json::to_vec(&canonical).map_err(|e| e.to_string())?;
        let mut hasher = Sha256::new();
        hasher.update(bytes);
        let digest = hasher.finalize();
        Ok(digest.iter().map(|b| format!("{:02x}", b)).collect())
    }
}

pub(crate) fn app_alias_for_package(package_name: &str) -> String {
    let raw = match package_name {
        "com.google.android.youtube" => "YouTube",
        "com.google.android.apps.youtube.music" => "YouTubeMusic",
        "com.reddit.frontpage" => "Reddit",
        "com.twitter.android" => "Twitter",
        "com.zhiliaoapp.musically" | "com.ss.android.ugc.trill" => "TikTok",
        "com.instagram.android" => "Instagram",
        "com.spotify.music" => "Spotify",
        _ => package_name.split('.').last().unwrap_or("App"),
    };
    let clean: String = raw
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    if clean.is_empty() {
        "App".to_string()
    } else {
        clean
    }
}

pub(crate) fn output_file_name(app_alias: &str, target_version: &str, is_root: bool) -> String {
    if is_root {
        format!("{}-RVext-v{}-Root.apk", app_alias, target_version)
    } else {
        format!("{}-RVext-v{}-NonRoot.apk", app_alias, target_version)
    }
}

pub(crate) fn app_output_dir(output_root: &Path, package_name: &str) -> PathBuf {
    output_root.join(app_alias_for_package(package_name))
}

async fn move_file_safe(src: &Path, dst: &Path) -> Result<(), String> {
    if let Some(parent) = dst.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|e| format!("Failed to create folder {}: {}", parent.display(), e))?;
    }
    match tokio::fs::rename(src, dst).await {
        Ok(()) => Ok(()),
        Err(_) => {
            tokio::fs::copy(src, dst)
                .await
                .map_err(|e| format!("Failed to copy output to {}: {}", dst.display(), e))?;
            let _ = tokio::fs::remove_file(src).await;
            Ok(())
        }
    }
}

async fn write_patch_log_file(
    apk_path: &Path,
    req: &PatchRequest,
    identity: &crate::apk::ApkIdentity,
    is_reseam: bool,
    bundle_sha256: &str,
    output_sha256: &str,
    job_logs: &[String],
) -> Result<PathBuf, String> {
    let log_path = apk_path.with_extension("log");
    let mut text = String::new();
    text.push_str("=== RVext Patcher — Summary & Patch Log ===\n");
    text.push_str(&format!(
        "App             : {} -> {}\n",
        req.package_name, identity.package
    ));
    text.push_str(&format!("Version         : {}\n", req.target_version));
    text.push_str(&format!(
        "Mode            : {}\n",
        if req.is_root { "Root" } else { "Non-root" }
    ));
    text.push_str(&format!(
        "Engine          : {}\n",
        if is_reseam { "Reseam" } else { "Morphe" }
    ));
    text.push_str(&format!(
        "Patch Source    : {} ({})\n",
        req.patch_source, req.patch_tag
    ));
    text.push_str(&format!("SHA-256 Bundle  : {}\n", bundle_sha256));
    text.push_str(&format!("SHA-256 Output  : {}\n", output_sha256));
    text.push_str(&format!(
        "Enabled ({})    : {}\n",
        req.included_patches.len(),
        req.included_patches.join(", ")
    ));
    text.push_str(&format!(
        "Disabled ({})   : {}\n",
        req.excluded_patches.len(),
        req.excluded_patches.join(", ")
    ));
    text.push_str("\n=== Process Log ===\n");
    for line in job_logs {
        text.push_str(line);
        text.push('\n');
    }
    tokio::fs::write(&log_path, text.as_bytes())
        .await
        .map_err(|e| format!("Failed to write patch log {}: {}", log_path.display(), e))?;
    Ok(log_path)
}

fn validate_patched_identity(
    identity: &crate::apk::ApkIdentity,
    request: &PatchRequest,
) -> Result<(), String> {
    if identity.version != request.target_version {
        return Err(format!(
            "Patched APK version mismatch: expected {}, got {}",
            request.target_version, identity.version
        ));
    }
    if request.is_root && identity.package != request.package_name {
        return Err(format!(
            "Root mode must preserve the installed package {}; got {}",
            request.package_name, identity.package
        ));
    }
    if !request.is_root && identity.package == request.package_name {
        return Err(format!(
            "Non-root mode must use a separate package so it can coexist with {}; enable the source's package rename/GmsCore patch",
            request.package_name
        ));
    }
    Ok(())
}

struct PatchingGuard(AppState);

impl Drop for PatchingGuard {
    fn drop(&mut self) {
        self.0.set_patching(false);
    }
}

pub async fn execute_patch_job(state: AppState, req: PatchRequest) {
    state.set_patching(true);
    let _patching_guard = PatchingGuard(state.clone());
    state.clear_job_logs();
    {
        *state.last_build.write().await = Some(serde_json::json!({
            "status": "running",
            "package": req.package_name,
            "version": req.target_version,
            "path": "",
            "bytes": 0,
            "error": ""
        }));
    }
    let mode_label = if req.is_root { "Root" } else { "Non-root" };
    state.log(format!(
        "Starting patch for {} v{} ({}, source: {} {})",
        req.package_name, req.target_version, mode_label, req.patch_source, req.patch_tag
    ));

    if let Err(e) = run_pipeline(&state, &req).await {
        if e.starts_with("DEPENDENCY_ERROR|") {
            state.log(&e);
        }
        state.log(format!("✗ Patching failed with error: {}", e));
        if let Ok((ws_dir, _)) = resolve_request_locations(&state, &req).await {
            let logs_dir = ws_dir.join("logs");
            if tokio::fs::create_dir_all(&logs_dir).await.is_ok() {
                let alias = app_alias_for_package(&req.package_name);
                let fail_log = logs_dir.join(format!("last-failed-{}.log", alias));
                let body = state.snapshot_job_logs().join("\n");
                if tokio::fs::write(&fail_log, body.as_bytes()).await.is_ok() {
                    state.log(format!("FAILED_LOG_PATH|{}", fail_log.display()));
                }
            }
        }
        {
            *state.last_build.write().await = Some(serde_json::json!({
                "status": "failed",
                "package": req.package_name,
                "version": req.target_version,
                "path": "",
                "bytes": 0,
                "error": e
            }));
        }
    } else {
        state.log("✓ Patching process completed successfully!");
    }

    state.set_patching(false);
}

async fn run_pipeline(state: &AppState, req: &PatchRequest) -> Result<(), String> {
    let (workspace_root, output_root) = resolve_request_locations(state, req).await?;
    tokio::fs::create_dir_all(&workspace_root)
        .await
        .map_err(|e| format!("Failed to create workspace: {}", e))?;
    tokio::fs::create_dir_all(&output_root)
        .await
        .map_err(|e| format!("Failed to create output directory: {}", e))?;
    let build_dir = workspace_root.join("cache");
    tokio::fs::create_dir_all(&build_dir)
        .await
        .map_err(|e| crate::dependencies::error("storage", "storage_unwritable", e.to_string()))?;
    crate::dependencies::status(
        state,
        "apk",
        "checking",
        "Checking stock APK package name and version",
    );
    let custom_input = if req.stock_mode.as_deref() == Some("custom") {
        let path = req
            .input_apk_path
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty());
        if path.is_none() {
            return Err(crate::dependencies::error(
                "apk",
                "apk_unavailable",
                "Custom stock APK mode is selected, but no file has been chosen yet. Pick a clean stock APK file.",
            ));
        }
        path
    } else {
        None
    };
    let installed_input = if custom_input.is_none() {
        req.installed_apk_path
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
    } else {
        None
    };
    let stock_apk = crate::apk::locate_or_download_stock(
        state,
        &req.package_name,
        &req.target_version,
        &build_dir,
        custom_input,
        installed_input,
        req.force_redownload_stock && custom_input.is_none(),
    )
    .await
    .map_err(|e| {
        let manual_url =
            crate::apkmirror::apkmirror_release_url(&req.package_name, &req.target_version);
        crate::dependencies::apk_unavailable_error(e, &manual_url)
    })?;
    crate::dependencies::status(
        state,
        "apk",
        "ready",
        "Stock APK validated for selected package and version",
    );

    let bundle_url = req
        .patch_bundle_url
        .as_deref()
        .map(str::trim)
        .filter(|url| !url.is_empty())
        .ok_or_else(|| {
            "The selected release did not provide an explicit .mpp or .reseam bundle URL"
                .to_string()
        })?
        .to_string();
    validate_patch_bundle_url(&bundle_url)?;
    let is_reseam = crate::reseam_runner::uses_reseam(req, &bundle_url);

    let (morphe_runtime, reseam_bin) = if is_reseam {
        let bin = crate::reseam_runner::ensure_reseam_ready(state)
            .await
            .map_err(|e| crate::dependencies::error("cli", "cli_unavailable", e))?;
        (None, Some(bin))
    } else {
        crate::jre::ensure_jre_installed(state, None, Some(&workspace_root))
            .await
            .map_err(|e| crate::dependencies::error("java", "java_unavailable", e))?;
        let java_bin =
            get_java_binary_in(&state.modpath, Some(&workspace_root)).ok_or_else(|| {
                crate::dependencies::error(
                    "java",
                    "java_unavailable",
                    "Java runtime not found after preparation",
                )
            })?;
        let cli_jar = build_dir.join("morphe-cli.jar");
        crate::dependencies::ensure_cli(state, &java_bin, &cli_jar)
            .await
            .map_err(|e| crate::dependencies::error("cli", "cli_unavailable", e))?;
        (Some((java_bin, cli_jar)), None)
    };

    let is_local_bundle = crate::patcher_io::parse_local_bundle_id(&bundle_url).is_some();
    let bundle_filename = if is_reseam {
        "patches.reseam"
    } else {
        "patches.mpp"
    };
    let patch_bundle_path = if is_local_bundle {
        crate::patcher_io::local_bundle_path(&build_dir, &bundle_url)
            .map_err(|e| crate::dependencies::error("bundle", "bundle_unavailable", e))?
    } else {
        build_dir.join(bundle_filename)
    };
    state.log(format!(
        "📦 Resolving {} {} patch bundle for source '{}'...",
        if is_local_bundle { "local" } else { "remote" },
        if is_reseam { "Reseam" } else { "Morphe" },
        req.patch_source
    ));

    let bundle_hash_is_pinned = req
        .patch_bundle_sha256
        .as_deref()
        .is_some_and(|value| !value.trim().is_empty());
    if bundle_hash_is_pinned {
        state.log("  SHA-256 from the selected source will be checked before patching.");
    } else {
        state.log("⚠️ Selected source did not provide a SHA-256; origin cannot be cryptographically verified.");
    }

    if is_local_bundle {
        if !patch_bundle_path.is_file() {
            return Err(crate::dependencies::error(
                "bundle",
                "bundle_unavailable",
                "Local patch bundle file is missing. Re-pick the .mpp / .reseam file.",
            ));
        }
        let structure_res = if is_reseam {
            crate::reseam_runner::validate_reseam_bundle(
                reseam_bin.as_deref(),
                &patch_bundle_path,
                req.reseam_public_key.as_deref(),
            )
            .await
        } else {
            validate_downloaded_patch_bundle(&patch_bundle_path).await
        };
        if let Err(err) = structure_res {
            return Err(crate::dependencies::error("bundle", "bundle_unavailable", err));
        }
        if let Err(err) =
            verify_file_sha256(&patch_bundle_path, req.patch_bundle_sha256.as_deref()).await
        {
            return Err(crate::dependencies::error("bundle", "bundle_unavailable", err));
        }
    } else {
        let bundle_marker = build_dir.join(format!("{}.url", bundle_filename));
        let cached_url = tokio::fs::read_to_string(&bundle_marker)
            .await
            .unwrap_or_default();
        let cached_hash_valid =
            verify_file_sha256(&patch_bundle_path, req.patch_bundle_sha256.as_deref())
                .await
                .is_ok();
        let structure_valid = if is_reseam {
            crate::reseam_runner::validate_reseam_bundle(
                reseam_bin.as_deref(),
                &patch_bundle_path,
                req.reseam_public_key.as_deref(),
            )
            .await
            .is_ok()
        } else {
            validate_downloaded_patch_bundle(&patch_bundle_path)
                .await
                .is_ok()
        };
        let cache_valid = cached_url.trim() == bundle_url
            && patch_bundle_path.exists()
            && structure_valid
            && cached_hash_valid;

        if !cache_valid {
            let mut failure = String::new();
            for attempt in 0..2 {
                crate::dependencies::status(
                    state,
                    "bundle",
                    if attempt == 0 {
                        "downloading"
                    } else {
                        "retrying"
                    },
                    "Preparing selected patch bundle and verifying integrity",
                );
                let result = async {
                    download_file(
                        &state.client,
                        &bundle_url,
                        &patch_bundle_path,
                        state,
                        "bundle",
                    )
                    .await?;
                    if is_reseam {
                        crate::reseam_runner::validate_reseam_bundle(
                            reseam_bin.as_deref(),
                            &patch_bundle_path,
                            req.reseam_public_key.as_deref(),
                        )
                        .await?;
                    } else {
                        validate_downloaded_patch_bundle(&patch_bundle_path).await?;
                    }
                    verify_file_sha256(&patch_bundle_path, req.patch_bundle_sha256.as_deref()).await
                }
                .await;
                match result {
                    Ok(()) => {
                        failure.clear();
                        break;
                    }
                    Err(error) => failure = error,
                }
            }
            if !failure.is_empty() {
                return Err(crate::dependencies::error(
                    "bundle",
                    "bundle_unavailable",
                    failure,
                ));
            }
            tokio::fs::write(&bundle_marker, &bundle_url)
                .await
                .map_err(|e| {
                    crate::dependencies::error("bundle", "bundle_cache_failed", e.to_string())
                })?;
        }
    }
    crate::dependencies::status(
        state,
        "bundle",
        "ready",
        "Bundle downloaded and structure verified",
    );
    let actual_bundle_sha256 = sha256_file(&patch_bundle_path).await?;
    state.log(format!(
        "BUNDLE_PROVENANCE|{}|{}",
        actual_bundle_sha256, bundle_hash_is_pinned
    ));
    state.log(format!(
        "DEPENDENCIES_READY|APK, {}, and bundle structure verified",
        if is_reseam {
            "native Reseam engine"
        } else {
            "Java, Morphe engine"
        }
    ));

    let tmp_dir = build_dir.join("tmp");
    let _ = tokio::fs::create_dir_all(&tmp_dir).await;
    let app_alias = app_alias_for_package(&req.package_name);
    let final_name = output_file_name(&app_alias, &req.target_version, req.is_root);
    let app_out_dir = app_output_dir(&output_root, &req.package_name);
    tokio::fs::create_dir_all(&app_out_dir)
        .await
        .map_err(|e| format!("Failed to create app output folder: {}", e))?;
    let published_output = if req.is_root {
        state
            .modpath
            .join("app")
            .join(format!("{}Revanced.apk", app_alias))
    } else {
        app_out_dir.join(&final_name)
    };
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_nanos();
    let output_apk = tmp_dir.join(format!("{}.{}.building.apk", app_alias, nanos));
    if let Some(parent) = output_apk.parent() {
        let _ = tokio::fs::create_dir_all(parent).await;
    }

    let engine_result = if let Some(bin) = reseam_bin.as_deref() {
        let res = crate::reseam_runner::execute_reseam_patch(
            state,
            bin,
            req,
            &patch_bundle_path,
            &stock_apk,
            &output_apk,
            &workspace_root,
            &tmp_dir,
        )
        .await;
        if res.is_ok() && should_include_update_notifier(req, true) {
            apply_update_notifier_postpass(
                state,
                req,
                &workspace_root,
                &build_dir,
                &tmp_dir,
                &output_apk,
            )
            .await
        } else {
            res
        }
    } else if let Some((java_bin, cli_jar)) = morphe_runtime {
        execute_morphe_patch(
            state,
            &java_bin,
            &cli_jar,
            req,
            &patch_bundle_path,
            &stock_apk,
            &output_apk,
            &workspace_root,
            &tmp_dir,
        )
        .await
    } else {
        Err("No patch engine is ready to run".to_string())
    };
    if let Err(err) = engine_result {
        let _ = tokio::fs::remove_dir_all(&tmp_dir).await;
        return Err(err);
    }

    if should_hide_compat_dialog(req) {
        if let Err(err) = apply_hide_compat_dialog_postpass(
            state,
            req,
            &workspace_root,
            &tmp_dir,
            &output_apk,
        )
        .await
        {
            let _ = tokio::fs::remove_dir_all(&tmp_dir).await;
            return Err(err);
        }
    }

    let candidate = output_apk.clone();
    let identity = tokio::task::spawn_blocking(move || crate::apk::inspect_apk(&candidate))
        .await
        .map_err(|e| format!("Output validation did not complete: {}", e))?
        .map_err(|e| format!("Invalid patched APK: {}", e))?;
    if let Err(err) = validate_patched_identity(&identity, req) {
        let _ = tokio::fs::remove_dir_all(&tmp_dir).await;
        return Err(err);
    }
    move_file_safe(&output_apk, &published_output)
        .await
        .map_err(|e| format!("Validated output could not be saved: {}", e))?;
    if req.is_root {
        if let Some(app_dir) = published_output.parent() {
            crate::reseam_runner::ensure_app_owned_path(app_dir, &state.modpath, 0o755);
        }
        crate::reseam_runner::ensure_app_owned_path(&published_output, &state.modpath, 0o644);
    }
    let _ = tokio::fs::remove_dir_all(&tmp_dir).await;
    let output_apk = published_output;

    let output_sha256 = sha256_file(&output_apk).await?;
    let input_sha256 = sha256_file(&stock_apk).await?;
    if !req.stock_mode.as_deref().is_some_and(|m| m == "custom") {
        let pruned = crate::apk::prune_old_stock_apks(&build_dir, &req.package_name, &req.target_version).await;
        if pruned > 0 {
            state.log(format!("🧹 Pruned {} old cached stock APK file(s) for {}", pruned, req.package_name));
        }
    }
    let final_output = if req.is_root {
        let exported = app_out_dir.join(&final_name);
        tokio::fs::copy(&output_apk, &exported).await.map_err(|e| {
            format!(
                "Failed to copy root output to {}: {}",
                exported.display(),
                e
            )
        })?;
        (exported, output_sha256)
    } else {
        (output_apk, output_sha256)
    };

    let provenance = serde_json::json!({
        "schemaVersion": 1,
        "engine": if is_reseam { "reseam" } else { "morphe" },
        "packageName": req.package_name,
        "outputPackage": identity.package,
        "targetVersion": req.target_version,
        "mode": if req.is_root { "root" } else { "non-root" },
        "includeUpdateNotifier": should_include_update_notifier(req, is_reseam),
        "hideCompatDialog": should_hide_compat_dialog(req),
        "compatTargetSdk": should_hide_compat_dialog(req).then(|| resolve_compat_target_sdk(req)),
        "patchSource": req.patch_source,
        "patchTag": req.patch_tag,
        "patchBundleUrl": bundle_url,
        "patchBundleSha256": actual_bundle_sha256,
        "expectedPatchBundleSha256": req.patch_bundle_sha256,
        "bundleHashPinnedBySource": bundle_hash_is_pinned,
        "reseamPublicKey": req.reseam_public_key,
        "includedPatches": req.included_patches,
        "excludedPatches": req.excluded_patches,
        "inputApkSha256": input_sha256,
        "outputApk": final_output.0,
        "outputApkSha256": final_output.1,
        "generatedAtUnixSeconds": std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_secs()
    });
    let metadata_dir = workspace_root.join("metadata");
    let _ = tokio::fs::create_dir_all(&metadata_dir).await;
    let provenance_stem = final_output
        .0
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or(&app_alias);
    let provenance_path = metadata_dir.join(format!("{}.provenance.json", provenance_stem));
    if let Err(error) = tokio::fs::write(
        &provenance_path,
        serde_json::to_vec_pretty(&provenance).unwrap_or_default(),
    )
    .await
    {
        state.log(format!("⚠️ Provenance file was not written: {}", error));
    } else {
        state.log(format!("BUILD_PROVENANCE|{}", provenance_path.display()));
    }

    state.log(format!("✓ Output APK generated: {}", final_output.0.display()));
    let job_logs = state.snapshot_job_logs();
    match write_patch_log_file(
        &final_output.0,
        req,
        &identity,
        is_reseam,
        &actual_bundle_sha256,
        &final_output.1,
        &job_logs,
    )
    .await
    {
        Ok(log_path) => state.log(format!("📄 Patch log saved: {}", log_path.display())),
        Err(err) => state.log(format!("⚠️ {}", err)),
    }
    let out_bytes = tokio::fs::metadata(&final_output.0)
        .await
        .map(|m| m.len())
        .unwrap_or(0);
    state.log(format!(
        "OUTPUT_FILE|{}|{}|{}",
        final_output.0.display(),
        out_bytes,
        identity.package
    ));
    let final_output = (final_output.0, out_bytes);
    *state.last_build.write().await = Some(serde_json::json!({
        "status": "succeeded",
        "package": req.package_name,
        "output_package": identity.package,
        "version": req.target_version,
        "path": final_output.0.to_string_lossy().to_string(),
        "bytes": final_output.1,
        "error": ""
    }));
    Ok(())
}

fn format_morphe_option_arg(key: &str, value: &serde_json::Value) -> String {
    match value {
        serde_json::Value::Null => format!("-O{}", key),
        serde_json::Value::String(text) => format!("-O{}={}", key, text),
        serde_json::Value::Bool(boolean) => format!("-O{}={}", key, boolean),
        serde_json::Value::Number(number) => format!("-O{}={}", key, number),
        serde_json::Value::Array(items) => {
            let values = items
                .iter()
                .map(|item| match item {
                    serde_json::Value::String(text) => text.clone(),
                    other => other.to_string(),
                })
                .collect::<Vec<_>>()
                .join(",");
            format!("-O{}=[{}]", key, values)
        }
        serde_json::Value::Object(_) => format!("-O{}={}", key, value),
    }
}

pub(crate) fn build_morphe_patch_group_args(
    req: &PatchRequest,
    patch_mpp: &Path,
    addon_mpp: Option<&Path>,
    secondary_mpp: Option<&Path>,
) -> Vec<String> {
    let mut args = Vec::new();
    // Primary bundle group: keep all exclusions, -e flags, and per-patch -O options
    // bound strictly to patch_mpp. Empirically on Morphe Desktop v2.7+/v2.8+, each -O
    // flag binds to the preceding -e patch (even though picocli's usage string prints
    // [-O]... -e), so emit -e <patch> immediately followed by its scoped -O<k>=<v>.
    args.push("-p".to_string());
    args.push(patch_mpp.to_string_lossy().to_string());

    for exc in &req.excluded_patches {
        if !exc.trim().is_empty() {
            args.push("-d".to_string());
            args.push(exc.clone());
        }
    }

    if let Some(scoped_options) = req.morphe_options.as_deref() {
        for inc in &req.included_patches {
            if inc.trim().is_empty() {
                continue;
            }
            args.push("-e".to_string());
            args.push(inc.clone());
            let mut matched: Vec<_> = scoped_options
                .iter()
                .filter(|entry| entry.patch.eq_ignore_ascii_case(inc))
                .collect();
            matched.sort_by(|left, right| left.key.cmp(&right.key));
            for entry in matched {
                if !entry.key.trim().is_empty() {
                    args.push(format_morphe_option_arg(&entry.key, &entry.value));
                }
            }
        }
    } else {
        for inc in &req.included_patches {
            if !inc.trim().is_empty() {
                args.push("-e".to_string());
                args.push(inc.clone());
            }
        }
        let mut option_entries: Vec<_> = req.options.iter().collect();
        option_entries.sort_by(|(left, _), (right, _)| left.cmp(right));
        for (key, value) in option_entries {
            args.push(format_morphe_option_arg(key, value));
        }
    }

    if req.is_root {
        for r_name in ["GmsCore support", "MicroG support", "Spoof signature"] {
            if req
                .included_patches
                .iter()
                .chain(&req.excluded_patches)
                .any(|name| name == r_name)
            {
                args.push("-d".to_string());
                args.push(r_name.to_string());
            }
        }
    }

    // Separate group for the optional non-root GitHub Update Notifier add-on so
    // patch_mpp's -d/-e/-O flags never spill onto update-check.mpp.
    if let Some(addon_path) = addon_mpp {
        args.push("-p".to_string());
        args.push(addon_path.to_string_lossy().to_string());
        args.push("-e".to_string());
        args.push("j-hc Update Check".to_string());
    }

    if let Some(sec_path) = secondary_mpp {
        args.push("-p".to_string());
        args.push(sec_path.to_string_lossy().to_string());
    }

    args
}

async fn execute_morphe_patch(
    state: &AppState,
    java_bin: &Path,
    cli_jar: &Path,
    req: &PatchRequest,
    patch_mpp: &Path,
    stock_apk: &Path,
    output_apk: &Path,
    workspace_root: &Path,
    tmp_dir: &Path,
) -> Result<(), String> {
    let build_dir = workspace_root.join("cache");
    let engine_opts = req.morphe_engine_options.clone().unwrap_or_default();
    let mut args: Vec<String> = vec![
        format!("-Djava.io.tmpdir={}", tmp_dir.display()),
        "-jar".to_string(),
        cli_jar.to_string_lossy().to_string(),
        "patch".to_string(),
        "-t".to_string(),
        tmp_dir.to_string_lossy().to_string(),
    ];

    if engine_opts.force.unwrap_or(false) {
        args.push("-f".to_string());
    }
    if engine_opts.continue_on_error.unwrap_or(false) {
        args.push("--continue-on-error".to_string());
    }
    if engine_opts.disable_purge.unwrap_or(false) {
        args.push("--disable-purge".to_string());
    }
    let normalized_abis = crate::reseam_runner::normalize_target_abis(&engine_opts.strip_libs);
    if !normalized_abis.is_empty() {
        args.push(format!("--striplibs={}", normalized_abis.join(",")));
    }

    let include_update_addon = should_include_update_notifier(req, false);
    let addon_mpp_path = if include_update_addon {
        let (addon_path, _) = prepare_update_check_addon(state, req, &build_dir).await?;
        Some(addon_path)
    } else {
        None
    };

    let secondary_mpp_path = if let Some(sec_path) = &engine_opts.secondary_bundle_path {
        let trimmed = sec_path.trim();
        if !trimmed.is_empty() {
            let sec_file = PathBuf::from(trimmed);
            if sec_file.exists() {
                state.log(format!(
                    "📦 Added secondary patch bundle: {}",
                    sec_file.display()
                ));
                Some(sec_file)
            } else {
                state.log(format!("⚠️ Secondary patch bundle not found: {}", trimmed));
                None
            }
        } else {
            None
        }
    } else {
        None
    };

    let mut created_persistent_ks: Option<PathBuf> = None;
    if engine_opts.unsigned {
        args.push("--unsigned".to_string());
    } else {
        let keystore_mode = engine_opts.keystore_mode.as_deref().unwrap_or("persistent");
        if keystore_mode == "custom" {
            if let Some(custom_path) = &engine_opts.custom_keystore_path {
                let p = custom_path.trim();
                if !p.is_empty() {
                    if !Path::new(p).exists() {
                        return Err(format!("Custom keystore file not found: {}", p));
                    }
                    args.push(format!("--keystore={}", p));
                    if let Some(pass) = &engine_opts.keystore_password {
                        if !pass.is_empty() {
                            args.push(format!("--keystore-password={}", pass));
                        }
                    }
                    if let Some(alias) = &engine_opts.keystore_alias {
                        if !alias.is_empty() {
                            args.push(format!("--keystore-entry-alias={}", alias));
                        }
                    }
                    if let Some(epass) = &engine_opts.keystore_entry_password {
                        if !epass.is_empty() {
                            args.push(format!("--keystore-entry-password={}", epass));
                        }
                    }
                }
            }
        } else {
            let persistent_keystore = resolve_persistent_keystore(state, workspace_root).await;
            if persistent_keystore.exists() {
                args.push(format!("--keystore={}", persistent_keystore.display()));
            } else {
                created_persistent_ks = Some(persistent_keystore);
            }
        }

        if let Some(signer) = &engine_opts.signer_name {
            let s = signer.trim();
            if !s.is_empty() {
                args.push(format!("--signer={}", s));
            }
        }
    }

    args.push("-o".to_string());
    args.push(output_apk.to_string_lossy().to_string());

    args.extend(build_morphe_patch_group_args(
        req,
        patch_mpp,
        addon_mpp_path.as_deref(),
        secondary_mpp_path.as_deref(),
    ));

    args.push(stock_apk.to_string_lossy().to_string());

    state
        .log("PIPELINE_STAGE|patch|Applying selected patches using verified resources");
    state.log("⚡ Executing Morphe CLI patcher...");
    let mut child_cmd = crate::dependencies::java_command(java_bin);
    child_cmd
        .args(&args)
        .current_dir(tmp_dir)
        .env("TMPDIR", tmp_dir)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let mut child = child_cmd
        .spawn()
        .map_err(|e| format!("Failed to spawn Morphe CLI: {}", e))?;

    let stdout = child.stdout.take().ok_or("Failed to capture stdout")?;
    let stderr = child.stderr.take().ok_or("Failed to capture stderr")?;

    let state_out = state.clone();
    let stdout_task = tokio::spawn(async move {
        let mut reader = BufReader::new(stdout).lines();
        while let Ok(Some(line)) = reader.next_line().await {
            state_out.log(line);
        }
    });

    let state_err = state.clone();
    let stderr_task = tokio::spawn(async move {
        let mut reader = BufReader::new(stderr).lines();
        while let Ok(Some(line)) = reader.next_line().await {
            state_err.log(format!("⚠️ {}", line));
        }
    });

    let wait_res = tokio::time::timeout(std::time::Duration::from_secs(20 * 60), child.wait()).await;
    let status = match wait_res {
        Ok(res) => res.map_err(|e| format!("Process error: {}", e))?,
        Err(_) => {
            let _ = child.kill().await;
            let _ = stdout_task.await;
            let _ = stderr_task.await;
            return Err("Morphe CLI timed out after 20 minutes.".to_string());
        }
    };
    let _ = stdout_task.await;
    let _ = stderr_task.await;

    if !status.success() {
        return Err(format!("Morphe CLI exited with code: {:?}", status.code()));
    }
    if let Some(target_ks) = created_persistent_ks {
        let mut candidates = vec![
            output_apk.with_extension("keystore"),
            stock_apk.with_extension("keystore"),
            tmp_dir.join("morphe.keystore"),
            tmp_dir.join("morphe-data").join("morphe.keystore"),
            build_dir.join("morphe.keystore"),
        ];
        if let Some(cli_dir) = cli_jar.parent() {
            candidates.push(cli_dir.join("morphe-data").join("morphe.keystore"));
        }
        candidates.push(state.modpath.join("morphe-data").join("morphe.keystore"));
        for generated in candidates {
            if generated.is_file() {
                if let Some(parent) = target_ks.parent() {
                    let _ = tokio::fs::create_dir_all(parent).await;
                }
                if tokio::fs::copy(&generated, &target_ks).await.is_ok() {
                    if let Some(parent) = target_ks.parent() {
                        crate::reseam_runner::ensure_app_owned_path(parent, &state.modpath, 0o700);
                    }
                    crate::reseam_runner::ensure_app_owned_path(&target_ks, &state.modpath, 0o600);
                    let _ = tokio::fs::remove_file(&generated).await;
                    state.log(format!(
                        "🔑 Saved new persistent keystore to {}",
                        target_ks.display()
                    ));
                    break;
                }
            }
        }
    }
    Ok(())
}

async fn apply_update_notifier_postpass(
    state: &AppState,
    req: &PatchRequest,
    workspace_root: &Path,
    build_dir: &Path,
    tmp_dir: &Path,
    target_apk: &Path,
) -> Result<(), String> {
    state.log("🔔 Applying GitHub Update Notifier post-pass via Morphe CLI...");
    crate::jre::ensure_jre_installed(state, None, Some(workspace_root))
        .await
        .map_err(|e| crate::dependencies::error("java", "java_unavailable", e))?;
    let java_bin = get_java_binary_in(&state.modpath, Some(workspace_root)).ok_or_else(|| {
        crate::dependencies::error(
            "java",
            "java_unavailable",
            "Java runtime not found for GitHub Update Notifier post-pass",
        )
    })?;
    let cli_jar = build_dir.join("morphe-cli.jar");
    crate::dependencies::ensure_cli(state, &java_bin, &cli_jar)
        .await
        .map_err(|e| crate::dependencies::error("cli", "cli_unavailable", e))?;

    let (addon_path, _) = prepare_update_check_addon(state, req, build_dir).await?;
    let uc_work = tmp_dir.join("uc-work");
    let uc_out = tmp_dir.join("uc-out.apk");
    let _ = tokio::fs::create_dir_all(&uc_work).await;
    let engine_opts = req.morphe_engine_options.clone().unwrap_or_default();

    let mut args = vec![
        format!("-Djava.io.tmpdir={}", uc_work.display()),
        "-jar".to_string(),
        cli_jar.to_string_lossy().to_string(),
        "patch".to_string(),
        "--exclusive".to_string(),
        "-f".to_string(),
        "-t".to_string(),
        uc_work.to_string_lossy().to_string(),
    ];
    if engine_opts.unsigned {
        args.push("--unsigned".to_string());
    } else {
        let keystore_mode = engine_opts.keystore_mode.as_deref().unwrap_or("persistent");
        if keystore_mode == "custom" {
            if let Some(custom_path) = &engine_opts.custom_keystore_path {
                let p = custom_path.trim();
                if !p.is_empty() {
                    if !Path::new(p).exists() {
                        return Err(format!("Custom keystore file not found: {}", p));
                    }
                    args.push(format!("--keystore={}", p));
                    if let Some(pass) = &engine_opts.keystore_password {
                        if !pass.is_empty() {
                            args.push(format!("--keystore-password={}", pass));
                        }
                    }
                    if let Some(alias) = &engine_opts.keystore_alias {
                        if !alias.is_empty() {
                            args.push(format!("--keystore-entry-alias={}", alias));
                        }
                    }
                    if let Some(epass) = &engine_opts.keystore_entry_password {
                        if !epass.is_empty() {
                            args.push(format!("--keystore-entry-password={}", epass));
                        }
                    }
                }
            }
        } else {
            let persistent_keystore = resolve_persistent_keystore(state, workspace_root).await;
            if persistent_keystore.exists() {
                args.push(format!("--keystore={}", persistent_keystore.display()));
            }
        }
        if let Some(signer) = &engine_opts.signer_name {
            let s = signer.trim();
            if !s.is_empty() {
                args.push(format!("--signer={}", s));
            }
        }
    }

    args.push("-o".to_string());
    args.push(uc_out.to_string_lossy().to_string());
    args.push("-p".to_string());
    args.push(addon_path.to_string_lossy().to_string());
    args.push("-e".to_string());
    args.push("j-hc Update Check".to_string());
    args.push(target_apk.to_string_lossy().to_string());

    let mut child = crate::dependencies::java_command(&java_bin)
        .args(&args)
        .current_dir(&uc_work)
        .env("TMPDIR", &uc_work)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed to spawn update notifier post-pass: {}", e))?;

    let stdout = child.stdout.take().ok_or("Failed to capture stdout")?;
    let stderr = child.stderr.take().ok_or("Failed to capture stderr")?;
    let state_out = state.clone();
    let stdout_task = tokio::spawn(async move {
        let mut reader = BufReader::new(stdout).lines();
        while let Ok(Some(line)) = reader.next_line().await {
            state_out.log(line);
        }
    });
    let state_err = state.clone();
    let stderr_task = tokio::spawn(async move {
        let mut reader = BufReader::new(stderr).lines();
        while let Ok(Some(line)) = reader.next_line().await {
            state_err.log(format!("⚠️ {}", line));
        }
    });

    let wait_res = tokio::time::timeout(std::time::Duration::from_secs(5 * 60), child.wait()).await;
    let status = match wait_res {
        Ok(res) => res.map_err(|e| format!("Update notifier post-pass error: {}", e))?,
        Err(_) => {
            let _ = child.kill().await;
            let _ = stdout_task.await;
            let _ = stderr_task.await;
            return Err("GitHub Update Notifier post-pass timed out after 5 minutes.".to_string());
        }
    };
    let _ = stdout_task.await;
    let _ = stderr_task.await;

    if !status.success() {
        return Err(format!(
            "GitHub Update Notifier post-pass exited with code: {:?}",
            status.code()
        ));
    }
    if !uc_out.is_file() {
        return Err("GitHub Update Notifier post-pass did not produce an APK.".to_string());
    }
    move_file_safe(&uc_out, target_apk)
        .await
        .map_err(|e| format!("Failed to finalize APK with Update Notifier: {}", e))?;
    let _ = tokio::fs::remove_dir_all(&uc_work).await;
    Ok(())
}

async fn apply_hide_compat_dialog_postpass(
    state: &AppState,
    req: &PatchRequest,
    workspace_root: &Path,
    tmp_dir: &Path,
    target_apk: &Path,
) -> Result<(), String> {
    let cap_sdk = resolve_compat_target_sdk(req);
    state.log(format!(
        "🛡️ Applying compatibility dialog patch (capping manifest SDK to API {})...",
        cap_sdk
    ));
    let src_apk = target_apk.to_path_buf();
    let patched_apk = tmp_dir.join("compat-sdk-patched.apk");
    let patched_clone = patched_apk.clone();
    let change = tokio::task::spawn_blocking(move || -> Result<crate::axml_compat::ManifestSdkChange, String> {
        let manifest = crate::axml_compat::read_apk_manifest(&src_apk)?;
        let (new_manifest, change) = crate::axml_compat::cap_android_manifest_sdk(&manifest, cap_sdk)?;
        if !change.modified {
            return Ok(change);
        }
        crate::axml_compat::rewrite_apk_manifest_preserving_alignment(
            &src_apk,
            &patched_clone,
            &new_manifest,
        )?;
        Ok(change)
    })
    .await
    .map_err(|e| format!("Compatibility dialog patch task failed: {}", e))??;

    if !change.modified {
        state.log(format!(
            "ℹ️ Compatibility dialog patch: manifest SDK already <= API {}; APK unchanged.",
            change.effective_cap
        ));
        return Ok(());
    }

    let is_unsigned = req
        .morphe_engine_options
        .as_ref()
        .is_some_and(|o| o.unsigned || o.keystore_mode.as_deref() == Some("unsigned"));
    if !is_unsigned {
        crate::reseam_runner::resign_apk_via_android_host(state, req, workspace_root, &patched_apk)
            .await?;
    }

    move_file_safe(&patched_apk, target_apk)
        .await
        .map_err(|e| format!("Failed to finalize compatibility-patched APK: {}", e))?;
    state.log(format!(
        "✓ Compatibility dialog patch applied (targetSdk {:?} -> {:?}, compileSdk {:?} -> {:?}, codename_rel={}).",
        change.original_target_sdk,
        change.new_target_sdk,
        change.original_compile_sdk,
        change.new_compile_sdk,
        change.codename_updated
    ));
    Ok(())
}

async fn resolve_request_locations(
    state: &AppState,
    req: &PatchRequest,
) -> Result<(PathBuf, PathBuf), String> {
    if let (Some(workspace), Some(output)) = (&req.prepared_workspace, &req.prepared_output) {
        return Ok((workspace.clone(), output.clone()));
    }
    let config_path = state.modpath.join("config").join("storage.json");
    if let Ok(bytes) = tokio::fs::read(&config_path).await {
        if let Ok(value) = serde_json::from_slice::<serde_json::Value>(&bytes) {
            let workspace = value
                .get("workspacePath")
                .and_then(|v| v.as_str())
                .map(PathBuf::from);
            let output = value
                .get("outputPath")
                .and_then(|v| v.as_str())
                .map(PathBuf::from);
            if let (Some(w), Some(o)) = (workspace, output) {
                return Ok((w, o));
            }
        }
    }
    let (default_w, default_o) = crate::api::storage::storage_defaults(state);
    Ok((default_w, default_o))
}


pub(crate) use crate::patcher_io::*;

pub(crate) async fn resolve_existing_or_imported_morphe_keystore(
    state: &AppState,
    workspace_root: &Path,
) -> Option<PathBuf> {
    let private_dir = state.modpath.join("keystore");
    let private_ks = private_dir.join("morphe.keystore");
    if private_ks.exists() {
        crate::reseam_runner::ensure_app_owned_path(&private_dir, &state.modpath, 0o700);
        crate::reseam_runner::ensure_app_owned_path(&private_ks, &state.modpath, 0o600);
        state.log(format!(
            "🔑 Using private app Keystore: {}",
            private_ks.display()
        ));
        return Some(private_ks);
    }

    let legacy_sources = [
        (
            workspace_root.join("keystore").join("morphe.keystore"),
            "Workspace",
        ),
        (
            PathBuf::from("/sdcard/RVX-Patcher/keystore/morphe.keystore"),
            "RVX-Patcher",
        ),
        (
            PathBuf::from("/sdcard/Revancify-Xisr/morphe.keystore"),
            "Revancify-Xisr",
        ),
    ];
    for (legacy_ks, label) in legacy_sources {
        if legacy_ks.exists() {
            if tokio::fs::create_dir_all(&private_dir).await.is_ok()
                && tokio::fs::copy(&legacy_ks, &private_ks).await.is_ok()
            {
                crate::reseam_runner::ensure_app_owned_path(&private_dir, &state.modpath, 0o700);
                crate::reseam_runner::ensure_app_owned_path(&private_ks, &state.modpath, 0o600);
                state.log(format!(
                    "🔑 Migrated Keystore from {} into private app storage: {}",
                    label,
                    private_ks.display()
                ));
                return Some(private_ks);
            }
            state.log(format!(
                "🔑 Using {} Keystore directly: {}",
                label,
                legacy_ks.display()
            ));
            return Some(legacy_ks);
        }
    }

    None
}

async fn resolve_persistent_keystore(state: &AppState, workspace_root: &Path) -> PathBuf {
    if let Some(shared) = resolve_existing_or_imported_morphe_keystore(state, workspace_root).await {
        return shared;
    }

    let private_dir = state.modpath.join("keystore");
    if tokio::fs::create_dir_all(&private_dir).await.is_ok() {
        crate::reseam_runner::ensure_app_owned_path(&private_dir, &state.modpath, 0o700);
        let ks = private_dir.join("morphe.keystore");
        state.log(format!(
            "🔑 Target persistent private Keystore: {}",
            ks.display()
        ));
        return ks;
    }

    let local_ks = workspace_root.join("cache").join("morphe.keystore");
    state.log(format!(
        "🔑 Using local persistent Keystore: {}",
        local_ks.display()
    ));
    local_ks
}

#[cfg(test)]
mod config_fingerprint_tests {
    use super::{output_file_name, validate_patched_identity, validate_sha256, PatchRequest};
    use serde_json::json;

    fn request() -> PatchRequest {
        serde_json::from_value(json!({
            "package_name": "com.google.android.youtube",
            "target_version": "21.13.164",
            "patch_source": "anddea",
            "patch_tag": "v4.4.0-dev.3",
            "patch_bundle_url": "https://example.invalid/patches.mpp",
            "patch_bundle_sha256": "a".repeat(64),
            "is_root": true,
            "included_patches": ["Disable ads", "Theme"],
            "options": {"Theme:color": "dark"},
            "input_apk_path": "/tmp/youtube.apk"
        }))
        .unwrap()
    }

    #[test]
    fn fingerprint_is_stable_for_same_configuration() {
        let first = request();
        let second = request();
        assert_eq!(
            first.configuration_fingerprint().unwrap(),
            second.configuration_fingerprint().unwrap()
        );
    }

    #[test]
    fn fingerprint_changes_when_mode_patch_or_bundle_hash_changes() {
        let original = request().configuration_fingerprint().unwrap();
        let mut changed = request();
        changed.is_root = false;
        assert_ne!(original, changed.configuration_fingerprint().unwrap());

        let mut changed = request();
        changed.included_patches.push("Another patch".into());
        assert_ne!(original, changed.configuration_fingerprint().unwrap());

        let mut changed = request();
        changed.patch_bundle_sha256 = Some("b".repeat(64));
        assert_ne!(original, changed.configuration_fingerprint().unwrap());
    }

    #[test]
    fn sha256_metadata_must_be_a_64_character_hex_digest() {
        assert!(validate_sha256(&"a".repeat(64)).is_ok());
        assert!(validate_sha256("abc").is_err());
        assert!(validate_sha256(&"g".repeat(64)).is_err());
    }

    #[test]
    fn root_and_non_root_outputs_have_distinct_names() {
        assert_eq!(
            output_file_name("YouTube", "21.13.164", true),
            "YouTube-RVext-v21.13.164-Root.apk"
        );
        assert_eq!(
            output_file_name("YouTube", "21.13.164", false),
            "YouTube-RVext-v21.13.164-NonRoot.apk"
        );
        assert_eq!(
            super::app_output_dir(
                std::path::Path::new("/sdcard/Rvext/Output"),
                "com.google.android.youtube"
            ),
            std::path::PathBuf::from("/sdcard/Rvext/Output/YouTube")
        );
    }

    #[test]
    fn root_preserves_package_and_non_root_requires_a_separate_package() {
        let mut request = request();
        let root_identity = crate::apk::ApkIdentity {
            package: request.package_name.clone(),
            version: request.target_version.clone(),
        };
        assert!(validate_patched_identity(&root_identity, &request).is_ok());

        request.is_root = false;
        assert!(validate_patched_identity(&root_identity, &request).is_err());
        let nonroot_identity = crate::apk::ApkIdentity {
            package: "anddea.youtube".into(),
            version: request.target_version.clone(),
        };
        assert!(validate_patched_identity(&nonroot_identity, &request).is_ok());
    }

    #[test]
    fn morphe_args_scope_options_after_patch_and_isolate_addon_bundle() {
        let mut req = request();
        req.is_root = false;
        req.included_patches = vec!["Custom branding".into(), "Theme".into()];
        req.excluded_patches = vec!["Unused patch".into()];
        req.morphe_options = Some(vec![
            crate::reseam_runner::ReseamOptionEntry {
                patch: "Custom branding".into(),
                key: "appName".into(),
                value: serde_json::json!("X RVext"),
            },
            crate::reseam_runner::ReseamOptionEntry {
                patch: "Theme".into(),
                key: "darkColor".into(),
                value: serde_json::json!("#000000"),
            },
        ]);
        let args = super::build_morphe_patch_group_args(
            &req,
            std::path::Path::new("/ws/patches.mpp"),
            Some(std::path::Path::new("/ws/update-check.mpp")),
            None,
        );
        assert_eq!(
            args,
            vec![
                "-p",
                "/ws/patches.mpp",
                "-d",
                "Unused patch",
                "-e",
                "Custom branding",
                "-OappName=X RVext",
                "-e",
                "Theme",
                "-OdarkColor=#000000",
                "-p",
                "/ws/update-check.mpp",
                "-e",
                "j-hc Update Check",
            ]
        );
    }

    #[test]
    fn sha1_matches_fips_vectors() {
        let hex = |bytes: [u8; 20]| bytes.iter().map(|b| format!("{:02x}", b)).collect::<String>();
        assert_eq!(
            hex(super::sha1_digest(b"")),
            "da39a3ee5e6b4b0d3255bfef95601890afd80709"
        );
        assert_eq!(
            hex(super::sha1_digest(b"abc")),
            "a9993e364706816aba3e25717850c26c9cd0d89d"
        );
    }

    #[test]
    fn update_notifier_works_for_both_engines_nonroot_only_and_patches_dex_tag() {
        let mut req = request();
        req.is_root = false;
        req.morphe_engine_options = Some(super::MorpheEngineOptions {
            include_update_notifier: true,
            update_notifier_tag: Some("R1".into()),
            ..Default::default()
        });
        assert!(super::should_include_update_notifier(&req, false));
        assert!(super::should_include_update_notifier(&req, true));

        req.is_root = true;
        assert!(!super::should_include_update_notifier(&req, false));
        assert!(!super::should_include_update_notifier(&req, true));

        assert_eq!(
            super::normalize_update_notifier_tag("21.45.90", None),
            "v21.45.90"
        );
        assert_eq!(
            super::normalize_update_notifier_tag("21.45.90", Some("R1")),
            "v21.45.90-R1"
        );
        assert_eq!(
            super::normalize_update_notifier_tag("21.45.90", Some("-r2")),
            "v21.45.90-R2"
        );
        assert_eq!(
            super::normalize_update_notifier_tag("21.45.90", Some("v21.45.90-R5")),
            "v21.45.90-R5"
        );

        let patched = super::build_update_check_mpp_bytes("v21.45.90-R1").expect("patch mpp");
        let mut zip = zip::ZipArchive::new(std::io::Cursor::new(patched)).unwrap();
        let mut dex = Vec::new();
        std::io::Read::read_to_end(&mut zip.by_name("extensions/jhc.mpe").unwrap(), &mut dex)
            .unwrap();
        assert!(dex
            .windows(32)
            .any(|w| w == b"__RVXTAG:v21.45.90-R1~~~~~~~~~~~"));
        assert!(!dex
            .windows(32)
            .any(|w| w == super::UPDATE_CHECK_TAG_PLACEHOLDER));
        assert_eq!(&dex[12..32], &super::sha1_digest(&dex[32..]));
        assert_eq!(
            u32::from_le_bytes([dex[8], dex[9], dex[10], dex[11]]),
            super::adler32(&dex[12..])
        );
    }

    #[test]
    fn hide_compat_dialog_defaults_off_and_clamps_sdk() {
        let mut req = request();
        assert!(!super::should_hide_compat_dialog(&req));
        assert_eq!(super::resolve_compat_target_sdk(&req), 34);

        req.morphe_engine_options = Some(super::MorpheEngineOptions {
            hide_compat_dialog: true,
            compat_target_sdk: Some(40),
            ..Default::default()
        });
        assert!(super::should_hide_compat_dialog(&req));
        assert_eq!(super::resolve_compat_target_sdk(&req), 36);

        req.morphe_engine_options.as_mut().unwrap().compat_target_sdk = Some(20);
        assert_eq!(super::resolve_compat_target_sdk(&req), 26);

        req.morphe_engine_options.as_mut().unwrap().compat_target_sdk = Some(34);
        assert_eq!(super::resolve_compat_target_sdk(&req), 34);
    }
}
