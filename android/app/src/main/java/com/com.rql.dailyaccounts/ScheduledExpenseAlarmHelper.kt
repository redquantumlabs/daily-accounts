package com.rql.dailyaccounts

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.util.Log
import androidx.core.app.AlarmManagerCompat
import org.json.JSONArray

object ScheduledExpenseAlarmHelper {
    private const val TAG = "SchedExpenseAlarm"
    private const val PREFS_NAME = "scheduled_expense_alarms"
    private const val KEY_TRACKED_IDS = "tracked_ids"
    private const val KEY_TIMESTAMP_PREFIX = "ts_"
    const val ACTION_TRIGGER_SCHEDULED_EXPENSE = "com.rql.dailyaccounts.ACTION_TRIGGER_SCHEDULED_EXPENSE"
    const val EXTRA_ITEM_ID = "scheduled_expense_id"

    fun canScheduleExactAlarms(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return false
        return alarmManager.canScheduleExactAlarms()
    }

    fun scheduleAlarm(context: Context, itemId: String, triggerTimeMillis: Long) {
        val appContext = context.applicationContext
        val now = System.currentTimeMillis()
        if (triggerTimeMillis <= now) {
            cancelAlarm(appContext, itemId)
            return
        }

        // Skip re-programming AlarmManager if the exact same trigger time and PendingIntent already exist
        val existingTimestamp = getTrackedTimestamp(appContext, itemId)
        val existingPending = buildPendingIntent(
            appContext,
            itemId,
            PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
        )
        if (existingTimestamp == triggerTimeMillis && existingPending != null) {
            return
        }

        val alarmManager = appContext.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        val pendingIntent = buildPendingIntent(
            appContext,
            itemId,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        ) ?: return

        try {
            if (canScheduleExactAlarms(appContext)) {
                AlarmManagerCompat.setExactAndAllowWhileIdle(
                    alarmManager,
                    AlarmManager.RTC_WAKEUP,
                    triggerTimeMillis,
                    pendingIntent
                )
                Log.d(TAG, "Scheduled exact idle-wakeup alarm id=$itemId at=$triggerTimeMillis (in ${(triggerTimeMillis - now) / 1000}s)")
            } else {
                AlarmManagerCompat.setAndAllowWhileIdle(
                    alarmManager,
                    AlarmManager.RTC_WAKEUP,
                    triggerTimeMillis,
                    pendingIntent
                )
                Log.d(TAG, "Scheduled inexact idle-wakeup alarm id=$itemId at=$triggerTimeMillis")
            }
            saveTrackedAlarm(appContext, itemId, triggerTimeMillis)
        } catch (e: SecurityException) {
            Log.w(TAG, "Exact alarm permission missing, falling back to setAndAllowWhileIdle", e)
            try {
                AlarmManagerCompat.setAndAllowWhileIdle(
                    alarmManager,
                    AlarmManager.RTC_WAKEUP,
                    triggerTimeMillis,
                    pendingIntent
                )
                saveTrackedAlarm(appContext, itemId, triggerTimeMillis)
            } catch (ex: Exception) {
                Log.e(TAG, "Failed to schedule fallback alarm for $itemId", ex)
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to schedule alarm for $itemId", e)
        }
    }

    fun cancelAlarm(context: Context, itemId: String) {
        val appContext = context.applicationContext
        val alarmManager = appContext.getSystemService(Context.ALARM_SERVICE) as? AlarmManager
        val pendingIntent = buildPendingIntent(appContext, itemId, PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE)
        if (pendingIntent != null) {
            try {
                alarmManager?.cancel(pendingIntent)
                pendingIntent.cancel()
                Log.d(TAG, "Cancelled alarm id=$itemId")
            } catch (e: Exception) {
                Log.w(TAG, "Failed to cancel alarm for $itemId", e)
            }
        }
        removeTrackedAlarm(appContext, itemId)
    }

    fun syncFromJsonArray(context: Context, scheduledArray: JSONArray) {
        val appContext = context.applicationContext
        val now = System.currentTimeMillis()
        val activeFutureIds = mutableSetOf<String>()

        for (i in 0 until scheduledArray.length()) {
            val item = scheduledArray.optJSONObject(i) ?: continue
            val itemId = item.optString("id", "")
            if (itemId.isEmpty()) continue
            val isProcessed = item.optBoolean("isProcessed", false)
            if (isProcessed) {
                cancelAlarm(appContext, itemId)
                continue
            }

            val scheduleMillis = ScheduledExpenseProcessor.parseIsoToMillis(item.optString("scheduleDate", ""))
            if (scheduleMillis != null && scheduleMillis > now) {
                activeFutureIds.add(itemId)
                scheduleAlarm(appContext, itemId, scheduleMillis)
            } else {
                cancelAlarm(appContext, itemId)
            }
        }

        cancelAllTrackedAlarmsIfNeeded(appContext, activeFutureIds)
    }

    fun cancelAllTrackedAlarmsIfNeeded(context: Context, keepIds: JSONArray) {
        val keepSet = mutableSetOf<String>()
        for (i in 0 until keepIds.length()) {
            keepIds.optJSONObject(i)?.optString("id", "")?.takeIf { it.isNotEmpty() }?.let { keepSet.add(it) }
        }
        cancelAllTrackedAlarmsIfNeeded(context, keepSet)
    }

    private fun cancelAllTrackedAlarmsIfNeeded(context: Context, keepIds: Set<String>) {
        val tracked = getTrackedIds(context)
        for (id in tracked) {
            if (!keepIds.contains(id)) {
                cancelAlarm(context, id)
            }
        }
    }

    private fun buildPendingIntent(context: Context, itemId: String, flags: Int): PendingIntent? {
        val intent = Intent(context, ScheduledExpenseAlarmReceiver::class.java).apply {
            action = ACTION_TRIGGER_SCHEDULED_EXPENSE
            data = Uri.parse("dailyaccounts://scheduled_expense/$itemId")
            putExtra(EXTRA_ITEM_ID, itemId)
            addFlags(Intent.FLAG_RECEIVER_FOREGROUND)
        }
        return PendingIntent.getBroadcast(context, itemId.hashCode(), intent, flags)
    }

    private fun getTrackedIds(context: Context): Set<String> {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getStringSet(KEY_TRACKED_IDS, emptySet())?.toSet() ?: emptySet()
    }

    private fun getTrackedTimestamp(context: Context, itemId: String): Long {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getLong("$KEY_TIMESTAMP_PREFIX$itemId", -1L)
    }

    private fun saveTrackedAlarm(context: Context, itemId: String, triggerTimeMillis: Long) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val current = prefs.getStringSet(KEY_TRACKED_IDS, emptySet())?.toMutableSet() ?: mutableSetOf()
        val editor = prefs.edit()
        if (current.add(itemId)) {
            editor.putStringSet(KEY_TRACKED_IDS, current)
        }
        editor.putLong("$KEY_TIMESTAMP_PREFIX$itemId", triggerTimeMillis)
        editor.apply()
    }

    private fun removeTrackedAlarm(context: Context, itemId: String) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val current = prefs.getStringSet(KEY_TRACKED_IDS, emptySet())?.toMutableSet() ?: mutableSetOf()
        val editor = prefs.edit()
        if (current.remove(itemId)) {
            editor.putStringSet(KEY_TRACKED_IDS, current)
        }
        editor.remove("$KEY_TIMESTAMP_PREFIX$itemId")
        editor.apply()
    }
}
