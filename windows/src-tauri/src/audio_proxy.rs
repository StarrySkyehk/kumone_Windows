//! Loopback HTTP streaming proxy for third-party audio streams.
//! Lets WebView2 `<audio>` play `http://` and header-sensitive CDNs reliably by
//! stripping `Origin`/`Referer`, forwarding `Range` for seeking, and returning CORS headers.

use kumone_core::{
    audio_probe::{build_audio_client, choose_user_agent, decode_url, encode_url, is_http_url, new_proxy_token},
    reqwest::{
        header::{ACCEPT_RANGES, CONTENT_LENGTH, CONTENT_RANGE, CONTENT_TYPE, RANGE, USER_AGENT},
        Client,
    },
};
use std::sync::Arc;
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};

pub struct AudioProxyState {
    base_url: String,
}

impl AudioProxyState {
    pub async fn start() -> Result<Self, String> {
        let listener = TcpListener::bind("127.0.0.1:0")
            .await
            .map_err(|e| format!("无法启动本地音频代理: {e}"))?;
        let port = listener
            .local_addr()
            .map_err(|e| format!("读取音频代理端口失败: {e}"))?
            .port();
        let token = Arc::new(new_proxy_token());
        let client = build_audio_client(None)?;
        let base_url = format!("http://127.0.0.1:{port}/stream/{}", token);

        tauri::async_runtime::spawn(async move {
            loop {
                let Ok((socket, _)) = listener.accept().await else {
                    break;
                };
                let client = client.clone();
                let token = token.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = handle_connection(socket, client, &token).await;
                });
            }
        });

        Ok(Self { base_url })
    }

    pub fn wrap_url(&self, raw_url: &str) -> Result<String, String> {
        let trimmed = raw_url.trim();
        if !is_http_url(trimmed) {
            return Err("仅支持 http/https 音频链接".to_string());
        }
        Ok(format!("{}?url={}", self.base_url, encode_url(trimmed)))
    }
}

async fn write_simple_response(
    socket: &mut TcpStream,
    status: u16,
    reason: &str,
    body: &str,
) -> std::io::Result<()> {
    let resp = format!(
        "HTTP/1.1 {status} {reason}\r\n\
         Content-Type: text/plain; charset=utf-8\r\n\
         Content-Length: {}\r\n\
         Access-Control-Allow-Origin: *\r\n\
         Access-Control-Allow-Headers: Range\r\n\
         Access-Control-Expose-Headers: Content-Range, Content-Length, Accept-Ranges\r\n\
         Connection: close\r\n\r\n{body}",
        body.len()
    );
    socket.write_all(resp.as_bytes()).await
}

fn extract_query_param<'a>(query: &'a str, key: &str) -> Option<&'a str> {
    for pair in query.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            if k == key {
                return Some(v);
            }
        }
    }
    None
}

async fn send_upstream(client: &Client, url: &str, is_head: bool, range: Option<&str>) -> Result<kumone_core::reqwest::Response, String> {
    let make_req = |target: &str| {
        let mut req = if is_head {
            client.head(target)
        } else {
            client.get(target)
        };
        req = req.header(USER_AGENT, choose_user_agent(target));
        if let Some(r) = range {
            req = req.header(RANGE, r);
        }
        req
    };

    match tokio::time::timeout(Duration::from_secs(15), make_req(url).send()).await {
        Ok(Ok(resp)) => Ok(resp),
        Err(_) => Err("音频代理连接超时".to_string()),
        Ok(Err(err)) => {
            if !err.is_timeout() && url.starts_with("https://") {
                let http_url = format!("http://{}", &url["https://".len()..]);
                return match tokio::time::timeout(Duration::from_secs(15), make_req(&http_url).send()).await {
                    Ok(Ok(resp)) => Ok(resp),
                    Err(_) => Err("音频代理连接超时".to_string()),
                    Ok(Err(e)) => Err(format!("音频代理请求失败: {e}")),
                };
            }
            Err(format!("音频代理请求失败: {err}"))
        }
    }
}

async fn handle_connection(
    mut socket: TcpStream,
    client: Client,
    expected_token: &str,
) -> std::io::Result<()> {
    let mut buf = Vec::with_capacity(2048);
    let mut tmp = [0u8; 2048];
    let header_end = loop {
        match tokio::time::timeout(Duration::from_secs(10), socket.read(&mut tmp)).await {
            Ok(Ok(0)) => return Ok(()),
            Ok(Ok(n)) => {
                buf.extend_from_slice(&tmp[..n]);
                if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
                    break pos;
                }
                if buf.len() > 16 * 1024 {
                    return write_simple_response(&mut socket, 431, "Header Too Large", "Header too large").await;
                }
            }
            _ => return Ok(()),
        }
    };

    let header_text = String::from_utf8_lossy(&buf[..header_end]);
    let mut lines = header_text.split("\r\n");
    let Some(request_line) = lines.next() else {
        return Ok(());
    };
    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or("");
    let raw_target = parts.next().unwrap_or("");

    if method == "OPTIONS" {
        return write_simple_response(&mut socket, 204, "No Content", "").await;
    }
    let is_head = method == "HEAD";
    if method != "GET" && !is_head {
        return write_simple_response(&mut socket, 405, "Method Not Allowed", "Method not allowed").await;
    }

    let (path, query) = raw_target.split_once('?').unwrap_or((raw_target, ""));
    let expected_prefix = format!("/stream/{expected_token}");
    if path != expected_prefix {
        return write_simple_response(&mut socket, 403, "Forbidden", "Forbidden").await;
    }

    let Some(encoded_url) = extract_query_param(query, "url") else {
        return write_simple_response(&mut socket, 400, "Bad Request", "Missing url").await;
    };
    let Some(target_url) = decode_url(encoded_url).filter(|u| is_http_url(u)) else {
        return write_simple_response(&mut socket, 400, "Bad Request", "Invalid url").await;
    };

    let mut range_header: Option<String> = None;
    for line in lines {
        if let Some((name, val)) = line.split_once(':') {
            if name.trim().eq_ignore_ascii_case("range") {
                range_header = Some(val.trim().to_string());
            }
        }
    }

    let mut resp = match send_upstream(&client, &target_url, is_head, range_header.as_deref()).await {
        Ok(r) => r,
        Err(msg) => {
            return write_simple_response(&mut socket, 502, "Bad Gateway", &msg).await;
        }
    };

    let status = resp.status();
    let code = status.as_u16();
    let reason = status.canonical_reason().unwrap_or("OK");
    let mut out_headers = format!(
        "HTTP/1.1 {code} {reason}\r\n\
         Access-Control-Allow-Origin: *\r\n\
         Access-Control-Allow-Headers: Range\r\n\
         Access-Control-Expose-Headers: Content-Range, Content-Length, Accept-Ranges\r\n\
         Cache-Control: no-store\r\n\
         Connection: close\r\n"
    );

    if let Some(ct) = resp.headers().get(CONTENT_TYPE).and_then(|v| v.to_str().ok()) {
        out_headers.push_str(&format!("Content-Type: {ct}\r\n"));
    }
    if let Some(cl) = resp.headers().get(CONTENT_LENGTH).and_then(|v| v.to_str().ok()) {
        out_headers.push_str(&format!("Content-Length: {cl}\r\n"));
    }
    if let Some(cr) = resp.headers().get(CONTENT_RANGE).and_then(|v| v.to_str().ok()) {
        out_headers.push_str(&format!("Content-Range: {cr}\r\n"));
    }
    let accept_ranges = resp
        .headers()
        .get(ACCEPT_RANGES)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("bytes");
    out_headers.push_str(&format!("Accept-Ranges: {accept_ranges}\r\n\r\n"));

    socket.write_all(out_headers.as_bytes()).await?;
    if is_head {
        return Ok(());
    }

    while let Ok(Some(chunk)) = resp.chunk().await {
        if socket.write_all(&chunk).await.is_err() {
            break;
        }
    }
    let _ = socket.flush().await;
    Ok(())
}
