package app.syncvoice.player

import android.os.Bundle
import android.view.Gravity
import android.view.Surface
import android.view.SurfaceView
import android.view.SurfaceHolder
import android.app.AppOpsManager
import android.content.pm.PackageManager
import android.Manifest
import android.view.ViewGroup
import android.widget.FrameLayout
import android.webkit.WebView
import android.view.View
import android.view.WindowManager
import androidx.activity.enableEdgeToEdge
import androidx.activity.SystemBarStyle
import androidx.activity.OnBackPressedCallback
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import android.graphics.Color
import android.util.Log
import java.net.URL
import org.json.JSONObject

class MainActivity : TauriActivity() {
  companion object { private const val ROOM_PRESENCE_TAG = "SyncVoiceRoomPresence" }
  // JNI values from native_player::ControlsLayout.
  private enum class ControlsLayout { Dock, Chat, Overlay }
  private var mpvProbe: SurfaceView? = null
  private var roomWebView: WebView? = null
  private var originalHeight = 0
  private var originalY = 0f
  private var nativeHost: FrameLayout? = null
  private var layoutListener: View.OnLayoutChangeListener? = null
  private var roomControlsLayout = ControlsLayout.Dock
  private var activityWebView: WebView? = null
  private var backPending = false
  private var roomDeparture: Pair<URL, ByteArray>? = null
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge(statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT), navigationBarStyle = SystemBarStyle.dark(Color.rgb(8, 8, 10)))
    super.onCreate(savedInstanceState)
    // The viewport bridge below handles IME insets. Platform panning would
    // apply a second offset and leave landscape chat displaced after blur.
    window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING)
    WindowCompat.getInsetsController(window, window.decorView).apply {
      isAppearanceLightStatusBars = false
      isAppearanceLightNavigationBars = false
    }
  }
  // Android edge-to-edge can keep visualViewport at the full window height
  // while IME overlays it. Publish actual view/window insets without resizing
  // the SurfaceView or modifying playback state.
  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    activityWebView = webView
    if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
      WebViewCompat.addWebMessageListener(webView, "syncvoiceRoomDeparture",
        setOf("http://tauri.localhost", "https://tauri.localhost")) { _, message, _, isMainFrame, _ ->
        if (!isMainFrame || activityWebView !== webView || isDestroyed) return@addWebMessageListener
        val value = message.data ?: return@addWebMessageListener
        if (value == "null") {
          roomDeparture = null
          RoomPresenceService.stop(this)
        } else if (value.length <= 2048) {
          runCatching {
            val request = JSONObject(value)
            val endpoint = URL(request.getString("endpoint"))
            require(endpoint.protocol in setOf("http", "https") && endpoint.userInfo == null)
            require(endpoint.path.startsWith("/api/rooms/") && endpoint.path.endsWith("/leave"))
            val body = request.getJSONObject("body").toString().toByteArray(Charsets.UTF_8)
            roomDeparture = endpoint to body
            RoomPresenceService.sync(this, endpoint, body)
          }.onFailure { Log.e(ROOM_PRESENCE_TAG, "Could not hand room departure to Android service", it) }
        }
      }
      WebViewCompat.addWebMessageListener(webView, "syncvoiceViewport",
        setOf("http://tauri.localhost", "https://tauri.localhost")) { _, message, _, isMainFrame, _ ->
        if (isMainFrame && message.data == "ready" && activityWebView === webView && !isDestroyed) {
          webView.post { ViewCompat.requestApplyInsets(webView) }
        }
      }
    }
    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        if (backPending) return
        backPending = true
        // A canceled event means the room UI handled Back before Android
        // moves this root activity into the background.
        webView.evaluateJavascript("window.dispatchEvent(new Event('syncvoice-android-back', {cancelable:true}))") { result ->
          backPending = false
          if (result != "false" && !isFinishing && !isDestroyed) {
            isEnabled = false
            try { onBackPressedDispatcher.onBackPressed() } finally { isEnabled = true }
          }
        }
      }
    })
    webView.overScrollMode = View.OVER_SCROLL_NEVER
    fun publish(insets: WindowInsetsCompat) {
      if (webView.width <= 0 || webView.height <= 0) return
      val location = IntArray(2)
      webView.getLocationInWindow(location)
      val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
      val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
      val imeVisible = insets.isVisible(WindowInsetsCompat.Type.ime())
      val visibleBottom = window.decorView.height - ime.bottom
      val available = if (imeVisible && location[1] < visibleBottom) minOf(webView.height, visibleBottom - location[1]) else webView.height
      val density = resources.displayMetrics.density
      val height = available.coerceAtLeast(1) / density
      val top = (bars.top - location[1]).coerceAtLeast(0) / density
      val bottom = if (imeVisible) 0f else (location[1] + webView.height - (window.decorView.height - bars.bottom)).coerceAtLeast(0) / density
      val left = (bars.left - location[0]).coerceAtLeast(0) / density
      val right = (location[0] + webView.width - (window.decorView.width - bars.right)).coerceAtLeast(0) / density
      webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('native-viewport',{detail:{height:$height,top:$top,bottom:$bottom,left:$left,right:$right}}))", null)
    }
    ViewCompat.setOnApplyWindowInsetsListener(webView) { _, insets ->
      publish(insets)
      layoutMpvRoom(insets)
      insets
    }
    webView.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> ViewCompat.getRootWindowInsets(webView)?.let { publish(it) } }
    ViewCompat.requestApplyInsets(webView)
  }
  override fun onDestroy() {
    val webView = activityWebView
    activityWebView = null
    if (!isChangingConfigurations) {
      roomDeparture?.let { (endpoint, body) ->
        runCatching { RoomPresenceService.depart(this, endpoint, body) }
          .onFailure { Log.e(ROOM_PRESENCE_TAG, "Could not dispatch room departure while destroying activity", it) }
      }
    }
    roomDeparture = null
    super.onDestroy()
    if (webView != null && !isChangingConfigurations) {
      // Release the page and its sockets on task removal even if Android
      // keeps the process around. A stopped activity can still resume.
      (webView.parent as? ViewGroup)?.removeView(webView)
      webView.destroy()
    }
  }
  @Suppress("DEPRECATION")
  fun microphoneAccessAllowed(): Boolean {
    if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) return false
    val ops = getSystemService(APP_OPS_SERVICE) as AppOpsManager
    val mode = ops.checkOpNoThrow(AppOpsManager.OPSTR_RECORD_AUDIO, android.os.Process.myUid(), packageName)
    return mode == AppOpsManager.MODE_ALLOWED
  }
  // Called only by the explicit debug Rust feasibility command on the UI thread.
  // This is not the final room player/layout or a general-purpose JavaScript API.
  fun openMpvProbeSurface() {
    if (mpvProbe != null) return
    val view = SurfaceView(this)
    view.setZOrderOnTop(true)
    view.keepScreenOn = true
    val height = (window.decorView.height * 0.65).toInt().coerceAtLeast(64)
    addContentView(view, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, height, Gravity.TOP))
    mpvProbe = view
  }
  fun getMpvProbeSurface(): Surface? = mpvProbe?.holder?.surface?.takeIf { it.isValid }
  fun openMpvRoomSurface(webView: WebView) {
    if (mpvProbe != null) return
    val host = findViewById<FrameLayout>(android.R.id.content)
    val view = SurfaceView(this)
    // Keep the Surface alive below app controls; panels can cover it without
    // destroying the decoder's retained Surface or changing room playback.
    view.setZOrderOnTop(false)
    view.keepScreenOn = true
    roomWebView = webView
    originalHeight = webView.layoutParams.height
    originalY = webView.translationY
    nativeHost = host
    mpvProbe = view
    // Report the actual buffer dimensions after Android has resized it, rather
    // than the requested layout size before SurfaceHolder catches up.
    view.holder.addCallback(object : SurfaceHolder.Callback {
      override fun surfaceCreated(holder: SurfaceHolder) { }
      override fun surfaceDestroyed(holder: SurfaceHolder) { }
      override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {
        if (mpvProbe === view && width >= 64 && height >= 64) {
          webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('native-surface-size',{detail:{width:" + width + ",height:" + height + "}}))", null)
        }
      }
    })
    host.addView(view, 0, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 64, Gravity.TOP))
    var lastWidth = -1
    var lastHeight = -1
    val listener = View.OnLayoutChangeListener { _, _, _, _, _, _, _, _, _ ->
      if (host.width != lastWidth || host.height != lastHeight) {
        lastWidth = host.width
        lastHeight = host.height
        layoutMpvRoom()
      }
    }
    layoutListener = listener
    host.addOnLayoutChangeListener(listener)
    layoutMpvRoom()
  }
  private fun layoutMpvRoom(insets: WindowInsetsCompat? = null) {
    val host = nativeHost ?: return
    val webView = roomWebView ?: return
    val view = mpvProbe ?: return
    if (host.width <= 0 || host.height <= 0) return
    val fullHeight = host.height
    val density = resources.displayMetrics.density
    val logicalWidth = host.width / density
    val portrait = host.height > host.width
    val windowInsets = insets ?: ViewCompat.getRootWindowInsets(host)
    val bars = windowInsets?.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
    val chat = roomControlsLayout == ControlsLayout.Chat
    val stacked = logicalWidth < 600
    val ime = windowInsets?.getInsets(WindowInsetsCompat.Type.ime())?.bottom ?: 0
    val available = if (ime in 1 until fullHeight) fullHeight - ime else fullHeight
    // Keep the same split as the WebView pane. The existing Surface survives
    // layout and keyboard changes, with mpv fitting the new buffer dimensions.
    val videoLeft = bars?.left ?: 0
    val videoTop = bars?.top ?: 0
    val rightSpace = when {
      portrait || chat && stacked -> bars?.right ?: 0
      chat -> kotlin.math.ceil(minOf(420.0 * density, host.width * 0.45)).toInt()
      else -> bars?.right ?: 0
    }
    val videoWidth = (host.width - videoLeft - rightSpace).coerceAtLeast(1)
    // Match the landscape WebView dock: two 48dp rows, 4dp gap,
    // 4dp inner vertical padding, 2dp border and 4dp outer top padding.
    val dockHeight = (110 * density).toInt() + maxOf((4 * density).toInt(), bars?.bottom ?: 0)
    val chrome = dockHeight.coerceAtMost(fullHeight / 2).coerceAtLeast(1)
    val videoBottom = when {
      portrait -> videoTop + (videoWidth * 9.0 / 16.0).toInt()
      chat && stacked -> (available * 0.3).toInt()
      chat -> minOf(fullHeight - chrome, available)
      else -> fullHeight - (bars?.bottom ?: 0)
    }
    val videoHeight = (videoBottom - videoTop).coerceAtLeast(1)
    val video = view.layoutParams as FrameLayout.LayoutParams
    if (video.width != videoWidth || video.height != videoHeight ||
        video.leftMargin != videoLeft || video.topMargin != videoTop) {
      video.width = videoWidth
      video.height = videoHeight
      video.leftMargin = videoLeft
      video.topMargin = videoTop
      view.layoutParams = video
    }
    val controls = webView.layoutParams
    val controlsHeight = fullHeight
    if (controls.height != controlsHeight) {
      controls.height = controlsHeight
      webView.layoutParams = controls
    }
    webView.translationY = 0f
    webView.setBackgroundColor(Color.TRANSPARENT)
    webView.bringToFront()
  }
  fun setMpvRoomControlsLayout(mode: Int) {
    roomControlsLayout = ControlsLayout.entries[mode]
    layoutMpvRoom()
  }
  fun closeMpvProbeSurface() {
    val view = mpvProbe ?: return
    view.keepScreenOn = false
    (view.parent as? ViewGroup)?.removeView(view)
    layoutListener?.let { nativeHost?.removeOnLayoutChangeListener(it) }
    roomWebView?.let { webView ->
      webView.layoutParams = webView.layoutParams.apply { height = originalHeight }
      webView.translationY = originalY
      webView.setBackgroundColor(Color.rgb(8, 8, 10))
    }
    roomWebView = null
    nativeHost = null
    layoutListener = null
    mpvProbe = null
    roomControlsLayout = ControlsLayout.Dock
  }
}
