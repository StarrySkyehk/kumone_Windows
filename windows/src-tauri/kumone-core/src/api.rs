//! Typed API surface mirroring `MusicAPI.swift`, `MusicAPI+Comments.swift`, and `MusicAPI+Podcasts.swift`.

use crate::client::{MusicApiError, MusicClient};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::time::Duration;

pub async fn eapi_checked(client: &MusicClient, path: &str, payload: Value) -> Result<Value, MusicApiError> {
    let val = client.eapi(path, payload, None, true).await?;
    MusicClient::check_business_code(&val)?;
    Ok(val)
}

pub async fn qr_key(client: &MusicClient) -> Result<Value, MusicApiError> {
    let val = eapi_checked(client, "/login/qrcode/unikey", json!({ "type": 3 })).await?;
    let unikey = val
        .get("unikey")
        .and_then(|v| v.as_str())
        .ok_or_else(|| MusicApiError::Decoding("missing unikey".to_string()))?;
    let url = client
        .upstream
        .web_url(&format!("/login?codekey={unikey}"))
        .ok_or(MusicApiError::NotConfigured)?;
    Ok(json!({ "unikey": unikey, "url": url }))
}

pub async fn qr_check(client: &MusicClient, unikey: &str) -> Result<Value, MusicApiError> {
    // Do NOT fail business code: 800 expired, 801 waiting, 802 scanned, 803 success.
    client
        .eapi(
            "/login/qrcode/client/login",
            json!({ "key": unikey, "type": 3 }),
            None,
            true,
        )
        .await
}

pub async fn send_sms_code(
    client: &MusicClient,
    phone: &str,
    country_code: &str,
) -> Result<Value, MusicApiError> {
    let val = client
        .api(
            "/sms/captcha/sent",
            &[
                ("ctcode", country_code),
                ("cellphone", phone),
                ("secrete", "music_middleuser_pclogin"),
            ],
        )
        .await?;
    MusicClient::check_business_code(&val)?;
    Ok(val)
}

pub async fn login_cellphone(
    client: &MusicClient,
    phone: &str,
    captcha: &str,
    country_code: &str,
) -> Result<Value, MusicApiError> {
    let val = client
        .api(
            "/w/login/cellphone",
            &[
                ("type", "1"),
                ("https", "true"),
                ("phone", phone),
                ("countrycode", country_code),
                ("captcha", captcha),
                ("remember", "true"),
            ],
        )
        .await?;
    MusicClient::check_business_code(&val)?;
    if !client.is_logged_in() {
        return Err(MusicApiError::Business {
            code: -1,
            message: "登录失败，请重试".to_string(),
        });
    }
    Ok(val)
}

pub async fn login_with_cookie(client: &MusicClient, header: &str) -> Result<Value, MusicApiError> {
    let mut auth = HashMap::new();
    for part in header.split(';') {
        let mut iter = part.splitn(2, '=');
        let name = iter.next().unwrap_or("").trim();
        if name != "MUSIC_U" && name != "__csrf" {
            continue;
        }
        let val = iter
            .next()
            .ok_or_else(|| MusicApiError::Business {
                code: 400,
                message: "请输入有效的 Cookie，包含非空的 MUSIC_U".to_string(),
            })?
            .trim();
        if val.is_empty() || auth.contains_key(name) {
            return Err(MusicApiError::Business {
                code: 400,
                message: "请输入有效的 Cookie，包含非空的 MUSIC_U，可选 __csrf".to_string(),
            });
        }
        auth.insert(name.to_string(), val.to_string());
    }
    if !auth.contains_key("MUSIC_U") {
        return Err(MusicApiError::Business {
            code: 400,
            message: "Cookie 中缺少 MUSIC_U".to_string(),
        });
    }

    let candidate = MusicClient::ephemeral(client.upstream.clone());
    candidate.replace_authentication(auth)?;
    let acc = eapi_checked(&candidate, "/nuser/account/get", json!({})).await?;
    let profile = acc.get("profile").filter(|p| !p.is_null()).cloned().ok_or_else(|| {
        MusicApiError::Business {
            code: 401,
            message: "Cookie 登录验证失败，请检查 Cookie 是否有效".to_string(),
        }
    })?;
    let user_id = profile.get("userId").and_then(|v| v.as_i64()).unwrap_or(0);
    if user_id <= 0 {
        return Err(MusicApiError::Business {
            code: 401,
            message: "Cookie 登录验证失败，请检查 Cookie 是否有效".to_string(),
        });
    }
    client.replace_authentication(candidate.authentication_cookies())?;
    Ok(json!({ "code": 200, "profile": profile }))
}

pub async fn logout(client: &MusicClient) -> Result<Value, MusicApiError> {
    let cookies = client.authentication_cookies();
    client.clear_auth_cookies();
    let detached = MusicClient::ephemeral(client.upstream.clone());
    detached.set_cookies(cookies, false);
    let _ = detached.eapi("/logout", json!({}), None, false).await;
    Ok(json!({ "code": 200 }))
}

pub async fn refresh_login(client: &MusicClient) -> Result<Value, MusicApiError> {
    client
        .eapi("/login/token/refresh", json!({}), None, true)
        .await
}

pub async fn user_account(client: &MusicClient) -> Result<Value, MusicApiError> {
    if !client.is_logged_in() {
        return Ok(json!({ "code": 200, "profile": null, "loggedIn": false }));
    }
    let val = eapi_checked(client, "/nuser/account/get", json!({})).await?;
    Ok(json!({
        "code": 200,
        "profile": val.get("profile").cloned().unwrap_or(Value::Null),
        "loggedIn": val.get("profile").map(|p| !p.is_null()).unwrap_or(false)
    }))
}

pub async fn song_url_retrying(
    client: &MusicClient,
    ids: &[i64],
    level: &str,
) -> Result<Value, MusicApiError> {
    let ids_str = format!(
        "[{}]",
        ids.iter()
            .map(|i| i.to_string())
            .collect::<Vec<_>>()
            .join(",")
    );
    let mut payload = json!({
        "ids": ids_str,
        "level": level,
        "encodeType": "flac"
    });
    if level == "sky" {
        payload["immerseType"] = json!("c51");
    }
    match eapi_checked(client, "/song/enhance/player/url/v1", payload.clone()).await {
        Ok(v) => Ok(v),
        Err(MusicApiError::Transport(_)) => {
            tokio::time::sleep(Duration::from_millis(400)).await;
            eapi_checked(client, "/song/enhance/player/url/v1", payload).await
        }
        Err(e) => Err(e),
    }
}

pub async fn lyric(client: &MusicClient, id: i64) -> Result<Value, MusicApiError> {
    if let Ok(v1) = eapi_checked(
        client,
        "/song/lyric/v1",
        json!({
            "id": id, "cp": false,
            "lv": 0, "kv": 0, "tv": 0, "rv": 0, "yv": 0, "ytv": 0, "yrv": 0
        }),
    )
    .await
    {
        let has_lrc = v1
            .pointer("/lrc/lyric")
            .and_then(|v| v.as_str())
            .map(|s| !s.is_empty())
            .unwrap_or(false);
        let has_yrc = v1
            .pointer("/yrc/lyric")
            .and_then(|v| v.as_str())
            .map(|s| !s.is_empty())
            .unwrap_or(false);
        if has_lrc || has_yrc {
            return Ok(v1);
        }
    }
    eapi_checked(
        client,
        "/song/lyric",
        json!({ "id": id, "lv": -1, "kv": -1, "tv": -1, "rv": -1 }),
    )
    .await
}

pub async fn scrobble_start(client: &MusicClient, track_id: i64, source_id: i64) {
    let logs = json!([{
        "action": "startplay",
        "json": {
            "id": track_id,
            "type": "song",
            "mainsite": "1",
            "mainsiteWeb": "1",
            "content": format!("id={source_id}")
        }
    }])
    .to_string();
    let mut ov = HashMap::new();
    ov.insert("os".to_string(), "osx".to_string());
    let _ = client
        .eapi("/feedback/weblog", json!({ "logs": logs }), Some(ov), true)
        .await;
}

pub async fn scrobble_finish(client: &MusicClient, track_id: i64, source_id: i64, seconds: i64) {
    let logs = json!([{
        "action": "play",
        "json": {
            "download": 0,
            "end": "playend",
            "id": track_id,
            "sourceId": source_id.to_string(),
            "time": seconds,
            "type": "song",
            "wifi": 0,
            "source": "list",
            "mainsite": "1",
            "mainsiteWeb": "1",
            "content": format!("id={source_id}")
        }
    }])
    .to_string();
    let mut ov = HashMap::new();
    ov.insert("os".to_string(), "osx".to_string());
    let _ = client
        .eapi("/feedback/weblog", json!({ "logs": logs }), Some(ov), true)
        .await;
}

pub async fn playlist_tracks(
    client: &MusicClient,
    op: &str,
    playlist_id: i64,
    track_ids: &[i64],
) -> Result<Value, MusicApiError> {
    let ids = format!(
        "[{}]",
        track_ids
            .iter()
            .map(|i| i.to_string())
            .collect::<Vec<_>>()
            .join(",")
    );
    let val = client
        .eapi(
            "/playlist/manipulate/tracks",
            json!({ "op": op, "pid": playlist_id, "trackIds": ids, "imme": "true" }),
            None,
            true,
        )
        .await?;
    if val.get("code").and_then(|c| c.as_i64()) == Some(512) && op == "add" {
        let doubled = format!(
            "[{}]",
            track_ids
                .iter()
                .chain(track_ids.iter())
                .map(|i| i.to_string())
                .collect::<Vec<_>>()
                .join(",")
        );
        return eapi_checked(
            client,
            "/playlist/manipulate/tracks",
            json!({ "op": op, "pid": playlist_id, "trackIds": doubled, "imme": "true" }),
        )
        .await;
    }
    MusicClient::check_business_code(&val)?;
    Ok(val)
}

pub async fn subscribe_artist(
    client: &MusicClient,
    id: i64,
    subscribe: bool,
) -> Result<Value, MusicApiError> {
    let path = if subscribe {
        "/artist/sub"
    } else {
        "/artist/unsub"
    };
    let id_s = id.to_string();
    let ids_s = format!("[{id}]");
    let val = client
        .api(path, &[("artistId", &id_s), ("artistIds", &ids_s)])
        .await?;
    MusicClient::check_business_code(&val)?;
    Ok(val)
}

pub async fn song_details(client: &MusicClient, ids: &[i64]) -> Result<Value, MusicApiError> {
    if ids.is_empty() {
        return Ok(json!({ "code": 200, "songs": [], "privileges": [] }));
    }
    // Batch into chunks of 500 to avoid oversized requests on huge playlists.
    let mut all_songs = Vec::new();
    let mut all_privs = Vec::new();
    for chunk in ids.chunks(500) {
        let c = format!(
            "[{}]",
            chunk
                .iter()
                .map(|id| format!("{{\"id\":{id}}}"))
                .collect::<Vec<_>>()
                .join(",")
        );
        let val = eapi_checked(client, "/v3/song/detail", json!({ "c": c })).await?;
        if let Some(arr) = val.get("songs").and_then(|v| v.as_array()) {
            all_songs.extend(arr.iter().cloned());
        }
        if let Some(arr) = val.get("privileges").and_then(|v| v.as_array()) {
            all_privs.extend(arr.iter().cloned());
        }
    }
    Ok(json!({ "code": 200, "songs": all_songs, "privileges": all_privs }))
}
