fn main() {
    // Windows icons are PE resources. Rebuild them when branding changes,
    // rather than retaining the previous icon in Cargo's cached build output.
    println!("cargo:rerun-if-changed=icons/icon.ico");
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "runtime_info",
            "pick_media",
            "close_media",
            "open_validation_fixture",
            "finish_validation",
            "probe_surface",
            "close_probe_surface",
            "toggle_mobile_fullscreen",
            "probe_selected_libmpv",
            "native_playback",
            "controls_overlay",
            "microphone_access",
        ]),
    ))
    .expect("Tauri build configuration failed")
}
