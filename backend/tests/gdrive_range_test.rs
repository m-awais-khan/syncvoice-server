use axum::{
    body::Body,
    extract::Path,
    http::{header, HeaderMap, StatusCode},
    response::Response,
    routing::get,
    Router,
};
use backend::{create_router, state::AppState};
use std::sync::Arc;
use tokio::net::TcpListener;

// Mock upstream server simulating Google Drive
async fn mock_gdrive_upstream_handler(
    Path(_file_id): Path<String>,
    headers: HeaderMap,
) -> Response {
    // Generate 1000 bytes of deterministic mock video data
    let total_size: usize = 1000;
    let full_content: Vec<u8> = (0..total_size).map(|i| (i % 256) as u8).collect();

    if let Some(range_header) = headers.get(header::RANGE) {
        if let Ok(range_str) = range_header.to_str() {
            if let Some(bytes_part) = range_str.strip_prefix("bytes=") {
                let parts: Vec<&str> = bytes_part.split('-').collect();
                let start: usize = parts[0].parse().unwrap_or(0);
                let end: usize = if parts.len() > 1 && !parts[1].is_empty() {
                    parts[1].parse().unwrap_or(total_size - 1)
                } else {
                    total_size - 1
                };

                let end = end.min(total_size - 1);
                if start <= end && start < total_size {
                    let slice = full_content[start..=end].to_vec();
                    let content_len = slice.len();
                    let content_range = format!("bytes {}-{}/{}", start, end, total_size);

                    return Response::builder()
                        .status(StatusCode::PARTIAL_CONTENT)
                        .header(header::CONTENT_TYPE, "video/mp4")
                        .header(header::CONTENT_LENGTH, content_len.to_string())
                        .header(header::CONTENT_RANGE, content_range)
                        .header(header::ACCEPT_RANGES, "bytes")
                        .body(Body::from(slice))
                        .unwrap();
                }
            }
        }
    }

    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "video/mp4")
        .header(header::CONTENT_LENGTH, total_size.to_string())
        .header(header::ACCEPT_RANGES, "bytes")
        .body(Body::from(full_content))
        .unwrap()
}

#[tokio::test]
async fn test_gdrive_proxy_range_and_cors() {
    // 1. Spawn local mock upstream Google Drive server
    let upstream_listener = TcpListener::bind("127.0.0.1:0")
        .await
        .expect("Failed to bind upstream listener");
    let upstream_addr = upstream_listener.local_addr().unwrap();

    let upstream_app = Router::new().route("/{file_id}", get(mock_gdrive_upstream_handler));
    tokio::spawn(async move {
        axum::serve(upstream_listener, upstream_app).await.unwrap();
    });

    let mock_upstream_url = format!("http://{}", upstream_addr);

    // 2. Spawn SyncVoice backend with proxy directed to mock upstream
    let backend_listener = TcpListener::bind("127.0.0.1:0")
        .await
        .expect("Failed to bind backend listener");
    let backend_addr = backend_listener.local_addr().unwrap();

    let state = Arc::new(AppState::new(None).with_upstream(Some(mock_upstream_url)));
    let backend_app = create_router(state);

    tokio::spawn(async move {
        axum::serve(backend_listener, backend_app).await.unwrap();
    });

    let client = reqwest::Client::new();
    let stream_endpoint = format!("http://{}/api/gdrive/stream/mock-episode-42", backend_addr);

    // 3. Test Full Content (HTTP 200) without Range header
    let full_res = client
        .get(&stream_endpoint)
        .header("Origin", "http://localhost:5173")
        .send()
        .await
        .expect("Failed to send full GET request");

    assert_eq!(full_res.status(), reqwest::StatusCode::OK);
    assert_eq!(
        full_res
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .unwrap()
            .to_str()
            .unwrap(),
        "video/mp4"
    );
    assert_eq!(
        full_res
            .headers()
            .get(reqwest::header::CONTENT_LENGTH)
            .unwrap()
            .to_str()
            .unwrap(),
        "1000"
    );
    assert_eq!(
        full_res
            .headers()
            .get(reqwest::header::ACCEPT_RANGES)
            .unwrap()
            .to_str()
            .unwrap(),
        "bytes"
    );

    // Assert CORS headers are present
    assert_eq!(
        full_res
            .headers()
            .get(reqwest::header::ACCESS_CONTROL_ALLOW_ORIGIN)
            .unwrap()
            .to_str()
            .unwrap(),
        "*"
    );

    let full_bytes = full_res.bytes().await.unwrap();
    assert_eq!(full_bytes.len(), 1000);
    assert_eq!(full_bytes[0], 0);
    assert_eq!(full_bytes[255], 255);

    // 4. Test Byte-Range Forwarding (HTTP 206 Partial Content)
    let range_res = client
        .get(&stream_endpoint)
        .header("Range", "bytes=200-299")
        .header("Origin", "http://localhost:5173")
        .send()
        .await
        .expect("Failed to send Range request");

    assert_eq!(range_res.status(), reqwest::StatusCode::PARTIAL_CONTENT);
    assert_eq!(
        range_res
            .headers()
            .get(reqwest::header::CONTENT_RANGE)
            .unwrap()
            .to_str()
            .unwrap(),
        "bytes 200-299/1000"
    );
    assert_eq!(
        range_res
            .headers()
            .get(reqwest::header::CONTENT_LENGTH)
            .unwrap()
            .to_str()
            .unwrap(),
        "100"
    );
    assert_eq!(
        range_res
            .headers()
            .get(reqwest::header::ACCEPT_RANGES)
            .unwrap()
            .to_str()
            .unwrap(),
        "bytes"
    );
    assert_eq!(
        range_res
            .headers()
            .get(reqwest::header::ACCESS_CONTROL_ALLOW_ORIGIN)
            .unwrap()
            .to_str()
            .unwrap(),
        "*"
    );

    let range_bytes = range_res.bytes().await.unwrap();
    assert_eq!(range_bytes.len(), 100);
    assert_eq!(range_bytes[0], 200u8);
    assert_eq!(range_bytes[99], (299 % 256) as u8);
}
