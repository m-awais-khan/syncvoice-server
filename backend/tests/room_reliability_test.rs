use backend::{
    create_router, create_state,
    protocol::{ClientMessage, ServerMessage},
    state::{PeerLease, SharedState, DIRECT_QUEUE_CAPACITY},
};
use futures_util::{SinkExt, StreamExt};
use std::{sync::Arc, time::Duration};
use tokio::{
    net::{TcpListener, TcpStream},
    time::timeout,
};
use tokio_tungstenite::{connect_async, tungstenite::Message, MaybeTlsStream, WebSocketStream};

type Socket = WebSocketStream<MaybeTlsStream<TcpStream>>;
struct Server {
    base: String,
    state: SharedState,
    task: tokio::task::JoinHandle<()>,
}
impl Drop for Server {
    fn drop(&mut self) {
        self.task.abort();
    }
}
async fn server() -> Server {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("ws://{}", listener.local_addr().unwrap());
    let state = create_state(None);
    let app = create_router(state.clone());
    let task = tokio::spawn(async move {
        axum::serve(listener, app).await.unwrap();
    });
    Server { base, state, task }
}
async fn receive(socket: &mut Socket, predicate: impl Fn(&ServerMessage) -> bool) -> ServerMessage {
    timeout(Duration::from_secs(2), async {
        loop {
            if let Message::Text(text) = socket.next().await.unwrap().unwrap() {
                let message = serde_json::from_str(&text).unwrap();
                if predicate(&message) {
                    return message;
                }
            }
        }
    })
    .await
    .expect("expected message")
}
async fn join(server: &Server, peer_id: &str) -> (Socket, ServerMessage) {
    let intent = if server.state.rooms.contains_key("test") {
        "join"
    } else {
        "create"
    };
    let (mut socket, _) = connect_async(format!(
        "{}/ws/test?intent={intent}&peer_id={}",
        server.base, peer_id
    ))
    .await
    .unwrap();
    let welcome = receive(&mut socket, |message| {
        matches!(message, ServerMessage::RoomWelcome { .. })
    })
    .await;
    (socket, welcome)
}

#[tokio::test]
async fn targeted_fallback_does_not_echo_or_reach_other_peers_and_rejects_spoofed_session() {
    let server = server().await;
    let (mut alice, welcome) = join(&server, "alice").await;
    let (mut bob, _) = join(&server, "bob").await;
    let (mut carol, _) = join(&server, "carol").await;
    let ServerMessage::RoomWelcome {
        session_id,
        room_session_id,
        ..
    } = welcome
    else {
        unreachable!()
    };
    let envelope = serde_json::json!({ "version": 1, "id": "packet-1", "roomSessionId": room_session_id,
        "senderSessionId": session_id, "policyRevision":server.state.rooms.get("test").unwrap().access.read().revision, "packet": { "type": "CHAT_MSG", "text": "hello" } });
    let message = ClientMessage::FallbackSyncPacket {
        target_peer_ids: vec!["carol".into()],
        payload: envelope.clone(),
    };
    alice
        .send(Message::Text(serde_json::to_string(&message).unwrap()))
        .await
        .unwrap();
    let received = receive(&mut carol, |message| {
        matches!(message, ServerMessage::FallbackSyncPacket { .. })
    })
    .await;
    assert!(
        matches!(received, ServerMessage::FallbackSyncPacket { from_peer_id, payload } if from_peer_id == "alice" && payload == envelope)
    );
    assert!(timeout(
        Duration::from_millis(80),
        receive(&mut bob, |message| matches!(
            message,
            ServerMessage::FallbackSyncPacket { .. }
        ))
    )
    .await
    .is_err());
    assert!(timeout(
        Duration::from_millis(80),
        receive(&mut alice, |message| matches!(
            message,
            ServerMessage::FallbackSyncPacket { .. }
        ))
    )
    .await
    .is_err());
    let mut forged = envelope;
    forged["senderSessionId"] = "another-connection".into();
    alice
        .send(Message::Text(
            serde_json::to_string(&ClientMessage::FallbackSyncPacket {
                target_peer_ids: vec!["carol".into()],
                payload: forged,
            })
            .unwrap(),
        ))
        .await
        .unwrap();
    assert!(timeout(
        Duration::from_millis(80),
        receive(&mut carol, |message| matches!(
            message,
            ServerMessage::FallbackSyncPacket { .. }
        ))
    )
    .await
    .is_err());
}

#[tokio::test]
async fn duplicate_peer_cannot_replace_or_clean_up_the_original_connection() {
    let server = server().await;
    let (_original, _) = join(&server, "alice").await;
    let (mut duplicate, _) = connect_async(format!("{}/ws/test?peer_id=alice", server.base))
        .await
        .unwrap();
    let message = timeout(Duration::from_secs(2), duplicate.next())
        .await
        .unwrap()
        .unwrap()
        .unwrap();
    let Message::Text(text) = message else {
        panic!("Admission rejection data must precede close")
    };
    assert!(
        matches!(serde_json::from_str::<ServerMessage>(&text).unwrap(),ServerMessage::AdmissionRejected{message} if message.contains("already connected"))
    );
    let message = timeout(Duration::from_secs(2), duplicate.next())
        .await
        .unwrap()
        .unwrap()
        .unwrap();
    assert!(matches!(message, Message::Close(Some(frame)) if u16::from(frame.code) == 1008));
    drop(duplicate);
    let room = server.state.rooms.get("test").unwrap();
    assert_eq!(room.peers.len(), 1);
    assert!(room.peers.contains_key("alice"));
}

#[tokio::test]
async fn unicode_default_nickname_and_stable_host_handoff() {
    let server = server().await;
    let (first, welcome) = join(&server, "%F0%9F%98%80%F0%9F%98%80").await;
    assert!(
        matches!(welcome, ServerMessage::RoomWelcome { ref host_peer_id, .. } if host_peer_id == "😀😀")
    );
    let (mut second, welcome) = join(&server, "a-new-peer").await;
    assert!(
        matches!(welcome, ServerMessage::RoomWelcome { host_peer_id, peers, .. }
        if host_peer_id == "😀😀" && peers[0].nickname == "Peer-😀😀")
    );
    drop(first);
    let departure = receive(&mut second, |message| {
        matches!(message, ServerMessage::PeerLeft { .. })
    })
    .await;
    assert!(
        matches!(departure, ServerMessage::PeerLeft { host_peer_id, .. } if host_peer_id == "a-new-peer")
    );
}

#[test]
fn concurrent_join_and_last_leave_never_orphan_a_live_room() {
    let state = create_state(None);
    std::thread::scope(|scope| {
        for worker in 0..8 {
            let state = state.clone();
            scope.spawn(move || {
                for iteration in 0..100 {
                    let lease = PeerLease::join(
                        state.clone(),
                        "race".into(),
                        format!("{worker}-{iteration}"),
                        "Test".into(),
                    )
                    .unwrap();
                    {
                        let registered = state
                            .rooms
                            .get("race")
                            .expect("live room must remain registered");
                        assert!(Arc::ptr_eq(registered.value(), &lease.room));
                        assert!(registered.peers.contains_key(&lease.peer.peer_id));
                    }
                    drop(lease);
                }
            });
        }
    });
    assert!(state.rooms.is_empty());
}

#[tokio::test]
async fn bounded_queue_disconnects_a_slow_peer_and_lease_drop_cleans_state() {
    let state = create_state(None);
    let lease =
        PeerLease::join(state.clone(), "queue".into(), "slow".into(), "Slow".into()).unwrap();
    let sender = lease.room.peer_senders.get("slow").unwrap().clone();
    for _ in 0..=DIRECT_QUEUE_CAPACITY {
        sender.send(ServerMessage::PeerLeft {
            peer_id: "other".into(),
            host_peer_id: "slow".into(),
        });
    }
    timeout(Duration::from_secs(1), lease.disconnect.notified())
        .await
        .unwrap();
    assert_eq!(sender.tx.capacity(), 0);
    drop(lease);
    assert!(state.rooms.is_empty());
}

#[tokio::test]
async fn aborting_connection_owner_drops_room_and_new_room_has_a_fresh_epoch() {
    let state = create_state(None);
    let lease =
        PeerLease::join(state.clone(), "cancel".into(), "one".into(), "One".into()).unwrap();
    let epoch = lease.room.session_id.clone();
    let task = tokio::spawn(async move {
        let _lease = lease;
        std::future::pending::<()>().await;
    });
    tokio::task::yield_now().await;
    task.abort();
    let _ = task.await;
    assert!(state.rooms.is_empty());
    let next = PeerLease::join(state.clone(), "cancel".into(), "one".into(), "One".into()).unwrap();
    assert_ne!(next.room.session_id, epoch);
}
