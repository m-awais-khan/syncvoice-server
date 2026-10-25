use backend::protocol::{ClientMessage, ServerMessage};
use backend::{create_router, create_state};
use futures_util::{SinkExt, StreamExt};
use std::time::Duration;
use tokio::net::TcpListener;
use tokio::time::timeout;
use tokio_tungstenite::connect_async;
use tokio_tungstenite::tungstenite::Message;

async fn recv_json(
    stream: &mut (impl StreamExt<Item = Result<Message, tokio_tungstenite::tungstenite::Error>> + Unpin),
) -> ServerMessage {
    timeout(Duration::from_secs(3), async {
        loop {
            let msg = stream
                .next()
                .await
                .expect("Stream ended unexpectedly")
                .expect("WebSocket protocol error");

            match msg {
                Message::Text(text) => {
                    let message = serde_json::from_str::<ServerMessage>(&text)
                        .expect("Failed to deserialize ServerMessage");
                    if matches!(
                        message,
                        ServerMessage::RoomPolicy { .. } | ServerMessage::RoomAdminState { .. }
                    ) {
                        continue;
                    }
                    return message;
                }
                other => panic!("Expected text message, got: {:?}", other),
            }
        }
    })
    .await
    .expect("Timed out waiting for WebSocket message")
}

#[tokio::test]
async fn test_ws_signaling_multi_peer_lifecycle() {
    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .expect("Failed to bind ephemeral test port");
    let addr = listener.local_addr().unwrap();

    let state = create_state(None);
    let app = create_router(state.clone());

    let server_task = tokio::spawn(async move {
        axum::serve(listener, app).await.unwrap();
    });

    let base_ws = format!("ws://127.0.0.1:{}", addr.port());

    // 1. Connect Client 1 (Alice)
    let url_1 = format!(
        "{}/ws/anime-room-1?intent=create&peer_id=peer-1&nickname=Alice",
        base_ws
    );
    let (ws_1, _) = connect_async(&url_1)
        .await
        .expect("Failed to connect peer 1");
    let (mut sink_1, mut stream_1) = ws_1.split();

    let welcome_1 = recv_json(&mut stream_1).await;
    match welcome_1 {
        ServerMessage::RoomWelcome {
            peer_id,
            peers,
            media,
            ..
        } => {
            assert_eq!(peer_id, "peer-1");
            assert!(peers.is_empty(), "First peer should see empty peers list");
            assert_eq!(media.source_mode, "local");
        }
        other => panic!("Expected RoomWelcome for peer 1, got {:?}", other),
    }

    // 2. Connect Client 2 (Bob)
    let url_2 = format!("{}/ws/anime-room-1?peer_id=peer-2&nickname=Bob", base_ws);
    let (ws_2, _) = connect_async(&url_2)
        .await
        .expect("Failed to connect peer 2");
    let (mut sink_2, mut stream_2) = ws_2.split();

    let welcome_2 = recv_json(&mut stream_2).await;
    match welcome_2 {
        ServerMessage::RoomWelcome { peer_id, peers, .. } => {
            assert_eq!(peer_id, "peer-2");
            assert_eq!(peers.len(), 1, "Peer 2 should see peer 1");
            assert_eq!(peers[0].peer_id, "peer-1");
            assert_eq!(peers[0].nickname, "Alice");
        }
        other => panic!("Expected RoomWelcome for peer 2, got {:?}", other),
    }

    // Alice should receive PeerJoined for Bob
    let joined_bob = recv_json(&mut stream_1).await;
    match joined_bob {
        ServerMessage::PeerJoined { peer } => {
            assert_eq!(peer.peer_id, "peer-2");
            assert_eq!(peer.nickname, "Bob");
        }
        other => panic!("Alice expected PeerJoined for Bob, got {:?}", other),
    }

    // 3. Connect Client 3 (Charlie)
    let url_3 = format!(
        "{}/ws/anime-room-1?peer_id=peer-3&nickname=Charlie",
        base_ws
    );
    let (ws_3, _) = connect_async(&url_3)
        .await
        .expect("Failed to connect peer 3");
    let (mut _sink_3, mut stream_3) = ws_3.split();

    let welcome_3 = recv_json(&mut stream_3).await;
    match welcome_3 {
        ServerMessage::RoomWelcome { peer_id, peers, .. } => {
            assert_eq!(peer_id, "peer-3");
            assert_eq!(peers.len(), 2, "Peer 3 should see both peer 1 and peer 2");
            let peer_ids: Vec<String> = peers.iter().map(|p| p.peer_id.clone()).collect();
            assert!(peer_ids.contains(&"peer-1".to_string()));
            assert!(peer_ids.contains(&"peer-2".to_string()));
        }
        other => panic!("Expected RoomWelcome for peer 3, got {:?}", other),
    }

    // Alice and Bob should receive PeerJoined for Charlie
    let joined_charlie_1 = recv_json(&mut stream_1).await;
    match joined_charlie_1 {
        ServerMessage::PeerJoined { peer } => assert_eq!(peer.peer_id, "peer-3"),
        other => panic!("Alice expected PeerJoined for Charlie, got {:?}", other),
    }

    let joined_charlie_2 = recv_json(&mut stream_2).await;
    match joined_charlie_2 {
        ServerMessage::PeerJoined { peer } => assert_eq!(peer.peer_id, "peer-3"),
        other => panic!("Bob expected PeerJoined for Charlie, got {:?}", other),
    }

    // 4. Assert WebrtcOffer routes ONLY to target_peer_id (Alice -> Bob)
    let offer_msg = ClientMessage::WebrtcOffer {
        target_peer_id: "peer-2".to_string(),
        sdp: "v=0\r\no=alice 123 456...".to_string(),
    };
    sink_1
        .send(Message::Text(serde_json::to_string(&offer_msg).unwrap()))
        .await
        .unwrap();

    // Bob receives the WebrtcOffer from Alice
    let offer_for_bob = recv_json(&mut stream_2).await;
    match offer_for_bob {
        ServerMessage::WebrtcOffer { from_peer_id, sdp } => {
            assert_eq!(from_peer_id, "peer-1");
            assert_eq!(sdp, "v=0\r\no=alice 123 456...");
        }
        other => panic!("Bob expected WebrtcOffer from Alice, got {:?}", other),
    }

    // Charlie (peer 3) must NOT receive this WebrtcOffer
    let charlie_recv = timeout(Duration::from_millis(150), recv_json(&mut stream_3)).await;
    assert!(
        charlie_recv.is_err(),
        "Charlie should NOT receive WebrtcOffer targeted at Bob"
    );

    // 5. Assert UpdateFileMeta broadcasts to the room (Bob updates file metadata)
    let update_meta = ClientMessage::UpdateFileMeta {
        file_hash: "hash-f4a9b21".to_string(),
        file_name: "SteinsGate_01.mkv".to_string(),
        file_size: 1048576000,
        duration: 1442.5,
    };
    sink_2
        .send(Message::Text(serde_json::to_string(&update_meta).unwrap()))
        .await
        .unwrap();

    // Alice receives PeerFileMetaUpdated
    let meta_alice = recv_json(&mut stream_1).await;
    match meta_alice {
        ServerMessage::PeerFileMetaUpdated {
            peer_id,
            file_hash,
            file_name,
            file_size,
            duration,
        } => {
            assert_eq!(peer_id, "peer-2");
            assert_eq!(file_hash, "hash-f4a9b21");
            assert_eq!(file_name, "SteinsGate_01.mkv");
            assert_eq!(file_size, 1048576000);
            assert!((duration - 1442.5).abs() < f64::EPSILON);
        }
        other => panic!("Alice expected PeerFileMetaUpdated, got {:?}", other),
    }

    // Charlie receives PeerFileMetaUpdated
    let meta_charlie = recv_json(&mut stream_3).await;
    match meta_charlie {
        ServerMessage::PeerFileMetaUpdated {
            peer_id,
            file_hash,
            file_name,
            file_size,
            duration,
        } => {
            assert_eq!(peer_id, "peer-2");
            assert_eq!(file_hash, "hash-f4a9b21");
            assert_eq!(file_name, "SteinsGate_01.mkv");
            assert_eq!(file_size, 1048576000);
            assert!((duration - 1442.5).abs() < f64::EPSILON);
        }
        other => panic!("Charlie expected PeerFileMetaUpdated, got {:?}", other),
    }

    // Room state in DashMap should show 3 peers before disconnect
    {
        let room = state
            .rooms
            .get("anime-room-1")
            .expect("Room should exist in DashMap");
        assert_eq!(room.peers.len(), 3);
    }

    // 6. Assert room is removed from DashMap when all 3 clients disconnect
    drop(stream_1);
    drop(sink_1);
    drop(stream_2);
    drop(sink_2);
    drop(stream_3);
    drop(_sink_3);

    // Give server tasks a brief moment to process WebSocket disconnects and perform cleanup
    tokio::time::sleep(Duration::from_millis(250)).await;

    assert!(
        !state.rooms.contains_key("anime-room-1"),
        "anime-room-1 must be removed from DashMap after all peers disconnect"
    );

    server_task.abort();
}
