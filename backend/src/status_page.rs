use axum::{
    http::header::{CACHE_CONTROL, CONTENT_TYPE, X_CONTENT_TYPE_OPTIONS},
    response::{Html, IntoResponse},
};

pub async fn page() -> impl IntoResponse {
    (
        [
            (CACHE_CONTROL, "no-store"),
            (X_CONTENT_TYPE_OPTIONS, "nosniff"),
        ],
        Html(include_str!("../assets/status.html")),
    )
}

pub async fn script() -> impl IntoResponse {
    (
        [
            (CONTENT_TYPE, "text/javascript; charset=utf-8"),
            (CACHE_CONTROL, "no-store"),
            (X_CONTENT_TYPE_OPTIONS, "nosniff"),
        ],
        include_str!("../assets/status.js"),
    )
}

pub async fn logo() -> impl IntoResponse {
    (
        [(CONTENT_TYPE, "image/png")],
        include_bytes!("../assets/syncvoice-logo.png").as_slice(),
    )
}

pub async fn font() -> impl IntoResponse {
    (
        [(CONTENT_TYPE, "font/woff2")],
        include_bytes!("../assets/onest-latin.woff2").as_slice(),
    )
}
