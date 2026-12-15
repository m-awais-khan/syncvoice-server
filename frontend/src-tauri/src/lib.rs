use serde::Serialize;
use tauri::Manager;
mod android_surface;
mod media;
mod mobile;
pub mod mpv;
mod mpv_probe;
mod native_player;
mod native_probe;

fn trusted_app_origin(url: &tauri::Url, development: Option<&tauri::Url>) -> bool {
    let bundled = (url.scheme() == "http"
        && url.host_str() == Some("tauri.localhost")
        && url.port().is_none())
        || (url.scheme() == "tauri" && url.host_str() == Some("localhost"));
    bundled || development.is_some_and(|dev| dev.origin() == url.origin())
}

#[cfg(test)]
mod permission_tests {
    use super::trusted_app_origin;
    #[test]
    fn navigation_accepts_only_app_and_exact_development_origins() {
        let dev = tauri::Url::parse("http://127.0.0.1:1420").unwrap();
        for url in [
            "http://tauri.localhost/",
            "tauri://localhost/",
            "http://127.0.0.1:1420/room",
        ] {
            assert!(trusted_app_origin(
                &tauri::Url::parse(url).unwrap(),
                Some(&dev)
            ));
        }
        for url in [
            "https://example.com/",
            "http://tauri.localhost.evil/",
            "http://tauri.localhost:4000/",
            "http://127.0.0.1:1421/",
            "https://tauri.localhost/",
        ] {
            assert!(!trusted_app_origin(
                &tauri::Url::parse(url).unwrap(),
                Some(&dev)
            ));
        }
        assert!(!trusted_app_origin(&dev, None));
    }
    #[cfg(not(target_os = "android"))]
    #[test]
    fn remote_configuration_accepts_only_explicit_root_broker_addresses() {
        assert_eq!(
            super::remote_broker_url("https://example.com:444/").unwrap(),
            "https://example.com:444"
        );
        for value in [
            "file:///private",
            "http://user:pass@host/",
            "http://host/path",
            "http://host/?token=secret",
            "http://host/#fragment",
            "",
        ] {
            assert!(super::remote_broker_url(value).is_err());
        }
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct RuntimeInfo {
    platform: &'static str,
    broker_http_url: Option<String>,
    native_playback: bool,
    broker_mode: String,
    broker_instance_id: Option<String>,
    advertised_broker_http_url: Option<String>,
}

fn public_broker_url() -> String {
    #[derive(serde::Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct ConnectionDefaults {
        public_broker_url: String,
    }
    serde_json::from_str::<ConnectionDefaults>(include_str!("../../../config/connection.json"))
        .expect("Bundled connection configuration must be valid")
        .public_broker_url
}

#[cfg(not(target_os = "android"))]
fn remote_broker_url(value: &str) -> Result<String, String> {
    let url = tauri::Url::parse(value).map_err(|_| "Invalid SYNCVOICE_BROKER_URL")?;
    if !["http", "https"].contains(&url.scheme())
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.path() != "/"
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err("SYNCVOICE_BROKER_URL must be a root http(s) address without credentials, query or fragment".into());
    }
    Ok(url.origin().ascii_serialization())
}

#[tauri::command]
fn runtime_info(info: tauri::State<'_, RuntimeInfo>) -> RuntimeInfo {
    info.inner().clone()
}

#[cfg(not(target_os = "android"))]
struct BrokerOwner(std::sync::Mutex<Option<backend::embedded::EmbeddedBroker>>);

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        // Keep executable navigation local. Permission callbacks run on Android's
        // UI thread: querying webview.url() here deadlocks Wry's GetUrl channel.
        .plugin(
            tauri::plugin::Builder::<_, ()>::new("local-navigation")
                .on_navigation(|webview, url| {
                    let config = webview.app_handle().config();
                    trusted_app_origin(
                        url,
                        if cfg!(debug_assertions) {
                            config.build.dev_url.as_ref()
                        } else {
                            None
                        },
                    )
                })
                .on_webview_ready(|webview| {
                    #[cfg(windows)]
                    if let Err(error) = webview.with_webview(|native| {
                        // This runs on WebView2's UI thread. Disable only the
                        // browser menu; app-owned contextmenu events still work.
                        let result = unsafe {
                            native.controller().CoreWebView2().and_then(|core| {
                                let settings = core.Settings()?;
                                settings.SetAreDefaultContextMenusEnabled(false)?;
                                let mut enabled = Default::default();
                                settings.AreDefaultContextMenusEnabled(&mut enabled)?;
                                Ok(enabled.as_bool())
                            })
                        };
                        match result {
                            Ok(false) => {
                                #[cfg(debug_assertions)]
                                println!("SYNCVOICE_WINDOWS_CONTEXT_MENU_ENABLED false");
                            }
                            Ok(true) => {
                                eprintln!("Windows did not disable the browser context menu")
                            }
                            Err(error) => {
                                eprintln!("Unable to disable the browser context menu: {error}")
                            }
                        }
                    }) {
                        eprintln!("Unable to configure the Windows webview: {error}");
                    }
                    #[cfg(not(windows))]
                    let _ = webview;
                })
                .build(),
        )
        .on_permission_request(|webview, kind| {
            use tauri::webview::{PermissionKind, PermissionResponse};
            if webview.label() == "main" && matches!(kind, PermissionKind::Microphone) {
                PermissionResponse::Default
            } else {
                PermissionResponse::Deny
            }
        })
        .manage(media::MediaAccess::default())
        .manage(media::ValidationSelection::default())
        .manage(native_player::Player::default())
        .on_window_event(|window, event| {
            if matches!(event, tauri::WindowEvent::Resized(_)) {
                native_player::resize(window);
            }
        })
        .register_asynchronous_uri_scheme_protocol("media", |context, request, responder| {
            let access = context
                .app_handle()
                .state::<media::MediaAccess>()
                .inner()
                .clone();
            tauri::async_runtime::spawn_blocking(move || {
                responder.respond(media::respond(&access, request))
            });
        })
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            runtime_info,
            media::pick_media,
            media::close_media,
            media::open_validation_fixture,
            media::finish_validation,
            native_probe::probe_surface,
            native_probe::close_probe_surface,
            mobile::toggle_mobile_fullscreen,
            mobile::microphone_access,
            mpv_probe::probe_selected_libmpv,
            native_player::native_playback,
            native_player::controls_overlay
        ])
        .setup(|app| {
            #[cfg(windows)]
            if let (Some(window), Some(icon)) =
                (app.get_webview_window("main"), app.default_window_icon())
            {
                window.set_icon(icon.clone())?;
            }
            #[cfg(not(target_os = "android"))]
            {
                let mode =
                    std::env::var("SYNCVOICE_BROKER_MODE").unwrap_or_else(|_| "remote".into());
                let (broker, url, instance, advertised) = if mode == "remote" {
                    let url = remote_broker_url(
                        &std::env::var("SYNCVOICE_BROKER_URL")
                            .unwrap_or_else(|_| public_broker_url()),
                    )
                    .map_err(std::io::Error::other)?;
                    let instance = std::env::var("SYNCVOICE_BROKER_INSTANCE_ID").ok();
                    if let Some(id) = &instance {
                        uuid::Uuid::parse_str(id).map_err(std::io::Error::other)?;
                    }
                    (None, url, instance, None)
                } else {
                    let broker = tauri::async_runtime::block_on(
                        backend::embedded::EmbeddedBroker::start_with(
                            backend::runtime::BrokerConfig::from_env()?,
                        ),
                    )?;
                    let endpoint = broker.endpoint().clone();
                    (
                        Some(broker),
                        endpoint.http_url,
                        Some(endpoint.instance_id),
                        endpoint.advertised_http_url,
                    )
                };
                let info = RuntimeInfo {
                    platform: "windows",
                    broker_http_url: Some(url),
                    native_playback: native_player::available(),
                    broker_mode: mode,
                    broker_instance_id: instance,
                    advertised_broker_http_url: advertised,
                };
                println!("SYNCVOICE_RUNTIME_READY {}", serde_json::to_string(&info)?);
                app.manage(info);
                app.manage(BrokerOwner(std::sync::Mutex::new(broker)));
            }
            #[cfg(target_os = "android")]
            app.manage(RuntimeInfo {
                platform: "android",
                broker_http_url: Some(public_broker_url()),
                native_playback: native_player::available(),
                broker_mode: "remote".into(),
                broker_instance_id: None,
                advertised_broker_http_url: None,
            });
            Ok(())
        });
    let app = builder
        .build(tauri::generate_context!())
        .expect("Unable to start SyncVoice native shell");
    app.run(|handle, event| {
        #[cfg(not(target_os = "android"))]
        if let tauri::RunEvent::Exit = event {
            let broker = handle
                .state::<BrokerOwner>()
                .0
                .lock()
                .expect("broker owner poisoned")
                .take();
            if let Some(broker) = broker {
                tauri::async_runtime::block_on(broker.shutdown());
            }
        }
        #[cfg(target_os = "android")]
        let _ = (handle, event);
    });
}
