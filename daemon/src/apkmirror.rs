use crate::state::AppState;
use futures_util::StreamExt;
use std::fs::File;
use std::path::{Path, PathBuf};
use tokio::io::AsyncWriteExt;

const USER_AGENT: &str = "APKUpdater";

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
            let row_end = (after + 600).min(next_row).min(html.len());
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

pub async fn scrape_and_download_apkmirror(
    state: &AppState,
    package_name: &str,
    version: &str,
    target_file: &Path,
) -> Result<PathBuf, String> {
    let (org_slug, app_slug) = apkmirror_slugs(package_name).ok_or_else(|| {
        format!(
            "APKMirror source does not have a slug mapping for {} yet",
            package_name
        )
    })?;

    let v_slug = version.trim().trim_start_matches('v').replace('.', "-");
    let initial_url = format!(
        "https://www.apkmirror.com/apk/{}/{}/{}-{}-release/",
        org_slug, app_slug, app_slug, v_slug
    );

    state.log(format!("🔍 Searching APKMirror release: {}", initial_url));

    let res1 = state
        .client
        .get(&initial_url)
        .header("User-Agent", USER_AGENT)
        .header("Cache-Control", "no-cache")
        .send()
        .await
        .map_err(|e| format!("Failed to load APKMirror release page: {}", e))?;

    if !res1.status().is_success() {
        return Err(format!("APKMirror returned status {}", res1.status()));
    }

    let html1 = res1.text().await.map_err(|e| e.to_string())?;

    // Step 1: Prefer standalone APK variant over BUNDLE (.apkm)
    let variant_url = pick_apkmirror_apk_variant(&html1).ok_or_else(|| {
        "No standalone APK variant link found on APKMirror release page".to_string()
    })?;

    state.log(format!("📄 Fetching variant details: {}", variant_url));

    let res2 = state
        .client
        .get(&variant_url)
        .header("User-Agent", USER_AGENT)
        .header("Cache-Control", "no-cache")
        .header("Referer", &initial_url)
        .send()
        .await
        .map_err(|e| format!("Failed to load variant page: {}", e))?;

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
        .header("User-Agent", USER_AGENT)
        .header("Cache-Control", "no-cache")
        .header("Referer", &variant_url)
        .send()
        .await
        .map_err(|e| format!("Failed to load download page: {}", e))?;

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

    state.log("⬇️ Downloading Stock APK from APKMirror...");

    let res4 = state
        .client
        .get(&direct_dl_url)
        .timeout(std::time::Duration::from_secs(600))
        .header("User-Agent", USER_AGENT)
        .header("Referer", &download_page_url)
        .send()
        .await
        .map_err(|e| format!("Failed to start APK download: {}", e))?;

    if !res4.status().is_success() {
        return Err(format!("Download stream error: HTTP {}", res4.status()));
    }

    let total_size = res4.content_length().unwrap_or(0);
    let mut stream = res4.bytes_stream();
    let part = target_file.with_extension("apk.source.part");
    let mut file = tokio::fs::File::create(&part)
        .await
        .map_err(|e| format!("Failed to create target file: {}", e))?;

    let mut downloaded: u64 = 0;
    let mut last_progress = 0;
    state.log(format!("DOWNLOAD_PROGRESS|apk|0|{}", total_size));

    while let Some(chunk_res) = stream.next().await {
        let chunk = chunk_res.map_err(|e| format!("Stream read error: {}", e))?;
        file.write_all(&chunk)
            .await
            .map_err(|e| format!("Write error: {}", e))?;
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
    if downloaded == 0 || total_size > 0 && downloaded != total_size {
        return Err(format!(
            "Truncated APK download: {} of {} bytes",
            downloaded, total_size
        ));
    }
    crate::apk::validate_target(&part, package_name, version)?;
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

fn apkmirror_slugs(package_name: &str) -> Option<(&'static str, &'static str)> {
    match package_name {
        "com.google.android.youtube" => Some(("google-inc", "youtube")),
        "com.google.android.apps.youtube.music" => Some(("google-inc", "youtube-music")),
        "com.twitter.android" => Some(("x-corp", "twitter")),
        "com.reddit.frontpage" => Some(("redditinc", "reddit")),
        "com.instagram.android" => Some(("instagram", "instagram-instagram")),
        "com.instagram.barcelona" => Some(("instagram", "threads-an-instagram-app")),
        "com.zhiliaoapp.musically" => Some(("tiktok-pte-ltd", "tik-tok-including-musical-ly")),
        "com.ss.android.ugc.trill" => Some(("tiktok-pte-ltd", "tik-tok")),
        "com.spotify.music" => Some(("spotify-ltd", "spotify-music")),
        "com.facebook.katana" => Some(("facebook-2", "facebook")),
        "com.facebook.orca" => Some(("facebook-2", "messenger")),
        "tv.twitch.android.app" => Some(("twitch-interactive-inc", "twitch")),
        "org.telegram.messenger" => Some(("telegram-fz-llc", "telegram")),
        "com.google.android.inputmethod.latin" => Some(("google-inc", "gboard")),
        "com.lemon.lvoverseas" => Some(("bytedance-pte-ltd", "capcut")),
        "com.strava" => Some(("strava-inc", "strava-running-and-cycling-gps")),
        "com.duolingo" => Some(("duolingo", "duolingo-duolingo")),
        "com.google.android.apps.photos" => Some(("google-inc", "photos")),
        "com.adobe.lrmobile" => Some(("adobe", "lightroom")),
        "com.soundcloud.android" => Some(("soundcloud", "soundcloud-soundcloud")),
        _ => None,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RemoteApkMatch {
    pub url: String,
    pub size: Option<u64>,
    pub version: String,
    pub source_name: &'static str,
}

fn normalize_ver(version: &str) -> String {
    version.trim().trim_start_matches('v').to_lowercase()
}

pub(crate) fn parse_aptoide_meta(
    value: &serde_json::Value,
) -> Option<(String, String, Option<u64>)> {
    let file = value.get("data")?.get("file")?;
    let ver = file.get("vername")?.as_str()?.trim().to_string();
    let path = file.get("path")?.as_str()?.trim().to_string();
    if ver.is_empty() || path.is_empty() || !path.starts_with("https://") {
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
        .timeout(std::time::Duration::from_secs(8))
        .header("User-Agent", USER_AGENT)
        .send()
        .await
    {
        if res.status().is_success() {
            if let Ok(json) = res.json::<serde_json::Value>().await {
                if let Some((ver, path, size)) = parse_aptoide_meta(&json) {
                    if normalize_ver(&ver) == want {
                        return Some(RemoteApkMatch {
                            url: path,
                            size,
                            version: ver,
                            source_name: "Aptoide",
                        });
                    }
                }
            }
        }
    }

    let versions_url = format!(
        "https://ws75.aptoide.com/api/7/app/getVersions/package_name={}/limit=50",
        package_name
    );
    let res = client
        .get(&versions_url)
        .timeout(std::time::Duration::from_secs(8))
        .header("User-Agent", USER_AGENT)
        .send()
        .await
        .ok()?;
    if !res.status().is_success() {
        return None;
    }
    let json = res.json::<serde_json::Value>().await.ok()?;
    let list = json.get("list")?.as_array()?;
    let matched_id = list.iter().find_map(|item| {
        let ver = item.get("file")?.get("vername")?.as_str()?;
        if normalize_ver(ver) == want {
            item.get("id")?.as_u64()
        } else {
            None
        }
    })?;

    let by_id_url = format!(
        "https://ws75.aptoide.com/api/7/app/getMeta/app_id={}",
        matched_id
    );
    let meta_res = client
        .get(&by_id_url)
        .timeout(std::time::Duration::from_secs(8))
        .header("User-Agent", USER_AGENT)
        .send()
        .await
        .ok()?;
    if !meta_res.status().is_success() {
        return None;
    }
    let meta_json = meta_res.json::<serde_json::Value>().await.ok()?;
    let (ver, path, size) = parse_aptoide_meta(&meta_json)?;
    Some(RemoteApkMatch {
        url: path,
        size,
        version: ver,
        source_name: "Aptoide",
    })
}

async fn download_direct_apk_url(
    state: &AppState,
    url: &str,
    source_name: &str,
    package_name: &str,
    version: &str,
    target_file: &Path,
) -> Result<PathBuf, String> {
    state.log(format!(
        "⬇️ Downloading Stock APK {} v{} from {}...",
        package_name, version, source_name
    ));
    let res = state
        .client
        .get(url)
        .timeout(std::time::Duration::from_secs(600))
        .header("User-Agent", USER_AGENT)
        .send()
        .await
        .map_err(|e| format!("Failed to download from {}: {}", source_name, e))?;
    if !res.status().is_success() {
        return Err(format!(
            "{} returned HTTP {}",
            source_name,
            res.status()
        ));
    }
    let total_size = res.content_length().unwrap_or(0);
    let mut stream = res.bytes_stream();
    let part = target_file.with_extension("apk.source.part");
    let mut file = tokio::fs::File::create(&part)
        .await
        .map_err(|e| format!("Failed to create target file: {}", e))?;

    let mut downloaded: u64 = 0;
    let mut last_progress: u64 = 0;
    state.log(format!("DOWNLOAD_PROGRESS|apk|0|{}", total_size));
    while let Some(chunk_res) = stream.next().await {
        let chunk = chunk_res.map_err(|e| format!("Download interrupted: {}", e))?;
        file.write_all(&chunk)
            .await
            .map_err(|e| format!("Failed to write APK file: {}", e))?;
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
    if let Err(err) = crate::apk::validate_target(&part, package_name, version) {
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

pub async fn download_stock_apk_multi_source(
    state: &AppState,
    package_name: &str,
    version: &str,
    target_file: &Path,
) -> Result<PathBuf, String> {
    let mut errors = Vec::new();
    state.log(format!(
        "🔍 Checking Aptoide repository for {} v{}...",
        package_name, version
    ));
    if let Some(matched) = resolve_aptoide_apk(&state.client, package_name, version).await {
        match download_direct_apk_url(
            state,
            &matched.url,
            matched.source_name,
            package_name,
            version,
            target_file,
        )
        .await
        {
            Ok(path) => return Ok(path),
            Err(err) => errors.push(format!("Aptoide: {}", err)),
        }
    } else {
        errors.push(format!("Aptoide does not have version {} yet", version));
    }

    match scrape_and_download_apkmirror(state, package_name, version, target_file).await {
        Ok(path) => Ok(path),
        Err(err) => {
            errors.push(format!("APKMirror: {}", err));
            Err(errors.join("; "))
        }
    }
}

pub async fn probe_remote_apk_size(
    client: &reqwest::Client,
    package_name: &str,
    version: &str,
) -> Option<u64> {
    if let Some(matched) = resolve_aptoide_apk(client, package_name, version).await {
        if matched.size.is_some() {
            return matched.size;
        }
    }
    probe_apkmirror_apk_size(client, package_name, version).await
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
            let end = (pos + 2500).min(html.len());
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
    if !res.status().is_success() {
        return None;
    }
    let html = res.text().await.ok()?;
    parse_apkmirror_size_from_html(&html)
}

#[cfg(test)]
mod tests {
    use super::{
        apkmirror_slugs, parse_apkmirror_size_from_html, parse_aptoide_meta,
        pick_apkmirror_apk_variant,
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
                    "path": "https://pool.apk.aptoide.com/appstv/youtube.apk"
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
        assert!(apkmirror_slugs("com.instagram.android").is_some());
        assert!(apkmirror_slugs("com.spotify.music").is_some());
        assert!(apkmirror_slugs("com.zhiliaoapp.musically").is_some());
    }
}
