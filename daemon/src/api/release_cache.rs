use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use tokio::sync::RwLock;

pub(crate) const RELEASE_FEED_FILE: &str = "release-feed-cache-v1.json";
pub(crate) const RELEASE_ASSETS_FILE: &str = "release-assets-cache-v1.json";
pub(crate) const MANIFEST_CACHE_FILE: &str = "manifest-cache-v1.json";
pub(crate) const APP_UPDATES_FILE: &str = "app-updates-cache-v1.json";

pub(crate) const MAX_RELEASE_FEED_ENTRIES: usize = 64;
pub(crate) const MAX_TAG_ASSET_ENTRIES: usize = 256;
pub(crate) const MAX_MANIFEST_ENTRIES: usize = 48;
pub(crate) const MAX_APP_UPDATE_ENTRIES: usize = 8;
pub(crate) const MAX_DISK_AGE_SECS: u64 = 7 * 24 * 60 * 60;

pub(crate) trait CachedTimestamped {
    fn fetched_epoch_secs(&self) -> u64;
}

#[derive(Clone, Serialize, Deserialize)]
pub(crate) struct CachedRepoReleases {
    pub(crate) fetched_epoch_secs: u64,
    pub(crate) etag: Option<String>,
    pub(crate) last_modified: Option<String>,
    #[serde(default)]
    pub(crate) cooldown_until_epoch_secs: Option<u64>,
    pub(crate) is_summary: bool,
    pub(crate) has_more: bool,
    pub(crate) releases: Vec<Value>,
}

impl CachedTimestamped for CachedRepoReleases {
    fn fetched_epoch_secs(&self) -> u64 {
        self.fetched_epoch_secs
    }
}

#[derive(Clone, Serialize, Deserialize)]
pub(crate) struct CachedTagAssets {
    pub(crate) fetched_epoch_secs: u64,
    pub(crate) assets: Vec<Value>,
}

impl CachedTimestamped for CachedTagAssets {
    fn fetched_epoch_secs(&self) -> u64 {
        self.fetched_epoch_secs
    }
}

#[derive(Clone, Serialize, Deserialize)]
pub(crate) struct CachedManifest {
    pub(crate) fetched_epoch_secs: u64,
    #[serde(default)]
    pub(crate) etag: Option<String>,
    #[serde(default)]
    pub(crate) last_modified: Option<String>,
    #[serde(default)]
    pub(crate) cooldown_until_epoch_secs: Option<u64>,
    pub(crate) value: Value,
}

impl CachedTimestamped for CachedManifest {
    fn fetched_epoch_secs(&self) -> u64 {
        self.fetched_epoch_secs
    }
}

pub(crate) struct DiskCacheMap<T> {
    pub(crate) loaded_dir: Option<PathBuf>,
    pub(crate) entries: HashMap<String, T>,
}

impl<T> Default for DiskCacheMap<T> {
    fn default() -> Self {
        Self {
            loaded_dir: None,
            entries: HashMap::new(),
        }
    }
}

pub(crate) fn now_epoch_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

pub(crate) fn age_secs(fetched_epoch_secs: u64, now_secs: u64) -> u64 {
    now_secs.saturating_sub(fetched_epoch_secs)
}

pub(crate) fn cache_dir_for(modpath: &Path) -> PathBuf {
    modpath.join("cache")
}

fn prune_entries<T: CachedTimestamped>(
    entries: &mut HashMap<String, T>,
    max_entries: usize,
    max_age_secs: u64,
    now_secs: u64,
) {
    entries.retain(|_, v| now_secs.saturating_sub(v.fetched_epoch_secs()) <= max_age_secs);
    if entries.len() <= max_entries {
        return;
    }
    let mut ordered: Vec<(String, u64)> = entries
        .iter()
        .map(|(k, v)| (k.clone(), v.fetched_epoch_secs()))
        .collect();
    ordered.sort_by_key(|(_, ts)| *ts);
    let excess = ordered.len().saturating_sub(max_entries);
    for (key, _) in ordered.into_iter().take(excess) {
        entries.remove(&key);
    }
}

async fn read_disk_map<T: DeserializeOwned + CachedTimestamped>(
    path: &Path,
    max_entries: usize,
) -> HashMap<String, T> {
    let Ok(bytes) = tokio::fs::read(path).await else {
        return HashMap::new();
    };
    let Ok(mut parsed) = serde_json::from_slice::<HashMap<String, T>>(&bytes) else {
        return HashMap::new();
    };
    prune_entries(
        &mut parsed,
        max_entries,
        MAX_DISK_AGE_SECS,
        now_epoch_secs(),
    );
    parsed
}

async fn write_disk_map<T: Serialize + CachedTimestamped>(
    cache_dir: &Path,
    file_name: &str,
    entries: &HashMap<String, T>,
    max_entries: usize,
) {
    let mut snapshot = HashMap::with_capacity(entries.len());
    let now_secs = now_epoch_secs();
    let mut ordered: Vec<(&String, &T)> = entries
        .iter()
        .filter(|(_, v)| now_secs.saturating_sub(v.fetched_epoch_secs()) <= MAX_DISK_AGE_SECS)
        .collect();
    if ordered.len() > max_entries {
        ordered.sort_by_key(|(_, v)| v.fetched_epoch_secs());
        let skip = ordered.len() - max_entries;
        for (k, v) in ordered.into_iter().skip(skip) {
            snapshot.insert(k, v);
        }
    } else {
        for (k, v) in ordered {
            snapshot.insert(k, v);
        }
    }
    let Ok(bytes) = serde_json::to_vec(&snapshot) else {
        return;
    };
    if tokio::fs::create_dir_all(cache_dir).await.is_err() {
        return;
    }
    let final_path = cache_dir.join(file_name);
    let tmp_path = cache_dir.join(format!("{file_name}.tmp"));
    if tokio::fs::write(&tmp_path, &bytes).await.is_err() {
        return;
    }
    if tokio::fs::rename(&tmp_path, &final_path).await.is_err() {
        let _ = tokio::fs::remove_file(&final_path).await;
        if tokio::fs::rename(&tmp_path, &final_path).await.is_err() {
            let _ = tokio::fs::remove_file(&tmp_path).await;
            return;
        }
    }
    if let Some(modpath) = cache_dir.parent() {
        crate::reseam_runner::ensure_app_owned_path(cache_dir, modpath, 0o700);
        crate::reseam_runner::ensure_app_owned_path(&final_path, modpath, 0o600);
    }
}

pub(crate) async fn ensure_loaded<T: DeserializeOwned + CachedTimestamped>(
    lock: &RwLock<DiskCacheMap<T>>,
    modpath: &Path,
    file_name: &str,
    max_entries: usize,
) {
    let target_dir = cache_dir_for(modpath);
    {
        let guard = lock.read().await;
        if guard.loaded_dir.as_ref() == Some(&target_dir) {
            return;
        }
    }
    let disk_entries = read_disk_map::<T>(&target_dir.join(file_name), max_entries).await;
    let mut guard = lock.write().await;
    if guard.loaded_dir.as_ref() != Some(&target_dir) {
        if guard.loaded_dir.is_none() && !guard.entries.is_empty() {
            for (k, v) in disk_entries {
                guard.entries.entry(k).or_insert(v);
            }
        } else {
            guard.entries = disk_entries;
        }
        guard.loaded_dir = Some(target_dir);
    }
}

pub(crate) async fn upsert_and_persist<T: Serialize + CachedTimestamped>(
    lock: &RwLock<DiskCacheMap<T>>,
    modpath: &Path,
    file_name: &str,
    max_entries: usize,
    key: String,
    value: T,
) {
    let target_dir = cache_dir_for(modpath);
    let mut guard = lock.write().await;
    if guard.loaded_dir.as_ref() != Some(&target_dir) {
        guard.loaded_dir = Some(target_dir.clone());
    }
    guard.entries.insert(key, value);
    prune_entries(
        &mut guard.entries,
        max_entries,
        MAX_DISK_AGE_SECS,
        now_epoch_secs(),
    );
    write_disk_map(&target_dir, file_name, &guard.entries, max_entries).await;
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_modpath(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos();
        std::env::temp_dir().join(format!("rvx_release_cache_test_{label}_{nanos}"))
    }

    #[tokio::test]
    async fn release_feed_cache_persists_etag_and_rehydrates_from_disk() {
        let dir = temp_modpath("feed");
        let store1: RwLock<DiskCacheMap<CachedRepoReleases>> = RwLock::new(DiskCacheMap::default());
        ensure_loaded(&store1, &dir, RELEASE_FEED_FILE, MAX_RELEASE_FEED_ENTRIES).await;

        let now = now_epoch_secs();
        upsert_and_persist(
            &store1,
            &dir,
            RELEASE_FEED_FILE,
            MAX_RELEASE_FEED_ENTRIES,
            "anddea/revanced-patches".to_string(),
            CachedRepoReleases {
                fetched_epoch_secs: now,
                etag: Some("\"etag-v5\"".to_string()),
                last_modified: Some("Mon, 07 Dec 2026 03:00:00 GMT".to_string()),
                cooldown_until_epoch_secs: None,
                is_summary: false,
                has_more: true,
                releases: vec![json!({ "tag_name": "v5.0.0-dev.1" })],
            },
        )
        .await;

        let store2: RwLock<DiskCacheMap<CachedRepoReleases>> = RwLock::new(DiskCacheMap::default());
        ensure_loaded(&store2, &dir, RELEASE_FEED_FILE, MAX_RELEASE_FEED_ENTRIES).await;
        let restored = store2
            .read()
            .await
            .entries
            .get("anddea/revanced-patches")
            .cloned()
            .expect("persisted release entry should reload after restart");
        assert_eq!(restored.etag.as_deref(), Some("\"etag-v5\""));
        assert!(restored.has_more);
        assert_eq!(restored.releases.len(), 1);
        assert_eq!(
            restored.releases[0].get("tag_name").and_then(Value::as_str),
            Some("v5.0.0-dev.1")
        );

        let _ = tokio::fs::remove_dir_all(&dir).await;
    }

    #[tokio::test]
    async fn manifest_cache_prunes_oldest_entries_above_limit() {
        let dir = temp_modpath("manifest");
        let store: RwLock<DiskCacheMap<CachedManifest>> = RwLock::new(DiskCacheMap::default());
        let now = now_epoch_secs();
        for idx in 0..52 {
            upsert_and_persist(
                &store,
                &dir,
                MANIFEST_CACHE_FILE,
                MAX_MANIFEST_ENTRIES,
                format!("https://example.com/m{idx}.json"),
                CachedManifest {
                    fetched_epoch_secs: now.saturating_sub(100) + idx as u64,
                    etag: Some(format!("\"m-{idx}\"")),
                    last_modified: None,
                    cooldown_until_epoch_secs: None,
                    value: json!([{ "name": format!("patch-{idx}") }]),
                },
            )
            .await;
        }
        let guard = store.read().await;
        assert_eq!(guard.entries.len(), MAX_MANIFEST_ENTRIES);
        assert!(!guard.entries.contains_key("https://example.com/m0.json"));
        assert!(guard.entries.contains_key("https://example.com/m51.json"));
        drop(guard);
        let _ = tokio::fs::remove_dir_all(&dir).await;
    }
}
