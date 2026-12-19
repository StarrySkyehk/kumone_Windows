//! LX Music (洛雪音乐) custom audio source script management, HTTP proxy, and song lookup.
//! Faithfully mirrors `CustomSourceMetadata.swift`, `CustomSourceLibrary.swift`,
//! `CustomSourceHTTP.swift`, and `CustomSourceStore.swift`.

use crate::unblock::{is_kuwo_placeholder, track_matches, UnblockTrackQuery};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use reqwest::{header, redirect, Client, Method};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::RwLock;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

pub const MAX_SCRIPT_BYTES: usize = 5 * 1_048_576; // 5 MB
pub const MAX_RESPONSE_BYTES: usize = 10 * 1_048_576; // 10 MB
const DEFAULT_UA: &str =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct CustomSourceMetadata {
    pub name: String,
    pub description: String,
    pub version: String,
    pub author: String,
    pub homepage: String,
}

impl CustomSourceMetadata {
    fn limit_for(key: &str) -> Option<usize> {
        match key {
            "name" => Some(24),
            "description" => Some(36),
            "author" => Some(56),
            "homepage" => Some(1024),
            "version" => Some(36),
            _ => None,
        }
    }

    fn truncate_chars(s: &str, max_chars: usize) -> String {
        if s.chars().count() > max_chars {
            let cut: String = s.chars().take(max_chars).collect();
            format!("{cut}...")
        } else {
            s.to_string()
        }
    }

    /// Parses the leading `/* ... */` block comment header the way LX Music does:
    /// one `@key value` per line, tolerating BOM and leading blank lines.
    pub fn parse(script: &str, fallback_name: Option<&str>) -> Result<Self, String> {
        let trimmed = script.trim_start_matches(|c: char| c == '\u{FEFF}' || c.is_whitespace());
        if !trimmed.starts_with("/*") {
            return Err("无效的自定义源文件：缺少开头的注释说明".to_string());
        }
        let Some(end_idx) = trimmed.find("*/") else {
            return Err("无效的自定义源文件：注释说明未正确闭合".to_string());
        };
        let header_block = &trimmed[..end_idx + 2];

        let mut fields: HashMap<String, String> = HashMap::new();
        for line in header_block.lines() {
            if let Some((key, val)) = parse_header_field(line) {
                if Self::limit_for(&key).is_some() {
                    fields.insert(key, val);
                }
            }
        }

        let get_val = |k: &str| -> String {
            let raw = fields.get(k).map(|s| s.as_str()).unwrap_or("");
            let limit = Self::limit_for(k).unwrap_or(usize::MAX);
            Self::truncate_chars(raw, limit)
        };

        let mut name = get_val("name");
        if name.is_empty() {
            name = fallback_name
                .filter(|s| !s.trim().is_empty())
                .map(|s| Self::truncate_chars(s.trim(), 24))
                .unwrap_or_else(|| "自定义音源".to_string());
        }

        Ok(Self {
            name,
            description: get_val("description"),
            version: get_val("version"),
            author: get_val("author"),
            homepage: get_val("homepage"),
        })
    }
}

/// Matches LX's `^\s?\*\s?@(\w+)\s(.+)$` line format.
fn parse_header_field(line: &str) -> Option<(String, String)> {
    let mut chars = line.chars().peekable();
    if chars.peek().is_some_and(|c| c.is_whitespace()) {
        chars.next();
    }
    if chars.next()? != '*' {
        return None;
    }
    if chars.peek().is_some_and(|c| c.is_whitespace()) {
        chars.next();
    }
    if chars.next()? != '@' {
        return None;
    }
    let mut key = String::new();
    while let Some(&c) = chars.peek() {
        if c.is_alphanumeric() || c == '_' {
            key.push(c);
            chars.next();
        } else {
            break;
        }
    }
    if key.is_empty() {
        return None;
    }
    let sep = chars.next()?;
    if !sep.is_whitespace() {
        return None;
    }
    let value: String = chars.collect::<String>().trim().to_string();
    if value.is_empty() {
        return None;
    }
    Some((key, value))
}

pub fn content_hash(script: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(script.as_bytes());
    hex::encode(hasher.finalize())
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomSourceRecord {
    pub id: String,
    pub metadata: CustomSourceMetadata,
    pub is_enabled: bool,
    pub imported_at: u64,
    pub origin_url: Option<String>,
    pub content_hash: String,
}

pub struct CustomSourceStore {
    dir: PathBuf,
    manifest_path: PathBuf,
    records: RwLock<Vec<CustomSourceRecord>>,
}

impl CustomSourceStore {
    pub fn new(app_dir: PathBuf) -> Self {
        let dir = app_dir.join("custom_sources");
        let manifest_path = dir.join("manifest.json");
        let records = std::fs::read_to_string(&manifest_path)
            .ok()
            .and_then(|s| serde_json::from_str::<Vec<CustomSourceRecord>>(&s).ok())
            .unwrap_or_default();
        Self {
            dir,
            manifest_path,
            records: RwLock::new(records),
        }
    }

    pub fn ephemeral() -> Self {
        let tmp = std::env::temp_dir().join(format!("kumone-cs-{}", uuid::Uuid::new_v4()));
        Self::new(tmp)
    }

    pub fn list(&self) -> Vec<CustomSourceRecord> {
        self.records.read().unwrap().clone()
    }

    pub fn get_script(&self, id: &str) -> Result<String, String> {
        let safe_id = sanitize_id(id)?;
        let path = self.dir.join(format!("{safe_id}.js"));
        std::fs::read_to_string(&path).map_err(|e| format!("读取脚本失败: {e}"))
    }

    pub fn import_text(
        &self,
        raw_text: &str,
        origin_url: Option<String>,
        fallback_name: Option<&str>,
    ) -> Result<CustomSourceRecord, String> {
        let script = raw_text.strip_prefix('\u{FEFF}').unwrap_or(raw_text);
        if script.trim().is_empty() {
            return Err("自定义源文件为空".to_string());
        }
        if script.len() > MAX_SCRIPT_BYTES {
            return Err(format!("自定义源文件过大（上限 {} MB）", MAX_SCRIPT_BYTES / 1_048_576));
        }

        let metadata = CustomSourceMetadata::parse(script, fallback_name)?;
        let hash = content_hash(script);

        {
            let guard = self.records.read().unwrap();
            if let Some(existing) = guard.iter().find(|r| r.content_hash == hash) {
                return Err(format!("导入失败，脚本内容与已有的源「{}」相同", existing.metadata.name));
            }
        }

        let id = uuid::Uuid::new_v4().to_string();
        let now_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64;

        let record = CustomSourceRecord {
            id: id.clone(),
            metadata,
            is_enabled: true,
            imported_at: now_ms,
            origin_url,
            content_hash: hash,
        };

        std::fs::create_dir_all(&self.dir).map_err(|e| e.to_string())?;
        let script_path = self.dir.join(format!("{id}.js"));
        std::fs::write(&script_path, script.as_bytes()).map_err(|e| e.to_string())?;

        let mut updated = self.records.read().unwrap().clone();
        updated.push(record.clone());
        if let Err(e) = self.save_manifest(&updated) {
            let _ = std::fs::remove_file(&script_path);
            return Err(e);
        }
        *self.records.write().unwrap() = updated;
        Ok(record)
    }

    pub async fn import_url(&self, url_str: &str) -> Result<CustomSourceRecord, String> {
        let trimmed = url_str.trim();
        let lower = trimmed.to_lowercase();
        if !lower.starts_with("http://") && !lower.starts_with("https://") {
            return Err("只能从 http:// 或 https:// 链接导入".to_string());
        }
        let client = Client::builder()
            .timeout(Duration::from_secs(20))
            .user_agent(DEFAULT_UA)
            .build()
            .map_err(|e| e.to_string())?;

        let resp = client
            .get(trimmed)
            .send()
            .await
            .map_err(|e| format!("下载自定义源失败：{e}"))?;
        if !resp.status().is_success() {
            return Err(format!("下载自定义源失败：HTTP {}", resp.status().as_u16()));
        }
        if let Some(len) = resp.content_length() {
            if len as usize > MAX_SCRIPT_BYTES {
                return Err(format!("自定义源文件过大（上限 {} MB）", MAX_SCRIPT_BYTES / 1_048_576));
            }
        }
        let bytes = resp
            .bytes()
            .await
            .map_err(|e| format!("下载自定义源失败：{e}"))?;
        if bytes.len() > MAX_SCRIPT_BYTES {
            return Err(format!("自定义源文件过大（上限 {} MB）", MAX_SCRIPT_BYTES / 1_048_576));
        }
        let text = String::from_utf8(bytes.to_vec())
            .map_err(|_| "自定义源文件不是有效的 UTF-8 文本".to_string())?;

        let fallback = Path::new(trimmed.split('?').next().unwrap_or(trimmed))
            .file_stem()
            .and_then(|s| s.to_str());

        self.import_text(&text, Some(trimmed.to_string()), fallback)
    }

    pub fn set_enabled(&self, id: &str, enabled: bool) -> Result<(), String> {
        let mut updated = self.records.read().unwrap().clone();
        let Some(rec) = updated.iter_mut().find(|r| r.id == id) else {
            return Err("找不到这个自定义源".to_string());
        };
        rec.is_enabled = enabled;
        self.save_manifest(&updated)?;
        *self.records.write().unwrap() = updated;
        Ok(())
    }

    pub fn remove(&self, id: &str) -> Result<(), String> {
        let safe_id = sanitize_id(id)?;
        let mut updated = self.records.read().unwrap().clone();
        let before = updated.len();
        updated.retain(|r| r.id != safe_id);
        if updated.len() == before {
            return Ok(());
        }
        self.save_manifest(&updated)?;
        let _ = std::fs::remove_file(self.dir.join(format!("{safe_id}.js")));
        *self.records.write().unwrap() = updated;
        Ok(())
    }

    fn save_manifest(&self, records: &[CustomSourceRecord]) -> Result<(), String> {
        std::fs::create_dir_all(&self.dir).map_err(|e| e.to_string())?;
        let data = serde_json::to_string_pretty(records).map_err(|e| e.to_string())?;
        let tmp = self.manifest_path.with_extension("json.tmp");
        std::fs::write(&tmp, data).map_err(|e| e.to_string())?;
        std::fs::rename(&tmp, &self.manifest_path).map_err(|e| e.to_string())?;
        Ok(())
    }
}

fn sanitize_id(id: &str) -> Result<String, String> {
    if id.is_empty()
        || !id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-')
    {
        return Err("无效的音源 ID".to_string());
    }
    Ok(id.to_string())
}

// ---------------------------------------------------------------------------
// HTTP Proxy for `lx.request` (no cookies, no cache, no auto-redirect)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomHttpRequest {
    pub url: String,
    #[serde(default = "default_get")]
    pub method: String,
    #[serde(default)]
    pub headers: HashMap<String, String>,
    pub body_base64: Option<String>,
    pub timeout_ms: Option<u64>,
}

fn default_get() -> String {
    "GET".to_string()
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomHttpResponse {
    pub status_code: u16,
    pub status_message: String,
    pub headers: HashMap<String, String>,
    pub raw_base64: String,
}

pub async fn proxy_http(req: CustomHttpRequest) -> Result<CustomHttpResponse, String> {
    let lower = req.url.to_lowercase();
    if !lower.starts_with("http://") && !lower.starts_with("https://") {
        return Err("Only http(s) requests are allowed".to_string());
    }

    let timeout_ms = req.timeout_ms.filter(|&t| t > 0).unwrap_or(15_000).min(30_000);
    let client = Client::builder()
        .redirect(redirect::Policy::none())
        .timeout(Duration::from_millis(timeout_ms))
        .build()
        .map_err(|e| e.to_string())?;

    let method = Method::from_bytes(req.method.to_uppercase().as_bytes()).unwrap_or(Method::GET);
    let mut builder = client.request(method.clone(), &req.url);

    let mut has_ua = false;
    for (k, v) in &req.headers {
        if k.eq_ignore_ascii_case("user-agent") {
            has_ua = true;
        }
        builder = builder.header(k.as_str(), v.as_str());
    }
    if !has_ua {
        builder = builder.header(header::USER_AGENT, DEFAULT_UA);
    }

    if let Some(b64) = req.body_base64 {
        if method != Method::GET && method != Method::HEAD {
            if let Ok(bytes) = BASE64.decode(b64.as_bytes()) {
                builder = builder.body(bytes);
            }
        }
    }

    let resp = builder.send().await.map_err(|e| e.to_string())?;
    let status = resp.status();
    let status_code = status.as_u16();
    let status_message = status.canonical_reason().unwrap_or("").to_string();

    let mut headers = HashMap::new();
    for (k, v) in resp.headers().iter() {
        if let Ok(val) = v.to_str() {
            headers.insert(k.as_str().to_lowercase(), val.to_string());
        }
    }

    if let Some(len) = resp.content_length() {
        if len as usize > MAX_RESPONSE_BYTES {
            return Err(format!("Response larger than {MAX_RESPONSE_BYTES} bytes"));
        }
    }
    let body_bytes = resp.bytes().await.map_err(|e| e.to_string())?;
    if body_bytes.len() > MAX_RESPONSE_BYTES {
        return Err(format!("Response larger than {MAX_RESPONSE_BYTES} bytes"));
    }

    Ok(CustomHttpResponse {
        status_code,
        status_message,
        headers,
        raw_base64: BASE64.encode(&body_bytes),
    })
}

// ---------------------------------------------------------------------------
// Song lookup helpers for LX `kw` / `kg` sources
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LookupSongMatch {
    pub source: String,
    pub songmid: String,
    pub hash: Option<String>,
    pub album_id: Option<String>,
}

pub async fn lookup_song(source: &str, track: &UnblockTrackQuery) -> Option<LookupSongMatch> {
    let client = Client::builder()
        .timeout(Duration::from_secs(10))
        .build()
        .ok()?;
    let keyword = format!("{} {}", track.name, track.artist).trim().to_string();

    match source {
        "kw" => {
            let search_url = format!(
                "https://search.kuwo.cn/r.s?&correct=1&vipver=1&stype=comprehensive&encoding=utf8&rformat=json&mobi=1&show_copyright_off=1&searchapi=6&all={}",
                urlencoding::encode(&keyword)
            );
            let obj: Value = client.get(&search_url).send().await.ok()?.json().await.ok()?;
            let songs = obj
                .get("content")?
                .as_array()?
                .get(1)?
                .pointer("/musicpage/abslist")?
                .as_array()?;
            for item in songs.iter().take(5) {
                let music_rid = item.get("MUSICRID").and_then(|v| v.as_str())?;
                let rid = music_rid.rsplit('_').next()?;
                let title = item.get("SONGNAME").and_then(|v| v.as_str())?;
                let artist = item.get("ARTIST").and_then(|v| v.as_str())?;
                let duration_s = item
                    .get("DURATION")
                    .and_then(|v| v.as_i64().or_else(|| v.as_str().and_then(|s| s.parse().ok())))
                    .unwrap_or(0);
                if track_matches(track, title, artist, duration_s * 1_000) && !is_kuwo_placeholder(rid) {
                    return Some(LookupSongMatch {
                        source: "kw".to_string(),
                        songmid: rid.to_string(),
                        hash: None,
                        album_id: Some(String::new()),
                    });
                }
            }
            None
        }
        "kg" => {
            let search_url = format!(
                "http://mobilecdn.kugou.com/api/v3/search/song?format=json&keyword={}&page=1&pagesize=10",
                urlencoding::encode(&keyword)
            );
            let obj: Value = client.get(&search_url).send().await.ok()?.json().await.ok()?;
            let list = obj.pointer("/data/info")?.as_array()?;
            for item in list.iter().take(5) {
                let hash = item.get("hash").and_then(|v| v.as_str())?;
                let title = item.get("songname").and_then(|v| v.as_str())?;
                let artist = item.get("singername").and_then(|v| v.as_str())?;
                let duration_s = item.get("duration").and_then(|v| v.as_i64())?;
                if !track_matches(track, title, artist, duration_s * 1_000) {
                    continue;
                }
                let album_id = item
                    .get("album_id")
                    .and_then(|v| v.as_str().map(|s| s.to_string()).or_else(|| v.as_i64().map(|n| n.to_string())))
                    .unwrap_or_else(|| "0".to_string());
                let audio_id = item
                    .get("audio_id")
                    .and_then(|v| v.as_i64().map(|n| n.to_string()).or_else(|| v.as_str().map(|s| s.to_string())))
                    .unwrap_or_else(|| hash.to_string());
                return Some(LookupSongMatch {
                    source: "kg".to_string(),
                    songmid: audio_id,
                    hash: Some(hash.to_string()),
                    album_id: Some(album_id),
                });
            }
            None
        }
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_lx_header_with_bom_and_truncates() {
        let script = "\u{FEFF}\n/**\n * @name 示例音源\n * @description 仅供测试使用\n * @version 1.2.3\n * @author Tester\n * @homepage https://example.com\n */\nconsole.log('hi')";
        let meta = CustomSourceMetadata::parse(script, None).unwrap();
        assert_eq!(meta.name, "示例音源");
        assert_eq!(meta.description, "仅供测试使用");
        assert_eq!(meta.version, "1.2.3");
        assert_eq!(meta.author, "Tester");
        assert_eq!(meta.homepage, "https://example.com");

        let long_name = format!("/*\n * @name {}\n */", "测".repeat(30));
        let meta2 = CustomSourceMetadata::parse(&long_name, None).unwrap();
        assert!(meta2.name.ends_with("..."));
        assert_eq!(meta2.name.chars().count(), 27);
    }

    #[test]
    fn rejects_missing_header_and_duplicates() {
        assert!(CustomSourceMetadata::parse("console.log('no header')", None).is_err());

        let store = CustomSourceStore::ephemeral();
        let script = "/**\n * @name Demo\n * @version 1.0\n */\n";
        let first = store.import_text(script, None, None).unwrap();
        assert_eq!(first.metadata.name, "Demo");
        assert!(store.import_text(script, None, None).is_err());
        assert_eq!(store.list().len(), 1);
        store.set_enabled(&first.id, false).unwrap();
        assert!(!store.list()[0].is_enabled);
        store.remove(&first.id).unwrap();
        assert!(store.list().is_empty());
    }
}
