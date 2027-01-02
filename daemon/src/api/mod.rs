mod downloads;
mod local_bundle;
mod patch;
mod previews;
mod release_cache;
mod releases;
mod sources;
pub(crate) mod storage;

use crate::state::AppState;
use axum::{
    body::Body,
    extract::{DefaultBodyLimit, State},
    http::{header, HeaderMap, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse, Json, Response},
    routing::{get, post, put},
    Router,
};
use serde_json::json;

use downloads::{create_download_plan, download_stock_apk, import_local_apk};
use local_bundle::{delete_local_bundle, import_local_bundle, inspect_local_bundle};
use patch::{
    export_zip, get_app_info, get_health, get_module_candidates, get_module_config,
    get_mount_status, get_status, get_youtube_info, install_jre, install_root, mount_apps,
    save_module_config_handler, shutdown_daemon, start_patch, stream_logs, umount_apps,
};
use previews::{get_option_previews, upload_option_assets};
use releases::{get_app_updates, get_source_manifest, get_source_releases};
use sources::{
    get_app_icon, get_app_versions, get_source_catalog, get_source_catalog_apps,
    get_source_catalog_patches,
};
use storage::{
    browse_storage_directories, clean_storage_cache, file_operation, get_storage_locations,
    save_storage_selection, upload_custom_keystore,
};

pub fn router(state: AppState) -> Router {
    let protected = Router::new()
        .route("/system/app-info", get(get_app_info))
        .route("/system/youtube-info", get(get_youtube_info))
        .route("/sources/option-previews", get(get_option_previews))
        .route("/storage/locations", get(get_storage_locations))
        .route("/storage/browse", get(browse_storage_directories))
        .route("/storage/selection", put(save_storage_selection))
        .route("/storage/file-op", post(file_operation))
        .route("/storage/clean-cache", post(clean_storage_cache))
        .route(
            "/storage/upload-keystore",
            post(upload_custom_keystore).layer(DefaultBodyLimit::max(5 * 1024 * 1024)),
        )
        .route(
            "/sources/import-bundle",
            post(import_local_bundle).layer(DefaultBodyLimit::max(128 * 1024 * 1024)),
        )
        .route("/sources/local-bundle/inspect", post(inspect_local_bundle))
        .route("/sources/local-bundle/delete", post(delete_local_bundle))
        .route("/downloads/plan", post(create_download_plan))
        .route("/downloads/stock-apk", post(download_stock_apk))
        .route(
            "/downloads/import-apk",
            post(import_local_apk).layer(DefaultBodyLimit::max(512 * 1024 * 1024)),
        )
        .route("/setup/install-jre", post(install_jre))
        .route(
            "/assets/upload",
            post(upload_option_assets).layer(DefaultBodyLimit::max(64 * 1024 * 1024)),
        )
        .route("/patch/start", post(start_patch))
        .route("/patch/stream", get(stream_logs))
        .route("/patch/mount", post(mount_apps))
        .route("/patch/umount", post(umount_apps))
        .route("/patch/mount-status", get(get_mount_status))
        .route("/patch/export-zip", post(export_zip))
        .route("/patch/install-root", post(install_root))
        .route("/module/config", get(get_module_config).put(save_module_config_handler))
        .route("/module/candidates", get(get_module_candidates))
        .route("/system/shutdown", post(shutdown_daemon))
        .route_layer(middleware::from_fn_with_state(
            state.clone(),
            require_daemon_token,
        ));
    Router::new()
        .route("/system/health", get(get_health))
        .route("/system/status", get(get_status))
        .route("/session/bootstrap", get(bootstrap_session))
        .route("/system/app-updates", get(get_app_updates))
        .route("/apps/icon", get(get_app_icon))
        .route("/apps/versions", get(get_app_versions))
        .route("/sources/catalog", get(get_source_catalog))
        .route("/sources/catalog/apps", get(get_source_catalog_apps))
        .route("/sources/catalog/patches", get(get_source_catalog_patches))
        .route("/sources/manifest", get(get_source_manifest))
        .route("/sources/releases", get(get_source_releases))
        .merge(protected)
        .with_state(state)
}

async fn require_daemon_token(
    State(state): State<AppState>,
    request: axum::http::Request<Body>,
    next: Next,
) -> Response {
    let provided = request
        .headers()
        .get("x-rvx-token")
        .and_then(|value| value.to_str().ok());
    if provided != Some(state.token.as_str()) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(
                json!({"error":"Local device session required", "code":"local_session_required"}),
            ),
        )
            .into_response();
    }
    next.run(request).await
}

fn header_matches_host(raw_url: &str, host: &str) -> bool {
    if host.is_empty() {
        return false;
    }
    reqwest::Url::parse(raw_url)
        .ok()
        .and_then(|url| {
            url.host_str().map(|name| {
                let origin_host = url
                    .port()
                    .map(|port| format!("{}:{}", name, port))
                    .unwrap_or_else(|| name.to_string());
                origin_host.eq_ignore_ascii_case(host)
            })
        })
        .unwrap_or(false)
}

fn request_is_same_origin(headers: &HeaderMap) -> bool {
    let sec_fetch = headers
        .get("sec-fetch-site")
        .and_then(|value| value.to_str().ok());
    if sec_fetch.is_some_and(|v| v.eq_ignore_ascii_case("same-origin")) {
        return true;
    }
    let host = headers
        .get(header::HOST)
        .and_then(|value| value.to_str().ok())
        .unwrap_or_default();
    if let Some(origin) = headers
        .get(header::ORIGIN)
        .and_then(|value| value.to_str().ok())
    {
        return header_matches_host(origin, host);
    }
    if let Some(referer) = headers
        .get(header::REFERER)
        .and_then(|value| value.to_str().ok())
    {
        return header_matches_host(referer, host);
    }
    false
}

async fn bootstrap_session(State(state): State<AppState>, headers: HeaderMap) -> Response {
    if !request_is_same_origin(&headers) {
        return (
            StatusCode::FORBIDDEN,
            Json(json!({"error":"Open the local WebUI to access this device", "code":"local_ui_required"})),
        )
            .into_response();
    }
    Json(json!({"token":state.token, "paired":true, "automatic":true, "scope":"same-origin-root-webui"}))
        .into_response()
}

#[cfg(test)]
mod auth_tests {
    use super::*;
    use axum::http::HeaderValue;

    #[test]
    fn same_origin_requires_browser_origin_referer_or_sec_fetch_site() {
        let mut bare = HeaderMap::new();
        bare.insert(header::HOST, HeaderValue::from_static("127.0.0.1:8088"));
        assert!(!request_is_same_origin(&bare));

        let mut sec_fetch = bare.clone();
        sec_fetch.insert("sec-fetch-site", HeaderValue::from_static("same-origin"));
        assert!(request_is_same_origin(&sec_fetch));

        let mut same_origin = bare.clone();
        same_origin.insert(
            header::ORIGIN,
            HeaderValue::from_static("http://127.0.0.1:8088"),
        );
        assert!(request_is_same_origin(&same_origin));

        let mut same_referer = bare.clone();
        same_referer.insert(
            header::REFERER,
            HeaderValue::from_static("http://127.0.0.1:8088/index.html"),
        );
        assert!(request_is_same_origin(&same_referer));

        let mut cross_origin = bare;
        cross_origin.insert(
            header::ORIGIN,
            HeaderValue::from_static("https://evil.example"),
        );
        assert!(!request_is_same_origin(&cross_origin));
    }
}
