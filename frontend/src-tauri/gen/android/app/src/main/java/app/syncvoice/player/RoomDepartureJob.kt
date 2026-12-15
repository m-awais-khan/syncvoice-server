package app.syncvoice.player

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID

class RoomDepartureJob : JobService() {
  companion object {
    fun schedule(context: Context, endpoint: URL, body: ByteArray) {
      // Recents can kill the app process right after the activity is destroyed.
      // Transient extras let the system deliver the request without writing membership to disk.
      val extras = Bundle().apply {
        putString("endpoint", endpoint.toExternalForm())
        putByteArray("body", body)
        putLong("expires", SystemClock.elapsedRealtime() + 15_000)
      }
      val scheduler = context.getSystemService(JobScheduler::class.java)
      val builder = JobInfo.Builder(UUID.randomUUID().hashCode() and Int.MAX_VALUE,
        ComponentName(context, RoomDepartureJob::class.java)).setTransientExtras(extras)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
        scheduler.schedule(builder.setExpedited(true).build()) == JobScheduler.RESULT_SUCCESS) return
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) builder.setExpedited(false)
      scheduler.schedule(builder.setOverrideDeadline(0).build())
    }
  }

  override fun onStartJob(params: JobParameters): Boolean {
    val extras = params.transientExtras
    val endpoint = extras.getString("endpoint") ?: return false
    val body = extras.getByteArray("body") ?: return false
    if (SystemClock.elapsedRealtime() >= extras.getLong("expires")) return false
    Thread({
      runCatching {
        val connection = URL(endpoint).openConnection() as HttpURLConnection
        try {
          connection.requestMethod = "POST"
          connection.connectTimeout = 2500
          connection.readTimeout = 2500
          connection.instanceFollowRedirects = false
          connection.doOutput = true
          connection.setRequestProperty("Content-Type", "application/json")
          connection.setFixedLengthStreamingMode(body.size)
          connection.outputStream.use { it.write(body) }
          connection.responseCode
        } finally {
          connection.disconnect()
        }
      }
      jobFinished(params, false)
    }, "syncvoice-room-departure").start()
    return true
  }

  override fun onStopJob(params: JobParameters): Boolean = false
}
