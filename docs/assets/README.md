# Bundled Assets & Provenance

All UI artwork and fonts are bundled locally inside the application — SyncVoice makes no runtime requests to external font or image CDNs.

## Welcome Illustrations

Three original 1200×800 WebP scenes are bundled under `frontend/src/assets/`:

| Asset | Prompt Record | Size (bytes) |
| --- | --- | ---: |
| `welcome-movie-night.webp` | `welcome-scene-3.prompt.txt` | 111,724 |
| `welcome-space-adventure.webp` | `welcome-scene-1.prompt.txt` | 127,478 |
| `welcome-rooftop-cinema.webp` | `welcome-scene-2.prompt.txt` | 128,050 |

Each image has a matching `.webp.json` metadata sidecar and prompt record in this folder. These scenes are illustrative cinema artwork bundled for the welcome screen.

## Onest Typeface

- **Bundled file:** `frontend/public/fonts/Onest-Variable-Latin.woff2` (and `backend/assets/onest-latin.woff2` for the broker status page)
- **License:** SIL Open Font License 1.1 — full license text in [ONEST-OFL.txt](ONEST-OFL.txt)
- **Source & checksum:** Recorded in [onest-source.json](onest-source.json)

## Application Icon

The SyncVoice icon (`frontend/src/assets/syncvoice-logo.png`, derived desktop/Android icons under `frontend/src-tauri/icons/`, and status page icon in `backend/assets/syncvoice-logo.png`) is bundled locally with the repository.
