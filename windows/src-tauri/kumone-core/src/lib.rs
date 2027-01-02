pub mod api;
pub mod audio_probe;
pub mod client;
pub mod crypto;
pub mod custom_sources;
pub mod downloader;
pub mod storage;
pub mod unblock;
pub mod updater;
pub mod upstream;

pub use reqwest;

use client::MusicClient;
use custom_sources::CustomSourceStore;
use std::sync::Arc;
use upstream::UpstreamStore;

pub struct KumoneCore {
    pub app_dir: std::path::PathBuf,
    pub upstream: Arc<UpstreamStore>,
    pub client: Arc<MusicClient>,
    pub custom_sources: Arc<CustomSourceStore>,
}

impl KumoneCore {
    pub fn new(app_dir: std::path::PathBuf) -> Self {
        let _ = std::fs::create_dir_all(&app_dir);
        let upstream = Arc::new(UpstreamStore::new(app_dir.clone()));
        let client = Arc::new(MusicClient::new(app_dir.clone(), upstream.clone()));
        let custom_sources = Arc::new(CustomSourceStore::new(app_dir.clone()));
        Self {
            app_dir,
            upstream,
            client,
            custom_sources,
        }
    }
}
