use backend::{
    admission::{administer, AdminAction, EnterRequest, Rejection},
    create_state,
    state::{PeerLease, SharedState},
};
use std::sync::{Arc, Barrier};
fn request(intent: &str) -> EnterRequest {
    EnterRequest {
        intent: intent.into(),
        ..Default::default()
    }
}
fn enter(
    state: &SharedState,
    room: &str,
    peer: &str,
    req: EnterRequest,
) -> Result<PeerLease, Rejection> {
    PeerLease::enter(state.clone(), room.into(), peer.into(), peer.into(), req)
}
fn admitted(value: Result<PeerLease, Rejection>) -> PeerLease {
    match value {
        Ok(lease) => lease,
        Err(Rejection::Denied(reason)) => panic!("{reason}"),
        _ => panic!("unexpected pending"),
    }
}
fn denied(value: Result<PeerLease, Rejection>, text: &str) {
    assert!(matches!(value,Err(Rejection::Denied(reason)) if reason.contains(text)));
}
fn resume(lease: &PeerLease) -> EnterRequest {
    EnterRequest {
        intent: "join".into(),
        resume_token: Some(lease.resume_token.clone()),
        room_session_id: Some(lease.room.session_id.clone()),
        ..Default::default()
    }
}

#[test]
fn concurrent_create_has_exactly_one_creator_and_empty_code_is_reusable() {
    let state = create_state(None);
    let barrier = Arc::new(Barrier::new(2));
    let handles: Vec<_> = (0..2)
        .map(|n| {
            let state = state.clone();
            let barrier = barrier.clone();
            std::thread::spawn(move || {
                barrier.wait();
                enter(&state, "atomic", &n.to_string(), request("create"))
            })
        })
        .collect();
    let results: Vec<_> = handles.into_iter().map(|t| t.join().unwrap()).collect();
    assert_eq!(results.iter().filter(|r| r.is_ok()).count(), 1);
    assert!(results
        .iter()
        .any(|r| matches!(r, Err(Rejection::Denied("This room is already running")))));
    drop(results);
    assert!(state.rooms.is_empty());
    let next = admitted(enter(&state, "atomic", "next", request("create")));
    assert!(next.room.access.read().is_admin("next"));
}
#[test]
fn join_never_creates_and_rooms_are_isolated() {
    let state = create_state(None);
    denied(enter(&state, "missing", "a", request("join")), "not found");
    assert!(state.rooms.is_empty());
    let a = admitted(enter(&state, "a", "same", request("create")));
    let b = admitted(enter(&state, "b", "same", request("create")));
    assert_ne!(a.room.session_id, b.room.session_id);
    denied(enter(&state, "b", "other", resume(&a)), "session expired");
}
#[tokio::test]
async fn private_requests_are_hidden_bounded_approved_or_rejected() {
    let state = create_state(None);
    let mut req = request("create");
    req.private = true;
    let owner = admitted(enter(&state, "private", "owner", req));
    denied(
        enter(&state, "private", "outsider", request("join")),
        "Private room",
    );
    let pending = |id: &str| {
        let mut req = request("join");
        req.request_access = true;
        match enter(&state, "private", id, req) {
            Err(Rejection::Pending {
                request_id,
                receiver,
            }) => (request_id, receiver),
            _ => panic!("expected pending"),
        }
    };
    let (id, rx) = pending("guest");
    assert_eq!(owner.room.peers.len(), 1);
    assert!(administer(
        &owner.room,
        "guest",
        AdminAction::Decide {
            request_id: id.clone(),
            approve: true
        }
    )
    .is_err());
    administer(
        &owner.room,
        "owner",
        AdminAction::Decide {
            request_id: id,
            approve: true,
        },
    )
    .unwrap();
    let token = rx.await.unwrap().unwrap();
    let mut req = request("join");
    req.resume_token = Some(token);
    req.room_session_id = Some(owner.room.session_id.clone());
    let guest = admitted(enter(&state, "private", "guest", req));
    assert!(!guest.room.access.read().is_admin("guest"));
    let (id, rx) = pending("rejected");
    administer(
        &owner.room,
        "owner",
        AdminAction::Decide {
            request_id: id,
            approve: false,
        },
    )
    .unwrap();
    assert!(rx.await.unwrap().unwrap_err().contains("declined"));
    let held: Vec<_> = (0..16).map(|n| pending(&format!("pending-{n}"))).collect();
    let mut req = request("join");
    req.request_access = true;
    denied(enter(&state, "private", "full", req), "queue is full");
    drop(held);
    let (_, rx) = pending("after-cancel");
    drop(rx);
}
#[test]
fn invite_is_access_only_and_rotation_rejects_replay() {
    let state = create_state(None);
    let mut req = request("create");
    req.private = true;
    let owner = admitted(enter(&state, "invite", "owner", req));
    let old = owner.room.access.read().invite.clone();
    let mut req = request("join");
    req.invite = Some(old.clone());
    let guest = admitted(enter(&state, "invite", "guest", req));
    assert!(!guest.room.access.read().is_admin("guest"));
    administer(&owner.room, "owner", AdminAction::RevokeInvite).unwrap();
    let mut req = request("join");
    req.invite = Some(old);
    denied(enter(&state, "invite", "replay", req), "revoked");
}
#[tokio::test]
async fn mandatory_approval_applies_even_with_valid_invite_and_expired_requests_fail() {
    let state = create_state(None);
    let mut req = request("create");
    req.private = true;
    req.approval_required = true;
    let owner = admitted(enter(&state, "approval", "owner", req));
    let mut req = request("join");
    req.invite = Some(owner.room.access.read().invite.clone());
    req.request_access = true;
    let (id, rx) = match enter(&state, "approval", "guest", req) {
        Err(Rejection::Pending {
            request_id,
            receiver,
        }) => (request_id, receiver),
        _ => panic!(),
    };
    owner
        .room
        .access
        .write()
        .pending
        .get_mut(&id)
        .unwrap()
        .expires = std::time::Instant::now();
    administer(
        &owner.room,
        "owner",
        AdminAction::Decide {
            request_id: id,
            approve: true,
        },
    )
    .unwrap();
    assert!(rx.await.unwrap().is_err());
}
#[test]
fn admin_recovery_and_transfer_are_independent_of_clock_host() {
    let state = create_state(None);
    let owner = admitted(enter(&state, "room", "owner", request("create")));
    let guest = admitted(enter(&state, "room", "guest", request("join")));
    let recovery = resume(&owner);
    drop(owner);
    assert_eq!(*guest.room.host_peer_id.read(), "guest");
    assert!(!guest.room.access.read().is_admin("guest"));
    let owner = admitted(enter(&state, "room", "recovered", recovery));
    assert!(owner.room.access.read().is_admin("recovered"));
    assert_eq!(*owner.room.host_peer_id.read(), "guest");
    administer(
        &owner.room,
        "recovered",
        AdminAction::Transfer {
            peer_id: "guest".into(),
            session_id: guest.peer.session_id.clone(),
        },
    )
    .unwrap();
    assert!(!owner.room.access.read().is_admin("recovered"));
    assert!(guest.room.access.read().is_admin("guest"));
    assert!(administer(&owner.room, "recovered", AdminAction::RevokeInvite).is_err());
}
#[test]
fn permissions_require_admin_and_exact_session_and_kick_revokes_reconnect() {
    let state = create_state(None);
    let owner = admitted(enter(&state, "room", "owner", request("create")));
    let guest = admitted(enter(&state, "room", "guest", request("join")));
    assert!(administer(&owner.room, "guest", AdminAction::RevokeInvite).is_err());
    assert!(administer(
        &owner.room,
        "owner",
        AdminAction::Permissions {
            peer_id: "guest".into(),
            session_id: "old".into(),
            talk: Some(false),
            chat: Some(false)
        }
    )
    .is_err());
    administer(
        &owner.room,
        "owner",
        AdminAction::Permissions {
            peer_id: "guest".into(),
            session_id: guest.peer.session_id.clone(),
            talk: Some(false),
            chat: Some(false),
        },
    )
    .unwrap();
    let policy = owner.room.access.read().policy(&owner.room);
    let member = policy
        .members
        .iter()
        .find(|p| p.peer_id == "guest")
        .unwrap();
    assert!(!member.talk && !member.chat);
    let recovery = resume(&guest);
    administer(
        &owner.room,
        "owner",
        AdminAction::Kick {
            peer_id: "guest".into(),
            session_id: guest.peer.session_id.clone(),
        },
    )
    .unwrap();
    assert!(!owner.room.peers.contains_key("guest"));
    assert!(!owner.room.peer_senders.contains_key("guest"));
    denied(enter(&state, "room", "renamed", recovery), "removed");
    drop(guest);
    assert_eq!(owner.room.peers.len(), 1);
}
#[tokio::test]
async fn last_admitted_peer_deletes_room_and_rejects_pending_requests() {
    let state = create_state(None);
    let mut req = request("create");
    req.private = true;
    let owner = admitted(enter(&state, "room", "owner", req));
    let epoch = owner.room.session_id.clone();
    let mut req = request("join");
    req.request_access = true;
    let rx = match enter(&state, "room", "guest", req) {
        Err(Rejection::Pending { receiver, .. }) => receiver,
        _ => panic!(),
    };
    drop(owner);
    assert!(state.rooms.is_empty());
    assert_eq!(rx.await.unwrap().unwrap_err(), "Room closed");
    let next = admitted(enter(&state, "room", "new", request("create")));
    assert_ne!(epoch, next.room.session_id);
}
