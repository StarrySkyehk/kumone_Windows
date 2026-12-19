//! Windows SMTC (System Media Transport Controls) integration via `souvlaki`.

#[cfg(windows)]
pub mod smtc {
    use raw_window_handle::{HasWindowHandle, RawWindowHandle};
    use souvlaki::{MediaControlEvent, MediaControls, MediaMetadata, MediaPlayback, PlatformConfig};
    use std::sync::Mutex;
    use std::time::Duration;
    use tauri::{AppHandle, Emitter, WebviewWindow};

    pub struct MediaState(pub Mutex<Option<MediaControls>>);

    pub fn init(app: &AppHandle, window: &WebviewWindow) -> Option<MediaControls> {
        let handle = window.window_handle().ok()?;
        let hwnd = match handle.as_raw() {
            RawWindowHandle::Win32(h) => Some(h.hwnd.get() as *mut std::ffi::c_void),
            _ => None,
        };
        let config = PlatformConfig {
            dbus_name: "kumone",
            display_name: "Kumone",
            hwnd,
        };
        let mut controls = MediaControls::new(config).ok()?;
        let app_handle = app.clone();
        controls
            .attach(move |event: MediaControlEvent| {
                let action = match event {
                    MediaControlEvent::Play => "play",
                    MediaControlEvent::Pause => "pause",
                    MediaControlEvent::Toggle => "toggle",
                    MediaControlEvent::Next => "next",
                    MediaControlEvent::Previous => "prev",
                    MediaControlEvent::Stop => "pause",
                    _ => return,
                };
                let _ = app_handle.emit("kumone://media-control", action);
            })
            .ok()?;
        Some(controls)
    }

    pub fn update_metadata(
        controls: &mut MediaControls,
        title: &str,
        artist: &str,
        album: &str,
        cover_url: Option<&str>,
        duration_secs: f64,
    ) {
        let duration = if duration_secs > 0.0 {
            Some(Duration::from_secs_f64(duration_secs))
        } else {
            None
        };
        let _ = controls.set_metadata(MediaMetadata {
            title: Some(title),
            artist: Some(artist),
            album: Some(album),
            cover_url,
            duration,
        });
    }

    pub fn update_playback(controls: &mut MediaControls, playing: bool, progress_secs: f64) {
        let progress = Some(souvlaki::MediaPosition(Duration::from_secs_f64(
            progress_secs.max(0.0),
        )));
        let pb = if playing {
            MediaPlayback::Playing { progress }
        } else {
            MediaPlayback::Paused { progress }
        };
        let _ = controls.set_playback(pb);
    }
}
