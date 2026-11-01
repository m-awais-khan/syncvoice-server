use dashmap::DashMap;
use parking_lot::RwLock;
use std::sync::Arc;
use tokio::sync::{broadcast, mpsc, Notify};

use crate::protocol::{MediaSnapshot, PeerInfo, ServerMessage};

pub type SharedState = Arc<AppState>;

pub struct AppState {
    pub pending_slots: Arc<tokio::sync::Semaphore>,
    pub identity: crate::runtime::BrokerIdentity,
    pub shutdown: tokio_util::sync::CancellationToken,
    pub rooms: DashMap<String, Arc<RoomEntry>>,
    pub http_client: reqwest::Client,
    pub gdrive_api_key: Option<String>,
    pub gdrive_base_url: Option<String>,
    pub rtc_config: Option<crate::rtc::RtcConfig>,
    pub drive_enabled: bool,
    pub connection_slots: Arc<tokio::sync::Semaphore>,
}

impl AppState {
    pub fn new(gdrive_api_key: Option<String>) -> Self {
        Self {
            pending_slots: Arc::new(tokio::sync::Semaphore::new(64)),
            identity: crate::runtime::BrokerIdentity::new(),
            shutdown: tokio_util::sync::CancellationToken::new(),
            rooms: DashMap::new(),
            http_client: reqwest::Client::new(),
            gdrive_api_key,
            gdrive_base_url: std::env::var("GDRIVE_UPSTREAM_BASE_URL").ok(),
            rtc_config: None,
            drive_enabled: true,
            connection_slots: Arc::new(tokio::sync::Semaphore::new(512)),
        }
    }

    pub fn with_upstream(mut self, base_url: Option<String>) -> Self {
        self.gdrive_base_url = base_url;
        self
    }
}

pub struct RoomEntry {
    pub access: RwLock<crate::admission::Access>,
    pub room_id: String,
    pub session_id: String,
    pub host_peer_id: RwLock<String>,
    pub tx: broadcast::Sender<ServerMessage>,
    pub peers: DashMap<String, PeerInfo>,
    pub peer_senders: DashMap<String, PeerSender>,
    pub media: RwLock<MediaSnapshot>,
}

impl RoomEntry {
    pub fn new(room_id: String) -> Self {
        let (tx, _rx) = broadcast::channel(1024);
        Self {
            access: RwLock::new(crate::admission::Access::default()),
            room_id,
            session_id: uuid::Uuid::new_v4().to_string(),
            host_peer_id: RwLock::new(String::new()),
            tx,
            peers: DashMap::new(),
            peer_senders: DashMap::new(),
            media: RwLock::new(MediaSnapshot::default()),
        }
    }
}

#[derive(Clone)]
pub struct PeerSender {
    pub tx: mpsc::Sender<ServerMessage>,
    pub disconnect: Arc<Notify>,
}

impl PeerSender {
    pub fn send(&self, message: ServerMessage) {
        // Slow recipients reconnect for a fresh roster instead of growing RAM indefinitely.
        if self.tx.try_send(message).is_err() {
            self.disconnect.notify_one();
        }
    }
}

pub const MAX_ROOM_PEERS: usize = 32;
pub const DIRECT_QUEUE_CAPACITY: usize = 128;

pub struct PeerLease {
    fixture: bool,
    pub resume_token: String,
    _connection_permit: tokio::sync::OwnedSemaphorePermit,
    pub state: SharedState,
    pub room: Arc<RoomEntry>,
    pub peer: PeerInfo,
    pub existing_peers: Vec<PeerInfo>,
    pub media: MediaSnapshot,
    pub broadcast_rx: broadcast::Receiver<ServerMessage>,
    pub direct_rx: mpsc::Receiver<ServerMessage>,
    pub disconnect: Arc<Notify>,
}

impl PeerLease {
    pub fn join(
        state: SharedState,
        room_id: String,
        peer_id: String,
        nickname: String,
    ) -> Result<Self, &'static str> {
        Self::enter(
            state,
            room_id,
            peer_id,
            nickname,
            crate::admission::EnterRequest {
                intent: "fixture".into(),
                ..Default::default()
            },
        )
        .map_err(|error| match error {
            crate::admission::Rejection::Denied(reason) => reason,
            _ => "Approval required",
        })
    }

    pub fn enter(
        state: SharedState,
        room_id: String,
        peer_id: String,
        nickname: String,
        request: crate::admission::EnterRequest,
    ) -> Result<Self, crate::admission::Rejection> {
        use crate::admission::{publish, Rejection};
        let permit = state
            .connection_slots
            .clone()
            .try_acquire_owned()
            .map_err(|_| Rejection::Denied("Server is full"))?;
        // Membership snapshot/insertion and cleanup use the same room-map entry lock.
        // No guard escapes this synchronous block or reaches an await.
        let (room, peer, existing_peers, media, broadcast_rx, direct_rx, disconnect, resume_token) = {
            let entry = match state.rooms.entry(room_id.clone()) {
                dashmap::mapref::entry::Entry::Occupied(entry) => {
                    if request.intent == "create" && request.resume_token.is_none() {
                        return Err(Rejection::Denied("This room is already running"));
                    }
                    entry.into_ref()
                }
                dashmap::mapref::entry::Entry::Vacant(entry) => {
                    if request.intent != "create" && request.intent != "fixture" {
                        return Err(Rejection::Denied(
                            "Room not found. Ask the creator for its code",
                        ));
                    }
                    if request.resume_token.is_some() {
                        return Err(Rejection::Denied("Room session expired"));
                    }
                    entry.insert(Arc::new(RoomEntry::new(room_id)))
                }
            };
            let room = entry.value().clone();
            if room.peers.contains_key(&peer_id) {
                return Err(Rejection::Denied("Peer ID already connected"));
            }
            if room.peers.len() >= MAX_ROOM_PEERS {
                return Err(Rejection::Denied("Room is full"));
            }
            let creator = room.peers.is_empty();
            let resume_token = {
                let mut access = room.access.write();
                if let Some((generation, _)) = access.admin_absence {
                    access.succeed_absent_admin(generation);
                }
                match access.authorize(&request, &room.session_id, &nickname, creator) {
                    Ok(token) => token,
                    Err(error) => {
                        drop(access);
                        publish(&room);
                        return Err(error);
                    }
                }
            };
            let peer = PeerInfo {
                peer_id: peer_id.clone(),
                session_id: uuid::Uuid::new_v4().to_string(),
                nickname,
                file_hash: None,
                file_name: None,
                file_size: None,
                duration: None,
            };
            let existing_peers = room.peers.iter().map(|item| item.value().clone()).collect();
            let media = room.media.read().clone();
            let broadcast_rx = room.tx.subscribe();
            let (tx, direct_rx) = mpsc::channel(DIRECT_QUEUE_CAPACITY);
            let disconnect = Arc::new(Notify::new());
            room.peers.insert(peer_id.clone(), peer.clone());
            {
                let mut access = room.access.write();
                access
                    .connected
                    .insert(peer_id.clone(), resume_token.clone());
                if access.admin == resume_token {
                    access.admin_connected();
                }
                access.revision += 1;
            }
            if room.host_peer_id.read().is_empty() {
                *room.host_peer_id.write() = peer_id.clone();
            }
            room.peer_senders.insert(
                peer_id,
                PeerSender {
                    tx,
                    disconnect: disconnect.clone(),
                },
            );
            let _ = room
                .tx
                .send(ServerMessage::PeerJoined { peer: peer.clone() });
            (
                room.clone(),
                peer,
                existing_peers,
                media,
                broadcast_rx,
                direct_rx,
                disconnect,
                resume_token,
            )
        };
        Ok(Self {
            fixture: request.intent == "fixture",
            resume_token,
            _connection_permit: permit,
            state,
            room,
            peer,
            existing_peers,
            media,
            broadcast_rx,
            direct_rx,
            disconnect,
        })
    }
}

impl Drop for PeerLease {
    fn drop(&mut self) {
        if let dashmap::mapref::entry::Entry::Occupied(entry) =
            self.state.rooms.entry(self.room.room_id.clone())
        {
            let room = entry.get();
            if !Arc::ptr_eq(room, &self.room) {
                return;
            }
            let matches_session = room
                .peers
                .get(&self.peer.peer_id)
                .is_some_and(|peer| peer.session_id == self.peer.session_id);
            if !matches_session {
                return;
            }
            room.peer_senders.remove(&self.peer.peer_id);
            room.peers.remove(&self.peer.peer_id);
            let admin_recovery = {
                let mut access = room.access.write();
                access.connected.remove(&self.peer.peer_id);
                if self.fixture {
                    access.identities.remove(&self.resume_token);
                }
                access.revision += 1;
                if access.admin == self.resume_token && !room.peers.is_empty() {
                    Some(access.begin_admin_recovery())
                } else {
                    None
                }
            };
            if room.peers.is_empty() {
                for (_, pending) in room.access.write().pending.drain() {
                    let _ = pending.reply.send(Err("Room closed".into()));
                }
                entry.remove();
            } else {
                if *room.host_peer_id.read() == self.peer.peer_id {
                    *room.host_peer_id.write() = room
                        .peers
                        .iter()
                        .map(|peer| peer.key().clone())
                        .min()
                        .unwrap_or_default();
                }
                let _ = room.tx.send(ServerMessage::PeerLeft {
                    peer_id: self.peer.peer_id.clone(),
                    host_peer_id: room.host_peer_id.read().clone(),
                });
                crate::admission::publish(room);
                if let Some((generation, deadline)) = admin_recovery {
                    schedule_admin_succession(&self.state, room, generation, deadline);
                }
            }
        }
    }
}

fn schedule_admin_succession(
    state: &SharedState,
    room: &Arc<RoomEntry>,
    generation: u64,
    deadline: tokio::time::Instant,
) {
    let Ok(runtime) = tokio::runtime::Handle::try_current() else {
        return;
    };
    let state = Arc::downgrade(state);
    let room = Arc::downgrade(room);
    runtime.spawn(async move {
        tokio::time::sleep_until(deadline).await;
        let (Some(state), Some(room)) = (state.upgrade(), room.upgrade()) else {
            return;
        };
        // Same map-entry discipline as admission/cleanup. No guard crosses await.
        if let dashmap::mapref::entry::Entry::Occupied(entry) =
            state.rooms.entry(room.room_id.clone())
        {
            let changed = Arc::ptr_eq(entry.get(), &room) && {
                room.access.write().succeed_absent_admin(generation)
            };
            if changed {
                crate::admission::publish(&room);
            }
        };
    });
}
