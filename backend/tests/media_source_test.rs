use backend::embedded::EmbeddedBroker;
use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use tokio_tungstenite::{connect_async, tungstenite::Message};
type Socket =
    tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>>;
async fn receive(socket: &mut Socket, kind: &str) -> Value {
    tokio::time::timeout(std::time::Duration::from_secs(2), async {
        loop {
            if let Some(Ok(Message::Text(text))) = socket.next().await {
                let value: Value = serde_json::from_str(&text).unwrap();
                if value["type"] == kind {
                    return value;
                }
            }
        }
    })
    .await
    .unwrap()
}
async fn send(socket: &mut Socket, value: Value) {
    socket.send(Message::Text(value.to_string())).await.unwrap();
}
#[tokio::test]
async fn source_transitions_clear_obsolete_fingerprints_for_existing_and_late_peers() {
    let broker = EmbeddedBroker::start().await.unwrap();
    let url = format!("{}/ws/media-source", broker.endpoint().ws_url);
    let (mut a, _) = connect_async(format!("{url}?intent=create")).await.unwrap();
    let wa = receive(&mut a, "ROOM_WELCOME").await;
    let (mut b, _) = connect_async(&url).await.unwrap();
    let wb = receive(&mut b, "ROOM_WELCOME").await;
    let meta = json!({"type":"UPDATE_FILE_META","file_hash":"sample","file_name":"file.mp4","file_size":123,"duration":10.0});
    send(&mut a, meta.clone()).await;
    receive(&mut a, "PEER_FILE_META_UPDATED").await;
    send(&mut b, meta).await;
    receive(&mut a, "PEER_FILE_META_UPDATED").await;
    send(
        &mut a,
        json!({"type":"SET_MEDIA_SOURCE","source_mode":"local","gdrive_file_id":null}),
    )
    .await;
    receive(&mut a, "MEDIA_SOURCE_UPDATED").await;
    {
        let state = broker.state();
        let room = state.rooms.get("media-source").unwrap();
        assert!(room
            .peers
            .get(wa["peer_id"].as_str().unwrap())
            .unwrap()
            .file_hash
            .is_none());
        assert_eq!(
            room.peers
                .get(wb["peer_id"].as_str().unwrap())
                .unwrap()
                .file_hash
                .as_deref(),
            Some("sample")
        );
    }
    send(
        &mut a,
        json!({"type":"SET_MEDIA_SOURCE","source_mode":"gdrive","gdrive_file_id":"id"}),
    )
    .await;
    receive(&mut a, "MEDIA_SOURCE_UPDATED").await;
    let (mut late, _) = connect_async(&url).await.unwrap();
    let welcome = receive(&mut late, "ROOM_WELCOME").await;
    assert_eq!(welcome["media"]["source_mode"], "gdrive");
    assert!(welcome["peers"]
        .as_array()
        .unwrap()
        .iter()
        .all(|peer| peer.get("file_hash").is_none_or(Value::is_null)));
    broker.shutdown().await;
}
