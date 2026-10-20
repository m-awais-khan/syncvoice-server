# SyncVoice server

Backend-only Rust/Axum server for SyncVoice's native Windows and Android clients.
Each participant opens their own local video. This service carries room state,
signaling and playback/chat fallback; it does not receive or transcode movies.
Rooms are ephemeral and removed when the final peer leaves. No database is used.

## Render Free setup — current hosting target

The user switched to an existing Render account because Northflank requires a
payment card. Create a **Free Web Service**, native **Rust**, branch `main`, Root
Directory `backend`, Build Command `cargo build --release --locked`, Start Command
`./target/release/backend`, and health check `/api/runtime`. Try Singapore on the
Free plan, with Frankfurt as the fallback. No database or disk is needed.

Environment variables:

```env
SYNCVOICE_BROKER_MODE=server
SYNCVOICE_BROKER_PORT=10000
SYNCVOICE_ICE_POLICY=all
RUST_LOG=info,tower_http=warn
RUSTUP_TOOLCHAIN=1.99.1
```

Full steps and limits: [Render deployment](docs/RENDER_DEPLOYMENT.md).
Render Free can sleep after15 idle minutes and take about a minute to wake.
Do not enable paid resources. Deployment, relay and real-device cross-network
acceptance remain pending.

## Northflank free Sandbox setup — earlier attempt

Create one combined build/deployment service on **Northflank Cloud**, in the
**Europe West / London** free region selected for the initial Pakistan test.
Choose only a compute allocation included in Developer Sandbox. No GPU, database,
volume, BYOC cluster or paid upgrade is needed.

| Setting | Value |
| --- | --- |
| Repository branch | `main` |
| Build type | Buildpack |
| Build context | `/backend` |
| Builder | Paketo Jammy Base |
| Custom buildpack | `docker.io/paketocommunity/rust` |
| Build argument | `BP_CARGO_INSTALL_ARGS=--locked` (also the buildpack default) |
| Runtime process | Generated `backend` process; if a process selector is needed, choose `backend` |
| Public HTTP port | `10000`, with platform HTTPS and WebSocket support |
| Health check | HTTP `GET /api/runtime` on port `10000` |
| Instances | `1` (rooms are in process memory) |

Runtime variables:

```text
SYNCVOICE_BROKER_MODE=server
SYNCVOICE_BROKER_PORT=10000
RUST_LOG=info,tower_http=warn
SYNCVOICE_ICE_POLICY=all
```

These values configure the broker listener; they do not configure a voice relay.
If the platform supplies `PORT`, it is used in server mode when the explicit
SyncVoice port is absent. An occupied fixed server port fails startup rather than
silently choosing a different port.

## Voice across different networks

Configure actual free TURN credentials in the service's runtime secrets using
`SYNCVOICE_ICE_SERVERS_JSON` (format in `northflank.env.example`). Leave it unset
until valid credentials exist. Without TURN, signaling/actions may work while
voice cannot connect through some NATs. Do not put relay-provider management API
keys into ICE credentials or commit real secrets to GitHub.

Use `SYNCVOICE_ICE_POLICY=relay` only for a deliberate relay test with a configured
TURN server, then restore `all` for direct-first low-latency connections. Relay
configuration is loaded on startup; credential renewal is currently manual.

## Local build and checks

From `backend/`:

```sh
cargo test --locked
cargo clippy --all-targets --locked -- -D warnings
cargo fmt --check
cargo build --release --locked
```

For a native Linux build, set the runtime variables and run `target/release/backend`.
The buildpack installs a separate generated `backend` process; it does not retain
the Cargo target directory as the deployment command.

## Acceptance status

Local backend20/20 tests, static checks and client integration tests passed before
upload. A successful source upload is not a deployment or cross-network result.
Public HTTPS/WSS, Linux hosted build, real TURN routing, updated native clients,
audible voice and Windows Wi-Fi versus Android mobile-data playback still require
evidence. The existing installed app builds predate the relay configuration.

Server mode defers Drive: its endpoint is disabled and updated clients hide its
source form. The retained implementation is for later work. Limits are32 peers
per room and512 peers globally, with existing queue/message/rate bounds. Room
codes are shared invitations, not authenticated accounts or a complete public
abuse-control system. Keep this deployment scoped to private testing.

Further implementation notes: [PUBLIC_SERVER.md](docs/PUBLIC_SERVER.md).

Official setup references: [Northflank buildpacks](https://northflank.com/docs/v1/application/build/build-with-buildpacks),
[Paketo Rust](https://github.com/paketo-community/rust),
[Paketo Cargo options](https://github.com/paketo-community/cargo).
