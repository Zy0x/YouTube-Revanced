use super::storage::{
    directory_size, ensure_writable_directory, path_available_bytes, read_storage_selection,
    storage_defaults,
};
use crate::patcher::PatchRequest;
use crate::state::AppState;
use crate::utils::get_java_binary_in;
use axum::{
    extract::{Multipart, State},
    http::{header, StatusCode},
    response::{IntoResponse, Json, Response},
};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

async fn remote_content_length(client: &reqwest::Client, url: &str) -> Option<u64> {
    if let Ok(response) = client
        .head(url)
        .timeout(std::time::Duration::from_secs(8))
        .send()
        .await
    {
        if response.status().is_success() {
            if let Some(len) = response
                .headers()
                .get(header::CONTENT_LENGTH)
                .and_then(|v| v.to_str().ok())
                .and_then(|s| s.parse::<u64>().ok())
                .filter(|&n| n > 0)
            {
                return Some(len);
            }
        }
    }

    // Fallback for servers/CDNs that reject HEAD or omit Content-Length on HEAD.
    let response = client
        .get(url)
        .header(header::RANGE, "bytes=0-0")
        .timeout(std::time::Duration::from_secs(8))
        .send()
        .await
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    if let Some(range) = response
        .headers()
        .get(header::CONTENT_RANGE)
        .and_then(|v| v.to_str().ok())
    {
        if let Some(total) = range.rsplit('/').next().and_then(|s| s.parse::<u64>().ok()) {
            if total > 0 {
                return Some(total);
            }
        }
    }
    response
        .headers()
        .get(header::CONTENT_LENGTH)
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.parse::<u64>().ok())
        .filter(|&n| n > 0)
}

pub(crate) async fn create_download_plan(
    State(state): State<AppState>,
    Json(request): Json<PatchRequest>,
) -> Response {
    let selection = match read_storage_selection(&state).await {
        Some(value) => value,
        None => return (StatusCode::PRECONDITION_REQUIRED, Json(json!({"error": "Select workspace and output folders first", "code": "storage_required"}))).into_response(),
    };
    let workspace_id = request.workspace_location_id.as_deref().unwrap_or_default();
    let output_id = request.output_location_id.as_deref().unwrap_or_default();
    let sel_storage_id = selection.get("storageId").and_then(Value::as_str);
    let sel_ws_id = selection
        .get("workspaceId")
        .and_then(Value::as_str)
        .or(sel_storage_id);
    let sel_out_id = selection
        .get("outputId")
        .and_then(Value::as_str)
        .or(sel_storage_id);
    if (!workspace_id.is_empty()
        && sel_ws_id != Some(workspace_id)
        && sel_storage_id != Some(workspace_id))
        || (!output_id.is_empty()
            && sel_out_id != Some(output_id)
            && sel_storage_id != Some(output_id))
    {
        return (
            StatusCode::CONFLICT,
            Json(json!({"error": "Storage selection changed", "code": "storage_changed"})),
        )
            .into_response();
    }
    let workspace = PathBuf::from(
        selection
            .get("workspacePath")
            .or_else(|| selection.get("storagePath"))
            .and_then(Value::as_str)
            .unwrap_or_default(),
    );
    let output = PathBuf::from(
        selection
            .get("outputPath")
            .or_else(|| selection.get("storagePath"))
            .and_then(Value::as_str)
            .unwrap_or_default(),
    );
    if ensure_writable_directory(&workspace).await.is_err()
        || ensure_writable_directory(&output).await.is_err()
    {
        return (StatusCode::PRECONDITION_FAILED, Json(json!({"error": "Selected storage location is not writable", "code": "storage_unwritable"}))).into_response();
    }
    let cache = workspace.join("cache");
    let _ = tokio::fs::create_dir_all(&cache).await;
    let bundle_url = request.patch_bundle_url.as_deref().unwrap_or_default();
    if bundle_url.is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({"error": "Bundle source is not available yet"})),
        )
            .into_response();
    }
    if let Some(expected) = request
        .patch_bundle_sha256
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        if let Err(error) = crate::patcher::validate_sha256(expected) {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({"error": error, "code": "invalid_bundle_hash"})),
            )
                .into_response();
        }
    }
    let request_fingerprint = match request.configuration_fingerprint() {
        Ok(value) => value,
        Err(error) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({"error": error})),
            )
                .into_response()
        }
    };
    let is_local_bundle = crate::patcher_io::parse_local_bundle_id(bundle_url).is_some();
    let is_reseam = crate::reseam_runner::uses_reseam(&request, bundle_url);
    let bundle_name = if is_reseam {
        "patches.reseam"
    } else {
        "patches.mpp"
    };
    let bundle_path = if is_local_bundle {
        match crate::patcher_io::local_bundle_path(&cache, bundle_url) {
            Ok(p) => p,
            Err(error) => {
                return (
                    StatusCode::BAD_REQUEST,
                    Json(json!({"error": error, "code": "invalid_local_bundle"})),
                )
                    .into_response();
            }
        }
    } else {
        cache.join(bundle_name)
    };
    let bundle_marker = cache.join(format!("{}.url", bundle_name));
    let cached_bundle_url = if is_local_bundle {
        bundle_url.to_string()
    } else {
        tokio::fs::read_to_string(&bundle_marker)
            .await
            .unwrap_or_default()
    };
    let reseam_bin = if is_reseam {
        crate::reseam_runner::resolve_reseam_binary(&state)
    } else {
        None
    };
    let bundle_structure_ok = if is_reseam {
        crate::reseam_runner::validate_reseam_bundle(
            reseam_bin.as_deref(),
            &bundle_path,
            request.reseam_public_key.as_deref(),
        )
        .await
        .is_ok()
    } else {
        crate::patcher::validate_downloaded_patch_bundle(&bundle_path)
            .await
            .is_ok()
    };
    if is_local_bundle && (!bundle_path.is_file() || !bundle_structure_ok) {
        return (
            StatusCode::PRECONDITION_FAILED,
            Json(json!({"error": "Local patch bundle is missing or corrupted. Re-pick the .mpp / .reseam file.", "code": "bundle_unavailable"})),
        )
            .into_response();
    }
    let bundle_cached = bundle_path.is_file()
        && cached_bundle_url.trim() == bundle_url
        && bundle_structure_ok
        && crate::patcher::verify_file_sha256(&bundle_path, request.patch_bundle_sha256.as_deref())
            .await
            .is_ok();
    let include_notifier = crate::patcher::should_include_update_notifier(&request, is_reseam);
    let needs_morphe_runtime = !is_reseam || include_notifier;
    let cli_path = if needs_morphe_runtime {
        cache.join("morphe-cli.jar")
    } else {
        reseam_bin
            .clone()
            .unwrap_or_else(|| state.modpath.join("bin/reseam"))
    };
    let cli_cached = if needs_morphe_runtime {
        crate::dependencies::cli_valid(&cli_path).await.is_ok()
    } else {
        match reseam_bin.as_deref() {
            Some(bin) => crate::reseam_runner::probe_reseam(bin).await.is_ok(),
            None => false,
        }
    };
    let java = if needs_morphe_runtime {
        get_java_binary_in(&state.modpath, Some(&workspace))
    } else {
        None
    };
    let jre_cached = if needs_morphe_runtime {
        match java.as_ref() {
            Some(java) => crate::dependencies::probe_java(java).await.is_ok(),
            None => false,
        }
    } else {
        true
    };
    let app_alias = request.package_name.as_str();
    let stock_mode = if request.stock_mode.as_deref() == Some("custom") {
        "custom"
    } else {
        "auto"
    };
    let custom_input = if stock_mode == "custom" {
        request
            .input_apk_path
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
    } else {
        None
    };
    let force_redownload = stock_mode == "auto" && request.force_redownload_stock;
    let installed_input = if stock_mode == "auto" && !force_redownload {
        request
            .installed_apk_path
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
    } else {
        None
    };
    let apk_found = if stock_mode == "custom" && custom_input.is_none() {
        None
    } else {
        crate::apk::find_local_stock_with_kind(
            &state,
            &request.package_name,
            &request.target_version,
            &cache,
            custom_input,
            installed_input,
            force_redownload,
        )
        .await
    };
    let apk_local = apk_found.as_ref().map(|(path, _)| path.clone());
    let apk_source = match (&apk_found, stock_mode, force_redownload) {
        (Some((_, kind)), _, _) => kind.as_str(),
        (None, "custom", _) => "custom-missing",
        (None, _, true) => "redownload",
        (None, _, false) => "download",
    };
    let apk_cached_name = apk_local
        .as_ref()
        .and_then(|p| p.file_name())
        .map(|n| n.to_string_lossy().to_string());
    let apk_can_redownload = stock_mode == "auto"
        && (force_redownload
            || matches!(
                apk_found.as_ref().map(|(_, k)| *k),
                Some(
                    crate::apk::StockSourceKind::Cached
                        | crate::apk::StockSourceKind::ImportedCustom
                        | crate::apk::StockSourceKind::ModuleOri
                        | crate::apk::StockSourceKind::InstalledStock
                )
            ));

    let (bundle_size, cli_size, jre_size, remote_apk_size) = tokio::join!(
        async {
            if bundle_cached {
                tokio::fs::metadata(&bundle_path)
                    .await
                    .ok()
                    .map(|m| m.len())
            } else if is_local_bundle {
                request.patch_bundle_size.filter(|&n| n > 0)
            } else {
                match remote_content_length(&state.client, bundle_url).await {
                    Some(size) => Some(size),
                    None => request.patch_bundle_size.filter(|&n| n > 0),
                }
            }
        },
        async {
            if !needs_morphe_runtime {
                tokio::fs::metadata(&cli_path).await.ok().map(|m| m.len())
            } else if cli_cached {
                tokio::fs::metadata(&cli_path).await.ok().map(|m| m.len())
            } else {
                remote_content_length(&state.client, crate::patcher::MORPHE_CLI_URL).await
            }
        },
        async {
            if !needs_morphe_runtime || jre_cached {
                None
            } else {
                remote_content_length(&state.client, crate::jre::JRE_DOWNLOAD_URL).await
            }
        },
        async {
            if stock_mode == "custom" || apk_local.is_some() {
                None
            } else {
                crate::apkmirror::probe_remote_apk_size(
                    &state.client,
                    &request.package_name,
                    &request.target_version,
                )
                .await
            }
        },
    );
    let apk_size = match apk_local.as_ref() {
        Some(path) => tokio::fs::metadata(path).await.ok().map(|m| m.len()),
        None => None,
    };
    let apk_abis = match apk_local.as_ref() {
        Some(path) => {
            let p = path.clone();
            tokio::task::spawn_blocking(move || crate::apk::inspect_apk_abis(&p))
                .await
                .unwrap_or_default()
        }
        None => Vec::new(),
    };
    let apk_is_universal = apk_abis.iter().any(|a| a == "arm64-v8a")
        && apk_abis.iter().any(|a| a == "armeabi-v7a")
        && apk_abis.iter().any(|a| a == "x86")
        && apk_abis.iter().any(|a| a == "x86_64");
    let apk_abi_warning = if !apk_abis.is_empty() && !apk_is_universal {
        Some(format!(
            "Single/partial ABI stock APK ({}). Devices outside these ABIs will not install the output.",
            apk_abis.join(", ")
        ))
    } else {
        None
    };
    let metadata_size = request.manifest_bytes.filter(|&n| n > 0).unwrap_or(0);
    let jre_home = java
        .as_ref()
        .and_then(|path| path.parent())
        .and_then(|path| path.parent())
        .map(PathBuf::from)
        .unwrap_or_else(|| state.modpath.join("jre"));
    let jre_stored_size = directory_size(&jre_home).await;
    let mut known_download_bytes = 0_u64;
    let mut unknown_size_count = 0_u64;
    let mut item = |id: &str,
                    label: &str,
                    state_name: &str,
                    download_size: Option<u64>,
                    stored_size: Option<u64>,
                    destination: &Path,
                    network_required: bool| {
        if network_required {
            if let Some(size) = download_size {
                known_download_bytes = known_download_bytes.saturating_add(size);
            } else {
                unknown_size_count += 1;
            }
        }
        json!({
            "id": id, "label": label, "state": state_name,
            "downloadBytes": download_size, "storedBytes": stored_size,
            "destination": destination.to_string_lossy(),
            "sizeSource": if stored_size.is_some() { "local-file" } else if download_size.is_some() { "remote-head" } else { "unavailable" }
        })
    };
    let stock_cache_path = crate::apk::stock_cache_dir(&cache);
    let mut items = vec![
        json!({"id":"metadata", "label":"Compatibility metadata", "state":"ready", "downloadBytes":0, "storedBytes": metadata_size, "destination":"Session memory", "sizeSource":"manifest"}),
        item(
            "bundle",
            "Patch bundle",
            if bundle_cached { "cached" } else { "download" },
            if bundle_cached { Some(0) } else { bundle_size },
            if bundle_cached { bundle_size } else { None },
            &bundle_path,
            !bundle_cached,
        ),
        if include_notifier {
            item(
                "update-notifier",
                if is_reseam {
                    "GitHub Update Notifier (Non-root post-pass)"
                } else {
                    "GitHub Update Notifier (Non-root)"
                },
                "ready",
                Some(0),
                Some(crate::patcher::EMBEDDED_UPDATE_CHECK_MPP.len() as u64),
                Path::new("Bundled offline add-on"),
                false,
            )
        } else {
            json!({
                "id": "update-notifier",
                "label": "GitHub Update Notifier (Non-root)",
                "state": "not-needed",
                "downloadBytes": 0,
                "storedBytes": null
            })
        },
        item(
            "cli",
            if is_reseam && include_notifier {
                "Morphe Update-Check Helper"
            } else if is_reseam {
                "Reseam Native Engine"
            } else {
                "Morphe Engine"
            },
            if !needs_morphe_runtime {
                if cli_cached {
                    "ready"
                } else {
                    "required"
                }
            } else if cli_cached {
                "cached"
            } else {
                "download"
            },
            if !needs_morphe_runtime || cli_cached {
                Some(0)
            } else {
                cli_size
            },
            if cli_cached { cli_size } else { None },
            &cli_path,
            needs_morphe_runtime && !cli_cached,
        ),
        item(
            "jre",
            "Java Runtime",
            if !needs_morphe_runtime {
                "not-needed"
            } else if jre_cached {
                "ready"
            } else {
                "download"
            },
            if !needs_morphe_runtime || jre_cached {
                Some(0)
            } else {
                jre_size
            },
            if !needs_morphe_runtime { None } else { jre_stored_size },
            &jre_home,
            needs_morphe_runtime && !jre_cached,
        ),
        item(
            "apk",
            &format!("APK {}", app_alias),
            if apk_local.is_some() {
                "cached"
            } else if stock_mode == "custom" {
                "custom-required"
            } else {
                "required"
            },
            if apk_local.is_some() || stock_mode == "custom" {
                Some(0)
            } else {
                remote_apk_size
            },
            apk_size,
            apk_local
                .as_deref()
                .unwrap_or(stock_cache_path.as_path()),
            stock_mode == "auto" && apk_local.is_none(),
        ),
        json!({"id":"module-copy", "label":"Active module copy", "state": if request.is_root {"generated"} else {"not-needed"}, "downloadBytes":0, "storedBytes":null, "destination":state.modpath.join("app").to_string_lossy(), "sizeSource":"generated-after-patch"}),
        json!({"id":"output", "label":"Final output", "state":"generated", "downloadBytes":0, "storedBytes":null, "destination":output.to_string_lossy(), "sizeSource":"generated-after-patch"}),
    ];
    let hash_is_pinned = request
        .patch_bundle_sha256
        .as_deref()
        .is_some_and(|value| !value.trim().is_empty());
    items.push(json!({
        "id":"bundle-integrity",
        "label":"Patch bundle integrity",
        "state": if hash_is_pinned { "ready" } else { "unverified" },
        "detail": if hash_is_pinned {
            "Source SHA-256 will be verified before patching."
        } else {
            "Source did not provide a SHA-256 digest. Archive structure will be checked and the actual hash recorded, though cryptographic origin cannot be verified."
        }
    }));
    let workspace_available = path_available_bytes(&workspace);
    if workspace_available > 0 && known_download_bytes > workspace_available {
        return (StatusCode::from_u16(507).unwrap(), Json(json!({
            "error":"Insufficient workspace storage for the known download size",
            "requiredBytes":known_download_bytes, "availableBytes":workspace_available, "code":"insufficient_storage"
        }))).into_response();
    }
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default();
    let plan_id = format!("{:x}{:x}", now.as_nanos(), std::process::id());
    let expires_at = now.as_secs() + 600;
    let record = json!({
        "planId": plan_id, "expiresAt": expires_at,
        "packageName": request.package_name, "targetVersion": request.target_version,
        "patchBundleUrl": request.patch_bundle_url,
        "patchBundleSha256": request.patch_bundle_sha256,
        "requestFingerprint": request_fingerprint,
        "workspaceLocationId": workspace_id, "outputLocationId": output_id,
        "workspacePath": workspace.to_string_lossy(), "outputPath": output.to_string_lossy(),
        "inputApkPath": request.input_apk_path,
    });
    let mut plans = state.download_plans.write().await;
    plans.retain(|_, value| {
        value
            .get("expiresAt")
            .and_then(Value::as_u64)
            .is_some_and(|expires| expires >= now.as_secs())
    });
    plans.insert(plan_id.clone(), record);
    drop(plans);
    let manual_download_url =
        crate::apkmirror::apkmirror_release_url(&request.package_name, &request.target_version);
    let direct_download_available =
        apk_local.is_some() || stock_mode == "custom" || remote_apk_size.is_some();
    (StatusCode::OK, Json(json!({
        "planId": plan_id, "expiresAt": expires_at, "items": items,
        "knownDownloadBytes": known_download_bytes, "unknownSizeCount": unknown_size_count,
        "stockMode": stock_mode,
        "apkSource": apk_source,
        "apkCachedPath": apk_local.as_ref().map(|p| p.to_string_lossy().to_string()),
        "apkCachedName": apk_cached_name,
        "apkCanRedownload": apk_can_redownload,
        "directDownloadAvailable": direct_download_available,
        "manualDownloadUrl": manual_download_url,
        "forceRedownloadStock": force_redownload,
        "apkAbis": apk_abis,
        "apkIsUniversal": apk_is_universal,
        "apkAbiWarning": apk_abi_warning,
        "workspace": {"id": workspace_id, "path": workspace.to_string_lossy(), "availableBytes": workspace_available},
        "output": {"id": output_id, "path": output.to_string_lossy(), "availableBytes": path_available_bytes(&output)},
        "storage": {"id": sel_storage_id.unwrap_or(workspace_id), "path": workspace.to_string_lossy(), "availableBytes": workspace_available}
    }))).into_response()
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct StockDownloadRequest {
    pub package_name: String,
    pub target_version: String,
    #[serde(default)]
    pub force_redownload: bool,
}

pub(crate) async fn download_stock_apk(
    State(state): State<AppState>,
    Json(req): Json<StockDownloadRequest>,
) -> impl IntoResponse {
    let selection = read_storage_selection(&state).await;
    let workspace = selection
        .as_ref()
        .and_then(|v| v.get("workspacePath").or_else(|| v.get("storagePath")))
        .and_then(Value::as_str)
        .map(PathBuf::from)
        .unwrap_or_else(|| storage_defaults(&state).0);
    let cache = workspace.join("cache");
    let stock_dir = crate::apk::stock_cache_dir(&cache);
    let _ = tokio::fs::create_dir_all(&stock_dir).await;

    let app_alias = match req.package_name.as_str() {
        "com.google.android.youtube" => "YouTube",
        "com.google.android.apps.youtube.music" => "YouTubeMusic",
        "com.reddit.frontpage" => "Reddit",
        "com.twitter.android" => "Twitter",
        _ => req.package_name.split('.').last().unwrap_or("App"),
    };

    let target_file = crate::apk::cache_path(&cache, &req.package_name, &req.target_version);
    if req.force_redownload {
        crate::apk::remove_cached_stock_files(&cache, &req.package_name, &req.target_version).await;
    } else if let Some((existing, _)) = crate::apk::find_local_stock_with_kind(
        &state,
        &req.package_name,
        &req.target_version,
        &cache,
        None,
        None,
        false,
    )
    .await
    {
        state.log(format!(
            "✅ Clean stock APK already cached: {}",
            existing.display()
        ));
        return (
            StatusCode::OK,
            Json(json!({
                "success": true,
                "cached": true,
                "path": existing.to_string_lossy(),
                "message": "Clean stock APK is already cached"
            })),
        )
            .into_response();
    }

    state.log(format!(
        "📥 Starting auto search & download for {} v{} APK...",
        app_alias, req.target_version
    ));
    let state_clone = state.clone();
    let pkg = req.package_name.clone();
    let ver = req.target_version.clone();
    let target_clone = target_file.clone();

    tokio::spawn(async move {
        match crate::apkmirror::download_stock_apk_multi_source(
            &state_clone,
            &pkg,
            &ver,
            &target_clone,
        )
        .await
        {
            Ok(p) => {
                state_clone.log(format!("🎉 Stock APK downloaded: {}", p.display()));
            }
            Err(e) => {
                state_clone.log(format!("❌ Failed to download Stock APK: {}", e));
            }
        }
    });

    (
        StatusCode::ACCEPTED,
        Json(json!({
            "success": true,
            "status": "downloading",
            "targetPath": target_file.to_string_lossy(),
            "message": "APK download started in background"
        })),
    )
        .into_response()
}

pub(crate) async fn import_local_apk(
    State(state): State<AppState>,
    mut multipart: Multipart,
) -> Response {
    struct PartCleanup(Option<PathBuf>);
    impl Drop for PartCleanup {
        fn drop(&mut self) {
            if let Some(path) = self.0.take() {
                let _ = std::fs::remove_file(path);
            }
        }
    }

    let selection = read_storage_selection(&state).await;
    let workspace = selection
        .as_ref()
        .and_then(|v| v.get("workspacePath").or_else(|| v.get("storagePath")))
        .and_then(Value::as_str)
        .map(PathBuf::from)
        .unwrap_or_else(|| storage_defaults(&state).0);
    let cache = workspace.join("cache");
    if let Err(err) = tokio::fs::create_dir_all(&cache).await {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({"error": format!("Failed to prepare cache folder: {}", err)})),
        )
            .into_response();
    }
    let mut expected_pkg = String::new();
    let mut expected_ver = String::new();
    let mut import_kind = String::from("custom");
    let mut saved_part: Option<PathBuf> = None;
    let mut part_guard = PartCleanup(None);

    while let Ok(Some(mut field)) = multipart.next_field().await {
        let name = field.name().unwrap_or_default().to_string();
        if name == "packageName" {
            expected_pkg = field.text().await.unwrap_or_default().trim().to_string();
        } else if name == "targetVersion" {
            expected_ver = field.text().await.unwrap_or_default().trim().to_string();
        } else if name == "kind" {
            import_kind = field.text().await.unwrap_or_default().trim().to_ascii_lowercase();
        } else if name == "file" {
            let custom_dir = crate::apk::custom_stock_cache_dir(&cache);
            let _ = tokio::fs::create_dir_all(&custom_dir).await;
            let stamp = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos();
            let part = custom_dir.join(format!("import-{}.apk.part", stamp));
            part_guard.0 = Some(part.clone());
            let mut out = match tokio::fs::File::create(&part).await {
                Ok(f) => f,
                Err(err) => {
                    return (
                        StatusCode::INTERNAL_SERVER_ERROR,
                        Json(
                            json!({"error": format!("Failed to save temporary file: {}", err)}),
                        ),
                    )
                        .into_response();
                }
            };
            loop {
                match field.chunk().await {
                    Ok(Some(chunk)) => {
                        if let Err(err) =
                            tokio::io::AsyncWriteExt::write_all(&mut out, &chunk).await
                        {
                            return (
                                StatusCode::INTERNAL_SERVER_ERROR,
                                Json(json!({"error": format!("Failed to write APK file: {}", err)})),
                            )
                                .into_response();
                        }
                    }
                    Ok(None) => break,
                    Err(err) => {
                        return (
                            StatusCode::BAD_REQUEST,
                            Json(json!({"error": format!("APK upload interrupted: {}", err)})),
                        )
                            .into_response();
                    }
                }
            }
            if let Err(err) = tokio::io::AsyncWriteExt::flush(&mut out).await {
                return (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(json!({"error": format!("Failed to finalize APK file: {}", err)})),
                )
                    .into_response();
            }
            saved_part = Some(part);
        }
    }

    let Some(part_path) = saved_part else {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({"error": "No APK file found in upload."})),
        )
            .into_response();
    };

    let inspect_path = part_path.clone();
    let identity =
        match tokio::task::spawn_blocking(move || crate::apk::inspect_apk(&inspect_path)).await {
            Ok(Ok(id)) => id,
            Ok(Err(err)) => {
                let _ = tokio::fs::remove_file(&part_path).await;
                return (StatusCode::BAD_REQUEST, Json(json!({"error": err}))).into_response();
            }
            Err(err) => {
                let _ = tokio::fs::remove_file(&part_path).await;
                return (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(json!({"error": err.to_string()})),
                )
                    .into_response();
            }
        };

    if !expected_pkg.is_empty() && identity.package != expected_pkg {
        let _ = tokio::fs::remove_file(&part_path).await;
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({
                "error": format!(
                    "APK contains package {}, not the selected {}.",
                    identity.package, expected_pkg
                )
            })),
        )
            .into_response();
    }
    if !expected_ver.is_empty() && identity.version != expected_ver {
        let _ = tokio::fs::remove_file(&part_path).await;
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({
                "error": format!(
                    "APK contains version {}, while you selected {}.",
                    identity.version, expected_ver
                )
            })),
        )
            .into_response();
    }

    let check_patched_path = part_path.clone();
    let check_pkg = identity.package.clone();
    let check_res = tokio::task::spawn_blocking(move || {
        if let Some(marker) = crate::apk::detect_patched_apk_marker(&check_patched_path) {
            return Err(format!(
                "This APK is already patched (found {}). Select a clean, unmodified stock APK instead.",
                marker
            ));
        }
        crate::apk::verify_stock_signer(&check_patched_path, &check_pkg)
    })
    .await;
    match check_res {
        Ok(Ok(())) => {}
        Ok(Err(reason)) => {
            return (StatusCode::BAD_REQUEST, Json(json!({ "error": reason }))).into_response();
        }
        Err(err) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "error": format!("APK integrity check failed: {}", err) })),
            )
                .into_response();
        }
    }

    let ext = crate::apk::detect_stock_extension(&part_path);
    let final_path = if import_kind == "auto" {
        crate::apk::cache_path_with_ext(&cache, &identity.package, &identity.version, ext)
    } else {
        crate::apk::custom_cache_path_with_ext(&cache, &identity.package, &identity.version, ext)
    };
    if let Some(parent) = final_path.parent() {
        let _ = tokio::fs::create_dir_all(parent).await;
    }
    #[cfg(windows)]
    if final_path.exists() {
        let _ = tokio::fs::remove_file(&final_path).await;
    }
    if let Err(err) = tokio::fs::rename(&part_path, &final_path).await {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({"error": format!("Failed to save APK to cache: {}", err)})),
        )
            .into_response();
    }
    part_guard.0 = None;
    let size = tokio::fs::metadata(&final_path)
        .await
        .map(|m| m.len())
        .unwrap_or(0);
    (
        StatusCode::OK,
        Json(json!({
            "status": "cached",
            "stockMode": if import_kind == "auto" { "auto" } else { "custom" },
            "packageName": identity.package,
            "version": identity.version,
            "path": final_path.to_string_lossy(),
            "size": size
        })),
    )
        .into_response()
}
