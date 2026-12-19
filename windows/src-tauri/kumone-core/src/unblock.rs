//! Third-party gray-track unblock service: pyncmd, Kugou, and Kuwo providers.
//! Faithfully mirrors `UnblockService.swift`, `AudioSourceProvider.swift`,
//! `KugouAudioSourceProvider.swift`, and `KuwoAudioSourceProvider.swift`.

use crate::upstream;
use regex::Regex;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::time::Duration;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UnblockTrackQuery {
    pub id: i64,
    pub name: String,
    pub artist: String,
    pub duration_ms: i64,
    #[serde(default)]
    pub is_program: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResolvedAudioSource {
    pub id: String,
    pub display_name: String,
    pub url: String,
}

const VERSION_MARKERS: &[&str] = &[
    "live",
    "remix",
    "伴奏",
    "dj",
    "cover",
    "翻唱",
    "instrumental",
    "karaoke",
];

fn normalize(s: &str) -> String {
    s.to_lowercase()
        .chars()
        .filter(|c| c.is_alphanumeric())
        .collect()
}

fn has_version_conflict(original: &str, candidate: &str) -> bool {
    let orig = original.to_lowercase();
    let cand = candidate.to_lowercase();
    for marker in VERSION_MARKERS {
        let in_orig = orig.contains(marker);
        let in_cand = cand.contains(marker);
        if in_orig != in_cand {
            return true;
        }
    }
    false
}

fn artist_names(raw: &str) -> Vec<String> {
    raw.split(&['/', '、', ',', '&', ';', '，'][..])
        .map(normalize)
        .filter(|s| !s.is_empty())
        .collect()
}

pub fn track_matches(
    track: &UnblockTrackQuery,
    candidate_title: &str,
    candidate_artist: &str,
    candidate_duration_ms: i64,
) -> bool {
    if track.duration_ms <= 0 || candidate_duration_ms <= 0 {
        return false;
    }
    if (candidate_duration_ms - track.duration_ms).abs() > 5_000 {
        return false;
    }
    if normalize(candidate_title) != normalize(&track.name) {
        return false;
    }
    if has_version_conflict(&track.name, candidate_title) {
        return false;
    }
    let expected = normalize(&track.artist);
    if expected.is_empty() {
        return false;
    }
    artist_names(candidate_artist).contains(&expected)
}

pub fn is_kuwo_placeholder(url: &str) -> bool {
    url.contains("/nf/resource/")
}

pub async fn resolve_unblock(
    track: &UnblockTrackQuery,
    order: &[String],
) -> Option<ResolvedAudioSource> {
    let client = Client::builder()
        .timeout(Duration::from_secs(10))
        .build()
        .ok()?;

    let default_order = vec!["pyncmd".to_string(), "kugou".to_string(), "kuwo".to_string()];
    let sources = if order.is_empty() {
        &default_order
    } else {
        order
    };

    for source_id in sources {
        if track.is_program && source_id != "pyncmd" {
            continue;
        }
        let result = match source_id.as_str() {
            "pyncmd" => resolve_pyncmd(&client, track).await,
            "kugou" => resolve_kugou(&client, track).await,
            "kuwo" => resolve_kuwo(&client, track).await,
            _ => None,
        };
        if let Some(resolved) = result {
            return Some(resolved);
        }
    }
    None
}

async fn resolve_pyncmd(client: &Client, track: &UnblockTrackQuery) -> Option<ResolvedAudioSource> {
    let url = format!(
        "https://music-api.gdstudio.xyz/api.php?types=url&source={}&id={}&br=320",
        upstream::tag(),
        track.id
    );
    let resp = client.get(&url).send().await.ok()?;
    let obj: Value = resp.json().await.ok()?;
    let br = obj.get("br").and_then(|v| {
        v.as_i64()
            .or_else(|| v.as_str().and_then(|s| s.parse().ok()))
    })?;
    if br <= 0 {
        return None;
    }
    let raw_url = obj.get("url").and_then(|v| v.as_str())?;
    if raw_url.is_empty() {
        return None;
    }
    Some(ResolvedAudioSource {
        id: "pyncmd".to_string(),
        display_name: "pyncmd".to_string(),
        url: raw_url.replace("http://", "https://"),
    })
}

async fn resolve_kugou(client: &Client, track: &UnblockTrackQuery) -> Option<ResolvedAudioSource> {
    let keyword = format!("{} {}", track.name, track.artist).trim().to_string();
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
            .and_then(|v| {
                v.as_str()
                    .map(|s| s.to_string())
                    .or_else(|| v.as_i64().map(|n| n.to_string()))
            })
            .unwrap_or_else(|| "0".to_string());

        let key = format!("{:x}", md5::compute(format!("{hash}kgcloudv2").as_bytes()));
        let stream_url = format!(
            "https://trackercdn.kugou.com/i/v2/?key={key}&hash={hash}&appid=1005&pid=2&cmd=25&behavior=play&album_id={album_id}"
        );
        if let Ok(resp) = client.get(&stream_url).send().await {
            if let Ok(stream_obj) = resp.json::<Value>().await {
                if let Some(u) = stream_obj
                    .get("url")
                    .and_then(|v| v.as_array())
                    .and_then(|a| a.first())
                    .and_then(|v| v.as_str())
                {
                    if !u.is_empty() {
                        return Some(ResolvedAudioSource {
                            id: "kugou".to_string(),
                            display_name: "酷狗音乐".to_string(),
                            url: u.to_string(),
                        });
                    }
                }
            }
        }
    }
    None
}

async fn resolve_kuwo(client: &Client, track: &UnblockTrackQuery) -> Option<ResolvedAudioSource> {
    let keyword = format!("{} {}", track.name, track.artist).trim().to_string();
    let search_url = format!(
        "https://search.kuwo.cn/r.s?&correct=1&vipver=1&stype=comprehensive&encoding=utf8&rformat=json&mobi=1&show_copyright_off=1&searchapi=6&all={}",
        urlencoding::encode(&keyword)
    );
    let obj: Value = client.get(&search_url).send().await.ok()?.json().await.ok()?;
    let content = obj.get("content")?.as_array()?;
    let songs = content
        .get(1)?
        .pointer("/musicpage/abslist")?
        .as_array()?;

    let url_re = Regex::new(r#"http[^\s$"]+"#).ok()?;
    for item in songs.iter().take(5) {
        let music_rid = item.get("MUSICRID").and_then(|v| v.as_str())?;
        let rid = music_rid.rsplit('_').next()?;
        let title = item.get("SONGNAME").and_then(|v| v.as_str())?;
        let artist = item.get("ARTIST").and_then(|v| v.as_str())?;
        let duration_s = item
            .get("DURATION")
            .and_then(|v| {
                v.as_i64()
                    .or_else(|| v.as_str().and_then(|s| s.parse().ok()))
            })
            .unwrap_or(0);
        if !track_matches(track, title, artist, duration_s * 1_000) {
            continue;
        }

        let convert_url = format!(
            "https://antiserver.kuwo.cn/anti.s?type=convert_url&format=mp3&response=url&rid=MUSIC_{rid}"
        );
        if let Ok(resp) = client
            .get(&convert_url)
            .header("User-Agent", "okhttp/3.10.0")
            .send()
            .await
        {
            if let Ok(body) = resp.text().await {
                if let Some(m) = url_re.find(&body) {
                    let u = m.as_str();
                    if !is_kuwo_placeholder(u) {
                        return Some(ResolvedAudioSource {
                            id: "kuwo".to_string(),
                            display_name: "酷我音乐".to_string(),
                            url: u.to_string(),
                        });
                    }
                }
            }
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matcher_rejects_version_conflict_and_duration_mismatch() {
        let q = UnblockTrackQuery {
            id: 1,
            name: "晴天".to_string(),
            artist: "周杰伦".to_string(),
            duration_ms: 269_000,
            is_program: false,
        };
        assert!(track_matches(&q, "晴天", "周杰伦", 268_000));
        assert!(!track_matches(&q, "晴天 (Live)", "周杰伦", 269_000));
        assert!(!track_matches(&q, "晴天", "周杰伦", 290_000));
        assert!(is_kuwo_placeholder("http://other.sycdn.kuwo.cn/nf/resource/n1/69/32/588957081.mp3"));
        assert!(!is_kuwo_placeholder("http://other.sycdn.kuwo.cn/resource/n1/12/34/567.mp3"));
    }
}
