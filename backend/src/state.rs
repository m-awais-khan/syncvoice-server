use dashmap::DashMap;
use parking_lot::RwLock;
use std::sync::Arc;
use tokio::sync::{broadcast, mpsc, Notify};

use crate::protocol::{MediaSnapshot, PeerInfo, ServerMessage};

pub type SharedState = Arc<AppState>;

pub struct AppState {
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
        let permit = state
            .connection_slots
            .clone()
            .try_acquire_owned()
            .map_err(|_| "Server is full")?;
        // Membership snapshot/insertion and cleanup use the same room-map entry lock.
        // No guard escapes this synchronous block or reaches an await.
        let (room, peer, existing_peers, media, broadcast_rx, direct_rx, disconnect) = {
            let entry = state
                .rooms
                .entry(room_id.clone())
                .or_insert_with(|| Arc::new(RoomEntry::new(room_id)));
            let room = entry.value().clone();
            if room.peers.contains_key(&peer_id) {
                return Err("Peer ID already connected");
            }
            if room.peers.len() >= MAX_ROOM_PEERS {
                return Err("Room is full");
            }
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
                room,
                peer,
                existing_peers,
                media,
                broadcast_rx,
                direct_rx,
                disconnect,
            )
        };
        Ok(Self {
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
            if room.peers.is_empty() {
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
            }
        }
    }
}
