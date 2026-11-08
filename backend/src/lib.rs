pub mod admission;
pub mod embedded;
pub mod gdrive_proxy;
pub mod protocol;
pub mod rtc;
pub mod runtime;
pub mod state;
mod status_page;
pub mod ws_handler;

use axum::{
    extract::{DefaultBodyLimit, Path, State},
    http::StatusCode,
    routing::{get, post},
    Json, Router,
};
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
        .route("/", get(status_page::page))
        .route("/status/check.js", get(status_page::script))
        .route("/status/logo.png", get(status_page::logo))
        .route("/status/onest.woff2", get(status_page::font))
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
            "/api/rooms/{room_id}/leave",
            post(room_departure).layer(DefaultBodyLimit::max(1024)),
        )
        .route(
            "/api/gdrive/stream/{file_id}",
            get(gdrive_proxy::gdrive_stream_handler),
        )
        .layer(cors)
        .layer(TraceLayer::new_for_http())
        .with_state(state)
}

async fn room_departure(
    State(state): State<SharedState>,
    Path(room_id): Path<String>,
    Json(departure): Json<protocol::RoomDeparture>,
) -> StatusCode {
    state::leave_room(
        &state,
        &room_id,
        &departure.room_session_id,
        &departure.session_id,
        &departure.resume_token,
    );
    // Do not expose whether a room, session or capability exists.
    StatusCode::NO_CONTENT
}
