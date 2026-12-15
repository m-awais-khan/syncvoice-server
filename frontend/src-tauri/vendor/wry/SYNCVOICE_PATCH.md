# Wry 0.57.0 Android range patch

Base: crates.io wry 0.57.0, with its original MIT/Apache-2.0 licenses retained.
Only RustWebViewClient.kt differs from the crate source.
Upstream: https://github.com/tauri-apps/wry/pull/1865
Commit: b6bef4124469d0525f604961c187123ae8a2e469
Patched file SHA-256: e02513e3f4e16a8f1cd6b21c3a332f4f9f04528a30d390d4c7e2077f0c7a0f9d

Android WebView otherwise skips an already-sliced 206 body again. This wrapper supplies a virtual skip prefix without allocating file-sized padding. SyncVoice's 2 MiB bounded reads remain unchanged. Remove this local patch when a compatible published Wry release includes the fix and the device range regression passes.
