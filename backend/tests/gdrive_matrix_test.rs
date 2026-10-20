use axum::{
    body::{Body, Bytes},
    extract::{Path, State},
    http::{header, HeaderMap, StatusCode},
    response::Response,
    routing::get,
    Router,
};
use backend::{create_router, state::AppState};
use std::sync::{
    atomic::{AtomicBool, AtomicUsize, Ordering},
    Arc,
};
use tokio::net::TcpListener;
#[derive(Default)]
struct Probe {
    dropped: AtomicBool,
    chunks: AtomicUsize,
    requests: AtomicUsize,
}
struct Dropped(Arc<Probe>);
impl Drop for Dropped {
    fn drop(&mut self) {
        self.0.dropped.store(true, Ordering::SeqCst);
    }
}
async fn upstream(
    Path(id): Path<String>,
    State(probe): State<Arc<Probe>>,
    headers: HeaderMap,
) -> Response {
    probe.requests.fetch_add(1, Ordering::SeqCst);
    assert_eq!(headers.get(header::ACCEPT_ENCODING).unwrap(), "identity");
    if id == "html" {
        return Response::builder()
            .header(header::CONTENT_TYPE, "text/html")
            .body(Body::from("Please sign in"))
            .unwrap();
    }
    if id == "denied" {
        return Response::builder()
            .status(403)
            .header(header::CONTENT_TYPE, "text/plain")
            .body(Body::from("Denied"))
            .unwrap();
    }
    if id == "failure" {
        return Response::builder()
            .status(503)
            .body(Body::from("Unavailable"))
            .unwrap();
    }
    if id == "cancel" {
        let stream = futures_util::stream::unfold(Dropped(probe.clone()), |guard| async move {
            tokio::time::sleep(std::time::Duration::from_millis(10)).await;
            guard.0.chunks.fetch_add(1, Ordering::SeqCst);
            Some((
                Ok::<_, std::io::Error>(Bytes::from(vec![7; 64 * 1024])),
                guard,
            ))
        });
        return Response::builder()
            .header(header::CONTENT_TYPE, "video/mp4")
            .body(Body::from_stream(stream))
            .unwrap();
    }
    let bytes: Vec<u8> = (0..1000).map(|n| (n % 256) as u8).collect();
    let mut status = StatusCode::OK;
    let mut start = 0;
    let mut end = 999;
    if let Some(range) = headers.get(header::RANGE) {
        let range = range.to_str().unwrap().strip_prefix("bytes=").unwrap_or("");
        if let Some((first, last)) = range.split_once('-') {
            if first.is_empty() {
                start = 1000usize.saturating_sub(last.parse().unwrap_or(0));
            } else {
                start = first.parse().unwrap_or(1000);
                if !last.is_empty() {
                    end = last.parse().unwrap_or(0).min(999);
                }
            }
        } else {
            start = 1000;
        }
        if start > end {
            return Response::builder()
                .status(416)
                .header(header::CONTENT_RANGE, "bytes */1000")
                .body(Body::empty())
                .unwrap();
        }
        status = StatusCode::PARTIAL_CONTENT;
    }
    let mut response = Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, "video/mp4")
        .header(header::CONTENT_LENGTH, end - start + 1)
        .header(header::ACCEPT_RANGES, "bytes");
    if status == StatusCode::PARTIAL_CONTENT {
        response = response.header(header::CONTENT_RANGE, format!("bytes {start}-{end}/1000"));
    }
    response
        .body(Body::from(bytes[start..=end].to_vec()))
        .unwrap()
}
async fn serve(router: Router) -> (String, tokio::task::JoinHandle<()>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    let task = tokio::spawn(async move {
        axum::serve(listener, router).await.unwrap();
    });
    (url, task)
}
#[tokio::test]
async fn full_open_suffix_416_errors_and_cors_are_preserved() {
    let probe = Arc::new(Probe::default());
    let (up, upstream_task) = serve(
        Router::new()
            .route("/{id}", get(upstream))
            .with_state(probe.clone()),
    )
    .await;
    let state = Arc::new(AppState::new(None).with_upstream(Some(up)));
    let (base, broker_task) = serve(create_router(state)).await;
    let client = reqwest::Client::new();
    for (range, expected, content_range, length) in [
        (None, 200, None, 1000),
        (Some("bytes=200-299"), 206, Some("bytes 200-299/1000"), 100),
        (Some("bytes=900-"), 206, Some("bytes 900-999/1000"), 100),
        (Some("bytes=-100"), 206, Some("bytes 900-999/1000"), 100),
        (Some("bytes=1000-"), 416, Some("bytes */1000"), 0),
    ] {
        let mut request = client
            .get(format!("{base}/api/gdrive/stream/full"))
            .header(header::ORIGIN, "http://tauri.localhost");
        if let Some(range) = range {
            request = request.header(header::RANGE, range);
        }
        let response = request.send().await.unwrap();
        assert_eq!(response.status().as_u16(), expected);
        assert_eq!(response.headers()[header::ACCESS_CONTROL_ALLOW_ORIGIN], "*");
        assert!(response.headers()[header::ACCESS_CONTROL_EXPOSE_HEADERS]
            .to_str()
            .unwrap()
            .contains("content-range"));
        assert_eq!(
            response
                .headers()
                .get(header::CONTENT_RANGE)
                .map(|s| s.to_str().unwrap()),
            content_range
        );
        assert_eq!(response.bytes().await.unwrap().len(), length);
    }
    let head = client
        .head(format!("{base}/api/gdrive/stream/full"))
        .send()
        .await
        .unwrap();
    assert_eq!(head.headers()[header::CONTENT_LENGTH], "1000");
    assert_eq!(head.bytes().await.unwrap().len(), 0);
    for (id, code) in [
        ("html", 502),
        ("denied", 403),
        ("failure", 503),
        ("bad.id", 400),
    ] {
        let response = client
            .get(format!("{base}/api/gdrive/stream/{id}"))
            .send()
            .await
            .unwrap();
        assert_eq!(response.status().as_u16(), code);
    }
    upstream_task.abort();
    broker_task.abort();
}
#[tokio::test]
async fn dropping_a_streaming_client_cancels_upstream_without_collecting_the_body() {
    let probe = Arc::new(Probe::default());
    let (up, upstream_task) = serve(
        Router::new()
            .route("/{id}", get(upstream))
            .with_state(probe.clone()),
    )
    .await;
    let (base, broker_task) = serve(create_router(Arc::new(
        AppState::new(None).with_upstream(Some(up)),
    )))
    .await;
    let mut response = reqwest::get(format!("{base}/api/gdrive/stream/cancel"))
        .await
        .unwrap();
    assert!(!response.chunk().await.unwrap().unwrap().is_empty());
    drop(response);
    tokio::time::timeout(std::time::Duration::from_secs(3), async {
        while !probe.dropped.load(Ordering::SeqCst) {
            tokio::time::sleep(std::time::Duration::from_millis(10)).await;
        }
    })
    .await
    .unwrap();
    assert!(
        probe.chunks.load(Ordering::SeqCst) < 100,
        "Proxy kept consuming an abandoned stream"
    );
    upstream_task.abort();
    broker_task.abort();
}
#[tokio::test]
async fn unavailable_upstream_is_a_gateway_error() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let up = format!("http://{}", listener.local_addr().unwrap());
    drop(listener);
    let (base, task) = serve(create_router(Arc::new(
        AppState::new(None).with_upstream(Some(up)),
    )))
    .await;
    assert_eq!(
        reqwest::get(format!("{base}/api/gdrive/stream/id"))
            .await
            .unwrap()
            .status(),
        502
    );
    task.abort();
}
