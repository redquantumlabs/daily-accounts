export interface ExpenseYearSheetConfig {
  year: number;
  spreadsheetId: string;
  enabled: boolean;
}

export interface GoogleSheetsSyncConfig {
  webAppUrl: string;
  secretKey: string;
  transactional: {
    spreadsheetId: string;
    enabled: boolean;
  };
  categorized: {
    spreadsheetId: string;
    enabled: boolean;
  };
  payments: {
    spreadsheetId: string;
    enabled: boolean;
  };
  expenseYears: ExpenseYearSheetConfig[];
  lastSyncedAt?: string;
}

export interface SyncSummaryItem {
  label: string;
  pushed: number;
  pulled: number;
  updated: number;
  error?: string;
}

export const DEFAULT_GOOGLE_SHEETS_SYNC_CONFIG: GoogleSheetsSyncConfig = {
  webAppUrl: '',
  secretKey: '',
  transactional: {
    spreadsheetId: '1xkPEOEZq47xZLQTbqc1EdVnNPrsp9eE9IKy8b12UIS4',
    enabled: true,
  },
  categorized: {
    spreadsheetId: '1fCiHLwT0UXc3_6hv1rDR-Qy9SskOAD4lkeWe08LNxLA',
    enabled: true,
  },
  payments: {
    spreadsheetId: '10Oneza-HVxcf5CJmsAgVET2bB0o_blNo7X-VtNK7_5Q',
    enabled: true,
  },
  expenseYears: [
    { year: 2022, spreadsheetId: '', enabled: false },
    { year: 2023, spreadsheetId: '', enabled: false },
    { year: 2024, spreadsheetId: '', enabled: false },
    { year: 2025, spreadsheetId: '', enabled: false },
    { year: 2026, spreadsheetId: '19JlcO5W1loLzoSgW38zyYILJiilk8GHEpvEIRWm70yw', enabled: true },
    { year: 2027, spreadsheetId: '1hzi2_5hHzUysFxGu7jflVLi3w9as6Ns8YeOA7mDrP0Q', enabled: true },
  ],
};
