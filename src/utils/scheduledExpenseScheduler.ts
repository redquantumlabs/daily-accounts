import { NativeModules, Platform } from 'react-native';
import notifee, { AndroidImportance } from '@notifee/react-native';
import { SCHEDULED_EXPENSES_TRIGGER_PREFIX, SCHEDULED_EXPENSES_CHANNEL_ID } from './scheduledExpenseConstants';

const { ScheduledExpenseAlarm } = NativeModules;

export interface ScheduledExpenseTriggerItem {
  id: string;
  amount: number;
  description: string;
  expenseDate: string;
  scheduleDate: string;
  isProcessed: boolean;
}

export const ensureScheduledExpenseChannel = async () => {
  await notifee.createChannel({
    id: SCHEDULED_EXPENSES_CHANNEL_ID,
    name: 'Scheduled Expenses',
    importance: AndroidImportance.HIGH,
    sound: 'default',
  });
};

export const hasNativeScheduledExpenseAlarm = (): boolean => {
  return Platform.OS === 'android' && Boolean(ScheduledExpenseAlarm?.scheduleAlarm);
};

export const scheduleExpenseTrigger = async (item: ScheduledExpenseTriggerItem, _currency: string = '') => {
  if (item.isProcessed) return;

  const triggerTime = new Date(item.scheduleDate).getTime();
  const now = Date.now();

  // If already passed, do not schedule future trigger
  if (triggerTime <= now) return;

  try {
    await ensureScheduledExpenseChannel();

    // Cancel any legacy Notifee trigger so it never double-fires
    const legacyTriggerId = `${SCHEDULED_EXPENSES_TRIGGER_PREFIX}${item.id}`;
    await notifee.cancelTriggerNotification(legacyTriggerId).catch(() => { });

    if (hasNativeScheduledExpenseAlarm()) {
      await ScheduledExpenseAlarm.scheduleAlarm(item.id, triggerTime);
    }
  } catch (error) {
    console.warn('[scheduleExpenseTrigger] Failed to schedule trigger:', error);
  }
};

export const cancelScheduledExpenseTrigger = async (id: string) => {
  try {
    if (Platform.OS === 'android' && ScheduledExpenseAlarm?.cancelAlarm) {
      await ScheduledExpenseAlarm.cancelAlarm(id);
    }
    const legacyTriggerId = `${SCHEDULED_EXPENSES_TRIGGER_PREFIX}${id}`;
    await notifee.cancelTriggerNotification(legacyTriggerId).catch(() => { });
  } catch (error) {
    console.warn('[cancelScheduledExpenseTrigger] Failed to cancel trigger:', error);
  }
};

export const syncScheduledExpenseAlarms = async (): Promise<number> => {
  try {
    // Clean up any legacy Notifee scheduled expense triggers
    const existingIds = await notifee.getTriggerNotificationIds().catch(() => []);
    const legacyIds = existingIds.filter(id => id.startsWith(SCHEDULED_EXPENSES_TRIGGER_PREFIX));
    if (legacyIds.length > 0) {
      await notifee.cancelTriggerNotifications(legacyIds).catch(() => { });
    }

    if (Platform.OS === 'android' && ScheduledExpenseAlarm?.syncAlarms) {
      await ensureScheduledExpenseChannel();
      const processedCount = await ScheduledExpenseAlarm.syncAlarms();
      return typeof processedCount === 'number' ? processedCount : 0;
    }
  } catch (error) {
    console.warn('[syncScheduledExpenseAlarms] Failed to sync alarms:', error);
  }
  return 0;
};

export const canScheduleExactScheduledAlarms = async (): Promise<boolean> => {
  try {
    if (Platform.OS === 'android' && ScheduledExpenseAlarm?.canScheduleExactAlarms) {
      return Boolean(await ScheduledExpenseAlarm.canScheduleExactAlarms());
    }
  } catch {
    // fallback true
  }
  return true;
};

export const notifyScheduledExpenseAdded = async (
  item: { description: string; amount: number; expenseDate: string },
  currency: string = ''
) => {
  try {
    await ensureScheduledExpenseChannel();
    const expenseDateFormatted = new Date(item.expenseDate).toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    await notifee.displayNotification({
      title: 'Scheduled Expense Added',
      body: `${item.description} (${currency}${item.amount}) has been recorded for ${expenseDateFormatted}.`,
      android: {
        channelId: SCHEDULED_EXPENSES_CHANNEL_ID,
        smallIcon: 'ic_notification',
        largeIcon: 'ic_launcher',
        circularLargeIcon: true,
        showTimestamp: true,
        pressAction: { id: 'default' },
      },
    });
  } catch (error) {
    console.warn('[notifyScheduledExpenseAdded] Failed to display notification:', error);
  }
};
