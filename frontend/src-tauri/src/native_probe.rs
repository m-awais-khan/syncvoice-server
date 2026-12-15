//! Opt-in development surface for native-engine feasibility, never a release feature.
//! The runner owns the player process; no shell or file access is granted through IPC.
#[tauri::command]
pub async fn probe_surface(
    window: tauri::WebviewWindow,
    x: i32,
    y: i32,
    width: i32,
    height: i32,
) -> Result<String, String> {
    #[cfg(all(windows, debug_assertions, feature = "native-probe"))]
    {
        use tauri::Manager;
        if std::env::var_os("SYNCVOICE_NATIVE_FIXTURE_DIR").is_none() {
            return Err("Native probe was not enabled at startup".into());
        }
        if x < 0 || y < 0 || !(64..=7680).contains(&width) || !(64..=4320).contains(&height) {
            return Err("Invalid native viewport".into());
        }
        let parent = window.hwnd().map_err(|e| e.to_string())?.0 as usize;
        // A normal HWND video surface cannot share a pixel with opaque WebView2.
        // Verify reserved native video + separate HTML chrome, not false CSS z-index claims.
        let size = window.inner_size().map_err(|e| e.to_string())?;
        let chrome_y = y + height + 20;
        if chrome_y + 64 > size.height as i32 {
            return Err("Not enough room for reserved WebView controls".into());
        }
        let webview = window
            .app_handle()
            .get_webview(window.label())
            .ok_or("Missing WebView")?;
        webview
            .set_bounds(tauri::Rect {
                position: tauri::PhysicalPosition::new(0, chrome_y).into(),
                size: tauri::PhysicalSize::new(size.width, size.height - chrome_y as u32).into(),
            })
            .map_err(|e| e.to_string())?;
        let (tx, rx) = tokio::sync::oneshot::channel();
        window
            .run_on_main_thread(move || {
                // SAFETY: STATIC is a system window class. The parent is an owned live
                // Tauri HWND; creation occurs on its UI thread. No pointer is dereferenced.
                let hwnd = unsafe {
                    win32::CreateWindowExW(
                        0,
                        "STATIC\0".encode_utf16().collect::<Vec<_>>().as_ptr(),
                        std::ptr::null(),
                        0x50000000 | 0x04000000 | 0x02000000,
                        x,
                        y,
                        width,
                        height,
                        parent as *mut _,
                        std::ptr::null_mut(),
                        std::ptr::null_mut(),
                        std::ptr::null_mut(),
                    )
                };
                let _ = tx.send(if hwnd.is_null() {
                    Err("Native viewport creation failed".into())
                } else {
                    Ok((hwnd as usize).to_string())
                });
            })
            .map_err(|e| e.to_string())?;
        rx.await.map_err(|e| e.to_string())?
    }
    #[cfg(not(all(windows, debug_assertions, feature = "native-probe")))]
    {
        let _ = (window, x, y, width, height);
        Err("Native probe is disabled in this build".into())
    }
}

#[tauri::command]
pub fn close_probe_surface(window: tauri::WebviewWindow, handle: String) -> Result<(), String> {
    #[cfg(all(windows, debug_assertions, feature = "native-probe"))]
    {
        use tauri::Manager;
        if std::env::var_os("SYNCVOICE_NATIVE_FIXTURE_DIR").is_none() {
            return Err("Native probe is disabled".into());
        }
        let parent = window.hwnd().map_err(|e| e.to_string())?.0 as usize;
        let hwnd: usize = handle.parse().map_err(|_| "Invalid viewport")?;
        let size = window.inner_size().map_err(|e| e.to_string())?;
        if let Some(webview) = window.app_handle().get_webview(window.label()) {
            webview
                .set_bounds(tauri::Rect {
                    position: tauri::PhysicalPosition::new(0, 0).into(),
                    size: size.into(),
                })
                .map_err(|e| e.to_string())?;
        }
        window
            .run_on_main_thread(move || {
                // SAFETY: only a direct child of this app window can be destroyed.
                unsafe {
                    if win32::GetParent(hwnd as *mut _) as usize == parent {
                        win32::DestroyWindow(hwnd as *mut _);
                    }
                }
            })
            .map_err(|e| e.to_string())?;
        Ok(())
    }
    #[cfg(not(all(windows, debug_assertions, feature = "native-probe")))]
    {
        let _ = (window, handle);
        Err("Native probe is disabled in this build".into())
    }
}

#[cfg(all(windows, debug_assertions, feature = "native-probe"))]
mod win32 {
    use std::ffi::c_void;
    #[link(name = "user32")]
    unsafe extern "system" {
        pub fn CreateWindowExW(
            ex_style: u32,
            class: *const u16,
            title: *const u16,
            style: u32,
            x: i32,
            y: i32,
            width: i32,
            height: i32,
            parent: *mut c_void,
            menu: *mut c_void,
            instance: *mut c_void,
            param: *mut c_void,
        ) -> *mut c_void;
        pub fn GetParent(hwnd: *mut c_void) -> *mut c_void;
        pub fn DestroyWindow(hwnd: *mut c_void) -> i32;
    }
}
