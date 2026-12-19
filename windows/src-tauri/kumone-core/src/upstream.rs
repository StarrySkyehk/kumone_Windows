//! Upstream endpoint configuration, faithfully mirroring `Sources/Kumone/Core/API/Upstream.swift`.
//!
//! No upstream domain names are stored in this repository; users complete the
//! first-launch arithmetic setup gate and the answers are persisted locally.

use rand::Rng;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::RwLock;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct UpstreamHosts {
    /// Web, login, and encrypted API host number: `music.<api>.com`.
    pub api: i64,
    /// Audio and image CDN host number: `*.music.<cdn>.net`.
    pub cdn: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum UpstreamQuestion {
    Sum { a: i64, b: i64 },
    Difference { a: i64, b: i64 },
    Product { a: i64, b: i64, plus: i64 },
    Quotient { a: i64, b: i64 },
}

impl UpstreamQuestion {
    pub fn prompt(&self) -> String {
        match *self {
            Self::Sum { a, b } => format!("{a} + {b} = ?"),
            Self::Difference { a, b } => format!("{a} − {b} = ?"),
            Self::Product { a, b, plus: 0 } => format!("{a} × {b} = ?"),
            Self::Product { a, b, plus } => format!("{a} × {b} + {plus} = ?"),
            Self::Quotient { a, b } => format!("{a} ÷ {b} = ?"),
        }
    }

    pub fn answer(&self) -> i64 {
        match *self {
            Self::Sum { a, b } => a + b,
            Self::Difference { a, b } => a - b,
            Self::Product { a, b, plus } => a * b + plus,
            Self::Quotient { a, b } => a / b,
        }
    }

    pub fn accepts(&self, input: &str) -> bool {
        input.trim().parse::<i64>().ok() == Some(self.answer())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpstreamQuestionsPayload {
    pub api_prompt: String,
    pub cdn_prompt: String,
    pub api_question: UpstreamQuestion,
    pub cdn_question: UpstreamQuestion,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpstreamStatus {
    pub configured: bool,
    pub hosts: Option<UpstreamHosts>,
}

const API_TARGET: i64 = '£' as i64; // 163
const CDN_TARGET: i64 = '~' as i64; // 126

pub fn unshift(shifted: &str) -> String {
    shifted
        .chars()
        .filter_map(|c| char::from_u32((c as u32).saturating_sub(1)))
        .collect()
}

pub fn tag() -> String {
    unshift("ofufbtf")
}

pub fn client_name() -> String {
    let t = tag();
    let mut chars = t.chars();
    match chars.next() {
        Some(first) => format!("{}{}Music", first.to_uppercase(), chars.as_str()),
        None => "Music".to_string(),
    }
}

pub fn question_hitting(target: i64) -> UpstreamQuestion {
    let mut rng = rand::thread_rng();
    match rng.gen_range(0..4) {
        0 => {
            let a = rng.gen_range(11..=(target - 11));
            UpstreamQuestion::Sum { a, b: target - a }
        }
        1 => {
            let a = rng.gen_range((target + 11)..=(target * 4));
            UpstreamQuestion::Difference { a, b: a - target }
        }
        2 => {
            let b = rng.gen_range(3..=9);
            UpstreamQuestion::Product {
                a: target / b,
                b,
                plus: target % b,
            }
        }
        _ => {
            let b = rng.gen_range(2..=9);
            UpstreamQuestion::Quotient { a: target * b, b }
        }
    }
}

pub fn draw_questions() -> UpstreamQuestionsPayload {
    let api_q = question_hitting(API_TARGET);
    let cdn_q = question_hitting(CDN_TARGET);
    UpstreamQuestionsPayload {
        api_prompt: api_q.prompt(),
        cdn_prompt: cdn_q.prompt(),
        api_question: api_q,
        cdn_question: cdn_q,
    }
}

pub struct UpstreamStore {
    path: PathBuf,
    hosts: RwLock<Option<UpstreamHosts>>,
}

impl UpstreamStore {
    pub fn new(app_dir: PathBuf) -> Self {
        let path = app_dir.join("upstream.json");
        let hosts = std::fs::read_to_string(&path)
            .ok()
            .and_then(|s| serde_json::from_str::<UpstreamHosts>(&s).ok());
        Self {
            path,
            hosts: RwLock::new(hosts),
        }
    }

    pub fn ephemeral(hosts: Option<UpstreamHosts>) -> Self {
        Self {
            path: PathBuf::new(),
            hosts: RwLock::new(hosts),
        }
    }

    pub fn status(&self) -> UpstreamStatus {
        let hosts = self.hosts.read().unwrap().clone();
        UpstreamStatus {
            configured: hosts.is_some(),
            hosts,
        }
    }

    pub fn hosts(&self) -> Option<UpstreamHosts> {
        self.hosts.read().unwrap().clone()
    }

    pub fn is_configured(&self) -> bool {
        self.hosts.read().unwrap().is_some()
    }

    pub fn configure(&self, api: i64, cdn: i64) -> Result<UpstreamHosts, String> {
        if api != API_TARGET || cdn != CDN_TARGET {
            return Err("答案不正确，请重新计算后再试".to_string());
        }
        let h = UpstreamHosts { api, cdn };
        if !self.path.as_os_str().is_empty() {
            if let Some(parent) = self.path.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            let data = serde_json::to_string_pretty(&h).map_err(|e| e.to_string())?;
            std::fs::write(&self.path, data).map_err(|e| e.to_string())?;
        }
        *self.hosts.write().unwrap() = Some(h.clone());
        Ok(h)
    }

    pub fn reset(&self) {
        if !self.path.as_os_str().is_empty() {
            let _ = std::fs::remove_file(&self.path);
        }
        *self.hosts.write().unwrap() = None;
    }

    pub fn web_host(&self) -> Option<String> {
        self.hosts().map(|h| format!("music.{}.com", h.api))
    }

    pub fn interface_host(&self) -> Option<String> {
        self.hosts()
            .map(|h| format!("interface.music.{}.com", h.api))
    }

    pub fn cdn_suffix(&self) -> Option<String> {
        self.hosts().map(|h| format!(".music.{}.net", h.cdn))
    }

    pub fn web_url(&self, path_and_query: &str) -> Option<String> {
        self.web_host()
            .map(|h| format!("https://{h}{path_and_query}"))
    }

    pub fn song_page_url(&self, id: i64) -> Option<String> {
        self.web_url(&format!("/#/song?id={id}"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn questions_hit_targets() {
        for _ in 0..50 {
            let q = draw_questions();
            assert_eq!(q.api_question.answer(), API_TARGET);
            assert_eq!(q.cdn_question.answer(), CDN_TARGET);
            assert!(q.api_question.accepts(&API_TARGET.to_string()));
            assert!(q.cdn_question.accepts(&format!("  {}  ", CDN_TARGET)));
            assert!(!q.api_question.accepts("999"));
        }
    }

    #[test]
    fn unshift_decodes_tag() {
        assert_eq!(tag().len(), 7);
        assert_eq!(client_name().ends_with("Music"), true);
    }
}
