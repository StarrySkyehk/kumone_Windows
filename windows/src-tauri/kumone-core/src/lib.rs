pub mod api;
pub mod client;
pub mod crypto;
pub mod storage;
pub mod unblock;
pub mod updater;
pub mod upstream;

use client::MusicClient;
use std::sync::Arc;
use upstream::UpstreamStore;

pub struct KumoneCore {
    pub app_dir: std::path::PathBuf,
    pub upstream: Arc<UpstreamStore>,
    pub client: Arc<MusicClient>,
}

impl KumoneCore {
    pub fn new(app_dir: std::path::PathBuf) -> Self {
        let _ = std::fs::create_dir_all(&app_dir);
        let upstream = Arc::new(UpstreamStore::new(app_dir.clone()));
        let client = Arc::new(MusicClient::new(app_dir.clone(), upstream.clone()));
        Self {
            app_dir,
            upstream,
            client,
        }
    }
}
