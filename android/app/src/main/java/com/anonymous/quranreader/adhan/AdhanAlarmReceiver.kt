package com.anonymous.quranreader.adhan

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

// Starts the adhan player when a scheduled prayer alarm fires.
class AdhanAlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != AdhanAlarmHelper.ACTION_PLAY_ADHAN) return

    val prayer = intent.getStringExtra(AdhanAlarmHelper.EXTRA_PRAYER) ?: ""
    val sound = intent.getStringExtra(AdhanAlarmHelper.EXTRA_SOUND) ?: "adhan"
    val at = intent.getLongExtra(AdhanAlarmHelper.EXTRA_AT, 0L)

    // Play the adhan only when it is the current prayer time. A late alarm
    // (for example after the device was off) is skipped.
    val now = System.currentTimeMillis()
    if (at > 0L && now - at > 90_000L) return

    val serviceIntent = Intent(context, AdhanPlaybackService::class.java).apply {
      action = AdhanPlaybackService.ACTION_PLAY
      putExtra(AdhanAlarmHelper.EXTRA_PRAYER, prayer)
      putExtra(AdhanAlarmHelper.EXTRA_SOUND, sound)
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      context.startForegroundService(serviceIntent)
    } else {
      context.startService(serviceIntent)
    }
  }
}
