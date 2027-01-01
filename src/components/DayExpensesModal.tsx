import React from 'react';
import { useThemeColors } from '../hooks/useThemeColors';
import { View, StyleSheet, Modal, TouchableOpacity, StatusBar } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppText from '../components/AppText';
import { useThemeContext } from '../context/ThemeContext';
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

  const formattedDate = selectedDate
    ? (() => {
        const [y, m, d] = selectedDate.split('-').map(Number);
        const dateObj = !isNaN(y) && !isNaN(m) && !isNaN(d) ? new Date(y, m - 1, d) : new Date(selectedDate);
        return dateObj.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
      })()
    : '';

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
});
