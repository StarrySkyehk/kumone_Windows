mod audio_proxy;
mod media;

use kumone_core::{
    api,
    audio_probe::{self, ProbeResult},
    custom_sources::{self, CustomHttpRequest, CustomHttpResponse, CustomSourceRecord, LookupSongMatch},
    downloader::{self, DownloadResult},
    storage,
    unblock::{self, ResolvedAudioSource, UnblockTrackQuery},
    updater::{self, UpdateCheckResult},
    upstream::{self, UpstreamQuestionsPayload, UpstreamStatus},
    KumoneCore,
};
use serde_json::{json, Value};
use std::sync::Arc;
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, LogicalPosition, Manager, State, WindowEvent,
};

struct AppState {
    core: Arc<KumoneCore>,
}

// ---------------------------------------------------------------------------
// Upstream first-launch configuration
// ---------------------------------------------------------------------------

#[tauri::command]
fn upstream_status(state: State<'_, AppState>) -> UpstreamStatus {
    state.core.upstream.status()
}

#[tauri::command]
fn upstream_questions() -> UpstreamQuestionsPayload {
    upstream::draw_questions()
}

#[tauri::command]
fn upstream_configure(
    state: State<'_, AppState>,
    api: i64,
    cdn: i64,
) -> Result<UpstreamStatus, String> {
    let hosts = state.core.upstream.configure(api, cdn)?;
    Ok(UpstreamStatus {
        configured: true,
        hosts: Some(hosts),
    })
}

#[tauri::command]
fn upstream_reset(state: State<'_, AppState>) {
    state.core.upstream.reset();
    state.core.client.clear_auth_cookies();
}

// ---------------------------------------------------------------------------
// Auth & Account
// ---------------------------------------------------------------------------

#[tauri::command]
async fn auth_qr_key(state: State<'_, AppState>) -> Result<Value, String> {
    api::qr_key(&state.core.client)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn auth_qr_check(state: State<'_, AppState>, unikey: String) -> Result<Value, String> {
    api::qr_check(&state.core.client, &unikey)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn auth_send_sms(
    state: State<'_, AppState>,
    phone: String,
    country_code: String,
) -> Result<Value, String> {
    api::send_sms_code(&state.core.client, &phone, &country_code)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn auth_login_phone(
    state: State<'_, AppState>,
    phone: String,
    captcha: String,
    country_code: String,
) -> Result<Value, String> {
    api::login_cellphone(&state.core.client, &phone, &captcha, &country_code)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn auth_login_cookie(state: State<'_, AppState>, cookie: String) -> Result<Value, String> {
    api::login_with_cookie(&state.core.client, &cookie)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn auth_logout(state: State<'_, AppState>) -> Result<Value, String> {
    api::logout(&state.core.client)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn auth_refresh(state: State<'_, AppState>) -> Result<Value, String> {
    api::refresh_login(&state.core.client)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn auth_account(state: State<'_, AppState>) -> Result<Value, String> {
    api::user_account(&state.core.client)
        .await
        .map_err(|e| e.to_string())
}

// ---------------------------------------------------------------------------
// Generic eapi / api + specialized endpoints
// ---------------------------------------------------------------------------

#[tauri::command]
async fn eapi_call(
    state: State<'_, AppState>,
    path: String,
    payload: Value,
) -> Result<Value, String> {
    api::eapi_checked(&state.core.client, &path, payload)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn song_details(state: State<'_, AppState>, ids: Vec<i64>) -> Result<Value, String> {
    api::song_details(&state.core.client, &ids)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn song_url(
    state: State<'_, AppState>,
    ids: Vec<i64>,
    level: String,
) -> Result<Value, String> {
    api::song_url_retrying(&state.core.client, &ids, &level)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn song_lyric(state: State<'_, AppState>, id: i64) -> Result<Value, String> {
    api::lyric(&state.core.client, id)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn playlist_tracks(
    state: State<'_, AppState>,
    op: String,
    playlist_id: i64,
    track_ids: Vec<i64>,
) -> Result<Value, String> {
    api::playlist_tracks(&state.core.client, &op, playlist_id, &track_ids)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn subscribe_artist(
    state: State<'_, AppState>,
    id: i64,
    subscribe: bool,
) -> Result<Value, String> {
    api::subscribe_artist(&state.core.client, id, subscribe)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn scrobble_start(
    state: State<'_, AppState>,
    track_id: i64,
    source_id: i64,
) -> Result<(), String> {
    api::scrobble_start(&state.core.client, track_id, source_id).await;
    Ok(())
}

#[tauri::command]
async fn scrobble_finish(
    state: State<'_, AppState>,
    track_id: i64,
    source_id: i64,
    seconds: i64,
) -> Result<(), String> {
    api::scrobble_finish(&state.core.client, track_id, source_id, seconds).await;
    Ok(())
}

#[tauri::command]
async fn resolve_unblock(
    track: UnblockTrackQuery,
    order: Vec<String>,
) -> Option<ResolvedAudioSource> {
    unblock::resolve_unblock(&track, &order).await
}

#[tauri::command]
async fn probe_audio_url(url: String, timeout_ms: Option<u64>) -> Result<ProbeResult, String> {
    Ok(audio_probe::probe_audio_url(&url, timeout_ms.unwrap_or(4_000)).await)
}

#[tauri::command]
fn proxy_audio_url(app: AppHandle, url: String) -> Result<String, String> {
    let proxy = app
        .try_state::<audio_proxy::AudioProxyState>()
        .ok_or_else(|| "本地音频代理未启动".to_string())?;
    proxy.wrap_url(&url)
}

#[tauri::command]
fn get_download_dir(state: State<'_, AppState>, custom_dir: Option<String>) -> Result<String, String> {
    Ok(downloader::resolve_base_dir(&state.core.app_dir, custom_dir.as_deref())
        .to_string_lossy()
        .to_string())
}

#[tauri::command]
fn validate_download_dir(path: String) -> Result<String, String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("路径不能为空".to_string());
    }
    let dir = std::path::PathBuf::from(trimmed);
    std::fs::create_dir_all(&dir).map_err(|e| format!("无法创建或访问该目录: {e}"))?;
    Ok(dir.to_string_lossy().to_string())
}

#[tauri::command]
fn open_download_dir(
    app: AppHandle,
    state: State<'_, AppState>,
    subfolder: Option<String>,
    custom_dir: Option<String>,
) -> Result<String, String> {
    let base = downloader::resolve_base_dir(&state.core.app_dir, custom_dir.as_deref());
    let target = downloader::resolve_target_dir(&base, subfolder.as_deref());
    std::fs::create_dir_all(&target).map_err(|e| format!("无法创建下载目录: {e}"))?;
    let path_str = target.to_string_lossy().to_string();
    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .open_path(&path_str, None::<&str>)
        .map_err(|e| format!("无法打开目录: {e}"))?;
    Ok(path_str)
}

#[tauri::command]
fn reveal_downloaded_file(app: AppHandle, path: String) -> Result<bool, String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Ok(false);
    }
    let file_path = std::path::PathBuf::from(trimmed);
    if !file_path.exists() {
        return Ok(false);
    }

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let sanitized = trimmed.replace('"', "");
        if std::process::Command::new("explorer.exe")
            .raw_arg(format!("/select,\"{sanitized}\""))
            .spawn()
            .is_ok()
        {
            return Ok(true);
        }
    }

    let open_target = file_path
        .parent()
        .unwrap_or(&file_path)
        .to_string_lossy()
        .to_string();
    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .open_path(&open_target, None::<&str>)
        .map_err(|e| format!("无法打开文件位置: {e}"))?;
    Ok(true)
}

#[tauri::command]
async fn pick_download_dir(initial_dir: Option<String>) -> Result<Option<String>, String> {
    #[cfg(windows)]
    {
        let init = initial_dir.unwrap_or_default();
        return tokio::task::spawn_blocking(move || {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            let script = r#"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
$dlg = New-Object System.Windows.Forms.FolderBrowserDialog
$dlg.Description = '选择 Kumone 音乐下载目录'
$dlg.ShowNewFolderButton = $true
if ($env:KUMONE_INIT_DIR -and (Test-Path -LiteralPath $env:KUMONE_INIT_DIR)) {
    $dlg.SelectedPath = $env:KUMONE_INIT_DIR
}
$result = $dlg.ShowDialog()
if ($result -eq [System.Windows.Forms.DialogResult]::OK -and $dlg.SelectedPath) {
    Write-Output $dlg.SelectedPath
}
"#;
            let output = std::process::Command::new("powershell.exe")
                .args(["-NoProfile", "-NonInteractive", "-STA", "-Command", script])
                .env("KUMONE_INIT_DIR", init)
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("无法打开文件夹选择器: {e}"))?;
            if !output.status.success() {
                return Err("打开文件夹选择器失败".to_string());
            }
            let selected = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if selected.is_empty() {
                Ok(None)
            } else {
                Ok(Some(selected))
            }
        })
        .await
        .map_err(|e| e.to_string())?;
    }

    #[cfg(not(windows))]
    {
        let _ = initial_dir;
        Err("文件夹选择器仅在 Windows 桌面端可用".to_string())
    }
}

#[tauri::command]
async fn download_audio_file(
    state: State<'_, AppState>,
    url: String,
    file_stem: String,
    subfolder: Option<String>,
    custom_dir: Option<String>,
) -> Result<DownloadResult, String> {
    let base = downloader::resolve_base_dir(&state.core.app_dir, custom_dir.as_deref());
    downloader::download_audio_file(&url, &base, subfolder.as_deref(), &file_stem).await
}

// ---------------------------------------------------------------------------
// LX Music custom audio sources
// ---------------------------------------------------------------------------

#[tauri::command]
fn custom_sources_list(state: State<'_, AppState>) -> Vec<CustomSourceRecord> {
    state.core.custom_sources.list()
}

#[tauri::command]
fn custom_source_get_script(state: State<'_, AppState>, id: String) -> Result<String, String> {
    state.core.custom_sources.get_script(&id)
}

#[tauri::command]
fn custom_source_import_text(
    state: State<'_, AppState>,
    script: String,
    origin_url: Option<String>,
    fallback_name: Option<String>,
) -> Result<CustomSourceRecord, String> {
    state
        .core
        .custom_sources
        .import_text(&script, origin_url, fallback_name.as_deref())
}

#[tauri::command]
async fn custom_source_import_url(
    state: State<'_, AppState>,
    url: String,
) -> Result<CustomSourceRecord, String> {
    state.core.custom_sources.import_url(&url).await
}

#[tauri::command]
fn custom_source_set_enabled(
    state: State<'_, AppState>,
    id: String,
    enabled: bool,
) -> Result<(), String> {
    state.core.custom_sources.set_enabled(&id, enabled)
}

#[tauri::command]
fn custom_source_remove(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.core.custom_sources.remove(&id)
}

#[tauri::command]
async fn custom_source_http(req: CustomHttpRequest) -> Result<CustomHttpResponse, String> {
    custom_sources::proxy_http(req).await
}

#[tauri::command]
async fn custom_source_lookup(
    source: String,
    track: UnblockTrackQuery,
) -> Option<LookupSongMatch> {
    custom_sources::lookup_song(&source, &track).await
}

#[tauri::command]
fn build_share_url(state: State<'_, AppState>, kind: String, id: i64) -> Option<String> {
    let path = match kind.as_str() {
        "song" => format!("/#/song?id={id}"),
        "playlist" => format!("/#/playlist?id={id}"),
        "album" => format!("/#/album?id={id}"),
        "artist" => format!("/#/artist?id={id}"),
        "radio" => format!("/#/djradio?id={id}"),
        _ => return None,
    };
    state.core.upstream.web_url(&path)
}

// ---------------------------------------------------------------------------
// Storage, settings, session, updater
// ---------------------------------------------------------------------------

#[tauri::command]
fn load_json_store(state: State<'_, AppState>, name: String) -> Option<Value> {
    let safe = match name.as_str() {
        "settings" | "session" | "lyrics_window" | "downloads" => name,
        _ => return None,
    };
    storage::load_json(&state.core.app_dir.join(format!("{safe}.json")))
}

#[tauri::command]
fn save_json_store(
    state: State<'_, AppState>,
    name: String,
    value: Value,
) -> Result<(), String> {
    let safe = match name.as_str() {
        "settings" | "session" | "lyrics_window" | "downloads" => name,
        _ => return Err("invalid store name".to_string()),
    };
    storage::save_json(&state.core.app_dir.join(format!("{safe}.json")), &value)
}

#[tauri::command]
fn get_storage_info(state: State<'_, AppState>) -> storage::StorageInfo {
    storage::storage_info(&state.core.app_dir)
}

#[tauri::command]
fn clear_app_cache(state: State<'_, AppState>) -> Result<u64, String> {
    storage::clear_cache(&state.core.app_dir)
}

#[tauri::command]
async fn check_updates() -> Result<UpdateCheckResult, String> {
    updater::check_for_updates().await
}

// ---------------------------------------------------------------------------
// Desktop lyrics window & cross-window state sync
// ---------------------------------------------------------------------------

#[tauri::command]
fn set_desktop_lyrics_visible(app: AppHandle, visible: bool) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("desktop_lyrics") {
        if visible {
            // Restore saved position if any.
            if let Some(state) = app.try_state::<AppState>() {
                if let Some(pos) =
                    storage::load_json(&state.core.app_dir.join("lyrics_window.json"))
                {
                    if let (Some(x), Some(y)) = (
                        pos.get("x").and_then(|v| v.as_f64()),
                        pos.get("y").and_then(|v| v.as_f64()),
                    ) {
                        let _ = win.set_position(LogicalPosition::new(x, y));
                    }
                }
            }
            win.show().map_err(|e| e.to_string())?;
        } else {
            win.hide().map_err(|e| e.to_string())?;
        }
    }
    let _ = app.emit("kumone://desktop-lyrics-visibility", visible);
    Ok(())
}

#[tauri::command]
fn set_desktop_lyrics_locked(app: AppHandle, locked: bool) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("desktop_lyrics") {
        win.set_ignore_cursor_events(locked)
            .map_err(|e| e.to_string())?;
    }
    let _ = app.emit("kumone://desktop-lyrics-locked", locked);
    Ok(())
}

#[tauri::command]
fn center_desktop_lyrics(app: AppHandle) -> Result<(), String> {
    let Some(win) = app.get_webview_window("desktop_lyrics") else {
        return Err("桌面歌词窗口未创建".to_string());
    };
    let monitor = win
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| {
            app.get_webview_window("main")
                .and_then(|mw| mw.current_monitor().ok().flatten())
        })
        .or_else(|| win.primary_monitor().ok().flatten())
        .ok_or_else(|| "无法获取显示器信息".to_string())?;

    let area = monitor.work_area();
    let win_size = win.outer_size().map_err(|e| e.to_string())?;
    let scale = monitor.scale_factor();
    let margin_bottom = (16.0 * scale).round() as i32;

    let mut x = area.position.x + ((area.size.width as i32 - win_size.width as i32) / 2);
    let mut y = area.position.y + area.size.height as i32 - win_size.height as i32 - margin_bottom;
    if x < area.position.x {
        x = area.position.x;
    }
    if y < area.position.y {
        y = area.position.y;
    }

    win.set_position(tauri::PhysicalPosition::new(x, y))
        .map_err(|e| e.to_string())?;

    if let Some(state) = app.try_state::<AppState>() {
        let win_scale = win.scale_factor().unwrap_or(scale);
        let lx = x as f64 / win_scale;
        let ly = y as f64 / win_scale;
        let _ = storage::save_json(
            &state.core.app_dir.join("lyrics_window.json"),
            &json!({ "x": lx, "y": ly }),
        );
    }

    Ok(())
}

#[tauri::command]
fn sync_desktop_lyrics(app: AppHandle, payload: Value) {
    let _ = app.emit_to("desktop_lyrics", "kumone://lyrics-state", payload);
}

#[tauri::command]
fn lyrics_window_command(app: AppHandle, action: String) {
    let _ = app.emit_to("main", "kumone://lyrics-command", action);
}

// ---------------------------------------------------------------------------
// Media Transport Controls (Windows SMTC)
// ---------------------------------------------------------------------------

#[tauri::command]
fn update_media_metadata(
    app: AppHandle,
    title: String,
    artist: String,
    album: String,
    cover_url: Option<String>,
    duration_secs: f64,
) {
    #[cfg(windows)]
    if let Some(media_state) = app.try_state::<media::smtc::MediaState>() {
        if let Ok(mut guard) = media_state.0.lock() {
            if let Some(controls) = guard.as_mut() {
                media::smtc::update_metadata(
                    controls,
                    &title,
                    &artist,
                    &album,
                    cover_url.as_deref(),
                    duration_secs,
                );
            }
        }
    }
    let _ = (app, title, artist, album, cover_url, duration_secs);
}

#[tauri::command]
fn update_media_playback(app: AppHandle, playing: bool, progress_secs: f64) {
    #[cfg(windows)]
    if let Some(media_state) = app.try_state::<media::smtc::MediaState>() {
        if let Ok(mut guard) = media_state.0.lock() {
            if let Some(controls) = guard.as_mut() {
                media::smtc::update_playback(controls, playing, progress_secs);
            }
        }
    }
    let _ = (app, playing, progress_secs);
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

#[tauri::command]
fn get_app_version() -> Value {
    json!({
        "version": updater::CURRENT_VERSION,
        "platform": std::env::consts::OS,
        "arch": std::env::consts::ARCH
    })
}

fn setup_tray(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let show = MenuItem::with_id(app, "show", "显示主窗口", true, None::<&str>)?;
    let toggle = MenuItem::with_id(app, "toggle", "播放 / 暂停", true, None::<&str>)?;
    let next = MenuItem::with_id(app, "next", "下一首", true, None::<&str>)?;
    let prev = MenuItem::with_id(app, "prev", "上一首", true, None::<&str>)?;
    let lyrics = MenuItem::with_id(app, "lyrics", "显示 / 隐藏桌面歌词", true, None::<&str>)?;
    let unlock = MenuItem::with_id(app, "unlock_lyrics", "解锁桌面歌词", true, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "退出 Kumone", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[&show, &sep1, &toggle, &prev, &next, &lyrics, &unlock, &sep2, &quit],
    )?;

    let mut builder = TrayIconBuilder::new()
        .menu(&menu)
        .tooltip("Kumone — 雲の音")
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.show();
                    let _ = win.unminimize();
                    let _ = win.set_focus();
                }
            }
            "toggle" | "next" | "prev" => {
                let _ = app.emit("kumone://media-control", event.id.as_ref());
            }
            "lyrics" => {
                if let Some(win) = app.get_webview_window("desktop_lyrics") {
                    let vis = win.is_visible().unwrap_or(false);
                    if vis {
                        let _ = win.hide();
                    } else {
                        let _ = win.show();
                    }
                    let _ = app.emit("kumone://desktop-lyrics-visibility", !vis);
                }
            }
            "unlock_lyrics" => {
                if let Some(win) = app.get_webview_window("desktop_lyrics") {
                    let _ = win.set_ignore_cursor_events(false);
                }
                let _ = app.emit("kumone://desktop-lyrics-locked", false);
            }
            "quit" => {
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.show();
                    let _ = win.unminimize();
                    let _ = win.set_focus();
                }
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app_dir = storage::default_app_dir();
    let core = Arc::new(KumoneCore::new(app_dir));

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(AppState { core })
        .setup(|app| {
            let _ = setup_tray(app.handle());

            match tauri::async_runtime::block_on(audio_proxy::AudioProxyState::start()) {
                Ok(proxy) => {
                    app.manage(proxy);
                }
                Err(e) => {
                    eprintln!("audio proxy init failed: {e}");
                }
            }

            #[cfg(windows)]
            if let Some(main_win) = app.get_webview_window("main") {
                // Apply subtle Windows 11 Mica/Acrylic vibrancy when supported.
                let _ = window_vibrancy::apply_mica(&main_win, None);
                let controls = media::smtc::init(app.handle(), &main_win);
                app.manage(media::smtc::MediaState(std::sync::Mutex::new(controls)));
            }

            // Persist desktop lyrics position on move.
            if let Some(lyrics_win) = app.get_webview_window("desktop_lyrics") {
                let app_handle = app.handle().clone();
                let lw = lyrics_win.clone();
                lyrics_win.on_window_event(move |event| {
                    if let WindowEvent::Moved(pos) = event {
                        if let Some(state) = app_handle.try_state::<AppState>() {
                            let scale = lw.scale_factor().unwrap_or(1.0);
                            let lx = pos.x as f64 / scale;
                            let ly = pos.y as f64 / scale;
                            let _ = storage::save_json(
                                &state.core.app_dir.join("lyrics_window.json"),
                                &json!({ "x": lx, "y": ly }),
                            );
                        }
                    }
                });
            }

            // Minimize to tray instead of quitting when clicking close on main window
            // (configurable from frontend via quit_app or tray menu).
            if let Some(main_win) = app.get_webview_window("main") {
                let mw = main_win.clone();
                main_win.on_window_event(move |event| {
                    if let WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        let _ = mw.hide();
                    }
                });
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            upstream_status,
            upstream_questions,
            upstream_configure,
            upstream_reset,
            auth_qr_key,
            auth_qr_check,
            auth_send_sms,
            auth_login_phone,
            auth_login_cookie,
            auth_logout,
            auth_refresh,
            auth_account,
            eapi_call,
            song_details,
            song_url,
            song_lyric,
            playlist_tracks,
            subscribe_artist,
            scrobble_start,
            scrobble_finish,
            resolve_unblock,
            probe_audio_url,
            proxy_audio_url,
            get_download_dir,
            validate_download_dir,
            pick_download_dir,
            open_download_dir,
            reveal_downloaded_file,
            download_audio_file,
            custom_sources_list,
            custom_source_get_script,
            custom_source_import_text,
            custom_source_import_url,
            custom_source_set_enabled,
            custom_source_remove,
            custom_source_http,
            custom_source_lookup,
            build_share_url,
            load_json_store,
            save_json_store,
            get_storage_info,
            clear_app_cache,
            check_updates,
            set_desktop_lyrics_visible,
            set_desktop_lyrics_locked,
            center_desktop_lyrics,
            sync_desktop_lyrics,
            lyrics_window_command,
            update_media_metadata,
            update_media_playback,
            quit_app,
            get_app_version,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Kumone");
}
