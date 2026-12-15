# Bundled welcome assets

## ART-001 movie/anime scenes (2026-11-01)

The user retained the welcome layout but rejected the riverside artwork as
unrelated to the product, requesting3–4 rotating movie/anime images. Three
original illustrations were created with the built-in image_gen tool, without
references, existing franchise characters or third-party artwork:

| Shipping asset | Exact prompt |1200x800 WebP bytes|
| --- | --- | ---: |
|welcome-movie-night.webp|welcome-scene-3.prompt.txt|111724|
|welcome-space-adventure.webp|welcome-scene-1.prompt.txt|127478|
|welcome-rooftop-cinema.webp|welcome-scene-2.prompt.txt|128050|

Sources are1536x1024 PNGs in the local Codex generated_images folder. Shipping
copies are encoded with ffmpeg/libwebp quality76, total367252bytes. Each WebP
has an exact-prompt provenance sidecar. Artwork is illustrative, not a claim
that SyncVoice provides a movie catalog or streams these fictional films.

Rotation starts with Movie night, then Space adventure and Rooftop cinema.
Images are bundled and no remote request is needed. See PRE_RELEASE_TESTING.md
for behavior and actual verification. This records creation/origin, not a claim
of exclusive copyright.

## Historical Phase6 riverside illustration

`frontend/src/assets/welcome-riverside.webp` is an original AI-generated image
created for this project using the built-in image_gen tool on2026-11-01. No
reference images, existing characters, third-party artwork or franchise imagery
were supplied. The exact generation instruction is in welcome-riverside.prompt.txt.
The generated1536x1024 PNG remains in the local Codex generated_images folder;
the former shipping image was an opaque1200x800 WebP, encoded by ffmpeg at
quality76. ART-001 removes that image/sidecar from shipping assets; this prompt
record remains as historical provenance for the Phase6 baseline.

## Onest typeface

The variable Latin WOFF2 is bundled under frontend/public/fonts/. Its official
Google Fonts source, byte size and checksum are in onest-source.json. The
complete SIL Open Font License is in ONEST-OFL.txt. Other scripts use the
platform's fallback font. No runtime Google Fonts request is made by the app.

## Existing logo

The existing frontend/src/assets/syncvoice-logo.png is retained from the
user-approved SyncVoice branding. Its pixels and placement as the app mark
are preserved. No new third-party logo was sourced.
