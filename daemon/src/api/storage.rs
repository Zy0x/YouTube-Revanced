use crate::state::AppState;
use axum::{
    extract::{Query, State},
    http::StatusCode,
    response::{IntoResponse, Json, Response},
};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

pub(crate) const STORAGE_CONFIG_FILE: &str = "config/storage.json";

pub(crate) fn runtime_has_root_access() -> bool {
    #[cfg(unix)]
    {
        // This check runs on request paths. Spawning `id -u` from a Tokio
        // worker can stall the Android native-translation runtime and prevent
        // the HTTP server from answering even its health checks.
        std::fs::read_to_string("/proc/self/status")
            .ok()
            .and_then(|status| effective_uid(&status))
            .is_some_and(|effective_uid| effective_uid == 0)
    }
    #[cfg(not(unix))]
    {
        false
    }
}

fn effective_uid(status: &str) -> Option<u32> {
    status.lines().find_map(|line| {
        let mut values = line.strip_prefix("Uid:")?.split_whitespace();
        values.nth(1)?.parse::<u32>().ok()
    })
}

#[cfg(test)]
mod runtime_tests {
    #[test]
    fn reads_effective_uid_without_spawning_a_process() {
        assert_eq!(
            super::effective_uid("Name:\ttest\nUid:\t1000\t0\t0\t0\n"),
            Some(0)
        );
        assert_eq!(
            super::effective_uid("Uid:\t1000\t1000\t1000\t1000\n"),
            Some(1000)
        );
        assert_eq!(super::effective_uid("Name:\ttest\n"), None);
    }
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
#[allow(dead_code)]
pub(crate) struct StorageSelectionInput {
    workspace_id: Option<String>,
    output_id: Option<String>,
    workspace_path: Option<String>,
    output_path: Option<String>,
    storage_id: Option<String>,
    storage_path: Option<String>,
}

#[derive(serde::Deserialize)]
pub(crate) struct StorageBrowseQuery {
    kind: String,
    path: Option<String>,
}

pub(crate) fn storage_defaults(state: &AppState) -> (PathBuf, PathBuf) {
    // A non-root Android wrapper can build inside its own sandbox without
    // requesting broad access to shared storage at startup.
    if std::env::var("RVX_STANDALONE_APP").as_deref() == Ok("1") && !runtime_has_root_access() {
        let private = state.modpath.join("storage");
        return (private.join("Workspace"), private.join("Output"));
    }
    let sdcard = Path::new("/sdcard");
    if sdcard.exists() {
        let root = PathBuf::from("/sdcard/Rvext");
        return (root.join("Workspace"), root.join("Output"));
    }
    if let Ok(profile) = std::env::var("USERPROFILE") {
        let root = PathBuf::from(profile).join("Documents").join("Rvext");
        return (root.join("Workspace"), root.join("Output"));
    }
    let private = state.modpath.join("storage");
    (private.join("Workspace"), private.join("Output"))
}

fn storage_config_path(state: &AppState) -> PathBuf {
    state.modpath.join(STORAGE_CONFIG_FILE)
}

pub(crate) async fn read_storage_selection(state: &AppState) -> Option<Value> {
    tokio::fs::read(storage_config_path(state))
        .await
        .ok()
        .and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok())
}

pub(crate) fn path_available_bytes(path: &Path) -> u64 {
    fs2::available_space(path).unwrap_or(0)
}

pub(crate) async fn directory_size(path: &Path) -> Option<u64> {
    if !path.exists() {
        return None;
    }
    let mut total = 0_u64;
    let mut pending = vec![path.to_path_buf()];
    while let Some(directory) = pending.pop() {
        let mut entries = tokio::fs::read_dir(directory).await.ok()?;
        while let Some(entry) = entries.next_entry().await.ok()? {
            let metadata = entry.metadata().await.ok()?;
            if metadata.is_dir() {
                pending.push(entry.path());
            } else {
                total = total.saturating_add(metadata.len());
            }
        }
    }
    Some(total)
}

fn safe_storage_path(state: &AppState, raw: &str, kind: &str) -> Result<PathBuf, String> {
    let value = raw.trim();
    if value.is_empty() {
        return Err(format!("{} path is empty", kind));
    }
    let path = PathBuf::from(value);
    if !path.is_absolute() {
        return Err(format!("{} path must be absolute", kind));
    }
    if path
        .components()
        .any(|part| matches!(part, std::path::Component::ParentDir))
    {
        return Err("Folder path cannot contain '..'".to_string());
    }
    let text = path.to_string_lossy().replace('\\', "/");
    if text == "/"
        || text.starts_with("/proc/")
        || text.starts_with("/sys/")
        || text.starts_with("/dev/")
    {
        return Err(format!("{} path is not a writable storage location", kind));
    }
    let web = state.modpath.join("web");
    let webroot = state.modpath.join("webroot");
    if path.starts_with(&web) || path.starts_with(&webroot) {
        return Err("Workspace and output folders cannot be placed inside the public webroot".to_string());
    }
    Ok(path)
}

pub(crate) async fn ensure_writable_directory(path: &Path) -> Result<(), String> {
    tokio::fs::create_dir_all(path)
        .await
        .map_err(|error| format!("Failed to create folder {}: {}", path.display(), error))?;
    let marker = path.join(format!(".rvx-write-check-{}", std::process::id()));
    tokio::fs::write(&marker, b"ok").await.map_err(|error| {
        format!(
            "Folder {} is not writable by the build engine: {}",
            path.display(),
            error
        )
    })?;
    let _ = tokio::fs::remove_file(marker).await;
    Ok(())
}

fn storage_path_is_available(path: &Path) -> bool {
    if path.exists() {
        return path.is_dir()
            && std::fs::metadata(path)
                .map(|metadata| !metadata.permissions().readonly())
                .unwrap_or(false);
    }
    let mut parent = path.parent();
    while let Some(candidate) = parent {
        if candidate.exists() {
            return candidate.is_dir()
                && std::fs::metadata(candidate)
                    .map(|metadata| !metadata.permissions().readonly())
                    .unwrap_or(false);
        }
        parent = candidate.parent();
    }
    false
}

pub(crate) async fn get_storage_locations(State(state): State<AppState>) -> impl IntoResponse {
    let (default_workspace, default_output) = storage_defaults(&state);
    let standalone = std::env::var("RVX_STANDALONE_APP").as_deref() == Ok("1");
    let selection = read_storage_selection(&state).await;
    let mut locations = vec![json!({
        "id": "rvx-unified", "kind": "storage", "label": if standalone && default_workspace.starts_with(&state.modpath) { "App private folder (recommended)" } else { "RVext folder (recommended)" },
        "path": default_workspace.parent().unwrap_or(&default_workspace).to_string_lossy(), "recommended": true,
        "writable": storage_path_is_available(default_workspace.parent().unwrap_or(&default_workspace)),
        "availableBytes": path_available_bytes(&default_workspace)
    })];
    if Path::new("/sdcard/Revancify-Xisr").exists() {
        let xisr = PathBuf::from("/sdcard/Revancify-Xisr");
        locations.push(json!({
            "id": "xisr-unified", "kind": "storage", "label": "Revancify-Xisr folder",
            "path": xisr.to_string_lossy(), "recommended": false,
            "writable": storage_path_is_available(&xisr),
            "availableBytes": path_available_bytes(&xisr)
        }));
    }
    let mod_storage = state.modpath.join("storage");
    locations.push(json!({
        "id": "module-storage", "kind": "storage", "label": if standalone { "App private folder" } else { "Module storage" },
        "path": mod_storage.to_string_lossy(), "recommended": false,
        "writable": storage_path_is_available(&mod_storage),
        "availableBytes": path_available_bytes(&state.modpath)
    }));

    // Backward compatible workspace and output entries
    locations.push(json!({
        "id": "module-workspace", "kind": "workspace", "label": "Module workspace",
        "path": default_workspace.to_string_lossy(), "recommended": true,
        "writable": storage_path_is_available(&default_workspace),
        "availableBytes": path_available_bytes(&default_workspace)
    }));
    locations.push(json!({
        "id": "downloads", "kind": "output", "label": "Downloads folder",
        "path": default_output.to_string_lossy(), "recommended": true,
        "writable": storage_path_is_available(&default_output),
        "availableBytes": path_available_bytes(&default_output)
    }));
    locations.push(json!({
        "id": "module-output", "kind": "output", "label": "Module output",
        "path": state.modpath.join("output").to_string_lossy(), "recommended": false,
        "writable": storage_path_is_available(&state.modpath.join("output")),
        "availableBytes": path_available_bytes(&state.modpath)
    }));

    if let Some(saved) = selection.as_ref() {
        if let Some(path) = saved
            .get("storagePath")
            .or_else(|| saved.get("outputPath"))
            .and_then(Value::as_str)
        {
            let path_buf = PathBuf::from(path);
            locations.push(json!({
                "id": "custom-storage", "kind": "storage", "label": "Lokasi tersimpan",
                "path": path, "recommended": false, "writable": storage_path_is_available(&path_buf),
                "availableBytes": path_available_bytes(path_buf.parent().unwrap_or(&path_buf))
            }));
        }
    }

    let selection_valid = selection.as_ref().is_some_and(|saved| {
        ["workspacePath", "outputPath"].iter().all(|key| {
            saved
                .get(*key)
                .or_else(|| saved.get("storagePath"))
                .and_then(Value::as_str)
                .is_some_and(|raw| {
                    let path = PathBuf::from(raw);
                    path.is_dir() && storage_path_is_available(&path)
                })
        })
    });
    Json(
        json!({ "locations": locations, "selection": selection, "requiresSelection": !selection_valid }),
    )
}

fn storage_browse_roots(state: &AppState, kind: &str) -> Vec<PathBuf> {
    #[cfg(not(windows))]
    let _ = kind;
    let mut roots = Vec::new();

    #[cfg(windows)]
    {
        for letter in b'A'..=b'Z' {
            let root = PathBuf::from(format!("{}:\\", letter as char));
            if root.is_dir() {
                roots.push(root);
            }
        }
        if kind == "workspace" || kind == "storage" {
            roots.push(state.modpath.clone());
        }
        if let Ok(profile) = std::env::var("USERPROFILE") {
            roots.push(PathBuf::from(profile).join("Downloads"));
        }
    }

    #[cfg(not(windows))]
    {
        roots.push(PathBuf::from("/sdcard"));
        roots.push(PathBuf::from("/sdcard/Download"));
        let xisr = PathBuf::from("/sdcard/Revancify-Xisr");
        if xisr.exists() {
            roots.push(xisr);
        }
        let rvx = PathBuf::from("/sdcard/RVX-Patcher");
        if rvx.exists() {
            roots.push(rvx);
        }
        roots.push(state.modpath.clone());
        if runtime_has_root_access() {
            roots.push(PathBuf::from("/data/adb"));
        }
    }

    roots.retain(|path| path.is_dir());
    roots.sort();
    roots.dedup();
    roots
}

fn path_within_roots(path: &Path, roots: &[PathBuf]) -> bool {
    roots.iter().any(|root| {
        std::fs::canonicalize(root)
            .map(|canonical_root| path.starts_with(canonical_root))
            .unwrap_or(false)
    })
}

fn storage_path_text(path: &Path) -> String {
    let text = path.to_string_lossy().to_string();
    #[cfg(windows)]
    {
        if let Some(rest) = text.strip_prefix(r"\\?\UNC\") {
            return format!(r"\\{}", rest);
        }
        if let Some(rest) = text.strip_prefix(r"\\?\") {
            return rest.to_string();
        }
    }
    text
}

pub(crate) async fn browse_storage_directories(
    State(state): State<AppState>,
    Query(query): Query<StorageBrowseQuery>,
) -> Response {
    if query.kind != "workspace" && query.kind != "output" && query.kind != "storage" {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({"error": "Unknown location type"})),
        )
            .into_response();
    }

    let roots = storage_browse_roots(&state, &query.kind);
    let root_items: Vec<Value> = roots
        .iter()
        .map(|path| {
            let name = if path == Path::new("/sdcard") {
                "Device storage"
            } else if path == Path::new("/sdcard/Download") {
                "Downloads"
            } else if path == &state.modpath {
                if std::env::var("RVX_STANDALONE_APP").as_deref() == Ok("1") {
                    "App data"
                } else {
                    "RVext module"
                }
            } else {
                path.file_name()
                    .and_then(|name| name.to_str())
                    .filter(|name| !name.is_empty())
                    .unwrap_or_else(|| path.to_str().unwrap_or("/"))
            };
            json!({
                "name": name,
                "path": storage_path_text(path),
                "writable": storage_path_is_available(path),
                "availableBytes": path_available_bytes(path),
            })
        })
        .collect();

    let Some(raw_path) = query
        .path
        .as_deref()
        .map(str::trim)
        .filter(|path| !path.is_empty())
    else {
        return Json(json!({
            "kind": query.kind,
            "roots": root_items,
            "current": null,
            "parent": null,
            "directories": [],
            "canSelect": false,
        }))
        .into_response();
    };

    let requested = PathBuf::from(raw_path);
    let current = match tokio::fs::canonicalize(&requested).await {
        Ok(path) if path.is_dir() => path,
        _ => {
            return (
                StatusCode::NOT_FOUND,
                Json(json!({"error": "Folder not found"})),
            )
                .into_response()
        }
    };
    if !path_within_roots(&current, &roots) {
        return (
            StatusCode::FORBIDDEN,
            Json(json!({"error": "Folder is outside permitted locations"})),
        )
            .into_response();
    }

    let mut directories = Vec::new();
    match tokio::fs::read_dir(&current).await {
        Ok(mut entries) => {
            while let Ok(Some(entry)) = entries.next_entry().await {
                let name = entry.file_name().to_string_lossy().to_string();
                if name.starts_with('.') {
                    continue;
                }
                let path = entry.path();
                if entry
                    .file_type()
                    .await
                    .map(|kind| kind.is_dir())
                    .unwrap_or(false)
                {
                    directories.push(json!({
                        "name": name,
                        "path": storage_path_text(&path),
                        "writable": storage_path_is_available(&path),
                        "availableBytes": path_available_bytes(&path),
                    }));
                }
            }
        }
        Err(error) => {
            return (
                StatusCode::FORBIDDEN,
                Json(json!({"error": format!("Folder is not readable: {}", error)})),
            )
                .into_response()
        }
    }
    directories.sort_by(|left, right| {
        left.get("name")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_lowercase()
            .cmp(
                &right
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or_default()
                    .to_lowercase(),
            )
    });

    let parent = current
        .parent()
        .filter(|parent| path_within_roots(parent, &roots))
        .map(storage_path_text);
    Json(json!({
        "kind": query.kind,
        "roots": root_items,
        "current": storage_path_text(&current),
        "parent": parent,
        "directories": directories,
        "canSelect": storage_path_is_available(&current),
        "availableBytes": path_available_bytes(&current),
    }))
    .into_response()
}

pub(crate) async fn save_storage_selection(
    State(state): State<AppState>,
    Json(input): Json<StorageSelectionInput>,
) -> Response {
    let (default_workspace, default_output) = storage_defaults(&state);
    let resolved = if input.storage_id.is_none()
        && (input.workspace_path.is_some() || input.output_path.is_some())
    {
        match (
            input.workspace_path.as_deref(),
            input.output_path.as_deref(),
        ) {
            (Some(workspace), Some(output)) => safe_storage_path(&state, workspace, "Workspace")
                .and_then(|workspace| {
                    safe_storage_path(&state, output, "Output").map(|output| (workspace, output))
                }),
            _ => Err("Select Workspace and Output folders first".to_string()),
        }
    } else {
        let unified = match input
            .storage_id
            .as_deref()
            .or(input.workspace_id.as_deref())
        {
            Some("custom-storage") => input
                .storage_path
                .as_deref()
                .ok_or_else(|| "Select a storage folder".to_string())
                .and_then(|path| safe_storage_path(&state, path, "Storage")),
            Some("module-storage" | "module-workspace") => Ok(state.modpath.join("storage")),
            Some("xisr-unified") => Ok(PathBuf::from("/sdcard/Revancify-Xisr")),
            Some("downloads-unified" | "downloads") => {
                Ok(PathBuf::from("/sdcard/Download/RVX-Patcher"))
            }
            Some("rvx-unified") | None => Ok(default_workspace.clone()),
            Some(_) => Err("Unknown storage selection".to_string()),
        };
        unified.map(|path| {
            let is_default_ws = path == default_workspace;
            (
                path.clone(),
                if is_default_ws || input.storage_id.is_none() {
                    default_output.clone()
                } else {
                    path.join("Output")
                },
            )
        })
    };
    let (workspace, output) = match resolved {
        Ok(paths) => paths,
        Err(error) => {
            return (StatusCode::BAD_REQUEST, Json(json!({"error": error}))).into_response()
        }
    };
    for path in [&workspace, &output] {
        if let Err(error) = ensure_writable_directory(path).await {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({"error": error, "code": "storage_unwritable"})),
            )
                .into_response();
        }
    }
    let value = json!({
        "storageId": input.storage_id.as_deref().unwrap_or("split-storage"),
        "storagePath": workspace.to_string_lossy(),
        "workspaceId": input.workspace_id.as_deref().or(input.storage_id.as_deref()).unwrap_or("custom-workspace"),
        "workspacePath": workspace.to_string_lossy(),
        "outputId": input.output_id.as_deref().or(input.storage_id.as_deref()).unwrap_or("custom-output"),
        "outputPath": output.to_string_lossy(),
        "updatedAt": SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis()
    });

    let config_path = storage_config_path(&state);
    if let Some(parent) = config_path.parent() {
        let _ = tokio::fs::create_dir_all(parent).await;
    }
    if let Err(error) = tokio::fs::write(
        &config_path,
        serde_json::to_vec_pretty(&value).unwrap_or_default(),
    )
    .await
    {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({"error": error.to_string()})),
        )
            .into_response();
    }

    (
        StatusCode::OK,
        Json(json!({
            "selection": value,
            "storageAvailableBytes": path_available_bytes(&workspace),
            "workspaceAvailableBytes": path_available_bytes(&workspace),
            "outputAvailableBytes": path_available_bytes(&output)
        })),
    )
        .into_response()
}

#[derive(serde::Deserialize)]
pub(crate) struct FileOpRequest {
    pub source_path: String,
    pub target_dir: String,
    pub action: String,
}

pub(crate) async fn file_operation(
    State(state): State<AppState>,
    Json(payload): Json<FileOpRequest>,
) -> impl IntoResponse {
    let src = match tokio::fs::canonicalize(&payload.source_path).await {
        Ok(path) => path,
        Err(_) => {
            return (
                StatusCode::NOT_FOUND,
                Json(json!({"error": "Source file not found"})),
            )
                .into_response();
        }
    };
    if !src.is_file() || !is_user_storage_path(&state, &src).await {
        return (
            StatusCode::FORBIDDEN,
            Json(json!({ "error": "Source file is outside permitted user storage" })),
        )
            .into_response();
    }
    let filename = match src.file_name() {
        Some(name) => name,
        None => {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({ "error": "Invalid file name" })),
            )
                .into_response();
        }
    };
    let dest_unchecked = match safe_storage_path(&state, &payload.target_dir, "output") {
        Ok(path) => path,
        Err(error) => {
            return (StatusCode::BAD_REQUEST, Json(json!({"error": error}))).into_response()
        }
    };
    if let Err(error) = tokio::fs::create_dir_all(&dest_unchecked).await {
        return (
            StatusCode::FORBIDDEN,
            Json(json!({"error": format!("Target folder could not be created: {error}")})),
        )
            .into_response();
    }
    let dest_dir = match tokio::fs::canonicalize(&dest_unchecked).await {
        Ok(path) => path,
        Err(_) => {
            return (
                StatusCode::FORBIDDEN,
                Json(json!({"error": "Target folder could not be opened"})),
            )
                .into_response()
        }
    };
    if !dest_dir.is_dir() || !is_user_storage_path(&state, &dest_dir).await {
        return (StatusCode::FORBIDDEN, Json(json!({"error": "Target folder is outside permitted user storage"}))).into_response();
    }

    let dest_file = dest_dir.join(filename);
    if tokio::fs::symlink_metadata(&dest_file)
        .await
        .map(|metadata| metadata.file_type().is_symlink())
        .unwrap_or(false)
    {
        return (
            StatusCode::FORBIDDEN,
            Json(json!({"error": "Destination file is a symlink and cannot be overwritten"})),
        )
            .into_response();
    }
    let is_move = payload.action.trim().eq_ignore_ascii_case("move");
    if !is_move && !payload.action.trim().eq_ignore_ascii_case("copy") {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({"error": "Unknown file action"})),
        )
            .into_response();
    }

    let op_res = if is_move {
        state.log(format!(
            "📦 Moving {} to {}",
            src.display(),
            dest_file.display()
        ));
        match tokio::fs::rename(&src, &dest_file).await {
            Ok(_) => Ok(()),
            Err(_) => match tokio::fs::copy(&src, &dest_file).await {
                Ok(_) => tokio::fs::remove_file(&src)
                    .await
                    .map(|_| ())
                    .map_err(|error| error.to_string()),
                Err(error) => Err(error.to_string()),
            },
        }
    } else {
        state.log(format!(
            "📋 Copying {} to {}",
            src.display(),
            dest_file.display()
        ));
        tokio::fs::copy(&src, &dest_file)
            .await
            .map(|_| ())
            .map_err(|error| error.to_string())
    };

    match op_res {
        Ok(_) => {
            state.log(format!(
                "✅ File {} successfully: {}",
                if is_move { "moved" } else { "copied" },
                dest_file.display()
            ));
            (
                StatusCode::OK,
                Json(json!({
                    "success": true,
                    "action": if is_move { "move" } else { "copy" },
                    "path": dest_file.to_string_lossy()
                })),
            )
                .into_response()
        }
        Err(e) => {
            state.log(format!("❌ Failed to process file: {}", e));
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({
                    "error": format!("Failed to process file: {}", e)
                })),
            )
                .into_response()
        }
    }
}

async fn is_user_storage_path(state: &AppState, candidate: &Path) -> bool {
    let (default_workspace, default_output) = storage_defaults(state);
    let mut roots = vec![
        default_workspace,
        default_output,
        state.modpath.join("storage"),
        state.modpath.join("output"),
    ];
    if let Some(selection) = read_storage_selection(state).await {
        for key in ["workspacePath", "outputPath", "storagePath"] {
            if let Some(path) = selection.get(key).and_then(Value::as_str) {
                roots.push(PathBuf::from(path));
            }
        }
    }
    #[cfg(target_os = "android")]
    {
        roots.push(PathBuf::from("/sdcard"));
        roots.push(PathBuf::from("/storage/emulated/0"));
    }
    #[cfg(windows)]
    if let Ok(profile) = std::env::var("USERPROFILE") {
        roots.push(PathBuf::from(profile));
    }
    roots.into_iter().any(|root| {
        std::fs::canonicalize(root)
            .map(|root| candidate.starts_with(root))
            .unwrap_or(false)
    })
}

#[derive(serde::Deserialize)]
pub(crate) struct CleanCacheRequest {
    pub all: Option<bool>,
}

pub(crate) async fn clean_storage_cache(
    State(state): State<AppState>,
    Json(payload): Json<CleanCacheRequest>,
) -> impl IntoResponse {
    if state.is_patching() {
        return (
            StatusCode::CONFLICT,
            Json(json!({
                "success": false,
                "error": "Cannot clean cache while a patching job is running."
            })),
        )
            .into_response();
    }
    let selection = read_storage_selection(&state).await;
    let ws = selection
        .as_ref()
        .and_then(|v| v.get("workspacePath").or_else(|| v.get("storagePath")))
        .and_then(Value::as_str)
        .map(PathBuf::from)
        .unwrap_or_else(|| storage_defaults(&state).0);
    let cache_dir = ws.join("cache");
    let mut freed_bytes: u64 = 0;

    let uploads_dir = ws.join("uploads");
    if let Ok(mut entries) = tokio::fs::read_dir(&uploads_dir).await {
        let cutoff = SystemTime::now()
            .checked_sub(std::time::Duration::from_secs(3600))
            .unwrap_or(UNIX_EPOCH);
        while let Ok(Some(entry)) = entries.next_entry().await {
            let p = entry.path();
            let modified = entry.metadata().await.ok().and_then(|m| m.modified().ok());
            if p.is_dir() && modified.is_some_and(|t| t < cutoff) {
                let dir_size = directory_size(&p).await.unwrap_or(0);
                if tokio::fs::remove_dir_all(&p).await.is_ok() {
                    freed_bytes = freed_bytes.saturating_add(dir_size);
                }
            }
        }
    }

    if let Ok(mut entries) = tokio::fs::read_dir(&cache_dir).await {
        while let Ok(Some(entry)) = entries.next_entry().await {
            let path = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            if name == "patches.mpp"
                || name == "patches.mpp.url"
                || name == "patches.reseam"
                || name == "patches.reseam.url"
                || name == "morphe-cli.jar"
                || name == "keystore.jks"
                || name == "reseam.pk8"
                || name == "reseam.der"
            {
                continue;
            }
            if let Ok(meta) = entry.metadata().await {
                let len = meta.len();
                if meta.is_dir() {
                    // Never remove isolated stock/ or custom/ stock caches unless payload.all == true
                    if name == "stock" && !payload.all.unwrap_or(false) {
                        continue;
                    }
                    let dir_size = directory_size(&path).await.unwrap_or(0);
                    if tokio::fs::remove_dir_all(&path).await.is_ok() {
                        freed_bytes = freed_bytes.saturating_add(dir_size);
                    }
                } else if name.ends_with(".tmp")
                    || name.ends_with(".dex")
                    || name.contains("temp")
                    || (payload.all.unwrap_or(false)
                        && name.ends_with(".apk")
                        && !name.starts_with("stock-"))
                {
                    if tokio::fs::remove_file(&path).await.is_ok() {
                        freed_bytes = freed_bytes.saturating_add(len);
                    }
                }
            }
        }
    }

    #[cfg(unix)]
    {
        let _ = crate::utils::run_shell_command("rm -f /data/local/tmp/install_temp.apk").await;
    }

    let formatted = if freed_bytes >= 1024 * 1024 * 1024 {
        format!("{:.2} GB", freed_bytes as f64 / (1024.0 * 1024.0 * 1024.0))
    } else {
        format!("{:.1} MB", freed_bytes as f64 / (1024.0 * 1024.0))
    };

    state.log(format!(
        "🧹 Cache cleanup finished: {} freed",
        formatted
    ));

    (
        StatusCode::OK,
        Json(json!({
            "success": true,
            "freedBytes": freed_bytes,
            "freedFormatted": formatted
        })),
    )
        .into_response()
}

pub(crate) async fn upload_custom_keystore(
    State(state): State<AppState>,
    mut multipart: axum::extract::Multipart,
) -> impl IntoResponse {
    const MAX_KS_BYTES: usize = 5 * 1024 * 1024;
    let ks_dir = state.modpath.join("keystore").join("custom");
    if let Err(err) = tokio::fs::create_dir_all(&ks_dir).await {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": format!("Failed to prepare private keystore folder: {}", err) })),
        )
            .into_response();
    }
    while let Ok(Some(field)) = multipart.next_field().await {
        if field.name().unwrap_or_default() != "file" {
            continue;
        }
        let raw_name = field.file_name().unwrap_or("custom.keystore").to_string();
        let safe_name: String = raw_name
            .rsplit(['/', '\\'])
            .next()
            .unwrap_or("custom.keystore")
            .chars()
            .map(|c| {
                if c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-') {
                    c
                } else {
                    '_'
                }
            })
            .collect();
        let lower = safe_name.to_ascii_lowercase();
        let allowed = lower.ends_with(".keystore")
            || lower.ends_with(".bks")
            || lower.ends_with(".jks")
            || lower.ends_with(".p12")
            || lower.ends_with(".pfx");
        if !allowed || safe_name.is_empty() || safe_name.starts_with('.') {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({ "error": "Unsupported keystore format. Use .keystore, .bks, .jks, .p12, or .pfx." })),
            )
                .into_response();
        }
        let bytes = match field.bytes().await {
            Ok(b) => b,
            Err(err) => {
                return (
                    StatusCode::BAD_REQUEST,
                    Json(json!({ "error": format!("Failed to read keystore upload: {}", err) })),
                )
                    .into_response();
            }
        };
        if bytes.is_empty() || bytes.len() > MAX_KS_BYTES {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({ "error": "Keystore file must be between 1 byte and 5 MB." })),
            )
                .into_response();
        }
        let dest = ks_dir.join(&safe_name);
        if let Err(err) = tokio::fs::write(&dest, &bytes).await {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "error": format!("Failed to save keystore: {}", err) })),
            )
                .into_response();
        }
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&dest, std::fs::Permissions::from_mode(0o600));
            crate::reseam_runner::ensure_app_owned_path(&dest, &state.modpath, 0o600);
        }
        return (
            StatusCode::OK,
            Json(json!({
                "success": true,
                "name": safe_name,
                "path": dest.to_string_lossy(),
                "bytes": bytes.len()
            })),
        )
            .into_response();
    }
    (
        StatusCode::BAD_REQUEST,
        Json(json!({ "error": "No keystore file provided." })),
    )
        .into_response()
}

#[cfg(test)]
mod storage_tests {
    use super::*;

    fn test_state() -> AppState {
        static NEXT_TEST_STATE: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
        let unique = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let seq = NEXT_TEST_STATE.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        AppState::new(
            std::env::temp_dir().join(format!(
                "rvx-storage-test-{}-{}-{}",
                std::process::id(),
                unique,
                seq
            )),
            String::new(),
        )
    }

    async fn select_paths(state: &AppState, workspace: &Path, output: &Path) -> Response {
        let input: StorageSelectionInput = serde_json::from_value(json!({
            "workspaceId": "custom-workspace", "outputId": "custom-output",
            "workspacePath": workspace.to_string_lossy(), "outputPath": output.to_string_lossy()
        }))
        .unwrap();
        save_storage_selection(State(state.clone()), Json(input)).await
    }

    #[tokio::test]
    async fn separate_workspace_and_output_are_preserved() {
        let state = test_state();
        let workspace = state.modpath.join("Workspace");
        let output = state.modpath.join("Output");
        assert_eq!(
            select_paths(&state, &workspace, &output).await.status(),
            StatusCode::OK
        );
        let saved = read_storage_selection(&state).await.unwrap();
        assert_eq!(saved["workspacePath"], workspace.to_string_lossy().as_ref());
        assert_eq!(saved["outputPath"], output.to_string_lossy().as_ref());
        assert_eq!(saved["workspaceId"], "custom-workspace");
        assert_eq!(saved["outputId"], "custom-output");
        assert!(workspace.is_dir() && output.is_dir());
        assert!(state.modpath.starts_with(std::env::temp_dir()));
        tokio::fs::remove_dir_all(&state.modpath).await.unwrap();
    }

    #[tokio::test]
    async fn invalid_output_does_not_replace_a_valid_saved_selection() {
        let state = test_state();
        let workspace = state.modpath.join("Workspace");
        let output = state.modpath.join("Output");
        assert_eq!(
            select_paths(&state, &workspace, &output).await.status(),
            StatusCode::OK
        );
        let before = read_storage_selection(&state).await;
        let invalid_output = state.modpath.join("a-file");
        tokio::fs::write(&invalid_output, b"keep").await.unwrap();
        assert_eq!(
            select_paths(&state, &workspace, &invalid_output)
                .await
                .status(),
            StatusCode::BAD_REQUEST
        );
        assert_eq!(read_storage_selection(&state).await, before);
        assert_eq!(tokio::fs::read(&invalid_output).await.unwrap(), b"keep");
        assert!(safe_storage_path(
            &state,
            &state.modpath.join("web").join("output").to_string_lossy(),
            "Output"
        )
        .is_err());
        assert!(state.modpath.starts_with(std::env::temp_dir()));
        tokio::fs::remove_dir_all(&state.modpath).await.unwrap();
    }
}
