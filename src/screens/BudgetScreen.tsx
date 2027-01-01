import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useThemeColors } from '../hooks/useThemeColors';
import { View, StyleSheet, TextInput, TouchableOpacity, ScrollView, KeyboardAvoidingView, TouchableWithoutFeedback, Keyboard, Switch, Modal } from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import AppText from '../components/AppText';
import { useThemeContext } from '../context/ThemeContext';
import { useExpenseContext } from '../context/ExpenseContext';
import { parseISOYear } from '../utils/dateUtils';

export default function BudgetScreen({ navigation }: any) {
  const colors = useThemeColors();
  const { isDarkTheme } = useThemeContext();
  const {
    expenses,
    currency,
    budgetsByYear,
    getBudgetForYear,
    updateBudgets,
    showMonthlyBudget,
    showYearlyBudget,
    showYearCard,
    toggleShowMonthlyBudget,
    toggleShowYearlyBudget,
    toggleShowYearCard,
  } = useExpenseContext();

  const currentYear = new Date().getFullYear();

  const availableYears = useMemo(() => {
    const years = new Set<number>([currentYear, currentYear + 1]);
    expenses.forEach(exp => {
      const y = parseISOYear(exp.date);
      if (!isNaN(y) && y > 1900) years.add(y);
    });
    Object.keys(budgetsByYear).forEach(yKey => {
      const y = Number(yKey);
      if (!isNaN(y) && y > 1900) years.add(y);
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [currentYear, expenses, budgetsByYear]);

  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [isYearDropdownVisible, setIsYearDropdownVisible] = useState(false);

  const selectedYearBudget = useMemo(
    () => getBudgetForYear(selectedYear),
    [getBudgetForYear, selectedYear]
  );

  const [monthVal, setMonthVal] = useState(selectedYearBudget.monthly > 0 ? selectedYearBudget.monthly.toString() : '');
  const [yearVal, setYearVal] = useState(selectedYearBudget.yearly > 0 ? selectedYearBudget.yearly.toString() : '');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const goBackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (goBackTimerRef.current) {
        clearTimeout(goBackTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setMonthVal(selectedYearBudget.monthly > 0 ? selectedYearBudget.monthly.toString() : '');
    setYearVal(selectedYearBudget.yearly > 0 ? selectedYearBudget.yearly.toString() : '');
  }, [selectedYear, selectedYearBudget.monthly, selectedYearBudget.yearly]);

  const placeholderColor = colors.textMuted;

  const handleSelectYear = (year: number) => {
    setSelectedYear(year);
    setIsYearDropdownVisible(false);
    setError('');
    setSuccess('');
  };

  const handleSave = async () => {
    setError('');
    setSuccess('');

    const m = Number(monthVal);
    const y = Number(yearVal);

    if (isNaN(m) || isNaN(y) || m < 0 || y < 0) {
      setError('Please enter valid positive numbers.');
      return;
    }

    try {
      await updateBudgets(m, y, selectedYear);
      setSuccess(`Budgets saved for ${selectedYear}!`);
      if (goBackTimerRef.current) clearTimeout(goBackTimerRef.current);
      goBackTimerRef.current = setTimeout(() => navigation.goBack(), 1500);
    } catch (e) {
      setError('Failed to save budgets.');
    }
  };

  return (
    <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
      <KeyboardAvoidingView 
        style={[styles.container, { backgroundColor: colors.background }]}
      >
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
          
          <View style={[styles.card, { backgroundColor: colors.card, shadowColor: colors.shadow }]}>
            <AppText style={[styles.title, { color: colors.text }]}>Set Your Budgets</AppText>
            <AppText style={styles.subtitle}>These limits will help you track your spending.</AppText>

            {error ? <AppText style={styles.errorText}>{error}</AppText> : null}
            {success ? <AppText style={styles.successText}>{success}</AppText> : null}

            <View style={styles.inputContainer}>
              <AppText style={styles.label}>Select Year</AppText>
              <TouchableOpacity
                style={[
                  styles.dropdownButton,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
                onPress={() => setIsYearDropdownVisible(true)}
                activeOpacity={0.7}
              >
                <AppText style={[styles.dropdownText, { color: colors.text }]}>
                  {selectedYear}
                </AppText>
                <Ionicons name="chevron-down" size={20} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            <View style={styles.inputContainer}>
              <AppText style={styles.label}>Monthly Budget ({currency})</AppText>
              <TextInput
                style={[styles.input, { backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
                placeholder="e.g. 500"
                placeholderTextColor={placeholderColor}
                keyboardType="numeric"
                value={monthVal}
                onChangeText={(t) => { setMonthVal(t); setError(''); setSuccess(''); }}
              />
            </View>

            <View style={styles.inputContainer}>
              <AppText style={styles.label}>Yearly Budget ({currency})</AppText>
              <TextInput
                style={[styles.input, { backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
                placeholder="e.g. 6000"
                placeholderTextColor={placeholderColor}
                keyboardType="numeric"
                value={yearVal}
                onChangeText={(t) => { setYearVal(t); setError(''); setSuccess(''); }}
              />
            </View>

            <View style={styles.toggleContainer}>
              <AppText style={[styles.label, { color: colors.text, marginBottom: 0 }]}>Show Monthly Budget on Dashboard</AppText>
              <Switch
                trackColor={{ false: '#767577', true: colors.primary }}
                thumbColor={showMonthlyBudget ? '#ffffff' : '#f4f3f4'}
                onValueChange={toggleShowMonthlyBudget}
                value={showMonthlyBudget}
              />
            </View>

            <View style={styles.toggleContainer}>
              <AppText style={[styles.label, { color: colors.text, marginBottom: 0 }]}>Show Yearly Budget on Dashboard</AppText>
              <Switch
                trackColor={{ false: '#767577', true: colors.primary }}
                thumbColor={showYearlyBudget ? '#ffffff' : '#f4f3f4'}
                onValueChange={toggleShowYearlyBudget}
                value={showYearlyBudget}
              />
            </View>

            <View style={styles.toggleContainer}>
              <AppText style={[styles.label, { color: colors.text, marginBottom: 0 }]}>Show Entire Year Card on Dashboard</AppText>
              <Switch
                trackColor={{ false: '#767577', true: colors.primary }}
                thumbColor={showYearCard ? '#ffffff' : '#f4f3f4'}
                onValueChange={toggleShowYearCard}
                value={showYearCard}
              />
            </View>

            <TouchableOpacity style={[styles.saveButton, { backgroundColor: colors.primary }]} onPress={handleSave}>
              <AppText style={styles.saveButtonText}>Save Budgets</AppText>
            </TouchableOpacity>

          </View>
        </ScrollView>

        <Modal
          visible={isYearDropdownVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setIsYearDropdownVisible(false)}
        >
          <TouchableOpacity
            style={styles.modalBackdrop}
            activeOpacity={1}
            onPress={() => setIsYearDropdownVisible(false)}
          >
            <TouchableWithoutFeedback>
              <View style={[styles.dropdownModal, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <AppText style={[styles.dropdownModalTitle, { color: colors.text, borderBottomColor: colors.border }]}>
                  Select Year
                </AppText>
                <ScrollView style={{ maxHeight: 280 }}>
                  {availableYears.map(year => {
                    const isSelected = year === selectedYear;
                    return (
                      <TouchableOpacity
                        key={year}
                        style={[
                          styles.dropdownItem,
                          { borderBottomColor: colors.border },
                          isSelected && { backgroundColor: isDarkTheme ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.04)' },
                        ]}
                        onPress={() => handleSelectYear(year)}
                      >
                        <AppText
                          style={[
                            styles.dropdownItemText,
                            { color: isSelected ? colors.primary : colors.text, fontWeight: isSelected ? '700' : '500' },
                          ]}
                        >
                          {year}
                        </AppText>
                        {isSelected && <Ionicons name="checkmark" size={20} color={colors.primary} />}
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
            </TouchableWithoutFeedback>
          </TouchableOpacity>
        </Modal>
      </KeyboardAvoidingView>
    </TouchableWithoutFeedback>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scroll: {
    padding: 20,
  },
  card: {
    borderRadius: 16,
    padding: 24,
    elevation: 4,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
  },
  title: {
    fontSize: 22,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    color: '#888',
    marginBottom: 24,
  },
  inputContainer: {
    marginBottom: 20,
  },
  label: {
    fontSize: 14,
    color: '#888',
    marginBottom: 8,
    fontWeight: '600',
  },
  input: {
    height: 52,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    fontSize: 16,
  },
  dropdownButton: {
    height: 52,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dropdownText: {
    fontSize: 16,
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  dropdownModal: {
    width: '100%',
    maxWidth: 320,
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    elevation: 8,
  },
  dropdownModalTitle: {
    fontSize: 16,
    fontWeight: '700',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  dropdownItemText: {
    fontSize: 16,
  },
  toggleContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  saveButton: {
    height: 52,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 10,
  },
  saveButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  errorText: {
    color: '#ff4444',
    marginBottom: 16,
    fontWeight: '600',
  },
  successText: {
    color: '#00C851',
    marginBottom: 16,
    fontWeight: '600',
  },
});

