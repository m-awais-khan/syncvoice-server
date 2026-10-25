pub mod admission;
pub mod embedded;
pub mod gdrive_proxy;
pub mod protocol;
pub mod rtc;
pub mod runtime;
pub mod state;
pub mod ws_handler;

use axum::{routing::get, Router};
use std::sync::Arc;
use tower_http::cors::{Any, CorsLayer};
use tower_http::trace::TraceLayer;

use crate::state::{AppState, SharedState};

pub fn create_state(gdrive_api_key: Option<String>) -> SharedState {
    Arc::new(AppState::new(gdrive_api_key))
}

pub fn create_router(state: SharedState) -> Router {
    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods(Any)
        .allow_headers(Any)
        .expose_headers([
            axum::http::header::CONTENT_RANGE,
            axum::http::header::CONTENT_LENGTH,
            axum::http::header::ACCEPT_RANGES,
        ]);

    Router::new()
        .route(
            "/api/runtime",
            get(
                |axum::extract::State(state): axum::extract::State<SharedState>| async move {
                    (
                        [(axum::http::header::CACHE_CONTROL, "no-store")],
                        axum::Json(state.identity.clone()),
                    )
                },
            ),
        )
        .route("/ws/{room_id}", get(ws_handler::ws_handler))
        .route(
            "/api/gdrive/stream/{file_id}",
            get(gdrive_proxy::gdrive_stream_handler),
        )
        .layer(cors)
        .layer(TraceLayer::new_for_http())
        .with_state(state)
}
