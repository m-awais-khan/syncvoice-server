# Render free deployment

Updated2026-10-21, Asia/Karachi. The user has a Render account and switched back
to Render because Northflank requires a payment card. Free hosting only remains
the constraint. **No Render service or public endpoint has been verified yet.**

## Service settings

In the existing Render account, choose New → Web Service. Connect GitHub and grant
access only to the private `m-awais-khan/syncvoice-server` repository.

| Field | Value |
| --- | --- |
| Name | `syncvoice-server` (or another available name) |
| Branch | `main` |
| Language/runtime | Rust |
| Region | Singapore if offered on the Free plan; Frankfurt fallback |
| Root Directory | `backend` |
| Build Command | `cargo build --release --locked` |
| Start Command | `./target/release/backend` |
| Instance type | Free |
| Health Check Path | `/api/runtime` |

Root Directory is `backend`, relative to the repository root. The build and start
commands run inside it. This uses Render's native Rust runtime, with no buildpack
or Dockerfile configuration.

Add these environment variables:

```env
SYNCVOICE_BROKER_MODE=server
SYNCVOICE_BROKER_PORT=10000
SYNCVOICE_ICE_POLICY=all
RUST_LOG=info,tower_http=warn
RUSTUP_TOOLCHAIN=1.99.1
```

`RUSTUP_TOOLCHAIN` pins the compiler to the version currently installed in the
development workspace. Render officially supports this variable. The explicit
broker port matches Render's default10000; the broker also supports Render's
`PORT` when the explicit SyncVoice port is absent. It binds IPv4 interfaces in
server mode. Leave pre-deploy commands, disks, secret files, databases and paid
resources unset. `BP_CARGO_INSTALL_ARGS` was for Northflank's buildpack and is not
needed for this native build command.

Choose Free and review the cost before deploying. Render may require an account
verification/payment step; if this account asks for a card, stop and report it.
No card-free eligibility guarantee has been established from the dashboard.

## Verification after the first deploy

1. Wait for a successful build and Live status. Retain the first compiler/build
   error if it fails; do not guess or change the application to another language.
2. Copy the actual HTTPS onrender.com address. Open `/api/runtime` and verify JSON
   with service `syncvoice-broker`, protocolVersion1 and an instance UUID. An HTTP
   response alone is insufficient; a real WSS room connection must also pass.
3. Configure a real free TURN account using `SYNCVOICE_ICE_SERVERS_JSON` in runtime
   secrets. No provider API key belongs in the client or repository. The broker
   by itself does not establish voice across restrictive NATs.
4. Rebuild Windows and native Android clients with the known public default
   endpoint and relay support. Current installed binaries predate the shared
   relay configuration. Verify the phone on mobile data and Windows on Wi-Fi:
   local files, fingerprint, actions, chat, audible voice, reconnect and drift.
5. Prove TURN with relay-only policy and selected ICE candidate evidence, then
   restore `all` for direct-first low latency. No real relay/device acceptance is
   implied by uploading source or selecting the host.

The service keeps only ephemeral room/signaling state in RAM. Movies stay on the
participants' devices. Server mode defers Drive. No database is needed.

## Free-tier limits

Render documents idle spin-down after15 minutes without inbound HTTP/WebSocket
traffic and approximately one minute to wake. This is connection startup delay;
in-session command timing and physical playback drift still need measurement.
There is no always-on or production reliability claim. Normal room traffic is
allowed; do not add artificial traffic to evade free-tier policy. Restarting the
service drops ephemeral rooms, and clients must reconnect.

The Free tier includes750 instance hours per workspace/month and bandwidth/build
allowances. Without a payment method, Render documents suspending services or
builds when relevant allowances are exhausted. No paid upgrade is authorized.

Official references: [Rust deployment](https://render.com/docs/deploy-rocket-rust),
[monorepo root directory](https://render.com/docs/monorepo-support),
[Rust toolchain](https://render.com/docs/rust-toolchain),
[regions](https://render.com/docs/regions),
[free-tier limitations](https://render.com/docs/free).

Exact next action: create the Free Rust Web Service from the existing private
repository with these settings; inspect its first build and verify the actual
public identity/WSS endpoint before configuring relay and rebuilding clients.
