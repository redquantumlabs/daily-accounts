import React, { useEffect, useState } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TextInput,
  Switch,
  TouchableOpacity,
  ActivityIndicator,
  Keyboard,
} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import AppText from '../components/AppText';
import DownloadProgressModal from '../components/DownloadProgressModal';
import { useThemeColors } from '../hooks/useThemeColors';
import { useExpenseContext } from '../context/ExpenseContext';
import { useTransactionContext } from '../context/TransactionContext';
import { useAlert } from '../context/AlertContext';
import {
  DEFAULT_GOOGLE_SHEETS_SYNC_CONFIG,
  GoogleSheetsSyncConfig,
  SyncSummaryItem,
} from '../types/sheetsSync';
import {
  extractSpreadsheetId,
  loadGoogleSheetsSyncConfig,
  pingGoogleSheetsWebApp,
  runGoogleSheetsSync,
  saveGoogleSheetsSyncConfig,
} from '../utils/googleSheetsSync';

export default function GoogleSheetsSyncScreen() {
  const colors = useThemeColors();
  const { showAlert } = useAlert();
  const { expenses, categories, paymentModes, replaceExpensesForYear } = useExpenseContext();
  const { transactions, replaceTransactionsForAccounts } = useTransactionContext();

  const [config, setConfig] = useState<GoogleSheetsSyncConfig>(DEFAULT_GOOGLE_SHEETS_SYNC_CONFIG);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState(0);
  const [syncMessage, setSyncMessage] = useState('Preparing sync…');
  const [newYearInput, setNewYearInput] = useState('');
  const [lastSummary, setLastSummary] = useState<SyncSummaryItem[] | null>(null);

  useEffect(() => {
    loadGoogleSheetsSyncConfig().then(loaded => {
      setConfig(loaded);
      setIsLoaded(true);
    });
  }, []);

  const persistConfig = async (next: GoogleSheetsSyncConfig) => {
    setConfig(next);
    await saveGoogleSheetsSyncConfig(next);
  };

  const handleTestConnection = async () => {
    Keyboard.dismiss();
    setIsTesting(true);
    try {
      await saveGoogleSheetsSyncConfig(config);
      const msg = await pingGoogleSheetsWebApp(config.webAppUrl, config.secretKey);
      showAlert('Connected', msg);
    } catch (e: any) {
      showAlert('Connection Failed', e?.message || 'Unable to reach Web App URL.');
    } finally {
      setIsTesting(false);
    }
  };

  const handleAddYear = async () => {
    const yearNum = parseInt(newYearInput.trim(), 10);
    if (isNaN(yearNum) || yearNum < 2000 || yearNum > 2100) {
      showAlert('Invalid Year', 'Please enter a valid 4-digit year (e.g. 2028).');
      return;
    }
    if (config.expenseYears.some(y => y.year === yearNum)) {
      showAlert('Already Exists', `Account - ${yearNum} is already in the list.`);
      return;
    }
    const next: GoogleSheetsSyncConfig = {
      ...config,
      expenseYears: [...config.expenseYears, { year: yearNum, spreadsheetId: '', enabled: false }].sort(
        (a, b) => a.year - b.year
      ),
    };
    setNewYearInput('');
    await persistConfig(next);
  };

  const runSyncDirection = async (direction: 'push' | 'pull') => {
    Keyboard.dismiss();
    try {
      await saveGoogleSheetsSyncConfig(config);
      setIsSyncing(true);
      setSyncProgress(0);
      setSyncMessage(direction === 'pull' ? 'Pulling from Google Sheets…' : 'Pushing to Google Sheets…');
      setLastSummary(null);

      const { summary, updatedConfig } = await runGoogleSheetsSync({
        config,
        direction,
        expenses,
        categories,
        paymentModes,
        transactions,
        onReplaceExpensesForYear: replaceExpensesForYear,
        onReplaceTransactionsForAccounts: replaceTransactionsForAccounts,
        onProgress: (percent, message) => {
          setSyncProgress(percent);
          setSyncMessage(message);
        },
      });

      setConfig(updatedConfig);
      setLastSummary(summary);
      setIsSyncing(false);

      const summaryText = summary
        .map(item =>
          item.error
            ? `• ${item.label}: Failed (${item.error})`
            : direction === 'pull'
              ? `• ${item.label}: +${item.pulled} added, ${item.updated} updated`
              : `• ${item.label}: +${item.pushed} added, ${item.updated} updated`
        )
        .join('\n');

      showAlert(direction === 'pull' ? 'Pull Complete' : 'Push Complete', summaryText || 'No sheets were enabled.');
    } catch (e: any) {
      setIsSyncing(false);
      showAlert('Sync Failed', e?.message || 'Unable to sync with Google Sheets.');
    }
  };

  const handlePullConfirm = () => {
    showAlert(
      'Pull from Google Sheets?',
      'This will update the enabled accounts/years in the app to match your Google Sheets. Your sheet data columns will NOT be modified.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Pull', onPress: () => runSyncDirection('pull') },
      ]
    );
  };

  const handlePushConfirm = () => {
    showAlert(
      'Push to Google Sheets?',
      'This will push the app records for all enabled sheets into Google Sheets (adding new rows after the last Date row).',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Push', onPress: () => runSyncDirection('push') },
      ]
    );
  };

  const updateYearField = (year: number, patch: Partial<{ spreadsheetId: string; enabled: boolean }>) => {
    const next: GoogleSheetsSyncConfig = {
      ...config,
      expenseYears: config.expenseYears.map(y => (y.year === year ? { ...y, ...patch } : y)),
    };
    persistConfig(next);
  };

  if (!isLoaded) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
        {/* Connection Card */}
        <View style={[styles.card, { backgroundColor: colors.card, shadowColor: colors.shadow }]}>
          <AppText style={[styles.sectionTitle, { color: colors.text }]}>Apps Script Connection</AppText>
          <AppText style={styles.hint}>
            Deploy docs/GoogleSheetsSync.gs as a Google Apps Script Web App and paste the /exec URL below.
          </AppText>

          <AppText style={styles.label}>Web App URL</AppText>
          <TextInput
            style={[styles.input, { backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
            placeholder="https://script.google.com/macros/s/.../exec"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            // value="https://script.google.com/macros/s/AKfycbwqZD27tWI5UE6MmSGK7kELJCqH9PvSXxDj2U13hGWh2AJcHFMWrsFZps83zuvhdLr-TA/exec"
            value={config.webAppUrl}
            onChangeText={val => setConfig(prev => ({ ...prev, webAppUrl: val }))}
            onBlur={() => saveGoogleSheetsSyncConfig(config)}
          />

          <AppText style={styles.label}>Secret Key (Optional)</AppText>
          <TextInput
            style={[styles.input, { backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
            placeholder="Leave blank if not set in script"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            value={config.secretKey}
            onChangeText={val => setConfig(prev => ({ ...prev, secretKey: val }))}
            onBlur={() => saveGoogleSheetsSyncConfig(config)}
          />

          <View style={styles.buttonRow}>
            <TouchableOpacity
              style={[styles.secondaryBtn, { borderColor: colors.primary }]}
              onPress={handlePullConfirm}
              disabled={isSyncing || isTesting}
            >
              <Ionicons name="cloud-download-outline" size={18} color={colors.primary} style={{ marginRight: 6 }} />
              <AppText style={[styles.secondaryBtnText, { color: colors.primary }]}>Pull</AppText>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
              onPress={handlePushConfirm}
              disabled={isSyncing || isTesting}
            >
              <Ionicons name="cloud-upload-outline" size={18} color="#fff" style={{ marginRight: 6 }} />
              <AppText style={styles.primaryBtnText}>Push</AppText>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={[styles.testBtn, { borderColor: colors.border }]}
            onPress={handleTestConnection}
            disabled={isTesting || isSyncing}
          >
            {isTesting ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <AppText style={[styles.testBtnText, { color: colors.text }]}>Test Connection</AppText>
            )}
          </TouchableOpacity>

          {config.lastSyncedAt && (
            <AppText style={[styles.lastSynced, { color: colors.textMuted }]}>
              Last synced: {new Date(config.lastSyncedAt).toLocaleString()}
            </AppText>
          )}
        </View>

        {/* Core Sheets Card */}
        <View style={[styles.card, { backgroundColor: colors.card, shadowColor: colors.shadow }]}>
          <AppText style={[styles.sectionTitle, { color: colors.text }]}>Account Sheets</AppText>

          {/* Transactional Accounts */}
          <View style={styles.sheetBlock}>
            <View style={styles.sheetHeader}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <AppText style={[styles.sheetTitle, { color: colors.text }]}>Transactional Accounts</AppText>
                <AppText style={styles.sheetSub}>Two-way sync (App ↔ Sheet)</AppText>
              </View>
              <Switch
                value={config.transactional.enabled}
                onValueChange={val =>
                  persistConfig({ ...config, transactional: { ...config.transactional, enabled: val } })
                }
                trackColor={{ false: '#767577', true: colors.primary }}
                thumbColor={config.transactional.enabled ? '#fff' : '#f4f3f4'}
              />
            </View>
            <TextInput
              style={[styles.input, { backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
              placeholder="Spreadsheet ID or full Google Sheet URL"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              value={config.transactional.spreadsheetId}
              onChangeText={val =>
                setConfig(prev => ({
                  ...prev,
                  transactional: { ...prev.transactional, spreadsheetId: extractSpreadsheetId(val) },
                }))
              }
              onBlur={() => saveGoogleSheetsSyncConfig(config)}
            />
          </View>

          {/* Categorized Accounts */}
          <View style={[styles.sheetBlock, { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 14 }]}>
            <View style={styles.sheetHeader}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <AppText style={[styles.sheetTitle, { color: colors.text }]}>Categorized Accounts</AppText>
                <AppText style={styles.sheetSub}>Mirror sync (App → Sheet)</AppText>
              </View>
              <Switch
                value={config.categorized.enabled}
                onValueChange={val =>
                  persistConfig({ ...config, categorized: { ...config.categorized, enabled: val } })
                }
                trackColor={{ false: '#767577', true: colors.primary }}
                thumbColor={config.categorized.enabled ? '#fff' : '#f4f3f4'}
              />
            </View>
            <TextInput
              style={[styles.input, { backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
              placeholder="Spreadsheet ID or full Google Sheet URL"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              value={config.categorized.spreadsheetId}
              onChangeText={val =>
                setConfig(prev => ({
                  ...prev,
                  categorized: { ...prev.categorized, spreadsheetId: extractSpreadsheetId(val) },
                }))
              }
              onBlur={() => saveGoogleSheetsSyncConfig(config)}
            />
          </View>

          {/* Payment Accounts */}
          <View style={[styles.sheetBlock, { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 14 }]}>
            <View style={styles.sheetHeader}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <AppText style={[styles.sheetTitle, { color: colors.text }]}>Payment Accounts</AppText>
                <AppText style={styles.sheetSub}>Mirror sync (App → Sheet)</AppText>
              </View>
              <Switch
                value={config.payments.enabled}
                onValueChange={val =>
                  persistConfig({ ...config, payments: { ...config.payments, enabled: val } })
                }
                trackColor={{ false: '#767577', true: colors.primary }}
                thumbColor={config.payments.enabled ? '#fff' : '#f4f3f4'}
              />
            </View>
            <TextInput
              style={[styles.input, { backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
              placeholder="Spreadsheet ID or full Google Sheet URL"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              value={config.payments.spreadsheetId}
              onChangeText={val =>
                setConfig(prev => ({
                  ...prev,
                  payments: { ...prev.payments, spreadsheetId: extractSpreadsheetId(val) },
                }))
              }
              onBlur={() => saveGoogleSheetsSyncConfig(config)}
            />
          </View>
        </View>

        {/* Expense Year Sheets Card */}
        <View style={[styles.card, { backgroundColor: colors.card, shadowColor: colors.shadow }]}>
          <AppText style={[styles.sectionTitle, { color: colors.text }]}>Expense Account Sheets (By Year)</AppText>
          <AppText style={styles.hint}>Two-way sync (App ↔ Sheet). Routes expenses by date to each year's spreadsheet and month tab.</AppText>

          {config.expenseYears.map((yr, idx) => (
            <View
              key={yr.year}
              style={[
                styles.sheetBlock,
                idx > 0 && { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 },
              ]}
            >
              <View style={styles.sheetHeader}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <AppText style={[styles.sheetTitle, { color: colors.text }]}>Account - {yr.year}</AppText>
                  <AppText style={styles.sheetSub}>
                    {yr.spreadsheetId ? 'Sheet linked' : 'Paste ID or URL to enable'}
                  </AppText>
                </View>
                <Switch
                  value={yr.enabled}
                  onValueChange={val => updateYearField(yr.year, { enabled: val })}
                  trackColor={{ false: '#767577', true: colors.primary }}
                  thumbColor={yr.enabled ? '#fff' : '#f4f3f4'}
                />
              </View>
              <TextInput
                style={[styles.input, { backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
                placeholder={`Account - ${yr.year} Spreadsheet ID or URL`}
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                value={yr.spreadsheetId}
                onChangeText={val =>
                  setConfig(prev => ({
                    ...prev,
                    expenseYears: prev.expenseYears.map(item =>
                      item.year === yr.year ? { ...item, spreadsheetId: extractSpreadsheetId(val) } : item
                    ),
                  }))
                }
                onBlur={() => saveGoogleSheetsSyncConfig(config)}
              />
            </View>
          ))}

          <View style={styles.addYearRow}>
            <TextInput
              style={[styles.input, { flex: 1, marginBottom: 0, marginRight: 10, backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
              placeholder="Add year (e.g. 2028)"
              placeholderTextColor={colors.textMuted}
              keyboardType="numeric"
              value={newYearInput}
              onChangeText={setNewYearInput}
              onSubmitEditing={handleAddYear}
            />
            <TouchableOpacity
              style={[styles.addYearBtn, { backgroundColor: colors.primary }]}
              onPress={handleAddYear}
            >
              <Ionicons name="add" size={22} color="#fff" />
            </TouchableOpacity>
          </View>
        </View>

        {lastSummary && lastSummary.length > 0 && (
          <View style={[styles.card, { backgroundColor: colors.card, shadowColor: colors.shadow }]}>
            <AppText style={[styles.sectionTitle, { color: colors.text }]}>Last Sync Summary</AppText>
            {lastSummary.map(item => (
              <View key={item.label} style={styles.summaryRow}>
                <AppText style={[styles.sheetTitle, { color: colors.text }]}>{item.label}</AppText>
                {item.error ? (
                  <AppText style={{ color: '#ff4444', fontSize: 12 }}>{item.error}</AppText>
                ) : (
                  <AppText style={{ color: colors.textMuted, fontSize: 12 }}>
                    +{item.pushed} pushed • +{item.pulled} pulled • {item.updated} updated
                  </AppText>
                )}
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      <DownloadProgressModal visible={isSyncing} message={syncMessage} progress={syncProgress} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scroll: { padding: 16, paddingBottom: 32 },
  card: {
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    elevation: 3,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
  },
  sectionTitle: { fontSize: 17, fontWeight: '700', marginBottom: 6 },
  hint: { fontSize: 12, color: '#888', marginBottom: 12, lineHeight: 17 },
  label: { fontSize: 12, color: '#888', fontWeight: '600', marginBottom: 6, marginLeft: 2 },
  input: {
    height: 44,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 13,
    marginBottom: 12,
  },
  buttonRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  secondaryBtn: {
    flex: 1,
    height: 44,
    borderRadius: 10,
    borderWidth: 1.5,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondaryBtnText: { fontSize: 14, fontWeight: '700' },
  testBtn: {
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 10,
  },
  testBtnText: { fontSize: 13, fontWeight: '600' },
  primaryBtn: {
    flex: 1,
    height: 44,
    borderRadius: 10,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryBtnText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  lastSynced: { fontSize: 12, marginTop: 10, textAlign: 'center' },
  sheetBlock: { marginBottom: 8 },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  sheetTitle: { fontSize: 15, fontWeight: '600' },
  sheetSub: { fontSize: 11, color: '#888', marginTop: 2 },
  addYearRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  addYearBtn: {
    width: 44,
    height: 44,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  summaryRow: { paddingVertical: 6 },
});
