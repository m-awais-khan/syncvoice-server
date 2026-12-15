package app.syncvoice.player

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.atomic.AtomicBoolean

class RoomPresenceService : Service() {
  companion object {
    private const val TAG = "SyncVoiceRoomPresence"
    private const val CHANNEL_ID = "active_room"
    private const val NOTIFICATION_ID = 41
    private const val ACTION_SYNC = "app.syncvoice.player.ROOM_SYNC"
    private const val ACTION_DEPART = "app.syncvoice.player.ROOM_DEPART"
    private const val ACTION_STOP = "app.syncvoice.player.ROOM_STOP"
    private const val EXTRA_ENDPOINT = "endpoint"
    private const val EXTRA_BODY = "body"

    fun sync(context: Context, endpoint: URL, body: ByteArray) {
      val intent = Intent(context, RoomPresenceService::class.java).apply {
        action = ACTION_SYNC
        putExtra(EXTRA_ENDPOINT, endpoint.toExternalForm())
        putExtra(EXTRA_BODY, body)
      }
      context.startForegroundService(intent)
    }

    fun stop(context: Context) {
      context.stopService(Intent(context, RoomPresenceService::class.java).apply { action = ACTION_STOP })
    }

    fun depart(context: Context, endpoint: URL, body: ByteArray) {
      val intent = Intent(context, RoomPresenceService::class.java).apply {
        action = ACTION_DEPART
        putExtra(EXTRA_ENDPOINT, endpoint.toExternalForm())
        putExtra(EXTRA_BODY, body)
      }
      context.startService(intent)
    }
  }

  @Volatile private var departure: Pair<URL, ByteArray>? = null
  private val departureStarted = AtomicBoolean(false)
  @Volatile private var presenceGeneration = 0

  override fun onCreate() {
    super.onCreate()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val channel = NotificationChannel(CHANNEL_ID, "Active watch room", NotificationManager.IMPORTANCE_LOW).apply {
        description = "Keeps your SyncVoice room connected while the app is in the background"
        setShowBadge(false)
      }
      getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      presenceGeneration++
      departure = null
      stopForeground(STOP_FOREGROUND_REMOVE)
      stopSelf(startId)
      return START_NOT_STICKY
    }
    val endpoint = intent?.getStringExtra(EXTRA_ENDPOINT)?.let { runCatching { URL(it) }.getOrNull() }
    val body = intent?.getByteArrayExtra(EXTRA_BODY)
    if (endpoint == null || body == null) {
      Log.e(TAG, "Room presence service received an invalid command")
      stopSelf(startId)
      return START_NOT_STICKY
    }
    if (intent.action == ACTION_DEPART) {
      Log.i(TAG, "Activity destruction requested authenticated room departure")
      val activeRequest = departure
      if (activeRequest == null || activeRequest.first.toExternalForm() != endpoint.toExternalForm() || !activeRequest.second.contentEquals(body)) {
        departure = endpoint to body
        presenceGeneration++
        departureStarted.set(false)
      }
      sendDeparture(endpoint, body, presenceGeneration)
      return START_NOT_STICKY
    }
    departure = endpoint to body
    presenceGeneration++
    departureStarted.set(false)
    startForeground(NOTIFICATION_ID, notification())
    Log.i(TAG, "Active room presence service started")
    return START_NOT_STICKY
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    Log.i(TAG, "Recents task removal received")
    val request = departure
    if (request == null) {
      stopSelf()
      return
    }
    sendDeparture(request.first, request.second, presenceGeneration)
    super.onTaskRemoved(rootIntent)
  }

  private fun sendDeparture(endpoint: URL, body: ByteArray, generation: Int) {
    if (!departureStarted.compareAndSet(false, true)) return
    Thread({
      var failure: Exception? = null
      for (attempt in 1..6) {
        try {
          val connection = endpoint.openConnection() as HttpURLConnection
          try {
            connection.requestMethod = "POST"
            connection.connectTimeout = 4000
            connection.readTimeout = 4000
            connection.instanceFollowRedirects = false
            connection.doOutput = true
            connection.setRequestProperty("Content-Type", "application/json")
            connection.setFixedLengthStreamingMode(body.size)
            connection.outputStream.use { it.write(body) }
            val status = connection.responseCode
            if (status in 200..299) {
              Log.i(TAG, "Authenticated room departure completed with HTTP $status")
              failure = null
              break
            }
            failure = IllegalStateException("Room departure returned HTTP $status")
          } finally {
            connection.disconnect()
          }
        } catch (error: Exception) {
          failure = error
        }
        Log.w(TAG, "Room departure attempt $attempt failed", failure)
        if (attempt < 6) Thread.sleep(attempt * 1000L)
      }
      if (failure != null) Log.e(TAG, "Room departure could not be confirmed after retries", failure)
      if (generation == presenceGeneration) {
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
      }
    }, "syncvoice-task-departure").start()
  }

  private fun notification(): Notification {
    val returnIntent = Intent(this, MainActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }
    val pendingIntent = PendingIntent.getActivity(this, 0, returnIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    return NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(R.mipmap.ic_launcher)
      .setContentTitle("SyncVoice room active")
      .setContentText("Tap to return to your room")
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setContentIntent(pendingIntent)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .build()
  }

  override fun onBind(intent: Intent?): IBinder? = null
}
