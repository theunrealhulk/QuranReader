package com.anonymous.quranreader.adhan

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.net.Uri
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import com.anonymous.quranreader.R

// Plays the full adhan in the background with a notification that has a
// stop button. The service keeps playing when the app is closed.
class AdhanPlaybackService : Service() {
  companion object {
    const val ACTION_PLAY = "com.anonymous.quranreader.adhan.PLAY"
    const val ACTION_STOP = "com.anonymous.quranreader.adhan.STOP"
    const val CHANNEL_ID = "adhan-playback"
    const val NOTIFICATION_ID = 7741

    @Volatile
    var isPlaying: Boolean = false
  }

  private var player: MediaPlayer? = null
  private var currentPrayer: String? = null

  override fun onCreate() {
    super.onCreate()
    createChannel()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_STOP -> {
        stopPlayback()
        return START_NOT_STICKY
      }
      else -> {
        val prayer = intent?.getStringExtra(AdhanAlarmHelper.EXTRA_PRAYER) ?: ""
        val sound = intent?.getStringExtra(AdhanAlarmHelper.EXTRA_SOUND) ?: "adhan"
        startPlayback(prayer, sound)
      }
    }
    return START_NOT_STICKY
  }

  private fun createChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      val channel = NotificationChannel(
        CHANNEL_ID,
        "الأذان",
        NotificationManager.IMPORTANCE_LOW,
      ).apply {
        description = "تشغيل الأذان"
        setSound(null, null)
        enableVibration(false)
        lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      }
      manager.createNotificationChannel(channel)
    }
  }

  private fun stopIntent(): PendingIntent {
    val intent = Intent(this, AdhanPlaybackService::class.java).apply { action = ACTION_STOP }
    val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    } else {
      PendingIntent.FLAG_UPDATE_CURRENT
    }
    return PendingIntent.getService(this, 2, intent, flags)
  }

  private fun openAppIntent(): PendingIntent? {
    val launch = packageManager.getLaunchIntentForPackage(packageName) ?: return null
    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    } else {
      PendingIntent.FLAG_UPDATE_CURRENT
    }
    return PendingIntent.getActivity(this, 3, launch, flags)
  }

  private fun buildNotification(prayer: String): Notification {
    val builder = NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
      .setContentTitle("حان وقت الصلاة")
      .setContentText(if (prayer.isNotEmpty()) "أذان ${prayer}" else "الأذان")
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setSilent(true)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .addAction(android.R.drawable.ic_media_pause, "إيقاف الأذان", stopIntent())
    openAppIntent()?.let { builder.setContentIntent(it) }
    return builder.build()
  }

  private fun startForegroundCompat(notification: Notification) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(
        NOTIFICATION_ID,
        notification,
        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK,
      )
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }
  }

  private fun startPlayback(prayer: String, sound: String) {
    val notification = buildNotification(prayer)
    // The JS timer and the alarm can both trigger at the same prayer time.
    // Do not restart the adhan when it is already playing for this prayer.
    val alreadyPlaying = try {
      player?.isPlaying == true
    } catch (_: Exception) {
      false
    }
    if (alreadyPlaying && currentPrayer == prayer) {
      startForegroundCompat(notification)
      return
    }

    stopPlayerOnly()
    currentPrayer = prayer
    startForegroundCompat(notification)

    val resId = if (sound == "adhan_fajr") R.raw.adhan_fajr else R.raw.adhan
    try {
      val attributes = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_MEDIA)
        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
        .build()
      val mp = MediaPlayer().apply {
        setAudioAttributes(attributes)
        setDataSource(this@AdhanPlaybackService, Uri.parse("android.resource://$packageName/$resId"))
        setWakeMode(this@AdhanPlaybackService, PowerManager.PARTIAL_WAKE_LOCK)
        prepare()
        setOnCompletionListener { stopPlayback() }
        setOnErrorListener { _, _, _ ->
          stopPlayback()
          true
        }
        start()
      }
      player = mp
      isPlaying = true
    } catch (_: Exception) {
      stopPlayback()
    }
  }

  private fun stopPlayerOnly() {
    isPlaying = false
    player?.let { mp ->
      try {
        mp.stop()
      } catch (_: Exception) {
      }
      try {
        mp.release()
      } catch (_: Exception) {
      }
    }
    player = null
    currentPrayer = null
  }

  private fun stopPlayback() {
    stopPlayerOnly()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      stopForeground(STOP_FOREGROUND_REMOVE)
    } else {
      @Suppress("DEPRECATION")
      stopForeground(true)
    }
    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    manager.cancel(NOTIFICATION_ID)
    stopSelf()
  }

  override fun onDestroy() {
    stopPlayerOnly()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      stopForeground(STOP_FOREGROUND_REMOVE)
    } else {
      @Suppress("DEPRECATION")
      stopForeground(true)
    }
    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    manager.cancel(NOTIFICATION_ID)
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null
}
