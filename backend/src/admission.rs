//! Room-scoped capabilities. All operations are synchronous under the room-map
//! entry lock; no room secret appears in a URL or broadcast snapshot.
use crate::state::RoomEntry;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::time::{Duration, Instant};
use tokio::sync::oneshot;

pub const MAX_PENDING: usize = 16;
pub const MAX_IDENTITIES: usize = 128;
pub const APPROVAL_TIMEOUT: Duration = Duration::from_secs(120);
pub const ADMIN_RECOVERY_GRACE: Duration = Duration::from_secs(30);

#[derive(Clone, Default, Deserialize, Serialize, Debug, PartialEq)]
pub struct EnterRequest {
    #[serde(default)]
    pub intent: String,
    #[serde(default)]
    pub private: bool,
    #[serde(default)]
    pub approval_required: bool,
    pub invite: Option<String>,
    #[serde(default)]
    pub request_access: bool,
    pub resume_token: Option<String>,
    pub room_session_id: Option<String>,
}
#[derive(Clone, Serialize, Deserialize, Debug, PartialEq)]
pub struct Permission {
    pub peer_id: String,
    pub session_id: String,
    pub talk: bool,
    pub chat: bool,
}
#[derive(Clone, Serialize, Deserialize, Debug, PartialEq)]
pub struct Policy {
    pub revision: u64,
    pub private: bool,
    pub approval_required: bool,
    pub admin_peer_id: Option<String>,
    pub members: Vec<Permission>,
}
#[derive(Clone, Serialize, Deserialize, Debug, PartialEq)]
pub struct PendingInfo {
    pub request_id: String,
    pub nickname: String,
}
pub struct Identity {
    pub admitted_order: u64,
    pub last_session_id: String,
    pub talk: bool,
    pub chat: bool,
    pub kicked: bool,
}
pub struct Pending {
    pub nickname: String,
    pub expires: Instant,
    pub reply: oneshot::Sender<Result<String, String>>,
}
pub struct Access {
    next_order: u64,
    pub admin_absence: Option<(u64, tokio::time::Instant)>,
    admin_generation: u64,
    pub revision: u64,
    pub private: bool,
    pub approval_required: bool,
    pub admin: String,
    pub invite: String,
    pub identities: HashMap<String, Identity>,
    pub connected: HashMap<String, String>,
    pub pending: HashMap<String, Pending>,
}
pub fn capability() -> String {
    format!(
        "{}{}",
        uuid::Uuid::new_v4().simple(),
        uuid::Uuid::new_v4().simple()
    )
}
impl Default for Access {
    fn default() -> Self {
        Self {
            next_order: 0,
            admin_absence: None,
            admin_generation: 0,
            revision: 0,
            private: false,
            approval_required: false,
            admin: String::new(),
            invite: capability(),
            identities: HashMap::new(),
            connected: HashMap::new(),
            pending: HashMap::new(),
        }
    }
}
pub enum Rejection {
    Denied(&'static str),
    Pending {
        request_id: String,
        receiver: oneshot::Receiver<Result<String, String>>,
    },
}
impl Access {
    pub fn authorize(
        &mut self,
        request: &EnterRequest,
        epoch: &str,
        nickname: &str,
        creator: bool,
    ) -> Result<String, Rejection> {
        if let Some(token) = &request.resume_token {
            if request.room_session_id.as_deref() != Some(epoch) {
                return Err(Rejection::Denied("Room session expired"));
            }
            let identity = self
                .identities
                .get(token)
                .ok_or(Rejection::Denied("Room membership expired"))?;
            if identity.kicked {
                return Err(Rejection::Denied("You were removed from this room"));
            }
            if self.connected.values().any(|value| value == token) {
                return Err(Rejection::Denied("This membership is already connected"));
            }
            return Ok(token.clone());
        }
        if self.identities.len() >= MAX_IDENTITIES {
            return Err(Rejection::Denied("Room membership limit reached"));
        }
        if creator {
            self.private = request.private;
            self.approval_required = request.private && request.approval_required;
        } else if self.private {
            let invited = request.invite.as_deref() == Some(self.invite.as_str());
            if request.invite.is_some() && !invited {
                return Err(Rejection::Denied("Invitation is invalid or revoked"));
            }
            if !invited || self.approval_required {
                if !request.request_access {
                    return Err(Rejection::Denied(
                        "Private room: use an invitation or request approval",
                    ));
                }
                self.pending.retain(|_, pending| {
                    pending.expires > Instant::now() && !pending.reply.is_closed()
                });
                if self.pending.len() >= MAX_PENDING {
                    return Err(Rejection::Denied("Approval queue is full. Try later"));
                }
                let request_id = capability();
                let (reply, receiver) = oneshot::channel();
                self.pending.insert(
                    request_id.clone(),
                    Pending {
                        nickname: nickname.into(),
                        expires: Instant::now() + APPROVAL_TIMEOUT,
                        reply,
                    },
                );
                return Err(Rejection::Pending {
                    request_id,
                    receiver,
                });
            }
        }
        let token = self.new_identity();
        if creator {
            self.admin = token.clone();
        }
        Ok(token)
    }
    pub fn new_identity(&mut self) -> String {
        let token = capability();
        self.next_order += 1;
        self.identities.insert(
            token.clone(),
            Identity {
                admitted_order: self.next_order,
                last_session_id: String::new(),
                talk: true,
                chat: true,
                kicked: false,
            },
        );
        token
    }
    pub fn admin_connected(&mut self) {
        self.admin_generation += 1;
        self.admin_absence = None;
    }
    pub fn begin_admin_recovery(&mut self) -> (u64, tokio::time::Instant) {
        self.admin_generation += 1;
        let pending = (
            self.admin_generation,
            tokio::time::Instant::now() + ADMIN_RECOVERY_GRACE,
        );
        self.admin_absence = Some(pending);
        pending
    }
    pub fn succeed_absent_admin(&mut self, generation: u64) -> bool {
        let Some((expected, deadline)) = self.admin_absence else {
            return false;
        };
        if expected != generation
            || tokio::time::Instant::now() < deadline
            || self.connected.values().any(|token| token == &self.admin)
        {
            return false;
        }
        self.elect_admin()
    }

    pub(crate) fn elect_admin(&mut self) -> bool {
        let successor = self
            .connected
            .iter()
            .filter_map(|(peer, token)| {
                let identity = self.identities.get(token)?;
                (!identity.kicked).then_some((identity.admitted_order, peer.clone(), token.clone()))
            })
            .min();
        let Some((_, _, token)) = successor else {
            return false;
        };
        self.admin = token;
        self.admin_connected();
        self.revision += 1;
        true
    }
    pub fn is_admin(&self, peer_id: &str) -> bool {
        self.connected
            .get(peer_id)
            .is_some_and(|token| token == &self.admin)
    }
    pub fn policy(&self, room: &RoomEntry) -> Policy {
        Policy {
            revision: self.revision,
            private: self.private,
            approval_required: self.approval_required,
            admin_peer_id: self
                .connected
                .iter()
                .find(|(_, token)| **token == self.admin)
                .map(|(id, _)| id.clone()),
            members: room
                .peers
                .iter()
                .filter_map(|peer| {
                    let identity = self.identities.get(self.connected.get(peer.key())?)?;
                    Some(Permission {
                        peer_id: peer.peer_id.clone(),
                        session_id: peer.session_id.clone(),
                        talk: identity.talk,
                        chat: identity.chat,
                    })
                })
                .collect(),
        }
    }
}

#[derive(Clone, Deserialize, Serialize, Debug, PartialEq)]
#[serde(tag = "action", rename_all = "snake_case")]
pub enum AdminAction {
    Decide {
        request_id: String,
        approve: bool,
    },
    Permissions {
        peer_id: String,
        session_id: String,
        talk: Option<bool>,
        chat: Option<bool>,
    },
    Kick {
        peer_id: String,
        session_id: String,
    },
    Transfer {
        peer_id: String,
        session_id: String,
    },
    RevokeInvite,
}

pub fn publish(room: &RoomEntry) {
    let access = room.access.read();
    let _ = room.tx.send(crate::protocol::ServerMessage::RoomPolicy {
        policy: access.policy(room),
    });
    let admin = access
        .connected
        .iter()
        .find(|(_, token)| **token == access.admin)
        .map(|(id, _)| id.clone());
    let requests = access
        .pending
        .iter()
        .filter(|(_, p)| p.expires > Instant::now() && !p.reply.is_closed())
        .map(|(id, p)| PendingInfo {
            request_id: id.clone(),
            nickname: p.nickname.clone(),
        })
        .collect();
    let policy = access.policy(room);
    let invite = access.invite.clone();
    let recipient = admin.and_then(|id| room.peer_senders.get(&id).map(|s| s.value().clone()));
    drop(access);
    if let Some(sender) = recipient {
        sender.send(crate::protocol::ServerMessage::RoomAdminState {
            policy,
            invite,
            requests,
        });
    }
}

pub fn administer(
    room: &RoomEntry,
    sender: &str,
    command: AdminAction,
) -> Result<(), &'static str> {
    let mut access = room.access.write();
    if !access.is_admin(sender) {
        return Err("Only the room admin can do this");
    }
    match command {
        AdminAction::Decide {
            request_id,
            approve,
        } => {
            let pending = access
                .pending
                .remove(&request_id)
                .ok_or("Request expired")?;
            let result = if !approve {
                Err("Room admin declined your request".into())
            } else if pending.expires <= Instant::now() {
                Err("Approval request expired".into())
            } else if access.identities.len() >= MAX_IDENTITIES {
                Err("Room membership limit reached".into())
            } else {
                Ok(access.new_identity())
            };
            let _ = pending.reply.send(result);
        }
        AdminAction::RevokeInvite => {
            access.invite = capability();
        }
        command => {
            let (peer_id, session_id) = match &command {
                AdminAction::Permissions {
                    peer_id,
                    session_id,
                    ..
                }
                | AdminAction::Kick {
                    peer_id,
                    session_id,
                }
                | AdminAction::Transfer {
                    peer_id,
                    session_id,
                } => (peer_id, session_id),
                _ => unreachable!(),
            };
            if !room
                .peers
                .get(peer_id)
                .is_some_and(|peer| &peer.session_id == session_id)
            {
                return Err("Participant session expired");
            }
            let token = access
                .connected
                .get(peer_id)
                .cloned()
                .ok_or("Participant left")?;
            if token == access.admin {
                return Err("Transfer admin before changing your own membership");
            }
            match command {
                AdminAction::Permissions { talk, chat, .. } => {
                    let identity = access.identities.get_mut(&token).unwrap();
                    if let Some(talk) = talk {
                        identity.talk = talk;
                    }
                    if let Some(chat) = chat {
                        identity.chat = chat;
                    }
                }
                AdminAction::Kick { peer_id, .. } => {
                    access.identities.get_mut(&token).unwrap().kicked = true;
                    access.connected.remove(&peer_id);
                    room.peers.remove(&peer_id);
                    if let Some((_, recipient)) = room.peer_senders.remove(&peer_id) {
                        recipient.disconnect.notify_one();
                    }
                    // Clock host migration follows the existing membership rule,
                    // independently of admin capability transfer.
                    if *room.host_peer_id.read() == peer_id {
                        *room.host_peer_id.write() = room
                            .peers
                            .iter()
                            .map(|p| p.key().clone())
                            .min()
                            .unwrap_or_default();
                    }
                    let _ = room.tx.send(crate::protocol::ServerMessage::PeerLeft {
                        peer_id,
                        host_peer_id: room.host_peer_id.read().clone(),
                    });
                }
                AdminAction::Transfer { .. } => {
                    access.admin = token;
                    access.admin_connected();
                }
                _ => unreachable!(),
            }
        }
    }
    access.revision += 1;
    drop(access);
    publish(room);
    Ok(())
}
