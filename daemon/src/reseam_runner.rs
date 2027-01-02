use crate::dependencies::{android_exec_command, last_verified, remember, status};
use crate::patcher::{validate_sha256, PatchRequest};
use crate::state::AppState;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, BufReader};

#[derive(Debug, Deserialize, Serialize, Clone, PartialEq)]
pub struct ReseamOptionEntry {
    pub patch: String,
    pub key: String,
    pub value: serde_json::Value,
}

pub(crate) fn is_reseam_bundle_url(url: &str) -> bool {
    let normalized = url.trim().to_ascii_lowercase();
    let path = normalized.split(['?', '#']).next().unwrap_or_default();
    path.ends_with(".reseam")
}

pub(crate) fn uses_reseam(req: &PatchRequest, bundle_url: &str) -> bool {
    req.bundle_format
        .as_deref()
        .is_some_and(|fmt| fmt.trim().eq_ignore_ascii_case("reseam"))
        || is_reseam_bundle_url(bundle_url)
}

pub(crate) fn resolve_reseam_binary(state: &AppState) -> Option<PathBuf> {
    if let Some(native_dir) = std::env::var_os("RVX_NATIVE_LIBDIR") {
        let candidate = PathBuf::from(native_dir).join("libreseam.so");
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    let bin_name = if cfg!(windows) {
        "reseam.exe"
    } else {
        "reseam"
    };
    let local_bin = state.modpath.join("bin").join(bin_name);
    if local_bin.is_file() {
        return Some(local_bin);
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            for candidate in ["libreseam.so", bin_name] {
                let p = dir.join(candidate);
                if p.is_file() {
                    return Some(p);
                }
            }
        }
    }
    #[cfg(not(target_os = "android"))]
    if let Ok(out) = std::process::Command::new(if cfg!(windows) { "where" } else { "which" })
        .arg("reseam")
        .output()
    {
        if out.status.success() {
            let line = String::from_utf8_lossy(&out.stdout)
                .lines()
                .next()
                .unwrap_or("")
                .trim()
                .to_string();
            if !line.is_empty() {
                return Some(PathBuf::from(line));
            }
        }
    }
    None
}

pub(crate) fn reseam_command(binary: &Path) -> tokio::process::Command {
    #[allow(unused_mut)]
    let mut cmd = android_exec_command(binary);
    cmd.env("NO_COLOR", "1");
    #[cfg(unix)]
    if let Some(native) = std::env::var_os("RVX_NATIVE_LIBDIR") {
        let mut libs = vec![PathBuf::from(native)];
        if let Some(existing) = std::env::var_os("LD_LIBRARY_PATH") {
            libs.extend(std::env::split_paths(&existing));
        }
        if let Ok(joined) = std::env::join_paths(libs) {
            cmd.env("LD_LIBRARY_PATH", joined);
        }
    }
    cmd
}

pub(crate) async fn probe_reseam(binary: &Path) -> Result<(), String> {
    if last_verified("reseam", binary) {
        return Ok(());
    }
    let output = tokio::time::timeout(
        Duration::from_secs(10),
        reseam_command(binary)
            .arg("--version")
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .output(),
    )
    .await
    .map_err(|_| "Reseam engine check timed out".to_string())?
    .map_err(|e| format!("Failed to run Reseam engine: {}", e))?;
    let valid = output.status.success();
    remember("reseam", binary, valid);
    if valid {
        Ok(())
    } else {
        Err(format!(
            "Reseam engine dry run failed: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        ))
    }
}

pub(crate) async fn ensure_reseam_ready(state: &AppState) -> Result<PathBuf, String> {
    status(
        state,
        "cli",
        "checking",
        "Verifying native Reseam engine binary",
    );
    let binary = resolve_reseam_binary(state).ok_or_else(|| {
        "Native Reseam binary (libreseam.so) not found on device".to_string()
    })?;
    probe_reseam(&binary).await?;
    status(
        state,
        "cli",
        "ready",
        "Reseam engine verified and ready",
    );
    Ok(binary)
}

pub(crate) async fn validate_reseam_bundle(
    reseam_bin: Option<&Path>,
    path: &Path,
    trust_key: Option<&str>,
) -> Result<(), String> {
    let meta = tokio::fs::metadata(path)
        .await
        .map_err(|e| format!("Unable to read .reseam bundle: {}", e))?;
    if !meta.is_file() || meta.len() < 16 {
        return Err("The .reseam bundle file is empty or corrupted".into());
    }
    if let Some(key) = trust_key.map(str::trim).filter(|v| !v.is_empty()) {
        validate_sha256(key)
            .map_err(|_| "Reseam public key must be 64 hexadecimal characters".to_string())?;
    }
    if reseam_bin.is_none() {
        let mut header = [0u8; 4];
        let mut f = std::fs::File::open(path)
            .map_err(|e| format!("Unable to read .reseam bundle: {}", e))?;
        use std::io::Read;
        f.read_exact(&mut header)
            .map_err(|_| "The .reseam bundle file is truncated or corrupted".to_string())?;
        if header != [0x50, 0x4b, 0x03, 0x04] {
            return Err("Invalid .reseam bundle format (missing archive header)".to_string());
        }
    }
    if let Some(bin) = reseam_bin {
        let mut cmd = reseam_command(bin);
        cmd.arg("bundle").arg("list").arg("--json").arg(path);
        if let Some(key) = trust_key.map(str::trim).filter(|v| !v.is_empty()) {
            cmd.arg("--trust").arg(key);
        }
        let output = tokio::time::timeout(
            Duration::from_secs(20),
            cmd.stdout(Stdio::piped()).stderr(Stdio::piped()).output(),
        )
        .await
        .map_err(|_| ".reseam bundle metadata inspection timed out".to_string())?
        .map_err(|e| format!("Failed to inspect Reseam bundle: {}", e))?;
        if !output.status.success() {
            return Err(format!(
                "Invalid .reseam bundle: {}",
                String::from_utf8_lossy(&output.stderr).trim()
            ));
        }
        if let Ok(json) = serde_json::from_slice::<serde_json::Value>(&output.stdout) {
            if let Some(problem) = json
                .get("bundles")
                .and_then(|v| v.as_array())
                .and_then(|arr| arr.first())
                .and_then(|b| b.get("problem"))
                .and_then(|p| p.as_str())
            {
                return Err(format!("Invalid .reseam bundle: {}", problem));
            }
        }
    }
    Ok(())
}

pub(crate) async fn resolve_persistent_reseam_identity(
    state: &AppState,
    workspace_root: &Path,
) -> (PathBuf, PathBuf) {
    let private_dir = state.modpath.join("keystore");
    if tokio::fs::create_dir_all(&private_dir).await.is_ok() {
        ensure_private_file_for_app(&private_dir, &state.modpath);
        let pk8 = private_dir.join("reseam.pk8");
        let der = private_dir.join("reseam.der");
        if !pk8.is_file() || !der.is_file() {
            for legacy_dir in [
                workspace_root.join("keystore"),
                PathBuf::from("/sdcard/RVX-Patcher/keystore"),
            ] {
                let legacy_pk8 = legacy_dir.join("reseam.pk8");
                let legacy_der = legacy_dir.join("reseam.der");
                if legacy_pk8.is_file() && legacy_der.is_file() {
                    let _ = tokio::fs::copy(&legacy_pk8, &pk8).await;
                    let _ = tokio::fs::copy(&legacy_der, &der).await;
                    break;
                }
            }
        }
        if pk8.is_file() {
            ensure_private_file_for_app(&pk8, &state.modpath);
        }
        if der.is_file() {
            ensure_private_file_for_app(&der, &state.modpath);
        }
        state.log(format!(
            "🔑 Using private Reseam signing identity: {}",
            private_dir.display()
        ));
        return (pk8, der);
    }
    let cache_dir = workspace_root.join("cache");
    let pk8 = cache_dir.join("reseam.pk8");
    let der = cache_dir.join("reseam.der");
    state.log(format!(
        "🔑 Using local Reseam signing identity: {}",
        cache_dir.display()
    ));
    (pk8, der)
}

fn push_reseam_option(args: &mut Vec<String>, patch: &str, key: &str, value: &serde_json::Value) {
    let patch = patch.trim();
    let key = key.trim();
    if patch.is_empty() || key.is_empty() {
        return;
    }
    match value {
        serde_json::Value::Null => {}
        serde_json::Value::Array(items) => {
            for item in items {
                let text = match item {
                    serde_json::Value::String(s) => s.clone(),
                    other => other.to_string(),
                };
                args.push("--option".to_string());
                args.push(format!("{}.{}={}", patch, key, text));
            }
        }
        serde_json::Value::String(s) => {
            args.push("--option".to_string());
            args.push(format!("{}.{}={}", patch, key, s));
        }
        serde_json::Value::Bool(b) => {
            args.push("--option".to_string());
            args.push(format!("{}.{}={}", patch, key, b));
        }
        serde_json::Value::Number(n) => {
            args.push("--option".to_string());
            args.push(format!("{}.{}={}", patch, key, n));
        }
        serde_json::Value::Object(_) => {
            args.push("--option".to_string());
            args.push(format!("{}.{}={}", patch, key, value));
        }
    }
}

pub(crate) fn normalize_target_abis(raw: &[String]) -> Vec<String> {
    const ALL_STANDARD_ABIS: [&str; 4] = ["arm64-v8a", "armeabi-v7a", "x86_64", "x86"];
    let cleaned: Vec<String> = raw
        .iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();
    if cleaned.is_empty()
        || ALL_STANDARD_ABIS
            .iter()
            .all(|std_abi| cleaned.iter().any(|c| c == std_abi))
    {
        Vec::new()
    } else {
        cleaned
    }
}

pub(crate) fn build_reseam_patch_args(
    req: &PatchRequest,
    bundle_path: &Path,
    stock_apk: &Path,
    output_apk: &Path,
    persistent_identity: Option<(&Path, &Path)>,
) -> (Vec<String>, Option<String>) {
    build_reseam_patch_args_ext(
        req,
        bundle_path,
        stock_apk,
        &[],
        output_apk,
        persistent_identity,
        None,
    )
}

pub(crate) fn build_reseam_patch_args_ext(
    req: &PatchRequest,
    bundle_path: &Path,
    stock_apk: &Path,
    split_paths: &[String],
    output_apk: &Path,
    persistent_identity: Option<(&Path, &Path)>,
    shared_keystore: Option<&Path>,
) -> (Vec<String>, Option<String>) {
    let engine_opts = req.morphe_engine_options.clone().unwrap_or_default();
    let mut args = vec![
        "patch".to_string(),
        stock_apk.to_string_lossy().to_string(),
    ];
    for split in split_paths {
        args.push("--split".to_string());
        args.push(split.clone());
    }
    args.push("--bundle".to_string());
    args.push(bundle_path.to_string_lossy().to_string());

    if let Some(sec_path) = &engine_opts.secondary_bundle_path {
        let trimmed = sec_path.trim();
        if !trimmed.is_empty() && Path::new(trimmed).is_file() {
            args.push("--bundle".to_string());
            args.push(trimmed.to_string());
        }
    }

    if let Some(pub_key) = req
        .reseam_public_key
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty())
    {
        args.push("--trust".to_string());
        args.push(pub_key.to_string());
    }

    let mut keystore_password: Option<String> = None;
    let ks_mode = engine_opts.keystore_mode.as_deref().unwrap_or("persistent");
    let is_unsigned = engine_opts.unsigned || ks_mode == "unsigned";
    if is_unsigned {
        args.push("--unsigned".to_string());
    } else if ks_mode == "custom" {
        if let Some(custom_path) = &engine_opts.custom_keystore_path {
            let trimmed = custom_path.trim();
            if !trimmed.is_empty() {
                args.push("--keystore".to_string());
                args.push(trimmed.to_string());
                keystore_password = engine_opts.keystore_password.clone();
            }
        }
    } else if let Some((pk8, der)) = persistent_identity {
        args.push("--key".to_string());
        args.push(pk8.to_string_lossy().to_string());
        args.push("--cert".to_string());
        args.push(der.to_string_lossy().to_string());
    } else if let Some(shared_ks) = shared_keystore {
        args.push("--keystore".to_string());
        args.push(shared_ks.to_string_lossy().to_string());
    }

    args.push("--preset".to_string());
    args.push("none".to_string());

    for patch_ref in &req.included_patches {
        let trimmed = patch_ref.trim();
        if trimmed.is_empty() {
            continue;
        }
        let lower = trimmed.to_ascii_lowercase();
        if req.is_root
            && (lower.contains("gmscore")
                || lower.contains("microg")
                || lower.contains("spoofsignature")
                || lower.contains("spoof signature"))
        {
            continue;
        }
        args.push("--enable".to_string());
        args.push(trimmed.to_string());
    }

    if !req.reseam_options.is_empty() {
        for entry in &req.reseam_options {
            push_reseam_option(&mut args, &entry.patch, &entry.key, &entry.value);
        }
    } else {
        let mut flat: Vec<_> = req.options.iter().collect();
        flat.sort_by(|(a, _), (b, _)| a.cmp(b));
        for (compound, value) in flat {
            if let Some((patch, key)) = compound.rsplit_once('.') {
                push_reseam_option(&mut args, patch, key, value);
            }
        }
    }

    if engine_opts.force.unwrap_or(false) {
        args.push("--ignore-versions".to_string());
    }
    if engine_opts.continue_on_error.unwrap_or(false) {
        args.push("--leave-out-failed".to_string());
    }
    if req.is_root {
        args.push("--mount".to_string());
    }
    for abi in normalize_target_abis(&engine_opts.strip_libs) {
        args.push("--abi".to_string());
        args.push(abi);
    }

    args.push("--output".to_string());
    args.push(output_apk.to_string_lossy().to_string());
    (args, keystore_password)
}

pub(crate) fn build_android_host_payload(
    req: &PatchRequest,
    bundle_path: &Path,
    stock_apk: &Path,
    split_paths: &[String],
    output_apk: &Path,
    persistent_identity: Option<(&Path, &Path)>,
    persistent_keystore: Option<&Path>,
) -> serde_json::Value {
    let engine_opts = req.morphe_engine_options.clone().unwrap_or_default();
    let mut bundle_paths = vec![bundle_path.to_string_lossy().to_string()];
    if let Some(sec_path) = &engine_opts.secondary_bundle_path {
        let trimmed = sec_path.trim();
        if !trimmed.is_empty() {
            bundle_paths.push(trimmed.to_string());
        }
    }

    let mut trust_keys = Vec::new();
    if let Some(pub_key) = req
        .reseam_public_key
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        trust_keys.push(pub_key.to_string());
    }

    let ks_mode = engine_opts.keystore_mode.as_deref().unwrap_or("persistent");
    let is_unsigned = engine_opts.unsigned || ks_mode == "unsigned";
    let mut keystore_path = String::new();
    let mut keystore_password = String::new();
    let mut keystore_alias = String::new();
    let mut keystore_entry_password = String::new();
    let mut signing_key_path = String::new();
    let mut signing_cert_path = String::new();

    if !is_unsigned {
        if ks_mode == "custom" {
            if let Some(custom_path) = &engine_opts.custom_keystore_path {
                let trimmed = custom_path.trim();
                if !trimmed.is_empty() {
                    keystore_path = trimmed.to_string();
                    keystore_password = engine_opts.keystore_password.clone().unwrap_or_default();
                    keystore_alias = engine_opts.keystore_alias.clone().unwrap_or_default();
                    keystore_entry_password = engine_opts
                        .keystore_entry_password
                        .clone()
                        .unwrap_or_default();
                }
            }
        } else if ks_mode != "ephemeral" {
            if let Some(ks) = persistent_keystore {
                keystore_path = ks.to_string_lossy().to_string();
            } else if let Some((pk8, der)) = persistent_identity {
                signing_key_path = pk8.to_string_lossy().to_string();
                signing_cert_path = der.to_string_lossy().to_string();
            }
        }
    }

    let enable_patches: Vec<String> = req
        .included_patches
        .iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();
    let disable_patches: Vec<String> = req
        .excluded_patches
        .iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();
    let preset = if !enable_patches.is_empty() {
        "none"
    } else {
        "recommended"
    };

    let options: Vec<ReseamOptionEntry> = if !req.reseam_options.is_empty() {
        req.reseam_options.clone()
    } else {
        let mut flat: Vec<_> = req.options.iter().collect();
        flat.sort_by(|a, b| a.0.cmp(b.0));
        flat.into_iter()
            .filter_map(|(compound, value)| {
                compound
                    .rsplit_once('.')
                    .map(|(patch, key)| ReseamOptionEntry {
                        patch: patch.to_string(),
                        key: key.to_string(),
                        value: value.clone(),
                    })
            })
            .collect()
    };

    let abis = normalize_target_abis(&engine_opts.strip_libs);
    let local_bundle_paths: Vec<String> = if req
        .patch_bundle_url
        .as_deref()
        .is_some_and(|u| crate::patcher_io::parse_local_bundle_id(u).is_some())
    {
        vec![bundle_path.to_string_lossy().to_string()]
    } else {
        Vec::new()
    };

    serde_json::json!({
        "apkPath": stock_apk.to_string_lossy().to_string(),
        "splitPaths": split_paths,
        "bundlePaths": bundle_paths,
        "localBundlePaths": local_bundle_paths,
        "trustKeys": trust_keys,
        "preset": preset,
        "enablePatches": enable_patches,
        "disablePatches": disable_patches,
        "options": options,
        "ignoreVersions": engine_opts.force == Some(true),
        "leaveOutFailed": engine_opts.continue_on_error == Some(true),
        "isMount": req.is_root,
        "abis": abis,
        "keystorePath": keystore_path,
        "keystorePassword": keystore_password,
        "keystoreAlias": keystore_alias,
        "keystoreEntryPassword": keystore_entry_password,
        "signingKeyPath": signing_key_path,
        "signingCertPath": signing_cert_path,
        "unsigned": is_unsigned,
        "outputPath": output_apk.to_string_lossy().to_string(),
    })
}

pub(crate) async fn resign_apk_via_android_host(
    state: &AppState,
    req: &PatchRequest,
    workspace_root: &Path,
    apk_path: &Path,
) -> Result<(), String> {
    let host_url = std::env::var("RVX_RESEAM_ANDROID_HOST_URL")
        .map(|s| s.trim().to_string())
        .unwrap_or_default();
    let host_token = std::env::var("RVX_RESEAM_ANDROID_HOST_TOKEN")
        .map(|s| s.trim().to_string())
        .unwrap_or_default();
    if host_url.is_empty() || host_token.is_empty() {
        return Err(
            "Compatibility dialog patch requires the RVext Patcher app signing service (or Unsigned mode)."
                .to_string(),
        );
    }

    let engine_opts = req.morphe_engine_options.clone().unwrap_or_default();
    let ks_mode = engine_opts.keystore_mode.as_deref().unwrap_or("persistent");
    let mut keystore_path = String::new();
    let mut keystore_password = String::new();
    let mut keystore_alias = String::new();
    let mut keystore_entry_password = String::new();
    let mut signing_key_path = String::new();
    let mut signing_cert_path = String::new();

    if ks_mode == "custom" {
        if let Some(custom_path) = &engine_opts.custom_keystore_path {
            let trimmed = custom_path.trim();
            if !trimmed.is_empty() {
                keystore_path = trimmed.to_string();
                keystore_password = engine_opts.keystore_password.clone().unwrap_or_default();
                keystore_alias = engine_opts.keystore_alias.clone().unwrap_or_default();
                keystore_entry_password = engine_opts
                    .keystore_entry_password
                    .clone()
                    .unwrap_or_default();
            }
        }
    } else if ks_mode != "ephemeral" {
        if let Some(ks) =
            crate::patcher::resolve_existing_or_imported_morphe_keystore(state, workspace_root)
                .await
        {
            ensure_private_file_for_app(&ks, &state.modpath);
            keystore_path = ks.to_string_lossy().to_string();
        } else {
            let (pk8, der) = resolve_persistent_reseam_identity(state, workspace_root).await;
            if pk8.is_file() && der.is_file() {
                ensure_private_file_for_app(&pk8, &state.modpath);
                ensure_private_file_for_app(&der, &state.modpath);
                signing_key_path = pk8.to_string_lossy().to_string();
                signing_cert_path = der.to_string_lossy().to_string();
            }
        }
    }

    ensure_world_readable_file(apk_path);
    let payload = serde_json::json!({
        "apkPath": apk_path.to_string_lossy().to_string(),
        "outputPath": apk_path.to_string_lossy().to_string(),
        "ephemeral": ks_mode == "ephemeral",
        "keystorePath": keystore_path,
        "keystorePassword": keystore_password,
        "keystoreAlias": keystore_alias,
        "keystoreEntryPassword": keystore_entry_password,
        "signingKeyPath": signing_key_path,
        "signingCertPath": signing_cert_path,
    });
    let resign_client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(10 * 60))
        .build()
        .map_err(|e| format!("Failed to initialize APK signing client: {}", e))?;
    let endpoint = format!("{}/apk/resign", host_url.trim_end_matches('/'));
    let resp = resign_client
        .post(&endpoint)
        .header("X-RVX-Host-Token", host_token)
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("Failed contacting Android signing service: {}", e))?;
    let status = resp.status();
    let raw_body = resp
        .text()
        .await
        .map_err(|e| format!("Failed reading signing service response: {}", e))?;
    let body: serde_json::Value = serde_json::from_str(&raw_body).unwrap_or_default();
    if !status.is_success() {
        let msg = body
            .get("error")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| {
                let t = raw_body.trim();
                if t.is_empty() {
                    "APK re-signing failed"
                } else {
                    t
                }
            });
        return Err(msg.to_string());
    }
    if let Some(msg) = body.get("message").and_then(|v| v.as_str()) {
        state.log(msg.to_string());
    }
    if let Some(produced_path) = body.get("outputPath").and_then(|v| v.as_str()) {
        let produced = Path::new(produced_path);
        if !produced_path.is_empty() && produced != apk_path && produced.is_file() {
            tokio::fs::copy(produced, apk_path)
                .await
                .map_err(|e| format!("Failed copying re-signed APK: {}", e))?;
            let _ = tokio::fs::remove_file(produced).await;
        }
    }
    Ok(())
}

fn phase_progress_pct(phase: &str) -> u8 {
    match phase {
        "OPEN_APK" => 42,
        "LOAD_BUNDLES" => 46,
        "VALIDATE_PATCHES" => 52,
        "APPLY_PATCHES" => 55,
        "WRITE_UNSIGNED_ARTIFACTS" => 86,
        "LOAD_SIGNING_KEY" => 90,
        "REWRITE_OUTPUT" => 93,
        "SIGN_ARTIFACTS" => 96,
        _ => 50,
    }
}

#[cfg(unix)]
pub(crate) fn ensure_world_readable_file(path: &Path) {
    use std::os::unix::fs::PermissionsExt;
    if let Ok(meta) = std::fs::metadata(path) {
        let mode = meta.permissions().mode();
        if (mode & 0o444) != 0o444 {
            let _ = std::fs::set_permissions(path, std::fs::Permissions::from_mode(mode | 0o444));
        }
    }
}

#[cfg(not(unix))]
pub(crate) fn ensure_world_readable_file(_path: &Path) {}

#[cfg(unix)]
pub(crate) fn ensure_app_owned_path(path: &Path, owner_ref: &Path, mode: u32) {
    use std::os::unix::fs::PermissionsExt;
    if !path.exists() || !path.starts_with(owner_ref) {
        return;
    }
    let _ = std::fs::set_permissions(path, std::fs::Permissions::from_mode(mode));
    #[cfg(target_os = "android")]
    {
        use std::os::unix::fs::MetadataExt;
        let is_root = std::fs::read_to_string("/proc/self/status")
            .ok()
            .and_then(|s| {
                s.lines().find_map(|line| {
                    let mut vals = line.strip_prefix("Uid:")?.split_whitespace();
                    vals.nth(1)?.parse::<u32>().ok()
                })
            })
            == Some(0);
        if is_root {
            if let Ok(meta) = std::fs::metadata(owner_ref) {
                let uid = meta.uid();
                let gid = meta.gid();
                let _ = std::process::Command::new("chown")
                    .arg(format!("{}:{}", uid, gid))
                    .arg(path)
                    .status();
            }
        }
    }
    #[cfg(not(target_os = "android"))]
    let _ = owner_ref;
}

#[cfg(not(unix))]
pub(crate) fn ensure_app_owned_path(_path: &Path, _owner_ref: &Path, _mode: u32) {}

#[cfg(unix)]
fn ensure_private_file_for_app(path: &Path, owner_ref: &Path) {
    if !path.exists() || !path.starts_with(owner_ref) {
        return;
    }
    let mode = if path.is_dir() { 0o700 } else { 0o600 };
    ensure_app_owned_path(path, owner_ref, mode);
}

#[cfg(not(unix))]
fn ensure_private_file_for_app(_path: &Path, _owner_ref: &Path) {}

async fn execute_reseam_via_android_host(
    state: &AppState,
    host_url: &str,
    host_token: &str,
    req: &PatchRequest,
    bundle_path: &Path,
    stock_apk: &Path,
    split_paths: &[String],
    output_apk: &Path,
    persistent_identity: Option<(&Path, &Path)>,
    persistent_keystore: Option<&Path>,
) -> Result<(), String> {
    use futures_util::StreamExt;

    ensure_world_readable_file(bundle_path);
    ensure_world_readable_file(stock_apk);
    for sp in split_paths {
        ensure_world_readable_file(Path::new(sp));
    }
    // Never chmod 0444 on signing keys/keystores; restrict to owner (0600) matching the app UID.
    if let Some(ks) = persistent_keystore {
        ensure_private_file_for_app(ks, &state.modpath);
    }
    if let Some((pk8, der)) = persistent_identity {
        ensure_private_file_for_app(pk8, &state.modpath);
        ensure_private_file_for_app(der, &state.modpath);
    }

    let payload = build_android_host_payload(
        req,
        bundle_path,
        stock_apk,
        split_paths,
        output_apk,
        persistent_identity,
        persistent_keystore,
    );
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(20 * 60))
        .build()
        .map_err(|e| format!("Failed to initialize Reseam HTTP bridge: {}", e))?;

    let endpoint = format!("{}/reseam/patch", host_url.trim_end_matches('/'));
    let resp = client
        .post(&endpoint)
        .header("X-RVX-Host-Token", host_token)
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("Failed to connect to Reseam Android host: {}", e))?;

    if !resp.status().is_success() {
        let code = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(format!(
            "Reseam Android host returned HTTP {}: {}",
            code, body
        ));
    }

    let total_selected = req.included_patches.len().max(1);
    let mut completed: usize = 0;
    let mut buf: Vec<u8> = Vec::new();
    let mut stream = resp.bytes_stream();
    let mut done_received = false;

    while let Some(chunk_res) = stream.next().await {
        let chunk = chunk_res.map_err(|e| format!("Reseam progress stream interrupted: {}", e))?;
        buf.extend_from_slice(&chunk);

        while let Some(pos) = buf.iter().position(|&b| b == b'\n') {
            let line_bytes: Vec<u8> = buf.drain(..=pos).collect();
            let line = String::from_utf8_lossy(&line_bytes).trim().to_string();
            if line.is_empty() {
                continue;
            }
            let event: serde_json::Value = match serde_json::from_str(&line) {
                Ok(v) => v,
                Err(_) => {
                    state.log(line);
                    continue;
                }
            };
            let ev_type = event.get("type").and_then(|v| v.as_str()).unwrap_or("");
            match ev_type {
                "event" => {
                    let kind = event.get("kind").and_then(|v| v.as_str()).unwrap_or("");
                    match kind {
                        "phase" => {
                            let phase = event.get("phase").and_then(|v| v.as_str()).unwrap_or("");
                            let label =
                                event.get("label").and_then(|v| v.as_str()).unwrap_or(phase);
                            let pct = phase_progress_pct(phase);
                            state.log(format!("PATCH_PROGRESS|phase|{}|{}|{}", phase, label, pct));
                            state.log(format!("⚙️ {}", label));
                        }
                        "patch_started" => {
                            let id = event.get("id").and_then(|v| v.as_str()).unwrap_or("patch");
                            state.log(format!(
                                "PATCH_PROGRESS|patch_start|{}|{}|{}",
                                id, completed, total_selected
                            ));
                        }
                        "patch_finished" => {
                            completed = completed.saturating_add(1);
                            let id = event.get("id").and_then(|v| v.as_str()).unwrap_or("patch");
                            let status = event
                                .get("status")
                                .and_then(|v| v.as_str())
                                .unwrap_or("applied");
                            let reason = event.get("reason").and_then(|v| v.as_str()).unwrap_or("");
                            let done_clamped = completed.min(total_selected);
                            let pct = 55 + ((done_clamped * 30) / total_selected);
                            state.log(format!(
                                "PATCH_PROGRESS|patch_done|{}|{}|{}|{}|{}",
                                id,
                                status,
                                completed,
                                total_selected,
                                pct.min(85)
                            ));
                            match status {
                                "applied" => state.log(format!("✓ {} applied", id)),
                                "skipped" | "unmountable" => {
                                    if reason.is_empty() {
                                        state.log(format!("↷ {} ({})", id, status));
                                    } else {
                                        state.log(format!("↷ {} ({}: {})", id, status, reason));
                                    }
                                }
                                "failed" => state.log(format!("✗ {} failed: {}", id, reason)),
                                _ => state.log(format!("• {} ({})", id, status)),
                            }
                        }
                        "patch_log" => {
                            let level = event
                                .get("level")
                                .and_then(|v| v.as_str())
                                .unwrap_or("INFO");
                            if level.eq_ignore_ascii_case("DEBUG") {
                                continue;
                            }
                            let id = event.get("id").and_then(|v| v.as_str()).unwrap_or("");
                            let msg = event.get("message").and_then(|v| v.as_str()).unwrap_or("");
                            if !msg.is_empty() {
                                if id.is_empty() {
                                    state.log(format!("[{}] {}", level, msg));
                                } else {
                                    state.log(format!("[{}] {}: {}", level, id, msg));
                                }
                            }
                        }
                        "patches_reverted" => {
                            let count = event
                                .get("patches")
                                .and_then(|v| v.as_array())
                                .map(|a| a.len())
                                .unwrap_or(0);
                            if count > 0 {
                                state
                                    .log(format!("↺ Resetting {} dependent patch(es)...", count));
                            }
                        }
                        "info" => {
                            let msg = event.get("message").and_then(|v| v.as_str()).unwrap_or("");
                            if !msg.is_empty() {
                                state.log(msg);
                            }
                        }
                        _ => {}
                    }
                }
                "done" => {
                    done_received = true;
                    let produced_path = event
                        .get("outputPath")
                        .and_then(|v| v.as_str())
                        .unwrap_or("");
                    if !produced_path.is_empty() {
                        let produced = Path::new(produced_path);
                        if produced != output_apk && produced.exists() {
                            tokio::fs::copy(produced, output_apk).await.map_err(|e| {
                                format!(
                                    "Failed to copy Reseam output APK to {}: {}",
                                    output_apk.display(),
                                    e
                                )
                            })?;
                            let _ = tokio::fs::remove_file(produced).await;
                        }
                    }
                    let applied = event.get("applied").and_then(|v| v.as_u64()).unwrap_or(0);
                    let skipped = event.get("skipped").and_then(|v| v.as_u64()).unwrap_or(0);
                    let failed = event.get("failed").and_then(|v| v.as_u64()).unwrap_or(0);
                    let duration_ms = event
                        .get("totalDurationMs")
                        .and_then(|v| v.as_u64())
                        .unwrap_or(0);
                    state.log(format!(
                        "PATCH_PROGRESS|summary|{}|{}|{}|{}",
                        applied, skipped, failed, duration_ms
                    ));
                    state.log(format!(
                        "✅ Reseam finished: {} applied, {} skipped, {} failed ({:.1}s)",
                        applied,
                        skipped,
                        failed,
                        (duration_ms as f64) / 1000.0
                    ));
                }
                "error" => {
                    let problem = event
                        .get("problem")
                        .and_then(|v| v.as_str())
                        .unwrap_or("SdkError");
                    let message = event
                        .get("message")
                        .and_then(|v| v.as_str())
                        .unwrap_or("Unknown Reseam failure");
                    return Err(format!("Reseam ({}): {}", problem, message));
                }
                _ => {}
            }
        }
    }

    if !done_received {
        return Err("Reseam Android host stopped before completing the output APK.".to_string());
    }
    Ok(())
}

pub(crate) async fn execute_reseam_patch(
    state: &AppState,
    reseam_bin: &Path,
    req: &PatchRequest,
    bundle_path: &Path,
    stock_apk: &Path,
    output_apk: &Path,
    workspace_root: &Path,
    tmp_dir: &Path,
) -> Result<(), String> {
    let engine_opts_ref = req.morphe_engine_options.as_ref();
    let ks_mode = engine_opts_ref
        .and_then(|o| o.keystore_mode.as_deref())
        .unwrap_or("persistent");
    let is_unsigned = engine_opts_ref.map(|o| o.unsigned).unwrap_or(false) || ks_mode == "unsigned";
    let shared_morphe_ks = if !is_unsigned && ks_mode != "custom" && ks_mode != "ephemeral" {
        crate::patcher::resolve_existing_or_imported_morphe_keystore(state, workspace_root).await
    } else {
        None
    };
    let persistent_identity = if is_unsigned || ks_mode == "custom" || ks_mode != "ephemeral" && shared_morphe_ks.is_some() {
        None
    } else if ks_mode == "ephemeral" {
        None
    } else {
        Some(resolve_persistent_reseam_identity(state, workspace_root).await)
    };
    let identity_refs = persistent_identity
        .as_ref()
        .map(|(pk8, der)| (pk8.as_path(), der.as_path()));

    let (effective_stock, split_paths) =
        crate::apk::prepare_reseam_split_inputs(stock_apk, &tmp_dir.join("split_stock"))?;
    if !split_paths.is_empty() {
        state.log(format!(
            "📦 Unpacked split APK bundle ({} split modules) for Reseam",
            split_paths.len()
        ));
    }

    if let (Ok(host_url), Ok(host_token)) = (
        std::env::var("RVX_RESEAM_ANDROID_HOST_URL"),
        std::env::var("RVX_RESEAM_ANDROID_HOST_TOKEN"),
    ) {
        let trimmed_url = host_url.trim();
        let trimmed_token = host_token.trim();
        if !trimmed_url.is_empty() && !trimmed_token.is_empty() {
            state.log("PIPELINE_STAGE|patch|Applying selected patches using native Reseam engine");
            state.log("⚡ Executing Reseam Android host bridge...");
            return execute_reseam_via_android_host(
                state,
                trimmed_url,
                trimmed_token,
                req,
                bundle_path,
                &effective_stock,
                &split_paths,
                output_apk,
                identity_refs,
                shared_morphe_ks.as_deref(),
            )
            .await;
        }
    }

    let (args, keystore_pass) = build_reseam_patch_args_ext(
        req,
        bundle_path,
        &effective_stock,
        &split_paths,
        output_apk,
        identity_refs,
        shared_morphe_ks.as_deref(),
    );

    state.log("PIPELINE_STAGE|patch|Applying selected patches using native Reseam engine");
    state.log("⚡ Executing Reseam native patcher...");

    let mut cmd = reseam_command(reseam_bin);
    cmd.args(&args)
        .current_dir(&state.modpath)
        .env("TMPDIR", tmp_dir)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    if let Some(pass) = keystore_pass {
        cmd.env("RESEAM_KEYSTORE_PASSWORD", pass);
    }

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed to spawn Reseam CLI: {}", e))?;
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

    let wait_res = tokio::time::timeout(Duration::from_secs(20 * 60), child.wait()).await;
    let exit = match wait_res {
        Ok(res) => res.map_err(|e| format!("Reseam process error: {}", e))?,
        Err(_) => {
            let _ = child.kill().await;
            let _ = stdout_task.await;
            let _ = stderr_task.await;
            return Err("Reseam CLI timed out after 20 minutes.".to_string());
        }
    };
    let _ = stdout_task.await;
    let _ = stderr_task.await;

    if !exit.success() {
        return Err(format!("Reseam CLI exited with code: {:?}", exit.code()));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn detects_reseam_urls_cleanly() {
        assert!(is_reseam_bundle_url(
            "https://github.com/anddea/revanced-patches/releases/download/v5.0.0-dev.1/rvx-patches.reseam"
        ));
        assert!(is_reseam_bundle_url(
            "https://example.invalid/bundle.RESEAM?raw=1"
        ));
        assert!(!is_reseam_bundle_url("https://example.invalid/patches.mpp"));
    }

    #[test]
    fn builds_reseam_args_for_root_and_non_root_options() {
        let req: PatchRequest = serde_json::from_value(json!({
            "package_name": "com.google.android.youtube",
            "target_version": "21.13.164",
            "patch_source": "anddea",
            "patch_tag": "v5.0.0-dev.1",
            "bundle_format": "reseam",
            "reseam_public_key": "d".repeat(64),
            "patch_bundle_url": "https://example.invalid/rvx-patches.reseam",
            "is_root": true,
            "included_patches": [
                "app.morphe.patches.youtube.ads.hideAds",
                "app.morphe.patches.all.misc.gms.GmsCoreSupport"
            ],
            "reseam_options": [
                { "patch": "app.morphe.patches.all.custom", "key": "items", "value": ["a", "b"] }
            ],
            "morphe_engine_options": {
                "force": true,
                "continue_on_error": true,
                "strip_libs": ["arm64-v8a"]
            }
        }))
        .unwrap();

        let (args, pass) = build_reseam_patch_args(
            &req,
            Path::new("/tmp/patches.reseam"),
            Path::new("/tmp/stock.apk"),
            Path::new("/tmp/out.apk"),
            Some((Path::new("/tmp/reseam.pk8"), Path::new("/tmp/reseam.der"))),
        );
        assert!(pass.is_none());
        assert!(args.windows(2).any(|w| w == ["--trust", &"d".repeat(64)]));
        assert!(args.contains(&"--mount".to_string()));
        assert!(args.contains(&"--ignore-versions".to_string()));
        assert!(args.contains(&"--leave-out-failed".to_string()));
        assert!(args.windows(2).any(|w| w == ["--abi", "arm64-v8a"]));
        assert!(args
            .windows(2)
            .any(|w| w == ["--enable", "app.morphe.patches.youtube.ads.hideAds"]));
        assert!(!args.iter().any(|a| a.contains("GmsCoreSupport")));
        assert!(args
            .windows(2)
            .any(|w| w == ["--option", "app.morphe.patches.all.custom.items=a"]));
        assert!(args
            .windows(2)
            .any(|w| w == ["--option", "app.morphe.patches.all.custom.items=b"]));

        let host_payload = build_android_host_payload(
            &req,
            Path::new("/tmp/patches.reseam"),
            Path::new("/tmp/stock.apk"),
            &[],
            Path::new("/tmp/out.apk"),
            Some((Path::new("/tmp/reseam.pk8"), Path::new("/tmp/reseam.der"))),
            None,
        );
        assert_eq!(host_payload["ignoreVersions"], true);
        assert_eq!(host_payload["leaveOutFailed"], true);
        assert_eq!(host_payload["isMount"], true);
        assert_eq!(host_payload["preset"], "none");
        assert_eq!(host_payload["trustKeys"][0], "d".repeat(64));
        assert_eq!(host_payload["signingKeyPath"], "/tmp/reseam.pk8");
        assert_eq!(host_payload["signingCertPath"], "/tmp/reseam.der");

        let shared_payload = build_android_host_payload(
            &req,
            Path::new("/tmp/patches.reseam"),
            Path::new("/tmp/stock.apk"),
            &[],
            Path::new("/tmp/out.apk"),
            None,
            Some(Path::new("/sdcard/RVX-Patcher/keystore/morphe.keystore")),
        );
        assert_eq!(
            shared_payload["keystorePath"],
            "/sdcard/RVX-Patcher/keystore/morphe.keystore"
        );
        assert_eq!(shared_payload["signingKeyPath"], "");

        // Checking all 4 standard ABIs must normalize to [] so Reseam keeps every ABI (universal).
        let mut req_all_abis = req.clone();
        req_all_abis
            .morphe_engine_options
            .get_or_insert_with(Default::default)
            .strip_libs = vec![
            "arm64-v8a".to_string(),
            "armeabi-v7a".to_string(),
            "x86_64".to_string(),
            "x86".to_string(),
        ];
        let (all_args, _) = build_reseam_patch_args(
            &req_all_abis,
            Path::new("/tmp/patches.reseam"),
            Path::new("/tmp/stock.apk"),
            Path::new("/tmp/out.apk"),
            None,
        );
        assert!(!all_args.contains(&"--abi".to_string()));
        let all_payload = build_android_host_payload(
            &req_all_abis,
            Path::new("/tmp/patches.reseam"),
            Path::new("/tmp/stock.apk"),
            &[],
            Path::new("/tmp/out.apk"),
            None,
            None,
        );
        assert_eq!(all_payload["abis"], serde_json::json!([]));

        // Empty strip_libs must stay empty so Reseam preserves all ABIs.
        let mut req_empty_abis = req.clone();
        req_empty_abis
            .morphe_engine_options
            .get_or_insert_with(Default::default)
            .strip_libs = Vec::new();
        let empty_payload = build_android_host_payload(
            &req_empty_abis,
            Path::new("/tmp/patches.reseam"),
            Path::new("/tmp/stock.apk"),
            &[],
            Path::new("/tmp/out.apk"),
            None,
            None,
        );
        assert_eq!(empty_payload["abis"], serde_json::json!([]));
    }
}
