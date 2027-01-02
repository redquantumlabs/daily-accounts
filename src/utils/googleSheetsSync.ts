import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DEFAULT_GOOGLE_SHEETS_SYNC_CONFIG,
  GoogleSheetsSyncConfig,
  SyncSummaryItem,
} from '../types/sheetsSync';
import { Expense, Category, PaymentMode } from '../context/ExpenseContext';
import { AccountTransaction } from '../context/TransactionContext';
import { parseISOYear } from './dateUtils';

const STORAGE_KEY = '@app_google_sheets_sync_config';

export function extractSpreadsheetId(input: string): string {
  const trimmed = (input || '').trim();
  if (!trimmed) return '';
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  return match ? match[1] : trimmed;
}

export async function loadGoogleSheetsSyncConfig(): Promise<GoogleSheetsSyncConfig> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_GOOGLE_SHEETS_SYNC_CONFIG;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_GOOGLE_SHEETS_SYNC_CONFIG,
      ...parsed,
      transactional: {
        ...DEFAULT_GOOGLE_SHEETS_SYNC_CONFIG.transactional,
        ...(parsed.transactional || {}),
      },
      categorized: {
        ...DEFAULT_GOOGLE_SHEETS_SYNC_CONFIG.categorized,
        ...(parsed.categorized || {}),
      },
      payments: {
        ...DEFAULT_GOOGLE_SHEETS_SYNC_CONFIG.payments,
        ...(parsed.payments || {}),
      },
      expenseYears: Array.isArray(parsed.expenseYears)
        ? parsed.expenseYears
        : DEFAULT_GOOGLE_SHEETS_SYNC_CONFIG.expenseYears,
    };
  } catch {
    return DEFAULT_GOOGLE_SHEETS_SYNC_CONFIG;
  }
}

export async function saveGoogleSheetsSyncConfig(config: GoogleSheetsSyncConfig): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(config));
}

async function callAppsScript(webAppUrl: string, secretKey: string, payload: Record<string, any>) {
  const res = await fetch(webAppUrl.trim(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, secretKey: secretKey.trim() }),
  });
  const text = await res.text();
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Unexpected response from Web App URL. Verify it is deployed as a Web App accessible to "Anyone".');
  }
  if (!data?.ok) {
    throw new Error(data?.error || 'Google Sheets sync failed.');
  }
  return data;
}

export async function pingGoogleSheetsWebApp(webAppUrl: string, secretKey: string): Promise<string> {
  if (!webAppUrl.trim()) {
    throw new Error('Please enter your Google Apps Script Web App URL.');
  }
  const data = await callAppsScript(webAppUrl, secretKey, { action: 'ping' });
  return data.message || 'Connected successfully!';
}

function isoDateOnly(dateStr: string): string {
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr.slice(0, 10);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export async function runGoogleSheetsSync({
  config,
  direction = 'push',
  expenses,
  categories,
  paymentModes,
  transactions,
  onReplaceExpensesForYear,
  onReplaceTransactionsForAccounts,
  onProgress,
}: {
  config: GoogleSheetsSyncConfig;
  direction?: 'push' | 'pull';
  expenses: Expense[];
  categories: Category[];
  paymentModes: PaymentMode[];
  transactions: AccountTransaction[];
  onReplaceExpensesForYear: (year: number, nextExpenses: Expense[]) => Promise<void>;
  onReplaceTransactionsForAccounts: (accountNames: string[], nextTransactions: AccountTransaction[]) => Promise<void>;
  onProgress?: (percent: number, message: string) => void;
}): Promise<{ summary: SyncSummaryItem[]; updatedConfig: GoogleSheetsSyncConfig }> {
  const url = config.webAppUrl.trim();
  if (!url) {
    throw new Error('Please enter your Google Apps Script Web App URL first.');
  }

  const enabledYears = config.expenseYears.filter(y => y.enabled && extractSpreadsheetId(y.spreadsheetId));
  const steps: { label: string; run: () => Promise<SyncSummaryItem> }[] = [];

  const catNameById = new Map(categories.map(c => [c.id, c.name]));
  const modeNameById = new Map(paymentModes.map(m => [m.id, m.name]));
  const catIdByLowerName = new Map(categories.map(c => [c.name.trim().toLowerCase(), c.id]));
  const modeIdByLowerName = new Map(paymentModes.map(m => [m.name.trim().toLowerCase(), m.id]));

  const expensePayloadForAll = expenses.map(exp => ({
    id: exp.id,
    date: isoDateOnly(exp.date),
    amount: exp.amount,
    description: exp.description,
    category: exp.categoryId ? catNameById.get(exp.categoryId) || '' : '',
    paymentMode: exp.paymentModeId ? modeNameById.get(exp.paymentModeId) || '' : '',
  }));

  if (config.transactional.enabled && extractSpreadsheetId(config.transactional.spreadsheetId)) {
    steps.push({
      label: 'Transactional Accounts',
      run: async () => {
        const res = await callAppsScript(url, config.secretKey, {
          action: 'syncTransactional',
          direction,
          spreadsheetId: extractSpreadsheetId(config.transactional.spreadsheetId),
          records: direction === 'push'
            ? transactions.map(t => ({
                id: t.id,
                account: t.account,
                date: isoDateOnly(t.date),
                description: t.description,
                amount: t.amount,
                type: t.type,
              }))
            : [],
        });

        let pulledCount = 0;
        let updatedCount = res.updated || 0;
        if (direction === 'pull') {
          const pulledItems: AccountTransaction[] = (res.pulled || []).map((row: any) => ({
            id: row.syncId || `gs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            account: row.account,
            date: new Date(`${row.date}T12:00:00.000Z`).toISOString(),
            description: row.description || '',
            amount: Number(row.amount || 0),
            type: row.type === 'Credit' ? 'Credit' : 'Debit',
          }));

          const existingById = new Map(transactions.map(t => [t.id, t]));
          updatedCount = 0;
          for (const item of pulledItems) {
            const prev = existingById.get(item.id);
            if (!prev) {
              pulledCount += 1;
            } else if (
              isoDateOnly(prev.date) !== isoDateOnly(item.date) ||
              prev.description.trim() !== item.description.trim() ||
              Math.abs(prev.amount - item.amount) > 0.001 ||
              prev.type !== item.type ||
              prev.account !== item.account
            ) {
              updatedCount += 1;
            }
          }

          const syncedAccounts: string[] = Array.isArray(res.syncedAccounts) ? res.syncedAccounts : [];
          if (syncedAccounts.length > 0) {
            await onReplaceTransactionsForAccounts(syncedAccounts, pulledItems);
          }
        }

        return {
          label: 'Transactional Accounts',
          pushed: res.pushed || 0,
          pulled: pulledCount,
          updated: updatedCount,
        };
      },
    });
  }

  for (const yr of enabledYears) {
    steps.push({
      label: `Account - ${yr.year}`,
      run: async () => {
        const yearExpenses = expenses.filter(e => parseISOYear(e.date) === yr.year);
        const res = await callAppsScript(url, config.secretKey, {
          action: 'syncExpensesYear',
          direction,
          year: yr.year,
          spreadsheetId: extractSpreadsheetId(yr.spreadsheetId),
          records: direction === 'push'
            ? yearExpenses.map(exp => ({
                id: exp.id,
                date: isoDateOnly(exp.date),
                amount: exp.amount,
                description: exp.description,
                category: exp.categoryId ? catNameById.get(exp.categoryId) || '' : '',
                paymentMode: exp.paymentModeId ? modeNameById.get(exp.paymentModeId) || '' : '',
              }))
            : [],
        });

        let pulledCount = 0;
        let updatedCount = res.updated || 0;
        if (direction === 'pull') {
          const pulledExpenses: Expense[] = (res.pulled || []).map((row: any) => {
            const catId = row.category ? catIdByLowerName.get(String(row.category).trim().toLowerCase()) : undefined;
            const modeId = row.paymentMode ? modeIdByLowerName.get(String(row.paymentMode).trim().toLowerCase()) : undefined;
            return {
              id: row.syncId || `gs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              date: new Date(`${row.date}T12:00:00.000Z`).toISOString(),
              amount: Number(row.amount || 0),
              description: row.description || '',
              categoryId: catId,
              paymentModeId: modeId,
            };
          });

          const existingById = new Map(yearExpenses.map(e => [e.id, e]));
          updatedCount = 0;
          for (const item of pulledExpenses) {
            const prev = existingById.get(item.id);
            if (!prev) {
              pulledCount += 1;
            } else if (
              isoDateOnly(prev.date) !== isoDateOnly(item.date) ||
              prev.description.trim() !== item.description.trim() ||
              Math.abs(prev.amount - item.amount) > 0.001 ||
              prev.categoryId !== item.categoryId ||
              prev.paymentModeId !== item.paymentModeId
            ) {
              updatedCount += 1;
            }
          }

          await onReplaceExpensesForYear(yr.year, pulledExpenses);
        }

        return {
          label: `Account - ${yr.year}`,
          pushed: res.pushed || 0,
          pulled: pulledCount,
          updated: updatedCount,
        };
      },
    });
  }

  // Categorized & Payment sheets are App -> Sheet mirrors only
  if (direction === 'push' && config.categorized.enabled && extractSpreadsheetId(config.categorized.spreadsheetId)) {
    steps.push({
      label: 'Categorized Accounts',
      run: async () => {
        const res = await callAppsScript(url, config.secretKey, {
          action: 'syncCategorized',
          spreadsheetId: extractSpreadsheetId(config.categorized.spreadsheetId),
          records: expensePayloadForAll,
        });
        return {
          label: 'Categorized Accounts',
          pushed: res.pushed || 0,
          pulled: 0,
          updated: res.updated || 0,
        };
      },
    });
  }

  if (direction === 'push' && config.payments.enabled && extractSpreadsheetId(config.payments.spreadsheetId)) {
    steps.push({
      label: 'Payment Accounts',
      run: async () => {
        const res = await callAppsScript(url, config.secretKey, {
          action: 'syncPayments',
          spreadsheetId: extractSpreadsheetId(config.payments.spreadsheetId),
          records: expensePayloadForAll,
        });
        return {
          label: 'Payment Accounts',
          pushed: res.pushed || 0,
          pulled: 0,
          updated: res.updated || 0,
        };
      },
    });
  }

  if (steps.length === 0) {
    throw new Error(
      direction === 'pull'
        ? 'Enable Transactional Accounts or at least one Account - YYYY sheet to pull.'
        : 'Enable at least one sheet with a valid Spreadsheet ID before pushing.'
    );
  }

  const summary: SyncSummaryItem[] = [];
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const pct = Math.round((i / steps.length) * 100);
    onProgress?.(pct, `${direction === 'pull' ? 'Pulling' : 'Pushing'} ${step.label}…`);
    try {
      const result = await step.run();
      summary.push(result);
    } catch (e: any) {
      summary.push({
        label: step.label,
        pushed: 0,
        pulled: 0,
        updated: 0,
        error: e?.message || 'Sync error',
      });
    }
    onProgress?.(Math.round(((i + 1) / steps.length) * 100), `Completed ${step.label}`);
  }

  const updatedConfig: GoogleSheetsSyncConfig = {
    ...config,
    lastSyncedAt: new Date().toISOString(),
  };
  await saveGoogleSheetsSyncConfig(updatedConfig);

  return { summary, updatedConfig };
}
