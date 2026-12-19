//! HTTP transport layer, cookie jar, device ID persistence, and eapi/web API client.
//! Faithfully mirrors `Sources/Kumone/Core/API/MusicClient.swift`.

use crate::crypto::eapi_params;
use crate::upstream::{self, UpstreamStore};
use rand::Rng;
use reqwest::{header, Client, Response};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, RwLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use thiserror::Error;

const WEB_USER_AGENT: &str =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const EAPI_APP_VERSION: &str = "3.1.17.204416";
const EAPI_OS_VERSION: &str = "Microsoft-Windows-10-Professional-build-19045-64bit";
const BINDING_KEY: &str = "__kumone_session_binding";

#[derive(Debug, Error)]
pub enum MusicApiError {
    #[error("网络错误 ({0})")]
    Http(u16),
    #[error("{message}")]
    Business { code: i64, message: String },
    #[error("需要登录")]
    NeedLogin,
    #[error("请先完成首次使用的设置")]
    NotConfigured,
    #[error("数据解析失败: {0}")]
    Decoding(String),
    #[error("网络请求失败: {0}")]
    Transport(String),
}

impl From<reqwest::Error> for MusicApiError {
    fn from(e: reqwest::Error) -> Self {
        Self::Transport(e.to_string())
    }
}

#[derive(Default)]
struct CookieState {
    cookies: HashMap<String, String>,
    session_binding: Option<String>,
    auth_epoch: u64,
}

pub struct MusicClient {
    http: Client,
    pub upstream: Arc<UpstreamStore>,
    device_id: String,
    cookie_file: Option<PathBuf>,
    state: RwLock<CookieState>,
}

impl MusicClient {
    pub fn new(app_dir: PathBuf, upstream: Arc<UpstreamStore>) -> Self {
        let _ = std::fs::create_dir_all(&app_dir);
        let device_id = load_or_create_device_id(&app_dir);
        let cookie_file = app_dir.join("cookies.json");
        let mut initial = CookieState::default();
        if let Ok(raw) = std::fs::read_to_string(&cookie_file) {
            if let Ok(mut map) = serde_json::from_str::<HashMap<String, String>>(&raw) {
                let saved_binding = map.remove(BINDING_KEY);
                initial.session_binding = map
                    .get("MUSIC_U")
                    .map(|u| saved_binding.unwrap_or_else(|| fingerprint(u)));
                initial.cookies = map;
            }
        }
        let http = Client::builder()
            .timeout(Duration::from_secs(18))
            .build()
            .expect("failed to build reqwest client");

        Self {
            http,
            upstream,
            device_id,
            cookie_file: Some(cookie_file),
            state: RwLock::new(initial),
        }
    }

    pub fn ephemeral(upstream: Arc<UpstreamStore>) -> Self {
        let http = Client::builder()
            .timeout(Duration::from_secs(15))
            .build()
            .expect("failed to build ephemeral reqwest client");
        Self {
            http,
            upstream,
            device_id: generate_device_id(),
            cookie_file: None,
            state: RwLock::new(CookieState::default()),
        }
    }

    pub fn is_logged_in(&self) -> bool {
        self.cookie("MUSIC_U").is_some()
    }

    pub fn cookie(&self, name: &str) -> Option<String> {
        self.state.read().unwrap().cookies.get(name).cloned()
    }

    pub fn authentication_cookies(&self) -> HashMap<String, String> {
        let st = self.state.read().unwrap();
        st.cookies
            .iter()
            .filter(|(k, _)| k.as_str() == "MUSIC_U" || k.as_str() == "__csrf")
            .map(|(k, v)| (k.clone(), v.clone()))
            .collect()
    }

    pub fn set_cookies(&self, new: HashMap<String, String>, preserving_session: bool) {
        let snapshot = {
            let mut st = self.state.write().unwrap();
            if let Some(token) = new.get("MUSIC_U") {
                if st.cookies.get("MUSIC_U") != Some(token) {
                    st.auth_epoch += 1;
                    if !preserving_session || st.session_binding.is_none() {
                        st.session_binding = Some(fingerprint(token));
                    }
                }
            }
            for (k, v) in new {
                if k != BINDING_KEY && !v.is_empty() {
                    st.cookies.insert(k, v);
                }
            }
            let mut snap = st.cookies.clone();
            if let Some(b) = &st.session_binding {
                snap.insert(BINDING_KEY.to_string(), b.clone());
            }
            snap
        };
        self.persist(&snapshot);
    }

    pub fn replace_authentication(&self, auth: HashMap<String, String>) -> Result<(), MusicApiError> {
        let token = auth
            .get("MUSIC_U")
            .filter(|v| !v.is_empty())
            .ok_or(MusicApiError::NeedLogin)?;
        let binding = fingerprint(token);
        let snapshot = {
            let mut st = self.state.write().unwrap();
            st.cookies.remove("MUSIC_U");
            st.cookies.remove("__csrf");
            for (k, v) in &auth {
                if (k == "MUSIC_U" || k == "__csrf") && !v.is_empty() {
                    st.cookies.insert(k.clone(), v.clone());
                }
            }
            st.session_binding = Some(binding.clone());
            st.auth_epoch += 1;
            let mut snap = st.cookies.clone();
            snap.insert(BINDING_KEY.to_string(), binding);
            snap
        };
        self.persist_checked(&snapshot)?;
        Ok(())
    }

    pub fn clear_auth_cookies(&self) {
        let snapshot = {
            let mut st = self.state.write().unwrap();
            st.cookies.remove("MUSIC_U");
            st.cookies.remove("__csrf");
            st.session_binding = None;
            st.auth_epoch += 1;
            st.cookies.clone()
        };
        self.persist(&snapshot);
    }

    fn persist(&self, snapshot: &HashMap<String, String>) {
        let _ = self.persist_checked(snapshot);
    }

    fn persist_checked(&self, snapshot: &HashMap<String, String>) -> Result<(), MusicApiError> {
        let Some(path) = &self.cookie_file else {
            return Ok(());
        };
        if let Some(parent) = path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let data = serde_json::to_string_pretty(snapshot)
            .map_err(|e| MusicApiError::Decoding(e.to_string()))?;
        let tmp = path.with_extension("json.tmp");
        std::fs::write(&tmp, &data).map_err(|e| MusicApiError::Transport(e.to_string()))?;
        std::fs::rename(&tmp, path).map_err(|e| MusicApiError::Transport(e.to_string()))?;
        Ok(())
    }

    fn cookie_header(
        &self,
        extra: &HashMap<String, String>,
        overrides: &HashMap<String, String>,
    ) -> String {
        let mut all = self.state.read().unwrap().cookies.clone();
        for (k, v) in extra {
            all.entry(k.clone()).or_insert_with(|| v.clone());
        }
        for (k, v) in overrides {
            all.insert(k.clone(), v.clone());
        }
        all.iter()
            .map(|(k, v)| format!("{k}={v}"))
            .collect::<Vec<_>>()
            .join("; ")
    }

    fn absorb_set_cookies(&self, response: &Response, preserving_session: bool) {
        let mut parsed = HashMap::new();
        for val in response.headers().get_all(header::SET_COOKIE) {
            if let Ok(s) = val.to_str() {
                if let Some(pair) = s.split(';').next() {
                    if let Some((name, value)) = pair.split_once('=') {
                        let n = name.trim();
                        let v = value.trim();
                        if !n.is_empty() && !v.is_empty() && v != "\"\"" {
                            parsed.insert(n.to_string(), v.to_string());
                        }
                    }
                }
            }
        }
        if !parsed.is_empty() {
            self.set_cookies(parsed, preserving_session);
        }
    }

    /// Plain form POST to `https://<webHost>/api<path>` (used for SMS login / follow artist).
    pub async fn api(&self, path: &str, form: &[(&str, &str)]) -> Result<Value, MusicApiError> {
        let web_host = self
            .upstream
            .web_host()
            .ok_or(MusicApiError::NotConfigured)?;
        let url = format!("https://{web_host}/api{path}");
        let body = form
            .iter()
            .map(|(k, v)| format!("{}={}", urlencoding::encode(k), urlencoding::encode(v)))
            .collect::<Vec<_>>()
            .join("&");

        let resp = self
            .http
            .post(&url)
            .header(header::USER_AGENT, WEB_USER_AGENT)
            .header(header::REFERER, format!("https://{web_host}/"))
            .header(header::CONTENT_TYPE, "application/x-www-form-urlencoded")
            .header(header::COOKIE, self.cookie_header(&HashMap::new(), &HashMap::new()))
            .body(body)
            .send()
            .await?;

        self.absorb_set_cookies(&resp, false);
        let status = resp.status();
        if !status.is_success() {
            return Err(MusicApiError::Http(status.as_u16()));
        }
        let text = resp.text().await?;
        serde_json::from_str(&text).map_err(|e| MusicApiError::Decoding(e.to_string()))
    }

    /// Encrypted eapi POST that properly absorbs Set-Cookie headers before consuming body.
    pub async fn eapi(
        &self,
        path: &str,
        payload: Value,
        cookie_overrides: Option<HashMap<String, String>>,
        absorb_cookies: bool,
    ) -> Result<Value, MusicApiError> {
        let web_host = self
            .upstream
            .web_host()
            .ok_or(MusicApiError::NotConfigured)?;
        let interface_host = self
            .upstream
            .interface_host()
            .ok_or(MusicApiError::NotConfigured)?;
        let url = format!("https://{interface_host}/eapi{path}");
        let api_path = format!("/api{path}");

        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default();
        let now_secs = now.as_secs();
        let now_ms = now.as_millis();
        let req_sub = now.subsec_micros() % 1000;

        let channel = upstream::tag();
        let client_name = upstream::client_name();
        let ua = format!("{client_name}/{EAPI_APP_VERSION} (Windows 10; zh_CN)");

        let mut header_map = HashMap::new();
        header_map.insert("osver".to_string(), EAPI_OS_VERSION.to_string());
        header_map.insert("deviceId".to_string(), self.device_id.clone());
        header_map.insert("os".to_string(), "pc".to_string());
        header_map.insert("appver".to_string(), EAPI_APP_VERSION.to_string());
        header_map.insert("versioncode".to_string(), "140".to_string());
        header_map.insert("mobilename".to_string(), String::new());
        header_map.insert("buildver".to_string(), now_secs.to_string());
        header_map.insert("resolution".to_string(), "1920x1080".to_string());
        header_map.insert("channel".to_string(), channel);
        header_map.insert("requestId".to_string(), format!("{now_ms}_{req_sub:04}"));
        header_map.insert(
            "__csrf".to_string(),
            self.cookie("__csrf").unwrap_or_default(),
        );
        if let Some(u) = self.cookie("MUSIC_U") {
            header_map.insert("MUSIC_U".to_string(), u);
        }
        if let Some(n) = self.cookie("NMTID") {
            header_map.insert("NMTID".to_string(), n);
        }

        let mut body_obj = match payload {
            Value::Object(m) => m,
            _ => serde_json::Map::new(),
        };
        body_obj.insert("header".to_string(), json!(header_map));
        body_obj.insert("e_r".to_string(), json!(false));

        let payload_json = serde_json::to_string(&Value::Object(body_obj))
            .map_err(|e| MusicApiError::Decoding(e.to_string()))?;
        let params = eapi_params(&api_path, &payload_json);
        let form_body = format!("params={}", urlencoding::encode(&params));

        let overrides = cookie_overrides.unwrap_or_default();
        let resp = self
            .http
            .post(&url)
            .header(header::USER_AGENT, ua)
            .header(header::REFERER, format!("https://{web_host}"))
            .header(header::CONTENT_TYPE, "application/x-www-form-urlencoded")
            .header(header::COOKIE, self.cookie_header(&header_map, &overrides))
            .body(form_body)
            .send()
            .await?;

        let status = resp.status();
        let set_cookies: Vec<String> = resp
            .headers()
            .get_all(header::SET_COOKIE)
            .iter()
            .filter_map(|v| v.to_str().ok().map(|s| s.to_string()))
            .collect();
        let text = resp.text().await?;
        let parsed: Value =
            serde_json::from_str(&text).map_err(|e| MusicApiError::Decoding(e.to_string()))?;

        if absorb_cookies && !set_cookies.is_empty() {
            let is_refresh_ok = path == "/login/token/refresh"
                && status.is_success()
                && parsed.get("code").and_then(|c| c.as_i64()) == Some(200);
            let mut new_map = HashMap::new();
            for s in set_cookies {
                if let Some(pair) = s.split(';').next() {
                    if let Some((name, value)) = pair.split_once('=') {
                        let n = name.trim();
                        let v = value.trim();
                        if !n.is_empty() && !v.is_empty() && v != "\"\"" {
                            new_map.insert(n.to_string(), v.to_string());
                        }
                    }
                }
            }
            if !new_map.is_empty() {
                self.set_cookies(new_map, is_refresh_ok);
            }
        }

        if !status.is_success() {
            return Err(MusicApiError::Http(status.as_u16()));
        }
        Ok(parsed)
    }

    pub fn check_business_code(val: &Value) -> Result<(), MusicApiError> {
        if let Some(code) = val.get("code").and_then(|c| c.as_i64()) {
            if code != 200 {
                if code == 301 {
                    return Err(MusicApiError::NeedLogin);
                }
                let msg = val
                    .get("message")
                    .or_else(|| val.get("msg"))
                    .and_then(|m| m.as_str())
                    .map(|s| s.to_string())
                    .unwrap_or_else(|| format!("接口错误 ({code})"));
                return Err(MusicApiError::Business { code, message: msg });
            }
        }
        Ok(())
    }

    pub fn http_client(&self) -> &Client {
        &self.http
    }
}

fn fingerprint(token: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(token.as_bytes());
    hex::encode(hasher.finalize())
}

fn generate_device_id() -> String {
    const HEX: &[u8] = b"0123456789ABCDEF";
    let mut rng = rand::thread_rng();
    (0..52)
        .map(|_| HEX[rng.gen_range(0..16)] as char)
        .collect()
}

fn load_or_create_device_id(app_dir: &PathBuf) -> String {
    let path = app_dir.join("device-id");
    if let Ok(raw) = std::fs::read_to_string(&path) {
        let trimmed = raw.trim();
        if trimmed.len() == 52 && trimmed.chars().all(|c| c.is_ascii_hexdigit()) {
            return trimmed.to_string();
        }
    }
    let id = generate_device_id();
    let _ = std::fs::create_dir_all(app_dir);
    let _ = std::fs::write(&path, &id);
    id
}
