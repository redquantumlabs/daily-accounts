import React, { useMemo } from 'react';
import { useThemeColors } from '../hooks/useThemeColors';
import { View, StyleSheet, Modal, TouchableOpacity, StatusBar } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppText from '../components/AppText';
import { useThemeContext } from '../context/ThemeContext';
import { useExpenseContext } from '../context/ExpenseContext';
import { formatAmount } from '../utils/format';
import ExpenseList from './ExpenseList';

interface DayExpensesModalProps {
  visible: boolean;
  onClose: () => void;
  selectedDate: string | null;
  isHidden?: boolean;
}

export default function DayExpensesModal({ visible, onClose, selectedDate, isHidden }: DayExpensesModalProps) {
  const colors = useThemeColors();
  const { isDarkTheme } = useThemeContext();
  const { expenses, currency } = useExpenseContext();

  const formattedDate = selectedDate
    ? (() => {
        const [y, m, d] = selectedDate.split('-').map(Number);
        const dateObj = !isNaN(y) && !isNaN(m) && !isNaN(d) ? new Date(y, m - 1, d) : new Date(selectedDate);
        return dateObj.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
      })()
    : '';

  const { dayTotal, dayCount } = useMemo(() => {
    if (!selectedDate) return { dayTotal: 0, dayCount: 0 };
    let total = 0;
    let count = 0;
    for (let i = 0; i < expenses.length; i++) {
      const exp = expenses[i];
      const d = new Date(exp.date);
      const localDateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      if (localDateStr === selectedDate) {
        total += exp.amount;
        count++;
      }
    }
    return { dayTotal: total, dayCount: count };
  }, [expenses, selectedDate]);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background, paddingTop: StatusBar.currentHeight }]}>
        <View style={[styles.header, { borderBottomColor: isDarkTheme ? '#333' : '#eee' }]}>
          <View style={styles.headerButton} />
          <AppText style={[styles.headerTitle, { color: colors.text }]}>{formattedDate}</AppText>
          <TouchableOpacity onPress={onClose} style={styles.headerButton}>
            <AppText style={{ color: colors.primary, fontSize: 16, fontWeight: 'bold' }}>Close</AppText>
          </TouchableOpacity>
        </View>

        {selectedDate && (
          <View style={[styles.totalBar, { backgroundColor: colors.card, borderBottomColor: isDarkTheme ? '#333' : '#eee' }]}>
            <AppText style={[styles.totalLabel, { color: colors.textMuted }]}>
              Total ({dayCount})
            </AppText>
            <AppText style={[styles.totalAmount, { color: '#ff4444' }]}>
              {isHidden ? '••••••' : `-${currency}${formatAmount(dayTotal)}`}
            </AppText>
          </View>
        )}

        <View style={{ flex: 1 }}>
          {selectedDate ? <ExpenseList hideTitle={true} isExpensesScreen={true} dateFilter={selectedDate} forceHiddenState={isHidden} /> : null}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 15,
    borderBottomWidth: 1,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: 'bold',
  },
  headerButton: {
    padding: 5,
    minWidth: 50,
    alignItems: 'flex-end'
  },
  totalBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  totalLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  totalAmount: {
    fontSize: 16,
    fontWeight: 'bold',
  },
});
