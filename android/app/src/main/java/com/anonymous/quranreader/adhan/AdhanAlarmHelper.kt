package com.anonymous.quranreader.adhan

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build

// Shared helpers to schedule the native adhan alarms.
object AdhanAlarmHelper {
  const val PREFS_NAME = "adhan_alarms"
  const val KEY_ALARMS = "alarms"
  const val ACTION_PLAY_ADHAN = "com.anonymous.quranreader.adhan.ALARM"
  const val EXTRA_PRAYER = "prayer"
  const val EXTRA_SOUND = "sound"
  const val EXTRA_AT = "at"

  fun requestCodeFor(at: Long): Int = (at / 1000L).toInt() and 0x7fffffff

  fun pendingIntent(
    context: Context,
    requestCode: Int,
    at: Long,
    prayer: String,
    sound: String,
  ): PendingIntent {
    val intent = Intent(context, AdhanAlarmReceiver::class.java).apply {
      action = ACTION_PLAY_ADHAN
      data = Uri.parse("quranreader://adhan/$requestCode")
      putExtra(EXTRA_PRAYER, prayer)
      putExtra(EXTRA_SOUND, sound)
      putExtra(EXTRA_AT, at)
    }
    val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    } else {
      PendingIntent.FLAG_UPDATE_CURRENT
    }
    return PendingIntent.getBroadcast(context, requestCode, intent, flags)
  }

  fun setAlarm(context: Context, manager: AlarmManager, at: Long, pending: PendingIntent) {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !manager.canScheduleExactAlarms()) {
        manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
      } else {
        manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
      }
    } catch (error: SecurityException) {
      manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
    } catch (error: Exception) {
      manager.set(AlarmManager.RTC_WAKEUP, at, pending)
    }
  }
}
