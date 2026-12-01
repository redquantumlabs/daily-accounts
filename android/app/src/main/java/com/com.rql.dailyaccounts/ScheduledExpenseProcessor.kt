package com.rql.dailyaccounts

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Rect
import android.media.RingtoneManager
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.facebook.react.ReactApplication
import com.facebook.react.modules.core.DeviceEventManagerModule
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.asyncstorage.legacy_storage.Entry
import org.asyncstorage.legacy_storage.LegacyStorageModule
import org.json.JSONArray
import org.json.JSONObject
import java.math.BigDecimal
import java.text.DateFormat
import java.text.SimpleDateFormat
import java.time.Instant
import java.time.OffsetDateTime
import java.time.format.DateTimeFormatter
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.math.abs
import kotlin.math.round
import kotlin.math.sign

object ScheduledExpenseProcessor {
    private const val TAG = "ScheduledExpenseProc"
    private const val SCHEDULED_KEY = "@app_scheduled_expenses"
    private const val EXPENSES_KEY = "@app_expenses"
    private const val CURRENCY_KEY = "@app_currency"
    private const val CHANNEL_ID = "scheduled_expenses_channel"
    private const val CHANNEL_NAME = "Scheduled Expenses"
    private const val TARGET_EARLY_TOLERANCE_MS = 15_000L
    const val EVENT_UPDATED = "ScheduledExpensesUpdated"

    private val mutex = Mutex()

    private data class AddedNotificationInfo(
        val description: String,
        val amountFormatted: String,
        val expenseDateFormatted: String,
    )

    suspend fun processDueExpenses(context: Context, targetItemId: String? = null): Int {
        val appContext = context.applicationContext
        return mutex.withLock {
            try {
                val storage = LegacyStorageModule.getStorageInstance(appContext)
                val entries = storage.getValues(listOf(SCHEDULED_KEY, EXPENSES_KEY, CURRENCY_KEY))
                val valueMap = entries.associateBy({ it.key }, { it.value })

                val scheduledRaw = valueMap[SCHEDULED_KEY]
                if (scheduledRaw.isNullOrBlank()) {
                    ScheduledExpenseAlarmHelper.cancelAllTrackedAlarmsIfNeeded(appContext, JSONArray())
                    return@withLock 0
                }

                val scheduledArray = JSONArray(scheduledRaw)
                val expensesRaw = valueMap[EXPENSES_KEY]
                val expensesArray = if (!expensesRaw.isNullOrBlank()) JSONArray(expensesRaw) else JSONArray()
                val currency = valueMap[CURRENCY_KEY]?.takeIf { it.isNotEmpty() } ?: "$"

                val now = System.currentTimeMillis()
                val nowIso = formatMillisToIso(now)
                val newlyAddedExpenses = mutableListOf<JSONObject>()
                val notificationInfos = mutableListOf<AddedNotificationInfo>()
                var updated = false

                for (i in 0 until scheduledArray.length()) {
                    val item = scheduledArray.optJSONObject(i) ?: continue
                    if (item.optBoolean("isProcessed", false)) continue

                    val itemId = item.optString("id", "")
                    val scheduleDateStr = item.optString("scheduleDate", "")
                    val scheduleMillis = parseIsoToMillis(scheduleDateStr)

                    val isTarget = !targetItemId.isNullOrEmpty() &&
                        itemId == targetItemId &&
                        (scheduleMillis == null || scheduleMillis <= now + TARGET_EARLY_TOLERANCE_MS)
                    val isDue = scheduleMillis != null && scheduleMillis <= now

                    if (isTarget || isDue) {
                        Log.d(TAG, "Processing scheduled expense id=$itemId isTarget=$isTarget isDue=$isDue scheduleMillis=$scheduleMillis now=$now")
                        updated = true
                        val roundedAmount = roundAmount(item.optDouble("amount", 0.0))
                        val description = item.optString("description", "")
                        val expenseDateStr = item.optString("expenseDate", nowIso)
                        val categoryId = if (!item.isNull("categoryId")) item.optString("categoryId", "") else ""
                        val paymentModeId = if (!item.isNull("paymentModeId")) item.optString("paymentModeId", "") else ""

                        val newExpense = JSONObject().apply {
                            put("id", "${System.currentTimeMillis()}_${randomSuffix()}")
                            if (roundedAmount % 1.0 == 0.0 && roundedAmount >= Long.MIN_VALUE && roundedAmount <= Long.MAX_VALUE) {
                                put("amount", roundedAmount.toLong())
                            } else {
                                put("amount", roundedAmount)
                            }
                            put("description", description)
                            put("date", expenseDateStr)
                            if (categoryId.isNotEmpty()) put("categoryId", categoryId)
                            if (paymentModeId.isNotEmpty()) put("paymentModeId", paymentModeId)
                        }

                        newlyAddedExpenses.add(newExpense)
                        item.put("isProcessed", true)
                        item.put("processedAt", nowIso)

                        val expenseMillis = parseIsoToMillis(expenseDateStr) ?: now
                        notificationInfos.add(
                            AddedNotificationInfo(
                                description = description,
                                amountFormatted = formatAmountForNotification(roundedAmount),
                                expenseDateFormatted = formatDisplayDate(expenseMillis),
                            )
                        )
                    }
                }

                if (updated && newlyAddedExpenses.isNotEmpty()) {
                    val mergedList = mutableListOf<JSONObject>()
                    mergedList.addAll(newlyAddedExpenses)
                    for (i in 0 until expensesArray.length()) {
                        expensesArray.optJSONObject(i)?.let { mergedList.add(it) }
                    }
                    mergedList.sortByDescending { exp ->
                        parseIsoToMillis(exp.optString("date", "")) ?: 0L
                    }

                    val mergedExpensesArray = JSONArray()
                    mergedList.forEach { mergedExpensesArray.put(it) }

                    storage.setValues(
                        listOf(
                            Entry(EXPENSES_KEY, mergedExpensesArray.toString()),
                            Entry(SCHEDULED_KEY, scheduledArray.toString()),
                        )
                    )

                    for ((index, info) in notificationInfos.withIndex()) {
                        showAddedNotification(
                            context = appContext,
                            notificationId = ((System.currentTimeMillis() % Int.MAX_VALUE).toInt()) + index,
                            description = info.description,
                            currency = currency,
                            amountFormatted = info.amountFormatted,
                            expenseDateFormatted = info.expenseDateFormatted,
                        )
                    }

                    emitUpdatedEvent(appContext)
                }

                // Sync alarms for all remaining future pending items
                ScheduledExpenseAlarmHelper.syncFromJsonArray(appContext, scheduledArray)

                newlyAddedExpenses.size
            } catch (e: Exception) {
                Log.e(TAG, "Failed to process due scheduled expenses", e)
                0
            }
        }
    }

    suspend fun syncAlarmsFromStorage(context: Context) {
        val appContext = context.applicationContext
        mutex.withLock {
            try {
                val storage = LegacyStorageModule.getStorageInstance(appContext)
                val entries = storage.getValues(listOf(SCHEDULED_KEY))
                val scheduledRaw = entries.firstOrNull { it.key == SCHEDULED_KEY }?.value
                if (scheduledRaw.isNullOrBlank()) {
                    ScheduledExpenseAlarmHelper.syncFromJsonArray(appContext, JSONArray())
                    return@withLock
                }
                val scheduledArray = JSONArray(scheduledRaw)
                ScheduledExpenseAlarmHelper.syncFromJsonArray(appContext, scheduledArray)
            } catch (e: Exception) {
                Log.e(TAG, "Failed to sync alarms from storage", e)
            }
        }
    }

    private fun emitUpdatedEvent(appContext: Context) {
        try {
            val reactApp = appContext as? ReactApplication ?: return
            val reactContext = reactApp.reactHost?.currentReactContext ?: return
            if (reactContext.hasActiveReactInstance()) {
                reactContext
                    .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                    .emit(EVENT_UPDATED, null)
            }
        } catch (e: Exception) {
            Log.w(TAG, "Could not emit ScheduledExpensesUpdated event", e)
        }
    }

    private fun ensureNotificationChannel(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
            val existing = manager.getNotificationChannel(CHANNEL_ID)
            if (existing == null) {
                val channel = NotificationChannel(
                    CHANNEL_ID,
                    CHANNEL_NAME,
                    NotificationManager.IMPORTANCE_HIGH
                ).apply {
                    enableVibration(true)
                    setSound(
                        RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
                        null
                    )
                }
                manager.createNotificationChannel(channel)
            }
        }
    }

    private fun showAddedNotification(
        context: Context,
        notificationId: Int,
        description: String,
        currency: String,
        amountFormatted: String,
        expenseDateFormatted: String,
    ) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                Log.w(TAG, "POST_NOTIFICATIONS permission not granted; skipping notification")
                return
            }
        }

        ensureNotificationChannel(context)

        val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val contentIntent = PendingIntent.getActivity(
            context,
            notificationId,
            launchIntent ?: Intent(),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val largeIcon = getCircularLauncherBitmap(context)
        val body = "$description ($currency$amountFormatted) has been recorded for $expenseDateFormatted."

        val builder = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle("Scheduled Expense Added")
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setAutoCancel(true)
            .setShowWhen(true)
            .setContentIntent(contentIntent)

        if (largeIcon != null) {
            builder.setLargeIcon(largeIcon)
        }

        try {
            NotificationManagerCompat.from(context).notify(notificationId, builder.build())
            Log.d(TAG, "Posted scheduled expense notification id=$notificationId desc=$description")
        } catch (se: SecurityException) {
            Log.w(TAG, "SecurityException posting notification", se)
        }
    }

    private fun getCircularLauncherBitmap(context: Context): Bitmap? {
        return try {
            val src = BitmapFactory.decodeResource(context.resources, R.mipmap.ic_launcher) ?: return null
            val size = minOf(src.width, src.height)
            val output = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(output)
            val paint = Paint(Paint.ANTI_ALIAS_FLAG)
            val rect = Rect(0, 0, size, size)
            val radius = size / 2f
            canvas.drawARGB(0, 0, 0, 0)
            canvas.drawCircle(radius, radius, radius, paint)
            paint.xfermode = PorterDuffXfermode(PorterDuff.Mode.SRC_IN)
            canvas.drawBitmap(src, rect, rect, paint)
            output
        } catch (_: Exception) {
            null
        }
    }

    private fun roundAmount(amount: Double): Double {
        if (amount.isNaN() || amount.isInfinite()) return 0.0
        return sign(amount) * round((abs(amount) + 1e-9) * 100.0) / 100.0
    }

    private fun formatAmountForNotification(rounded: Double): String {
        return if (rounded % 1.0 == 0.0 && rounded >= Long.MIN_VALUE && rounded <= Long.MAX_VALUE) {
            rounded.toLong().toString()
        } else {
            BigDecimal.valueOf(rounded).stripTrailingZeros().toPlainString()
        }
    }

    private fun formatDisplayDate(millis: Long): String {
        return DateFormat.getDateInstance(DateFormat.MEDIUM, Locale.getDefault()).format(Date(millis))
    }

    private fun randomSuffix(): String {
        val chars = "abcdefghijklmnopqrstuvwxyz0123456789"
        return (1..4).map { chars.random() }.joinToString("")
    }

    fun parseIsoToMillis(iso: String?): Long? {
        if (iso.isNullOrBlank()) return null
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                return Instant.parse(iso).toEpochMilli()
            } catch (_: Exception) {}
            try {
                return OffsetDateTime.parse(iso).toInstant().toEpochMilli()
            } catch (_: Exception) {}
        }
        val patterns = arrayOf(
            "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",
            "yyyy-MM-dd'T'HH:mm:ss'Z'",
            "yyyy-MM-dd'T'HH:mm:ss.SSSZ",
            "yyyy-MM-dd'T'HH:mm:ssZ",
        )
        for (pattern in patterns) {
            try {
                val sdf = SimpleDateFormat(pattern, Locale.US).apply {
                    timeZone = TimeZone.getTimeZone("UTC")
                }
                val parsed = sdf.parse(iso)
                if (parsed != null) return parsed.time
            } catch (_: Exception) {}
        }
        return null
    }

    private fun formatMillisToIso(millis: Long): String {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return DateTimeFormatter.ISO_INSTANT.format(Instant.ofEpochMilli(millis))
        }
        val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC")
        }
        return sdf.format(Date(millis))
    }
}
