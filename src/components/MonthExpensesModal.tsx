import React, { useMemo } from 'react';
import { useThemeColors } from '../hooks/useThemeColors';
import { View, StyleSheet, Modal, TouchableOpacity, StatusBar } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppText from '../components/AppText';
import { useThemeContext } from '../context/ThemeContext';
import { useExpenseContext } from '../context/ExpenseContext';
import { formatAmount } from '../utils/format';
import ExpenseList from './ExpenseList';

interface MonthExpensesModalProps {
  visible: boolean;
  onClose: () => void;
  selectedMonth: number | null;
  selectedYear: number | null;
  isHidden?: boolean;
}

export default function MonthExpensesModal({ visible, onClose, selectedMonth, selectedYear, isHidden }: MonthExpensesModalProps) {
  const colors = useThemeColors();
  const { isDarkTheme } = useThemeContext();
  const { expenses, currency } = useExpenseContext();

  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  
  const formattedDate = (selectedMonth !== null && selectedYear !== null) 
    ? `${MONTHS[selectedMonth]} ${selectedYear}`
    : '';

  const { monthTotal, monthCount } = useMemo(() => {
    if (selectedMonth === null || selectedYear === null) return { monthTotal: 0, monthCount: 0 };
    let total = 0;
    let count = 0;
    for (let i = 0; i < expenses.length; i++) {
      const exp = expenses[i];
      const d = new Date(exp.date);
      if (d.getMonth() === selectedMonth && d.getFullYear() === selectedYear) {
        total += exp.amount;
        count++;
      }
    }
    return { monthTotal: total, monthCount: count };
  }, [expenses, selectedMonth, selectedYear]);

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

        {selectedMonth !== null && selectedYear !== null && (
          <View style={[styles.totalBar, { backgroundColor: colors.card, borderBottomColor: isDarkTheme ? '#333' : '#eee' }]}>
            <AppText style={[styles.totalLabel, { color: colors.textMuted }]}>
              Total ({monthCount})
            </AppText>
            <AppText style={[styles.totalAmount, { color: '#ff4444' }]}>
              {isHidden ? '••••••' : `-${currency}${formatAmount(monthTotal)}`}
            </AppText>
          </View>
        )}

        <View style={{ flex: 1 }}>
          {(selectedMonth !== null && selectedYear !== null) ? (
            <ExpenseList 
              hideTitle={true} 
              isExpensesScreen={true} 
              monthFilter={{ month: selectedMonth, year: selectedYear }} 
              forceHiddenState={isHidden} 
            />
          ) : null}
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
