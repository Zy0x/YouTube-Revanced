use axum::{
    body::Body,
    http::{header, HeaderValue, StatusCode, Uri},
    response::{IntoResponse, Response},
};
use rust_embed::RustEmbed;
use std::path::PathBuf;

#[derive(RustEmbed)]
#[folder = "../web/"]
pub struct WebAssets;

fn cache_control(uri: &Uri, path: &str) -> &'static str {
    let versioned = uri
        .query()
        .map(|query| query.split('&').any(|part| part.starts_with("v=")))
        .unwrap_or(false);
    if versioned && path != "index.html" {
        "public, max-age=3600, must-revalidate"
    } else {
        "no-cache, must-revalidate"
    }
}

fn is_safe_static_rel_path(rel_path: &str) -> Option<String> {
    let trimmed = rel_path.trim_start_matches('/').trim_start_matches('\\');
    if trimmed.is_empty() || trimmed.contains('\0') || trimmed.contains('\\') {
        return None;
    }
    let mut parts = Vec::new();
    for segment in trimmed.split('/') {
        if segment.is_empty() || segment == "." || segment == ".." || segment.starts_with('.') {
            return None;
        }
        parts.push(segment);
    }
    if parts.is_empty() {
        return None;
    }
    Some(parts.join("/"))
}

fn find_file_on_disk_in(rel_path: &str, candidate_dirs: &[PathBuf]) -> Option<PathBuf> {
    let clean = is_safe_static_rel_path(rel_path)?;
    for dir in candidate_dirs {
        let Ok(canon_dir) = std::fs::canonicalize(dir) else {
            continue;
        };
        let file_path = canon_dir.join(&clean);
        let Ok(canon_file) = std::fs::canonicalize(&file_path) else {
            continue;
        };
        if canon_file.starts_with(&canon_dir) && canon_file.is_file() {
            return Some(canon_file);
        }
    }
    None
}

fn find_file_on_disk(rel_path: &str) -> Option<PathBuf> {
    let mut candidate_dirs: Vec<PathBuf> = Vec::new();

    // 1. Only serve explicit web/ or webroot/ subdirectories inside MODPATH (never MODPATH root).
    if let Ok(modpath_env) = std::env::var("MODPATH") {
        let mp = PathBuf::from(modpath_env);
        candidate_dirs.push(mp.join("web"));
        candidate_dirs.push(mp.join("webroot"));
    }

    // 2. Direct web/webroot candidates relative to CWD.
    candidate_dirs.push(PathBuf::from("web"));
    candidate_dirs.push(PathBuf::from("webroot"));
    candidate_dirs.push(PathBuf::from("..").join("web"));

    // 3. Relative to current executable directory.
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            candidate_dirs.push(parent.join("web"));
            candidate_dirs.push(parent.join("webroot"));
            candidate_dirs.push(parent.join("..").join("web"));
            candidate_dirs.push(parent.join("../..").join("web"));
            candidate_dirs.push(parent.join("../../..").join("web"));
        }
    }

    find_file_on_disk_in(rel_path, &candidate_dirs)
}

pub async fn static_handler(uri: Uri) -> impl IntoResponse {
    let mut path = uri.path().trim_start_matches('/').to_string();

    if path.is_empty() {
        path = "index.html".to_string();
    }
    let cache_header = cache_control(&uri, &path);

    // 1. Check disk first for instant live updates without recompilation
    if let Some(disk_path) = find_file_on_disk(&path) {
        if let Ok(bytes) = tokio::fs::read(&disk_path).await {
            let mime = mime_guess::from_path(&path).first_or_octet_stream();
            return Response::builder()
                .status(StatusCode::OK)
                .header(
                    header::CONTENT_TYPE,
                    HeaderValue::from_str(mime.as_ref())
                        .unwrap_or(HeaderValue::from_static("application/octet-stream")),
                )
                .header(header::CACHE_CONTROL, cache_header)
                .body(Body::from(bytes))
                .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response());
        }
    }

    // 2. Fallback to embedded WebAssets if not found on disk
    match WebAssets::get(&path) {
        Some(content) => {
            let mime = mime_guess::from_path(&path).first_or_octet_stream();
            Response::builder()
                .status(StatusCode::OK)
                .header(
                    header::CONTENT_TYPE,
                    HeaderValue::from_str(mime.as_ref())
                        .unwrap_or(HeaderValue::from_static("application/octet-stream")),
                )
                .header(header::CACHE_CONTROL, cache_header)
                .body(Body::from(content.data))
                .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
        }
        None => {
            if path.contains('.') {
                return StatusCode::NOT_FOUND.into_response();
            }
            // SPA fallback: return index.html for extensionless routes
            if let Some(index_disk) = find_file_on_disk("index.html") {
                if let Ok(bytes) = tokio::fs::read(&index_disk).await {
                    return Response::builder()
                        .status(StatusCode::OK)
                        .header(header::CONTENT_TYPE, "text/html; charset=utf-8")
                        .header(
                            header::CACHE_CONTROL,
                            "no-cache, no-store, must-revalidate, max-age=0",
                        )
                        .header(header::PRAGMA, "no-cache")
                        .header(header::EXPIRES, "0")
                        .body(Body::from(bytes))
                        .unwrap_or_else(|_| StatusCode::NOT_FOUND.into_response());
                }
            }

            if let Some(content) = WebAssets::get("index.html") {
                Response::builder()
                    .status(StatusCode::OK)
                    .header(header::CONTENT_TYPE, "text/html; charset=utf-8")
                    .header(
                        header::CACHE_CONTROL,
                        "no-cache, no-store, must-revalidate, max-age=0",
                    )
                    .header(header::PRAGMA, "no-cache")
                    .header(header::EXPIRES, "0")
                    .body(Body::from(content.data))
                    .unwrap_or_else(|_| StatusCode::NOT_FOUND.into_response())
            } else {
                StatusCode::NOT_FOUND.into_response()
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn static_handler_blocks_traversal_and_dotfiles() {
        let base = std::env::temp_dir().join(format!("rvx-embed-test-{}", std::process::id()));
        let web_dir = base.join("web");
        let _ = std::fs::remove_dir_all(&base);
        std::fs::create_dir_all(&web_dir).unwrap();
        std::fs::write(base.join(".daemon_token"), "secret").unwrap();
        std::fs::create_dir_all(base.join("keystore")).unwrap();
        std::fs::write(base.join("keystore/reseam.pk8"), "key").unwrap();
        std::fs::write(web_dir.join("index.html"), "<html>ok</html>").unwrap();

        let candidates = vec![web_dir];
        assert!(find_file_on_disk_in("/.daemon_token", &candidates).is_none());
        assert!(find_file_on_disk_in("/../.daemon_token", &candidates).is_none());
        assert!(find_file_on_disk_in("/../keystore/reseam.pk8", &candidates).is_none());
        assert!(find_file_on_disk_in("/keystore/reseam.pk8", &candidates).is_none());
        assert!(find_file_on_disk_in("..\\keystore\\reseam.pk8", &candidates).is_none());
        assert!(find_file_on_disk_in("/index.html", &candidates).is_some());

        let _ = std::fs::remove_dir_all(&base);
    }
}
