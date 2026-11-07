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

#[tokio::test]
async fn intentional_leave_returns_admin_to_desktop_even_if_the_socket_closed_first() {
    let state = create_state(None);
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    let router = backend::create_router(state.clone());
    let server = tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
    let client = reqwest::Client::new();
    let departure = |lease: &PeerLease| {
        serde_json::json!({
            "room_session_id": lease.room.session_id,
            "session_id": lease.peer.session_id,
            "resume_token": lease.resume_token,
        })
    };

    for socket_closed_first in [false, true] {
        let desktop = admitted(enter(&state, "handover", "desktop", request("create")));
        let mobile = admitted(enter(&state, "handover", "mobile", request("join")));
        administer(
            &desktop.room,
            "desktop",
            AdminAction::Transfer {
                peer_id: "mobile".into(),
                session_id: mobile.peer.session_id.clone(),
            },
        )
        .unwrap();
        let resume_mobile = resume(&mobile);
        let mut mobile = Some(mobile);
        let url = format!("http://{address}/api/rooms/handover/leave");
        let original = departure(mobile.as_ref().unwrap());
        let post = |body: serde_json::Value| {
            client
                .post(&url)
                .header("content-type", "application/json")
                .body(body.to_string())
                .send()
        };

        let mut forged = original.clone();
        forged["resume_token"] = "invalid".into();
        assert_eq!(post(forged).await.unwrap().status(), 204);
        assert!(desktop.room.access.read().is_admin("mobile"));

        drop(mobile.take());
        assert_eq!(
            desktop
                .room
                .access
                .read()
                .policy(&desktop.room)
                .admin_peer_id,
            None
        );
        mobile = Some(admitted(enter(
            &state,
            "handover",
            "mobile-reconnected",
            resume_mobile.clone(),
        )));
        assert_eq!(post(original).await.unwrap().status(), 204);
        assert!(desktop.room.access.read().is_admin("mobile-reconnected"));

        let payload = departure(mobile.as_ref().unwrap());
        if socket_closed_first {
            drop(mobile.take());
            assert_eq!(
                desktop
                    .room
                    .access
                    .read()
                    .policy(&desktop.room)
                    .admin_peer_id,
                None
            );
        }
        assert_eq!(post(payload.clone()).await.unwrap().status(), 204);
        assert!(desktop.room.access.read().is_admin("desktop"));
        assert_eq!(desktop.room.peers.len(), 1);
        assert_eq!(post(payload).await.unwrap().status(), 204);
        denied(
            enter(&state, "handover", "mobile-again", resume_mobile),
            "removed",
        );
        assert_eq!(post(departure(&desktop)).await.unwrap().status(), 204);
        let replacement = admitted(enter(&state, "handover", "new-owner", request("create")));
        assert_ne!(replacement.room.session_id, desktop.room.session_id);
        assert!(replacement.room.access.read().is_admin("new-owner"));
    }
    server.abort();
}

#[tokio::test(start_paused = true)]
async fn absent_admin_succeeds_in_admission_order_and_cannot_reclaim() {
    let state = create_state(None);
    let owner = admitted(enter(&state, "succession", "owner", request("create")));
    let recovery = resume(&owner);
    let first = admitted(enter(&state, "succession", "z-first", request("join")));
    let second = admitted(enter(&state, "succession", "a-second", request("join")));
    let second_recovery = resume(&second);
    drop(owner);
    tokio::time::advance(std::time::Duration::from_secs(29)).await;
    assert_eq!(
        first.room.access.read().policy(&first.room).admin_peer_id,
        None
    );
    tokio::time::advance(std::time::Duration::from_secs(1)).await;
    tokio::task::yield_now().await;
    assert!(first.room.access.read().is_admin("z-first"));
    let returned = admitted(enter(&state, "succession", "returned", recovery));
    assert!(!returned.room.access.read().is_admin("returned"));
    // Reconnect preserves the original admission order; an offline candidate is skipped.
    drop(second);
    let second = admitted(enter(
        &state,
        "succession",
        "second-rejoined",
        second_recovery,
    ));
    drop(returned);
    drop(first);
    tokio::time::advance(std::time::Duration::from_secs(30)).await;
    tokio::task::yield_now().await;
    assert!(second.room.access.read().is_admin("second-rejoined"));
}

#[tokio::test(start_paused = true)]
async fn admin_recovery_cancels_old_timer_and_empty_room_timer_cannot_affect_reused_code() {
    let state = create_state(None);
    let owner = admitted(enter(&state, "recover", "owner", request("create")));
    let guest = admitted(enter(&state, "recover", "guest", request("join")));
    let recovery = resume(&owner);
    drop(owner);
    tokio::time::advance(std::time::Duration::from_secs(20)).await;
    let owner = admitted(enter(&state, "recover", "returned", recovery));
    tokio::time::advance(std::time::Duration::from_secs(15)).await;
    tokio::task::yield_now().await;
    assert!(owner.room.access.read().is_admin("returned"));
    let old_epoch = owner.room.session_id.clone();
    drop(owner);
    drop(guest);
    assert!(state.rooms.is_empty());
    let next = admitted(enter(&state, "recover", "new-owner", request("create")));
    assert_ne!(next.room.session_id, old_epoch);
    tokio::time::advance(std::time::Duration::from_secs(40)).await;
    tokio::task::yield_now().await;
    assert!(next.room.access.read().is_admin("new-owner"));
}

#[tokio::test(start_paused = true)]
async fn succession_skips_disconnected_members_and_preserves_private_requests_permissions() {
    let state = create_state(None);
    let mut req = request("create");
    req.private = true;
    let owner = admitted(enter(&state, "private-succession", "owner", req));
    let mut req = request("join");
    req.invite = Some(owner.room.access.read().invite.clone());
    let first = admitted(enter(&state, "private-succession", "first", req.clone()));
    let second = admitted(enter(&state, "private-succession", "second", req));
    administer(
        &owner.room,
        "owner",
        AdminAction::Permissions {
            peer_id: "second".into(),
            session_id: second.peer.session_id.clone(),
            talk: Some(false),
            chat: Some(false),
        },
    )
    .unwrap();
    let mut req = request("join");
    req.request_access = true;
    let (pending_id, mut pending) = match enter(&state, "private-succession", "waiting", req) {
        Err(Rejection::Pending {
            request_id,
            receiver,
        }) => (request_id, receiver),
        _ => panic!("expected pending"),
    };
    drop(first);
    drop(owner);
    tokio::time::advance(std::time::Duration::from_secs(30)).await;
    tokio::task::yield_now().await;
    assert!(second.room.access.read().is_admin("second"));
    let policy = second.room.access.read().policy(&second.room);
    assert!(policy.private);
    assert!(!policy.members[0].talk);
    assert!(!policy.members[0].chat);
    assert!(matches!(
        pending.try_recv(),
        Err(tokio::sync::oneshot::error::TryRecvError::Empty)
    ));
    administer(
        &second.room,
        "second",
        AdminAction::Decide {
            request_id: pending_id,
            approve: true,
        },
    )
    .unwrap();
    assert!(pending.await.unwrap().is_ok());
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
