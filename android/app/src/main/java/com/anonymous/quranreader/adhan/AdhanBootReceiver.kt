package com.anonymous.quranreader.adhan

import android.app.AlarmManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import org.json.JSONArray

// Restores the adhan alarms after a reboot or an app update.
class AdhanBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      Intent.ACTION_BOOT_COMPLETED,
      Intent.ACTION_MY_PACKAGE_REPLACED,
      Intent.ACTION_TIME_CHANGED,
      Intent.ACTION_TIMEZONE_CHANGED -> Unit
      else -> return
    }

    val prefs = context.getSharedPreferences(AdhanAlarmHelper.PREFS_NAME, Context.MODE_PRIVATE)
    val raw = prefs.getString(AdhanAlarmHelper.KEY_ALARMS, null) ?: return
    val manager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    try {
      val stored = JSONArray(raw)
      val keep = JSONArray()
      val now = System.currentTimeMillis()
      for (i in 0 until stored.length()) {
        val item = stored.optJSONObject(i) ?: continue
        val at = item.optLong("at", 0L)
        if (at <= now) continue
        val prayer = item.optString("prayer", "")
        val sound = item.optString("sound", "adhan")
        val requestCode = item.optInt("requestCode", AdhanAlarmHelper.requestCodeFor(at))
        val pending = AdhanAlarmHelper.pendingIntent(context, requestCode, at, prayer, sound)
        AdhanAlarmHelper.setAlarm(context, manager, at, pending)
        keep.put(item)
      }
      prefs.edit().putString(AdhanAlarmHelper.KEY_ALARMS, keep.toString()).apply()
    } catch (_: Exception) {
      // Keep the app stable if the stored data is broken.
    }
  }
}
