export interface PeerInfo {
  peer_id: string;
  session_id?: string;
  nickname: string;
  file_hash?: string | null;
  file_name?: string | null;
  file_size?: number | null;
  duration?: number | null;
}

export interface MediaSnapshot {
  source_mode: string;
  gdrive_file_id?: string | null;
}

export interface RoomPolicy {
  revision:number; private:boolean; approval_required:boolean; admin_peer_id:string|null;
  members:Array<{peer_id:string;session_id:string;talk:boolean;chat:boolean}>;
}
export interface RoomEntryOptions {
  intent:'create'|'join'; private?:boolean; approval_required?:boolean;
  invite?:string; request_access?:boolean; resume_token?:string; room_session_id?:string;
}

export interface RoomDeparture {
  room_session_id: string;
  session_id: string;
  resume_token: string;
}
export type AdminAction =
  | {action:'decide';request_id:string;approve:boolean}
  | {action:'permissions';peer_id:string;session_id:string;talk?:boolean;chat?:boolean}
  | {action:'kick'|'transfer';peer_id:string;session_id:string}
  | {action:'revoke_invite'};

export type ClientMessage =
  | ({type:'ROOM_ENTER'} & RoomEntryOptions)
  | {type:'BROKER_PING';ping_id:number}
  | {type:'ROOM_ADMIN';command:AdminAction}
  | {
      type: "WEBRTC_OFFER";
      target_peer_id: string;
      sdp: string;
    }
  | {
      type: "WEBRTC_ANSWER";
      target_peer_id: string;
      sdp: string;
    }
  | {
      type: "ICE_CANDIDATE";
      target_peer_id: string;
      candidate: string;
      sdp_mid?: string | null;
      sdp_m_line_index?: number | null;
    }
  | {
      type: "UPDATE_FILE_META";
      file_hash: string;
      file_name: string;
      file_size: number;
      duration: number;
    }
  | {
      type: "SET_MEDIA_SOURCE";
      source_mode: string;
      gdrive_file_id?: string | null;
    }
  | {
      type: "FALLBACK_SYNC_PACKET";
      target_peer_ids?: string[];
      payload: unknown;
    };

export type ServerMessage =
  | {type:'BROKER_PONG';ping_id:number}
  | {type:'ADMISSION_PENDING';request_id:string;timeout_seconds:number}
  | {type:'ADMISSION_REJECTED';message:string}
  | {type:'ROOM_POLICY';policy:RoomPolicy}
  | {type:'ROOM_ADMIN_STATE';policy:RoomPolicy;invite:string;requests:Array<{request_id:string;nickname:string}>}
  | {type:'ROOM_ERROR';message:string}
  | {
      type: "ROOM_WELCOME";
      peer_id: string;
      session_id: string;
      room_session_id: string;
      host_peer_id: string;
      peers: PeerInfo[];
      media: MediaSnapshot;
      rtc_config?: RTCConfiguration;
      drive_enabled?: boolean;
      policy?:RoomPolicy; resume_token?:string; invite?:string; broker_heartbeat?:boolean;
    }
  | {
      type: "PEER_JOINED";
      peer: PeerInfo;
    }
  | {
      type: "PEER_LEFT";
      peer_id: string;
      host_peer_id: string;
    }
  | {
      type: "WEBRTC_OFFER";
      from_peer_id: string;
      sdp: string;
    }
  | {
      type: "WEBRTC_ANSWER";
      from_peer_id: string;
      sdp: string;
    }
  | {
      type: "ICE_CANDIDATE";
      from_peer_id: string;
      candidate: string;
      sdp_mid?: string | null;
      sdp_m_line_index?: number | null;
    }
  | {
      type: "PEER_FILE_META_UPDATED";
      peer_id: string;
      file_hash: string;
      file_name: string;
      file_size: number;
      duration: number;
    }
  | {
      type: "MEDIA_SOURCE_UPDATED";
      source_mode: string;
      gdrive_file_id?: string | null;
      updated_by: string;
    }
  | {
      type: "FALLBACK_SYNC_PACKET";
      from_peer_id: string;
      payload: unknown;
    };

export interface ChatReference {id:string;senderId:string}
export interface ChatReaction {target:ChatReference;emoji:string|null;sequence:number}
export type P2PPacket =
  | {
      type: "CLOCK_PING";
      t0: number;
      pingId?: string;
    }
  | {
      type: "CLOCK_PONG";
      t0: number;
      t1: number;
      t2: number;
      pingId?: string;
    }
  | {
      type: "SYNC_PREPARE";
      revision: ActionRevision;
      clockAuthorityId: string;
      actionId: string;
      command: "PLAY" | "PAUSE" | "SEEK";
      targetTime: number;
      issuedBy: string;
      issuedAtWallClock: number;
    }
  | {
      type: "SYNC_BUFFER_ACK";
      actionId: string;
      peerId: string;
      readyAtWallClock: number;
    }
  | {
      type: "SYNC_COMMIT";
      revision: ActionRevision;
      clockAuthorityId: string;
      actionId: string;
      command: "PLAY" | "PAUSE";
      targetTime: number;
      executeAtWallClock: number;
    }
  | {
      type: "HEARTBEAT";
      revision: ActionRevision | null;
      hostPeerId: string;
      currentTime: number;
      playbackRate: number;
      paused: boolean;
      sentAtWallClock: number;
    }
  | {
      type: "CHAT_MSG";
      id: string;
      senderId: string;
      senderName: string;
      text: string;
      timestamp: number;
      replyTo?: ChatReference;
      reaction?: ChatReaction;
    }
  | { type: "STATE_REQUEST"; requestId: string }
  | { type: "MEDIA_READY"; ready: boolean; fileHash: string | null; sequence: number; micMuted?: boolean }
  | {
      type: "STATE_SNAPSHOT";
      requestId: string;
      hostPeerId: string;
      currentTime: number;
      paused: boolean;
      sentAtWallClock: number;
      revision: ActionRevision | null;
    };

/** Lamport ordering does not depend on devices agreeing on their wall clocks. */
export interface ActionRevision {
  counter: number;
  peerId: string;
  kind: "PREPARE" | "PAUSE";
}

export interface PacketEnvelope {
  policyRevision?:number;
  version: 1;
  id: string;
  roomSessionId: string;
  senderSessionId: string;
  packet: P2PPacket;
}
