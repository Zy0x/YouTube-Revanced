use super::storage::{
    ensure_writable_directory, path_available_bytes, read_storage_selection,
    runtime_has_root_access, storage_defaults,
};
use crate::patcher::{execute_patch_job, PatchRequest};
use crate::state::AppState;
use crate::utils::get_java_binary_in;
#[cfg(unix)]
use crate::utils::run_shell_command;
use axum::{
    extract::State,
    http::StatusCode,
    response::{
        sse::{Event, KeepAlive, Sse},
        IntoResponse, Json,
    },
};
use futures_util::stream::Stream;
use serde_json::{json, Value};
use std::convert::Infallible;
use std::path::PathBuf;
#[cfg(unix)]
use std::time::Duration;
use std::time::{SystemTime, UNIX_EPOCH};
use tokio_stream::wrappers::BroadcastStream;
use tokio_stream::StreamExt;

#[derive(serde::Deserialize)]
pub(crate) struct AppQuery {
    pub(crate) pkg: Option<String>,
}

pub(crate) async fn get_status(State(state): State<AppState>) -> impl IntoResponse {
    let storage = read_storage_selection(&state).await;
    let workspace = storage
        .as_ref()
        .and_then(|value| value.get("workspacePath"))
        .and_then(Value::as_str)
        .map(PathBuf::from);
    let java = get_java_binary_in(&state.modpath, workspace.as_deref());
    let jre_ready = match &java {
        Some(path) => {
            if crate::dependencies::last_verified("java", path) {
                true
            } else if path.exists() {
                crate::dependencies::probe_java(path).await.is_ok()
            } else {
                false
            }
        }
        None => false,
    };
    let is_patching = state.is_patching();
    let build_dir = workspace
        .as_ref()
        .map(|path| path.join("cache"))
        .unwrap_or_else(|| state.modpath.join("build_out"));
    let cli = build_dir.join("morphe-cli.jar");
    let cli_ready = if crate::dependencies::last_verified("cli", &cli) {
        true
    } else if cli.exists() {
        crate::dependencies::cli_valid(&cli).await.is_ok()
    } else {
        false
    };
    let reseam_bin = crate::reseam_runner::resolve_reseam_binary(&state);
    let reseam_ready = match &reseam_bin {
        Some(path) => crate::reseam_runner::probe_reseam(path).await.is_ok(),
        None => false,
    };
    let cached_patch_bundle_url = tokio::fs::read_to_string(build_dir.join("patches.reseam.url"))
        .await
        .ok()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .or_else(|| {
            std::fs::read_to_string(build_dir.join("patches.mpp.url"))
                .ok()
                .map(|value| value.trim().to_string())
                .filter(|value| !value.is_empty())
        });

    let root_available = runtime_has_root_access();

    let fallback_path = PathBuf::from("/sdcard");
    let check_path = workspace.as_deref().unwrap_or(&fallback_path);
    let storage_available_bytes = path_available_bytes(check_path);
    let storage_available_formatted = if storage_available_bytes >= 1024 * 1024 * 1024 {
        format!(
            "{:.1} GB",
            storage_available_bytes as f64 / (1024.0 * 1024.0 * 1024.0)
        )
    } else {
        format!(
            "{:.0} MB",
            storage_available_bytes as f64 / (1024.0 * 1024.0)
        )
    };

    #[allow(unused_mut)]
    let mut microg_installed: Option<bool> = None;
    #[allow(unused_mut)]
    let mut microg_package = String::new();
    #[allow(unused_mut)]
    let mut microg_variant = String::new();

    #[cfg(unix)]
    {
        let standalone_app = std::env::var("RVX_STANDALONE_APP")
            .map(|value| value == "1")
            .unwrap_or(false);
        let mg_packages = [
            ("app.revanced.android.gms", "ReVanced GmsCore"),
            ("com.mgoogle.android.gms", "Vanced MicroG / mMicroG"),
        ];
        if !standalone_app {
            microg_installed = Some(false);
            for (pkg, name) in mg_packages {
                let cmd = format!("pm path {} 2>/dev/null", pkg);
                if let Ok(Ok(res)) = tokio::time::timeout(
                    Duration::from_secs(2),
                    crate::utils::run_shell_command(&cmd),
                )
                .await
                {
                    if res.trim().starts_with("package:") {
                        microg_installed = Some(true);
                        microg_package = pkg.to_string();
                        microg_variant = name.to_string();
                        break;
                    }
                }
            }
        }
    }

    let is_android = cfg!(target_os = "android");
    let is_standalone_app = std::env::var("RVX_STANDALONE_APP")
        .map(|v| v == "1")
        .unwrap_or(false)
        || state
            .modpath
            .to_string_lossy()
            .contains("com.rvext.patcher")
        || state.modpath.to_string_lossy().contains("com.rvx.patcher");
    let access_mode = if is_android && root_available {
        "root-integrated"
    } else if is_standalone_app {
        "nonroot-app"
    } else if is_android {
        "local-companion"
    } else {
        "desktop-local"
    };

    let last_build = state.last_build.read().await.clone();

    Json(json!({
        "status": "online",
        "daemon_version": env!("CARGO_PKG_VERSION"),
        "is_patching": is_patching,
        "last_build": last_build,
        "jre_ready": jre_ready,
        "jre_present": java.is_some(),
        "cli_ready": cli_ready,
        "cli_present": cli.is_file(),
        "reseam_ready": reseam_ready,
        "reseam_present": reseam_bin.is_some(),
        "cached_patch_bundle_url": cached_patch_bundle_url,
        "storage_selection": storage,
        "storage_available_bytes": storage_available_bytes,
        "storage_available_formatted": storage_available_formatted,
        "microg_installed": microg_installed,
        "microg_package": microg_package,
        "microg_variant": microg_variant,
        "is_android": is_android,
        "root_available": root_available,
        "root_installer_available": root_available || crate::root_install::installer_present(),
        "access_mode": access_mode,
        "web_runtime": "local-daemon",
        "pairing_required_for_local_web": false,
        "modpath": state.modpath.to_string_lossy()
    }))
}

/// Fast identity check used by the Android wrapper while the daemon starts.
/// Keep this endpoint free of runtime probes and subprocesses so native apps
/// can distinguish their own daemon before the fuller diagnostics are ready.
pub(crate) async fn get_health(State(state): State<AppState>) -> impl IntoResponse {
    let root_available = runtime_has_root_access();
    let access_mode = if cfg!(target_os = "android") && root_available {
        "root-integrated"
    } else if std::env::var("RVX_STANDALONE_APP").as_deref() == Ok("1") {
        "nonroot-app"
    } else if cfg!(target_os = "android") {
        "local-companion"
    } else {
        "desktop-local"
    };

    Json(json!({
        "status": "online",
        "daemon_version": env!("CARGO_PKG_VERSION"),
        "modpath": state.modpath.to_string_lossy(),
        "root_available": root_available,
        "access_mode": access_mode
    }))
}

pub(crate) async fn shutdown_daemon() -> impl IntoResponse {
    tokio::spawn(async {
        tokio::time::sleep(std::time::Duration::from_millis(60)).await;
        std::process::exit(0);
    });
    Json(json!({ "status": "restarting" }))
}

fn is_valid_android_pkg(pkg: &str) -> bool {
    if pkg.len() < 3 || pkg.len() > 128 {
        return false;
    }
    let parts: Vec<&str> = pkg.split('.').collect();
    if parts.len() < 2 {
        return false;
    }
    parts.iter().all(|part| {
        !part.is_empty()
            && part
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'_')
    })
}

#[cfg(unix)]
fn sh_quote(val: &str) -> String {
    format!("'{}'", val.replace('\'', "'\\''"))
}

pub(crate) async fn get_app_info(
    axum::extract::Query(query): axum::extract::Query<AppQuery>,
) -> impl IntoResponse {
    let pkg = query
        .pkg
        .unwrap_or_else(|| "com.google.android.youtube".to_string())
        .trim()
        .to_string();
    if !is_valid_android_pkg(&pkg) {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Invalid Android package name." })),
        )
            .into_response();
    }
    #[allow(unused_mut)]
    let mut installed_version = "Unknown".to_string();
    #[allow(unused_mut)]
    let mut stock_apk = "Not found".to_string();

    #[cfg(unix)]
    {
        let quoted_pkg = sh_quote(&pkg);
        let ver_cmd = format!(
            "dumpsys package {pkg} 2>/dev/null | sed -n 's/^[[:space:]]*versionName=//p' | head -n 1",
            pkg = quoted_pkg
        );
        if let Ok(ver) = run_shell_command(&ver_cmd).await {
            let v = ver.trim();
            if !v.is_empty() {
                installed_version = v.to_string();
            }
        }
        let path_cmd = format!(
            "pm path {pkg} 2>/dev/null | sed -n 's/^package://p' | grep -m1 base || pm path {pkg} 2>/dev/null | sed -n 's/^package://p' | head -n 1",
            pkg = quoted_pkg
        );
        if let Ok(path) = run_shell_command(&path_cmd).await {
            let p = path.trim();
            if !p.is_empty() {
                stock_apk = p.to_string();
            }
        }

        // Fallback: Check local storage and cache directories for stock APKs
        if stock_apk == "Not found" {
            let app_alias = match pkg.as_str() {
                "com.google.android.youtube" => "youtube",
                "com.google.android.apps.youtube.music" => "ytmusic",
                _ => pkg.split('.').last().unwrap_or("app"),
            };
            let search_dirs = [
                "/sdcard/Revancify-Xisr/cache",
                "/sdcard/Revancify-Xisr/apps/YouTube",
                "/sdcard/Revancify-Xisr",
                "/sdcard/RVX-Patcher/cache",
                "/sdcard/RVX-Patcher",
                "/sdcard/Download",
                "/data/data/com.termux/files/home/Revancify-Xisr/apps/YouTube",
                "/data/data/com.termux/files/home/Revancify-Xisr/cache",
            ];
            for dir in &search_dirs {
                if let Ok(mut entries) = tokio::fs::read_dir(dir).await {
                    while let Ok(Some(entry)) = entries.next_entry().await {
                        let name = entry.file_name().to_string_lossy().to_string();
                        if (name.contains(app_alias)
                            || name.starts_with("21.")
                            || name.starts_with("stock"))
                            && crate::apk::is_supported_stock_extension(&entry.path())
                            && !name.contains("test-")
                            && !name.contains("-Anddea")
                            && !name.contains("-Patched")
                        {
                            let p = entry.path();
                            let p_check = p.clone();
                            let valid = tokio::task::spawn_blocking(move || {
                                crate::apkmirror::validate_apk_file(&p_check)
                            })
                            .await
                            .ok()
                            .and_then(Result::ok)
                            .unwrap_or(false);
                            if valid {
                                stock_apk = p.to_string_lossy().to_string();
                                if installed_version == "Unknown" {
                                    let mut clean = p
                                        .file_stem()
                                        .unwrap_or_default()
                                        .to_string_lossy()
                                        .to_string();
                                    if let Some(pos) = clean.rfind('-') {
                                        clean = clean[pos + 1..].to_string();
                                    }
                                    if clean.chars().any(|c| c.is_ascii_digit()) {
                                        installed_version = clean;
                                    }
                                }
                                break;
                            }
                        }
                    }
                }
                if stock_apk != "Not found" {
                    break;
                }
            }
        }
    }

    (
        StatusCode::OK,
        Json(json!({
            "package_name": pkg,
            "installed_version": installed_version,
            "stock_apk_path": stock_apk
        })),
    )
        .into_response()
}

pub(crate) async fn get_youtube_info() -> impl IntoResponse {
    get_app_info(axum::extract::Query(AppQuery {
        pkg: Some("com.google.android.youtube".to_string()),
    }))
    .await
}

pub(crate) async fn install_jre(State(state): State<AppState>) -> impl IntoResponse {
    let state_clone = state.clone();
    tokio::spawn(async move {
        let selection = read_storage_selection(&state_clone).await;
        let workspace = selection
            .as_ref()
            .and_then(|value| value.get("workspacePath"))
            .and_then(Value::as_str)
            .map(PathBuf::from);
        let _ = crate::jre::ensure_jre_installed(&state_clone, None, workspace.as_deref()).await;
    });

    (
        StatusCode::ACCEPTED,
        Json(json!({ "message": "JRE installation started" })),
    )
}

pub(crate) async fn start_patch(
    State(state): State<AppState>,
    Json(mut payload): Json<PatchRequest>,
) -> impl IntoResponse {
    if state.is_patching() {
        return (
            StatusCode::CONFLICT,
            Json(json!({ "error": "A patching job is already currently running." })),
        );
    }

    let plan_id = match payload.download_plan_id.as_deref() {
        Some(value) if !value.is_empty() => value,
        _ => {
            return (
                StatusCode::PRECONDITION_REQUIRED,
                Json(json!({"error":"Download preflight is required"})),
            )
        }
    };
    let plan = state.download_plans.write().await.remove(plan_id);
    let plan = match plan {
        Some(value) => value,
        None => {
            return (
                StatusCode::PRECONDITION_FAILED,
                Json(json!({"error":"Download plan is missing or already used"})),
            )
        }
    };
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    let selection = read_storage_selection(&state).await.unwrap_or(Value::Null);
    let payload_fingerprint = match payload.configuration_fingerprint() {
        Ok(value) => value,
        Err(error) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({"error": error, "code": "invalid_patch_configuration"})),
            )
        }
    };
    let valid = plan
        .get("expiresAt")
        .and_then(Value::as_u64)
        .is_some_and(|expires| expires >= now)
        && plan.get("packageName").and_then(Value::as_str) == Some(payload.package_name.as_str())
        && plan.get("targetVersion").and_then(Value::as_str)
            == Some(payload.target_version.as_str())
        && plan.get("patchBundleUrl").and_then(Value::as_str)
            == payload.patch_bundle_url.as_deref()
        && plan.get("patchBundleSha256").and_then(Value::as_str)
            == payload.patch_bundle_sha256.as_deref()
        && plan.get("requestFingerprint").and_then(Value::as_str)
            == Some(payload_fingerprint.as_str())
        && plan.get("workspaceLocationId").and_then(Value::as_str)
            == payload.workspace_location_id.as_deref()
        && plan.get("outputLocationId").and_then(Value::as_str)
            == payload.output_location_id.as_deref()
        && plan.get("inputApkPath").and_then(Value::as_str) == payload.input_apk_path.as_deref()
        && plan.get("workspacePath").and_then(Value::as_str)
            == selection.get("workspacePath").and_then(Value::as_str)
        && plan.get("outputPath").and_then(Value::as_str)
            == selection.get("outputPath").and_then(Value::as_str);
    if !valid {
        return (
            StatusCode::PRECONDITION_FAILED,
            Json(
                json!({"error":"The resource plan has expired or folders/inputs changed. Re-check resources before starting.", "code":"plan_changed"}),
            ),
        );
    }

    payload.prepared_workspace = plan
        .get("workspacePath")
        .and_then(Value::as_str)
        .map(PathBuf::from);
    payload.prepared_output = plan
        .get("outputPath")
        .and_then(Value::as_str)
        .map(PathBuf::from);
    if state
        .is_patching
        .compare_exchange(
            false,
            true,
            std::sync::atomic::Ordering::SeqCst,
            std::sync::atomic::Ordering::SeqCst,
        )
        .is_err()
    {
        return (
            StatusCode::CONFLICT,
            Json(json!({"error":"Another process is already running", "code":"job_running"})),
        );
    }

    let state_clone = state.clone();
    tokio::spawn(async move {
        execute_patch_job(state_clone, payload).await;
    });

    (
        StatusCode::OK,
        Json(json!({ "message": "Patch process initiated successfully." })),
    )
}

pub(crate) async fn stream_logs(
    State(state): State<AppState>,
) -> Sse<impl Stream<Item = Result<Event, Infallible>>> {
    let rx = state.log_tx.subscribe();
    let stream = BroadcastStream::new(rx).filter_map(|item| match item {
        Ok(line) => Some(Ok(Event::default().data(line))),
        Err(_) => None,
    });

    let stream = futures_util::stream::once(async {
        Ok::<_, Infallible>(Event::default().data("STREAM_READY"))
    })
    .chain(stream);
    Sse::new(stream).keep_alive(KeepAlive::default())
}

pub(crate) async fn mount_apps(
    State(state): State<AppState>,
    Json(payload): Json<InstallRootRequest>,
) -> impl IntoResponse {
    let Some(path) = payload.apk_path else {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({"error":"Select a built APK to install"})),
        );
    };
    match crate::root_install::install(
        &state,
        &path,
        payload.install_on_boot,
        payload.config.as_ref(),
        payload.save_profile,
    )
    .await
    {
        Ok(result) => (StatusCode::OK, Json(result)),
        Err(error) => (
            StatusCode::PRECONDITION_FAILED,
            Json(json!({"success":false,"verified":false,"error":error})),
        ),
    }
}

pub(crate) async fn umount_apps(State(state): State<AppState>) -> impl IntoResponse {
    match crate::root_install::inspect_install(&state, true).await {
        Ok(result) => (StatusCode::OK, Json(result)),
        Err(error) => (
            StatusCode::PRECONDITION_FAILED,
            Json(json!({"error":error,"success":false})),
        ),
    }
}

pub(crate) async fn get_mount_status(State(state): State<AppState>) -> impl IntoResponse {
    match crate::root_install::inspect_install(&state, false).await {
        Ok(result) => (StatusCode::OK, Json(result)),
        Err(error) => (
            StatusCode::PRECONDITION_FAILED,
            Json(json!({"error":error,"verified":false})),
        ),
    }
}

#[derive(serde::Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ExportZipRequest {
    #[serde(default, alias = "apk_path")]
    pub apk_path: Option<String>,
    #[serde(default, alias = "selected_apks")]
    pub selected_apks: Vec<String>,
    #[serde(default)]
    pub config: Option<crate::module_maker::ModuleMakerConfig>,
    #[serde(default, alias = "save_profile")]
    pub save_profile: bool,
}

pub(crate) async fn get_module_config(State(state): State<AppState>) -> impl IntoResponse {
    let config = crate::module_maker::read_module_config(&state).await;
    Json(json!({
        "config": config,
        "defaults": {
            "versionCode": crate::module_maker::today_version_code(),
            "updateJsonUrl": crate::module_maker::DEFAULT_UPDATE_JSON_URL,
            "date": crate::module_maker::today_iso_date()
        }
    }))
}

pub(crate) async fn save_module_config_handler(
    State(state): State<AppState>,
    Json(config): Json<crate::module_maker::ModuleMakerConfig>,
) -> impl IntoResponse {
    match crate::module_maker::save_module_config(&state, &config).await {
        Ok(()) => (StatusCode::OK, Json(json!({ "success": true, "config": config }))),
        Err(e) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": e })),
        ),
    }
}

pub(crate) async fn get_module_candidates(State(state): State<AppState>) -> impl IntoResponse {
    let candidates = crate::module_maker::list_module_candidates(&state).await;
    Json(json!({ "candidates": candidates }))
}

pub(crate) async fn export_zip(
    State(state): State<AppState>,
    body: axum::body::Bytes,
) -> impl IntoResponse {
    let payload: ExportZipRequest = if body.is_empty() {
        ExportZipRequest::default()
    } else {
        match serde_json::from_slice(&body) {
            Ok(parsed) => parsed,
            Err(err) => {
                return (
                    StatusCode::BAD_REQUEST,
                    Json(json!({ "error": format!("Payload JSON modul tidak valid: {}", err) })),
                );
            }
        }
    };
    let selection = read_storage_selection(&state).await;
    let output_dir = selection
        .as_ref()
        .and_then(|value| value.get("outputPath"))
        .and_then(Value::as_str)
        .map(PathBuf::from)
        .unwrap_or_else(|| storage_defaults(&state).1);
    let workspace_dir = selection
        .as_ref()
        .and_then(|value| value.get("workspacePath").or_else(|| value.get("storagePath")))
        .and_then(Value::as_str)
        .map(PathBuf::from)
        .unwrap_or_else(|| storage_defaults(&state).0);
    if let Err(error) = ensure_writable_directory(&output_dir).await {
        return (
            StatusCode::PRECONDITION_FAILED,
            Json(json!({"error": error})),
        );
    }

    let allowed_roots: Vec<PathBuf> = [
        output_dir.clone(),
        workspace_dir.clone(),
        state.modpath.join("app"),
    ]
    .into_iter()
    .filter_map(|p| std::fs::canonicalize(p).ok())
    .collect();
    let is_allowed_apk = |p: &PathBuf| -> bool {
        if !p.is_file() || !p.extension().is_some_and(|e| e.eq_ignore_ascii_case("apk")) {
            return false;
        }
        let Ok(canon) = std::fs::canonicalize(p) else {
            return false;
        };
        allowed_roots.iter().any(|root| canon.starts_with(root))
    };

    let mut source_apks: Vec<PathBuf> = payload
        .selected_apks
        .iter()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .map(PathBuf::from)
        .filter(is_allowed_apk)
        .collect();

    if source_apks.is_empty() {
        let mut single: Option<PathBuf> = payload
            .apk_path
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(PathBuf::from)
            .filter(is_allowed_apk);
        if single.is_none() {
            if let Some(last) = state.last_build.read().await.as_ref() {
                if let Some(p) = last
                    .get("path")
                    .and_then(Value::as_str)
                    .map(PathBuf::from)
                    .filter(|p| p.is_file())
                {
                    single = Some(p);
                }
            }
        }
        let app_dir = state.modpath.join("app");
        if single.is_none() && app_dir.exists() {
            if let Ok(mut entries) = tokio::fs::read_dir(&app_dir).await {
                while let Ok(Some(entry)) = entries.next_entry().await {
                    let p = entry.path();
                    if p.extension().is_some_and(|ext| ext == "apk") {
                        single = Some(p);
                        break;
                    }
                }
            }
        }
        if let Some(p) = single {
            source_apks.push(p);
        }
    }

    if source_apks.is_empty() {
        return (
            StatusCode::NOT_FOUND,
            Json(
                json!({ "error": "No patched APK found yet. Run patching first or select an APK from Output." }),
            ),
        );
    }

    let saved_cfg = crate::module_maker::read_module_config(&state).await;
    let mut eff_cfg = crate::module_maker::merge_module_config(&saved_cfg, payload.config.as_ref());
    if payload.save_profile {
        if let Some(ref incoming) = payload.config {
            let _ = crate::module_maker::save_module_config(&state, incoming).await;
        }
    }

    let include_stock = eff_cfg.include_stock_apk.unwrap_or(true);
    let mut targets: Vec<crate::module_maker::ModuleAppTarget> = Vec::new();
    let mut seen_pkgs = std::collections::HashSet::new();

    for apk_file in &source_apks {
        let candidate_apk = apk_file.clone();
        let identity = match tokio::task::spawn_blocking(move || {
            crate::apk::inspect_apk_identity_fast(&candidate_apk)
        })
        .await
            {
                Ok(Ok(id)) => id,
                Ok(Err(e)) => {
                    return (
                        StatusCode::BAD_REQUEST,
                        Json(json!({ "error": format!("Invalid patched APK ({}): {}", apk_file.display(), e) })),
                    );
                }
                Err(e) => {
                    return (
                        StatusCode::INTERNAL_SERVER_ERROR,
                        Json(json!({ "error": e.to_string() })),
                    );
                }
            };
        if !crate::module_maker::is_safe_module_token(&identity.package, false)
            || !crate::module_maker::is_safe_module_token(&identity.version, true)
        {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({ "error": format!("Invalid APK package name or version for ZIP module ({})", identity.package) })),
            );
        }
        if !seen_pkgs.insert(identity.package.clone()) {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({ "error": format!("Duplicate package selected in one module: {}. Pick at most 1 APK per app.", identity.package) })),
            );
        }

        // Enrich missing source/tag/engine tokens from provenance JSON on first target.
        if targets.is_empty() && (eff_cfg.source.is_none() || eff_cfg.engine.is_none()) {
            let stem = apk_file.file_stem().and_then(|s| s.to_str()).unwrap_or_default();
            let prov_path = workspace_dir
                .join("metadata")
                .join(format!("{}.provenance.json", stem));
            if let Ok(bytes) = tokio::fs::read(&prov_path).await {
                if let Ok(prov) = serde_json::from_slice::<Value>(&bytes) {
                    if eff_cfg.source.is_none() {
                        eff_cfg.source = prov
                            .get("patchSource")
                            .or_else(|| prov.get("patch_source"))
                            .and_then(Value::as_str)
                            .map(str::to_string);
                    }
                    if eff_cfg.tag.is_none() {
                        eff_cfg.tag = prov
                            .get("patchTag")
                            .or_else(|| prov.get("patch_tag"))
                            .and_then(Value::as_str)
                            .map(str::to_string);
                    }
                    if eff_cfg.engine.is_none() {
                        eff_cfg.engine = prov.get("engine").and_then(Value::as_str).map(str::to_string);
                    }
                    if eff_cfg.patch_count.is_none() {
                        eff_cfg.patch_count = prov
                            .get("includedPatches")
                            .or_else(|| prov.get("included_patches"))
                            .and_then(Value::as_array)
                            .map(|a| a.len());
                    }
                }
            }
        }

        let stock_apk_path = if include_stock {
            crate::module_maker::find_matching_stock_apk(
                &state,
                &workspace_dir,
                &identity.package,
                &identity.version,
            )
            .await
        } else {
            None
        };

        targets.push(crate::module_maker::ModuleAppTarget {
            label: crate::module_maker::short_label_for_package(&identity.package),
            package_name: identity.package,
            version: identity.version,
            patched_apk_path: apk_file.clone(),
            stock_apk_path,
        });
    }

    let (module_id, _module_name, _version, _version_code, _author, _desc, export_filename, _) =
        crate::module_maker::resolve_effective_prop_and_zip_name(&targets, &eff_cfg);

    let stage_stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let stage_root = workspace_dir
        .join("cache/tmp")
        .join(format!("zip-export-{}-{}", std::process::id(), stage_stamp));
    let _ = tokio::fs::remove_dir_all(&stage_root).await;
    let meta_dir = stage_root.join("META-INF/com/google/android");
    let stage_app = stage_root.join("app");
    let stage_ori = stage_root.join("ori");
    for dir in [&meta_dir, &stage_app, &stage_ori] {
        if let Err(e) = tokio::fs::create_dir_all(dir).await {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "error": e.to_string() })),
            );
        }
    }

    let scripts = crate::module_maker::build_module_scripts(&targets, &eff_cfg);
    if let Err(e) = tokio::fs::write(meta_dir.join("update-binary"), scripts.update_binary).await {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": e.to_string() })),
        );
    }
    let _ = tokio::fs::write(meta_dir.join("updater-script"), scripts.updater_script).await;
    let _ = tokio::fs::write(stage_root.join("module.prop"), &scripts.module_prop).await;
    let _ = tokio::fs::write(stage_root.join("app_manifest.tsv"), &scripts.app_manifest_tsv).await;
    let _ = tokio::fs::write(stage_root.join("skip_mount"), b"").await;
    let _ = tokio::fs::write(stage_root.join("customize.sh"), &scripts.customize_sh).await;
    let _ = tokio::fs::write(stage_root.join("service.sh"), &scripts.service_sh).await;
    let _ = tokio::fs::write(stage_root.join("action.sh"), &scripts.action_sh).await;
    let _ = tokio::fs::write(stage_root.join("uninstall.sh"), &scripts.uninstall_sh).await;

    let mut stock_bundled_count = 0usize;
    for t in &targets {
        let id = crate::module_maker::module_identity_for_package(&t.package_name, &t.version);
        if let Err(e) = tokio::fs::copy(
            &t.patched_apk_path,
            stage_app.join(&id.patched_apk_filename),
        )
        .await
        {
            let _ = tokio::fs::remove_dir_all(&stage_root).await;
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "error": format!("Failed to copy APK into module ZIP: {}", e) })),
            );
        }
        if let Some(stock_src) = t.stock_apk_path.as_ref() {
            let ori_name = format!(
                "{}-{}.apk",
                t.package_name,
                crate::module_maker::sanitize_zip_slug(&t.version)
            );
            if tokio::fs::copy(stock_src, stage_ori.join(ori_name)).await.is_ok() {
                stock_bundled_count += 1;
            }
        }
    }

    let target_output_dir = if targets.len() == 1 {
        crate::patcher::app_output_dir(&output_dir, &targets[0].package_name)
    } else {
        output_dir.join(&module_id)
    };
    if let Err(error) = ensure_writable_directory(&target_output_dir).await {
        let _ = tokio::fs::remove_dir_all(&stage_root).await;
        return (
            StatusCode::PRECONDITION_FAILED,
            Json(json!({"error": error})),
        );
    }
    let export_path = target_output_dir.join(&export_filename);
    let pack_stage = stage_root.clone();
    let pack_out = export_path.clone();
    let handle = tokio::runtime::Handle::current();
    let pack_res = tokio::task::spawn_blocking(move || {
        handle.block_on(crate::cli::run_pack(pack_stage, Some(pack_out)))
    })
    .await
    .map_err(|e| anyhow::anyhow!("ZIP packer task failed: {}", e))
    .and_then(|res| res);
    let _ = tokio::fs::remove_dir_all(&stage_root).await;

    match pack_res {
        Ok(_) => {
            let mut update_json_path: Option<String> = None;
            if eff_cfg.generate_update_json.unwrap_or(false) {
                let uj_val = crate::module_maker::build_update_json_value(
                    &targets,
                    &eff_cfg,
                    &export_filename,
                );
                let uj_path = target_output_dir.join("update.json");
                if let Ok(pretty) = serde_json::to_vec_pretty(&uj_val) {
                    if tokio::fs::write(&uj_path, pretty).await.is_ok() {
                        update_json_path = Some(uj_path.to_string_lossy().to_string());
                    }
                }
            }
            let stock_bundled = stock_bundled_count == targets.len();
            state.log(format!(
                "ZIP module {} created: {} ({} app(s), base APK {}/{})",
                module_id,
                export_path.display(),
                targets.len(),
                stock_bundled_count,
                targets.len()
            ));
            (
                StatusCode::OK,
                Json(json!({
                    "success": true,
                    "path": export_path.to_string_lossy(),
                    "moduleId": module_id,
                    "stockBundled": stock_bundled,
                    "stockBundledCount": stock_bundled_count,
                    "appCount": targets.len(),
                    "package": targets[0].package_name,
                    "version": targets[0].version,
                    "moduleProp": scripts.module_prop,
                    "updateJsonPath": update_json_path
                })),
            )
        }
        Err(e) => {
            state.log(format!("✗ Failed to create module ZIP: {}", e));
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "error": format!("Pack failed: {}", e) })),
            )
        }
    }
}

#[derive(serde::Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub(crate) struct InstallRootRequest {
    #[serde(default, alias = "apk_path")]
    pub apk_path: Option<String>,
    #[serde(default = "default_install_on_boot", alias = "install_on_boot")]
    pub install_on_boot: bool,
    #[serde(default)]
    pub config: Option<crate::module_maker::ModuleMakerConfig>,
    #[serde(default, alias = "save_profile")]
    pub save_profile: bool,
}

fn default_install_on_boot() -> bool {
    true
}

pub(crate) async fn install_root(
    state: State<AppState>,
    payload: Json<InstallRootRequest>,
) -> impl IntoResponse {
    mount_apps(state, payload).await
}

#[cfg(test)]
mod zip_export_tests {
    use crate::module_maker::{
        build_module_scripts, module_identity_for_package, ModuleAppTarget, ModuleMakerConfig,
    };
    use std::path::PathBuf;

    #[test]
    fn android_package_validation_blocks_injection() {
        assert!(super::is_valid_android_pkg("com.google.android.youtube"));
        assert!(super::is_valid_android_pkg("anddea.youtube"));
        assert!(!super::is_valid_android_pkg("com.example.app'; id; echo '"));
        assert!(!super::is_valid_android_pkg("com.example.app$(id)"));
        assert!(!super::is_valid_android_pkg("singleword"));
        assert!(!super::is_valid_android_pkg(""));
    }

    #[test]
    fn youtube_module_identity_matches_rvext_convention() {
        let yt = module_identity_for_package("com.google.android.youtube", "21.39.525");
        assert_eq!(yt.module_id, "YouTube-RVext");
        assert_eq!(yt.module_name, "YouTube RVext");
        assert_eq!(yt.patched_apk_filename, "YouTube-RVext-21.39.525.apk");
        assert_eq!(yt.zip_filename, "YouTube-RVext-v21.39.525.zip");
        assert_eq!(yt.clean_ver, "21.39.525");

        let music = module_identity_for_package("com.google.android.apps.youtube.music", "8.10.52");
        assert_eq!(music.module_id, "YTMusic-RVext");
        assert_eq!(music.module_name, "YTMusic RVext");
        assert_eq!(music.patched_apk_filename, "YTMusic-RVext-8.10.52.apk");
        assert_eq!(music.zip_filename, "YTMusic-RVext-v8.10.52.zip");
    }

    #[test]
    fn module_scripts_enforce_base_install_bind_mount_and_inode_verification() {
        let targets = vec![ModuleAppTarget {
            package_name: "com.google.android.youtube".into(),
            version: "21.39.525".into(),
            label: "YouTube".into(),
            patched_apk_path: PathBuf::from("/tmp/yt.apk"),
            stock_apk_path: Some(PathBuf::from("/tmp/yt-stock.apk")),
        }];
        let scripts = build_module_scripts(&targets, &ModuleMakerConfig::default());
        assert!(scripts.update_binary.contains("install_module"));
        assert_eq!(scripts.updater_script, "#MAGISK\n");
        assert!(scripts.module_prop.contains("id=YouTube-RVext"));
        assert!(scripts.customize_sh.contains("mount -o bind \"$RVAPK\" \"$STOCKAPK\""));
        assert!(scripts.customize_sh.contains("stat -c '%d:%i'"));
        assert!(scripts.customize_sh.contains("touch \"$MODPATH/skip_mount\""));
        assert!(scripts.customize_sh.contains("install_base_apk_for"));
        assert!(scripts.service_sh.contains("flock -x 9"));
        assert!(scripts.service_sh.contains("pm install -r -d"));
        assert!(scripts.service_sh.contains("mount -o bind \"$RVAPK\" \"$STOCKAPK\""));
        assert!(scripts.service_sh.contains("UPDATE $TBL SET auto_update=2"));
        assert!(scripts.action_sh.contains("monkey -p \"$FIRST_PKG\""));
        assert!(scripts.uninstall_sh.contains("umount -l"));
        assert!(!scripts.customize_sh.contains("com.example.app2"));
    }
}
