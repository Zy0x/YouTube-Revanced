use crate::state::AppState;
use futures_util::StreamExt;
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use tokio::io::{AsyncReadExt, AsyncWriteExt};

pub(crate) const LOCAL_BUNDLE_SCHEME: &str = "rvx-local://";

pub(crate) fn parse_local_bundle_id(url: &str) -> Option<String> {
    let trimmed = url.trim();
    let rest = trimmed.strip_prefix(LOCAL_BUNDLE_SCHEME)?;
    if rest.is_empty()
        || rest.contains('/')
        || rest.contains('\\')
        || rest.contains("..")
        || rest.contains('?')
        || rest.contains('#')
    {
        return None;
    }
    let (stem, ext) = rest.rsplit_once('.')?;
    if !matches!(ext, "mpp" | "reseam") {
        return None;
    }
    if !(8..=64).contains(&stem.len())
        || !stem
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-' || b == b'_')
    {
        return None;
    }
    Some(format!("{stem}.{ext}"))
}

pub(crate) fn local_bundles_dir(cache_dir: &Path) -> PathBuf {
    cache_dir.join("local-bundles")
}

pub(crate) fn local_bundle_path(cache_dir: &Path, bundle_url: &str) -> Result<PathBuf, String> {
    let file_name = parse_local_bundle_id(bundle_url)
        .ok_or_else(|| format!("Invalid local patch bundle reference: {}", bundle_url))?;
    Ok(local_bundles_dir(cache_dir).join(file_name))
}

pub(crate) fn validate_patch_bundle_url(url: &str) -> Result<(), String> {
    let trimmed = url.trim();
    if trimmed.starts_with(LOCAL_BUNDLE_SCHEME) {
        return parse_local_bundle_id(trimmed)
            .map(|_| ())
            .ok_or_else(|| format!("Invalid local patch bundle reference: {}", url));
    }
    let normalized = trimmed.to_ascii_lowercase();
    let path = normalized.split(['?', '#']).next().unwrap_or_default();

    if !(normalized.starts_with("https://") || normalized.starts_with("http://")) {
        return Err("Patch bundle URL must use HTTP or HTTPS".to_string());
    }
    if !(path.ends_with(".mpp") || path.ends_with(".reseam")) {
        return Err(format!(
            "Selected source did not provide a supported .mpp or .reseam bundle: {}",
            url
        ));
    }
    Ok(())
}

pub(crate) async fn validate_downloaded_patch_bundle(path: &Path) -> Result<(), String> {
    let path = path.to_path_buf();
    tokio::task::spawn_blocking(move || crate::dependencies::validate_zip(&path, None))
        .await
        .map_err(|e| e.to_string())?
}

pub(crate) async fn verify_file_sha256(path: &Path, expected: Option<&str>) -> Result<(), String> {
    let Some(expected) = expected.map(str::trim).filter(|value| !value.is_empty()) else {
        return Ok(());
    };
    validate_sha256(expected)?;
    let actual = sha256_file(path).await?;
    if !actual.eq_ignore_ascii_case(expected) {
        return Err(format!(
            "Patch bundle SHA-256 mismatch (expected {}, got {})",
            expected, actual
        ));
    }
    Ok(())
}

pub(crate) async fn sha256_file(path: &Path) -> Result<String, String> {
    let mut file = tokio::fs::File::open(path)
        .await
        .map_err(|e| format!("Failed to hash file: {}", e))?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0_u8; 1024 * 1024];
    loop {
        let read = file
            .read(&mut buffer)
            .await
            .map_err(|e| format!("Failed to hash file: {}", e))?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }
    let digest = hasher.finalize();
    Ok(digest.iter().map(|b| format!("{:02x}", b)).collect())
}

pub(crate) fn validate_sha256(expected: &str) -> Result<(), String> {
    let expected = expected.trim();
    if expected.len() != 64
        || !expected
            .chars()
            .all(|character| character.is_ascii_hexdigit())
    {
        return Err("Patch bundle SHA-256 must contain exactly 64 hexadecimal characters".into());
    }
    Ok(())
}

pub(crate) async fn download_file(
    client: &reqwest::Client,
    url: &str,
    target: &Path,
    state: &AppState,
    label: &str,
) -> Result<(), String> {
    let part = target.with_file_name(format!(
        "{}.part",
        target
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("download")
    ));
    let mut last_error = String::new();
    for attempt in 0..3 {
        if attempt > 0 {
            crate::dependencies::status(
                state,
                label,
                "retrying",
                &format!(
                    "Retrying download {}/3 after network interruption or truncated file",
                    attempt + 1
                ),
            );
            tokio::time::sleep(std::time::Duration::from_millis(250 * attempt)).await;
        }
        let result: Result<(), (bool, String)> = async {
            let response = client
                .get(url)
                .timeout(std::time::Duration::from_secs(600))
                .send()
                .await
                .map_err(|e| (true, format!("Download connection failed: {}", e)))?;
            let status = response.status();
            if !status.is_success() {
                return Err((
                    status.is_server_error() || status.as_u16() == 429 || status.as_u16() == 408,
                    format!(
                        "Download source returned HTTP {}: {}",
                        status.as_u16(),
                        url
                    ),
                ));
            }
            let content_type = response
                .headers()
                .get(reqwest::header::CONTENT_TYPE)
                .and_then(|v| v.to_str().ok())
                .unwrap_or("");
            if content_type.contains("text/html") || content_type.contains("application/json") {
                return Err((
                    false,
                    "Server returned an HTML/JSON page instead of a dependency binary".into(),
                ));
            }
            let total = response.content_length().unwrap_or(0);
            let mut file = tokio::fs::File::create(&part)
                .await
                .map_err(|e| (false, format!("Cache directory is not writable: {}", e)))?;
            let mut stream = response.bytes_stream();
            let mut received = 0u64;
            let mut reported = 0u64;
            state.log(format!("DOWNLOAD_PROGRESS|{}|0|{}", label, total));
            while let Some(chunk) = stream.next().await {
                let chunk = chunk.map_err(|e| (true, format!("Download interrupted: {}", e)))?;
                file.write_all(&chunk)
                    .await
                    .map_err(|e| (false, format!("Cache directory is not writable: {}", e)))?;
                received += chunk.len() as u64;
                if received.saturating_sub(reported) >= (total / 100).max(256 * 1024)
                    || total > 0 && received >= total
                {
                    state.log(format!(
                        "DOWNLOAD_PROGRESS|{}|{}|{}",
                        label, received, total
                    ));
                    reported = received;
                }
            }
            if received == 0 || total > 0 && received != total {
                return Err((
                    true,
                    format!("Incomplete download: {} of {} bytes", received, total),
                ));
            }
            file.flush().await.map_err(|e| (false, e.to_string()))?;
            file.sync_all().await.map_err(|e| (false, e.to_string()))?;
            drop(file);
            #[cfg(windows)]
            if target.exists() {
                tokio::fs::remove_file(target)
                    .await
                    .map_err(|e| (false, e.to_string()))?;
            }
            tokio::fs::rename(&part, target)
                .await
                .map_err(|e| (false, format!("Failed to finalize downloaded file: {}", e)))?;
            state.log(format!(
                "DOWNLOAD_PROGRESS|{}|{}|{}",
                label, received, total
            ));
            Ok(())
        }
        .await;
        match result {
            Ok(()) => return Ok(()),
            Err((retryable, error)) => {
                last_error = error;
                if !retryable {
                    break;
                }
            }
        }
    }
    let _ = tokio::fs::remove_file(&part).await;
    Err(last_error)
}

#[cfg(test)]
mod download_tests {
    use super::*;
    use std::path::PathBuf;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    async fn server(responses: Vec<&'static [u8]>) -> (String, tokio::task::JoinHandle<usize>) {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}/artifact", listener.local_addr().unwrap());
        let handle = tokio::spawn(async move {
            let mut count = 0;
            for response in responses {
                let (mut socket, _) = listener.accept().await.unwrap();
                let mut request = [0u8; 2048];
                let _ = socket.read(&mut request).await;
                socket.write_all(response).await.unwrap();
                socket.shutdown().await.unwrap();
                count += 1;
            }
            count
        });
        (url, handle)
    }
    fn state() -> AppState {
        AppState::new(std::env::temp_dir(), String::new())
    }
    fn target() -> PathBuf {
        static NEXT_TARGET: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
        std::env::temp_dir().join(format!(
            "rvx-download-test-{}-{}-{}.bin",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos(),
            NEXT_TARGET.fetch_add(1, std::sync::atomic::Ordering::Relaxed)
        ))
    }
    #[tokio::test]
    async fn retries_server_errors_then_activates_complete_file() {
        let (url,server)=server(vec![b"HTTP/1.1 503 Unavailable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",b"HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\nContent-Length: 5\r\nConnection: close\r\n\r\nvalid"]).await;
        let state = state();
        let path = target();
        download_file(&state.client, &url, &path, &state, "cli")
            .await
            .unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), b"valid");
        assert_eq!(server.await.unwrap(), 2);
        std::fs::remove_file(path).unwrap();
    }
    #[tokio::test]
    async fn retries_truncated_stream_instead_of_marking_it_ready() {
        let (url, server) = server(vec![
            b"HTTP/1.1 200 OK\r\nContent-Length: 50\r\nConnection: close\r\n\r\nshort",
            b"HTTP/1.1 200 OK\r\nContent-Length: 8\r\nConnection: close\r\n\r\ncomplete",
        ])
        .await;
        let state = state();
        let path = target();
        download_file(&state.client, &url, &path, &state, "bundle")
            .await
            .unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), b"complete");
        assert_eq!(server.await.unwrap(), 2);
        std::fs::remove_file(path).unwrap();
    }
    #[tokio::test]
    async fn html_failure_keeps_previous_complete_file() {
        let (url,server)=server(vec![b"HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: 4\r\nConnection: close\r\n\r\noops"]).await;
        let state = state();
        let path = target();
        std::fs::write(&path, b"existing").unwrap();
        assert!(download_file(&state.client, &url, &path, &state, "cli")
            .await
            .is_err());
        assert_eq!(std::fs::read(&path).unwrap(), b"existing");
        assert_eq!(server.await.unwrap(), 1);
        std::fs::remove_file(path).unwrap();
    }
}
