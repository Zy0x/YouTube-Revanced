use crate::state::AppState;
use axum::{
    extract::{Query, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Json, Response},
};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::OnceLock;
use std::time::{Duration, Instant};
use tokio::sync::RwLock;

#[derive(Clone)]
struct CachedRepoReleases {
    fetched_at: Instant,
    etag: Option<String>,
    last_modified: Option<String>,
    cooldown_until: Option<Instant>,
    is_summary: bool,
    has_more: bool,
    releases: Vec<Value>,
}

#[derive(Clone)]
struct CachedTagAssets {
    fetched_at: Instant,
    assets: Vec<Value>,
}

static REPO_RELEASE_CACHE: OnceLock<RwLock<HashMap<String, CachedRepoReleases>>> = OnceLock::new();
static TAG_ASSET_CACHE: OnceLock<RwLock<HashMap<String, CachedTagAssets>>> = OnceLock::new();

fn repo_release_cache() -> &'static RwLock<HashMap<String, CachedRepoReleases>> {
    REPO_RELEASE_CACHE.get_or_init(|| RwLock::new(HashMap::new()))
}

fn tag_asset_cache() -> &'static RwLock<HashMap<String, CachedTagAssets>> {
    TAG_ASSET_CACHE.get_or_init(|| RwLock::new(HashMap::new()))
}

fn parse_retry_after_secs(headers: &reqwest::header::HeaderMap) -> u64 {
    if let Some(secs) = headers
        .get(reqwest::header::RETRY_AFTER)
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.trim().parse::<u64>().ok())
    {
        return secs.clamp(15, 600);
    }
    60
}

fn releases_response(
    releases: Vec<Value>,
    status_label: &str,
    retry_after_secs: Option<u64>,
    has_more: bool,
) -> Response {
    let mut headers = HeaderMap::new();
    if let Ok(val) = HeaderValue::from_str(status_label) {
        headers.insert("x-rvx-release-status", val);
    }
    if let Ok(val) = HeaderValue::from_str(if has_more { "true" } else { "false" }) {
        headers.insert("x-rvx-has-more", val);
    }
    if let Some(secs) = retry_after_secs {
        if let Ok(val) = HeaderValue::from_str(&secs.to_string()) {
            headers.insert(header::RETRY_AFTER, val.clone());
            headers.insert("x-rvx-retry-after", val);
        }
    }
    (StatusCode::OK, headers, Json(json!(releases))).into_response()
}

fn is_prerelease_tag(tag: &str) -> bool {
    let normalized = tag.to_ascii_lowercase();
    ["dev", "pre", "alpha", "beta", "rc"]
        .iter()
        .any(|marker| normalized.contains(marker))
}

fn extract_balanced_div_inner(html: &str) -> &str {
    let mut depth: usize = 1;
    let mut cursor: usize = 0;
    while cursor < html.len() {
        let rest = &html[cursor..];
        let next_open = rest.find("<div").map(|pos| cursor + pos);
        let next_close = rest.find("</div>").map(|pos| cursor + pos);
        match (next_open, next_close) {
            (_, None) => break,
            (Some(open_pos), Some(close_pos)) if open_pos < close_pos => {
                let after = html.as_bytes().get(open_pos + 4).copied();
                if matches!(after, Some(b'>' | b' ' | b'\t' | b'\r' | b'\n')) {
                    depth += 1;
                }
                cursor = open_pos + 4;
            }
            (_, Some(close_pos)) => {
                depth -= 1;
                if depth == 0 {
                    return &html[..close_pos];
                }
                cursor = close_pos + 6;
            }
        }
    }
    html
}

fn parse_html_release_entries(html: &str, repo: &str, page: u32) -> (Vec<AtomEntryMeta>, bool) {
    let expected_prefix = format!("/{}/releases/tag/", repo.to_ascii_lowercase());
    let mut out = Vec::new();
    let mut seen_tags = std::collections::HashSet::new();
    for section_raw in html.split("<section id=\"release-").skip(1) {
        let section_end = section_raw.find("</section>").unwrap_or(section_raw.len());
        let section = &section_raw[..section_end];
        let mut found_tag = None;
        let mut found_name = String::new();
        for part in section.split("<a ").skip(1) {
            let Some(tag_close) = part.find('>') else {
                continue;
            };
            let attrs = &part[..tag_close];
            let Some(href) = html_attribute(attrs, "href") else {
                continue;
            };
            let href_lower = href.to_ascii_lowercase();
            if !href_lower.starts_with(&expected_prefix) {
                continue;
            }
            let raw_tag = &href[expected_prefix.len()..];
            let clean_tag = raw_tag.split(['?', '#']).next().unwrap_or("").trim();
            if clean_tag.is_empty() {
                continue;
            }
            let after = &part[tag_close + 1..];
            let inner_end = after.find("</a>").unwrap_or(0);
            let label = after[..inner_end].trim();
            found_tag = Some(clean_tag.to_string());
            found_name = if label.is_empty() {
                clean_tag.to_string()
            } else {
                decode_xml_entities(label)
            };
            break;
        }
        let Some(tag) = found_tag else {
            continue;
        };
        if !seen_tags.insert(tag.clone()) {
            continue;
        }
        let updated = section
            .split("<relative-time ")
            .nth(1)
            .and_then(|part| part.split('>').next())
            .and_then(|attrs| html_attribute(attrs, "datetime"))
            .unwrap_or_default();
        let (header_slice, body) = if let Some(mb_pos) = section.find("class=\"markdown-body") {
            let after_attr = &section[mb_pos..];
            if let Some(gt_rel) = after_attr.find('>') {
                (
                    &section[..mb_pos],
                    extract_balanced_div_inner(&after_attr[gt_rel + 1..])
                        .trim()
                        .to_string(),
                )
            } else {
                (&section[..mb_pos], String::new())
            }
        } else {
            (section, String::new())
        };
        let prerelease = header_slice.contains(">Pre-release<")
            || header_slice.contains("Label: Pre-release")
            || is_prerelease_tag(&tag);
        out.push(AtomEntryMeta {
            tag,
            name: found_name,
            updated,
            body,
            prerelease,
        });
    }
    let next_page_marker = format!("/{}/releases?page={}", repo.to_ascii_lowercase(), page + 1);
    let has_more =
        html.contains("rel=\"next\"") || html.to_ascii_lowercase().contains(&next_page_marker);
    (out, has_more)
}

struct AtomEntryMeta {
    tag: String,
    name: String,
    updated: String,
    body: String,
    prerelease: bool,
}

fn parse_atom_entries(feed: &str, repo: &str) -> Vec<AtomEntryMeta> {
    let release_prefix = format!("https://github.com/{}/releases/tag/", repo);
    let mut out = Vec::new();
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
        let tag = release_url.trim_start_matches(&release_prefix).to_string();
        if tag.is_empty() {
            continue;
        }
        let prerelease = is_prerelease_tag(&tag);
        out.push(AtomEntryMeta {
            tag,
            name,
            updated,
            body: xml_text(entry, "content").unwrap_or_default(),
            prerelease,
        });
    }
    out
}

async fn resolve_release_assets(
    client: &reqwest::Client,
    repo: &str,
    tag: &str,
) -> Result<Vec<Value>, StatusCode> {
    let cache_key = format!("{repo}@{tag}");
    if let Some(cached) = tag_asset_cache().read().await.get(&cache_key) {
        let ttl = if cached.assets.is_empty() {
            Duration::from_secs(60)
        } else {
            Duration::from_secs(12 * 60 * 60)
        };
        if cached.fetched_at.elapsed() < ttl {
            return Ok(cached.assets.clone());
        }
    }

    let expanded_url = format!("https://github.com/{repo}/releases/expanded_assets/{tag}");
    let response = client
        .get(&expanded_url)
        .header("User-Agent", "RVX-Setup-Wizard/2.1")
        .send()
        .await
        .map_err(|_| StatusCode::BAD_GATEWAY)?;
    if matches!(
        response.status(),
        StatusCode::TOO_MANY_REQUESTS | StatusCode::FORBIDDEN
    ) {
        return Err(response.status());
    }
    if !response.status().is_success() {
        return Err(StatusCode::BAD_GATEWAY);
    }
    let assets_html = response.text().await.map_err(|_| StatusCode::BAD_GATEWAY)?;
    let asset_prefix = format!("/{repo}/releases/download/");
    let mut assets = Vec::new();
    let mut has_bundle = false;
    for href in html_hrefs(&assets_html) {
        if !href.starts_with(&asset_prefix) {
            continue;
        }
        let lower = href.to_ascii_lowercase();
        let is_bundle = lower.ends_with(".mpp") || lower.ends_with(".reseam");
        let is_manifest = lower.ends_with("/patches.json") || lower.ends_with("/patches-list.json");
        if !is_bundle && !is_manifest {
            continue;
        }
        if is_bundle {
            has_bundle = true;
        }
        let asset_name = href.rsplit('/').next().unwrap_or_default();
        assets.push(json!({
            "name": asset_name,
            "browser_download_url": format!("https://github.com{href}")
        }));
    }
    let valid_assets = if has_bundle { assets } else { Vec::new() };
    {
        let mut cache = tag_asset_cache().write().await;
        if cache.len() > 600 {
            cache.retain(|_, v| v.fetched_at.elapsed() < Duration::from_secs(6 * 60 * 60));
        }
        cache.insert(
            cache_key,
            CachedTagAssets {
                fetched_at: Instant::now(),
                assets: valid_assets.clone(),
            },
        );
    }
    Ok(valid_assets)
}

pub(crate) async fn get_source_releases(
    State(state): State<AppState>,
    Query(query): Query<SourceReleaseQuery>,
) -> impl IntoResponse {
    const FEED_FRESH_TTL: Duration = Duration::from_secs(120);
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

    let page = query.page.unwrap_or(1).clamp(1, 50);
    let repo_key = if page == 1 {
        query.repo.to_ascii_lowercase()
    } else {
        format!("{}#page={page}", query.repo.to_ascii_lowercase())
    };
    let force_refresh = query.fresh.unwrap_or(false);
    let summary_only = page == 1 && query.summary_only.unwrap_or(false);
    let existing = repo_release_cache().read().await.get(&repo_key).cloned();
    if let Some(cached) = existing.as_ref() {
        if let Some(until) = cached.cooldown_until {
            if Instant::now() < until {
                let remaining = until
                    .saturating_duration_since(Instant::now())
                    .as_secs()
                    .max(1);
                if !cached.releases.is_empty() {
                    return releases_response(
                        cached.releases.clone(),
                        "rate-limited",
                        Some(remaining),
                        cached.has_more,
                    );
                }
                return (
                    StatusCode::TOO_MANY_REQUESTS,
                    Json(json!({ "error": "GitHub sedang membatasi permintaan sementara.", "rate_limited": true, "retry_after_seconds": remaining })),
                )
                    .into_response();
            }
        }
        if !force_refresh
            && (summary_only || !cached.is_summary)
            && cached.fetched_at.elapsed() < FEED_FRESH_TTL
        {
            return releases_response(
                cached.releases.clone(),
                "fresh-cache",
                None,
                cached.has_more,
            );
        }
    }

    let feed_url = if page == 1 {
        format!("https://github.com/{}/releases.atom", query.repo)
    } else {
        format!("https://github.com/{}/releases?page={page}", query.repo)
    };
    let mut request = state
        .client
        .get(&feed_url)
        .header("User-Agent", "RVX-Setup-Wizard/2.1");
    let upgrading_summary = !summary_only && existing.as_ref().is_some_and(|c| c.is_summary);
    if !upgrading_summary {
        if let Some(etag) = existing.as_ref().and_then(|c| c.etag.as_deref()) {
            request = request.header(header::IF_NONE_MATCH, etag);
        }
        if let Some(lm) = existing.as_ref().and_then(|c| c.last_modified.as_deref()) {
            request = request.header(header::IF_MODIFIED_SINCE, lm);
        }
    }

    let feed_response = match request.send().await {
        Ok(res) if res.status() == reqwest::StatusCode::NOT_MODIFIED => {
            if let Some(mut cached) = existing {
                cached.fetched_at = Instant::now();
                cached.cooldown_until = None;
                let releases = cached.releases.clone();
                let has_more = cached.has_more;
                repo_release_cache().write().await.insert(repo_key, cached);
                return releases_response(releases, "not-modified", None, has_more);
            }
            return (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "error": "GitHub returned 304 without cache" })),
            )
                .into_response();
        }
        Ok(res)
            if matches!(
                res.status(),
                reqwest::StatusCode::TOO_MANY_REQUESTS | reqwest::StatusCode::FORBIDDEN
            ) =>
        {
            let secs = parse_retry_after_secs(res.headers());
            let until = Instant::now() + Duration::from_secs(secs);
            if let Some(mut cached) = existing {
                cached.cooldown_until = Some(until);
                let releases = cached.releases.clone();
                let has_more = cached.has_more;
                repo_release_cache().write().await.insert(repo_key, cached);
                if !releases.is_empty() {
                    return releases_response(releases, "rate-limited", Some(secs), has_more);
                }
            }
            return (
                StatusCode::TOO_MANY_REQUESTS,
                Json(json!({ "error": format!("GitHub returned {}", res.status()), "rate_limited": true, "retry_after_seconds": secs })),
            )
                .into_response();
        }
        Ok(res) if res.status().is_success() => res,
        Ok(res) => {
            if let Some(cached) = existing.filter(|c| !c.releases.is_empty()) {
                return releases_response(cached.releases, "stale-fallback", None, cached.has_more);
            }
            return (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "error": format!("GitHub returned {}", res.status()) })),
            )
                .into_response();
        }
        Err(error) => {
            if let Some(cached) = existing.filter(|c| !c.releases.is_empty()) {
                return releases_response(cached.releases, "stale-fallback", None, cached.has_more);
            }
            return (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "error": error.to_string() })),
            )
                .into_response();
        }
    };

    let etag = feed_response
        .headers()
        .get(header::ETAG)
        .and_then(|v| v.to_str().ok())
        .map(str::to_string);
    let last_modified = feed_response
        .headers()
        .get(header::LAST_MODIFIED)
        .and_then(|v| v.to_str().ok())
        .map(str::to_string);
    let feed = match feed_response.text().await {
        Ok(text) => text,
        Err(error) => {
            if let Some(cached) = existing.filter(|c| !c.releases.is_empty()) {
                return releases_response(cached.releases, "stale-fallback", None, cached.has_more);
            }
            return (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "error": error.to_string() })),
            )
                .into_response();
        }
    };

    let (mut entries, has_more) = if page == 1 {
        let parsed = parse_atom_entries(&feed, &query.repo);
        let more = parsed.len() >= 10;
        (parsed, more)
    } else {
        parse_html_release_entries(&feed, &query.repo, page)
    };
    if summary_only && entries.len() > 2 {
        let first_pre = entries[0].prerelease;
        let opp_idx = entries.iter().position(|e| e.prerelease != first_pre);
        let mut selected = Vec::with_capacity(2);
        let mut rest: Vec<Option<AtomEntryMeta>> = entries.into_iter().map(Some).collect();
        if let Some(first) = rest[0].take() {
            selected.push(first);
        }
        if let Some(idx) = opp_idx {
            if let Some(other) = rest[idx].take() {
                selected.push(other);
            }
        } else if rest.len() > 1 {
            if let Some(second) = rest[1].take() {
                selected.push(second);
            }
        }
        entries = selected;
    }
    let mut resolved_assets: Vec<Option<Vec<Value>>> = vec![None; entries.len()];
    let mut hit_rate_limit = false;
    for chunk_start in (0..entries.len()).step_by(4) {
        let chunk_end = (chunk_start + 4).min(entries.len());
        let futures = (chunk_start..chunk_end).map(|idx| {
            let client = state.client.clone();
            let repo = query.repo.clone();
            let tag = entries[idx].tag.clone();
            async move { (idx, resolve_release_assets(&client, &repo, &tag).await) }
        });
        for (idx, res) in futures_util::future::join_all(futures).await {
            match res {
                Ok(assets) => resolved_assets[idx] = Some(assets),
                Err(code)
                    if matches!(code, StatusCode::TOO_MANY_REQUESTS | StatusCode::FORBIDDEN) =>
                {
                    hit_rate_limit = true;
                }
                Err(_) => {}
            }
        }
        if hit_rate_limit {
            break;
        }
    }

    let mut releases = Vec::new();
    for (entry, maybe_assets) in entries.into_iter().zip(resolved_assets.into_iter()) {
        let Some(assets) = maybe_assets else {
            continue;
        };
        if assets.is_empty() {
            continue;
        }
        releases.push(json!({
            "tag_name": entry.tag,
            "name": entry.name,
            "published_at": entry.updated,
            "prerelease": entry.prerelease,
            "draft": false,
            "body": entry.body,
            "assets": assets
        }));
    }

    let cached_record = CachedRepoReleases {
        fetched_at: Instant::now(),
        etag,
        last_modified,
        cooldown_until: if hit_rate_limit {
            Some(Instant::now() + Duration::from_secs(60))
        } else {
            None
        },
        is_summary: summary_only && existing.as_ref().map(|c| c.is_summary).unwrap_or(true),
        has_more,
        releases: if releases.is_empty() {
            existing
                .as_ref()
                .map(|c| c.releases.clone())
                .unwrap_or_default()
        } else {
            releases.clone()
        },
    };
    let final_releases = cached_record.releases.clone();
    repo_release_cache()
        .write()
        .await
        .insert(repo_key, cached_record);
    if hit_rate_limit && final_releases.is_empty() {
        return (
            StatusCode::TOO_MANY_REQUESTS,
            Json(json!({ "error": "GitHub sedang membatasi permintaan aset rilis.", "rate_limited": true, "retry_after_seconds": 60 })),
        )
            .into_response();
    }
    releases_response(
        final_releases,
        if hit_rate_limit {
            "rate-limited"
        } else {
            "fresh"
        },
        if hit_rate_limit { Some(60) } else { None },
        has_more,
    )
}

fn decode_xml_entities(value: &str) -> String {
    value
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#34;", "\"")
        .replace("&apos;", "'")
        .replace("&#39;", "'")
        .replace("&#039;", "'")
        .replace("&amp;", "&")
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
    Some(decode_xml_entities(value))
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
    fresh: Option<bool>,
    summary_only: Option<bool>,
    page: Option<u32>,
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

    #[test]
    fn parses_atom_entries_with_prerelease_detection() {
        let xml = r#"
        <feed>
          <entry>
            <title>v2.6.0-dev.2</title>
            <updated>2026-12-06T12:00:00Z</updated>
            <link rel="alternate" type="text/html" href="https://github.com/MorpheApp/morphe-patches/releases/tag/v2.6.0-dev.2"/>
            <content type="html">&lt;p&gt;&lt;a href=&quot;https://github.com/MorpheApp/morphe-patches/compare/v2.6.0-dev.1...v2.6.0-dev.2&quot;&gt;Compare&lt;/a&gt;&lt;/p&gt;</content>
          </entry>
          <entry>
            <title>v2.5.0</title>
            <updated>2026-12-04T12:00:00Z</updated>
            <link rel="alternate" type="text/html" href="https://github.com/MorpheApp/morphe-patches/releases/tag/v2.5.0"/>
          </entry>
        </feed>"#;
        let entries = super::parse_atom_entries(xml, "MorpheApp/morphe-patches");
        assert_eq!(entries.len(), 2);
        assert_eq!(entries[0].tag, "v2.6.0-dev.2");
        assert!(entries[0].prerelease);
        assert!(entries[0]
            .body
            .contains("<a href=\"https://github.com/MorpheApp/morphe-patches/compare/v2.6.0-dev.1...v2.6.0-dev.2\">Compare</a>"));
        assert_eq!(entries[1].tag, "v2.5.0");
        assert!(!entries[1].prerelease);
    }

    #[test]
    fn parses_paginated_github_html_release_entries() {
        let html = r#"
        <section id="release-v4.3.1-dev.1">
          <a href="/anddea/revanced-patches/releases/tag/v4.3.1-dev.1">v4.3.1-dev.1</a>
          <span>Pre-release</span>
          <relative-time datetime="2026-09-28T12:51:41Z"></relative-time>
          <div class="markdown-body tmp-my-3"><div class="markdown-alert">Note</div><p>Dev change</p></div>
        </section>
        <section id="release-v4.3.0">
          <a href="/anddea/revanced-patches/releases/tag/v4.3.0">v4.3.0</a>
          <relative-time datetime="2026-09-28T12:26:39Z"></relative-time>
          <div class="markdown-body tmp-my-3"><p>Stable release notes</p></div>
        </section>
        <a rel="next" href="/anddea/revanced-patches/releases?page=3">Next</a>"#;
        let (entries, has_more) =
            super::parse_html_release_entries(html, "anddea/revanced-patches", 2);
        assert!(has_more);
        assert_eq!(entries.len(), 2);
        assert_eq!(entries[0].tag, "v4.3.1-dev.1");
        assert!(entries[0].prerelease);
        assert!(entries[0].body.contains("Dev change"));
        assert_eq!(entries[1].tag, "v4.3.0");
        assert!(!entries[1].prerelease);
        assert_eq!(entries[1].updated, "2026-09-28T12:26:39Z");
    }
}
