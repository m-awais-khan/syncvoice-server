use axum::{
    body::Body,
    extract::{Path, State},
    http::{header, HeaderMap, StatusCode},
    response::Response,
};

use crate::state::SharedState;

pub async fn gdrive_stream_handler(
    Path(file_id): Path<String>,
    State(state): State<SharedState>,
    headers: HeaderMap,
) -> Result<Response, StatusCode> {
    if !state.drive_enabled {
        return Err(StatusCode::NOT_FOUND);
    }
    if file_id.is_empty()
        || file_id.len() > 256
        || !file_id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
    {
        return Err(StatusCode::BAD_REQUEST);
    }
    let range_header = headers.get(header::RANGE).cloned();

    let upstream_url = if let Some(ref base_url) = state.gdrive_base_url {
        format!("{}/{}", base_url.trim_end_matches('/'), file_id)
    } else if let Some(ref api_key) = state.gdrive_api_key {
        format!(
            "https://www.googleapis.com/drive/v3/files/{}?alt=media&acknowledgeAbuse=true&key={}",
            file_id, api_key
        )
    } else {
        format!(
            "https://drive.usercontent.google.com/download?id={}&export=download&confirm=t",
            file_id
        )
    };

    let mut req = state
        .http_client
        .get(&upstream_url)
        .header(reqwest::header::ACCEPT_ENCODING, "identity");
    if let Some(range) = range_header {
        req = req.header(reqwest::header::RANGE, range);
    }

    let upstream_resp = tokio::time::timeout(std::time::Duration::from_secs(15), req.send()).await
        .map_err(|_| StatusCode::GATEWAY_TIMEOUT)?.map_err(|e| {
        // Avoid logging request URLs that can contain a configured API key.
        tracing::error!(file_id = %file_id, timeout = e.is_timeout(), "Failed to fetch upstream Google Drive stream");
        StatusCode::BAD_GATEWAY
    })?;

    let upstream_status = upstream_resp.status();
    let upstream_headers = upstream_resp.headers().clone();
    if upstream_status.is_success()
        && upstream_headers
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .is_some_and(|v| v.starts_with("text/html"))
    {
        // Drive can return a login/confirmation page with200 instead of media.
        return Err(StatusCode::BAD_GATEWAY);
    }
    let byte_stream = upstream_resp.bytes_stream();
    let body = Body::from_stream(byte_stream);

    let mut builder = Response::builder().status(upstream_status.as_u16());

    if let Some(ct) = upstream_headers.get(reqwest::header::CONTENT_TYPE) {
        if let Ok(v) = ct.to_str() {
            builder = builder.header(header::CONTENT_TYPE, v);
        }
    }
    if let Some(cl) = upstream_headers.get(reqwest::header::CONTENT_LENGTH) {
        if let Ok(v) = cl.to_str() {
            builder = builder.header(header::CONTENT_LENGTH, v);
        }
    }
    if let Some(cr) = upstream_headers.get(reqwest::header::CONTENT_RANGE) {
        if let Ok(v) = cr.to_str() {
            builder = builder.header(header::CONTENT_RANGE, v);
        }
    }
    if let Some(value) = upstream_headers.get(reqwest::header::ACCEPT_RANGES) {
        builder = builder.header(header::ACCEPT_RANGES, value);
    } else if upstream_status == reqwest::StatusCode::PARTIAL_CONTENT {
        builder = builder.header(header::ACCEPT_RANGES, "bytes");
    }
    builder = builder.header(header::CACHE_CONTROL, "no-store");

    builder
        .body(body)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)
}
