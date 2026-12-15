# Self-Hosting the SyncVoice Server

The SyncVoice backend (`backend/`) is a lightweight **Rust / Axum** signaling and room-coordination server. It keeps all room state in memory — **no database, no file storage, and no video streaming** go through the server.

## Deploy on Render (Free Tier)

1. Fork or connect this repository in Render and click **New → Web Service**.
2. Use these settings:

| Setting | Value |
| --- | --- |
| **Language / Runtime** | Rust |
| **Branch** | `main` |
| **Root Directory** | `backend` |
| **Build Command** | `cargo build --release --locked` |
| **Start Command** | `./target/release/backend` |
| **Instance Type** | Free |
| **Health Check Path** | `/api/runtime` |

3. Set these environment variables:

```env
SYNCVOICE_BROKER_MODE=server
SYNCVOICE_BROKER_PORT=10000
SYNCVOICE_ICE_POLICY=all
RUST_LOG=info,tower_http=warn
RUSTUP_TOOLCHAIN=1.99.1
```

4. Once live, open `https://<your-service>.onrender.com/` to see the built-in status page, or `GET /api/runtime` to verify the JSON identity endpoint.

> **Free-tier note:** Render Free spins down after ~15 minutes of inactivity and takes ~1 minute to cold-start on the next connection. Restarting the server clears in-memory rooms and clients reconnect automatically.

## Voice Across Different Networks (Optional TURN Relay)

WebRTC connects peers directly whenever possible (`SYNCVOICE_ICE_POLICY=all`). On restrictive NATs or mobile networks where direct P2P fails, configure a STUN/TURN list in your server's runtime secrets using `SYNCVOICE_ICE_SERVERS_JSON`:

```env
SYNCVOICE_ICE_SERVERS_JSON=[{"urls":["stun:stun.l.google.com:19302"]},{"urls":["turn:your-turn-host:3478?transport=udp","turn:your-turn-host:3478?transport=tcp"],"username":"YOUR_TURN_USERNAME","credential":"YOUR_TURN_PASSWORD"}]
```

Keep TURN credentials in your hosting provider's secret environment variables — never commit them into the repository or client config.

## Pointing Clients to Your Server

- **Permanent build default:** Update `config/connection.json` (`publicBrokerUrl`) and rebuild the desktop/Android app.
- **Per-launch override (desktop):** Set `SYNCVOICE_BROKER_URL=https://your-broker.example.com` before launching SyncVoice, or run:

```powershell
node scripts/start.mjs windows --mode=remote --broker=https://your-broker.example.com
```

## Running Locally or Over LAN

Build and run the standalone binary from `backend/`:

```powershell
cd backend
cargo build --release --locked
```

See `.env.runtime.example` for all supported `SYNCVOICE_*` environment variables (`private`, `lan`, `remote`, and `server` modes).
