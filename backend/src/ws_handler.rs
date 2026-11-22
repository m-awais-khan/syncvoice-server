use axum::{
    extract::{
        ws::{CloseFrame, Message, WebSocket, WebSocketUpgrade},
        Path, Query, State,
    },
    http::StatusCode,
    response::IntoResponse,
};
use futures_util::{stream::SplitSink, SinkExt, StreamExt};
use serde::Deserialize;
use std::time::Duration;
use tokio::sync::broadcast;
use tokio::time::{timeout, Instant};

use crate::protocol::{ClientMessage, ServerMessage};
use crate::state::{PeerLease, RoomEntry, SharedState, MAX_ROOM_PEERS};

const MAX_MESSAGE_BYTES: usize = 128 * 1024;
const SEND_TIMEOUT: Duration = Duration::from_secs(2);

#[derive(Debug, Deserialize)]
pub struct WsQuery {
    pub intent: Option<String>,
    pub nickname: Option<String>,
    pub peer_id: Option<String>,
}

pub async fn ws_handler(
    Path(room_id): Path<String>,
    Query(query): Query<WsQuery>,
    State(state): State<SharedState>,
    ws: WebSocketUpgrade,
) -> impl IntoResponse {
    let peer_id = query
        .peer_id
        .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    let nickname = query
        .nickname
        .unwrap_or_else(|| format!("Peer-{}", peer_id.chars().take(6).collect::<String>()));
    if !valid_label(&room_id, 64) || !valid_label(&peer_id, 128) || !valid_label(&nickname, 64) {
        return StatusCode::BAD_REQUEST.into_response();
    }
    let intent = query.intent.unwrap_or_else(|| "join".into());
    if !["enter", "create", "join"].contains(&intent.as_str()) {
        return StatusCode::BAD_REQUEST.into_response();
    }
    let Ok(admission_permit) = state.pending_slots.clone().try_acquire_owned() else {
        return StatusCode::TOO_MANY_REQUESTS.into_response();
    };
    ws.max_message_size(MAX_MESSAGE_BYTES)
        .max_frame_size(MAX_MESSAGE_BYTES)
        .on_upgrade(move |socket| {
            handle_socket(
                socket,
                room_id,
                peer_id,
                nickname,
                state,
                intent,
                admission_permit,
            )
        })
        .into_response()
}

fn valid_label(value: &str, max: usize) -> bool {
    !value.trim().is_empty() && value.chars().count() <= max && !value.chars().any(char::is_control)
}

async fn send(sink: &mut SplitSink<WebSocket, Message>, message: Message) -> bool {
    matches!(timeout(SEND_TIMEOUT, sink.send(message)).await, Ok(Ok(())))
}

async fn send_json(sink: &mut SplitSink<WebSocket, Message>, message: &ServerMessage) -> bool {
    match serde_json::to_string(message) {
        Ok(json) => send(sink, Message::Text(json.into())).await,
        Err(_) => false,
    }
}

async fn handle_socket(
    mut socket: WebSocket,
    room_id: String,
    peer_id: String,
    nickname: String,
    state: SharedState,
    intent: String,
    admission_permit: tokio::sync::OwnedSemaphorePermit,
) {
    let shutdown = state.shutdown.clone();
    if shutdown.is_cancelled() {
        return;
    }
    let mut request = crate::admission::EnterRequest {
        intent: intent.clone(),
        ..Default::default()
    };
    if intent == "enter" {
        match timeout(Duration::from_secs(10), socket.recv()).await {
            Ok(Some(Ok(Message::Text(text)))) => {
                match serde_json::from_str::<ClientMessage>(&text) {
                    Ok(ClientMessage::RoomEnter { entry })
                        if ["create", "join"].contains(&entry.intent.as_str())
                            && entry.invite.as_ref().is_none_or(|v| v.len() <= 128)
                            && entry.resume_token.as_ref().is_none_or(|v| v.len() <= 128) =>
                    {
                        request = entry
                    }
                    _ => return,
                }
            }
            _ => return,
        }
    }
    let mut admission = PeerLease::enter(
        state.clone(),
        room_id.clone(),
        peer_id.clone(),
        nickname.clone(),
        request.clone(),
    );
    if let Err(crate::admission::Rejection::Pending {
        request_id,
        receiver,
    }) = admission
    {
        let Some(room) = state.rooms.get(&room_id).map(|r| r.value().clone()) else {
            return;
        };
        let _pending = PendingLease {
            room: room.clone(),
            request_id: request_id.clone(),
        };
        let pending = ServerMessage::AdmissionPending {
            request_id,
            timeout_seconds: 120,
        };
        if !matches!(
            timeout(
                SEND_TIMEOUT,
                socket.send(Message::Text(
                    serde_json::to_string(&pending).unwrap().into()
                ))
            )
            .await,
            Ok(Ok(()))
        ) {
            return;
        }
        let deadline = tokio::time::sleep(crate::admission::APPROVAL_TIMEOUT);
        tokio::pin!(deadline);
        tokio::pin!(receiver);
        let result = loop {
            tokio::select! {
                result=&mut receiver=>break result.unwrap_or_else(|_|Err("Room closed".into())),
                _=&mut deadline=>break Err("Approval request expired".into()),
                _=shutdown.cancelled()=>return,
                message=socket.recv()=>match message {
                    Some(Ok(Message::Ping(data)))=>{let _=socket.send(Message::Pong(data)).await;},
                    Some(Ok(Message::Pong(_)))=>{},
                    _=>return,
                }
            }
        };
        match result {
            Ok(token) => {
                request.resume_token = Some(token);
                request.room_session_id = Some(room.session_id.clone());
                admission = PeerLease::enter(state.clone(), room_id, peer_id, nickname, request);
            }
            Err(reason) => {
                reject(&mut socket, &reason).await;
                return;
            }
        }
    }
    let mut lease = match admission {
        Ok(lease) => lease,
        Err(crate::admission::Rejection::Denied(reason)) => {
            reject(&mut socket, reason).await;
            return;
        }
        Err(_) => return,
    };
    let (mut sink, mut stream) = socket.split();
    let welcome = ServerMessage::RoomWelcome {
        peer_id: lease.peer.peer_id.clone(),
        session_id: lease.peer.session_id.clone(),
        room_session_id: lease.room.session_id.clone(),
        peers: lease.existing_peers.clone(),
        media: lease.media.clone(),
        host_peer_id: lease.room.host_peer_id.read().clone(),
        rtc_config: lease.state.rtc_config.clone(),
        drive_enabled: lease.state.drive_enabled,
        policy: Some(lease.room.access.read().policy(&lease.room)),
        resume_token: Some(lease.resume_token.clone()),
        invite: if lease.room.access.read().is_admin(&lease.peer.peer_id) {
            Some(lease.room.access.read().invite.clone())
        } else {
            None
        },
        broker_heartbeat: true,
    };
    if !send_json(&mut sink, &welcome).await {
        return;
    }
    drop(admission_permit);
    crate::admission::publish(&lease.room);
    let mut heartbeat = tokio::time::interval_at(
        Instant::now() + Duration::from_secs(5),
        Duration::from_secs(5),
    );
    let mut last_received = Instant::now();
    let mut rate_window = Instant::now();
    let mut messages_in_window = 0;
    loop {
        tokio::select! {
            _ = shutdown.cancelled() => break,
            _ = lease.disconnect.notified() => {
                let _=send_json(&mut sink,&ServerMessage::AdmissionRejected{message:"Room membership ended. Rejoin with a new admission request".into()}).await;
                let _=send(&mut sink,Message::Close(Some(CloseFrame {code:1008,reason:"Room membership ended. Rejoin with a new admission request".into()}))).await;
                // Keep the upgraded transport alive for the peer/proxy's close
                // acknowledgement; dropping it immediately can lose the reason.
                let _=timeout(SEND_TIMEOUT,async{while let Some(Ok(message))=stream.next().await{if matches!(message,Message::Close(_)){break;}}}).await;
                break;
            },
            _ = heartbeat.tick() => {
                if last_received.elapsed() > Duration::from_secs(20) { break; }
                if !send(&mut sink, Message::Ping(Vec::new().into())).await { break; }
            }
            Some(message) = lease.direct_rx.recv() => {
                if !send_json(&mut sink, &message).await { break; }
            }
            result = lease.broadcast_rx.recv() => {
                match result {
                    Ok(message) => {
                        if matches!(&message, ServerMessage::PeerJoined { peer } if peer.peer_id == lease.peer.peer_id) { continue; }
                        if !send_json(&mut sink, &message).await { break; }
                    }
                    Err(broadcast::error::RecvError::Lagged(_)) | Err(broadcast::error::RecvError::Closed) => break,
                }
            }
            incoming = stream.next() => {
                match incoming {
                    Some(Ok(message)) => {
                        last_received = Instant::now();
                        match message {
                            Message::Text(text) => {
                                if rate_window.elapsed() >= Duration::from_secs(1) { rate_window = Instant::now(); messages_in_window = 0; }
                                messages_in_window += 1;
                                if messages_in_window > 200 { break; }
                                if let Ok(message) = serde_json::from_str::<ClientMessage>(&text) {
                                    if !lease.room.peers.get(&lease.peer.peer_id).is_some_and(|p|p.session_id==lease.peer.session_id) {break;}
                                    match message {
                                        ClientMessage::BrokerPing { ping_id } => {
                                            if !send_json(&mut sink, &ServerMessage::BrokerPong { ping_id }).await { break; }
                                        }
                                        message => {
                                            if !lease.state.drive_enabled && matches!(&message, ClientMessage::SetMediaSource { source_mode, .. } if source_mode != "local") { continue; }
                                            handle_client_message(message, &lease.peer.peer_id, &lease.peer.session_id, &lease.room);
                                        }
                                    }
                                }
                            }
                            Message::Ping(data) => { if !send(&mut sink, Message::Pong(data)).await { break; } }
                            Message::Close(_) => break,
                            _ => {}
                        }
                    }
                    _ => break,
                }
            }
        }
    }
    // PeerLease cleans up failed sends, disconnects, and task cancellation alike.
}

async fn reject(socket: &mut WebSocket, reason: &str) {
    if reason != "This membership is already connected" {
        // Proxies may discard close codes/reasons. Application rejection must
        // arrive as ordinary data before closing the upgraded transport.
        if let Ok(json) = serde_json::to_string(&ServerMessage::AdmissionRejected {
            message: reason.into(),
        }) {
            let _ = timeout(SEND_TIMEOUT, socket.send(Message::Text(json.into()))).await;
        }
    }
    let _ = timeout(
        SEND_TIMEOUT,
        socket.send(Message::Close(Some(CloseFrame {
            // An old transport may still hold the same authorized membership
            // until its heartbeat expires. Keep client retry/recovery alive.
            code: if reason == "This membership is already connected" {
                1013
            } else {
                1008
            },
            reason: reason.to_string().into(),
        }))),
    )
    .await;
    let _ = timeout(SEND_TIMEOUT, async {
        while let Some(Ok(message)) = socket.recv().await {
            if matches!(message, Message::Close(_)) {
                break;
            }
        }
    })
    .await;
}
struct PendingLease {
    room: std::sync::Arc<RoomEntry>,
    request_id: String,
}
impl Drop for PendingLease {
    fn drop(&mut self) {
        self.room.access.write().pending.remove(&self.request_id);
        crate::admission::publish(&self.room);
    }
}

fn send_to(room: &RoomEntry, target: &str, message: ServerMessage) {
    let sender = room
        .peer_senders
        .get(target)
        .map(|item| item.value().clone());
    if let Some(sender) = sender {
        sender.send(message);
    }
}

fn handle_client_message(message: ClientMessage, sender: &str, session: &str, room: &RoomEntry) {
    match message {
        ClientMessage::BrokerPing { .. } => {}
        ClientMessage::RoomAdmin { command } => {
            if let Err(message) = crate::admission::administer(room, sender, command) {
                send_to(
                    room,
                    sender,
                    ServerMessage::RoomError {
                        message: message.into(),
                    },
                );
            }
        }
        ClientMessage::WebrtcOffer {
            target_peer_id,
            sdp,
        } if sdp.len() <= 100_000 => send_to(
            room,
            &target_peer_id,
            ServerMessage::WebrtcOffer {
                from_peer_id: sender.into(),
                sdp,
            },
        ),
        ClientMessage::WebrtcAnswer {
            target_peer_id,
            sdp,
        } if sdp.len() <= 100_000 => send_to(
            room,
            &target_peer_id,
            ServerMessage::WebrtcAnswer {
                from_peer_id: sender.into(),
                sdp,
            },
        ),
        ClientMessage::IceCandidate {
            target_peer_id,
            candidate,
            sdp_mid,
            sdp_m_line_index,
        } if candidate.len() <= 4096 && !sdp_mid.as_ref().is_some_and(|mid| mid.len() > 256) => {
            send_to(
                room,
                &target_peer_id,
                ServerMessage::IceCandidate {
                    from_peer_id: sender.into(),
                    candidate,
                    sdp_mid,
                    sdp_m_line_index,
                },
            )
        }
        ClientMessage::UpdateFileMeta {
            file_hash,
            file_name,
            file_size,
            duration,
        } if !file_hash.is_empty()
            && file_hash.len() <= 128
            && valid_label(&file_name, 512)
            && duration.is_finite()
            && duration >= 0.0 =>
        {
            if let Some(mut peer) = room.peers.get_mut(sender) {
                peer.file_hash = Some(file_hash.clone());
                peer.file_name = Some(file_name.clone());
                peer.file_size = Some(file_size);
                peer.duration = Some(duration);
            }
            let _ = room.tx.send(ServerMessage::PeerFileMetaUpdated {
                peer_id: sender.into(),
                file_hash,
                file_name,
                file_size,
                duration,
            });
        }
        ClientMessage::SetMediaSource {
            source_mode,
            gdrive_file_id,
        } if (source_mode == "local" && gdrive_file_id.is_none())
            || (source_mode == "gdrive"
                && gdrive_file_id.as_ref().is_some_and(|id| {
                    !id.is_empty()
                        && id.len() <= 256
                        && id.bytes().all(|byte| {
                            byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'-'
                        })
                })) =>
        {
            let changed = {
                let mut media = room.media.write();
                let changed =
                    media.source_mode != source_mode || media.gdrive_file_id != gdrive_file_id;
                media.source_mode = source_mode.clone();
                media.gdrive_file_id = gdrive_file_id.clone();
                changed
            };
            for mut peer in room.peers.iter_mut() {
                if changed || (source_mode == "local" && peer.peer_id == sender) {
                    peer.file_hash = None;
                    peer.file_name = None;
                    peer.file_size = None;
                    peer.duration = None;
                }
            }
            let _ = room.tx.send(ServerMessage::MediaSourceUpdated {
                source_mode,
                gdrive_file_id,
                updated_by: sender.into(),
            });
        }
        ClientMessage::FallbackSyncPacket {
            target_peer_ids,
            payload,
        } if target_peer_ids.len() <= MAX_ROOM_PEERS => {
            if payload.get("version").and_then(|v| v.as_u64()) != Some(1)
                || payload.get("roomSessionId").and_then(|v| v.as_str()) != Some(&room.session_id)
                || payload.get("senderSessionId").and_then(|v| v.as_str()) != Some(session)
            {
                return;
            }
            if payload.pointer("/packet/type").and_then(|v| v.as_str()) == Some("CHAT_MSG") {
                let access = room.access.read();
                let allowed = access
                    .connected
                    .get(sender)
                    .and_then(|token| access.identities.get(token))
                    .is_some_and(|identity| identity.chat && !identity.kicked);
                if !allowed
                    || payload.get("policyRevision").and_then(|v| v.as_u64())
                        != Some(access.revision)
                {
                    return;
                }
            }
            let targets: std::collections::HashSet<_> = target_peer_ids.into_iter().collect();
            for target in targets {
                if target != sender {
                    send_to(
                        room,
                        &target,
                        ServerMessage::FallbackSyncPacket {
                            from_peer_id: sender.into(),
                            payload: payload.clone(),
                        },
                    );
                }
            }
        }
        _ => {}
    }
}
