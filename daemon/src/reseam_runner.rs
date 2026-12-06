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
    .map_err(|_| "Pemeriksaan mesin Reseam melewati batas waktu".to_string())?
    .map_err(|e| format!("Mesin Reseam tidak dapat dijalankan: {}", e))?;
    let valid = output.status.success();
    remember("reseam", binary, valid);
    if valid {
        Ok(())
    } else {
        Err(format!(
            "Uji jalankan mesin Reseam gagal: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        ))
    }
}

pub(crate) async fn ensure_reseam_ready(state: &AppState) -> Result<PathBuf, String> {
    status(
        state,
        "cli",
        "checking",
        "Memverifikasi biner native mesin Reseam",
    );
    let binary = resolve_reseam_binary(state).ok_or_else(|| {
        "Biner native Reseam (libreseam.so) tidak ditemukan di perangkat".to_string()
    })?;
    probe_reseam(&binary).await?;
    status(
        state,
        "cli",
        "ready",
        "Mesin Reseam terverifikasi dan siap dijalankan",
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
        .map_err(|e| format!("Bundle .reseam tidak dapat dibaca: {}", e))?;
    if !meta.is_file() || meta.len() < 16 {
        return Err("Berkas bundle .reseam kosong atau rusak".into());
    }
    if let Some(key) = trust_key.map(str::trim).filter(|v| !v.is_empty()) {
        validate_sha256(key)
            .map_err(|_| "Kunci publik Reseam harus berupa 64 karakter heksadesimal".to_string())?;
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
        .map_err(|_| "Pemeriksaan metadata bundle .reseam melewati batas waktu".to_string())?
        .map_err(|e| format!("Gagal menjalankan inspeksi bundle Reseam: {}", e))?;
        if !output.status.success() {
            return Err(format!(
                "Bundle .reseam tidak valid: {}",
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
                return Err(format!("Bundle .reseam bermasalah: {}", problem));
            }
        }
    }
    Ok(())
}

pub(crate) async fn resolve_persistent_reseam_identity(
    state: &AppState,
    build_dir: &Path,
) -> (PathBuf, PathBuf) {
    let public_dir = PathBuf::from("/sdcard/RVX-Patcher/keystore");
    if Path::new("/sdcard").is_dir() && tokio::fs::create_dir_all(&public_dir).await.is_ok() {
        let pk8 = public_dir.join("reseam.pk8");
        let der = public_dir.join("reseam.der");
        state.log(format!(
            "🔑 Menggunakan identitas penandatangan Reseam persisten: {}",
            public_dir.display()
        ));
        return (pk8, der);
    }
    let pk8 = build_dir.join("reseam.pk8");
    let der = build_dir.join("reseam.der");
    state.log(format!(
        "🔑 Menggunakan identitas penandatangan Reseam lokal: {}",
        build_dir.display()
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

pub(crate) fn build_reseam_patch_args(
    req: &PatchRequest,
    bundle_path: &Path,
    stock_apk: &Path,
    output_apk: &Path,
    persistent_identity: Option<(&Path, &Path)>,
) -> (Vec<String>, Option<String>) {
    let engine_opts = req.morphe_engine_options.clone().unwrap_or_default();
    let mut args = vec![
        "patch".to_string(),
        stock_apk.to_string_lossy().to_string(),
        "--bundle".to_string(),
        bundle_path.to_string_lossy().to_string(),
    ];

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
    if ks_mode == "custom" {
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
    for abi in &engine_opts.strip_libs {
        let trimmed = abi.trim();
        if !trimmed.is_empty() {
            args.push("--abi".to_string());
            args.push(trimmed.to_string());
        }
    }

    args.push("--output".to_string());
    args.push(output_apk.to_string_lossy().to_string());
    (args, keystore_password)
}

pub(crate) async fn execute_reseam_patch(
    state: &AppState,
    reseam_bin: &Path,
    req: &PatchRequest,
    bundle_path: &Path,
    stock_apk: &Path,
    output_apk: &Path,
    build_dir: &Path,
    tmp_dir: &Path,
) -> Result<(), String> {
    let ks_mode = req
        .morphe_engine_options
        .as_ref()
        .and_then(|o| o.keystore_mode.as_deref())
        .unwrap_or("persistent");
    let persistent_identity = if ks_mode == "custom" {
        None
    } else {
        Some(resolve_persistent_reseam_identity(state, build_dir).await)
    };
    let identity_refs = persistent_identity
        .as_ref()
        .map(|(pk8, der)| (pk8.as_path(), der.as_path()));
    let (args, keystore_pass) =
        build_reseam_patch_args(req, bundle_path, stock_apk, output_apk, identity_refs);

    state.log("PIPELINE_STAGE|patch|Menerapkan fitur patch dengan mesin native Reseam");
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

    let exit = child
        .wait()
        .await
        .map_err(|e| format!("Reseam process error: {}", e))?;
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
    }
}
