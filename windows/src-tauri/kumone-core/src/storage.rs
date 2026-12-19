//! Local storage helpers for settings, playback session, and cache management.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StorageInfo {
    pub app_dir: String,
    pub total_bytes: u64,
    pub cookie_bytes: u64,
    pub session_bytes: u64,
    pub cache_bytes: u64,
}

pub fn default_app_dir() -> PathBuf {
    dirs::data_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("Kumone")
}

pub fn load_json(path: &Path) -> Option<Value> {
    let text = std::fs::read_to_string(path).ok()?;
    serde_json::from_str(&text).ok()
}

pub fn save_json(path: &Path, val: &Value) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let tmp = path.with_extension("json.tmp");
    let data = serde_json::to_string_pretty(val).map_err(|e| e.to_string())?;
    std::fs::write(&tmp, data).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, path).map_err(|e| e.to_string())?;
    Ok(())
}

fn dir_size(path: &Path) -> u64 {
    let Ok(entries) = std::fs::read_dir(path) else {
        return 0;
    };
    let mut sum = 0u64;
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_dir() {
            sum += dir_size(&p);
        } else if let Ok(meta) = p.metadata() {
            sum += meta.len();
        }
    }
    sum
}

pub fn storage_info(app_dir: &Path) -> StorageInfo {
    let cache_dir = app_dir.join("cache");
    let cookie_bytes = std::fs::metadata(app_dir.join("cookies.json"))
        .map(|m| m.len())
        .unwrap_or(0);
    let session_bytes = std::fs::metadata(app_dir.join("session.json"))
        .map(|m| m.len())
        .unwrap_or(0);
    let cache_bytes = dir_size(&cache_dir);
    let total_bytes = dir_size(app_dir);

    StorageInfo {
        app_dir: app_dir.to_string_lossy().to_string(),
        total_bytes,
        cookie_bytes,
        session_bytes,
        cache_bytes,
    }
}

pub fn clear_cache(app_dir: &Path) -> Result<u64, String> {
    let cache_dir = app_dir.join("cache");
    let freed = dir_size(&cache_dir);
    if cache_dir.exists() {
        std::fs::remove_dir_all(&cache_dir).map_err(|e| e.to_string())?;
    }
    let _ = std::fs::create_dir_all(&cache_dir);
    Ok(freed)
}
