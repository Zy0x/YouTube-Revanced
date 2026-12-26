use crate::state::AppState;
use futures_util::StreamExt;
use std::fs::File;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tokio::io::AsyncWriteExt;

const USER_AGENT: &str = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const APKPURE_USER_AGENT: &str = "APKPure/3.20.0 (Android 14)";
const APKPURE_PROJECTA_HEADER: &str = r#"{"device_info":{"os_ver":"34"}}"#;
const METADATA_TIMEOUT: Duration = Duration::from_secs(10);

#[allow(dead_code)]
pub fn validate_apk_file(path: &Path) -> Result<bool, String> {
    if !path.exists() {
        return Ok(false);
    }
    let metadata = std::fs::metadata(path).map_err(|e| e.to_string())?;
    if metadata.len() == 0 {
        return Ok(false);
    }

    let file = File::open(path).map_err(|e| e.to_string())?;
    let archive = match zip::ZipArchive::new(file) {
        Ok(a) => a,
        Err(_) => return Ok(false),
    };

    drop(archive);
    Ok(crate::apk::inspect_apk(path).is_ok())
}

fn floor_char_boundary(s: &str, idx: usize) -> usize {
    let mut i = idx.min(s.len());
    while i > 0 && !s.is_char_boundary(i) {
        i -= 1;
    }
    i
}

fn extract_attr(tag: &str, attr: &str) -> Option<String> {
    let needle = format!("{}=\"", attr);
    let start = tag.find(&needle)? + needle.len();
    let end = tag[start..].find('"')? + start;
    Some(tag[start..end].to_string())
}

pub(crate) fn pick_apkmirror_apk_variant(html: &str) -> Option<String> {
    if let Some(canon_pos) = html.find("rel=\"canonical\"") {
        let start = html[..canon_pos].rfind('<').unwrap_or(0);
        let end = html[canon_pos..]
            .find('>')
            .map(|i| canon_pos + i + 1)
            .unwrap_or(html.len());
        if let Some(href) = extract_attr(&html[start..end], "href") {
            if href.contains("-android-apk-download/") || href.contains("-apk-download/") {
                return Some(href.replace("&amp;", "&"));
            }
        }
    }

    let mut candidates: Vec<(i32, String)> = Vec::new();
    let markers = ["-android-apk-download/", "-apk-download/"];
    for marker in markers {
        let mut cursor = 0;
        while let Some(rel) = html[cursor..].find(marker) {
            let pos = cursor + rel;
            cursor = pos + marker.len();
            let Some(href_start) = html[..pos].rfind("href=\"") else {
                continue;
            };
            let start = href_start + 6;
            let raw_path = &html[start..pos + marker.len()];
            if raw_path.contains('"') || raw_path.contains('<') {
                continue;
            }
            let full_url = if raw_path.starts_with("https://") {
                raw_path.replace("&amp;", "&")
            } else {
                format!(
                    "https://www.apkmirror.com{}",
                    raw_path.replace("&amp;", "&")
                )
            };
            if candidates.iter().any(|(_, u)| u == &full_url) {
                continue;
            }
            let after = pos + marker.len();
            let next_row = html[after..]
                .find("table-row")
                .map(|i| after + i)
                .unwrap_or(html.len());
            let row_end = floor_char_boundary(html, (after + 600).min(next_row).min(html.len()));
            let context = &html[after..row_end];
            let lower = context.to_ascii_lowercase();
            let mut score = 0;
            // Standalone APK over split BUNDLE (apkm)
            if lower.contains(">bundle<") || lower.contains("apkm-badge\">bundle") {
                score -= 200;
            }
            if lower.contains(">apk<") || lower.contains("apkm-badge\">apk") {
                score += 200;
            }
            if lower.contains("universal") || lower.contains("noarch") {
                score += 60;
            }
            if lower.contains("nodpi") {
                score += 30;
            }
            if lower.contains("arm64-v8a") {
                score += 20;
            }
            candidates.push((score, full_url));
        }
    }

    candidates
        .into_iter()
        .max_by_key(|(score, _)| *score)
        .map(|(_, url)| url)
}

fn find_apkmirror_release_url(html: &str, app_path: &str, version: &str) -> Option<String> {
    let want = normalize_ver(version);
    if want.is_empty() {
        return None;
    }
    let dotted_slug = want.replace('.', "-");
    let mut best: Option<(i32, String)> = None;
    let mut cursor = 0;
    while let Some(rel) = html[cursor..].find("-release/") {
        let end = cursor + rel + "-release/".len();
        cursor = end;
        let Some(href_start) = html[..end].rfind("href=\"") else {
            continue;
        };
        let href = &html[href_start + 6..end];
        if href.contains('"') || href.contains('<') || !href.contains(app_path) {
            continue;
        }
        let lower = href.to_ascii_lowercase();
        let score = if lower.contains(&format!("-{}-release/", dotted_slug)) {
            100
        } else if lower.contains(&dotted_slug) {
            50
        } else {
            continue;
        };
        let full = if href.starts_with("https://") {
            href.replace("&amp;", "&")
        } else {
            format!("https://www.apkmirror.com{}", href.replace("&amp;", "&"))
        };
        if best.as_ref().is_none_or(|(s, _)| score > *s) {
            best = Some((score, full));
        }
    }
    best.map(|(_, u)| u)
}

fn is_cloudflare_challenge_parts(
    status: u16,
    cf_mitigated: Option<&str>,
    server: Option<&str>,
) -> bool {
    if cf_mitigated.is_some_and(|v| v.to_ascii_lowercase().contains("challenge")) {
        return true;
    }
    let is_cf_server = server.is_some_and(|v| v.to_ascii_lowercase().contains("cloudflare"));
    (status == 403 || status == 503) && is_cf_server
}

fn is_cloudflare_challenge(res: &reqwest::Response) -> bool {
    is_cloudflare_challenge_parts(
        res.status().as_u16(),
        res.headers().get("cf-mitigated").and_then(|v| v.to_str().ok()),
        res.headers()
            .get(reqwest::header::SERVER)
            .and_then(|v| v.to_str().ok()),
    )
}

pub fn apkmirror_release_url(package_name: &str, version: &str) -> String {
    let clean_ver = version.trim().trim_start_matches('v');
    if let Some((org_slug, app_slug)) = apkmirror_slugs(package_name) {
        if !clean_ver.is_empty() {
            let v_slug = clean_ver.replace('.', "-");
            return format!(
                "https://www.apkmirror.com/apk/{}/{}/{}-{}-release/",
                org_slug, app_slug, app_slug, v_slug
            );
        }
        return format!("https://www.apkmirror.com/apk/{}/{}/", org_slug, app_slug);
    }
    if clean_ver.is_empty() {
        format!(
            "https://www.apkmirror.com/?s={}",
            encode_query_component(package_name)
        )
    } else {
        format!(
            "https://www.apkmirror.com/?s={}+{}",
            encode_query_component(package_name),
            encode_query_component(clean_ver)
        )
    }
}

async fn resolve_apkmirror_release_page(
    client: &reqwest::Client,
    package_name: &str,
    version: &str,
) -> Result<(String, String), String> {
    let slugs = apkmirror_alt_slugs(package_name);
    if slugs.is_empty() {
        return Err(format!(
            "APKMirror source does not have a slug mapping for {} yet",
            package_name
        ));
    }

    let v_slug = version.trim().trim_start_matches('v').replace('.', "-");
    let mut last_err = String::new();

    for &(org_slug, app_slug) in &slugs {
        let release_url = format!(
            "https://www.apkmirror.com/apk/{}/{}/{}-{}-release/",
            org_slug, app_slug, app_slug, v_slug
        );
        match client
            .get(&release_url)
            .timeout(METADATA_TIMEOUT)
            .header("User-Agent", USER_AGENT)
            .header("Cache-Control", "no-cache")
            .send()
            .await
        {
            Ok(res) if is_cloudflare_challenge(&res) => {
                return Err(
                    "APKMirror requires browser verification (Cloudflare challenge)".to_string(),
                );
            }
            Ok(res) if res.status().is_success() => {
                if let Ok(html) = res.text().await {
                    return Ok((release_url, html));
                }
            }
            Ok(res) if res.status().as_u16() == 404 => {
                let app_path = format!("/apk/{}/{}/", org_slug, app_slug);
                let app_url = format!("https://www.apkmirror.com{}", app_path);
                if let Ok(app_res) = client
                    .get(&app_url)
                    .timeout(METADATA_TIMEOUT)
                    .header("User-Agent", USER_AGENT)
                    .send()
                    .await
                {
                    if is_cloudflare_challenge(&app_res) {
                        return Err(
                            "APKMirror requires browser verification (Cloudflare challenge)"
                                .to_string(),
                        );
                    }
                    if app_res.status().is_success() {
                        if let Ok(app_html) = app_res.text().await {
                            if let Some(found_url) =
                                find_apkmirror_release_url(&app_html, &app_path, version)
                            {
                                if let Ok(rel_res) = client
                                    .get(&found_url)
                                    .timeout(METADATA_TIMEOUT)
                                    .header("User-Agent", USER_AGENT)
                                    .header("Referer", &app_url)
                                    .send()
                                    .await
                                {
                                    if is_cloudflare_challenge(&rel_res) {
                                        return Err(
                                            "APKMirror requires browser verification (Cloudflare challenge)"
                                                .to_string(),
                                        );
                                    }
                                    if rel_res.status().is_success() {
                                        if let Ok(html) = rel_res.text().await {
                                            return Ok((found_url, html));
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                last_err = format!("APKMirror release not found (HTTP 404) at {}", release_url);
            }
            Ok(res) => {
                last_err = format!("APKMirror returned HTTP {}", res.status());
            }
            Err(e) => {
                last_err = format!("Failed to load APKMirror release page: {}", e);
            }
        }
    }

    Err(if last_err.is_empty() {
        format!("APKMirror could not resolve {} v{}", package_name, version)
    } else {
        last_err
    })
}

async fn stream_response_to_apk_file(
    state: &AppState,
    res: reqwest::Response,
    source_name: &str,
    package_name: &str,
    version: &str,
    target_file: &Path,
) -> Result<PathBuf, String> {
    if is_cloudflare_challenge(&res) {
        return Err(format!(
            "{} requires browser verification (Cloudflare challenge)",
            source_name
        ));
    }
    if !res.status().is_success() {
        return Err(format!("{} returned HTTP {}", source_name, res.status()));
    }
    let total_size = res.content_length().unwrap_or(0);
    let mut stream = res.bytes_stream();
    let part = target_file.with_extension("source.part");
    let mut file = tokio::fs::File::create(&part)
        .await
        .map_err(|e| format!("Failed to create target file: {}", e))?;

    let mut downloaded: u64 = 0;
    let mut last_progress: u64 = 0;
    state.log(format!("DOWNLOAD_PROGRESS|apk|0|{}", total_size));
    while let Some(chunk_res) = stream.next().await {
        let chunk = match chunk_res {
            Ok(c) => c,
            Err(e) => {
                let _ = tokio::fs::remove_file(&part).await;
                return Err(format!("Download interrupted from {}: {}", source_name, e));
            }
        };
        if let Err(e) = file.write_all(&chunk).await {
            let _ = tokio::fs::remove_file(&part).await;
            return Err(format!("Failed to write APK file: {}", e));
        }
        downloaded += chunk.len() as u64;
        if downloaded.saturating_sub(last_progress) >= (total_size / 100).max(256 * 1024)
            || (total_size > 0 && downloaded >= total_size)
        {
            state.log(format!("DOWNLOAD_PROGRESS|apk|{}|{}", downloaded, total_size));
            last_progress = downloaded;
        }
    }
    state.log(format!("DOWNLOAD_PROGRESS|apk|{}|{}", downloaded, total_size));
    file.flush().await.map_err(|e| e.to_string())?;
    drop(file);
    if downloaded == 0 || (total_size > 0 && downloaded != total_size) {
        let _ = tokio::fs::remove_file(&part).await;
        return Err(format!(
            "Truncated APK download from {}: {} of {} bytes",
            source_name, downloaded, total_size
        ));
    }
    let part_check = part.clone();
    let pkg_check = package_name.to_string();
    let ver_check = version.to_string();
    let valid_res = tokio::task::spawn_blocking(move || {
        crate::apk::validate_target(&part_check, &pkg_check, &ver_check)
    })
    .await
    .map_err(|e| format!("APK validation task failed: {}", e))?;
    if let Err(err) = valid_res {
        let _ = tokio::fs::remove_file(&part).await;
        return Err(err);
    }
    #[cfg(windows)]
    if target_file.exists() {
        tokio::fs::remove_file(target_file)
            .await
            .map_err(|e| e.to_string())?;
    }
    tokio::fs::rename(&part, target_file)
        .await
        .map_err(|e| e.to_string())?;
    Ok(target_file.to_path_buf())
}

pub async fn scrape_and_download_apkmirror(
    state: &AppState,
    package_name: &str,
    version: &str,
    target_file: &Path,
) -> Result<PathBuf, String> {
    state.log(format!(
        "🔍 Checking APKMirror for {} v{}...",
        package_name, version
    ));
    let (initial_url, html1) =
        resolve_apkmirror_release_page(&state.client, package_name, version).await?;

    // Step 1: Prefer standalone APK variant over BUNDLE (.apkm)
    let variant_url = pick_apkmirror_apk_variant(&html1).ok_or_else(|| {
        "No standalone APK variant link found on APKMirror release page".to_string()
    })?;

    state.log(format!("📄 Fetching variant details: {}", variant_url));

    let res2 = state
        .client
        .get(&variant_url)
        .timeout(METADATA_TIMEOUT)
        .header("User-Agent", USER_AGENT)
        .header("Cache-Control", "no-cache")
        .header("Referer", &initial_url)
        .send()
        .await
        .map_err(|e| format!("Failed to load variant page: {}", e))?;

    if is_cloudflare_challenge(&res2) {
        return Err("APKMirror requires browser verification (Cloudflare challenge)".to_string());
    }
    if !res2.status().is_success() {
        return Err(format!(
            "APKMirror variant page returned HTTP {}",
            res2.status()
        ));
    }
    let html2 = res2.text().await.map_err(|e| e.to_string())?;

    // Step 2: Find downloadButton href
    let mut download_page_url = None;
    if let Some(pos) = html2.find("downloadButton") {
        if let Some(tag_start) = html2[..pos].rfind('<') {
            if let Some(tag_end) = html2[pos..].find('>') {
                let tag = &html2[tag_start..pos + tag_end];
                if let Some(href) = extract_attr(tag, "href") {
                    download_page_url = Some(format!(
                        "https://www.apkmirror.com{}",
                        href.replace("&amp;", "&")
                    ));
                }
            }
        }
    }

    let download_page_url = download_page_url
        .ok_or_else(|| "Download button not found on APKMirror variant page".to_string())?;

    state.log("📥 Resolving direct download link...");

    let res3 = state
        .client
        .get(&download_page_url)
        .timeout(METADATA_TIMEOUT)
        .header("User-Agent", USER_AGENT)
        .header("Cache-Control", "no-cache")
        .header("Referer", &variant_url)
        .send()
        .await
        .map_err(|e| format!("Failed to load download page: {}", e))?;

    if is_cloudflare_challenge(&res3) {
        return Err("APKMirror requires browser verification (Cloudflare challenge)".to_string());
    }
    if !res3.status().is_success() {
        return Err(format!(
            "APKMirror download page returned HTTP {}",
            res3.status()
        ));
    }
    let html3 = res3.text().await.map_err(|e| e.to_string())?;

    // Step 3: Find direct download link (download.php?id=...)
    let mut direct_dl_url = None;
    if let Some(pos) = html3.find("/wp-content/themes/APKMirror/download.php?") {
        if let Some(start) = html3[..pos].rfind("href=\"") {
            let start = start + 6;
            if let Some(end) = html3[pos..].find('"') {
                let path = &html3[start..pos + end];
                direct_dl_url = Some(format!(
                    "https://www.apkmirror.com{}",
                    path.replace("&amp;", "&")
                ));
            }
        }
    }

    let direct_dl_url = direct_dl_url
        .ok_or_else(|| "Direct download.php link not found on APKMirror".to_string())?;

    state.log(format!(
        "⬇️ Downloading Stock APK {} v{} from APKMirror...",
        package_name, version
    ));

    let res4 = state
        .client
        .get(&direct_dl_url)
        .timeout(Duration::from_secs(600))
        .header("User-Agent", USER_AGENT)
        .header("Referer", &download_page_url)
        .send()
        .await
        .map_err(|e| format!("Failed to start APK download: {}", e))?;

    stream_response_to_apk_file(
        state,
        res4,
        "APKMirror",
        package_name,
        version,
        target_file,
    )
    .await
}

fn apkmirror_alt_slugs(package_name: &str) -> Vec<(&'static str, &'static str)> {
    match package_name {
        "com.google.android.youtube" => vec![("google-inc", "youtube")],
        "com.google.android.apps.youtube.music" => vec![("google-inc", "youtube-music")],
        "com.twitter.android" => vec![("x-corp", "twitter"), ("x-corp", "x")],
        "com.reddit.frontpage" => vec![("redditinc", "reddit")],
        "com.instagram.android" => vec![("instagram", "instagram-instagram")],
        "com.instagram.barcelona" => vec![("instagram", "threads-an-instagram-app")],
        "com.zhiliaoapp.musically" => vec![("tiktok-pte-ltd", "tik-tok-including-musical-ly")],
        "com.ss.android.ugc.trill" => vec![("tiktok-pte-ltd", "tik-tok")],
        "com.spotify.music" => vec![("spotify-ltd", "spotify-music")],
        "com.facebook.katana" => vec![("facebook-2", "facebook")],
        "com.facebook.orca" => vec![("facebook-2", "messenger")],
        "tv.twitch.android.app" => vec![("twitch-interactive-inc", "twitch")],
        "org.telegram.messenger" => vec![("telegram-fz-llc", "telegram")],
        "com.google.android.inputmethod.latin" => vec![("google-inc", "gboard")],
        "com.lemon.lvoverseas" => vec![("bytedance-pte-ltd", "capcut")],
        "com.strava" => vec![("strava-inc", "strava-running-and-cycling-gps")],
        "com.duolingo" => vec![("duolingo", "duolingo-duolingo")],
        "com.google.android.apps.photos" => vec![("google-inc", "photos")],
        "com.adobe.lrmobile" => vec![("adobe", "lightroom")],
        "com.soundcloud.android" => vec![("soundcloud", "soundcloud-soundcloud")],
        _ => Vec::new(),
    }
}

fn apkmirror_slugs(package_name: &str) -> Option<(&'static str, &'static str)> {
    apkmirror_alt_slugs(package_name).into_iter().next()
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RemoteApkMatch {
    pub url: String,
    pub size: Option<u64>,
    pub version: String,
    pub source_name: &'static str,
    pub referer: Option<&'static str>,
    pub archive_ext: &'static str,
}

fn normalize_ver(version: &str) -> String {
    version.trim().trim_start_matches('v').to_lowercase()
}

fn same_version(left: &str, right: &str) -> bool {
    let a = normalize_ver(left);
    let b = normalize_ver(right);
    !a.is_empty() && a == b
}

pub(crate) fn parse_aptoide_meta(
    value: &serde_json::Value,
) -> Option<(String, String, Option<u64>)> {
    let file = value.get("data")?.get("file")?;
    let rank = file
        .get("malware")
        .and_then(|m| m.get("rank"))
        .and_then(|r| r.as_str())
        .unwrap_or("");
    if matches!(rank, "CRITICAL" | "WARNING") {
        return None;
    }
    let ver = file.get("vername")?.as_str()?.trim().to_string();
    let path = file
        .get("path")
        .and_then(|v| v.as_str())
        .filter(|s| s.starts_with("https://"))
        .or_else(|| {
            file.get("path_alt")
                .and_then(|v| v.as_str())
                .filter(|s| s.starts_with("https://"))
        })?
        .trim()
        .to_string();
    if ver.is_empty() || path.is_empty() {
        return None;
    }
    let size = file
        .get("filesize")
        .and_then(|v| v.as_u64())
        .filter(|&n| n > 0);
    Some((ver, path, size))
}

pub async fn resolve_aptoide_apk(
    client: &reqwest::Client,
    package_name: &str,
    target_version: &str,
) -> Option<RemoteApkMatch> {
    let want = normalize_ver(target_version);
    if want.is_empty() {
        return None;
    }
    let meta_url = format!(
        "https://ws75.aptoide.com/api/7/app/getMeta/package_name={}",
        package_name
    );
    if let Ok(res) = client
        .get(&meta_url)
        .timeout(Duration::from_secs(8))
        .header("User-Agent", USER_AGENT)
        .send()
        .await
    {
        if res.status().is_success() {
            if let Ok(json) = res.json::<serde_json::Value>().await {
                if let Some((ver, path, size)) = parse_aptoide_meta(&json) {
                    if same_version(&ver, target_version) {
                        return Some(RemoteApkMatch {
                            url: path,
                            size,
                            version: ver,
                            source_name: "Aptoide",
                            referer: None,
                            archive_ext: "apk",
                        });
                    }
                }
            }
        }
    }

    for versions_url in [
        format!(
            "https://ws75.aptoide.com/api/7/app/getVersions/package_name={}/limit=50",
            package_name
        ),
        format!(
            "https://ws75.aptoide.com/api/7/listAppVersions?package_name={}&limit=50",
            package_name
        ),
    ] {
        let Ok(res) = client
            .get(&versions_url)
            .timeout(Duration::from_secs(8))
            .header("User-Agent", USER_AGENT)
            .send()
            .await
        else {
            continue;
        };
        if !res.status().is_success() {
            continue;
        }
        let Ok(json) = res.json::<serde_json::Value>().await else {
            continue;
        };
        let Some(list) = json.get("list").and_then(|v| v.as_array()) else {
            continue;
        };
        let matched = list.iter().find_map(|item| {
            let file = item.get("file")?;
            let ver = file.get("vername")?.as_str()?;
            if !same_version(ver, target_version) {
                return None;
            }
            let direct_path = file
                .get("path")
                .and_then(|v| v.as_str())
                .filter(|s| s.starts_with("https://"))
                .map(|s| s.to_string());
            let size = file
                .get("filesize")
                .and_then(|v| v.as_u64())
                .filter(|&n| n > 0);
            Some((item.get("id").and_then(|v| v.as_u64()), ver.to_string(), direct_path, size))
        });

        if let Some((opt_id, ver, direct_path, direct_size)) = matched {
            if let Some(url) = direct_path {
                return Some(RemoteApkMatch {
                    url,
                    size: direct_size,
                    version: ver,
                    source_name: "Aptoide",
                    referer: None,
                    archive_ext: "apk",
                });
            }
            if let Some(matched_id) = opt_id {
                let by_id_url = format!(
                    "https://ws75.aptoide.com/api/7/app/getMeta/app_id={}",
                    matched_id
                );
                if let Ok(meta_res) = client
                    .get(&by_id_url)
                    .timeout(Duration::from_secs(8))
                    .header("User-Agent", USER_AGENT)
                    .send()
                    .await
                {
                    if meta_res.status().is_success() {
                        if let Ok(meta_json) = meta_res.json::<serde_json::Value>().await {
                            if let Some((v, path, size)) = parse_aptoide_meta(&meta_json) {
                                return Some(RemoteApkMatch {
                                    url: path,
                                    size,
                                    version: v,
                                    source_name: "Aptoide",
                                    referer: None,
                                    archive_ext: "apk",
                                });
                            }
                        }
                    }
                }
            }
        }
    }

    None
}

pub(crate) fn is_valid_appteka_download_url(raw: &str) -> bool {
    let url = raw.trim();
    if !url.starts_with("https://") || !url.contains("/download/") {
        return false;
    }
    let without_scheme = &url["https://".len()..];
    let host = without_scheme.split('/').next().unwrap_or("").to_ascii_lowercase();
    host == "appteka.store" || host.ends_with(".appteka.store")
}

fn score_appteka_abi(item: &serde_json::Value) -> i32 {
    let Some(abis) = item.get("abi").and_then(|v| v.as_array()) else {
        return 50;
    };
    if abis.is_empty() {
        return 50;
    }
    let mut score = 0;
    for abi in abis.iter().filter_map(|a| a.as_str()) {
        if abi == "arm64-v8a" {
            score = score.max(40);
        } else if abi == "armeabi-v7a" {
            score = score.max(20);
        } else if abi == "x86_64" {
            score = score.max(10);
        }
    }
    score
}

pub(crate) fn select_appteka_match(
    root: &serde_json::Value,
    package_name: &str,
    target_version: &str,
) -> Option<(Option<String>, Option<RemoteApkMatch>)> {
    let result = root.get("result")?;
    let info = result.get("info")?;
    if info.get("package")?.as_str()? != package_name {
        return None;
    }

    let info_ver = info.get("ver_name").and_then(|v| v.as_str()).unwrap_or("");
    let info_size = info.get("size").and_then(|v| v.as_u64()).filter(|&n| n > 0);
    let top_link = result
        .get("link")
        .and_then(|v| v.as_str())
        .map(|s| s.replace("&amp;", "&"))
        .filter(|s| is_valid_appteka_download_url(s));

    if same_version(info_ver, target_version) {
        if let Some(url) = top_link {
            return Some((
                None,
                Some(RemoteApkMatch {
                    url,
                    size: info_size,
                    version: info_ver.to_string(),
                    source_name: "Appteka",
                    referer: Some("https://appteka.store/"),
                    archive_ext: "apk",
                }),
            ));
        }
    }

    let versions = result.get("versions")?.as_array()?;
    let best = versions
        .iter()
        .filter_map(|item| {
            let ver = item.get("ver_name")?.as_str()?;
            if !same_version(ver, target_version) {
                return None;
            }
            let app_id = item.get("app_id")?.as_str()?.trim();
            if app_id.is_empty() {
                return None;
            }
            let size = item.get("size").and_then(|v| v.as_u64()).filter(|&n| n > 0);
            let downloads = item.get("downloads").and_then(|v| v.as_i64()).unwrap_or(0).clamp(0, 100) as i32;
            let score = score_appteka_abi(item) * 1000 + downloads;
            Some((score, app_id.to_string(), ver.to_string(), size))
        })
        .max_by_key(|(score, _, _, _)| *score)?;

    Some((
        Some(best.1),
        best.3.map(|sz| RemoteApkMatch {
            url: String::new(),
            size: Some(sz),
            version: best.2,
            source_name: "Appteka",
            referer: Some("https://appteka.store/"),
            archive_ext: "apk",
        }),
    ))
}

fn encode_query_component(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    for byte in raw.as_bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(*byte as char);
            }
            _ => {
                out.push('%');
                out.push(char::from_digit((byte >> 4) as u32, 16).unwrap().to_ascii_uppercase());
                out.push(char::from_digit((byte & 0x0f) as u32, 16).unwrap().to_ascii_uppercase());
            }
        }
    }
    out
}

async fn resolve_appteka_apk(
    client: &reqwest::Client,
    package_name: &str,
    target_version: &str,
    need_download_url: bool,
) -> Option<RemoteApkMatch> {
    if normalize_ver(target_version).is_empty() {
        return None;
    }
    let encoded_pkg = encode_query_component(package_name);
    let lookup_url = format!(
        "https://appteka.store/api/1/app/info?package={}&locale=en",
        encoded_pkg
    );
    let res = client
        .get(&lookup_url)
        .timeout(METADATA_TIMEOUT)
        .header("User-Agent", USER_AGENT)
        .send()
        .await
        .ok()?;
    if !res.status().is_success() {
        return None;
    }
    let root = res.json::<serde_json::Value>().await.ok()?;
    let (next_app_id, mut quick_match) =
        select_appteka_match(&root, package_name, target_version)?;

    let Some(app_id) = next_app_id else {
        return quick_match;
    };

    if !need_download_url && quick_match.as_ref().and_then(|m| m.size).is_some() {
        return quick_match;
    }

    let detail_url = format!(
        "https://appteka.store/api/1/app/info?app_id={}&locale=en",
        encode_query_component(&app_id)
    );
    let detail_res = client
        .get(&detail_url)
        .timeout(METADATA_TIMEOUT)
        .header("User-Agent", USER_AGENT)
        .send()
        .await
        .ok()?;
    if !detail_res.status().is_success() {
        return quick_match.take().filter(|m| !m.url.is_empty());
    }
    let detail_root = detail_res.json::<serde_json::Value>().await.ok()?;
    let result = detail_root.get("result")?;
    let info = result.get("info")?;
    if info.get("package")?.as_str()? != package_name {
        return None;
    }
    let link = result
        .get("link")?
        .as_str()?
        .replace("&amp;", "&");
    if !is_valid_appteka_download_url(&link) {
        return None;
    }
    let ver = info
        .get("ver_name")
        .and_then(|v| v.as_str())
        .unwrap_or(target_version)
        .to_string();
    let size = info
        .get("size")
        .and_then(|v| v.as_u64())
        .filter(|&n| n > 0)
        .or_else(|| quick_match.and_then(|m| m.size));

    Some(RemoteApkMatch {
        url: link,
        size,
        version: ver,
        source_name: "Appteka",
        referer: Some("https://appteka.store/"),
        archive_ext: "apk",
    })
}

pub(crate) fn parse_apkpure_versions(
    root: &serde_json::Value,
    target_version: &str,
) -> Option<RemoteApkMatch> {
    let list = root.get("version_list")?.as_array()?;
    let mut best_split: Option<RemoteApkMatch> = None;
    for item in list {
        let ver = item.get("version_name")?.as_str()?.trim();
        if !same_version(ver, target_version) {
            continue;
        }
        let asset = item.get("asset")?;
        let asset_type = asset
            .get("type")
            .and_then(|v| v.as_str())
            .unwrap_or("APK")
            .to_ascii_uppercase();
        let url = asset.get("url")?.as_str()?.trim();
        if !url.starts_with("https://") {
            continue;
        }
        let size = asset.get("size").and_then(|v| v.as_u64()).filter(|&n| n > 0);
        if asset_type == "APK" {
            return Some(RemoteApkMatch {
                url: url.to_string(),
                size,
                version: ver.to_string(),
                source_name: "APKPure",
                referer: Some("https://apkpure.com/"),
                archive_ext: "apk",
            });
        }
        if asset_type == "XAPK"
            && best_split
                .as_ref()
                .is_none_or(|cur| size.unwrap_or(0) > cur.size.unwrap_or(0))
        {
            best_split = Some(RemoteApkMatch {
                url: url.to_string(),
                size,
                version: ver.to_string(),
                source_name: "APKPure",
                referer: Some("https://apkpure.com/"),
                archive_ext: "xapk",
            });
        }
    }
    best_split
}

async fn resolve_apkpure_apk(
    client: &reqwest::Client,
    package_name: &str,
    target_version: &str,
) -> Option<RemoteApkMatch> {
    if normalize_ver(target_version).is_empty() {
        return None;
    }
    let url = format!(
        "https://tapi.pureapk.com/v3/get_app_his_version?package_name={}&hl=en",
        encode_query_component(package_name)
    );
    let res = client
        .get(&url)
        .timeout(METADATA_TIMEOUT)
        .header("User-Agent", APKPURE_USER_AGENT)
        .header("Ual-Access-Businessid", "projecta")
        .header("Ual-Access-ProjectA", APKPURE_PROJECTA_HEADER)
        .header("Accept", "application/json")
        .send()
        .await
        .ok()?;
    if !res.status().is_success() {
        return None;
    }
    let root = res.json::<serde_json::Value>().await.ok()?;
    parse_apkpure_versions(&root, target_version)
}

pub(crate) fn parse_fdroid_package(
    root: &serde_json::Value,
    target_version: &str,
) -> Option<RemoteApkMatch> {
    let packages = root.get("packages")?.as_array()?;
    for item in packages {
        let ver = item.get("versionName")?.as_str()?.trim();
        if !same_version(ver, target_version) {
            continue;
        }
        let apk_name = item.get("apkName")?.as_str()?.trim();
        if apk_name.is_empty() {
            continue;
        }
        return Some(RemoteApkMatch {
            url: format!("https://f-droid.org/repo/{}", apk_name.trim_start_matches('/')),
            size: None,
            version: ver.to_string(),
            source_name: "F-Droid",
            referer: None,
            archive_ext: "apk",
        });
    }
    None
}

async fn resolve_fdroid_apk(
    client: &reqwest::Client,
    package_name: &str,
    target_version: &str,
) -> Option<RemoteApkMatch> {
    if normalize_ver(target_version).is_empty() {
        return None;
    }
    let url = format!(
        "https://f-droid.org/api/v1/packages/{}",
        encode_query_component(package_name)
    );
    let res = client
        .get(&url)
        .timeout(Duration::from_secs(8))
        .header("User-Agent", USER_AGENT)
        .send()
        .await
        .ok()?;
    if !res.status().is_success() {
        return None;
    }
    let root = res.json::<serde_json::Value>().await.ok()?;
    parse_fdroid_package(&root, target_version)
}

async fn download_direct_apk_url(
    state: &AppState,
    matched: &RemoteApkMatch,
    package_name: &str,
    version: &str,
    target_file: &Path,
) -> Result<PathBuf, String> {
    let effective_target = if matched.archive_ext == "apk" {
        target_file.to_path_buf()
    } else {
        target_file.with_extension(matched.archive_ext)
    };
    state.log(format!(
        "⬇️ Downloading Stock {} {} v{} from {}...",
        matched.archive_ext.to_ascii_uppercase(),
        package_name,
        version,
        matched.source_name
    ));
    let mut req = state
        .client
        .get(&matched.url)
        .timeout(Duration::from_secs(600))
        .header("User-Agent", USER_AGENT);
    if let Some(referer) = matched.referer {
        req = req.header("Referer", referer);
    }
    let res = req
        .send()
        .await
        .map_err(|e| format!("Failed to download from {}: {}", matched.source_name, e))?;
    stream_response_to_apk_file(
        state,
        res,
        matched.source_name,
        package_name,
        version,
        &effective_target,
    )
    .await
}

pub async fn download_stock_apk_multi_source(
    state: &AppState,
    package_name: &str,
    version: &str,
    target_file: &Path,
) -> Result<PathBuf, String> {
    let mut errors = Vec::new();

    // Prioritize curated / official-signature repositories before community-upload stores.
    match scrape_and_download_apkmirror(state, package_name, version, target_file).await {
        Ok(path) => return Ok(path),
        Err(err) => errors.push(format!("APKMirror: {}", err)),
    }

    state.log(format!(
        "🔍 Checking APKPure repository for {} v{}...",
        package_name, version
    ));
    if let Some(matched) = resolve_apkpure_apk(&state.client, package_name, version).await {
        match download_direct_apk_url(state, &matched, package_name, version, target_file).await {
            Ok(path) => return Ok(path),
            Err(err) => errors.push(format!("APKPure: {}", err)),
        }
    } else {
        errors.push(format!("APKPure does not have version {}", version));
    }

    if let Some(matched) = resolve_fdroid_apk(&state.client, package_name, version).await {
        match download_direct_apk_url(state, &matched, package_name, version, target_file).await {
            Ok(path) => return Ok(path),
            Err(err) => errors.push(format!("F-Droid: {}", err)),
        }
    }

    state.log(format!(
        "🔍 Checking Aptoide repository for {} v{}...",
        package_name, version
    ));
    if let Some(matched) = resolve_aptoide_apk(&state.client, package_name, version).await {
        match download_direct_apk_url(state, &matched, package_name, version, target_file).await {
            Ok(path) => return Ok(path),
            Err(err) => errors.push(format!("Aptoide: {}", err)),
        }
    } else {
        errors.push(format!("Aptoide does not have version {}", version));
    }

    state.log(format!(
        "🔍 Checking Appteka repository for {} v{}...",
        package_name, version
    ));
    if let Some(matched) = resolve_appteka_apk(&state.client, package_name, version, true).await {
        match download_direct_apk_url(state, &matched, package_name, version, target_file).await {
            Ok(path) => return Ok(path),
            Err(err) => errors.push(format!("Appteka: {}", err)),
        }
    } else {
        errors.push(format!("Appteka does not have version {}", version));
    }

    Err(errors.join("; "))
}

pub async fn probe_remote_apk_size(
    client: &reqwest::Client,
    package_name: &str,
    version: &str,
) -> Option<u64> {
    if let Some(size) = probe_apkmirror_apk_size(client, package_name, version).await {
        return Some(size);
    }
    let (apkpure, aptoide, appteka) = tokio::join!(
        resolve_apkpure_apk(client, package_name, version),
        resolve_aptoide_apk(client, package_name, version),
        resolve_appteka_apk(client, package_name, version, false),
    );
    apkpure
        .and_then(|m| m.size)
        .or_else(|| aptoide.and_then(|m| m.size))
        .or_else(|| appteka.and_then(|m| m.size))
}

pub(crate) fn parse_apkmirror_size_from_html(html: &str) -> Option<u64> {
    // First prefer exact "(149,422,080 bytes)" when present on variant pages.
    if let Some(bytes_pos) = html.find(" bytes)") {
        let slice = &html[..bytes_pos];
        if let Some(open_pos) = slice.rfind('(') {
            let digits: String = slice[open_pos + 1..]
                .chars()
                .filter(|ch| ch.is_ascii_digit())
                .collect();
            if let Ok(parsed) = digits.parse::<u64>() {
                if parsed >= 100_000 {
                    return Some(parsed);
                }
            }
        }
    }

    // Fallback: parse size near the first APK variant link (e.g. "142.5 MB" or "54.12 MB").
    let search_slice = html
        .find("-android-apk-download/")
        .or_else(|| html.find("-apk-download/"))
        .map(|pos| {
            let end = floor_char_boundary(html, (pos + 2500).min(html.len()));
            &html[pos..end]
        })
        .unwrap_or(html);

    for (unit, multiplier) in [
        (" GB", 1024.0_f64 * 1024.0 * 1024.0),
        (" MB", 1024.0 * 1024.0),
        (" KB", 1024.0),
    ] {
        let mut offset = 0;
        while let Some(idx) = search_slice[offset..].find(unit) {
            let abs = offset + idx;
            let prefix = search_slice[..abs].trim_end();
            let num_start = prefix
                .rfind(|c: char| !(c.is_ascii_digit() || c == '.'))
                .map(|i| i + 1)
                .unwrap_or(0);
            if let Ok(val) = prefix[num_start..].parse::<f64>() {
                if val > 0.0 && val < 4096.0 {
                    let bytes = (val * multiplier).round() as u64;
                    if bytes >= 500_000 {
                        return Some(bytes);
                    }
                }
            }
            offset = abs + unit.len();
        }
    }
    None
}

pub async fn probe_apkmirror_apk_size(
    client: &reqwest::Client,
    package_name: &str,
    version: &str,
) -> Option<u64> {
    let (org_slug, app_slug) = apkmirror_slugs(package_name)?;
    let clean_ver = version.trim().trim_start_matches('v');
    if clean_ver.is_empty() {
        return None;
    }
    let v_slug = clean_ver.replace('.', "-");
    let release_url = format!(
        "https://www.apkmirror.com/apk/{}/{}/{}-{}-release/",
        org_slug, app_slug, app_slug, v_slug
    );
    let res = client
        .get(&release_url)
        .timeout(std::time::Duration::from_secs(6))
        .header("User-Agent", USER_AGENT)
        .header(
            "Accept",
            "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        )
        .send()
        .await
        .ok()?;
    if is_cloudflare_challenge(&res) || !res.status().is_success() {
        return None;
    }
    let html = res.text().await.ok()?;
    parse_apkmirror_size_from_html(&html)
}

#[cfg(test)]
mod tests {
    use super::{
        apkmirror_slugs, find_apkmirror_release_url, is_valid_appteka_download_url,
        parse_apkmirror_size_from_html, parse_apkpure_versions, parse_aptoide_meta,
        parse_fdroid_package, pick_apkmirror_apk_variant, select_appteka_match,
    };

    #[test]
    fn picks_standalone_apk_over_split_bundle_variant() {
        let html = r#"
          <div class="table-row">
            <a href="/apk/google-inc/youtube/youtube-21-13-164-release/youtube-21-13-164-android-apk-download/">21.13.164</a>
            <span class="apkm-badge">BUNDLE</span>
          </div>
          <div class="table-row">
            <a href="/apk/google-inc/youtube/youtube-21-13-164-release/youtube-21-13-164-4-android-apk-download/">21.13.164</a>
            <span class="apkm-badge">APK</span> universal nodpi
          </div>
        "#;
        assert_eq!(
            pick_apkmirror_apk_variant(html).as_deref(),
            Some("https://www.apkmirror.com/apk/google-inc/youtube/youtube-21-13-164-release/youtube-21-13-164-4-android-apk-download/")
        );
    }

    #[test]
    fn finds_apkmirror_release_url_from_app_page_html() {
        let html = r#"
          <a class="fontBlack" href="/apk/x-corp/twitter/x-12-19-1-release-0-release/">X 12.19.1-release.0</a>
        "#;
        assert_eq!(
            find_apkmirror_release_url(html, "/apk/x-corp/twitter/", "12.19.1-release.0").as_deref(),
            Some("https://www.apkmirror.com/apk/x-corp/twitter/x-12-19-1-release-0-release/")
        );
    }

    #[test]
    fn parses_apkmirror_variant_size_from_html() {
        let variant_html = r#"<div class="appspec-value">142.5 MB (149,422,080 bytes)</div>"#;
        assert_eq!(
            parse_apkmirror_size_from_html(variant_html),
            Some(149_422_080)
        );

        let release_html = r#"<a href="/apk/google-inc/youtube/youtube-20-12-46-release/youtube-20-12-46-android-apk-download/">APK</a><span class="infoSlide-value">138.4 MB</span>"#;
        let parsed = parse_apkmirror_size_from_html(release_html).unwrap();
        assert!(parsed > 140_000_000 && parsed < 150_000_000);
    }

    #[test]
    fn parses_aptoide_meta_and_extended_slugs() {
        let sample = serde_json::json!({
            "data": {
                "file": {
                    "vername": "20.26.46",
                    "filesize": 163647804_u64,
                    "path": "https://pool.apk.aptoide.com/appstv/youtube.apk",
                    "malware": { "rank": "TRUSTED" }
                }
            }
        });
        assert_eq!(
            parse_aptoide_meta(&sample),
            Some((
                "20.26.46".to_string(),
                "https://pool.apk.aptoide.com/appstv/youtube.apk".to_string(),
                Some(163_647_804)
            ))
        );
        let flagged = serde_json::json!({
            "data": {
                "file": {
                    "vername": "20.26.46",
                    "path": "https://pool.apk.aptoide.com/appstv/bad.apk",
                    "malware": { "rank": "CRITICAL" }
                }
            }
        });
        assert_eq!(parse_aptoide_meta(&flagged), None);
        assert!(apkmirror_slugs("com.instagram.android").is_some());
        assert!(apkmirror_slugs("com.spotify.music").is_some());
        assert!(apkmirror_slugs("com.zhiliaoapp.musically").is_some());
    }

    #[test]
    fn selects_appteka_matching_version_and_validates_link() {
        assert!(is_valid_appteka_download_url(
            "https://appteka.store/download/320236/com.twitter.android_12.19.1-release.0_312191000.apk?e=1&s=2"
        ));
        assert!(!is_valid_appteka_download_url("https://evil.example/download/app.apk"));

        let sample = serde_json::json!({
            "status": 200,
            "result": {
                "info": {
                    "package": "com.twitter.android",
                    "app_id": "latest123",
                    "ver_name": "12.43.0-prod.01",
                    "size": 190000000_u64
                },
                "link": "https://appteka.store/download/999/latest.apk?e=1&s=2",
                "versions": [
                    {
                        "app_id": "662r320236",
                        "ver_name": "12.19.1-release.0",
                        "ver_code": 312191000_u64,
                        "size": 187524496_u64,
                        "abi": []
                    }
                ]
            }
        });
        let (app_id, partial) =
            select_appteka_match(&sample, "com.twitter.android", "12.19.1-release.0").unwrap();
        assert_eq!(app_id.as_deref(), Some("662r320236"));
        assert_eq!(partial.unwrap().size, Some(187524496));

        let (direct_id, direct_match) =
            select_appteka_match(&sample, "com.twitter.android", "12.43.0-prod.01").unwrap();
        assert_eq!(direct_id, None);
        assert_eq!(
            direct_match.unwrap().url,
            "https://appteka.store/download/999/latest.apk?e=1&s=2"
        );
    }

    #[test]
    fn parses_apkpure_standalone_apk_and_xapk_fallback() {
        let sample = serde_json::json!({
            "version_list": [
                {
                    "version_name": "12.53.0-prod.01",
                    "asset": {
                        "type": "XAPK",
                        "url": "https://data.winudf.com/xapk/twitter-small.xapk",
                        "size": 180000000_u64
                    }
                },
                {
                    "version_name": "12.53.0-prod.01",
                    "asset": {
                        "type": "XAPK",
                        "url": "https://data.winudf.com/xapk/twitter-full.xapk",
                        "size": 227899663_u64
                    }
                },
                {
                    "version_name": "20.21.37",
                    "asset": {
                        "type": "XAPK",
                        "url": "https://data.winudf.com/xapk/youtube.xapk",
                        "size": 160000000_u64
                    }
                },
                {
                    "version_name": "20.21.37",
                    "asset": {
                        "type": "APK",
                        "url": "https://data.winudf.com/apk/youtube.apk",
                        "size": 150000000_u64
                    }
                }
            ]
        });
        let tw = parse_apkpure_versions(&sample, "12.53.0-prod.01").unwrap();
        assert_eq!(tw.source_name, "APKPure");
        assert_eq!(tw.archive_ext, "xapk");
        assert_eq!(tw.url, "https://data.winudf.com/xapk/twitter-full.xapk");

        let yt = parse_apkpure_versions(&sample, "20.21.37").unwrap();
        assert_eq!(yt.source_name, "APKPure");
        assert_eq!(yt.archive_ext, "apk");
        assert_eq!(yt.url, "https://data.winudf.com/apk/youtube.apk");
    }

    #[test]
    fn parses_fdroid_package_versions() {
        let sample = serde_json::json!({
            "packages": [
                { "versionName": "0.27.4", "apkName": "org.schabi.newpipe_1001.apk" }
            ]
        });
        let matched = parse_fdroid_package(&sample, "0.27.4").unwrap();
        assert_eq!(matched.source_name, "F-Droid");
        assert_eq!(
            matched.url,
            "https://f-droid.org/repo/org.schabi.newpipe_1001.apk"
        );
    }

    #[test]
    fn floor_char_boundary_handles_multibyte_utf8() {
        let sample = "YouTube — 21.45.90 • Universal ™";
        for idx in 0..=sample.len() + 5 {
            let safe = super::floor_char_boundary(sample, idx);
            assert!(sample.is_char_boundary(safe));
            let _ = &sample[..safe];
        }
    }

    #[test]
    fn builds_apkmirror_release_and_search_urls() {
        assert_eq!(
            super::apkmirror_release_url("com.google.android.youtube", "21.13.164"),
            "https://www.apkmirror.com/apk/google-inc/youtube/youtube-21-13-164-release/"
        );
        assert_eq!(
            super::apkmirror_release_url("com.google.android.youtube", "v21.13.164"),
            "https://www.apkmirror.com/apk/google-inc/youtube/youtube-21-13-164-release/"
        );
        assert_eq!(
            super::apkmirror_release_url("com.example.unknown", "1.2.3"),
            "https://www.apkmirror.com/?s=com.example.unknown+1.2.3"
        );
    }

    #[test]
    fn detects_cloudflare_challenge_headers_and_status() {
        assert!(super::is_cloudflare_challenge_parts(403, Some("challenge"), Some("cloudflare")));
        assert!(super::is_cloudflare_challenge_parts(403, None, Some("cloudflare")));
        assert!(super::is_cloudflare_challenge_parts(503, None, Some("Cloudflare")));
        assert!(super::is_cloudflare_challenge_parts(200, Some("challenge"), None));
        assert!(!super::is_cloudflare_challenge_parts(404, None, Some("cloudflare")));
        assert!(!super::is_cloudflare_challenge_parts(403, None, Some("nginx")));
        assert!(!super::is_cloudflare_challenge_parts(200, None, Some("cloudflare")));
    }
}
