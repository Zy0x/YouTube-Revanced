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

pub(crate) async fn get_app_info(
    axum::extract::Query(query): axum::extract::Query<AppQuery>,
) -> impl IntoResponse {
    let pkg = query
        .pkg
        .unwrap_or_else(|| "com.google.android.youtube".to_string());
    #[allow(unused_mut)]
    let mut installed_version = "Unknown".to_string();
    #[allow(unused_mut)]
    let mut stock_apk = "Not found".to_string();

    #[cfg(unix)]
    {
        let ver_cmd = format!(
            "/system/bin/su -c 'dumpsys package {pkg} 2>/dev/null | grep versionName | cut -d= -f2 | head -n 1' 2>/dev/null || su -c 'dumpsys package {pkg} 2>/dev/null | grep versionName | cut -d= -f2 | head -n 1' 2>/dev/null || dumpsys package {pkg} 2>/dev/null | grep versionName | cut -d= -f2 | head -n 1",
            pkg = pkg
        );
        if let Ok(ver) = run_shell_command(&ver_cmd).await {
            let v = ver.trim();
            if !v.is_empty() {
                installed_version = v.to_string();
            }
        }
        let path_cmd = format!(
            "/system/bin/su -c 'pm path {pkg} 2>/dev/null | grep base | cut -d: -f2 | head -n 1' 2>/dev/null || su -c 'pm path {pkg} 2>/dev/null | grep base | cut -d: -f2 | head -n 1' 2>/dev/null || pm path {pkg} 2>/dev/null | grep base | cut -d: -f2 | head -n 1",
            pkg = pkg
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
                            && name.ends_with(".apk")
                            && !name.contains("test-")
                            && !name.contains("-Anddea")
                            && !name.contains("-Patched")
                        {
                            let p = entry.path();
                            if let Ok(true) = crate::apkmirror::validate_apk_file(&p) {
                                stock_apk = p.to_string_lossy().to_string();
                                if installed_version == "Unknown" {
                                    let mut clean = name.replace(".apk", "");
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

    Json(json!({
        "package_name": pkg,
        "installed_version": installed_version,
        "stock_apk_path": stock_apk
    }))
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
                json!({"error":"Rencana resource sudah kedaluwarsa atau folder/input berubah. Periksa resource kembali sebelum memulai.", "code":"plan_changed"}),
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
            Json(json!({"error":"Proses lain masih berjalan", "code":"job_running"})),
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
            Json(json!({"error":"Pilih satu APK hasil build yang akan dipasang"})),
        );
    };
    match crate::root_install::install(&state, &path, payload.install_on_boot).await {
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

fn is_safe_module_token(text: &str, allow_dash: bool) -> bool {
    !text.is_empty()
        && text
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '_' || (allow_dash && c == '-'))
}

fn sanitize_zip_slug(text: &str) -> String {
    let cleaned: String = text
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '.' || c == '_' || c == '-' {
                c
            } else {
                '-'
            }
        })
        .collect();
    let trimmed = cleaned.trim_matches('-');
    if trimmed.is_empty() {
        "patched".to_string()
    } else {
        trimmed.to_string()
    }
}

fn module_identity_for_package(pkg: &str, ver: &str) -> (String, String, String, String, String) {
    let safe_ver = sanitize_zip_slug(ver);
    if pkg == "com.google.android.youtube" {
        (
            "YouTube-RVX".to_string(),
            "YouTube RVX".to_string(),
            format!("YouTubeRevanced-{}.apk", safe_ver),
            format!("RVX-YouTube-{}-Module.zip", safe_ver),
            ver.to_string(),
        )
    } else {
        let short_label = match pkg {
            "com.google.android.apps.youtube.music" => "YouTubeMusic",
            "com.reddit.frontpage" => "Reddit",
            "com.twitter.android" => "X-Twitter",
            "com.zhiliaoapp.musically" | "com.ss.android.ugc.trill" => "TikTok",
            "com.instagram.android" => "Instagram",
            "com.spotify.music" => "Spotify",
            _ => pkg,
        };
        (
            format!("rvx_patcher_{}", pkg.replace('.', "_")),
            format!("RVext Patcher - {}", short_label),
            format!("{}-{}-RVX.apk", pkg, safe_ver),
            format!("RVX-{}-{}-Module.zip", sanitize_zip_slug(short_label), safe_ver),
            ver.to_string(),
        )
    }
}

struct ModuleZipScripts {
    update_binary: &'static str,
    updater_script: &'static str,
    module_prop: String,
    customize_sh: String,
    service_sh: String,
    action_sh: String,
    uninstall_sh: String,
}

fn build_module_zip_scripts(
    pkg: &str,
    ver: &str,
    module_id: &str,
    module_name: &str,
    patched_apk_filename: &str,
) -> ModuleZipScripts {
    let update_binary = "#!/sbin/sh\numask 022\nui_print() { echo \"$1\"; }\nrequire_new_magisk() {\n  ui_print \"*******************************\"\n  ui_print \" Please install Magisk v20.4+! \"\n  ui_print \"*******************************\"\n  exit 1\n}\nOUTFD=$2\nZIPFILE=$3\nmount /data 2>/dev/null\n[ -f /data/adb/magisk/util_functions.sh ] || require_new_magisk\n. /data/adb/magisk/util_functions.sh\n[ \"${MAGISK_VER_CODE:-0}\" -lt 20400 ] && require_new_magisk\ninstall_module\nexit 0\n";
    let module_prop = format!(
        "id={}\nname={}\nversion=v{}\nversionCode=1\nauthor=RVext Patcher\ndescription=Modul mount {} v{} hasil patch lokal RVext Patcher\n",
        module_id, module_name, ver, module_name, ver
    );
    let customize_sh = format!(
        r#"#!/system/bin/sh
SKIPUNZIP=0

if [ "${{BOOTMODE:-false}}" = "false" ]; then
  ui_print "- Pemasangan lewat TWRP tidak didukung"
  ui_print "- Pasang modul ini melalui Magisk / KernelSU / APatch Manager"
  abort "- Membatalkan pemasangan !!"
fi

PKGNAME='{pkg}'
RVAPPVER='{ver}'
RVAPK="$MODPATH/app/{patched}"

unmount_pkg() {{
  grep -F "/$PKGNAME" /proc/mounts 2>/dev/null | while read -r LINE; do
    MP=$(printf '%s\n' "$LINE" | awk '{{print $2}}')
    [ -n "$MP" ] && (umount "$MP" 2>/dev/null || umount -l "$MP" 2>/dev/null || true)
  done
  CUR_PATH=$(pm path "$PKGNAME" 2>/dev/null | sed -n 's/^package://p' | head -n 1)
  [ -n "$CUR_PATH" ] && (umount "$CUR_PATH" 2>/dev/null || umount -l "$CUR_PATH" 2>/dev/null || true)
}}

install_base_apk() {{
  BASE_APK=""
  for CAND in "$MODPATH"/ori/*.apk "$MODPATH"/youtube/*.apk; do
    if [ -f "$CAND" ]; then
      BASE_APK="$CAND"
      break
    fi
  done
  [ -n "$BASE_APK" ] || return 1
  ui_print "- Memasang APK dasar $PKGNAME v$RVAPPVER..."
  SESSION=$(pm install-create -r -d 2>/dev/null | grep -oE '[0-9]+' | head -n 1 || true)
  if [ -n "$SESSION" ]; then
    SIZE=$(stat -c '%s' "$BASE_APK" 2>/dev/null || wc -c < "$BASE_APK" 2>/dev/null | tr -d ' \n')
    if pm install-write -S "$SIZE" "$SESSION" base.apk "$BASE_APK" >/dev/null 2>&1 || pm install-write "$SESSION" base.apk "$BASE_APK" >/dev/null 2>&1; then
      if pm install-commit "$SESSION" >/dev/null 2>&1; then
        return 0
      fi
    fi
    pm install-abandon "$SESSION" >/dev/null 2>&1 || true
  fi
  TMP_BASE="/data/local/tmp/rvx-base-$PKGNAME.apk"
  cp "$BASE_APK" "$TMP_BASE"
  chmod 644 "$TMP_BASE"
  OUT=$(pm install -r -d "$TMP_BASE" 2>&1) || true
  rm -f "$TMP_BASE"
  printf '%s\n' "$OUT" | grep -qx 'Success'
}}

ui_print "- Memasang modul $PKGNAME v$RVAPPVER (via bind-mount)"
unmount_pkg

if [ -d "$MODPATH/youtube" ]; then
  mkdir -p "$MODPATH/ori"
  for OLD in "$MODPATH"/youtube/*.apk; do
    [ -f "$OLD" ] && mv "$OLD" "$MODPATH/ori/" 2>/dev/null || true
  done
  rmdir "$MODPATH/youtube" 2>/dev/null || true
fi

STOCKAPPVER=$(dumpsys package "$PKGNAME" 2>/dev/null | sed -n 's/^[[:space:]]*versionName=//p' | head -n 1)
PKGCOUNT=$(pm path "$PKGNAME" 2>/dev/null | grep -c '^package:' || true)

if [ -z "$STOCKAPPVER" ] || [ "$STOCKAPPVER" != "$RVAPPVER" ] || [ "$PKGCOUNT" != "1" ]; then
  if ! install_base_apk; then
    ui_print "- APK dasar $PKGNAME v$RVAPPVER belum terpasang (terpasang: ${{STOCKAPPVER:-tidak ada}}, split count: $PKGCOUNT)"
    abort "- Pasang APK stok v$RVAPPVER terlebih dahulu atau ekspor ulang modul dengan cache APK dasar!"
  fi
  STOCKAPPVER=$(dumpsys package "$PKGNAME" 2>/dev/null | sed -n 's/^[[:space:]]*versionName=//p' | head -n 1)
  PKGCOUNT=$(pm path "$PKGNAME" 2>/dev/null | grep -c '^package:' || true)
fi

if [ "$STOCKAPPVER" != "$RVAPPVER" ] || [ "$PKGCOUNT" != "1" ]; then
  ui_print "- Versi atau tipe APK tidak cocok: terpasang=$STOCKAPPVER (count=$PKGCOUNT), target=$RVAPPVER"
  abort "- Membatalkan pemasangan agar aplikasi tidak crash !!"
fi

[ -f "$RVAPK" ] || abort "- APK hasil patch tidak ditemukan di modul: $RVAPK"
STOCKAPK=$(pm path "$PKGNAME" 2>/dev/null | sed -n 's/^package://p' | head -n 1)
[ -n "$STOCKAPK" ] && [ -f "$STOCKAPK" ] || abort "- Jalur base.apk target $PKGNAME tidak ditemukan!"

unmount_pkg
chmod 644 "$RVAPK"
chown system:system "$RVAPK" 2>/dev/null || true
chcon u:object_r:apk_data_file:s0 "$RVAPK" 2>/dev/null || true
mount -o bind "$RVAPK" "$STOCKAPK" || abort "- Gagal melakukan bind-mount ke $STOCKAPK"

[ "$(stat -c '%d:%i' "$RVAPK")" = "$(stat -c '%d:%i' "$STOCKAPK")" ] || abort "- Verifikasi inode bind-mount gagal!"
am force-stop "$PKGNAME" 2>/dev/null || true
touch "$MODPATH/skip_mount"

if [ -e /data/local/tmp/magisk ]; then
  ui_print "- TempRoot terdeteksi; mode wait_until_login diaktifkan saat boot."
  touch "$MODPATH/.temproot"
fi

rm -rf "/data/adb/service.d/mount_$PKGNAME.sh" 2>/dev/null || true
if [ "$PKGNAME" = "com.google.android.youtube" ]; then
  rm -rf /data/adb/revanced /data/adb/service.d/*revanced*.sh /data/adb/service.d/*youtube*.sh /data/adb/post-fs-data.d/*revanced*.sh /data/adb/post-fs-data.d/*youtube*.sh 2>/dev/null || true
fi

chmod 755 "$MODPATH/service.sh" "$MODPATH/action.sh" "$MODPATH/uninstall.sh" 2>/dev/null || true
ui_print "- Bind-mount aktif dan terverifikasi untuk $PKGNAME v$RVAPPVER!"
ui_print "- Membuka aplikasi dalam 2 detik..."
sleep 2
monkey -p "$PKGNAME" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1 || true
"#,
        pkg = pkg,
        ver = ver,
        patched = patched_apk_filename
    );

    let service_sh = format!(
        r#"#!/system/bin/sh
MODPATH=${{0%/*}}
PKGNAME='{pkg}'
RVAPPVER='{ver}'
RVAPK="$MODPATH/app/{patched}"

(
  flock -x 9 2>/dev/null || true
  N=0
  until [ "$(getprop sys.boot_completed)" = "1" ]; do
    N=$((N + 1)); [ "$N" -lt 120 ] || exit 1
    sleep 2
  done

  if [ -e /data/local/tmp/magisk ] || [ -f "$MODPATH/.temproot" ]; then
    while [ -n "$(dumpsys window policy 2>/dev/null | grep mInputRestricted=true)" ]; do sleep 2; done
    while [ ! -d "/sdcard/Android" ]; do sleep 2; done
    sleep 60
  else
    sleep 3
  fi

  [ -f "$RVAPK" ] || exit 1

  STOCKAPPVER=$(dumpsys package "$PKGNAME" 2>/dev/null | sed -n 's/^[[:space:]]*versionName=//p' | head -n 1)
  PKGCOUNT=$(pm path "$PKGNAME" 2>/dev/null | grep -c '^package:' || true)

  if [ "$STOCKAPPVER" != "$RVAPPVER" ] || [ "$PKGCOUNT" != "1" ]; then
    for BASE_APK in "$MODPATH"/ori/*.apk "$MODPATH"/youtube/*.apk; do
      [ -f "$BASE_APK" ] || continue
      TMP_BASE="/data/local/tmp/rvx-boot-$PKGNAME.apk"
      cp "$BASE_APK" "$TMP_BASE"
      chmod 644 "$TMP_BASE"
      pm install -r -d "$TMP_BASE" >/dev/null 2>&1 || true
      rm -f "$TMP_BASE"
      break
    done
    STOCKAPPVER=$(dumpsys package "$PKGNAME" 2>/dev/null | sed -n 's/^[[:space:]]*versionName=//p' | head -n 1)
    PKGCOUNT=$(pm path "$PKGNAME" 2>/dev/null | grep -c '^package:' || true)
  fi

  [ "$STOCKAPPVER" = "$RVAPPVER" ] && [ "$PKGCOUNT" = "1" ] || exit 1
  STOCKAPK=$(pm path "$PKGNAME" 2>/dev/null | sed -n 's/^package://p' | head -n 1)
  [ -n "$STOCKAPK" ] && [ -f "$STOCKAPK" ] || exit 1

  if [ "$(stat -c '%d:%i' "$RVAPK" 2>/dev/null)" != "$(stat -c '%d:%i' "$STOCKAPK" 2>/dev/null)" ]; then
    while grep -Fq " $STOCKAPK " /proc/mounts 2>/dev/null; do
      umount "$STOCKAPK" 2>/dev/null || umount -l "$STOCKAPK" 2>/dev/null || break
    done
    chmod 644 "$RVAPK"
    chown system:system "$RVAPK" 2>/dev/null || true
    chcon u:object_r:apk_data_file:s0 "$RVAPK" 2>/dev/null || true
    mount -o bind "$RVAPK" "$STOCKAPK" || exit 1
  fi

  [ "$(stat -c '%d:%i' "$RVAPK")" = "$(stat -c '%d:%i' "$STOCKAPK")" ] || exit 1
  am force-stop "$PKGNAME" 2>/dev/null || true
  su -lp 2000 -c "cmd notification post -S bigtext -t 'RVext Module' tag '✅ $PKGNAME v$RVAPPVER siap digunakan'" >/dev/null 2>&1 || true
) 9>"$MODPATH/.rvx-mount.lock"
"#,
        pkg = pkg,
        ver = ver,
        patched = patched_apk_filename
    );

    let action_sh = format!(
        r#"#!/system/bin/sh
MODPATH=${{0%/*}}
PKGNAME='{pkg}'
RVAPPVER='{ver}'
RVAPK="$MODPATH/app/{patched}"

[ -f "$RVAPK" ] || {{ echo "ERROR: APK modul tidak ditemukan ($RVAPK)"; exit 1; }}
STOCKAPPVER=$(dumpsys package "$PKGNAME" 2>/dev/null | sed -n 's/^[[:space:]]*versionName=//p' | head -n 1)
PKGCOUNT=$(pm path "$PKGNAME" 2>/dev/null | grep -c '^package:' || true)

echo "Package : $PKGNAME"
echo "Device  : ${{STOCKAPPVER:-Belum terpasang}} (split=$PKGCOUNT)"
echo "Module  : $RVAPPVER"

if [ "$STOCKAPPVER" != "$RVAPPVER" ] || [ "$PKGCOUNT" != "1" ]; then
  BASE_APK=""
  for CAND in "$MODPATH"/ori/*.apk "$MODPATH"/youtube/*.apk; do
    if [ -f "$CAND" ]; then
      BASE_APK="$CAND"
      break
    fi
  done
  if [ -n "$BASE_APK" ]; then
    echo "Memasang ulang APK dasar v$RVAPPVER..."
    TMP_BASE="/data/local/tmp/rvx-action-$PKGNAME.apk"
    cp "$BASE_APK" "$TMP_BASE"
    chmod 644 "$TMP_BASE"
    pm install -r -d "$TMP_BASE" || {{ rm -f "$TMP_BASE"; exit 1; }}
    rm -f "$TMP_BASE"
  else
    echo "ERROR: APK dasar tidak tersedia dan versi perangkat tidak cocok."
    exit 1
  fi
fi

STOCKAPK=$(pm path "$PKGNAME" 2>/dev/null | sed -n 's/^package://p' | head -n 1)
[ -n "$STOCKAPK" ] && [ -f "$STOCKAPK" ] || {{ echo "ERROR: Jalur APK target tidak ditemukan"; exit 1; }}

while grep -Fq " $STOCKAPK " /proc/mounts 2>/dev/null; do
  umount "$STOCKAPK" 2>/dev/null || umount -l "$STOCKAPK" 2>/dev/null || break
done
chmod 644 "$RVAPK"
chown system:system "$RVAPK" 2>/dev/null || true
chcon u:object_r:apk_data_file:s0 "$RVAPK" 2>/dev/null || true
mount -o bind "$RVAPK" "$STOCKAPK" || {{ echo "ERROR: Bind-mount gagal"; exit 1; }}
[ "$(stat -c '%d:%i' "$RVAPK")" = "$(stat -c '%d:%i' "$STOCKAPK")" ] || {{ echo "ERROR: Inode mount tidak cocok"; exit 1; }}
am force-stop "$PKGNAME" 2>/dev/null || true
echo "SUCCESS: $PKGNAME v$RVAPPVER berhasil di-mount! Membuka aplikasi..."
sleep 1
monkey -p "$PKGNAME" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1 || true
"#,
        pkg = pkg,
        ver = ver,
        patched = patched_apk_filename
    );

    let uninstall_sh = format!(
        r#"#!/system/bin/sh
PKGNAME='{pkg}'
grep -F "/$PKGNAME" /proc/mounts 2>/dev/null | while read -r LINE; do
  MP=$(printf '%s\n' "$LINE" | awk '{{print $2}}')
  [ -n "$MP" ] && (umount "$MP" 2>/dev/null || umount -l "$MP" 2>/dev/null || true)
done
STOCK_PATH=$(pm path "$PKGNAME" 2>/dev/null | sed -n 's/^package://p' | head -n 1)
if [ -n "$STOCK_PATH" ]; then
  umount "$STOCK_PATH" 2>/dev/null || umount -l "$STOCK_PATH" 2>/dev/null || true
fi
am force-stop "$PKGNAME" 2>/dev/null || true
"#,
        pkg = pkg
    );

    ModuleZipScripts {
        update_binary,
        updater_script: "#MAGISK\n",
        module_prop,
        customize_sh,
        service_sh,
        action_sh,
        uninstall_sh,
    }
}

pub(crate) async fn export_zip(
    State(state): State<AppState>,
    body: axum::body::Bytes,
) -> impl IntoResponse {
    let payload: InstallRootRequest = serde_json::from_slice(&body).unwrap_or_default();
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

    let mut source_apk: Option<PathBuf> = payload
        .apk_path
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(PathBuf::from)
        .filter(|p| p.is_file() && p.extension().is_some_and(|e| e == "apk"));
    if source_apk.is_none() {
        if let Some(last) = state.last_build.read().await.as_ref() {
            if let Some(p) = last
                .get("path")
                .and_then(Value::as_str)
                .map(PathBuf::from)
                .filter(|p| p.is_file())
            {
                source_apk = Some(p);
            }
        }
    }
    let app_dir = state.modpath.join("app");
    if source_apk.is_none() && app_dir.exists() {
        if let Ok(mut entries) = tokio::fs::read_dir(&app_dir).await {
            while let Ok(Some(entry)) = entries.next_entry().await {
                let p = entry.path();
                if p.extension().is_some_and(|ext| ext == "apk") {
                    source_apk = Some(p);
                    break;
                }
            }
        }
    }

    let Some(apk_file) = source_apk else {
        return (
            StatusCode::NOT_FOUND,
            Json(
                json!({ "error": "APK hasil patch belum ditemukan. Jalankan patch terlebih dahulu." }),
            ),
        );
    };

    let candidate_apk = apk_file.clone();
    let identity = match tokio::task::spawn_blocking(move || crate::apk::inspect_apk(&candidate_apk))
        .await
    {
        Ok(Ok(id)) => id,
        Ok(Err(e)) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({ "error": format!("APK hasil patch tidak valid: {}", e) })),
            );
        }
        Err(e) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "error": e.to_string() })),
            );
        }
    };
    if !is_safe_module_token(&identity.package, false) || !is_safe_module_token(&identity.version, true)
    {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Identitas paket atau versi APK tidak valid untuk modul ZIP" })),
        );
    }

    let pkg = &identity.package;
    let ver = &identity.version;
    let (module_id, module_name, patched_apk_filename, export_filename, safe_ver) =
        module_identity_for_package(pkg, ver);

    let stage_root = workspace_dir.join("cache/tmp/zip-export");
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

    let scripts = build_module_zip_scripts(
        pkg,
        &safe_ver,
        &module_id,
        &module_name,
        &patched_apk_filename,
    );
    if let Err(e) = tokio::fs::write(meta_dir.join("update-binary"), scripts.update_binary).await {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": e.to_string() })),
        );
    }
    let _ = tokio::fs::write(meta_dir.join("updater-script"), scripts.updater_script).await;
    let _ = tokio::fs::write(stage_root.join("module.prop"), scripts.module_prop).await;
    let _ = tokio::fs::write(stage_root.join("skip_mount"), b"").await;
    let _ = tokio::fs::write(stage_root.join("customize.sh"), scripts.customize_sh).await;
    let _ = tokio::fs::write(stage_root.join("service.sh"), scripts.service_sh).await;
    let _ = tokio::fs::write(stage_root.join("action.sh"), scripts.action_sh).await;
    let _ = tokio::fs::write(stage_root.join("uninstall.sh"), scripts.uninstall_sh).await;

    if let Err(e) = tokio::fs::copy(&apk_file, stage_app.join(&patched_apk_filename)).await {
        let _ = tokio::fs::remove_dir_all(&stage_root).await;
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": format!("Gagal menyalin APK ke paket ZIP: {}", e) })),
        );
    }

    // Bundle matching validated stock APK into ori/ so mount-on-boot & clean flashes work standalone.
    let mut stock_bundled = false;
    let cached_stock = crate::apk::cache_path(&workspace_dir.join("cache"), pkg, ver);
    let mut stock_candidates = vec![cached_stock];
    for legacy_dir in [state.modpath.join("ori"), state.modpath.join("youtube")] {
        if let Ok(mut entries) = tokio::fs::read_dir(&legacy_dir).await {
            while let Ok(Some(entry)) = entries.next_entry().await {
                let path = entry.path();
                if path.extension().is_some_and(|e| e == "apk") {
                    stock_candidates.push(path);
                }
            }
        }
    }
    for cand in stock_candidates {
        if !cand.is_file() {
            continue;
        }
        let check_path = cand.clone();
        let expected_pkg = pkg.clone();
        let expected_ver = ver.clone();
        let valid = tokio::task::spawn_blocking(move || {
            crate::apk::validate_target(&check_path, &expected_pkg, &expected_ver)
        })
        .await
        .ok()
        .and_then(Result::ok)
        .is_some();
        if valid {
            let ori_name = format!("{}-{}.apk", pkg, sanitize_zip_slug(ver));
            if tokio::fs::copy(&cand, stage_ori.join(ori_name)).await.is_ok() {
                stock_bundled = true;
                break;
            }
        }
    }

    let app_output = crate::patcher::app_output_dir(&output_dir, pkg);
    if let Err(error) = ensure_writable_directory(&app_output).await {
        let _ = tokio::fs::remove_dir_all(&stage_root).await;
        return (
            StatusCode::PRECONDITION_FAILED,
            Json(json!({"error": error})),
        );
    }
    let export_path = app_output.join(&export_filename);
    let pack_res = crate::cli::run_pack(stage_root.clone(), Some(export_path.clone())).await;
    let _ = tokio::fs::remove_dir_all(&stage_root).await;

    match pack_res {
        Ok(_) => {
            state.log(format!(
                "Modul ZIP siap flash dibuat: {} (APK dasar {})",
                export_path.display(),
                if stock_bundled {
                    "disertakan"
                } else {
                    "tidak ditemukan di cache"
                }
            ));
            (
                StatusCode::OK,
                Json(json!({
                    "success": true,
                    "path": export_path.to_string_lossy(),
                    "stockBundled": stock_bundled,
                    "package": pkg,
                    "version": ver
                })),
            )
        }
        Err(e) => {
            state.log(format!("✗ Gagal membuat ZIP modul: {}", e));
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "error": format!("Pack failed: {}", e) })),
            )
        }
    }
}

#[derive(serde::Deserialize, Default)]
pub(crate) struct InstallRootRequest {
    #[serde(default)]
    pub apk_path: Option<String>,
    #[serde(default = "default_install_on_boot")]
    pub install_on_boot: bool,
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
    use super::{build_module_zip_scripts, module_identity_for_package};

    #[test]
    fn youtube_module_identity_matches_canonical_mount_id() {
        let (id, name, patched, zip_name, ver) =
            module_identity_for_package("com.google.android.youtube", "21.39.525");
        assert_eq!(id, "YouTube-RVX");
        assert_eq!(name, "YouTube RVX");
        assert_eq!(patched, "YouTubeRevanced-21.39.525.apk");
        assert_eq!(zip_name, "RVX-YouTube-21.39.525-Module.zip");
        assert_eq!(ver, "21.39.525");

        let (m_id, m_name, m_patched, m_zip, _) =
            module_identity_for_package("com.google.android.apps.youtube.music", "8.10.52");
        assert_eq!(m_id, "rvx_patcher_com_google_android_apps_youtube_music");
        assert_eq!(m_name, "RVext Patcher - YouTubeMusic");
        assert_eq!(
            m_patched,
            "com.google.android.apps.youtube.music-8.10.52-RVX.apk"
        );
        assert_eq!(m_zip, "RVX-YouTubeMusic-8.10.52-Module.zip");
    }

    #[test]
    fn module_scripts_enforce_base_install_bind_mount_and_inode_verification() {
        let scripts = build_module_zip_scripts(
            "com.google.android.youtube",
            "21.39.525",
            "YouTube-RVX",
            "YouTube RVX",
            "YouTubeRevanced-21.39.525.apk",
        );
        assert!(scripts.update_binary.contains("install_module"));
        assert_eq!(scripts.updater_script, "#MAGISK\n");
        assert!(scripts.module_prop.contains("id=YouTube-RVX"));
        assert!(scripts.customize_sh.contains("mount -o bind \"$RVAPK\" \"$STOCKAPK\""));
        assert!(scripts.customize_sh.contains("stat -c '%d:%i'"));
        assert!(scripts.customize_sh.contains("touch \"$MODPATH/skip_mount\""));
        assert!(scripts.customize_sh.contains("install_base_apk"));
        assert!(scripts.service_sh.contains("flock -x 9"));
        assert!(scripts.service_sh.contains("pm install -r -d"));
        assert!(scripts.service_sh.contains("mount -o bind \"$RVAPK\" \"$STOCKAPK\""));
        assert!(scripts.action_sh.contains("monkey -p \"$PKGNAME\""));
        assert!(scripts.uninstall_sh.contains("umount -l"));
        assert!(!scripts.customize_sh.contains("com.example.app2"));
    }
}
