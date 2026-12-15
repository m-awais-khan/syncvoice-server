//! Only an OS-picker-selected descriptor is exposed. Paths/URIs never come from JS.
use sha2::{Digest, Sha256};
use std::{
    fs::File,
    io::{Read, Seek, SeekFrom},
    sync::{Arc, Mutex},
};
use tauri::{
    Manager,
    http::{Request, Response, StatusCode},
};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_fs::{FilePath, FsExt, OpenOptions};

const MAX_CHUNK: u64 = 2 * 1024 * 1024;
#[derive(Default, Clone)]
pub struct MediaAccess(pub Arc<Mutex<Option<MediaFile>>>);
pub struct MediaFile {
    token: String,
    file: File,
    size: u64,
    mime: &'static str,
}
impl MediaAccess {
    pub fn clone_selected(&self, token: &str) -> Result<File, String> {
        let lock = self.0.lock().map_err(|e| e.to_string())?;
        let media = lock
            .as_ref()
            .filter(|m| m.token == token)
            .ok_or("Selection expired")?;
        media.file.try_clone().map_err(|e| e.to_string())
    }
}
#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SelectedMedia {
    token: String,
    name: String,
    size: u64,
    hash: String,
}
#[derive(Default)]
pub struct ValidationSelection(pub Mutex<Option<SelectedMedia>>);

pub fn fingerprint(file: &mut File, size: u64) -> std::io::Result<String> {
    let mut digest = Sha256::new();
    for start in [0, size / 2, size.saturating_sub(65536)] {
        file.seek(SeekFrom::Start(start))?;
        let mut bytes = vec![0; 65536.min(size - start) as usize];
        file.read_exact(&mut bytes)?;
        digest.update(bytes);
    }
    digest.update(size.to_string().as_bytes());
    file.rewind()?;
    Ok(format!("{:x}", digest.finalize()))
}

#[tauri::command]
pub async fn pick_media(app: tauri::AppHandle) -> Result<Option<SelectedMedia>, String> {
    if cfg!(debug_assertions) && std::env::var_os("SYNCVOICE_NATIVE_FIXTURE_DIR").is_some() {
        let prepared = app
            .state::<ValidationSelection>()
            .0
            .lock()
            .map_err(|e| e.to_string())?
            .take();
        if let Some(prepared) = prepared {
            return Ok(Some(prepared));
        }
    }
    tauri::async_runtime::spawn_blocking(move || {
        let Some(path) = app
            .dialog()
            .file()
            .add_filter("Video", &["mp4", "mkv", "webm", "mov"])
            .blocking_pick_file()
        else {
            return Ok(None);
        };
        let mut options = OpenOptions::new();
        options.read(true);
        // Android Fs opens content:// via ContentResolver. Never turn it into a fake OS path.
        let file = app
            .fs()
            .open(path.clone(), options)
            .map_err(|e| e.to_string())?;
        let name = match path {
            FilePath::Path(path) => path
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_else(|| "Selected video".into()),
            FilePath::Url(url) => url
                .path_segments()
                .and_then(|mut s| s.next_back())
                .unwrap_or("Selected video")
                .to_string(),
        };
        register_file(&app, file, name).map(Some)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn close_media(access: tauri::State<'_, MediaAccess>, token: String) {
    if let Ok(mut media) = access.0.lock()
        && media.as_ref().is_some_and(|m| m.token == token)
    {
        *media = None;
    }
}

fn register_file(
    app: &tauri::AppHandle,
    mut file: File,
    name: String,
) -> Result<SelectedMedia, String> {
    let size = file.metadata().map_err(|e| e.to_string())?.len();
    if size == 0 {
        return Err("The selected provider returned an empty or non-seekable file. Choose a downloaded local copy.".into());
    }
    let hash = fingerprint(&mut file, size).map_err(|e| {
        format!(
            "This provider does not support random access: {e}. Choose a downloaded local copy."
        )
    })?;
    let mut header = vec![0; size.min(4096) as usize];
    file.read_exact(&mut header).map_err(|e| e.to_string())?;
    file.rewind().map_err(|e| e.to_string())?;
    let mime = if header.starts_with(&[0x1a, 0x45, 0xdf, 0xa3]) {
        if header.windows(4).any(|w| w == b"webm") {
            "video/webm"
        } else {
            "video/x-matroska"
        }
    } else if header.get(4..8) == Some(b"ftyp") {
        "video/mp4"
    } else {
        "application/octet-stream"
    };
    let token = uuid::Uuid::new_v4().to_string();
    *app.state::<MediaAccess>()
        .0
        .lock()
        .map_err(|e| e.to_string())? = Some(MediaFile {
        token: token.clone(),
        file,
        size,
        mime,
    });
    Ok(SelectedMedia {
        token,
        name,
        size,
        hash,
    })
}

/// Opt-in development probe. Release builds reject it; the app UI never calls it.
#[tauri::command]
pub fn open_validation_fixture(
    app: tauri::AppHandle,
    name: String,
) -> Result<SelectedMedia, String> {
    if !cfg!(debug_assertions) {
        return Err("Validation is unavailable in release builds".into());
    }
    if ![
        "h264-aac.mp4",
        "h264-multiaudio-ass.mkv",
        "hevc10-aac.mkv",
        "fmab-real.mkv",
    ]
    .contains(&name.as_str())
    {
        return Err("Unknown validation fixture".into());
    }
    let root = std::env::var_os("SYNCVOICE_NATIVE_FIXTURE_DIR")
        .ok_or("Validation was not enabled at startup")?;
    let root = std::fs::canonicalize(root).map_err(|e| e.to_string())?;
    let real = name == "fmab-real.mkv";
    let path = if real {
        // Explicit developer startup grant; never a path supplied through IPC.
        std::fs::canonicalize(
            std::env::var_os("SYNCVOICE_NATIVE_REAL_FILE")
                .ok_or("Real-media validation was not enabled at startup")?,
        )
    } else {
        std::fs::canonicalize(root.join(&name))
    }
    .map_err(|e| e.to_string())?;
    if !real && path.parent() != Some(root.as_path()) {
        return Err("Fixture is outside the validation directory".into());
    }
    let prepared = register_file(&app, File::open(path).map_err(|e| e.to_string())?, name)?;
    *app.state::<ValidationSelection>()
        .0
        .lock()
        .map_err(|e| e.to_string())? = Some(prepared.clone());
    Ok(prepared)
}

#[tauri::command]
pub fn finish_validation(app: tauri::AppHandle) -> Result<(), String> {
    if !cfg!(debug_assertions) || std::env::var_os("SYNCVOICE_NATIVE_FIXTURE_DIR").is_none() {
        return Err("Validation was not enabled".into());
    }
    app.exit(0);
    Ok(())
}

fn range(value: Option<&str>, size: u64) -> Option<(u64, u64)> {
    if size == 0 {
        return None;
    }
    let (start, end) = if let Some(value) = value {
        let (start, end) = value.strip_prefix("bytes=")?.split_once('-')?;
        if start.is_empty() {
            let suffix: u64 = end.parse().ok()?;
            if suffix == 0 {
                return None;
            }
            (size.saturating_sub(suffix), size - 1)
        } else {
            (
                start.parse().ok()?,
                if end.is_empty() {
                    size - 1
                } else {
                    end.parse::<u64>().ok()?.min(size - 1)
                },
            )
        }
    } else {
        (0, size - 1)
    };
    if start >= size || end < start {
        return None;
    }
    Some((start, end.min(start.saturating_add(MAX_CHUNK - 1))))
}

pub fn respond(access: &MediaAccess, request: Request<Vec<u8>>) -> Response<Vec<u8>> {
    let error = |status| {
        Response::builder()
            .status(status)
            .header("Access-Control-Allow-Origin", "*")
            .body(Vec::new())
            .unwrap()
    };
    if request.method() == "OPTIONS" {
        return Response::builder()
            .status(204)
            .header("Access-Control-Allow-Origin", "*")
            .header("Access-Control-Allow-Headers", "Range")
            .header("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
            .body(Vec::new())
            .unwrap();
    }
    if request.method() != "GET" && request.method() != "HEAD" {
        return error(StatusCode::METHOD_NOT_ALLOWED);
    }
    let Ok(mut lock) = access.0.lock() else {
        return error(StatusCode::INTERNAL_SERVER_ERROR);
    };
    let Some(media) = lock
        .as_mut()
        .filter(|m| request.uri().path().trim_start_matches('/') == m.token)
    else {
        return error(StatusCode::NOT_FOUND);
    };
    let requested = request.headers().get("Range").and_then(|v| v.to_str().ok());
    let Some((start, end)) = range(requested, media.size) else {
        return Response::builder()
            .status(416)
            .header("Content-Range", format!("bytes */{}", media.size))
            .header("Access-Control-Allow-Origin", "*")
            .body(Vec::new())
            .unwrap();
    };
    let length = end - start + 1;
    let partial = requested.is_some() || length != media.size;
    let mut body = Vec::new();
    if request.method() != "HEAD" {
        body.resize(length as usize, 0);
        if media
            .file
            .seek(SeekFrom::Start(start))
            .and_then(|_| media.file.read_exact(&mut body))
            .is_err()
        {
            return error(StatusCode::INTERNAL_SERVER_ERROR);
        }
    }
    let mut response = Response::builder()
        .status(if partial { 206 } else { 200 })
        .header("Content-Type", media.mime)
        .header("Content-Length", length)
        .header("Accept-Ranges", "bytes")
        .header("Cache-Control", "no-store")
        .header("Access-Control-Allow-Origin", "*")
        .header(
            "Access-Control-Expose-Headers",
            "Content-Range, Content-Length, Accept-Ranges",
        );
    if partial {
        response = response.header(
            "Content-Range",
            format!("bytes {start}-{end}/{}", media.size),
        );
    }
    response.body(body).unwrap()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn native_fingerprint_and_scoped_range_reads_match_the_browser_contract() {
        let path = std::env::temp_dir().join(format!("syncvoice-media-{}", uuid::Uuid::new_v4()));
        std::fs::write(&path, b"abcdef").unwrap();
        let mut file = File::open(&path).unwrap();
        assert_eq!(
            fingerprint(&mut file, 6).unwrap(),
            "46b2eeeb862d00d811c11be8bd5db11d0e4c865ca8b12094b679d9b908dd3a8d"
        );
        let access = MediaAccess(Arc::new(Mutex::new(Some(MediaFile {
            token: "allowed".into(),
            file,
            size: 6,
            mime: "video/mp4",
        }))));
        let request = |method| {
            Request::builder()
                .method(method)
                .uri("media://localhost/allowed")
                .header("Range", "bytes=2-4")
                .body(Vec::new())
                .unwrap()
        };
        let response = respond(&access, request("GET"));
        assert_eq!(response.status(), StatusCode::PARTIAL_CONTENT);
        assert_eq!(response.headers()["Content-Range"], "bytes 2-4/6");
        assert_eq!(response.body(), b"cde");
        assert!(respond(&access, request("HEAD")).body().is_empty());
        *access.0.lock().unwrap() = None;
        assert_eq!(
            respond(&access, request("GET")).status(),
            StatusCode::NOT_FOUND
        );
        std::fs::remove_file(path).unwrap();
    }
    #[test]
    fn bounded_ranges_support_seeking_suffixes_and_reject_invalid_input() {
        assert_eq!(range(Some("bytes=100-199"), 1000), Some((100, 199)));
        assert_eq!(range(Some("bytes=-20"), 1000), Some((980, 999)));
        assert_eq!(
            range(Some("bytes=10-"), u64::MAX),
            Some((10, 10 + MAX_CHUNK - 1))
        );
        assert_eq!(range(None, u64::MAX), Some((0, MAX_CHUNK - 1)));
        for value in [
            "bytes=-0",
            "bytes=1000-",
            "bytes=3-2",
            "bytes=1-2,4-5",
            "garbage",
        ] {
            assert_eq!(range(Some(value), 1000), None);
        }
        assert_eq!(range(None, 0), None);
    }
    #[test]
    fn descriptor_scope_rejects_arbitrary_paths() {
        let response = respond(
            &MediaAccess::default(),
            Request::builder()
                .uri("media://localhost/C:/private.txt")
                .body(Vec::new())
                .unwrap(),
        );
        assert_eq!(response.status(), StatusCode::NOT_FOUND);
    }
}
