use crate::state::AppState;
use axum::{
    extract::{Query, State},
    http::StatusCode,
    response::{IntoResponse, Json, Response},
};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::OnceLock;
use std::time::{Duration, Instant};
use tokio::sync::RwLock;

pub(crate) async fn get_source_releases(
    State(state): State<AppState>,
    Query(query): Query<SourceReleaseQuery>,
) -> impl IntoResponse {
    let parts: Vec<&str> = query.repo.split('/').collect();
    let valid_part = |part: &str| {
        !part.is_empty()
            && part
                .chars()
                .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_' | '.'))
    };
    if parts.len() != 2 || !parts.iter().all(|part| valid_part(part)) {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Invalid GitHub repository." })),
        )
            .into_response();
    }

    let feed_url = format!("https://github.com/{}/releases.atom", query.repo);
    let feed_response = match state.client.get(&feed_url).send().await {
        Ok(response) if response.status().is_success() => response,
        Ok(response) => {
            return (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "error": format!("GitHub returned {}", response.status()) })),
            )
                .into_response()
        }
        Err(error) => {
            return (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "error": error.to_string() })),
            )
                .into_response()
        }
    };
    let feed = match feed_response.text().await {
        Ok(text) => text,
        Err(error) => {
            return (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "error": error.to_string() })),
            )
                .into_response()
        }
    };

    let release_prefix = format!("https://github.com/{}/releases/tag/", query.repo);
    let asset_prefix = format!("/{}/releases/download/", query.repo);
    let mut releases = Vec::new();
    for entry in feed.split("<entry>").skip(1).take(10) {
        let Some(end) = entry.find("</entry>") else {
            continue;
        };
        let entry = &entry[..end];
        let name = xml_text(entry, "title").unwrap_or_default();
        let updated = xml_text(entry, "updated").unwrap_or_default();
        let Some(link_tag) = entry
            .split("<link ")
            .nth(1)
            .and_then(|part| part.split('>').next())
        else {
            continue;
        };
        let Some(release_url) = html_attribute(link_tag, "href") else {
            continue;
        };
        if !release_url.starts_with(&release_prefix) {
            continue;
        }
        let tag = release_url.trim_start_matches(&release_prefix);
        if tag.is_empty() {
            continue;
        }

        let expanded_url = format!(
            "https://github.com/{}/releases/expanded_assets/{}",
            query.repo, tag
        );
        let assets_html = match state.client.get(&expanded_url).send().await {
            Ok(response) if response.status().is_success() => {
                response.text().await.unwrap_or_default()
            }
            _ => continue,
        };
        let mut assets = Vec::new();
        let mut has_bundle = false;
        for href in html_hrefs(&assets_html) {
            if !href.starts_with(&asset_prefix) {
                continue;
            }
            let lower = href.to_ascii_lowercase();
            let is_bundle = lower.ends_with(".mpp") || lower.ends_with(".reseam");
            let is_manifest =
                lower.ends_with("/patches.json") || lower.ends_with("/patches-list.json");
            if !is_bundle && !is_manifest {
                continue;
            }
            if is_bundle {
                has_bundle = true;
            }
            let asset_name = href.rsplit('/').next().unwrap_or_default();
            assets.push(json!({
                "name": asset_name,
                "browser_download_url": format!("https://github.com{}", href)
            }));
        }
        if !has_bundle || assets.is_empty() {
            continue;
        }

        let normalized_tag = tag.to_ascii_lowercase();
        let prerelease = ["dev", "pre", "alpha", "beta", "rc"]
            .iter()
            .any(|marker| normalized_tag.contains(marker));
        releases.push(json!({
            "tag_name": tag,
            "name": name,
            "published_at": updated,
            "prerelease": prerelease,
            "draft": false,
            "body": xml_text(entry, "content").unwrap_or_default(),
            "assets": assets
        }));
        if releases.len() >= 10 {
            break;
        }
    }

    (StatusCode::OK, Json(json!(releases))).into_response()
}

fn xml_text(xml: &str, tag: &str) -> Option<String> {
    let opening = format!("<{tag}");
    let start = xml.find(&opening)?;
    let content_start = xml[start..].find('>')? + start + 1;
    let closing = format!("</{tag}>");
    let content_end = xml[content_start..].find(&closing)? + content_start;
    let value = xml[content_start..content_end].trim();
    let value = value
        .strip_prefix("<![CDATA[")
        .and_then(|s| s.strip_suffix("]]>"))
        .unwrap_or(value);
    Some(
        value
            .replace("&amp;", "&")
            .replace("&lt;", "<")
            .replace("&gt;", ">"),
    )
}

fn html_attribute(tag: &str, attribute: &str) -> Option<String> {
    let needle = format!("{attribute}=\"");
    let start = tag.find(&needle)? + needle.len();
    let end = tag[start..].find('"')? + start;
    Some(tag[start..end].replace("&amp;", "&"))
}

pub(crate) fn html_meta_content(html: &str, property: &str) -> Option<String> {
    html.split("<meta ").skip(1).find_map(|part| {
        let tag = part.split('>').next()?;
        let tag_property =
            html_attribute(tag, "property").or_else(|| html_attribute(tag, "name"))?;
        if tag_property == property {
            html_attribute(tag, "content")
        } else {
            None
        }
    })
}

fn html_hrefs(html: &str) -> Vec<String> {
    let needle = "href=\"";
    let mut rest = html;
    let mut hrefs = Vec::new();
    while let Some(position) = rest.find(needle) {
        rest = &rest[position + needle.len()..];
        if let Some(end) = rest.find('"') {
            let href = rest[..end].replace("&amp;", "&");
            if href.contains("/releases/download/") {
                hrefs.push(href);
            }
            rest = &rest[end + 1..];
        } else {
            break;
        }
    }
    hrefs
}

#[derive(serde::Deserialize)]
pub(crate) struct SourceReleaseQuery {
    repo: String,
}

#[derive(serde::Deserialize)]
pub(crate) struct ManifestProxyQuery {
    pub(crate) url: String,
}

struct CachedManifest {
    fetched_at: Instant,
    value: Value,
}

static MANIFEST_PROXY_CACHE: OnceLock<RwLock<HashMap<String, CachedManifest>>> = OnceLock::new();

fn manifest_proxy_cache() -> &'static RwLock<HashMap<String, CachedManifest>> {
    MANIFEST_PROXY_CACHE.get_or_init(|| RwLock::new(HashMap::new()))
}

fn is_allowed_manifest_url(raw: &str) -> Result<reqwest::Url, &'static str> {
    let parsed = reqwest::Url::parse(raw.trim()).map_err(|_| "URL manifest tidak valid")?;
    if parsed.scheme() != "https" {
        return Err("URL manifest harus menggunakan HTTPS");
    }
    let Some(host) = parsed.host_str() else {
        return Err("Host URL manifest tidak valid");
    };
    let lower = host.to_ascii_lowercase();
    let allowed_host = matches!(
        lower.as_str(),
        "github.com"
            | "raw.githubusercontent.com"
            | "objects.githubusercontent.com"
            | "release-assets.githubusercontent.com"
            | "cdn.jsdelivr.net"
            | "patch-bundles.api.jmancentral.com"
            | "gitlab.com"
    ) || lower.ends_with(".github.io");
    if !allowed_host {
        return Err("Host URL manifest tidak diizinkan untuk proxy lokal");
    }
    Ok(parsed)
}

pub(crate) async fn get_source_manifest(
    State(state): State<AppState>,
    Query(query): Query<ManifestProxyQuery>,
) -> Response {
    const CACHE_TTL: Duration = Duration::from_secs(15 * 60);
    const MAX_MANIFEST_BYTES: usize = 16 * 1024 * 1024;
    let parsed = match is_allowed_manifest_url(&query.url) {
        Ok(url) => url,
        Err(message) => {
            return (StatusCode::BAD_REQUEST, Json(json!({ "error": message }))).into_response();
        }
    };
    let url = parsed.to_string();
    if let Some(cached) = manifest_proxy_cache().read().await.get(&url) {
        if cached.fetched_at.elapsed() < CACHE_TTL {
            return Json(cached.value.clone()).into_response();
        }
    }
    let response = match state
        .client
        .get(&url)
        .header("User-Agent", "RVX-Setup-Wizard/2.1")
        .header("Accept", "application/json")
        .send()
        .await
    {
        Ok(res) if res.status().is_success() => res,
        Ok(res) => {
            return (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "error": format!("Manifest host returned {}", res.status()) })),
            )
                .into_response();
        }
        Err(error) => {
            return (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "error": error.to_string() })),
            )
                .into_response();
        }
    };
    if let Some(len) = response.content_length() {
        if len > MAX_MANIFEST_BYTES as u64 {
            return (
                StatusCode::PAYLOAD_TOO_LARGE,
                Json(json!({ "error": "Ukuran manifest patch terlalu besar" })),
            )
                .into_response();
        }
    }
    let bytes = match response.bytes().await {
        Ok(bytes) if bytes.len() <= MAX_MANIFEST_BYTES => bytes,
        Ok(_) => {
            return (
                StatusCode::PAYLOAD_TOO_LARGE,
                Json(json!({ "error": "Ukuran manifest patch melebihi batas 16 MB" })),
            )
                .into_response();
        }
        Err(error) => {
            return (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "error": error.to_string() })),
            )
                .into_response();
        }
    };
    let parsed_json: Value = match serde_json::from_slice::<Value>(&bytes) {
        Ok(value)
            if value.is_array()
                || value.get("patches").is_some()
                || value.get("releases").is_some() =>
        {
            value
        }
        Ok(_) => {
            return (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "error": "Format manifest patch tidak dikenali" })),
            )
                .into_response();
        }
        Err(error) => {
            return (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "error": format!("Manifest bukan JSON valid: {error}") })),
            )
                .into_response();
        }
    };
    manifest_proxy_cache().write().await.insert(
        url,
        CachedManifest {
            fetched_at: Instant::now(),
            value: parsed_json.clone(),
        },
    );
    Json(parsed_json).into_response()
}

#[cfg(test)]
mod manifest_proxy_tests {
    use super::is_allowed_manifest_url;

    #[test]
    fn allows_trusted_https_manifest_hosts_and_blocks_private_schemes() {
        assert!(is_allowed_manifest_url(
            "https://github.com/anddea/revanced-patches/releases/download/v5.0.0-dev.1/patches.json"
        )
        .is_ok());
        assert!(is_allowed_manifest_url("http://github.com/a/b/patches.json").is_err());
        assert!(is_allowed_manifest_url("https://127.0.0.1/patches.json").is_err());
    }
}
