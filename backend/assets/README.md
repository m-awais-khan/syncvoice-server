# Server status assets

The status page reuses SyncVoice's approved matte ink, ivory, amber and
Onest typography.

- `syncvoice-logo.png` is a byte-for-byte copy of
  `frontend/src/assets/syncvoice-logo.png`. Preserve the original yellow/cyan
  pixels and identity described in `docs/BRANDING.md`.
- `onest-latin.woff2` and `ONEST-OFL.txt` are copied from
  `frontend/public/fonts/`. The bundled license applies to this copy too.
- HTML and JavaScript are served by the backend with `Cache-Control: no-store`.
  A fresh, uncached runtime identity check runs on load, on browser back/forward
  restoration, and when the user presses Check again.

The page checks the browser's current route to the broker runtime endpoint.
Room admission, WebSocket transport, voice and media have separate acceptance
gates. The page has no periodic background traffic.
