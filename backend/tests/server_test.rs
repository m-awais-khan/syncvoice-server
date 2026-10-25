use backend::{
    create_router,
    embedded::EmbeddedBroker,
    rtc::RtcConfig,
    runtime::BrokerConfig,
    state::{AppState, PeerLease},
};
use futures_util::{SinkExt, StreamExt};
use std::sync::Arc;
use tokio_tungstenite::{connect_async, tungstenite::Message};

const ICE: &str = r#"[{"urls":["stun:relay.example.com:3478","turns:relay.example.com:443?transport=tcp"],"username":"temporary-user","credential":"test-only-password"}]"#;

#[test]
fn relay_configuration_is_bounded_and_does_not_echo_secrets_in_errors() {
    let relay = RtcConfig::parse(Some(ICE), "relay").unwrap().unwrap();
    assert_eq!(relay.ice_transport_policy, "relay");
    assert_eq!(
        relay.ice_servers[0].username.as_deref(),
        Some("temporary-user")
    );
    for json in [
        "not JSON secret",
        "[]",
        r#"[{"urls":["https://bad.example"]}]"#,
        r#"[{"urls":["turn:relay.example.com"]}]"#,
        r#"[{"urls":["stun:relay.example.com"],"apiKey":"do-not-leak"}]"#,
    ] {
        let error = RtcConfig::parse(Some(json), "all").unwrap_err().to_string();
        assert!(!error.contains("do-not-leak"));
        assert!(!error.contains("not JSON secret"));
    }
    assert!(RtcConfig::parse(None, "relay").is_err());
    assert!(RtcConfig::parse(Some(r#"[{"urls":["stun:relay.example.com"]}]"#), "relay").is_err());
    assert!(RtcConfig::parse(None, "all").unwrap().is_none());
}

#[tokio::test]
async fn server_port_is_fixed_and_does_not_steal_or_fall_back() {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let config = BrokerConfig::parse("server", Some(&port.to_string()), None).unwrap();
    assert!(config.bind_address().ip().is_unspecified());
    assert!(EmbeddedBroker::start_with(config).await.is_err());
    assert_eq!(listener.local_addr().unwrap().port(), port);
    assert!(BrokerConfig::parse("server", Some("0"), None).is_err());
    assert_eq!(
        BrokerConfig::parse("server", None, None).unwrap().port,
        10000
    );
}

#[test]
fn global_admission_cap_releases_capacity_when_the_room_is_dropped() {
    let mut state = AppState::new(None);
    state.connection_slots = Arc::new(tokio::sync::Semaphore::new(1));
    let state = Arc::new(state);
    let lease = PeerLease::join(state.clone(), "first".into(), "a".into(), "Alice".into()).unwrap();
    assert!(PeerLease::join(state.clone(), "second".into(), "b".into(), "Bob".into()).is_err());
    drop(lease);
    assert!(state.rooms.is_empty());
    assert!(PeerLease::join(state, "second".into(), "b".into(), "Bob".into()).is_ok());
}

#[tokio::test]
async fn joined_clients_receive_relay_settings_and_local_only_server_rejects_drive() {
    let mut state = AppState::new(None);
    state.drive_enabled = false;
    state.rtc_config = RtcConfig::parse(Some(ICE), "all").unwrap();
    let state = Arc::new(state);
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    let app = create_router(state.clone());
    let server = tokio::spawn(async move {
        axum::serve(listener, app).await.unwrap();
    });
    let (mut socket, _) = connect_async(format!(
        "ws://{address}/ws/public-local?intent=create&nickname=Alice"
    ))
    .await
    .unwrap();
    let welcome = socket.next().await.unwrap().unwrap().into_text().unwrap();
    let welcome: serde_json::Value = serde_json::from_str(&welcome).unwrap();
    assert_eq!(welcome["drive_enabled"], false);
    assert_eq!(
        welcome["rtc_config"]["iceServers"][0]["urls"][1],
        "turns:relay.example.com:443?transport=tcp"
    );
    socket
        .send(Message::Text(
            r#"{"type":"SET_MEDIA_SOURCE","source_mode":"gdrive","gdrive_file_id":"deferred"}"#
                .into(),
        ))
        .await
        .unwrap();
    // A ping/pong fences the earlier input, avoiding a timing-based assertion.
    socket.send(Message::Ping(vec![1])).await.unwrap();
    while !matches!(socket.next().await.unwrap().unwrap(), Message::Pong(_)) {}
    assert_eq!(
        state
            .rooms
            .get("public-local")
            .unwrap()
            .media
            .read()
            .source_mode,
        "local"
    );
    let response = reqwest::get(format!("http://{address}/api/gdrive/stream/deferred"))
        .await
        .unwrap();
    assert_eq!(response.status(), 404);
    socket.close(None).await.unwrap();
    drop(socket);
    for _ in 0..100 {
        if state.rooms.is_empty() {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(10)).await;
    }
    assert!(state.rooms.is_empty());
    server.abort();
    let _ = server.await;
}
