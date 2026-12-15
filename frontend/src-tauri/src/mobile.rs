/// A WebView stream handle alone does not establish Android capture permission:
/// denied AppOps can return a live but silenced track. Read only our OS grant.
#[tauri::command]
pub async fn microphone_access(window: tauri::WebviewWindow) -> Result<bool, String> {
    #[cfg(target_os = "android")]
    {
        let (tx, rx) = tokio::sync::oneshot::channel();
        window
            .with_webview(move |webview| {
                webview.jni_handle().exec(move |env, activity, _| {
                    let result = env
                        .call_method(activity, "microphoneAccessAllowed", "()Z", &[])
                        .and_then(|v| v.z())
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
            .map_err(|_| "Microphone permission check timed out".to_string())?
            .map_err(|e| e.to_string())?
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = window;
        Ok(true)
    }
}

/// Tao's desktop window fullscreen API is a no-op on Android. Use the owned
/// Activity's decor view on its UI thread; API 26+ supports these immersive flags.
#[tauri::command]
pub async fn toggle_mobile_fullscreen(
    window: tauri::WebviewWindow,
    enabled: Option<bool>,
) -> Result<bool, String> {
    #[cfg(target_os = "android")]
    {
        let (tx, rx) = tokio::sync::oneshot::channel();
        window
            .with_webview(move |webview| {
                webview.jni_handle().exec(move |env, activity, _| {
                    let result = (|| -> Result<bool, jni::errors::Error> {
                        let window = env
                            .call_method(activity, "getWindow", "()Landroid/view/Window;", &[])?
                            .l()?;
                        let decor = env
                            .call_method(&window, "getDecorView", "()Landroid/view/View;", &[])?
                            .l()?;
                        let flags = env
                            .call_method(&decor, "getSystemUiVisibility", "()I", &[])?
                            .i()?;
                        let entering = enabled.unwrap_or(flags & 4 == 0);
                        let immersive = 4096 | 2 | 4 | 512 | 1024;
                        let next = if entering {
                            flags | immersive
                        } else {
                            flags & !immersive
                        };
                        env.call_method(
                            &decor,
                            "setSystemUiVisibility",
                            "(I)V",
                            &[jni::objects::JValue::Int(next)],
                        )?;
                        Ok(entering)
                    })();
                    if result.is_err() {
                        let _ = env.exception_clear();
                    }
                    let _ = tx.send(result.map_err(|e| e.to_string()));
                });
            })
            .map_err(|e| e.to_string())?;
        tokio::time::timeout(std::time::Duration::from_secs(5), rx)
            .await
            .map_err(|_| "Android fullscreen timed out".to_string())?
            .map_err(|e| e.to_string())?
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = (window, enabled);
        Err("Mobile fullscreen is only available on Android".into())
    }
}
