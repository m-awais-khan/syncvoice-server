//! Native control boundary. A bounded queue wakes the one libmpv owner directly;
//! video/audio never pass through WebView IPC. Source access stays token-scoped.
use serde::{Deserialize, Serialize};
use std::sync::{Mutex, mpsc};
use tauri::{Emitter, Manager};

pub fn available() -> bool {
    if std::env::var_os("SYNCVOICE_WEBVIEW_BASELINE").is_some() {
        return false;
    }
    #[cfg(windows)]
    {
        library().is_some()
    }
    #[cfg(all(target_os = "android", debug_assertions, feature = "native-probe"))]
    {
        true
    }
    #[cfg(not(any(
        windows,
        all(target_os = "android", debug_assertions, feature = "native-probe")
    )))]
    {
        false
    }
}
fn library() -> Option<std::path::PathBuf> {
    #[cfg(target_os = "android")]
    {
        Some(std::path::PathBuf::from("libmpv.so"))
    }
    #[cfg(windows)]
    {
        resolve_windows_library(std::env::current_exe().ok().as_deref())
    }
    #[cfg(not(any(windows, target_os = "android")))]
    {
        None
    }
}
#[cfg(windows)]
fn resolve_windows_library(current_exe: Option<&std::path::Path>) -> Option<std::path::PathBuf> {
    if let Some(dir) = current_exe.and_then(|exe| exe.parent()) {
        for candidate in [
            dir.join("libmpv-2.dll"),
            dir.join("resources").join("libmpv-2.dll"),
        ] {
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    #[cfg(debug_assertions)]
    {
        let dev = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../.tools/libmpv-win-20261020/libmpv-2.dll");
        if dev.is_file() {
            return Some(dev);
        }
    }
    None
}
struct Viewport {
    handle: usize,
    #[cfg(all(target_os = "android", debug_assertions, feature = "native-probe"))]
    _surface: crate::android_surface::Surface,
}
#[derive(Default)]
pub struct Player {
    owner: Mutex<Option<Owner>>,
    controls: Mutex<ControlsPresentation>,
    pub(crate) initialize: tokio::sync::Mutex<()>,
}

#[derive(Clone, Copy, Default, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
#[repr(u8)]
pub(crate) enum ControlsLayout {
    #[default]
    Dock,
    Chat,
    Overlay,
}

#[derive(Clone, Copy, Deserialize)]
pub(crate) struct PanelBounds {
    #[cfg(windows)]
    left: i32,
    #[cfg(windows)]
    top: i32,
    #[cfg(windows)]
    right: i32,
    #[cfg(windows)]
    bottom: i32,
    #[cfg(windows)]
    diameter: i32,
}

#[derive(Clone, Copy, Default)]
struct ControlsPresentation {
    mode: ControlsLayout,
    #[cfg(windows)]
    panel: Option<PanelBounds>,
}

impl Player {
    fn controls_presentation(&self) -> ControlsPresentation {
        self.controls.lock().map(|state| *state).unwrap_or_default()
    }
}

/// Refit the owned native viewport without replacing its source or decoder.
#[tauri::command]
pub async fn controls_overlay(
    window: tauri::WebviewWindow,
    mode: ControlsLayout,
    panel_bounds: Option<PanelBounds>,
) -> Result<(), String> {
    *window
        .state::<Player>()
        .controls
        .lock()
        .map_err(|e| e.to_string())? = ControlsPresentation {
        mode,
        #[cfg(windows)]
        panel: panel_bounds,
    };
    #[cfg(not(windows))]
    let _ = panel_bounds;
    #[cfg(all(target_os = "android", debug_assertions, feature = "native-probe"))]
    crate::android_surface::set_controls_layout(&window, mode).await?;
    #[cfg(not(target_os = "android"))]
    {
        let owned = window.clone();
        window
            .run_on_main_thread(move || resize(&owned.as_ref().window()))
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}
#[cfg(all(target_os = "android", debug_assertions, feature = "native-probe"))]
impl Player {
    pub fn active(&self) -> bool {
        self.owner
            .lock()
            .map(|owner| owner.is_some())
            .unwrap_or(true)
    }
}
pub struct Owner {
    session: String,
    sender: mpsc::SyncSender<Message>,
    viewport: usize,
}
struct Message {
    action: Action,
    file: Option<std::fs::File>,
    reply: tokio::sync::oneshot::Sender<Result<(), String>>,
}
#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum VideoSize {
    Fit,
    Fill,
    Stretch,
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Action {
    Load { token: String },
    LoadDrive { url: String },
    Play,
    Pause,
    Seek { seconds: f64 },
    Rate { rate: f64 },
    Volume { volume: f64 },
    VideoSize { mode: VideoSize },
    SurfaceSize { width: u32, height: u32 },
    Audio { id: i64 },
    Subtitle { id: Option<i64> },
    ExternalSubtitle { content: String, title: String },
    SubtitleDelay { seconds: f64 },
    Close,
}
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Update {
    session: String,
    token: String,
    state: crate::mpv::Snapshot,
    error: Option<String>,
    ended: bool,
}

#[tauri::command]
pub async fn native_playback(
    window: tauri::WebviewWindow,
    session: String,
    action: Action,
) -> Result<(), String> {
    if !available() {
        return Err("Native playback is unavailable in this build".into());
    }
    if uuid::Uuid::parse_str(&session).is_err() {
        return Err("Invalid player session".into());
    }
    if let Action::LoadDrive { url } = &action {
        validate_drive_url(url)?;
    }
    if let Action::ExternalSubtitle { content, title } = &action
        && (content.len() > 1024 * 1024 || title.len() > 512 || content.contains('\0'))
    {
        return Err("Invalid subtitle text or title".into());
    }
    let app = window.app_handle().clone();
    let player = app.state::<Player>();
    let initialize = player.initialize.lock().await;
    let file = if let Action::Load { token } = &action {
        Some(
            app.state::<crate::media::MediaAccess>()
                .clone_selected(token)?,
        )
    } else {
        None
    };
    let (tx, rx) = tokio::sync::oneshot::channel();
    let sender = {
        let state = app.state::<Player>();
        let owner = state.owner.lock().map_err(|e| e.to_string())?;
        owner
            .as_ref()
            .filter(|o| o.session == session)
            .map(|o| o.sender.clone())
    };
    let sender = if let Some(sender) = sender {
        sender
    } else {
        if !matches!(action, Action::Load { .. } | Action::LoadDrive { .. }) {
            return Ok(());
        }
        let old = player.owner.lock().map_err(|e| e.to_string())?.take();
        if let Some(old) = old {
            let (reply, finished) = tokio::sync::oneshot::channel();
            old.sender
                .try_send(Message {
                    action: Action::Close,
                    file: None,
                    reply,
                })
                .map_err(|_| "Previous player is closing".to_string())?;
            tokio::time::timeout(std::time::Duration::from_secs(5), finished)
                .await
                .map_err(|_| "Previous player shutdown timed out".to_string())?
                .map_err(|e| e.to_string())??;
        }
        let viewport = create_viewport(&window).await?;
        let (sender, receiver) = mpsc::sync_channel::<Message>(32);
        app.state::<Player>()
            .owner
            .lock()
            .map_err(|e| e.to_string())?
            .replace(Owner {
                session: session.clone(),
                sender: sender.clone(),
                viewport: viewport.handle,
            });
        let worker_app = app.clone();
        let worker_window = window.clone();
        let worker_session = session.clone();
        std::thread::Builder::new()
            .name("syncvoice-libmpv".into())
            .spawn(move || {
                worker(
                    worker_app,
                    worker_window,
                    worker_session,
                    viewport,
                    receiver,
                );
            })
            .map_err(|e| e.to_string())?;
        sender
    };
    sender
        .try_send(Message {
            action,
            file,
            reply: tx,
        })
        .map_err(|_| "Native player queue is full or closed".to_string())?;
    drop(initialize);
    tokio::time::timeout(std::time::Duration::from_secs(5), rx)
        .await
        .map_err(|_| "Native playback command timed out".to_string())?
        .map_err(|e| e.to_string())?
}

fn worker(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    session: String,
    viewport: Viewport,
    receiver: mpsc::Receiver<Message>,
) {
    let client = library()
        .ok_or_else(|| "libmpv library could not be located".to_string())
        .and_then(|path| {
            crate::mpv::Client::new(
                &path,
                crate::mpv::Output::NativeWindow(viewport.handle as u64),
            )
        });
    let mut close_reply = None;
    if let Ok(client) = client {
        let mut token = String::new();
        let mut uri = String::new();
        let mut loading = false;
        let mut load_started = std::time::Instant::now();
        let mut error = None;
        loop {
            let wait = if loading { 20 } else { 100 };
            match receiver.recv_timeout(std::time::Duration::from_millis(wait)) {
                Ok(message) => {
                    if matches!(message.action, Action::Close) {
                        let _ = client.stop();
                        close_reply = Some(message.reply);
                        break;
                    }
                    let is_load = matches!(
                        message.action,
                        Action::Load { .. } | Action::LoadDrive { .. }
                    );
                    let result = match message.action {
                        Action::Load { token: selected } => {
                            client.events();
                            loading = true;
                            load_started = std::time::Instant::now();
                            token = selected;
                            message
                                .file
                                .ok_or("Selected descriptor expired".into())
                                .and_then(|f| client.load_scoped(f))
                                .map(|source| {
                                    uri = source;
                                })
                        }
                        Action::LoadDrive { url } => {
                            client.events();
                            loading = true;
                            load_started = std::time::Instant::now();
                            token = url.clone();
                            uri = url.clone();
                            client.load_network(&url)
                        }
                        Action::Play => client.play(),
                        Action::Pause => client.pause(),
                        Action::Seek { seconds } => client.seek(seconds),
                        Action::Rate { rate } => client.set_rate(rate),
                        Action::Volume { volume } => client.set_volume(volume),
                        Action::VideoSize { mode } => client.set_video_size(
                            !matches!(mode, VideoSize::Stretch),
                            matches!(mode, VideoSize::Fill),
                        ),
                        Action::SurfaceSize { width, height } => {
                            #[cfg(all(
                                target_os = "android",
                                debug_assertions,
                                feature = "native-probe"
                            ))]
                            let resized = viewport._surface.resize_buffers(width, height);
                            #[cfg(not(all(
                                target_os = "android",
                                debug_assertions,
                                feature = "native-probe"
                            )))]
                            let resized: Result<(), String> = Ok(());
                            resized.and_then(|()| client.set_surface_size(width, height))
                        }
                        Action::Audio { id } => client.select_audio(id),
                        Action::Subtitle { id } => client.select_subtitle(id),
                        Action::ExternalSubtitle { content, title } => {
                            client.add_subtitle_text(&content, &title)
                        }
                        Action::SubtitleDelay { seconds } => client.set_subtitle_delay(seconds),
                        Action::Close => unreachable!(),
                    };
                    // A Pause issued by failure handling must not erase a load
                    // failure. Only a replacement load starts a fresh status.
                    if is_load {
                        error = result.as_ref().err().cloned();
                    }
                    let _ = message.reply.send(result);
                }
                Err(mpsc::RecvTimeoutError::Disconnected) => break,
                Err(mpsc::RecvTimeoutError::Timeout) => {}
            }
            let events = client.events();
            if events.contains(&8) {
                loading = false;
            }
            if loading && load_started.elapsed() > std::time::Duration::from_secs(10) {
                loading = false;
                error = Some("Native media could not become ready within ten seconds".into());
                let _ = client.stop();
            }
            let mut state = client.snapshot();
            if loading || client.property("path").as_deref() != Some(uri.as_str()) {
                state.ready = false;
                state.duration = 0.;
                state.position = 0.;
                state.tracks.clear();
            }
            let ended = client.property("eof-reached").as_deref() == Some("yes");
            let _ = app.emit_to(
                "main",
                "native-playback",
                Update {
                    session: session.clone(),
                    token: token.clone(),
                    state,
                    error: error.clone(),
                    ended,
                },
            );
        }
        // Destroy mpv before the native viewport or callback descriptors disappear.
        drop(client);
    } else {
        let error = client
            .err()
            .unwrap_or_else(|| "Native player failed".into());
        if let Ok(message) = receiver.recv_timeout(std::time::Duration::from_secs(1)) {
            let _ = message.reply.send(Err(error));
        }
    }
    let mut restore = false;
    if let Ok(mut owner) = app.state::<Player>().owner.lock()
        && owner.as_ref().is_none_or(|o| o.session == session)
    {
        owner.take();
        restore = true;
    }
    close_viewport(&window, viewport.handle, restore);
    if let Some(reply) = close_reply {
        let _ = reply.send(Ok(()));
    }
}

fn validate_drive_url(value: &str) -> Result<(), String> {
    let url = tauri::Url::parse(value).map_err(|_| "Invalid broker stream URL")?;
    let id = url.path().strip_prefix("/api/gdrive/stream/").unwrap_or("");
    if !["http", "https"].contains(&url.scheme())
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
        || id.is_empty()
        || id.len() > 256
        || !id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
    {
        return Err(
            "Native network playback requires the selected broker's Drive stream endpoint".into(),
        );
    }
    Ok(())
}

pub fn resize(window: &tauri::Window) {
    let viewport = window
        .app_handle()
        .state::<Player>()
        .owner
        .lock()
        .ok()
        .and_then(|o| o.as_ref().map(|o| o.viewport));
    let _ = layout(window, viewport);
}

#[derive(Debug, PartialEq)]
struct SurfaceLayout {
    video_width: u32,
    video_height: u32,
    controls_top: u32,
    controls_height: u32,
}

fn surface_layout(
    size: tauri::PhysicalSize<u32>,
    scale_factor: f64,
    native: bool,
    mode: ControlsLayout,
) -> Option<SurfaceLayout> {
    // Windows reports 0x0 on minimize. Tauri's WebView resize ratios divide by
    // the client size, so setting bounds then poisons restore with NaN/Infinity.
    if size.width == 0 || size.height == 0 {
        return None;
    }
    let scale = if scale_factor.is_finite() && scale_factor > 0.0 {
        scale_factor
    } else {
        1.0
    };
    let width = f64::from(size.width) / scale;
    let side_chat = mode == ControlsLayout::Chat && width >= 600.0;
    let video_width = if side_chat {
        let chat_width = (420.0 * scale).min(f64::from(size.width) * 0.45).ceil() as u32;
        size.width - chat_width
    } else {
        size.width
    };
    let dock_width = f64::from(video_width) / scale;
    // Match the CSS dock's one/two/three action rows in logical pixels.
    // Idle and command panels preserve the dock reservation.
    let logical_chrome = if dock_width >= 1100.0 {
        112.0
    } else if dock_width > 760.0 {
        160.0
    } else {
        208.0
    };
    let chrome = ((logical_chrome * scale).ceil() as u32).min(size.height / 2);
    let dock_top = size.height - chrome;
    // Match the CSS and Android chat split in logical pixels.
    let video_height = if mode == ControlsLayout::Chat && !side_chat {
        ((f64::from(size.height) * 0.3) as u32).max(1)
    } else {
        dock_top
    };
    let dock_only = native && mode == ControlsLayout::Dock;
    Some(SurfaceLayout {
        video_width,
        video_height,
        controls_top: if dock_only { dock_top } else { 0 },
        controls_height: if dock_only { chrome } else { size.height },
    })
}

fn layout(window: &tauri::Window, viewport: Option<usize>) -> Result<(), String> {
    let size = window.inner_size().map_err(|e| e.to_string())?;
    let presentation = window.state::<Player>().controls_presentation();
    let mode = presentation.mode;
    let Some(bounds) = surface_layout(
        size,
        window.scale_factor().unwrap_or(1.0),
        viewport.is_some(),
        mode,
    ) else {
        return Ok(());
    };
    #[cfg(windows)]
    if window.is_minimized().map_err(|e| e.to_string())? {
        return Ok(());
    }
    #[cfg(target_os = "android")]
    let _ = bounds;
    #[cfg(not(target_os = "android"))]
    if let Some(webview) = window.app_handle().get_webview("main") {
        webview
            .set_bounds(tauri::Rect {
                position: tauri::PhysicalPosition::new(0, bounds.controls_top).into(),
                size: tauri::PhysicalSize::new(size.width, bounds.controls_height).into(),
            })
            .map_err(|e| e.to_string())?;
    }
    #[cfg(windows)]
    if let Some(viewport) = viewport {
        unsafe {
            win32::position_stage(
                viewport as *mut _,
                bounds.video_width,
                bounds.video_height,
                presentation,
            );
        }
    }
    #[cfg(not(windows))]
    let _ = viewport;
    Ok(())
}
async fn create_viewport(window: &tauri::WebviewWindow) -> Result<Viewport, String> {
    #[cfg(windows)]
    {
        let parent = window.hwnd().map_err(|e| e.to_string())?.0 as usize;
        let (tx, rx) = tokio::sync::oneshot::channel();
        let owned = window.clone();
        window
            .run_on_main_thread(move || {
                let hwnd = unsafe {
                    win32::CreateWindowExW(
                        0,
                        "STATIC\0".encode_utf16().collect::<Vec<_>>().as_ptr(),
                        std::ptr::null(),
                        0x56000000,
                        0,
                        0,
                        64,
                        64,
                        parent as *mut _,
                        std::ptr::null_mut(),
                        std::ptr::null_mut(),
                        std::ptr::null_mut(),
                    )
                } as usize;
                let result = if hwnd == 0 {
                    Err("Native viewport creation failed".into())
                } else {
                    let result = win32::bind_stage_click(hwnd, &owned)
                        .and_then(|()| layout(&owned.as_ref().window(), Some(hwnd)))
                        .map(|()| hwnd);
                    if result.is_err() {
                        unsafe { win32::DestroyWindow(hwnd as *mut _) };
                    }
                    result
                };
                let _ = tx.send(result);
            })
            .map_err(|e| e.to_string())?;
        rx.await
            .map_err(|e| e.to_string())?
            .map(|handle| Viewport { handle })
    }
    #[cfg(all(target_os = "android", debug_assertions, feature = "native-probe"))]
    {
        let surface = crate::android_surface::prepare(window, true).await?;
        let mode = window.state::<Player>().controls_presentation().mode;
        crate::android_surface::set_controls_layout(window, mode).await?;
        Ok(Viewport {
            handle: surface.surface.as_obj().as_raw() as usize,
            _surface: surface,
        })
    }
    #[cfg(not(any(
        windows,
        all(target_os = "android", debug_assertions, feature = "native-probe")
    )))]
    {
        let _ = window;
        Err("Native surface integration is unavailable on this platform".into())
    }
}
fn close_viewport(window: &tauri::WebviewWindow, viewport: usize, restore: bool) {
    #[cfg(all(target_os = "android", debug_assertions, feature = "native-probe"))]
    if restore {
        crate::android_surface::close(window);
    }
    let owned = window.clone();
    #[cfg(target_os = "android")]
    let _ = (&owned, restore);
    let _ = window.run_on_main_thread(move || {
        #[cfg(windows)]
        unsafe {
            win32::DestroyWindow(viewport as *mut _);
        }
        #[cfg(not(windows))]
        let _ = viewport;
        #[cfg(not(target_os = "android"))]
        if restore {
            // Re-read the current owner on the UI thread: a replacement may
            // already exist. A minimized window is repaired by its next resize.
            resize(&owned.as_ref().window());
        }
    });
}
#[cfg(windows)]
mod win32 {
    use std::ffi::c_void;
    use tauri::Emitter;

    type Hwnd = *mut c_void;
    type SubclassProc = unsafe extern "system" fn(Hwnd, u32, usize, isize, usize, usize) -> isize;
    const WM_NCDESTROY: u32 = 0x0082;
    const WM_NCHITTEST: u32 = 0x0084;
    const WM_LBUTTONDOWN: u32 = 0x0201;
    const WM_PARENTNOTIFY: u32 = 0x0210;
    const HTCLIENT: isize = 1;

    pub(super) unsafe fn position_stage(
        hwnd: Hwnd,
        width: u32,
        height: u32,
        presentation: super::ControlsPresentation,
    ) {
        const SWP_NOACTIVATE: u32 = 0x0010;
        const SWP_NOZORDER: u32 = 0x0004;
        let flags = if presentation.mode == super::ControlsLayout::Dock {
            SWP_NOACTIVATE | SWP_NOZORDER
        } else {
            SWP_NOACTIVATE
        };
        let width = width as i32;
        let height = height as i32;
        unsafe {
            // The windowed WebView cannot blend over this sibling HWND.
            // Exclude the dialog's footprint while preserving video geometry.
            let visible = if presentation.mode == super::ControlsLayout::Overlay {
                presentation
                    .panel
                    .is_some_and(|panel| exclude_panel(hwnd, width, height, panel))
            } else {
                SetWindowRgn(hwnd, std::ptr::null_mut(), 1);
                true
            };
            SetWindowPos(hwnd, std::ptr::null_mut(), 0, 0, width, height, flags);
            ShowWindow(hwnd, if visible { 8 } else { 0 });
        }
    }

    unsafe fn exclude_panel(
        hwnd: Hwnd,
        width: i32,
        height: i32,
        panel: super::PanelBounds,
    ) -> bool {
        const RGN_DIFF: i32 = 4;
        // The rounded panel region can extend below the video onto the dock.
        // Keep its original shape and bound the rectangle before giving it to GDI.
        let left = panel.left.clamp(0, width);
        let right = panel.right.clamp(0, width);
        let top = panel.top.clamp(0, height);
        let diameter = panel.diameter.clamp(1, 256);
        let bottom = panel.bottom.clamp(top, height.saturating_add(diameter));
        unsafe {
            if right <= left || bottom <= top {
                return SetWindowRgn(hwnd, std::ptr::null_mut(), 1) != 0;
            }
            let video = CreateRectRgn(0, 0, width, height);
            let dialog = CreateRoundRectRgn(left, top, right, bottom, diameter, diameter);
            let applied = !video.is_null()
                && !dialog.is_null()
                && CombineRgn(video, video, dialog, RGN_DIFF) != 0
                && SetWindowRgn(hwnd, video, 1) != 0;
            if !dialog.is_null() {
                DeleteObject(dialog);
            }
            // Windows owns the resulting region only after SetWindowRgn succeeds.
            if !applied && !video.is_null() {
                DeleteObject(video);
            }
            applied
        }
    }

    pub(super) fn bind_stage_click(
        hwnd: usize,
        window: &tauri::WebviewWindow,
    ) -> Result<(), String> {
        let data = Box::into_raw(Box::new(window.clone()));
        // The viewport and this subclass both belong to the UI thread.
        if unsafe { SetWindowSubclass(hwnd as Hwnd, stage_proc, 0, data as usize) } == 0 {
            // Installation failed, so the callback never owns the allocation.
            unsafe { drop(Box::from_raw(data)) };
            return Err("Native viewport could not receive clicks".into());
        }
        Ok(())
    }

    unsafe extern "system" fn stage_proc(
        hwnd: Hwnd,
        message: u32,
        wparam: usize,
        lparam: isize,
        id: usize,
        data: usize,
    ) -> isize {
        let window = data as *mut tauri::WebviewWindow;
        match message {
            // Make the STATIC host hittable, including areas outside the mpv child.
            WM_NCHITTEST => return HTCLIENT,
            WM_LBUTTONDOWN | WM_PARENTNOTIFY
                if message == WM_LBUTTONDOWN || wparam as u16 == WM_LBUTTONDOWN as u16 =>
            {
                // WM_PARENTNOTIFY covers clicks delivered to libmpv's child window.
                let window = unsafe { &*window };
                let _ = window.emit_to(window.label(), "native-stage-click", ());
            }
            WM_NCDESTROY => {
                // The host owns this reference until its final window message.
                unsafe {
                    RemoveWindowSubclass(hwnd, stage_proc, id);
                    drop(Box::from_raw(window));
                }
            }
            _ => {}
        }
        unsafe { DefSubclassProc(hwnd, message, wparam, lparam) }
    }

    #[link(name = "comctl32")]
    unsafe extern "system" {
        fn SetWindowSubclass(hwnd: Hwnd, callback: SubclassProc, id: usize, data: usize) -> i32;
        fn RemoveWindowSubclass(hwnd: Hwnd, callback: SubclassProc, id: usize) -> i32;
        fn DefSubclassProc(hwnd: Hwnd, message: u32, wparam: usize, lparam: isize) -> isize;
    }

    #[link(name = "user32")]
    unsafe extern "system" {
        pub fn ShowWindow(window: *mut c_void, command: i32) -> i32;
        fn SetWindowRgn(hwnd: Hwnd, region: *mut c_void, redraw: i32) -> i32;
        pub fn CreateWindowExW(
            ex: u32,
            class: *const u16,
            title: *const u16,
            style: u32,
            x: i32,
            y: i32,
            w: i32,
            h: i32,
            parent: *mut c_void,
            menu: *mut c_void,
            instance: *mut c_void,
            param: *mut c_void,
        ) -> *mut c_void;
        fn SetWindowPos(hwnd: Hwnd, after: Hwnd, x: i32, y: i32, w: i32, h: i32, flags: u32)
        -> i32;
        pub fn DestroyWindow(hwnd: *mut c_void) -> i32;
    }

    #[link(name = "gdi32")]
    unsafe extern "system" {
        fn CreateRectRgn(left: i32, top: i32, right: i32, bottom: i32) -> *mut c_void;
        fn CreateRoundRectRgn(
            left: i32,
            top: i32,
            right: i32,
            bottom: i32,
            width: i32,
            height: i32,
        ) -> *mut c_void;
        fn CombineRgn(out: *mut c_void, first: *mut c_void, second: *mut c_void, mode: i32) -> i32;
        fn DeleteObject(object: *mut c_void) -> i32;
    }
}

#[cfg(test)]
mod source_tests {
    use super::ControlsLayout::{Chat, Dock, Overlay};

    #[test]
    fn minimize_never_produces_webview_bounds_for_any_surface_state() {
        for size in [(0, 0), (0, 800), (1280, 0)] {
            for native in [false, true] {
                for mode in [Dock, Chat, Overlay] {
                    assert_eq!(super::surface_layout(size.into(), 1.0, native, mode), None);
                }
            }
        }
    }

    #[test]
    fn restored_layout_accounts_for_player_closed_while_minimized() {
        let size = (1280, 800).into();
        let playing = super::surface_layout(size, 1.0, true, Dock).unwrap();
        assert_eq!((playing.controls_top, playing.controls_height), (688, 112));
        let closed = super::surface_layout(size, 1.0, false, Dock).unwrap();
        assert_eq!((closed.controls_top, closed.controls_height), (0, 800));
        let panel = super::surface_layout(size, 1.0, true, Overlay).unwrap();
        assert_eq!((panel.controls_top, panel.controls_height), (0, 800));
        assert_eq!(panel.video_height, playing.video_height);
        assert_eq!(
            super::surface_layout(size, 1.0, true, Dock).unwrap(),
            playing
        );
    }

    #[test]
    fn compact_dock_accounts_for_width_dpi_and_short_windows() {
        for (width, scale, expected) in [
            (1920, 1.0, 112),
            (1099, 1.0, 160),
            (760, 1.0, 208),
            (1600, 1.25, 140),
            (1280, 1.5, 240),
            (750, 1.25, 260),
        ] {
            let size = (width, 900).into();
            let normal = super::surface_layout(size, scale, true, Dock).unwrap();
            let overlay = super::surface_layout(size, scale, true, Overlay).unwrap();
            assert_eq!(normal.controls_height, expected);
            assert_eq!(normal.video_height, overlay.video_height);
        }
        assert_eq!(
            super::surface_layout((393, 240).into(), 1.0, true, Dock)
                .unwrap()
                .controls_height,
            120
        );
    }

    #[test]
    fn chat_reserves_a_non_overlapping_video_rect_at_each_size_and_scale() {
        for (size, scale, expected) in [
            ((1920, 1080), 1.0, (1500, 968)),
            ((1280, 800), 1.0, (860, 640)),
            ((1600, 1000), 1.25, (1075, 800)),
            ((820, 650), 1.0, (451, 442)),
            ((750, 800), 1.25, (412, 540)),
            ((749, 800), 1.25, (749, 240)),
            ((393, 700), 1.0, (393, 210)),
        ] {
            let chat = super::surface_layout(size.into(), scale, true, Chat).unwrap();
            assert_eq!((chat.video_width, chat.video_height), expected);
            assert_eq!((chat.controls_top, chat.controls_height), (0, size.1));
        }
    }

    #[test]
    fn network_sources_are_only_broker_drive_routes() {
        assert!(
            super::validate_drive_url("http://192.168.1.5:50000/api/gdrive/stream/test_file-1")
                .is_ok()
        );
        for value in [
            "file:///private",
            "memory://bytes",
            "http://host/video.mp4",
            "http://user:pass@host/api/gdrive/stream/id",
            "http://host/api/gdrive/stream/../id",
            "http://host/api/gdrive/stream/id?token=x",
            "http://host/api/gdrive/stream/id%2Fpath",
        ] {
            assert!(super::validate_drive_url(value).is_err(), "{value}");
        }
    }

    #[cfg(windows)]
    #[test]
    fn windows_library_prefers_bundled_dll_next_to_executable() {
        let base =
            std::env::temp_dir().join(format!("syncvoice-libmpv-resolve-{}", uuid::Uuid::new_v4()));
        let resources = base.join("resources");
        std::fs::create_dir_all(&resources).unwrap();
        let fake_exe = base.join("syncvoice.exe");

        let resource_dll = resources.join("libmpv-2.dll");
        std::fs::write(&resource_dll, b"stub").unwrap();
        assert_eq!(
            super::resolve_windows_library(Some(&fake_exe)),
            Some(resource_dll.clone())
        );

        let adjacent_dll = base.join("libmpv-2.dll");
        std::fs::write(&adjacent_dll, b"stub").unwrap();
        assert_eq!(
            super::resolve_windows_library(Some(&fake_exe)),
            Some(adjacent_dll)
        );

        let _ = std::fs::remove_dir_all(&base);
    }
}
