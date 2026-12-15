//! Debug feasibility bridge: retain a Java Surface/application context for the
//! entire libmpv lifetime. Native video never crosses the WebView boundary.
#![cfg(all(target_os = "android", debug_assertions, feature = "native-probe"))]
use crate::native_player::ControlsLayout;
use jni::objects::GlobalRef;
pub struct Surface {
    pub surface: GlobalRef,
    _environment: &'static Environment,
}
struct Environment {
    vm: jni::JavaVM,
    _context: GlobalRef,
    _codec: libloading::Library,
}
static ENVIRONMENT: std::sync::OnceLock<Result<Environment, String>> = std::sync::OnceLock::new();

#[link(name = "android")]
unsafe extern "C" {
    fn ANativeWindow_fromSurface(
        env: *mut jni::sys::JNIEnv,
        surface: jni::sys::jobject,
    ) -> *mut std::ffi::c_void;
    fn ANativeWindow_getFormat(window: *mut std::ffi::c_void) -> i32;
    fn ANativeWindow_setBuffersGeometry(
        window: *mut std::ffi::c_void,
        width: i32,
        height: i32,
        format: i32,
    ) -> i32;
    fn ANativeWindow_release(window: *mut std::ffi::c_void);
}

impl Surface {
    pub fn resize_buffers(&self, width: u32, height: u32) -> Result<(), String> {
        if !(64..=7680).contains(&width) || !(64..=7680).contains(&height) {
            return Err("Invalid native surface dimensions".into());
        }
        let env = self
            ._environment
            .vm
            .attach_current_thread()
            .map_err(|e| e.to_string())?;
        // The retained Java Surface remains alive for the worker lifetime. Match
        // its buffer geometry before notifying mpv: a paused EGL output can keep
        // rendering into its old-sized buffer after an Android layout change.
        // Mirrors mpv's vo/context_android resize fix (mpv-android issue 991).
        unsafe {
            let window = ANativeWindow_fromSurface(
                env.get_native_interface(),
                self.surface.as_obj().as_raw(),
            );
            if window.is_null() {
                return Err("Native surface is unavailable".into());
            }
            let format = ANativeWindow_getFormat(window);
            let result =
                ANativeWindow_setBuffersGeometry(window, width as i32, height as i32, format);
            ANativeWindow_release(window);
            if result != 0 {
                return Err(format!("Native buffer resize failed ({result})"));
            }
        }
        Ok(())
    }
}
pub async fn set_controls_layout(
    window: &tauri::WebviewWindow,
    mode: ControlsLayout,
) -> Result<(), String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    window
        .with_webview(move |webview| {
            webview.jni_handle().exec(move |env, activity, _| {
                let result = env
                    .call_method(
                        activity,
                        "setMpvRoomControlsLayout",
                        "(I)V",
                        &[jni::objects::JValue::Int(mode as i32)],
                    )
                    .map(|_| ())
                    .map_err(|e| e.to_string());
                if result.is_err() {
                    let _ = env.exception_clear();
                }
                let _ = tx.send(result);
            });
        })
        .map_err(|e| e.to_string())?;
    tokio::time::timeout(std::time::Duration::from_secs(5), rx)
        .await
        .map_err(|_| "Controls layout timed out".to_string())?
        .map_err(|e| e.to_string())?
}
pub async fn prepare(window: &tauri::WebviewWindow, room: bool) -> Result<Surface, String> {
    for attempt in 0..100 {
        let (tx, rx) = tokio::sync::oneshot::channel();
        window
            .with_webview(move |webview| {
                webview.jni_handle().exec(move |env, activity, webview| {
                    let result = (|| -> Result<Option<Surface>, String> {
                        if attempt == 0 && room {
                            env.call_method(
                                activity,
                                "openMpvRoomSurface",
                                "(Landroid/webkit/WebView;)V",
                                &[jni::objects::JValue::Object(webview)],
                            )
                            .map_err(|e| e.to_string())?;
                        } else if attempt == 0 {
                            env.call_method(activity, "openMpvProbeSurface", "()V", &[])
                                .map_err(|e| e.to_string())?;
                        }
                        let surface = env
                            .call_method(
                                activity,
                                "getMpvProbeSurface",
                                "()Landroid/view/Surface;",
                                &[],
                            )
                            .and_then(|v| v.l())
                            .map_err(|e| e.to_string())?;
                        if surface.is_null() {
                            return Ok(None);
                        }
                        let surface = env.new_global_ref(surface).map_err(|e| e.to_string())?;
                        // FFmpeg retains this exact JNI handle process-wide. Keep
                        // one application reference/library alive across probes.
                        let environment = ENVIRONMENT
                            .get_or_init(|| {
                                let context = env
                                    .call_method(
                                        activity,
                                        "getApplicationContext",
                                        "()Landroid/content/Context;",
                                        &[],
                                    )
                                    .and_then(|v| v.l())
                                    .map_err(|e| e.to_string())?;
                                let context =
                                    env.new_global_ref(context).map_err(|e| e.to_string())?;
                                let vm = env.get_java_vm().map_err(|e| e.to_string())?;
                                // FFmpeg's Android decoders/audio output need the app VM and
                                // a retained application context, matching its public JNI API.
                                let codec = unsafe { libloading::Library::new("libavcodec.so") }
                                    .map_err(|e| e.to_string())?;
                                type SetJava = unsafe extern "C" fn(
                                    *mut std::ffi::c_void,
                                    *mut std::ffi::c_void,
                                )
                                    -> i32;
                                unsafe {
                                    let set_vm: libloading::Symbol<SetJava> = codec
                                        .get(b"av_jni_set_java_vm\0")
                                        .map_err(|e| e.to_string())?;
                                    let set_context: libloading::Symbol<SetJava> = codec
                                        .get(b"av_jni_set_android_app_ctx\0")
                                        .map_err(|e| e.to_string())?;
                                    if set_vm(vm.get_java_vm_pointer().cast(), std::ptr::null_mut())
                                        < 0
                                        || set_context(
                                            context.as_obj().as_raw().cast(),
                                            std::ptr::null_mut(),
                                        ) < 0
                                    {
                                        return Err(
                                            "FFmpeg Android context initialization failed".into()
                                        );
                                    }
                                }
                                Ok(Environment {
                                    vm,
                                    _context: context,
                                    _codec: codec,
                                })
                            })
                            .as_ref()
                            .map_err(Clone::clone)?;
                        Ok(Some(Surface {
                            surface,
                            _environment: environment,
                        }))
                    })();
                    if result.is_err() {
                        let _ = env.exception_clear();
                    }
                    let _ = tx.send(result);
                });
            })
            .map_err(|e| e.to_string())?;
        if let Some(surface) = tokio::time::timeout(std::time::Duration::from_secs(3), rx)
            .await
            .map_err(|_| "Surface initialization timed out".to_string())?
            .map_err(|e| e.to_string())??
        {
            return Ok(surface);
        }
        tokio::time::sleep(std::time::Duration::from_millis(25)).await;
    }
    Err("Android native Surface never became valid".into())
}
pub fn close(window: &tauri::WebviewWindow) {
    let _ = window.with_webview(|webview| {
        webview.jni_handle().exec(|env, activity, _| {
            if env
                .call_method(activity, "closeMpvProbeSurface", "()V", &[])
                .is_err()
            {
                let _ = env.exception_clear();
            }
        })
    });
}
