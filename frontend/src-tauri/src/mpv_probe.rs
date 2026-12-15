//! Explicitly enabled development-only C API check, using only the current SAF
//! selection. Never accepts a library path, file path, URL or arbitrary command.
#[tauri::command]
pub async fn probe_selected_libmpv(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    token: String,
    render: Option<bool>,
) -> Result<serde_json::Value, String> {
    #[cfg(all(target_os = "android", debug_assertions, feature = "native-probe"))]
    {
        use tauri::Manager;
        let player = app.state::<crate::native_player::Player>();
        let _ownership = player.initialize.lock().await;
        if player.active() {
            return Err("Close room playback before running an independent probe".into());
        }
        let file = app
            .state::<crate::media::MediaAccess>()
            .clone_selected(&token)?;
        let rendered = render.unwrap_or(false);
        let surface = if rendered {
            Some(crate::android_surface::prepare(&window, false).await?)
        } else {
            None
        };
        let result = tauri::async_runtime::spawn_blocking(move || {
            use crate::mpv::{Client, Output};
            use std::time::{Duration, Instant};
            let output = surface.as_ref().map_or(Output::Headless, |surface| Output::NativeWindow(surface.surface.as_obj().as_raw() as usize as u64));
            let client = Client::new(std::path::Path::new("libmpv.so"), output)?;
            client.load_scoped(file)?;
            let deadline = Instant::now() + Duration::from_secs(15);
            while !client.snapshot().ready {
                if Instant::now() >= deadline {
                    return Err("libmpv decode readiness timed out".into());
                }
                std::thread::sleep(Duration::from_millis(25));
            }
            let loaded = client.snapshot();
            client.play()?;
            std::thread::sleep(Duration::from_millis(350));
            client.pause()?;
            let played = client.snapshot();
            if played.position <= loaded.position {
                return Err("Native timeline did not advance".into());
            }
            let seek = 600_f64.min(loaded.duration / 2.);
            client.seek(seek)?;
            let deadline = Instant::now() + Duration::from_secs(10);
            loop {
                let state = client.snapshot();
                if !state.seeking && (state.position - seek).abs() < 0.25 {
                    break;
                }
                if Instant::now() >= deadline {
                    return Err("Native distant seek timed out".into());
                }
                std::thread::sleep(Duration::from_millis(25));
            }
            for rate in [1.03, 0.97, 1.] {
                client.set_rate(rate)?;
            }
            client.set_volume(0.25)?;
            for track in loaded.tracks.iter().filter(|t| t.kind == "audio") {
                client.select_audio(track.id)?;
            }
            if let Some(track) = loaded.tracks.iter().find(|t| t.kind == "sub") {
                client.select_subtitle(Some(track.id))?;
            }
            if rendered {
                if let Some(track) = loaded.tracks.iter().find(|t| t.kind == "audio" && t.language.as_deref() == Some("en")) { client.select_audio(track.id)?; }
                if loaded.tracks.iter().any(|t| t.kind == "sub" && t.id == 3) { client.select_subtitle(Some(3))?; }
                client.set_volume(0.5)?;
                client.play()?;
                std::thread::sleep(Duration::from_secs(25));
                client.pause()?;
            }
            let result = serde_json::json!({
                "mode": if rendered { "in-process libmpv; owned Android Surface/audio output" } else { "in-process libmpv; headless decode/control only" },
                "clientApi": client.version(), "loaded": loaded, "played": played,
                "afterSeekAndTracks": client.snapshot(),
                "renderRequested": rendered, "audibleAudioVerified": false,
            });
            client.stop()?;
            Ok(result)
        })
        .await
        .map_err(|e| e.to_string());
        if rendered {
            crate::android_surface::close(&window);
        }
        result?
    }
    #[cfg(not(all(target_os = "android", debug_assertions, feature = "native-probe")))]
    {
        let _ = (app, window, token, render);
        Err("Native library probe is disabled in this build".into())
    }
}
