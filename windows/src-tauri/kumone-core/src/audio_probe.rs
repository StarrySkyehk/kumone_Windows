//! Lightweight audio stream probe and URL helpers for third-party unblock sources.

use reqwest::header::{HeaderMap, CONTENT_LENGTH, CONTENT_RANGE, CONTENT_TYPE, RANGE, USER_AGENT};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::time::{Duration, Instant};

const DEFAULT_UA: &str =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const KUWO_UA: &str = "okhttp/3.10.0";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProbeResult {
    pub ok: bool,
    pub status: Option<u16>,
    pub content_type: Option<String>,
    pub content_length: Option<u64>,
    pub reason: Option<String>,
    pub final_url: Option<String>,
    pub latency_ms: u64,
}

pub fn choose_user_agent(url: &str) -> &'static str {
    let lower = url.to_ascii_lowercase();
    if lower.contains("kuwo.cn") {
        KUWO_UA
    } else {
        DEFAULT_UA
    }
}

pub fn new_proxy_token() -> String {
    uuid::Uuid::new_v4().simple().to_string()
}

pub fn encode_url(url: &str) -> String {
    urlencoding::encode(url).into_owned()
}

pub fn decode_url(encoded: &str) -> Option<String> {
    urlencoding::decode(encoded).ok().map(|s| s.into_owned())
}

pub fn is_http_url(url: &str) -> bool {
    let lower = url.trim().to_ascii_lowercase();
    lower.starts_with("http://") || lower.starts_with("https://")
}

/// Extracts total audio byte length from `Content-Range` (preferred for 206) or `Content-Length`.
pub fn extract_total_length(headers: &HeaderMap, status: u16) -> Option<u64> {
    if let Some(range) = headers.get(CONTENT_RANGE).and_then(|v| v.to_str().ok()) {
        if let Some((_, total)) = range.rsplit_once('/') {
            let trimmed = total.trim();
            if trimmed != "*" {
                if let Ok(len) = trimmed.parse::<u64>() {
                    return Some(len);
                }
            }
        }
    }
    if status == 200 {
        if let Some(len) = headers
            .get(CONTENT_LENGTH)
            .and_then(|v| v.to_str().ok())
            .and_then(|s| s.trim().parse::<u64>().ok())
        {
            return Some(len);
        }
    }
    None
}

/// Detects expired/error HTML, JSON, XML, or plain-text responses masquerading as HTTP 200 audio.
pub fn looks_like_error_body(content_type: Option<&str>, sample: &[u8]) -> Option<String> {
    if let Some(ct) = content_type {
        let lower = ct.to_ascii_lowercase();
        if lower.contains("text/html")
            || lower.contains("application/json")
            || lower.contains("text/plain")
            || lower.contains("application/xml")
            || lower.contains("text/xml")
            || lower.contains("application/javascript")
        {
            return Some("返回非音频内容".to_string());
        }
    }

    let trimmed = sample
        .iter()
        .skip_while(|b| b.is_ascii_whitespace())
        .take(32)
        .copied()
        .collect::<Vec<u8>>();
    if trimmed.is_empty() {
        return None;
    }

    let head = String::from_utf8_lossy(&trimmed).to_ascii_lowercase();
    if head.starts_with('{')
        || head.starts_with('[')
        || head.starts_with("<!doctype")
        || head.starts_with("<html")
        || head.starts_with("<?xml")
        || head.starts_with("<error")
    {
        return Some("返回非音频内容".to_string());
    }

    None
}

pub fn build_audio_client(timeout_secs: Option<u64>) -> Result<Client, String> {
    let mut builder = Client::builder()
        .redirect(reqwest::redirect::Policy::limited(6))
        .connect_timeout(Duration::from_secs(5));
    if let Some(secs) = timeout_secs {
        builder = builder.timeout(Duration::from_secs(secs));
    }
    builder.build().map_err(|e| e.to_string())
}

async fn probe_single(client: &Client, url: &str, timeout: Duration) -> Result<ProbeResult, (bool, String)> {
    let start = Instant::now();
    let resp = client
        .get(url)
        .timeout(timeout)
        .header(RANGE, "bytes=0-2047")
        .header(USER_AGENT, choose_user_agent(url))
        .send()
        .await
        .map_err(|e| {
            let reason = if e.is_timeout() {
                "连接超时".to_string()
            } else if e.is_connect() {
                "无法连接音源".to_string()
            } else {
                "网络请求失败".to_string()
            };
            let retry_http = !e.is_timeout() && url.starts_with("https://");
            (retry_http, reason)
        })?;

    let status = resp.status().as_u16();
    let content_type = resp
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string());
    let total_length = extract_total_length(resp.headers(), status);
    let final_url = resp.url().to_string();

    if !(200..=299).contains(&status) {
        return Ok(ProbeResult {
            ok: false,
            status: Some(status),
            content_type,
            content_length: total_length,
            reason: Some(format!("HTTP {status}")),
            final_url: Some(final_url),
            latency_ms: start.elapsed().as_millis() as u64,
        });
    }

    if let Some(total) = total_length {
        if total < 1024 {
            return Ok(ProbeResult {
                ok: false,
                status: Some(status),
                content_type,
                content_length: Some(total),
                reason: Some("音频文件异常过小".to_string()),
                final_url: Some(final_url),
                latency_ms: start.elapsed().as_millis() as u64,
            });
        }
    }

    // Read a tiny prefix to confirm the body is not JSON/HTML masquerading as HTTP 200.
    let mut resp = resp;
    let mut sample = Vec::with_capacity(256);
    if let Ok(Some(chunk)) = resp.chunk().await {
        let take = chunk.len().min(256);
        sample.extend_from_slice(&chunk[..take]);
    }
    if sample.is_empty() && total_length.is_none() {
        return Ok(ProbeResult {
            ok: false,
            status: Some(status),
            content_type,
            content_length: total_length,
            reason: Some("返回空音频".to_string()),
            final_url: Some(final_url),
            latency_ms: start.elapsed().as_millis() as u64,
        });
    }

    if let Some(bad_reason) = looks_like_error_body(content_type.as_deref(), &sample) {
        return Ok(ProbeResult {
            ok: false,
            status: Some(status),
            content_type,
            content_length: total_length,
            reason: Some(bad_reason),
            final_url: Some(final_url),
            latency_ms: start.elapsed().as_millis() as u64,
        });
    }

    // Preserve the requested scheme/url unless redirected, so we don't accidentally downgrade/upgrade working URLs.
    let kept_url = if is_http_url(&final_url) {
        final_url
    } else {
        url.to_string()
    };

    Ok(ProbeResult {
        ok: true,
        status: Some(status),
        content_type,
        content_length: total_length,
        reason: None,
        final_url: Some(kept_url),
        latency_ms: start.elapsed().as_millis() as u64,
    })
}

/// Probes an audio URL with `Range: bytes=0-2047` without sending WebView Referer/Origin.
/// If an `https://` URL fails with a connection/TLS error (no HTTP status), automatically tries `http://`.
pub async fn probe_audio_url(url: &str, timeout_ms: u64) -> ProbeResult {
    let trimmed = url.trim();
    if !is_http_url(trimmed) {
        return ProbeResult {
            ok: false,
            status: None,
            content_type: None,
            content_length: None,
            reason: Some("无效音频链接".to_string()),
            final_url: None,
            latency_ms: 0,
        };
    }

    let timeout = Duration::from_millis(timeout_ms.clamp(1_000, 10_000));
    let start = Instant::now();
    let client = match build_audio_client(None) {
        Ok(c) => c,
        Err(e) => {
            return ProbeResult {
                ok: false,
                status: None,
                content_type: None,
                content_length: None,
                reason: Some(e),
                final_url: None,
                latency_ms: 0,
            };
        }
    };

    match probe_single(&client, trimmed, timeout).await {
        Ok(res) => res,
        Err((retry_http, reason)) => {
            if retry_http {
                let http_url = format!("http://{}", &trimmed["https://".len()..]);
                let elapsed = start.elapsed();
                if let Some(remaining) = timeout.checked_sub(elapsed) {
                    if remaining >= Duration::from_millis(500) {
                        if let Ok(res) = probe_single(&client, &http_url, remaining).await {
                            if res.ok {
                                return res;
                            }
                        }
                    }
                }
            }
            ProbeResult {
                ok: false,
                status: None,
                content_type: None,
                content_length: None,
                reason: Some(reason),
                final_url: None,
                latency_ms: start.elapsed().as_millis() as u64,
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use reqwest::header::HeaderValue;

    #[test]
    fn detects_error_bodies_and_allows_audio() {
        assert!(looks_like_error_body(Some("text/html; charset=utf-8"), b"hi").is_some());
        assert!(looks_like_error_body(Some("application/json"), b"{}").is_some());
        assert!(looks_like_error_body(Some("audio/mpeg"), b"{\"code\":403}").is_some());
        assert!(looks_like_error_body(Some("application/octet-stream"), b"<!DOCTYPE html>").is_some());
        assert!(looks_like_error_body(Some("audio/mpeg"), b"ID3\x04\x00\x00\x00\x00").is_none());
        assert!(looks_like_error_body(Some("audio/flac"), b"fLaC\x00\x00\x00").is_none());
    }

    #[test]
    fn extracts_total_length_from_content_range_and_length() {
        let mut h = HeaderMap::new();
        h.insert(CONTENT_RANGE, HeaderValue::from_static("bytes 0-2047/4567890"));
        assert_eq!(extract_total_length(&h, 206), Some(4_567_890));

        let mut h2 = HeaderMap::new();
        h2.insert(CONTENT_LENGTH, HeaderValue::from_static("123456"));
        assert_eq!(extract_total_length(&h2, 200), Some(123_456));
        assert_eq!(extract_total_length(&h2, 206), None);
    }

    #[test]
    fn picks_expected_user_agent() {
        assert_eq!(choose_user_agent("http://other.sycdn.kuwo.cn/resource/a.mp3"), "okhttp/3.10.0");
        assert!(choose_user_agent("https://example.com/song.flac").contains("Mozilla/5.0"));
    }
}
