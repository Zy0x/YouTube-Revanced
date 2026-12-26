use serde_json::Value;
use std::collections::{HashMap, VecDeque};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::sync::{broadcast, RwLock};

const MAX_JOB_LOGS: usize = 5000;

#[derive(Clone)]
pub struct AppState {
    pub modpath: PathBuf,
    #[allow(dead_code)]
    pub token: String,
    pub log_tx: broadcast::Sender<String>,
    pub is_patching: Arc<AtomicBool>,
    pub client: reqwest::Client,
    pub download_plans: Arc<RwLock<HashMap<String, Value>>>,
    pub preview_trees: Arc<RwLock<HashMap<String, Value>>>,
    pub last_build: Arc<RwLock<Option<Value>>>,
    pub job_logs: Arc<Mutex<VecDeque<String>>>,
}

impl AppState {
    pub fn new(modpath: PathBuf, token: String) -> Self {
        let (log_tx, _) = broadcast::channel(8192);
        let client = reqwest::Client::builder()
            .user_agent(concat!("RVX-Daemon/", env!("CARGO_PKG_VERSION")))
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(25))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());

        Self {
            modpath,
            token,
            log_tx,
            is_patching: Arc::new(AtomicBool::new(false)),
            client,
            download_plans: Arc::new(RwLock::new(HashMap::new())),
            preview_trees: Arc::new(RwLock::new(HashMap::new())),
            last_build: Arc::new(RwLock::new(None)),
            job_logs: Arc::new(Mutex::new(VecDeque::new())),
        }
    }

    pub fn set_patching(&self, val: bool) {
        self.is_patching.store(val, Ordering::SeqCst);
    }

    pub fn is_patching(&self) -> bool {
        self.is_patching.load(Ordering::SeqCst)
    }

    pub fn clear_job_logs(&self) {
        if let Ok(mut logs) = self.job_logs.lock() {
            logs.clear();
        }
    }

    pub fn snapshot_job_logs(&self) -> Vec<String> {
        self.job_logs
            .lock()
            .map(|logs| logs.iter().cloned().collect())
            .unwrap_or_default()
    }

    pub fn log(&self, msg: impl Into<String>) {
        let m = msg.into();
        if let Ok(mut logs) = self.job_logs.lock() {
            if logs.len() >= MAX_JOB_LOGS {
                logs.pop_front();
            }
            logs.push_back(m.clone());
        }
        let _ = self.log_tx.send(m);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn job_logs_ring_buffer_retains_latest_lines() {
        let state = AppState::new(PathBuf::from("."), "tok".into());
        for i in 0..(MAX_JOB_LOGS + 25) {
            state.log(format!("line-{}", i));
        }
        let snap = state.snapshot_job_logs();
        assert_eq!(snap.len(), MAX_JOB_LOGS);
        assert_eq!(snap.first().map(String::as_str), Some("line-25"));
        assert_eq!(
            snap.last().map(String::as_str),
            Some(format!("line-{}", MAX_JOB_LOGS + 24).as_str())
        );
    }
}
