package com.rql.dailyaccounts

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.PowerManager
import android.util.Log
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

class ScheduledExpenseAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val appContext = context.applicationContext
        val pendingResult = goAsync()
        val pm = appContext.getSystemService(Context.POWER_SERVICE) as? PowerManager
        val wakeLock = pm?.newWakeLock(
            PowerManager.PARTIAL_WAKE_LOCK,
            "dailyaccounts:ScheduledExpenseWakeLock"
        )?.apply {
            setReferenceCounted(false)
            acquire(30_000L)
        }

        val itemId = intent?.getStringExtra(ScheduledExpenseAlarmHelper.EXTRA_ITEM_ID)
        Log.d("SchedExpenseReceiver", "Alarm broadcast received itemId=$itemId action=${intent?.action}")

        CoroutineScope(Dispatchers.IO).launch {
            try {
                val processedCount = ScheduledExpenseProcessor.processDueExpenses(appContext, itemId)
                Log.d("SchedExpenseReceiver", "Alarm broadcast finished itemId=$itemId processedCount=$processedCount")
            } catch (e: Exception) {
                Log.e("SchedExpenseReceiver", "Error executing scheduled expense alarm", e)
            } finally {
                try {
                    if (wakeLock?.isHeld == true) {
                        wakeLock.release()
                    }
                } catch (_: Exception) {}
                pendingResult.finish()
            }
        }
    }
}
