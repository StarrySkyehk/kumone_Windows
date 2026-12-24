//! GitHub Releases update checker for Kumone Windows.

use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::time::Duration;

pub const CURRENT_VERSION: &str = "0.4.2.4";
const REPO_RELEASES_URL: &str =
    "https://api.github.com/repos/StarrySkyehk/kumone_Windows/releases/latest";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub latest_version: String,
    pub has_update: bool,
    pub release_url: String,
    pub release_notes: String,
    pub published_at: Option<String>,
}

fn parse_version(v: &str) -> Vec<u64> {
    v.trim()
        .trim_start_matches(['v', 'V'])
        .split(['-', '+'])
        .next()
        .unwrap_or("")
        .split('.')
        .filter_map(|p| p.parse::<u64>().ok())
        .collect()
}

pub fn is_newer(latest: &str, current: &str) -> bool {
    let l = parse_version(latest);
    let c = parse_version(current);
    let len = l.len().max(c.len());
    for i in 0..len {
        let lv = *l.get(i).unwrap_or(&0);
        let cv = *c.get(i).unwrap_or(&0);
        if lv != cv {
            return lv > cv;
        }
    }
    false
}

pub async fn check_for_updates() -> Result<UpdateCheckResult, String> {
    let client = Client::builder()
        .timeout(Duration::from_secs(10))
        .user_agent("Kumone-Windows/0.4.2.4")
        .build()
        .map_err(|e| e.to_string())?;

    let resp = client
        .get(REPO_RELEASES_URL)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|e| format!("检查更新失败: {e}"))?;

    if resp.status().as_u16() == 404 {
        return Ok(UpdateCheckResult {
            current_version: CURRENT_VERSION.to_string(),
            latest_version: CURRENT_VERSION.to_string(),
            has_update: false,
            release_url: "https://github.com/StarrySkyehk/kumone_Windows/releases".to_string(),
            release_notes: "当前尚无已发布的正式版本。".to_string(),
            published_at: None,
        });
    }

    let val: Value = resp.json().await.map_err(|e| e.to_string())?;
    let tag = val
        .get("tag_name")
        .and_then(|v| v.as_str())
        .unwrap_or(CURRENT_VERSION);
    let latest = tag.trim_start_matches(['v', 'V', 'w', 'W', 'i', 'n', '-']).to_string();
    let release_url = val
        .get("html_url")
        .and_then(|v| v.as_str())
        .unwrap_or("https://github.com/StarrySkyehk/kumone_Windows/releases")
        .to_string();
    let release_notes = val
        .get("body")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let published_at = val
        .get("published_at")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    Ok(UpdateCheckResult {
        current_version: CURRENT_VERSION.to_string(),
        latest_version: latest.clone(),
        has_update: is_newer(&latest, CURRENT_VERSION),
        release_url,
        release_notes,
        published_at,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compares_semver_properly() {
        assert!(is_newer("0.4.3", "0.4.2"));
        assert!(is_newer("v1.0.0", "0.4.2"));
        assert!(!is_newer("0.4.2", "0.4.2"));
        assert!(!is_newer("0.4.1", "0.4.2"));
    }
}
