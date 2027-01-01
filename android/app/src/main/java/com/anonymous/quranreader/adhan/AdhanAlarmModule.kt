package com.anonymous.quranreader.adhan

import android.app.AlarmManager
import android.content.Context
import android.content.Intent
import android.os.Build
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import org.json.JSONArray
import org.json.JSONObject

// Exposes the native adhan alarms and player to JavaScript.
class AdhanAlarmModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "AdhanAlarm"

  private fun prefs() =
    reactApplicationContext.getSharedPreferences(AdhanAlarmHelper.PREFS_NAME, Context.MODE_PRIVATE)

  @ReactMethod
  fun schedule(alarms: ReadableArray) {
    val context = reactApplicationContext
    val manager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    cancelStoredAlarms(context, manager)

    val stored = JSONArray()
    val now = System.currentTimeMillis()
    for (i in 0 until alarms.size()) {
      val map = alarms.getMap(i) ?: continue
      val at = if (map.hasKey("at")) map.getDouble("at").toLong() else 0L
      val prayer = map.getString("prayer") ?: ""
      val sound = map.getString("sound") ?: "adhan"
      if (at <= now + 2000L) continue
      val requestCode = AdhanAlarmHelper.requestCodeFor(at)
      val pending = AdhanAlarmHelper.pendingIntent(context, requestCode, at, prayer, sound)
      AdhanAlarmHelper.setAlarm(context, manager, at, pending)
      stored.put(
        JSONObject().apply {
          put("at", at)
          put("prayer", prayer)
          put("sound", sound)
          put("requestCode", requestCode)
        },
      )
    }
    prefs().edit().putString(AdhanAlarmHelper.KEY_ALARMS, stored.toString()).apply()
  }

  private fun cancelStoredAlarms(context: Context, manager: AlarmManager) {
    val raw = prefs().getString(AdhanAlarmHelper.KEY_ALARMS, null) ?: return
    try {
      val stored = JSONArray(raw)
      for (i in 0 until stored.length()) {
        val item = stored.optJSONObject(i) ?: continue
        val at = item.optLong("at", 0L)
        val requestCode = item.optInt("requestCode", AdhanAlarmHelper.requestCodeFor(at))
        val prayer = item.optString("prayer", "")
        val sound = item.optString("sound", "adhan")
        val pending = AdhanAlarmHelper.pendingIntent(context, requestCode, at, prayer, sound)
        manager.cancel(pending)
        pending.cancel()
      }
    } catch (_: Exception) {
      // Ignore broken stored data.
    }
    prefs().edit().remove(AdhanAlarmHelper.KEY_ALARMS).apply()
  }

  @ReactMethod
  fun cancelAll() {
    val context = reactApplicationContext
    val manager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    cancelStoredAlarms(context, manager)
  }

  @ReactMethod
  fun play(prayer: String, sound: String) {
    val context = reactApplicationContext
    val intent = Intent(context, AdhanPlaybackService::class.java).apply {
      action = AdhanPlaybackService.ACTION_PLAY
      putExtra(AdhanAlarmHelper.EXTRA_PRAYER, prayer)
      putExtra(AdhanAlarmHelper.EXTRA_SOUND, sound)
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      context.startForegroundService(intent)
    } else {
      context.startService(intent)
    }
  }

  @ReactMethod
  fun stop() {
    val context = reactApplicationContext
    context.stopService(Intent(context, AdhanPlaybackService::class.java))
  }

  @ReactMethod
  fun isPlaying(promise: Promise) {
    promise.resolve(AdhanPlaybackService.isPlaying)
  }
}
