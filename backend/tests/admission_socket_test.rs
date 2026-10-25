use backend::embedded::EmbeddedBroker;
use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use tokio::time::{timeout, Duration};
use tokio_tungstenite::{connect_async, tungstenite::Message, MaybeTlsStream, WebSocketStream};
type Socket = WebSocketStream<MaybeTlsStream<tokio::net::TcpStream>>;
async fn send(socket: &mut Socket, value: Value) {
    socket.send(Message::Text(value.to_string())).await.unwrap();
}
async fn receive(socket: &mut Socket, kind: &str) -> Value {
    timeout(Duration::from_secs(3), async {
        loop {
            match socket.next().await.unwrap().unwrap() {
                Message::Text(text) => {
                    let value: Value = serde_json::from_str(&text).unwrap();
                    if value["type"] == kind {
                        return value;
                    }
                }
                Message::Close(close) => panic!("unexpected close {close:?}"),
                _ => {}
            }
        }
    })
    .await
    .unwrap()
}
async fn connect(broker: &EmbeddedBroker, room: &str, peer: &str, entry: Value) -> Socket {
    let (mut socket, _) = connect_async(format!(
        "{}/ws/{room}?intent=enter&peer_id={peer}&nickname={peer}",
        broker.endpoint().ws_url
    ))
    .await
    .unwrap();
    send(&mut socket, entry).await;
    socket
}
async fn closed(socket: &mut Socket) -> String {
    timeout(Duration::from_secs(3), async {
        loop {
            if let Some(Ok(Message::Close(Some(close)))) = socket.next().await {
                return close.reason.to_string();
            }
        }
    })
    .await
    .unwrap()
}
#[tokio::test]
async fn private_socket_sees_only_pending_until_admin_approval_and_no_secrets_leak() {
    let broker = EmbeddedBroker::start().await.unwrap();
    let mut owner = connect(
        &broker,
        "private",
        "owner",
        json!({"type":"ROOM_ENTER","intent":"create","private":true,"approval_required":true}),
    )
    .await;
    let welcome = receive(&mut owner, "ROOM_WELCOME").await;
    let secret = welcome["resume_token"].as_str().unwrap();
    let invite = welcome["invite"].as_str().unwrap();
    let mut duplicate = connect(
        &broker,
        "private",
        "duplicate",
        json!({"type":"ROOM_ENTER","intent":"create"}),
    )
    .await;
    assert!(
        receive(&mut duplicate, "ADMISSION_REJECTED").await["message"]
            .as_str()
            .unwrap()
            .contains("already running")
    );
    assert!(closed(&mut duplicate).await.contains("already running"));
    let mut guest = connect(
        &broker,
        "private",
        "guest",
        json!({"type":"ROOM_ENTER","intent":"join","request_access":true,"invite":invite}),
    )
    .await;
    let pending = receive(&mut guest, "ADMISSION_PENDING").await;
    assert!(!pending.to_string().contains(secret));
    assert!(!pending.to_string().contains(invite));
    assert!(pending.get("peers").is_none());
    assert!(timeout(Duration::from_millis(80), guest.next())
        .await
        .is_err());
    send(&mut owner,json!({"type":"ROOM_ADMIN","command":{"action":"decide","request_id":pending["request_id"],"approve":true}})).await;
    let granted = receive(&mut guest, "ROOM_WELCOME").await;
    assert!(granted.get("invite").is_none());
    assert_ne!(granted["resume_token"], welcome["resume_token"]);
    let policy = receive(&mut guest, "ROOM_POLICY").await;
    assert!(!policy.to_string().contains(secret));
    assert!(!policy.to_string().contains(invite));
    send(
        &mut guest,
        json!({"type":"ROOM_ADMIN","command":{"action":"revoke_invite"}}),
    )
    .await;
    assert!(receive(&mut guest, "ROOM_ERROR").await["message"]
        .as_str()
        .unwrap()
        .contains("admin"));
    send(&mut owner,json!({"type":"ROOM_ADMIN","command":{"action":"kick","peer_id":"guest","session_id":granted["session_id"]}})).await;
    assert!(receive(&mut guest, "ADMISSION_REJECTED").await["message"]
        .as_str()
        .unwrap()
        .contains("membership ended"));
    assert!(closed(&mut guest).await.contains("membership ended"));
    let mut replay=connect(&broker,"private","replay",json!({"type":"ROOM_ENTER","intent":"join","resume_token":granted["resume_token"],"room_session_id":granted["room_session_id"]})).await;
    assert!(closed(&mut replay).await.contains("removed"));
    broker.shutdown().await;
}

#[tokio::test]
async fn fallback_chat_permissions_and_policy_revision_are_enforced_on_server() {
    let broker = EmbeddedBroker::start().await.unwrap();
    let mut owner = connect(
        &broker,
        "public",
        "owner",
        json!({"type":"ROOM_ENTER","intent":"create"}),
    )
    .await;
    receive(&mut owner, "ROOM_WELCOME").await;
    let mut guest = connect(
        &broker,
        "public",
        "guest",
        json!({"type":"ROOM_ENTER","intent":"join"}),
    )
    .await;
    let welcome = receive(&mut guest, "ROOM_WELCOME").await;
    let envelope = |revision: u64, id: &str| json!({"type":"FALLBACK_SYNC_PACKET","target_peer_ids":["owner"],"payload":{"version":1,"id":id,"roomSessionId":welcome["room_session_id"],"senderSessionId":welcome["session_id"],"policyRevision":revision,"packet":{"type":"CHAT_MSG","text":id}}});
    let revision = welcome["policy"]["revision"].as_u64().unwrap();
    send(&mut guest, envelope(revision, "allowed")).await;
    assert_eq!(
        receive(&mut owner, "FALLBACK_SYNC_PACKET").await["payload"]["id"],
        "allowed"
    );
    // Independent rapid edits must not restore the other's stale permission.
    send(&mut owner,json!({"type":"ROOM_ADMIN","command":{"action":"permissions","peer_id":"guest","session_id":welcome["session_id"],"talk":false}})).await;
    send(&mut owner,json!({"type":"ROOM_ADMIN","command":{"action":"permissions","peer_id":"guest","session_id":welcome["session_id"],"chat":false}})).await;
    let policy = loop {
        let p = receive(&mut guest, "ROOM_POLICY").await;
        if p["policy"]["revision"].as_u64().unwrap() > revision + 1 {
            break p;
        }
    };
    let permissions = policy["policy"]["members"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["peer_id"] == "guest")
        .unwrap();
    assert_eq!(permissions["talk"], false);
    assert_eq!(permissions["chat"], false);
    send(
        &mut guest,
        envelope(policy["policy"]["revision"].as_u64().unwrap(), "blocked"),
    )
    .await;
    send(
        &mut guest,
        json!({"type":"WEBRTC_OFFER","target_peer_id":"owner","sdp":"channel still allowed"}),
    )
    .await;
    // The ordered recipient stream reaches the sentinel offer without forwarding
    // the earlier chat. Signaling remains available for playback data channels.
    loop {
        let Some(Ok(Message::Text(text))) =
            timeout(Duration::from_secs(3), owner.next()).await.unwrap()
        else {
            continue;
        };
        let value: Value = serde_json::from_str(&text).unwrap();
        assert_ne!(value["type"], "FALLBACK_SYNC_PACKET");
        if value["type"] == "WEBRTC_OFFER" {
            break;
        }
    }
    broker.shutdown().await;
}
