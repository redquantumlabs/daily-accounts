package com.rql.dailyaccounts

import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

class ScheduledExpenseAlarmModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "ScheduledExpenseAlarm"

    @ReactMethod
    fun scheduleAlarm(id: String, triggerTimeMillis: Double, promise: Promise) {
        try {
            android.util.Log.d("SchedExpenseModule", "JS requested scheduleAlarm id=$id at=${triggerTimeMillis.toLong()}")
            ScheduledExpenseAlarmHelper.scheduleAlarm(
                reactContext.applicationContext,
                id,
                triggerTimeMillis.toLong()
            )
            promise.resolve(null)
        } catch (e: Exception) {
            promise.reject("SCHED_ALARM_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun cancelAlarm(id: String, promise: Promise) {
        try {
            ScheduledExpenseAlarmHelper.cancelAlarm(reactContext.applicationContext, id)
            promise.resolve(null)
        } catch (e: Exception) {
            promise.reject("CANCEL_ALARM_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun syncAlarms(promise: Promise) {
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val processedCount = ScheduledExpenseProcessor.processDueExpenses(
                    reactContext.applicationContext,
                    null
                )
                promise.resolve(processedCount)
            } catch (e: Exception) {
                promise.reject("SYNC_ALARM_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun canScheduleExactAlarms(promise: Promise) {
        try {
            promise.resolve(ScheduledExpenseAlarmHelper.canScheduleExactAlarms(reactContext.applicationContext))
        } catch (e: Exception) {
            promise.resolve(true)
        }
    }
}
