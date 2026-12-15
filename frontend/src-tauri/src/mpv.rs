//! Native libmpv client boundary. Codecs, demuxing and subtitles belong to mpv.
//! This Rust API is not exposed as arbitrary Tauri commands or file-path IPC.
//! Each instance is owned by one native worker; video frames never enter JS.
use libloading::Library;
use serde::Serialize;
use std::{
    ffi::{CStr, CString, c_char, c_int, c_ulong, c_void},
    fs::File,
    path::Path,
    ptr::NonNull,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicU64, Ordering},
    },
};

type Handle = *mut c_void;
type Create = unsafe extern "C" fn() -> Handle;
type Initialize = unsafe extern "C" fn(Handle) -> c_int;
type Destroy = unsafe extern "C" fn(Handle);
type SetString = unsafe extern "C" fn(Handle, *const c_char, *const c_char) -> c_int;
type GetString = unsafe extern "C" fn(Handle, *const c_char) -> *mut c_char;
type Command = unsafe extern "C" fn(Handle, *const *const c_char) -> c_int;
type Free = unsafe extern "C" fn(*mut c_void);
type ErrorString = unsafe extern "C" fn(c_int) -> *const c_char;
type Version = unsafe extern "C" fn() -> c_ulong;
type OpenStream = unsafe extern "C" fn(*mut c_void, *mut c_char, *mut StreamInfo) -> c_int;
type AddStream = unsafe extern "C" fn(Handle, *const c_char, *mut c_void, OpenStream) -> c_int;
#[repr(C)]
struct Event {
    id: c_int,
    error: c_int,
    reply: u64,
    data: *mut c_void,
}
type WaitEvent = unsafe extern "C" fn(Handle, f64) -> *const Event;

// Layout from mpv's public stream_cb.h, client API 2.x.
#[repr(C)]
struct StreamInfo {
    cookie: *mut c_void,
    read: Option<unsafe extern "C" fn(*mut c_void, *mut c_char, u64) -> i64>,
    seek: Option<unsafe extern "C" fn(*mut c_void, i64) -> i64>,
    size: Option<unsafe extern "C" fn(*mut c_void) -> i64>,
    close: Option<unsafe extern "C" fn(*mut c_void)>,
    cancel: Option<unsafe extern "C" fn(*mut c_void)>,
}
#[derive(Clone)]
struct Source {
    token: String,
    file: Arc<File>,
    length: u64,
    active: Arc<AtomicBool>,
}
#[derive(Default)]
struct Registry {
    selected: Mutex<Option<Source>>,
}
impl Registry {
    fn revoke(&self) {
        if let Ok(mut selected) = self.selected.lock()
            && let Some(source) = selected.take()
        {
            source.active.store(false, Ordering::Release);
        }
    }
}
struct Stream {
    source: Source,
    position: AtomicU64,
    cancelled: AtomicBool,
}

// SAFETY for these callbacks: libmpv provides live stream/argument pointers until
// close. Reads/seeks are serialized by mpv; cancel may run concurrently. Shared
// cookies use atomics, and pread/seek_read never mutate a shared file cursor.
unsafe extern "C" fn open_stream(
    registry: *mut c_void,
    uri: *mut c_char,
    info: *mut StreamInfo,
) -> c_int {
    if registry.is_null() || uri.is_null() || info.is_null() {
        return -13;
    }
    let registry = unsafe { &*registry.cast::<Registry>() };
    let uri = unsafe { CStr::from_ptr(uri) }.to_string_lossy();
    let Ok(selected) = registry.selected.lock() else {
        return -13;
    };
    let Some(source) = selected.as_ref().filter(|s| {
        uri.strip_prefix("syncvoice-mpv://") == Some(&s.token) && s.active.load(Ordering::Acquire)
    }) else {
        return -13;
    };
    let stream = Box::new(Stream {
        source: source.clone(),
        position: AtomicU64::new(0),
        cancelled: AtomicBool::new(false),
    });
    unsafe {
        *info = StreamInfo {
            cookie: Box::into_raw(stream).cast(),
            read: Some(read_stream),
            seek: Some(seek_stream),
            size: Some(size_stream),
            close: Some(close_stream),
            cancel: Some(cancel_stream),
        }
    };
    0
}
unsafe extern "C" fn read_stream(cookie: *mut c_void, buffer: *mut c_char, requested: u64) -> i64 {
    let stream = unsafe { &*cookie.cast::<Stream>() };
    if stream.cancelled.load(Ordering::Acquire) || !stream.source.active.load(Ordering::Acquire) {
        return -1;
    }
    let size = requested.min(128 * 1024) as usize;
    if size == 0 {
        return 0;
    }
    let buffer = unsafe { std::slice::from_raw_parts_mut(buffer.cast::<u8>(), size) };
    let position = stream.position.load(Ordering::Relaxed);
    #[cfg(windows)]
    let result = {
        use std::os::windows::fs::FileExt;
        stream.source.file.seek_read(buffer, position)
    };
    #[cfg(unix)]
    let result = {
        use std::os::unix::fs::FileExt;
        stream.source.file.read_at(buffer, position)
    };
    match result {
        Ok(count) => {
            stream.position.fetch_add(count as u64, Ordering::Relaxed);
            count as i64
        }
        Err(_) => -1,
    }
}
unsafe extern "C" fn seek_stream(cookie: *mut c_void, offset: i64) -> i64 {
    let stream = unsafe { &*cookie.cast::<Stream>() };
    if offset < 0
        || offset as u64 > stream.source.length
        || !stream.source.active.load(Ordering::Acquire)
    {
        return -1;
    }
    stream.position.store(offset as u64, Ordering::Relaxed);
    offset
}
unsafe extern "C" fn size_stream(cookie: *mut c_void) -> i64 {
    unsafe { &*cookie.cast::<Stream>() }.source.length as i64
}
unsafe extern "C" fn cancel_stream(cookie: *mut c_void) {
    unsafe { &*cookie.cast::<Stream>() }
        .cancelled
        .store(true, Ordering::Release);
}
unsafe extern "C" fn close_stream(cookie: *mut c_void) {
    drop(unsafe { Box::from_raw(cookie.cast::<Stream>()) });
}

struct Api {
    create: Create,
    initialize: Initialize,
    destroy: Destroy,
    option: SetString,
    property: SetString,
    get: GetString,
    command: Command,
    free: Free,
    error: ErrorString,
    version: Version,
    add_stream: AddStream,
    wait_event: WaitEvent,
    // Android JNI/TLS destructors can run when the worker exits, after client
    // destruction. Keep its DSO loaded for the process, as System.loadLibrary
    // would, rather than unmapping destructor code before pthread cleanup.
    _library: Arc<Library>,
}

impl Api {
    fn load(path: &Path) -> Result<Self, String> {
        // SAFETY: the Rust caller chooses the pinned native library. No web
        // caller can supply this path. Each symbol has the upstream client.h ABI.
        unsafe {
            #[cfg(windows)]
            let library: Library = libloading::os::windows::Library::load_with_flags(
                path,
                0x100 | 0x800, // DLL_LOAD_DIR | SYSTEM32; exclude CWD/PATH DLLs.
            )
            .map_err(|e| e.to_string())?
            .into();
            #[cfg(all(not(windows), not(target_os = "android")))]
            let library = Library::new(path).map_err(|e| e.to_string())?;
            #[cfg(not(target_os = "android"))]
            let library = Arc::new(library);
            #[cfg(target_os = "android")]
            let library = {
                static LIBRARY: std::sync::OnceLock<Result<Arc<Library>, String>> =
                    std::sync::OnceLock::new();
                LIBRARY
                    .get_or_init(|| Library::new(path).map(Arc::new).map_err(|e| e.to_string()))
                    .clone()?
            };
            Ok(Self {
                create: *library.get(b"mpv_create\0").map_err(|e| e.to_string())?,
                initialize: *library
                    .get(b"mpv_initialize\0")
                    .map_err(|e| e.to_string())?,
                destroy: *library
                    .get(b"mpv_terminate_destroy\0")
                    .map_err(|e| e.to_string())?,
                option: *library
                    .get(b"mpv_set_option_string\0")
                    .map_err(|e| e.to_string())?,
                property: *library
                    .get(b"mpv_set_property_string\0")
                    .map_err(|e| e.to_string())?,
                get: *library
                    .get(b"mpv_get_property_string\0")
                    .map_err(|e| e.to_string())?,
                command: *library.get(b"mpv_command\0").map_err(|e| e.to_string())?,
                free: *library.get(b"mpv_free\0").map_err(|e| e.to_string())?,
                error: *library
                    .get(b"mpv_error_string\0")
                    .map_err(|e| e.to_string())?,
                version: *library
                    .get(b"mpv_client_api_version\0")
                    .map_err(|e| e.to_string())?,
                add_stream: *library
                    .get(b"mpv_stream_cb_add_ro\0")
                    .map_err(|e| e.to_string())?,
                wait_event: *library
                    .get(b"mpv_wait_event\0")
                    .map_err(|e| e.to_string())?,
                _library: library,
            })
        }
    }
    fn check(&self, status: c_int) -> Result<(), String> {
        if status >= 0 {
            return Ok(());
        }
        // SAFETY: mpv_error_string returns a static NUL-terminated string.
        let message = unsafe { CStr::from_ptr((self.error)(status)) }.to_string_lossy();
        Err(format!("libmpv {status}: {message}"))
    }
}

fn text(value: &str) -> Result<CString, String> {
    CString::new(value).map_err(|_| "NUL is not allowed in a native player argument".into())
}

#[derive(Clone, Copy)]
pub enum Output {
    /// Validation only: decode without opening a window or emitting audio.
    Headless,
    /// An owned native viewport, not a pointer supplied by JavaScript.
    NativeWindow(u64),
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Track {
    pub id: i64,
    pub kind: String,
    pub language: Option<String>,
    pub title: Option<String>,
    pub selected: bool,
    pub codec: Option<String>,
    pub external: bool,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub position: f64,
    pub duration: f64,
    pub paused: bool,
    pub rate: f64,
    pub seeking: bool,
    pub ready: bool,
    pub width: i64,
    pub height: i64,
    pub audio_codec: Option<String>,
    pub video_codec: Option<String>,
    pub hardware_decoder: Option<String>,
    pub tracks: Vec<Track>,
}

/// Non-Send/Sync by construction (NonNull). Construct and use on the same worker.
pub struct Client {
    api: Api,
    handle: NonNull<c_void>,
    registry: Box<Registry>,
}

impl Client {
    pub fn new(library: &Path, output: Output) -> Result<Self, String> {
        let api = Api::load(library)?;
        // SAFETY: these functions were resolved from the retained libmpv library.
        let version = unsafe { (api.version)() };
        if version >> 16 != 2 {
            return Err(format!("Unsupported libmpv client API {version:#x}"));
        }
        let handle = NonNull::new(unsafe { (api.create)() }).ok_or("libmpv allocation failed")?;
        let mut client = Self {
            api,
            handle,
            registry: Box::default(),
        };
        for (name, value) in [
            ("config", "no"),
            ("terminal", "no"),
            ("load-scripts", "no"),
            ("sub-auto", "no"),
            ("audio-file-auto", "no"),
            ("network-timeout", "8"),
            ("demuxer-max-bytes", "32MiB"),
            ("demuxer-max-back-bytes", "8MiB"),
            ("ytdl", "no"),
            ("osc", "no"),
            ("input-default-bindings", "no"),
            ("input-vo-keyboard", "no"),
            ("pause", "yes"),
            ("keep-open", "yes"),
        ] {
            client.option(name, value)?;
        }
        match output {
            Output::Headless => {
                client.option("vo", "null")?;
                client.option("ao", "null")?;
            }
            Output::NativeWindow(0) => {
                return Err("A live owned native viewport is required".into());
            }
            Output::NativeWindow(window) => {
                client.option("wid", &window.to_string())?;
                client.option("vo", "gpu")?;
                client.option("hwdec", "auto-safe")?;
                #[cfg(target_os = "android")]
                {
                    client.option("gpu-context", "android")?;
                    client.option("opengl-es", "yes")?;
                    client.option("ao", "audiotrack")?;
                }
            }
        }
        client
            .api
            .check(unsafe { (client.api.initialize)(client.handle.as_ptr()) })?;
        let protocol = text("syncvoice-mpv")?;
        let registry = std::ptr::from_mut(client.registry.as_mut()).cast();
        client.api.check(unsafe {
            (client.api.add_stream)(
                client.handle.as_ptr(),
                protocol.as_ptr(),
                registry,
                open_stream,
            )
        })?;
        Ok(client)
    }
    pub fn version(&self) -> c_ulong {
        unsafe { (self.api.version)() }
    }
    fn option(&self, name: &str, value: &str) -> Result<(), String> {
        let (name, value) = (text(name)?, text(value)?);
        // SAFETY: argument strings and handle remain live for the synchronous call.
        self.api.check(unsafe {
            (self.api.option)(self.handle.as_ptr(), name.as_ptr(), value.as_ptr())
        })
    }
    fn set(&self, name: &str, value: &str) -> Result<(), String> {
        let (name, value) = (text(name)?, text(value)?);
        self.api.check(unsafe {
            (self.api.property)(self.handle.as_ptr(), name.as_ptr(), value.as_ptr())
        })
    }
    fn command(&self, arguments: &[&str]) -> Result<(), String> {
        let strings = arguments
            .iter()
            .map(|v| text(v))
            .collect::<Result<Vec<_>, _>>()?;
        let mut pointers = strings.iter().map(|v| v.as_ptr()).collect::<Vec<_>>();
        pointers.push(std::ptr::null());
        // SAFETY: the NUL-terminated pointer array and strings outlive mpv_command.
        self.api
            .check(unsafe { (self.api.command)(self.handle.as_ptr(), pointers.as_ptr()) })
    }
    pub fn property(&self, name: &str) -> Option<String> {
        let name = text(name).ok()?;
        // SAFETY: mpv allocates the returned NUL-terminated string. Copy then free
        // with the same library's allocator, never Rust's allocator.
        let raw = unsafe { (self.api.get)(self.handle.as_ptr(), name.as_ptr()) };
        if raw.is_null() {
            return None;
        }
        let result = unsafe { CStr::from_ptr(raw) }
            .to_string_lossy()
            .into_owned();
        unsafe { (self.api.free)(raw.cast()) };
        Some(result)
    }
    /// Only trusted Rust owners may resolve a scoped descriptor/URI into a source.
    pub fn load(&self, source: &str) -> Result<(), String> {
        self.command(&["loadfile", source, "replace"])
    }
    pub fn load_network(&self, source: &str) -> Result<(), String> {
        self.registry.revoke();
        self.load(source)
    }
    pub fn add_subtitle_text(&self, content: &str, title: &str) -> Result<(), String> {
        if content.len() > 1024 * 1024 || content.contains('\0') || title.len() > 512 {
            return Err("Subtitle text/title exceeds its limit or contains NUL".into());
        }
        // Text only, never an arbitrary path/URL supplied by web content.
        self.command(&["sub-add", &format!("memory://{content}"), "cached", title])
    }
    pub fn set_subtitle_delay(&self, seconds: f64) -> Result<(), String> {
        if !seconds.is_finite() || !(-600.0..=600.0).contains(&seconds) {
            return Err("Subtitle delay must be within ten minutes".into());
        }
        self.set("sub-delay", &seconds.to_string())
    }
    /// The native picker owner hands over a descriptor; no path/URI is accepted
    /// from web content. Native demuxing reads directly through bounded callbacks.
    pub fn load_scoped(&self, file: File) -> Result<String, String> {
        let length = file.metadata().map_err(|e| e.to_string())?.len();
        if length == 0 || length > i64::MAX as u64 {
            return Err("Empty or unsupported file size".into());
        }
        self.registry.revoke();
        let token = uuid::Uuid::new_v4().to_string();
        *self.registry.selected.lock().map_err(|e| e.to_string())? = Some(Source {
            token: token.clone(),
            file: Arc::new(file),
            length,
            active: Arc::new(AtomicBool::new(true)),
        });
        let uri = format!("syncvoice-mpv://{token}");
        self.load(&uri)?;
        Ok(uri)
    }
    /// Drain native event IDs without blocking. Event storage is owned by mpv
    /// and copied before the next wait call invalidates its pointer.
    pub fn events(&self) -> Vec<i32> {
        let mut result = Vec::new();
        for _ in 0..256 {
            let event = unsafe { (self.api.wait_event)(self.handle.as_ptr(), 0.) };
            if event.is_null() {
                break;
            }
            let id = unsafe { (*event).id };
            if id == 0 {
                break;
            }
            result.push(id);
        }
        result
    }
    pub fn stop(&self) -> Result<(), String> {
        self.registry.revoke();
        self.command(&["stop"])
    }
    pub fn play(&self) -> Result<(), String> {
        self.set("pause", "no")
    }
    pub fn pause(&self) -> Result<(), String> {
        self.set("pause", "yes")
    }
    pub fn seek(&self, seconds: f64) -> Result<(), String> {
        if !seconds.is_finite() || seconds < 0. {
            return Err("Invalid seek position".into());
        }
        self.command(&["seek", &seconds.to_string(), "absolute+exact"])
    }
    pub fn set_rate(&self, rate: f64) -> Result<(), String> {
        if !rate.is_finite() || !(0.1..=4.).contains(&rate) {
            return Err("Invalid playback rate".into());
        }
        self.set("speed", &rate.to_string())
    }
    pub fn set_volume(&self, volume: f64) -> Result<(), String> {
        if !volume.is_finite() || !(0.0..=1.).contains(&volume) {
            return Err("Invalid volume".into());
        }
        self.set("volume", &(volume * 100.).to_string())
    }
    pub fn set_video_size(&self, keep_aspect: bool, fill: bool) -> Result<(), String> {
        self.set("keepaspect", if keep_aspect { "yes" } else { "no" })?;
        self.set("panscan", if fill { "1" } else { "0" })
    }
    pub fn set_surface_size(&self, width: u32, height: u32) -> Result<(), String> {
        if !(64..=7680).contains(&width) || !(64..=7680).contains(&height) {
            return Err("Invalid native surface dimensions".into());
        }
        #[cfg(target_os = "android")]
        {
            self.set("android-surface-size", &format!("{width}x{height}"))
        }
        #[cfg(not(target_os = "android"))]
        {
            Ok(())
        }
    }
    pub fn select_audio(&self, id: i64) -> Result<(), String> {
        if !self
            .tracks()
            .iter()
            .any(|t| t.kind == "audio" && t.id == id)
        {
            return Err("Unknown audio track".into());
        }
        self.set("aid", &id.to_string())
    }
    pub fn select_subtitle(&self, id: Option<i64>) -> Result<(), String> {
        if let Some(id) = id {
            if !self.tracks().iter().any(|t| t.kind == "sub" && t.id == id) {
                return Err("Unknown subtitle track".into());
            }
            self.set("sid", &id.to_string())
        } else {
            self.set("sid", "no")
        }
    }
    pub fn tracks(&self) -> Vec<Track> {
        let count = self
            .property("track-list/count")
            .and_then(|n| n.parse::<usize>().ok())
            .unwrap_or(0)
            .min(256);
        (0..count)
            .filter_map(|i| {
                let field = |name| self.property(&format!("track-list/{i}/{name}"));
                Some(Track {
                    id: field("id")?.parse().ok()?,
                    kind: field("type")?,
                    language: field("lang"),
                    title: field("title"),
                    selected: field("selected").is_some_and(|v| v == "yes"),
                    codec: field("codec"),
                    external: field("external").is_some_and(|v| v == "yes"),
                })
            })
            .collect()
    }
    pub fn snapshot(&self) -> Snapshot {
        let number = |name| {
            self.property(name)
                .and_then(|n| n.parse::<f64>().ok())
                .filter(|n| n.is_finite())
                .unwrap_or(0.)
        };
        let flag = |name| self.property(name).is_some_and(|v| v == "yes");
        let width = number("width") as i64;
        let height = number("height") as i64;
        let seeking = flag("seeking");
        let duration = number("duration");
        Snapshot {
            position: number("time-pos"),
            duration,
            paused: flag("pause"),
            rate: number("speed"),
            seeking,
            ready: width > 0 && height > 0 && duration > 0. && !seeking && !flag("idle-active"),
            width,
            height,
            audio_codec: self.property("audio-codec-name"),
            video_codec: self.property("video-format"),
            hardware_decoder: self.property("hwdec-current"),
            tracks: self.tracks(),
        }
    }
}
impl Drop for Client {
    fn drop(&mut self) {
        self.registry.revoke();
        // SAFETY: this is the sole owner. The handle is destroyed exactly once,
        // before the registry and Api/library fields drop. Destruction joins all
        // callbacks while their registry and stream cookies are still alive.
        unsafe { (self.api.destroy)(self.handle.as_ptr()) };
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn native_arguments_reject_nul_without_loading_a_library() {
        assert!(text("safe path with spaces.mkv").is_ok());
        assert!(text("bad\0path").is_err());
    }
    #[test]
    fn scoped_streams_have_independent_cursors_and_revoke_access() {
        let path = std::env::temp_dir().join(format!("syncvoice-mpv-{}", uuid::Uuid::new_v4()));
        std::fs::write(&path, b"abcdef").unwrap();
        let source = Source {
            token: "selected".into(),
            file: Arc::new(File::open(&path).unwrap()),
            length: 6,
            active: Arc::new(AtomicBool::new(true)),
        };
        let mut registry = Registry {
            selected: Mutex::new(Some(source)),
        };
        let registry_ptr = std::ptr::from_mut(&mut registry).cast();
        let open = |uri: &str| {
            let mut uri = text(uri).unwrap().into_bytes_with_nul();
            let mut info = StreamInfo {
                cookie: std::ptr::null_mut(),
                read: None,
                seek: None,
                size: None,
                close: None,
                cancel: None,
            };
            let result = unsafe { open_stream(registry_ptr, uri.as_mut_ptr().cast(), &mut info) };
            (result, info)
        };
        assert!(open("syncvoice-mpv://unselected").0 < 0);
        let (status, first) = open("syncvoice-mpv://selected");
        assert_eq!(status, 0);
        let (_, second) = open("syncvoice-mpv://selected");
        let read = |info: &StreamInfo, len| {
            let mut bytes = vec![0u8; len];
            let count = unsafe { read_stream(info.cookie, bytes.as_mut_ptr().cast(), len as u64) };
            (count, bytes)
        };
        assert_eq!(read(&first, 3), (3, b"abc".to_vec()));
        assert_eq!(read(&second, 2), (2, b"ab".to_vec()));
        assert_eq!(read(&first, 3), (3, b"def".to_vec()));
        assert_eq!(unsafe { seek_stream(second.cookie, 2) }, 2);
        assert_eq!(read(&second, 2), (2, b"cd".to_vec()));
        assert_eq!(unsafe { size_stream(first.cookie) }, 6);
        assert!(unsafe { seek_stream(first.cookie, -1) } < 0);
        unsafe { cancel_stream(first.cookie) };
        assert!(read(&first, 1).0 < 0);
        registry.revoke();
        assert!(read(&second, 1).0 < 0);
        assert!(open("syncvoice-mpv://selected").0 < 0);
        unsafe {
            close_stream(first.cookie);
            close_stream(second.cookie);
        }
        drop(registry);
        std::fs::remove_file(path).unwrap();
    }
    #[test]
    #[ignore = "requires the checksum-pinned native DLL and authorized real MKV"]
    fn actual_libmpv_decodes_and_controls_real_episode() {
        use std::time::{Duration, Instant};
        let library = std::env::var("SYNCVOICE_LIBMPV_PATH").expect("set the pinned DLL path");
        let source = std::env::var("SYNCVOICE_MPV_TEST_FILE").expect("set the authorized MKV path");
        let client = Client::new(Path::new(&library), Output::Headless).unwrap();
        client.load_scoped(File::open(&source).unwrap()).unwrap();
        let deadline = Instant::now() + Duration::from_secs(15);
        while !client.snapshot().ready && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(25));
        }
        let initial = client.snapshot();
        assert!(initial.ready, "native file never became ready: {initial:?}");
        assert!(initial.tracks.iter().filter(|t| t.kind == "audio").count() >= 3);
        assert!(initial.tracks.iter().filter(|t| t.kind == "sub").count() >= 5);
        client.play().unwrap();
        std::thread::sleep(Duration::from_millis(300));
        assert!(client.snapshot().position > 0.05);
        client.pause().unwrap();
        assert!(client.snapshot().paused);
        client.seek(600.).unwrap();
        let deadline = Instant::now() + Duration::from_secs(5);
        while (client.snapshot().position - 600.).abs() > 0.15 && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(10));
        }
        assert!((client.snapshot().position - 600.).abs() < 0.15);
        client.set_rate(1.03).unwrap();
        assert_eq!(client.snapshot().rate, 1.03);
        client.set_rate(0.97).unwrap();
        assert_eq!(client.snapshot().rate, 0.97);
        client.set_rate(1.).unwrap();
        client.set_volume(0.25).unwrap();
        for id in 1..=3 {
            client.select_audio(id).unwrap();
            assert_eq!(client.property("aid"), Some(id.to_string()));
        }
        client.select_audio(2).unwrap();
        client.select_subtitle(Some(3)).unwrap();
        assert!(client.seek(f64::NAN).is_err());
        assert!(client.set_rate(f64::INFINITY).is_err());
        assert!(client.select_audio(99999).is_err());
        assert!(client.select_subtitle(Some(99999)).is_err());
        client.add_subtitle_text("[Script Info]\nScriptType: v4.00+\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour\nStyle: Default,Arial,30,&H00FFFFFF\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:09:59.00,0:10:05.00,Default,,0,0,0,,Phase4 external cue", "Phase4 external").unwrap();
        client.set_subtitle_delay(0.6).unwrap();
        assert_eq!(
            client
                .property("sub-delay")
                .unwrap()
                .parse::<f64>()
                .unwrap(),
            0.6
        );
        assert!(
            client
                .tracks()
                .iter()
                .any(|track| track.external && track.kind == "sub" && track.selected)
        );
        assert!(client.add_subtitle_text("bad\0text", "test").is_err());
        assert!(client.set_subtitle_delay(f64::NAN).is_err());
        let result = serde_json::json!({"clientApi":client.version(),"initial":initial,"afterSeekAndTrackSelection":client.snapshot(),"mode":"in-process libmpv; headless output; physical audio/rendering not measured"});
        if let Ok(path) = std::env::var("SYNCVOICE_MPV_TEST_REPORT") {
            std::fs::write(path, serde_json::to_vec_pretty(&result).unwrap()).unwrap();
        }
        client.stop().unwrap();
    }
}
