import React, { createContext, useState, useContext, useEffect, useRef, useCallback, useMemo } from 'react';
import { AppState, DeviceEventEmitter } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuthContext } from './AuthContext';
import { parseISOYear, parseISOMonth } from '../utils/dateUtils';
import { scheduleAllNotifications } from '../utils/notificationScheduler';
import { roundAmount } from '../utils/format';
import {
  scheduleExpenseTrigger,
  cancelScheduledExpenseTrigger,
  notifyScheduledExpenseAdded,
  syncScheduledExpenseAlarms,
  hasNativeScheduledExpenseAlarm,
} from '../utils/scheduledExpenseScheduler';
import { FlipCardConfig, FlipCardPair, DEFAULT_FLIP_CARD_CONFIG } from '../types/flipCard';

export interface SubCategory {
  id: string;
  name: string;
}

export interface Expense {
  id: string;
  amount: number;
  description: string;
  date: string; // ISO string
  categoryId?: string;
  subCategoryId?: string;
  paymentModeId?: string;
}

export interface ScheduledExpense {
  id: string;
  amount: number;
  description: string;
  expenseDate: string; // ISO string
  scheduleDate: string; // ISO string
  categoryId?: string;
  paymentModeId?: string;
  isProcessed: boolean;
  processedAt?: string;
  createdAt: string;
}

export interface Category {
  id: string;
  name: string;
  icon: string;
  color: string;
  subCategories?: SubCategory[];
}

export interface PaymentMode {
  id: string;
  name: string;
  icon: string;
  color: string;
}

export interface BudgetValues {
  monthly: number;
  yearly: number;
}

interface ExpenseContextType {
  expenses: Expense[];
  scheduledExpenses: ScheduledExpense[];
  categories: Category[];
  paymentModes: PaymentMode[];
  currency: string;
  monthlyBudget: number;
  yearlyBudget: number;
  budgetsByYear: Record<string, BudgetValues>;
  getBudgetForYear: (year: number) => BudgetValues;
  showMonthlyBudget: boolean;
  showYearlyBudget: boolean;
  showYearCard: boolean;
  analyticsChartType: 'Pie' | 'Donut';
  chartStyle: 'Classic' | '3D' | 'Spaced' | 'Semi-Circle';
  isPreciseTimeElapsed: boolean;
  togglePreciseTimeElapsed: (val: boolean) => Promise<void>;
  flipCardConfig: FlipCardConfig;
  updateFlipCardConfig: (config: FlipCardConfig) => Promise<void>;
  toggleFlipCardEnabled: (val: boolean) => Promise<void>;
  monthlyIncomes: Record<string, { gross: number; deduction: number }>;
  addExpense: (amount: number, description: string, date: Date, categoryId?: string, paymentModeId?: string, subCategoryId?: string) => Promise<void>;
  updateExpense: (id: string, amount: number, description: string, date: Date, categoryId?: string, paymentModeId?: string, subCategoryId?: string) => Promise<void>;
  deleteExpense: (id: string) => Promise<void>;
  bulkDeleteExpenses: (ids: string[]) => Promise<void>;
  reorderExpensesByDate: (dateStr: string, reorderedDayExpenses: Expense[]) => Promise<void>;

  scheduleExpense: (amount: number, description: string, expenseDate: Date, scheduleDate: Date, categoryId?: string, paymentModeId?: string) => Promise<void>;
  updateScheduledExpense: (id: string, amount: number, description: string, expenseDate: Date, scheduleDate: Date, categoryId?: string, paymentModeId?: string) => Promise<void>;
  deleteScheduledExpense: (id: string) => Promise<void>;
  executeScheduledExpenseNow: (id: string) => Promise<void>;
  processPendingScheduledExpenses: () => Promise<void>;
  clearArchivedScheduledExpenses: () => Promise<void>;
  clearPendingScheduledExpenses: () => Promise<void>;
  bulkImportScheduledExpenses: (newItems: ScheduledExpense[]) => Promise<void>;
  
  updateMonthlyIncome: (monthYear: string, gross: number, deduction: number) => Promise<void>;
  
  addCategory: (name: string, icon: string, color: string, subCategories?: SubCategory[]) => Promise<void>;
  updateCategory: (id: string, name: string, icon: string, color: string, subCategories?: SubCategory[]) => Promise<void>;
  addSubCategory: (categoryId: string, name: string) => Promise<SubCategory>;
  deleteCategory: (id: string) => Promise<void>;
  bulkDeleteCategories: (ids: string[]) => Promise<void>;

  addPaymentMode: (name: string, icon: string, color: string) => Promise<void>;
  updatePaymentMode: (id: string, name: string, icon: string, color: string) => Promise<void>;
  deletePaymentMode: (id: string) => Promise<void>;
  bulkDeletePaymentModes: (ids: string[]) => Promise<void>;

  bulkImport: (newExpenses: Expense[], newCategories: Category[], newPaymentModes: PaymentMode[]) => Promise<void>;
  replaceExpensesForYear: (year: number, nextExpenses: Expense[]) => Promise<void>;

  updateCurrency: (newCurrency: string) => Promise<void>;
  updateBudgets: (monthly: number, yearly: number, year?: number) => Promise<void>;
  toggleShowMonthlyBudget: (val: boolean) => Promise<void>;
  isAmountsVisible: boolean;
  toggleAmountsVisibility: (val: boolean) => Promise<void>;
  toggleShowYearlyBudget: (val: boolean) => Promise<void>;
  toggleShowYearCard: (val: boolean) => Promise<void>;
  updateAnalyticsChartType: (type: 'Pie' | 'Donut') => Promise<void>;
  updateChartStyle: (style: 'Classic' | '3D' | 'Spaced' | 'Semi-Circle') => Promise<void>;
  getCurrentMonthTotal: () => number;
  getPreviousMonthTotal: () => number;
  refreshExpenseData: () => Promise<void>;
  isLoading: boolean;
  downloadPathUri: string | null;
  updateDownloadPath: (uri: string | null) => Promise<void>;
  backupPathUri: string | null;
  updateBackupPath: (uri: string | null) => Promise<void>;
  migrateUserEmail: (oldEmail: string, newEmail: string) => Promise<void>;
  summaryTime: Date;
  monthlySummaryTime: Date;
  prevMonthSummaryDay: number;
  prevMonthSummaryTime: Date;
  reminderTimes: Date[];
  autoBackupTimes: Date[];
  autoDownloadTimes: Date[];
  updateSummaryTime: (date: Date) => Promise<void>;
  updateMonthlySummaryTime: (date: Date) => Promise<void>;
  updatePrevMonthSummaryDay: (day: number) => Promise<void>;
  updatePrevMonthSummaryTime: (date: Date) => Promise<void>;
  updatePrevMonthSummary: (day: number, date: Date) => Promise<void>;
  addReminderTime: (date: Date) => Promise<void>;
  removeReminderTime: (index: number) => Promise<void>;
  addAutoBackupTime: (date: Date) => Promise<void>;
  removeAutoBackupTime: (index: number) => Promise<void>;
  addAutoDownloadTime: (date: Date) => Promise<void>;
  removeAutoDownloadTime: (index: number) => Promise<void>;
}

const ExpenseContext = createContext<ExpenseContextType>({
  expenses: [],
  scheduledExpenses: [],
  categories: [],
  paymentModes: [],
  currency: '$',
  monthlyBudget: 0,
  yearlyBudget: 0,
  budgetsByYear: {},
  getBudgetForYear: () => ({ monthly: 0, yearly: 0 }),
  showMonthlyBudget: true,
  showYearlyBudget: true,
  showYearCard: true,
  isAmountsVisible: false,
  analyticsChartType: 'Pie',
  chartStyle: 'Classic',
  isPreciseTimeElapsed: false,
  togglePreciseTimeElapsed: async () => {},
  flipCardConfig: DEFAULT_FLIP_CARD_CONFIG,
  updateFlipCardConfig: async () => {},
  toggleFlipCardEnabled: async () => {},
  monthlyIncomes: {},
  addExpense: async () => {},
  updateExpense: async () => {},
  deleteExpense: async () => {},
  bulkDeleteExpenses: async () => {},
  reorderExpensesByDate: async () => {},
  scheduleExpense: async () => {},
  updateScheduledExpense: async () => {},
  deleteScheduledExpense: async () => {},
  executeScheduledExpenseNow: async () => {},
  processPendingScheduledExpenses: async () => {},
  clearArchivedScheduledExpenses: async () => {},
  clearPendingScheduledExpenses: async () => {},
  bulkImportScheduledExpenses: async () => {},
  updateMonthlyIncome: async () => {},
  addCategory: async () => {},
  updateCategory: async () => {},
  addSubCategory: async () => ({ id: '', name: '' }),
  deleteCategory: async () => {},
  bulkDeleteCategories: async () => {},
  addPaymentMode: async () => {},
  updatePaymentMode: async () => {},
  deletePaymentMode: async () => {},
  bulkDeletePaymentModes: async () => {},
  bulkImport: async () => {},
  replaceExpensesForYear: async () => {},
  updateCurrency: async () => {},
  updateBudgets: async () => {},
  toggleShowMonthlyBudget: async () => {},
  toggleAmountsVisibility: async () => {},
  toggleShowYearlyBudget: async () => {},
  toggleShowYearCard: async () => {},
  updateAnalyticsChartType: async () => {},
  updateChartStyle: async () => {},
  getCurrentMonthTotal: () => 0,
  getPreviousMonthTotal: () => 0,
  refreshExpenseData: async () => {},
  isLoading: true,
  downloadPathUri: null,
  updateDownloadPath: async () => {},
  backupPathUri: null,
  updateBackupPath: async () => {},
  migrateUserEmail: async () => {},
  summaryTime: new Date(new Date().setHours(8, 0, 0, 0)),
  monthlySummaryTime: new Date(new Date().setHours(8, 0, 0, 0)),
  prevMonthSummaryDay: 1,
  prevMonthSummaryTime: new Date(new Date().setHours(8, 0, 0, 0)),
  reminderTimes: [new Date(new Date().setHours(18, 0, 0, 0))],
  autoBackupTimes: [new Date(new Date().setHours(9, 0, 0, 0)), new Date(new Date().setHours(21, 0, 0, 0))],
  autoDownloadTimes: [new Date(new Date().setHours(10, 0, 0, 0)), new Date(new Date().setHours(22, 0, 0, 0))],
  updateSummaryTime: async () => {},
  updateMonthlySummaryTime: async () => {},
  updatePrevMonthSummaryDay: async () => {},
  updatePrevMonthSummaryTime: async () => {},
  updatePrevMonthSummary: async () => {},
  addReminderTime: async () => {},
  removeReminderTime: async () => {},
  addAutoBackupTime: async () => {},
  removeAutoBackupTime: async () => {},
  addAutoDownloadTime: async () => {},
  removeAutoDownloadTime: async () => {},
});

export const useExpenseContext = () => useContext(ExpenseContext);

const EXPENSES_KEY = '@app_expenses';
const SCHEDULED_EXPENSES_KEY = '@app_scheduled_expenses';
const CATEGORIES_KEY = '@app_categories';
const PAYMENT_MODES_KEY = '@app_payment_modes';
const AMOUNTS_VISIBLE_KEY = '@app_amounts_visible';
const CURRENCY_KEY = '@app_currency';
const BUDGET_KEY = '@app_budgets';
const SHOW_MONTHLY_BUDGET_KEY = '@app_show_monthly_budget';
const SHOW_YEARLY_BUDGET_KEY = '@app_show_yearly_budget';
const SHOW_YEAR_CARD_KEY = '@app_show_year_card';
const ANALYTICS_CHART_TYPE_KEY = '@app_analytics_chart_type';
const CHART_STYLE_KEY = '@app_chart_style';
const DOWNLOAD_PATH_KEY = '@app_download_path';
const BACKUP_PATH_KEY = '@app_backup_path';
const SUMMARY_TIME_KEY = '@app_summary_time';
const MONTHLY_SUMMARY_TIME_KEY = '@app_monthly_summary_time';
const PREV_MONTH_SUMMARY_DAY_KEY = '@app_prev_month_summary_day';
const PREV_MONTH_SUMMARY_TIME_KEY = '@app_prev_month_summary_time';
const REMINDER_TIME_KEY = '@app_reminder_time';
const AUTO_BACKUP_TIMES_KEY = '@app_auto_backup_times';
const AUTO_DOWNLOAD_TIMES_KEY = '@app_auto_download_times';
const PRECISE_TIME_ELAPSED_KEY = '@app_precise_time_elapsed';
const FLIP_CARD_CONFIG_KEY = '@app_flip_card_config';

export const ExpenseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [scheduledExpenses, setScheduledExpenses] = useState<ScheduledExpense[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [paymentModes, setPaymentModes] = useState<PaymentMode[]>([]);
  const [currency, setCurrency] = useState('$');
  const [monthlyBudget, setMonthlyBudget] = useState(0);
  const [yearlyBudget, setYearlyBudget] = useState(0);
  const [budgetsByYear, setBudgetsByYear] = useState<Record<string, BudgetValues>>({});
  const [showMonthlyBudget, setShowMonthlyBudget] = useState(true);
  const [showYearlyBudget, setShowYearlyBudget] = useState(true);
  const [showYearCard, setShowYearCard] = useState(true);
  const [isAmountsVisible, setIsAmountsVisible] = useState(false);
  const [analyticsChartType, setAnalyticsChartType] = useState<'Pie' | 'Donut'>('Pie');
  const [chartStyle, setChartStyle] = useState<'Classic' | '3D' | 'Spaced' | 'Semi-Circle'>('Classic');
  const [isPreciseTimeElapsed, setIsPreciseTimeElapsed] = useState(false);
  const [flipCardConfig, setFlipCardConfig] = useState<FlipCardConfig>(DEFAULT_FLIP_CARD_CONFIG);
  const [downloadPathUri, setDownloadPathUri] = useState<string | null>(null);
  const [backupPathUri, setBackupPathUri] = useState<string | null>(null);
  const [monthlyIncomes, setMonthlyIncomes] = useState<Record<string, { gross: number; deduction: number }>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [summaryTime, setSummaryTime] = useState<Date>(() => new Date(new Date().setHours(8, 0, 0, 0)));
  const [monthlySummaryTime, setMonthlySummaryTime] = useState<Date>(() => new Date(new Date().setHours(8, 0, 0, 0)));
  const [prevMonthSummaryDay, setPrevMonthSummaryDay] = useState<number>(1);
  const [prevMonthSummaryTime, setPrevMonthSummaryTime] = useState<Date>(() => new Date(new Date().setHours(8, 0, 0, 0)));
  const [reminderTimes, setReminderTimes] = useState<Date[]>(() => [new Date(new Date().setHours(18, 0, 0, 0))]);
  const [autoBackupTimes, setAutoBackupTimes] = useState<Date[]>(() => [new Date(new Date().setHours(9, 0, 0, 0)), new Date(new Date().setHours(21, 0, 0, 0))]);
  const [autoDownloadTimes, setAutoDownloadTimes] = useState<Date[]>(() => [new Date(new Date().setHours(10, 0, 0, 0)), new Date(new Date().setHours(22, 0, 0, 0))]);
  const { user } = useAuthContext();

  const storageKey = EXPENSES_KEY;
  const scheduledExpensesStorageKey = SCHEDULED_EXPENSES_KEY;
  const categoriesStorageKey = CATEGORIES_KEY;
  const paymentModesStorageKey = PAYMENT_MODES_KEY;
  const currencyStorageKey = CURRENCY_KEY;
  const budgetStorageKey = BUDGET_KEY;
  const showMonthlyBudgetStorageKey = SHOW_MONTHLY_BUDGET_KEY;
  const showYearlyBudgetStorageKey = SHOW_YEARLY_BUDGET_KEY;
  const showYearCardStorageKey = SHOW_YEAR_CARD_KEY;
  const amountsVisibleStorageKey = AMOUNTS_VISIBLE_KEY;
  const analyticsChartTypeStorageKey = ANALYTICS_CHART_TYPE_KEY;
  const chartStyleStorageKey = CHART_STYLE_KEY;
  const downloadPathStorageKey = DOWNLOAD_PATH_KEY;
  const backupPathStorageKey = BACKUP_PATH_KEY;
  const monthlyIncomesStorageKey = '@app_monthly_incomes';
  
  const summaryTimeStorageKey = SUMMARY_TIME_KEY;
  const monthlySummaryTimeStorageKey = MONTHLY_SUMMARY_TIME_KEY;
  const prevMonthSummaryDayStorageKey = PREV_MONTH_SUMMARY_DAY_KEY;
  const prevMonthSummaryTimeStorageKey = PREV_MONTH_SUMMARY_TIME_KEY;
  const reminderTimeStorageKey = REMINDER_TIME_KEY;
  const autoBackupTimesStorageKey = AUTO_BACKUP_TIMES_KEY;
  const autoDownloadTimesStorageKey = AUTO_DOWNLOAD_TIMES_KEY;
  const preciseTimeElapsedStorageKey = PRECISE_TIME_ELAPSED_KEY;
  const flipCardConfigStorageKey = FLIP_CARD_CONFIG_KEY;

  const loadData = async () => {
    try {
      setIsLoading(true);
      const keys = [storageKey, scheduledExpensesStorageKey, categoriesStorageKey, paymentModesStorageKey, currencyStorageKey, budgetStorageKey, showMonthlyBudgetStorageKey, amountsVisibleStorageKey, showYearlyBudgetStorageKey, showYearCardStorageKey, analyticsChartTypeStorageKey, chartStyleStorageKey, downloadPathStorageKey, backupPathStorageKey, monthlyIncomesStorageKey, summaryTimeStorageKey, monthlySummaryTimeStorageKey, prevMonthSummaryDayStorageKey, prevMonthSummaryTimeStorageKey, reminderTimeStorageKey, autoBackupTimesStorageKey, autoDownloadTimesStorageKey, preciseTimeElapsedStorageKey, flipCardConfigStorageKey, '@app_auto_backup_time_morning', '@app_auto_backup_time_evening'];
      const data = await AsyncStorage.getMany(keys);
      const storedExpenses = data[storageKey];
      let initialExpenses: Expense[] = [];
      if (storedExpenses) {
        initialExpenses = JSON.parse(storedExpenses);
      }

      // Load scheduled expenses (due items are processed atomically after load finishes)
      const storedScheduled = data[scheduledExpensesStorageKey];
      let currentScheduled: ScheduledExpense[] = [];
      if (storedScheduled) {
        try {
          currentScheduled = JSON.parse(storedScheduled);
        } catch {
          currentScheduled = [];
        }
      }

      setScheduledExpenses(currentScheduled);
      setExpenses(initialExpenses);

      const storedCategories = data[categoriesStorageKey];
      if (storedCategories) {
        const parsed = JSON.parse(storedCategories);
        parsed.sort((a: Category, b: Category) => a.name.localeCompare(b.name));
        setCategories(parsed);
      } else {
        setCategories([]);
      }

      const storedPaymentModes = data[paymentModesStorageKey];
      if (storedPaymentModes) {
        const parsed = JSON.parse(storedPaymentModes);
        parsed.sort((a: PaymentMode, b: PaymentMode) => a.name.localeCompare(b.name));
        setPaymentModes(parsed);
      } else {
        setPaymentModes([]);
      }

      const storedCurrency = data[currencyStorageKey];
      if (storedCurrency) {
        setCurrency(storedCurrency);
      } else {
        setCurrency('$');
      }

      const storedBudgets = data[budgetStorageKey];
      if (storedBudgets) {
        const parsed = JSON.parse(storedBudgets);
        setMonthlyBudget(typeof parsed.monthly === 'number' ? parsed.monthly : 0);
        setYearlyBudget(typeof parsed.yearly === 'number' ? parsed.yearly : 0);
        if (parsed.byYear && typeof parsed.byYear === 'object') {
          setBudgetsByYear(parsed.byYear);
        } else {
          setBudgetsByYear({});
        }
      } else {
        setMonthlyBudget(0);
        setYearlyBudget(0);
        setBudgetsByYear({});
      }

      const storedShowMonthly = data[showMonthlyBudgetStorageKey];
      if (storedShowMonthly !== null) {
        setShowMonthlyBudget(storedShowMonthly === 'true');
      } else {
        setShowMonthlyBudget(true);
      }

      const storedAmountsVisible = data[amountsVisibleStorageKey];
      if (storedAmountsVisible !== null) {
        setIsAmountsVisible(storedAmountsVisible === 'true');
      } else {
        setIsAmountsVisible(false);
      }

      const storedShowYearly = data[showYearlyBudgetStorageKey];
      if (storedShowYearly !== null) {
        setShowYearlyBudget(storedShowYearly === 'true');
      } else {
        setShowYearlyBudget(true);
      }

      const storedShowYearCard = data[showYearCardStorageKey];
      if (storedShowYearCard !== null) {
        setShowYearCard(storedShowYearCard === 'true');
      } else {
        setShowYearCard(true);
      }

      const storedChartType = data[analyticsChartTypeStorageKey];
      if (storedChartType === 'Pie' || storedChartType === 'Donut') {
        setAnalyticsChartType(storedChartType);
      } else {
        setAnalyticsChartType('Pie');
      }

      const storedChartStyle = data[chartStyleStorageKey];
      if (storedChartStyle === 'Classic' || storedChartStyle === '3D' || storedChartStyle === 'Spaced' || storedChartStyle === 'Semi-Circle') {
        setChartStyle(storedChartStyle);
      } else {
        setChartStyle('Classic');
      }

      const storedPreciseTime = data[preciseTimeElapsedStorageKey];
      if (storedPreciseTime !== null && storedPreciseTime !== undefined) {
        setIsPreciseTimeElapsed(storedPreciseTime === 'true');
      } else {
        setIsPreciseTimeElapsed(false);
      }

      const storedFlipConfig = data[flipCardConfigStorageKey];
      if (storedFlipConfig) {
        try {
          const parsedFlip = JSON.parse(storedFlipConfig);
          if (parsedFlip && typeof parsedFlip.isEnabled === 'boolean' && Array.isArray(parsedFlip.pairs)) {
            const cleanedPairs = parsedFlip.pairs.filter(
              (p: FlipCardPair) =>
                p.id !== 'pair_spending_cards' &&
                p.id !== 'pair_spending_charts' &&
                p.id !== 'default-pair-1' &&
                p.id !== 'default-pair-2'
            );
            setFlipCardConfig({
              ...parsedFlip,
              pairs: cleanedPairs,
            });
          } else {
            setFlipCardConfig(DEFAULT_FLIP_CARD_CONFIG);
          }
        } catch {
          setFlipCardConfig(DEFAULT_FLIP_CARD_CONFIG);
        }
      } else {
        setFlipCardConfig(DEFAULT_FLIP_CARD_CONFIG);
      }

      const storedDownloadPath = data[downloadPathStorageKey];
      if (storedDownloadPath !== null) {
        setDownloadPathUri(storedDownloadPath);
      } else {
        setDownloadPathUri(null);
      }

      const storedBackupPath = data[backupPathStorageKey];
      if (storedBackupPath !== null) {
        setBackupPathUri(storedBackupPath);
      } else {
        setBackupPathUri(null);
      }

      const storedMonthlyIncomes = data[monthlyIncomesStorageKey];
      if (storedMonthlyIncomes !== null) {
        try {
          const parsed = JSON.parse(storedMonthlyIncomes);
          const migrated: Record<string, { gross: number; deduction: number }> = {};
          for (const key in parsed) {
            if (typeof parsed[key] === 'number') {
              migrated[key] = { gross: parsed[key], deduction: 0 };
            } else {
              migrated[key] = parsed[key];
            }
          }
          setMonthlyIncomes(migrated);
        } catch (e) {
          setMonthlyIncomes({});
        }
      } else {
        setMonthlyIncomes({});
      }

      const storedSummaryTime = data[summaryTimeStorageKey];
      if (storedSummaryTime) setSummaryTime(new Date(storedSummaryTime));
      else setSummaryTime(new Date(new Date().setHours(8, 0, 0, 0)));

      const storedMonthlySummaryTime = data[monthlySummaryTimeStorageKey];
      if (storedMonthlySummaryTime) setMonthlySummaryTime(new Date(storedMonthlySummaryTime));
      else setMonthlySummaryTime(new Date(new Date().setHours(8, 0, 0, 0)));

      const storedPrevMonthSummaryDay = data[prevMonthSummaryDayStorageKey];
      if (storedPrevMonthSummaryDay) {
        const parsedDay = parseInt(storedPrevMonthSummaryDay, 10);
        if (!isNaN(parsedDay) && parsedDay >= 1 && parsedDay <= 31) {
          setPrevMonthSummaryDay(parsedDay);
        } else {
          setPrevMonthSummaryDay(1);
        }
      } else {
        setPrevMonthSummaryDay(1);
      }

      const storedPrevMonthSummaryTime = data[prevMonthSummaryTimeStorageKey];
      if (storedPrevMonthSummaryTime) setPrevMonthSummaryTime(new Date(storedPrevMonthSummaryTime));
      else setPrevMonthSummaryTime(new Date(new Date().setHours(8, 0, 0, 0)));

      const storedReminderTime = data[reminderTimeStorageKey];
      if (storedReminderTime) {
        try {
          const parsed = JSON.parse(storedReminderTime);
          if (Array.isArray(parsed)) {
            setReminderTimes(parsed.map((d: string) => new Date(d)));
          } else {
            setReminderTimes([new Date(storedReminderTime)]);
          }
        } catch (e) {
          setReminderTimes([new Date(storedReminderTime)]);
        }
      } else {
        setReminderTimes([new Date(new Date().setHours(18, 0, 0, 0))]);
      }

      const storedBackupTimes = data[autoBackupTimesStorageKey];
      if (storedBackupTimes) {
        try {
          const parsed = JSON.parse(storedBackupTimes);
          setAutoBackupTimes(parsed.map((d: string) => new Date(d)));
        } catch(e) {
          setAutoBackupTimes([new Date(new Date().setHours(9, 0, 0, 0)), new Date(new Date().setHours(21, 0, 0, 0))]);
        }
      } else {
        const oldMorning = data['@app_auto_backup_time_morning'];
        const oldEvening = data['@app_auto_backup_time_evening'];
        if (oldMorning || oldEvening) {
          const newTimes: Date[] = [];
          if (oldMorning) newTimes.push(new Date(oldMorning));
          else newTimes.push(new Date(new Date().setHours(9, 0, 0, 0)));
          if (oldEvening) newTimes.push(new Date(oldEvening));
          else newTimes.push(new Date(new Date().setHours(21, 0, 0, 0)));
          setAutoBackupTimes(newTimes);
          await AsyncStorage.setItem(autoBackupTimesStorageKey, JSON.stringify(newTimes.map(d => d.toISOString())));
          await AsyncStorage.removeItem('@app_auto_backup_time_morning');
          await AsyncStorage.removeItem('@app_auto_backup_time_evening');
        } else {
          setAutoBackupTimes([new Date(new Date().setHours(9, 0, 0, 0)), new Date(new Date().setHours(21, 0, 0, 0))]);
        }
      }

      const storedDownloadTimes = data[autoDownloadTimesStorageKey];
      if (storedDownloadTimes) {
        try {
          const parsed = JSON.parse(storedDownloadTimes);
          setAutoDownloadTimes(parsed.map((d: string) => new Date(d)));
        } catch(e) {
          setAutoDownloadTimes([new Date(new Date().setHours(10, 0, 0, 0)), new Date(new Date().setHours(22, 0, 0, 0))]);
        }
      } else {
        setAutoDownloadTimes([new Date(new Date().setHours(10, 0, 0, 0)), new Date(new Date().setHours(22, 0, 0, 0))]);
      }

    } catch (e) {
      console.error('Failed to load data', e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [storageKey, categoriesStorageKey, paymentModesStorageKey, currencyStorageKey, budgetStorageKey, showMonthlyBudgetStorageKey, showYearlyBudgetStorageKey, showYearCardStorageKey, analyticsChartTypeStorageKey, chartStyleStorageKey, downloadPathStorageKey, backupPathStorageKey, summaryTimeStorageKey, monthlySummaryTimeStorageKey, prevMonthSummaryDayStorageKey, prevMonthSummaryTimeStorageKey, reminderTimeStorageKey, autoBackupTimesStorageKey, autoDownloadTimesStorageKey, amountsVisibleStorageKey, preciseTimeElapsedStorageKey]);

  useEffect(() => {
    if (isLoading) return;

    const timeoutId = setTimeout(() => {
      scheduleAllNotifications(expenses, currency, summaryTime, monthlySummaryTime, prevMonthSummaryDay, prevMonthSummaryTime, reminderTimes);
    }, 1500);

    return () => {
      clearTimeout(timeoutId);
    };
  }, [expenses, currency, isLoading, summaryTime, monthlySummaryTime, prevMonthSummaryDay, prevMonthSummaryTime, reminderTimes]);

  const addExpense = async (amount: number, description: string, date: Date, categoryId?: string, paymentModeId?: string, subCategoryId?: string) => {
    const newExpense: Expense = {
      id: Date.now().toString(),
      amount: roundAmount(amount),
      description,
      date: date.toISOString(),
      categoryId,
      subCategoryId,
      paymentModeId,
    };

    const newExpenses = [newExpense, ...expenses];
    newExpenses.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    setExpenses(newExpenses);
    await AsyncStorage.setItem(storageKey, JSON.stringify(newExpenses));
  };

  const updateExpense = async (id: string, amount: number, description: string, date: Date, categoryId?: string, paymentModeId?: string, subCategoryId?: string) => {
    const updatedExpenses = expenses.map(exp => 
      exp.id === id 
        ? { ...exp, amount: roundAmount(amount), description, date: date.toISOString(), categoryId, subCategoryId, paymentModeId } 
        : exp
    );
    
    // Sort by date descending in case the date was changed
    updatedExpenses.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    setExpenses(updatedExpenses);
    await AsyncStorage.setItem(storageKey, JSON.stringify(updatedExpenses));
  };

  const deleteExpense = async (id: string) => {
    const updatedExpenses = expenses.filter(exp => exp.id !== id);
    setExpenses(updatedExpenses);
    await AsyncStorage.setItem(storageKey, JSON.stringify(updatedExpenses));
  };

  const bulkDeleteExpenses = async (ids: string[]) => {
    const updatedExpenses = expenses.filter(exp => !ids.includes(exp.id));
    setExpenses(updatedExpenses);
    await AsyncStorage.setItem(storageKey, JSON.stringify(updatedExpenses));
  };

  const scheduleExpense = async (
    amount: number,
    description: string,
    expenseDate: Date,
    scheduleDate: Date,
    categoryId?: string,
    paymentModeId?: string
  ) => {
    const newItem: ScheduledExpense = {
      id: `sched_${Date.now()}`,
      amount: roundAmount(amount),
      description,
      expenseDate: expenseDate.toISOString(),
      scheduleDate: scheduleDate.toISOString(),
      categoryId,
      paymentModeId,
      isProcessed: false,
      createdAt: new Date().toISOString(),
    };

    const updated = [newItem, ...scheduledExpenses];
    updated.sort((a, b) => new Date(a.scheduleDate).getTime() - new Date(b.scheduleDate).getTime());
    setScheduledExpenses(updated);
    await AsyncStorage.setItem(scheduledExpensesStorageKey, JSON.stringify(updated));

    await scheduleExpenseTrigger(newItem, currency);
  };

  const updateScheduledExpense = async (
    id: string,
    amount: number,
    description: string,
    expenseDate: Date,
    scheduleDate: Date,
    categoryId?: string,
    paymentModeId?: string
  ) => {
    const updated = scheduledExpenses.map(item =>
      item.id === id
        ? {
            ...item,
            amount: roundAmount(amount),
            description,
            expenseDate: expenseDate.toISOString(),
            scheduleDate: scheduleDate.toISOString(),
            categoryId,
            paymentModeId,
          }
        : item
    );
    updated.sort((a, b) => new Date(a.scheduleDate).getTime() - new Date(b.scheduleDate).getTime());
    setScheduledExpenses(updated);
    await AsyncStorage.setItem(scheduledExpensesStorageKey, JSON.stringify(updated));

    const updatedItem = updated.find(i => i.id === id);
    if (updatedItem) {
      await scheduleExpenseTrigger(updatedItem, currency);
    }
  };

  const deleteScheduledExpense = async (id: string) => {
    const updated = scheduledExpenses.filter(item => item.id !== id);
    setScheduledExpenses(updated);
    await AsyncStorage.setItem(scheduledExpensesStorageKey, JSON.stringify(updated));
    await cancelScheduledExpenseTrigger(id);
  };

  const clearArchivedScheduledExpenses = async () => {
    const updated = scheduledExpenses.filter(item => !item.isProcessed);
    setScheduledExpenses(updated);
    await AsyncStorage.setItem(scheduledExpensesStorageKey, JSON.stringify(updated));
  };

  const clearPendingScheduledExpenses = async () => {
    const pendingItems = scheduledExpenses.filter(item => !item.isProcessed);
    const updated = scheduledExpenses.filter(item => item.isProcessed);
    setScheduledExpenses(updated);
    await AsyncStorage.setItem(scheduledExpensesStorageKey, JSON.stringify(updated));

    for (const item of pendingItems) {
      try {
        await cancelScheduledExpenseTrigger(item.id);
      } catch (e) {
        console.warn('Failed to cancel trigger for item', item.id, e);
      }
    }
  };

  const bulkImportScheduledExpenses = async (newItems: ScheduledExpense[]) => {
    if (newItems.length === 0) return;

    const updated = [...newItems, ...scheduledExpenses];
    updated.sort((a, b) => new Date(a.scheduleDate).getTime() - new Date(b.scheduleDate).getTime());
    setScheduledExpenses(updated);
    await AsyncStorage.setItem(scheduledExpensesStorageKey, JSON.stringify(updated));

    for (const item of newItems) {
      try {
        await scheduleExpenseTrigger(item, currency);
      } catch (e) {
        console.warn('Failed to schedule trigger for imported item', item.id, e);
      }
    }
  };

  const executeScheduledExpenseNow = async (id: string) => {
    const item = scheduledExpenses.find(i => i.id === id);
    if (!item || item.isProcessed) return;

    await addExpense(item.amount, item.description, new Date(item.expenseDate), item.categoryId, item.paymentModeId);
    await cancelScheduledExpenseTrigger(id);

    const processedAt = new Date().toISOString();
    setScheduledExpenses(prev => {
      const updated = prev.map(i =>
        i.id === id
          ? { ...i, isProcessed: true, processedAt }
          : i
      );
      AsyncStorage.setItem(scheduledExpensesStorageKey, JSON.stringify(updated)).catch(console.warn);
      return updated;
    });
  };

  const isProcessingScheduledRef = useRef(false);

  const syncScheduledAndExpensesFromStorage = useCallback(async () => {
    const [storedScheduled, storedExps] = await Promise.all([
      AsyncStorage.getItem(scheduledExpensesStorageKey),
      AsyncStorage.getItem(storageKey),
    ]);

    if (storedScheduled) {
      const list: ScheduledExpense[] = JSON.parse(storedScheduled);
      setScheduledExpenses(prev => {
        if (JSON.stringify(prev) !== storedScheduled) {
          return list;
        }
        return prev;
      });
    }

    if (storedExps) {
      const parsed: Expense[] = JSON.parse(storedExps);
      setExpenses(prev => {
        if (JSON.stringify(prev) !== storedExps) {
          return parsed;
        }
        return prev;
      });
    }
  }, [scheduledExpensesStorageKey, storageKey]);

  const processPendingScheduledExpenses = useCallback(async () => {
    if (isProcessingScheduledRef.current) return;
    isProcessingScheduledRef.current = true;
    try {
      if (hasNativeScheduledExpenseAlarm()) {
        await syncScheduledExpenseAlarms();
        await syncScheduledAndExpensesFromStorage();
        return;
      }

      const stored = await AsyncStorage.getItem(scheduledExpensesStorageKey);
      if (!stored) return;
      const list: ScheduledExpense[] = JSON.parse(stored);
      const now = Date.now();
      let changed = false;
      const newItems: Expense[] = [];
      const processedScheduledItems: ScheduledExpense[] = [];

      const updated = list.map(item => {
        if (!item.isProcessed && new Date(item.scheduleDate).getTime() <= now) {
          changed = true;
          const newExp: Expense = {
            id: Date.now().toString() + '_' + Math.random().toString(36).slice(2, 6),
            amount: roundAmount(item.amount),
            description: item.description,
            date: new Date(item.expenseDate).toISOString(),
            categoryId: item.categoryId,
            paymentModeId: item.paymentModeId,
          };
          newItems.push(newExp);
          processedScheduledItems.push(item);
          return {
            ...item,
            isProcessed: true,
            processedAt: new Date().toISOString(),
          };
        }
        return item;
      });

      if (changed && newItems.length > 0) {
        setScheduledExpenses(updated);
        await AsyncStorage.setItem(scheduledExpensesStorageKey, JSON.stringify(updated));

        const storedExps = await AsyncStorage.getItem(storageKey);
        const current: Expense[] = storedExps ? JSON.parse(storedExps) : [];
        const merged = [...newItems, ...current];
        merged.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
        setExpenses(merged);
        await AsyncStorage.setItem(storageKey, JSON.stringify(merged));

        // Cancel background alarm triggers & display notification for newly processed items
        for (const item of processedScheduledItems) {
          cancelScheduledExpenseTrigger(item.id).catch(() => {});
          notifyScheduledExpenseAdded(item, currency).catch(() => {});
        }
      } else {
        await syncScheduledAndExpensesFromStorage();
      }
    } catch {
      // silent catch
    } finally {
      isProcessingScheduledRef.current = false;
    }
  }, [currency, scheduledExpensesStorageKey, storageKey, syncScheduledAndExpensesFromStorage]);

  // Foreground periodic check, native update event, & AppState active listener
  useEffect(() => {
    if (isLoading) return;

    processPendingScheduledExpenses();

    const interval = setInterval(() => {
      processPendingScheduledExpenses();
    }, 5000);

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        processPendingScheduledExpenses();
      }
    });

    const nativeEventSub = DeviceEventEmitter.addListener('ScheduledExpensesUpdated', () => {
      syncScheduledAndExpensesFromStorage().catch(() => {});
    });

    return () => {
      clearInterval(interval);
      sub.remove();
      nativeEventSub.remove();
    };
  }, [isLoading, processPendingScheduledExpenses, syncScheduledAndExpensesFromStorage]);

  const reorderExpensesByDate = async (dateStr: string, reorderedDayExpenses: Expense[]) => {
    const otherExpenses = expenses.filter(e => new Date(e.date).toDateString() !== dateStr);
    
    if (reorderedDayExpenses.length === 0) return;
    
    const baseDate = new Date(reorderedDayExpenses[0].date);
    
    const updatedReordered = reorderedDayExpenses.map((exp, index) => {
      const newDate = new Date(baseDate);
      newDate.setHours(23, 59, 59, 0);
      newDate.setSeconds(newDate.getSeconds() - index);
      
      return {
        ...exp,
        date: newDate.toISOString(),
      };
    });

    const newExpenses = [...updatedReordered, ...otherExpenses];
    newExpenses.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    
    setExpenses(newExpenses);
    await AsyncStorage.setItem(storageKey, JSON.stringify(newExpenses));
  };

  const updateMonthlyIncome = async (monthYear: string, gross: number, deduction: number) => {
    const updated = { 
      ...monthlyIncomes, 
      [monthYear]: { gross: roundAmount(gross), deduction: roundAmount(deduction) } 
    };
    setMonthlyIncomes(updated);
    await AsyncStorage.setItem(monthlyIncomesStorageKey, JSON.stringify(updated));
  };

  const addCategory = async (name: string, icon: string, color: string, subCategories?: SubCategory[]) => {
    const newCat: Category = {
      id: Date.now().toString(),
      name,
      icon,
      color,
      subCategories: subCategories ? [...subCategories].sort((a, b) => a.name.localeCompare(b.name)) : [],
    };
    const updated = [...categories, newCat].sort((a, b) => a.name.localeCompare(b.name));
    setCategories(updated);
    await AsyncStorage.setItem(categoriesStorageKey, JSON.stringify(updated));
  };

  const updateCategory = async (id: string, name: string, icon: string, color: string, subCategories?: SubCategory[]) => {
    const updatedCategories = categories
      .map(cat =>
        cat.id === id
          ? {
              ...cat,
              name,
              icon,
              color,
              subCategories: subCategories !== undefined
                ? [...subCategories].sort((a, b) => a.name.localeCompare(b.name))
                : (cat.subCategories || []),
            }
          : cat
      )
      .sort((a, b) => a.name.localeCompare(b.name));
    setCategories(updatedCategories);
    await AsyncStorage.setItem(categoriesStorageKey, JSON.stringify(updatedCategories));
  };

  const addSubCategory = async (categoryId: string, name: string): Promise<SubCategory> => {
    const trimmed = name.trim();
    if (!trimmed) {
      throw new Error('Please enter a sub-category name.');
    }
    const targetCat = categories.find(c => c.id === categoryId);
    if (!targetCat) {
      throw new Error('Selected category not found.');
    }
    const existing = targetCat.subCategories || [];
    const duplicate = existing.find(sc => sc.name.toLowerCase() === trimmed.toLowerCase());
    if (duplicate) {
      throw new Error('A sub-category with this name already exists.');
    }
    const newSub: SubCategory = { id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, name: trimmed };
    const updatedCategories = categories.map(cat =>
      cat.id === categoryId
        ? { ...cat, subCategories: [...existing, newSub].sort((a, b) => a.name.localeCompare(b.name)) }
        : cat
    );
    setCategories(updatedCategories);
    await AsyncStorage.setItem(categoriesStorageKey, JSON.stringify(updatedCategories));
    return newSub;
  };

  const deleteCategory = async (id: string) => {
    const updated = categories.filter(cat => cat.id !== id);
    setCategories(updated);
    await AsyncStorage.setItem(categoriesStorageKey, JSON.stringify(updated));
  };

  const bulkDeleteCategories = async (ids: string[]) => {
    const updated = categories.filter(cat => !ids.includes(cat.id));
    setCategories(updated);
    await AsyncStorage.setItem(categoriesStorageKey, JSON.stringify(updated));
  };

  const addPaymentMode = async (name: string, icon: string, color: string) => {
    const newMode: PaymentMode = { id: Date.now().toString(), name, icon, color };
    const updated = [...paymentModes, newMode].sort((a, b) => a.name.localeCompare(b.name));
    setPaymentModes(updated);
    await AsyncStorage.setItem(paymentModesStorageKey, JSON.stringify(updated));
  };

  const updatePaymentMode = async (id: string, name: string, icon: string, color: string) => {
    const updated = paymentModes.map(mode => mode.id === id ? { ...mode, name, icon, color } : mode).sort((a, b) => a.name.localeCompare(b.name));
    setPaymentModes(updated);
    await AsyncStorage.setItem(paymentModesStorageKey, JSON.stringify(updated));
  };

  const deletePaymentMode = async (id: string) => {
    const updated = paymentModes.filter(mode => mode.id !== id);
    setPaymentModes(updated);
    await AsyncStorage.setItem(paymentModesStorageKey, JSON.stringify(updated));
  };

  const bulkDeletePaymentModes = async (ids: string[]) => {
    const updated = paymentModes.filter(mode => !ids.includes(mode.id));
    setPaymentModes(updated);
    await AsyncStorage.setItem(paymentModesStorageKey, JSON.stringify(updated));
  };

  const bulkImport = async (newExpenses: Expense[], newCategories: Category[], newPaymentModes: PaymentMode[]) => {
    // Merge categories
    const mergedCategories = [...categories];
    for (const cat of newCategories) {
      if (!mergedCategories.some(c => c.name.toLowerCase() === cat.name.toLowerCase())) {
        mergedCategories.push(cat);
      }
    }
    mergedCategories.sort((a, b) => a.name.localeCompare(b.name));
    setCategories(mergedCategories);
    await AsyncStorage.setItem(categoriesStorageKey, JSON.stringify(mergedCategories));

    // Merge payment modes
    const mergedPaymentModes = [...paymentModes];
    for (const mode of newPaymentModes) {
      if (!mergedPaymentModes.some(m => m.name.toLowerCase() === mode.name.toLowerCase())) {
        mergedPaymentModes.push(mode);
      }
    }
    mergedPaymentModes.sort((a, b) => a.name.localeCompare(b.name));
    setPaymentModes(mergedPaymentModes);
    await AsyncStorage.setItem(paymentModesStorageKey, JSON.stringify(mergedPaymentModes));

    // Merge expenses
    const mergedExpenses = [...expenses];
    const existingIds = new Set(expenses.map(e => e.id));
    for (const newExp of newExpenses) {
      // 1. Exact record Sync ID match: skip duplicate
      if (newExp.id && existingIds.has(newExp.id)) {
        continue;
      }

      const newExpDateStr = new Date(newExp.date).toDateString();
      const existingIndex = mergedExpenses.findIndex(e => 
        new Date(e.date).toDateString() === newExpDateStr &&
        e.amount === newExp.amount &&
        e.categoryId === newExp.categoryId &&
        e.paymentModeId === newExp.paymentModeId &&
        e.description.trim().toLowerCase() === newExp.description.trim().toLowerCase()
      );

      if (existingIndex !== -1) {
        // Update existing record
        mergedExpenses[existingIndex] = { ...mergedExpenses[existingIndex], description: newExp.description };
      } else {
        // Add new record
        mergedExpenses.push(newExp);
        if (newExp.id) existingIds.add(newExp.id);
      }
    }

    mergedExpenses.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    setExpenses(mergedExpenses);
    await AsyncStorage.setItem(storageKey, JSON.stringify(mergedExpenses));
  };

  const replaceExpensesForYear = async (year: number, nextExpenses: Expense[]) => {
    const kept = expenses.filter(e => parseISOYear(e.date) !== year);
    const merged = [...kept, ...nextExpenses];
    merged.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    setExpenses(merged);
    await AsyncStorage.setItem(storageKey, JSON.stringify(merged));
  };

  const updateCurrency = async (newCurrency: string) => {
    setCurrency(newCurrency);
    await AsyncStorage.setItem(currencyStorageKey, newCurrency);
  };

  const getBudgetForYear = useCallback(
    (year: number): BudgetValues => {
      const entry = budgetsByYear[String(year)];
      if (entry) {
        return {
          monthly: typeof entry.monthly === 'number' ? entry.monthly : 0,
          yearly: typeof entry.yearly === 'number' ? entry.yearly : 0,
        };
      }
      return { monthly: monthlyBudget, yearly: yearlyBudget };
    },
    [budgetsByYear, monthlyBudget, yearlyBudget]
  );

  const updateBudgets = async (monthly: number, yearly: number, year?: number) => {
    const roundedMonthly = roundAmount(monthly);
    const roundedYearly = roundAmount(yearly);
    if (year !== undefined) {
      const updatedByYear: Record<string, BudgetValues> = {
        ...budgetsByYear,
        [String(year)]: { monthly: roundedMonthly, yearly: roundedYearly },
      };
      setBudgetsByYear(updatedByYear);
      await AsyncStorage.setItem(
        budgetStorageKey,
        JSON.stringify({ monthly: monthlyBudget, yearly: yearlyBudget, byYear: updatedByYear })
      );
      return;
    }
    setMonthlyBudget(roundedMonthly);
    setYearlyBudget(roundedYearly);
    await AsyncStorage.setItem(
      budgetStorageKey,
      JSON.stringify({ monthly: roundedMonthly, yearly: roundedYearly, byYear: budgetsByYear })
    );
  };

  const toggleShowMonthlyBudget = async (val: boolean) => {
    setShowMonthlyBudget(val);
    await AsyncStorage.setItem(showMonthlyBudgetStorageKey, val.toString());
  };

  const toggleAmountsVisibility = async (val: boolean) => {
    setIsAmountsVisible(val);
    await AsyncStorage.setItem(amountsVisibleStorageKey, val.toString());
  };

  const toggleShowYearlyBudget = async (val: boolean) => {
    setShowYearlyBudget(val);
    await AsyncStorage.setItem(showYearlyBudgetStorageKey, val.toString());
  };

  const toggleShowYearCard = async (val: boolean) => {
    setShowYearCard(val);
    await AsyncStorage.setItem(showYearCardStorageKey, val.toString());
  };

  const togglePreciseTimeElapsed = async (val: boolean) => {
    setIsPreciseTimeElapsed(val);
    await AsyncStorage.setItem(preciseTimeElapsedStorageKey, val.toString());
  };

  const updateFlipCardConfig = async (config: FlipCardConfig) => {
    setFlipCardConfig(config);
    await AsyncStorage.setItem(flipCardConfigStorageKey, JSON.stringify(config));
  };

  const toggleFlipCardEnabled = async (val: boolean) => {
    const updated: FlipCardConfig = {
      ...flipCardConfig,
      isEnabled: val,
    };
    setFlipCardConfig(updated);
    await AsyncStorage.setItem(flipCardConfigStorageKey, JSON.stringify(updated));
  };

  const updateAnalyticsChartType = async (type: 'Pie' | 'Donut') => {
    setAnalyticsChartType(type);
    await AsyncStorage.setItem(analyticsChartTypeStorageKey, type);
  };

  const updateChartStyle = async (style: 'Classic' | '3D' | 'Spaced' | 'Semi-Circle') => {
    setChartStyle(style);
    await AsyncStorage.setItem(chartStyleStorageKey, style);
  };

  const updateDownloadPath = async (uri: string | null) => {
    setDownloadPathUri(uri);
    if (uri) {
      await AsyncStorage.setItem(downloadPathStorageKey, uri);
    } else {
      await AsyncStorage.removeItem(downloadPathStorageKey);
    }
    const { scheduleAutoDownloadTriggers } = require('../utils/autoDownloadScheduler');
    scheduleAutoDownloadTriggers().catch(console.warn);
  };

  const updateBackupPath = async (uri: string | null) => {
    setBackupPathUri(uri);
    if (uri) {
      await AsyncStorage.setItem(backupPathStorageKey, uri);
    } else {
      await AsyncStorage.removeItem(backupPathStorageKey);
    }
    const { scheduleAutoBackupTriggers } = require('../utils/autoBackupScheduler');
    scheduleAutoBackupTriggers().catch(console.warn);
  };

  const updateSummaryTime = async (date: Date) => {
    setSummaryTime(date);
    await AsyncStorage.setItem(summaryTimeStorageKey, date.toISOString());
  };

  const updateMonthlySummaryTime = async (date: Date) => {
    setMonthlySummaryTime(date);
    await AsyncStorage.setItem(monthlySummaryTimeStorageKey, date.toISOString());
  };

  const updatePrevMonthSummaryDay = async (day: number) => {
    try {
      const clamped = Math.max(1, Math.min(31, Math.round(day)));
      setPrevMonthSummaryDay(clamped);
      await AsyncStorage.setItem(prevMonthSummaryDayStorageKey, clamped.toString());
    } catch (e) {
      console.error('Failed to save prev month summary day', e);
    }
  };

  const updatePrevMonthSummaryTime = async (date: Date) => {
    try {
      setPrevMonthSummaryTime(date);
      await AsyncStorage.setItem(prevMonthSummaryTimeStorageKey, date.toISOString());
    } catch (e) {
      console.error('Failed to save prev month summary time', e);
    }
  };

  const updatePrevMonthSummary = async (day: number, date: Date) => {
    try {
      const clamped = Math.max(1, Math.min(31, Math.round(day)));
      setPrevMonthSummaryDay(clamped);
      setPrevMonthSummaryTime(date);
      await Promise.all([
        AsyncStorage.setItem(prevMonthSummaryDayStorageKey, clamped.toString()),
        AsyncStorage.setItem(prevMonthSummaryTimeStorageKey, date.toISOString()),
      ]);
    } catch (e) {
      console.error('Failed to save prev month summary', e);
    }
  };

  const addReminderTime = async (date: Date) => {
    const newTimes = [...reminderTimes, date];
    newTimes.sort((a, b) => {
      if (a.getHours() !== b.getHours()) return a.getHours() - b.getHours();
      return a.getMinutes() - b.getMinutes();
    });
    setReminderTimes(newTimes);
    await AsyncStorage.setItem(reminderTimeStorageKey, JSON.stringify(newTimes.map(d => d.toISOString())));
  };

  const removeReminderTime = async (index: number) => {
    const newTimes = reminderTimes.filter((_, i) => i !== index);
    setReminderTimes(newTimes);
    await AsyncStorage.setItem(reminderTimeStorageKey, JSON.stringify(newTimes.map(d => d.toISOString())));
  };

  const addAutoBackupTime = async (date: Date) => {
    const newTimes = [...autoBackupTimes, date];
    newTimes.sort((a, b) => {
      if (a.getHours() !== b.getHours()) return a.getHours() - b.getHours();
      return a.getMinutes() - b.getMinutes();
    });
    setAutoBackupTimes(newTimes);
    await AsyncStorage.setItem(autoBackupTimesStorageKey, JSON.stringify(newTimes.map(d => d.toISOString())));
    const { scheduleAutoBackupTriggers } = require('../utils/autoBackupScheduler');
    scheduleAutoBackupTriggers().catch(console.warn);
  };

  const removeAutoBackupTime = async (index: number) => {
    const newTimes = autoBackupTimes.filter((_, i) => i !== index);
    setAutoBackupTimes(newTimes);
    await AsyncStorage.setItem(autoBackupTimesStorageKey, JSON.stringify(newTimes.map(d => d.toISOString())));
    const { scheduleAutoBackupTriggers } = require('../utils/autoBackupScheduler');
    scheduleAutoBackupTriggers().catch(console.warn);
  };

  const addAutoDownloadTime = async (date: Date) => {
    const newTimes = [...autoDownloadTimes, date];
    newTimes.sort((a, b) => {
      if (a.getHours() !== b.getHours()) return a.getHours() - b.getHours();
      return a.getMinutes() - b.getMinutes();
    });
    setAutoDownloadTimes(newTimes);
    await AsyncStorage.setItem(autoDownloadTimesStorageKey, JSON.stringify(newTimes.map(d => d.toISOString())));
    const { scheduleAutoDownloadTriggers } = require('../utils/autoDownloadScheduler');
    scheduleAutoDownloadTriggers().catch(console.warn);
  };

  const removeAutoDownloadTime = async (index: number) => {
    const newTimes = autoDownloadTimes.filter((_, i) => i !== index);
    setAutoDownloadTimes(newTimes);
    await AsyncStorage.setItem(autoDownloadTimesStorageKey, JSON.stringify(newTimes.map(d => d.toISOString())));
    const { scheduleAutoDownloadTriggers } = require('../utils/autoDownloadScheduler');
    scheduleAutoDownloadTriggers().catch(console.warn);
  };

  const getCurrentMonthTotal = () => {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    return expenses
      .filter((expense) => {
        return parseISOMonth(expense.date) === currentMonth && parseISOYear(expense.date) === currentYear;
      })
      .reduce((total, expense) => total + expense.amount, 0);
  };

  const getPreviousMonthTotal = () => {
    const now = new Date();
    const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevMonth = prevMonthDate.getMonth();
    const prevYear = prevMonthDate.getFullYear();

    return expenses
      .filter((expense) => {
        return parseISOMonth(expense.date) === prevMonth && parseISOYear(expense.date) === prevYear;
      })
      .reduce((total, expense) => total + expense.amount, 0);
  };

  const migrateUserEmail = async (oldEmail: string, newEmail: string) => {
    const keys = [
      EXPENSES_KEY, SCHEDULED_EXPENSES_KEY, CATEGORIES_KEY, PAYMENT_MODES_KEY, CURRENCY_KEY,
      BUDGET_KEY, SHOW_MONTHLY_BUDGET_KEY, SHOW_YEARLY_BUDGET_KEY, SHOW_YEAR_CARD_KEY,
      ANALYTICS_CHART_TYPE_KEY, CHART_STYLE_KEY, DOWNLOAD_PATH_KEY, BACKUP_PATH_KEY,
      SUMMARY_TIME_KEY, MONTHLY_SUMMARY_TIME_KEY, PREV_MONTH_SUMMARY_DAY_KEY, PREV_MONTH_SUMMARY_TIME_KEY,
      REMINDER_TIME_KEY, AUTO_BACKUP_TIMES_KEY, AUTO_DOWNLOAD_TIMES_KEY,
      AMOUNTS_VISIBLE_KEY, PRECISE_TIME_ELAPSED_KEY, FLIP_CARD_CONFIG_KEY
    ];

    for (const key of keys) {
      const oldKey = `${key}_${oldEmail}`;
      const newKey = `${key}_${newEmail}`;
      const data = await AsyncStorage.getItem(oldKey);
      if (data !== null) {
        await AsyncStorage.setItem(newKey, data);
        await AsyncStorage.removeItem(oldKey);
      }
    }
  };

  return (
    <ExpenseContext.Provider value={{ 
      expenses, scheduledExpenses, categories, paymentModes, currency, monthlyBudget, yearlyBudget, budgetsByYear, getBudgetForYear, 
      showMonthlyBudget, showYearlyBudget, showYearCard, isAmountsVisible, analyticsChartType, chartStyle,
      isPreciseTimeElapsed, togglePreciseTimeElapsed,
      flipCardConfig, updateFlipCardConfig, toggleFlipCardEnabled,
      monthlyIncomes,
      addExpense, updateExpense, deleteExpense, bulkDeleteExpenses, reorderExpensesByDate,
      scheduleExpense, updateScheduledExpense, deleteScheduledExpense, executeScheduledExpenseNow, processPendingScheduledExpenses, clearArchivedScheduledExpenses, clearPendingScheduledExpenses, bulkImportScheduledExpenses,
      updateMonthlyIncome,
      addCategory, updateCategory, addSubCategory, deleteCategory, bulkDeleteCategories,
      addPaymentMode, updatePaymentMode, deletePaymentMode, bulkDeletePaymentModes,
      bulkImport,
      replaceExpensesForYear,
      updateCurrency, updateBudgets, toggleShowMonthlyBudget, toggleAmountsVisibility, toggleShowYearlyBudget, toggleShowYearCard, updateAnalyticsChartType, updateChartStyle,
      getCurrentMonthTotal, getPreviousMonthTotal, 
      refreshExpenseData: loadData, isLoading,
      downloadPathUri, updateDownloadPath,
      backupPathUri, updateBackupPath,
      migrateUserEmail,
      summaryTime, monthlySummaryTime, prevMonthSummaryDay, prevMonthSummaryTime, reminderTimes, autoBackupTimes, autoDownloadTimes,
      updateSummaryTime, updateMonthlySummaryTime, updatePrevMonthSummaryDay, updatePrevMonthSummaryTime, updatePrevMonthSummary, addReminderTime, removeReminderTime, addAutoBackupTime, removeAutoBackupTime, addAutoDownloadTime, removeAutoDownloadTime
    }}>
      {children}
    </ExpenseContext.Provider>
  );
};

