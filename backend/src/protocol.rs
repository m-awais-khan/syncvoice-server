use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct PeerInfo {
    pub peer_id: String,
    pub session_id: String,
    pub nickname: String,
    #[serde(default)]
    pub file_hash: Option<String>,
    #[serde(default)]
    pub file_name: Option<String>,
    #[serde(default)]
    pub file_size: Option<u64>,
    #[serde(default)]
    pub duration: Option<f64>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct MediaSnapshot {
    pub source_mode: String,
    #[serde(default)]
    pub gdrive_file_id: Option<String>,
}

impl Default for MediaSnapshot {
    fn default() -> Self {
        Self {
            source_mode: "local".to_string(),
            gdrive_file_id: None,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(tag = "type", rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ClientMessage {
    RoomEnter {
        #[serde(flatten)]
        entry: crate::admission::EnterRequest,
    },
    BrokerPing {
        ping_id: u32,
    },
    RoomAdmin {
        command: crate::admission::AdminAction,
    },
    WebrtcOffer {
        target_peer_id: String,
        sdp: String,
    },
    WebrtcAnswer {
        target_peer_id: String,
        sdp: String,
    },
    IceCandidate {
        target_peer_id: String,
        candidate: String,
        sdp_mid: Option<String>,
        sdp_m_line_index: Option<u16>,
    },
    UpdateFileMeta {
        file_hash: String,
        file_name: String,
        file_size: u64,
        duration: f64,
    },
    SetMediaSource {
        source_mode: String,
        gdrive_file_id: Option<String>,
    },
    FallbackSyncPacket {
        #[serde(default)]
        target_peer_ids: Vec<String>,
        payload: serde_json::Value,
    },
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(tag = "type", rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ServerMessage {
    BrokerPong {
        ping_id: u32,
    },
    RoomAdminState {
        policy: crate::admission::Policy,
        invite: String,
        requests: Vec<crate::admission::PendingInfo>,
    },
    AdmissionPending {
        request_id: String,
        timeout_seconds: u64,
    },
    AdmissionRejected {
        message: String,
    },
    RoomPolicy {
        policy: crate::admission::Policy,
    },
    RoomError {
        message: String,
    },
    RoomWelcome {
        peer_id: String,
        session_id: String,
        room_session_id: String,
        host_peer_id: String,
        peers: Vec<PeerInfo>,
        media: MediaSnapshot,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        rtc_config: Option<crate::rtc::RtcConfig>,
        #[serde(default = "drive_default")]
        drive_enabled: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        policy: Option<crate::admission::Policy>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        resume_token: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        invite: Option<String>,
        #[serde(default)]
        broker_heartbeat: bool,
    },
    PeerJoined {
        peer: PeerInfo,
    },
    PeerLeft {
        peer_id: String,
        host_peer_id: String,
    },
    WebrtcOffer {
        from_peer_id: String,
        sdp: String,
    },
    WebrtcAnswer {
        from_peer_id: String,
        sdp: String,
    },
    IceCandidate {
        from_peer_id: String,
        candidate: String,
        sdp_mid: Option<String>,
        sdp_m_line_index: Option<u16>,
    },
    PeerFileMetaUpdated {
        peer_id: String,
        file_hash: String,
        file_name: String,
        file_size: u64,
        duration: f64,
    },
    MediaSourceUpdated {
        source_mode: String,
        gdrive_file_id: Option<String>,
        updated_by: String,
    },
    FallbackSyncPacket {
        from_peer_id: String,
        payload: serde_json::Value,
    },
}

fn drive_default() -> bool {
    true
}
#[derive(serde::Deserialize)]
pub struct RoomDeparture {
    pub room_session_id: String,
    pub session_id: String,
    pub resume_token: String,
}
