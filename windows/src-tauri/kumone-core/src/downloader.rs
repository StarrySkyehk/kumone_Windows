//! Audio file downloader for single tracks and playlists.
//! Streams audio directly to disk via a `.part` temp file to avoid partial/corrupt files,
//! sanitizes Windows-invalid filenames, and skips already-downloaded files.

use crate::audio_probe::{build_audio_client, choose_user_agent, is_http_url, looks_like_error_body};
use reqwest::header::{CONTENT_TYPE, USER_AGENT};
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::Duration;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadResult {
    pub path: String,
    pub file_name: String,
    pub folder_path: String,
    pub bytes: u64,
    pub skipped: bool,
}

/// Resolves the default music download directory (`<Music>/Kumone`, falling back to `<Downloads>/Kumone` or app data).
pub fn default_download_dir(app_dir: &Path) -> PathBuf {
    if let Some(music) = dirs::audio_dir() {
        return music.join("Kumone");
    }
    if let Some(downloads) = dirs::download_dir() {
        return downloads.join("Kumone");
    }
    app_dir.join("downloads")
}

/// Uses the user-configured download directory when provided, falling back to `default_download_dir`.
pub fn resolve_base_dir(app_dir: &Path, custom_dir: Option<&str>) -> PathBuf {
    match custom_dir.map(|s| s.trim()).filter(|s| !s.is_empty()) {
        Some(dir) => PathBuf::from(dir),
        None => default_download_dir(app_dir),
    }
}

/// Sanitizes a file or folder name for Windows/NTFS safety.
pub fn sanitize_filename(raw: &str) -> String {
    let replaced: String = raw
        .chars()
        .map(|c| {
            if c.is_control() || matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') {
                '_'
            } else {
                c
            }
        })
        .collect();
    let trimmed = replaced.trim().trim_matches('.').trim();
    let limited: String = trimmed.chars().take(120).collect();
    let final_name = limited.trim().trim_end_matches('.').trim();
    if final_name.is_empty() {
        "unknown".to_string()
    } else {
        final_name.to_string()
    }
}

/// Infers an audio file extension from response `Content-Type` or URL path.
pub fn infer_audio_ext(url: &str, content_type: Option<&str>) -> &'static str {
    if let Some(ct) = content_type {
        let lower = ct.to_ascii_lowercase();
        if lower.contains("flac") {
            return "flac";
        }
        if lower.contains("mp4") || lower.contains("m4a") || lower.contains("aac") {
            return "m4a";
        }
        if lower.contains("ogg") || lower.contains("opus") {
            return "ogg";
        }
        if lower.contains("wav") {
            return "wav";
        }
        if lower.contains("mpeg") || lower.contains("mp3") {
            return "mp3";
        }
    }

    let path_part = url.split(['?', '#']).next().unwrap_or(url).to_ascii_lowercase();
    if path_part.ends_with(".flac") {
        "flac"
    } else if path_part.ends_with(".m4a") || path_part.ends_with(".aac") {
        "m4a"
    } else if path_part.ends_with(".ogg") {
        "ogg"
    } else if path_part.ends_with(".wav") {
        "wav"
    } else {
        "mp3"
    }
}

pub fn resolve_target_dir(base_dir: &Path, subfolder: Option<&str>) -> PathBuf {
    match subfolder.map(|s| s.trim()).filter(|s| !s.is_empty()) {
        Some(sub) => base_dir.join(sanitize_filename(sub)),
        None => base_dir.to_path_buf(),
    }
}

fn find_existing_track(dir: &Path, safe_stem: &str) -> Option<(PathBuf, u64)> {
    for ext in ["flac", "m4a", "mp3", "ogg", "wav"] {
        let candidate = dir.join(format!("{safe_stem}.{ext}"));
        if let Ok(meta) = fs::metadata(&candidate) {
            if meta.is_file() && meta.len() >= 1024 {
                return Some((candidate, meta.len()));
            }
        }
    }
    None
}

pub async fn download_audio_file(
    url: &str,
    base_dir: &Path,
    subfolder: Option<&str>,
    file_stem: &str,
) -> Result<DownloadResult, String> {
    let trimmed = url.trim();
    if !is_http_url(trimmed) {
        return Err("无效的音频下载链接".to_string());
    }

    let target_dir = resolve_target_dir(base_dir, subfolder);
    fs::create_dir_all(&target_dir).map_err(|e| format!("无法创建下载目录: {e}"))?;
    let safe_stem = sanitize_filename(file_stem);

    if let Some((existing_path, existing_len)) = find_existing_track(&target_dir, &safe_stem) {
        let file_name = existing_path
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_string();
        return Ok(DownloadResult {
            path: existing_path.to_string_lossy().to_string(),
            file_name,
            folder_path: target_dir.to_string_lossy().to_string(),
            bytes: existing_len,
            skipped: true,
        });
    }

    let client = build_audio_client(None)?;
    let send_req = |target: &str| {
        client
            .get(target)
            .header(USER_AGENT, choose_user_agent(target))
            .send()
    };

    let mut resp = match tokio::time::timeout(Duration::from_secs(20), send_req(trimmed)).await {
        Ok(Ok(r)) => r,
        Err(_) => return Err("下载连接超时".to_string()),
        Ok(Err(err)) => {
            if !err.is_timeout() && trimmed.starts_with("https://") {
                let http_url = format!("http://{}", &trimmed["https://".len()..]);
                match tokio::time::timeout(Duration::from_secs(20), send_req(&http_url)).await {
                    Ok(Ok(r)) => r,
                    Err(_) => return Err("下载连接超时".to_string()),
                    Ok(Err(e)) => return Err(format!("下载失败: {e}")),
                }
            } else {
                return Err(format!("下载失败: {err}"));
            }
        }
    };

    let status = resp.status().as_u16();
    if !(200..=299).contains(&status) {
        return Err(format!("HTTP {status}"));
    }

    let content_type = resp
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string());
    let final_url = resp.url().to_string();

    let first_chunk = resp
        .chunk()
        .await
        .map_err(|e| format!("读取音频数据失败: {e}"))?
        .ok_or_else(|| "音频响应为空".to_string())?;
    let sample_len = first_chunk.len().min(256);
    if let Some(reason) = looks_like_error_body(content_type.as_deref(), &first_chunk[..sample_len]) {
        return Err(reason);
    }

    let ext = infer_audio_ext(&final_url, content_type.as_deref());
    let file_name = format!("{safe_stem}.{ext}");
    let final_path = target_dir.join(&file_name);
    let part_path = target_dir.join(format!("{file_name}.part"));

    let mut file = File::create(&part_path).map_err(|e| format!("创建文件失败: {e}"))?;
    let write_result: Result<u64, String> = async {
        let mut total: u64 = 0;
        file.write_all(&first_chunk)
            .map_err(|e| format!("写入文件失败: {e}"))?;
        total += first_chunk.len() as u64;

        while let Some(chunk) = resp
            .chunk()
            .await
            .map_err(|e| format!("下载中断: {e}"))?
        {
            file.write_all(&chunk)
                .map_err(|e| format!("写入文件失败: {e}"))?;
            total += chunk.len() as u64;
        }
        file.flush().map_err(|e| format!("保存文件失败: {e}"))?;
        Ok(total)
    }
    .await;

    drop(file);

    let total_bytes = match write_result {
        Ok(n) if n >= 1024 => n,
        Ok(_) => {
            let _ = fs::remove_file(&part_path);
            return Err("下载文件异常过小".to_string());
        }
        Err(e) => {
            let _ = fs::remove_file(&part_path);
            return Err(e);
        }
    };

    if final_path.exists() {
        let _ = fs::remove_file(&final_path);
    }
    fs::rename(&part_path, &final_path).map_err(|e| {
        let _ = fs::remove_file(&part_path);
        format!("保存文件失败: {e}")
    })?;

    Ok(DownloadResult {
        path: final_path.to_string_lossy().to_string(),
        file_name,
        folder_path: target_dir.to_string_lossy().to_string(),
        bytes: total_bytes,
        skipped: false,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitizes_windows_forbidden_chars() {
        assert_eq!(sanitize_filename("A/B:C*D?E\"F<G>H|I. "), "A_B_C_D_E_F_G_H_I");
        assert_eq!(sanitize_filename("..."), "unknown");
        assert_eq!(sanitize_filename("周杰伦 - 晴天"), "周杰伦 - 晴天");
    }

    #[test]
    fn infers_audio_extensions() {
        assert_eq!(infer_audio_ext("https://example.com/a.mp3", Some("audio/flac")), "flac");
        assert_eq!(infer_audio_ext("https://example.com/a.m4a?k=1", None), "m4a");
        assert_eq!(infer_audio_ext("https://example.com/a.ogg", None), "ogg");
        assert_eq!(infer_audio_ext("https://example.com/stream", Some("audio/mpeg")), "mp3");
    }
}
