import React, { useState } from 'react';
import { useThemeColors } from '../hooks/useThemeColors';
import { View, TextInput, TouchableOpacity, StyleSheet, Modal, KeyboardAvoidingView, TouchableWithoutFeedback, Keyboard, ScrollView } from 'react-native';
import AppText from '../components/AppText';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useThemeContext } from '../context/ThemeContext';
import { useExpenseContext, Expense, Category } from '../context/ExpenseContext';
import Ionicons from 'react-native-vector-icons/Ionicons';
import AddCategoryModal from './AddCategoryModal';
import AddPaymentModeModal from './AddPaymentModeModal';
import { useAlert } from '../context/AlertContext';

interface AddExpenseModalProps {
  visible: boolean;
  onClose: () => void;
  expenseToEdit?: Expense | null;
}

export default function AddExpenseModal({ visible, onClose, expenseToEdit }: AddExpenseModalProps) {
  const { showAlert } = useAlert();
  const colors = useThemeColors();
  const { isDarkTheme } = useThemeContext();
  const { addExpense, updateExpense, deleteExpense, addSubCategory, categories, paymentModes } = useExpenseContext();
  const insets = useSafeAreaInsets();

  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(new Date());
  const [categoryId, setCategoryId] = useState<string | undefined>(undefined);
  const [subCategoryId, setSubCategoryId] = useState<string | undefined>(undefined);
  const [paymentModeId, setPaymentModeId] = useState<string | undefined>(undefined);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [amountError, setAmountError] = useState('');
  const [descriptionError, setDescriptionError] = useState('');
  const [categoryError, setCategoryError] = useState('');
  const [subCategoryError, setSubCategoryError] = useState('');
  const [paymentModeError, setPaymentModeError] = useState('');
  const [showAddCategory, setShowAddCategory] = useState(false);
  const [showAddPaymentMode, setShowAddPaymentMode] = useState(false);
  const [isAddingSubCategory, setIsAddingSubCategory] = useState(false);
  const [newSubCategoryName, setNewSubCategoryName] = useState('');
  const [newSubCategoryError, setNewSubCategoryError] = useState('');

  const selectedCategory = categories.find(c => c.id === categoryId);
  const subCategories = selectedCategory?.subCategories || [];

  const clearErrors = () => {
    setAmountError('');
    setDescriptionError('');
    setCategoryError('');
    setSubCategoryError('');
    setPaymentModeError('');
    setNewSubCategoryError('');
  };

  // Use effect to populate fields when editing
  React.useEffect(() => {
    if (visible) {
      if (expenseToEdit) {
        setAmount(expenseToEdit.amount.toString());
        setDescription(expenseToEdit.description);
        setDate(new Date(expenseToEdit.date));
        setCategoryId(expenseToEdit.categoryId);
        setSubCategoryId(expenseToEdit.subCategoryId);
        setPaymentModeId(expenseToEdit.paymentModeId);
      } else {
        setAmount('');
        setDescription('');
        setDate(new Date());
        setCategoryId(undefined);
        setSubCategoryId(undefined);
        setPaymentModeId(undefined);
      }
      setIsAddingSubCategory(false);
      setNewSubCategoryName('');
      clearErrors();
    }
  }, [visible, expenseToEdit]);

  const handleQuickAddSubCategory = async () => {
    if (!categoryId) return;
    setNewSubCategoryError('');
    try {
      const created = await addSubCategory(categoryId, newSubCategoryName);
      setSubCategoryId(created.id);
      setSubCategoryError('');
      setNewSubCategoryName('');
      setIsAddingSubCategory(false);
    } catch (e: any) {
      setNewSubCategoryError(e.message || 'Failed to add sub-category.');
    }
  };

  const placeholderColor = colors.textMuted;

  const handleSave = async () => {
    clearErrors();
    let hasError = false;

    if (!amount.trim() || isNaN(Number(amount))) {
      setAmountError('Please enter a valid amount.');
      hasError = true;
    }
    if (!description.trim()) {
      setDescriptionError('Please enter a description.');
      hasError = true;
    }
    const isValidCategory = categoryId && categories.some(c => c.id === categoryId);
    if (!isValidCategory) {
      setCategoryError('Please select a category.');
      hasError = true;
    } else {
      const cat = categories.find(c => c.id === categoryId);
      const catSubs = cat?.subCategories || [];
      const isValidSubCategory = subCategoryId && catSubs.some(sc => sc.id === subCategoryId);
      if (!isValidSubCategory) {
        setSubCategoryError(
          catSubs.length === 0
            ? 'Please add and select a sub-category.'
            : 'Please select a sub-category.'
        );
        hasError = true;
      }
    }

    const isValidPaymentMode = paymentModeId && paymentModes.some(p => p.id === paymentModeId);
    if (!isValidPaymentMode) {
      setPaymentModeError('Please select a payment mode.');
      hasError = true;
    }

    if (hasError) return;

    try {
      if (expenseToEdit) {
        await updateExpense(expenseToEdit.id, Number(amount), description, date, categoryId, paymentModeId, subCategoryId);
      } else {
        await addExpense(Number(amount), description, date, categoryId, paymentModeId, subCategoryId);
      }
      Keyboard.dismiss();
      onClose();
    } catch (e: any) {
      showAlert('Error', e.message || 'Failed to save expense.');
    }
  };

  const handleDelete = () => {
    if (expenseToEdit) {
      showAlert(
        "Delete Expense",
        "Are you sure you want to delete this expense? This action cannot be undone.",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Delete",
            style: "destructive",
            onPress: async () => {
              try {
                await deleteExpense(expenseToEdit.id);
                onClose();
              } catch (e: any) {
                showAlert('Error', e.message || 'Failed to delete expense.');
              }
            }
          }
        ]
      );
    }
  };

  const onChangeDate = (event: any, selectedDate?: Date) => {
    setShowDatePicker(false);
    if (selectedDate) {
      setDate(selectedDate);
    }
  };

  return (
    <>
      <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
        <View style={styles.modalOverlay}>
          <KeyboardAvoidingView
            style={[styles.modalContent, { backgroundColor: colors.background, paddingBottom: Math.max(24, insets.bottom + 16) }]}
          >
            <View style={styles.header}>
              <AppText style={[styles.title, { color: colors.text }]}>
                {expenseToEdit ? 'Edit Expense' : 'Add Expense'}
              </AppText>
              <TouchableOpacity onPress={onClose}>
                <Ionicons name="close" size={24} color={colors.text} />
              </TouchableOpacity>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 8 }}>

            <View style={styles.inputWrapper}>
              <AppText style={styles.label}>Amount</AppText>
              <TextInput
                style={[styles.input, { backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
                placeholder="0.00"
                placeholderTextColor={placeholderColor}
                keyboardType="numeric"
                value={amount}
                onChangeText={(text) => { setAmount(text); setAmountError(''); }}
              />
              {amountError ? <AppText style={styles.fieldErrorText}>{amountError}</AppText> : null}
            </View>

            <View style={styles.inputWrapper}>
              <AppText style={styles.label}>Description</AppText>
              <View style={[styles.input, { height: 80, backgroundColor: colors.surface, borderColor: colors.border, paddingHorizontal: 0, overflow: 'hidden' }]}>
                <ScrollView keyboardShouldPersistTaps="handled" nestedScrollEnabled={true} showsVerticalScrollIndicator={true}>
                  <TextInput
                    style={{ minHeight: 80, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, fontSize: 16, color: colors.text, textAlignVertical: 'top' }}
                    placeholder="Description"
                    placeholderTextColor={placeholderColor}
                    value={description}
                    onChangeText={(text) => { setDescription(text); setDescriptionError(''); }}
                    multiline
                  />
                </ScrollView>
              </View>
              {descriptionError ? <AppText style={styles.fieldErrorText}>{descriptionError}</AppText> : null}
            </View>

            <View style={styles.inputWrapper}>
              <AppText style={styles.label}>Date</AppText>
              <TouchableOpacity
                style={[styles.dateButton, { backgroundColor: colors.surface, borderColor: colors.border }]}
                onPress={() => setShowDatePicker(true)}
              >
                <AppText style={{ color: colors.text, fontSize: 16 }}>{date.toLocaleDateString()}</AppText>
                <Ionicons name="calendar-outline" size={20} color={colors.text} />
              </TouchableOpacity>
            </View>

            <View style={styles.inputWrapper}>
              <AppText style={styles.label}>Category</AppText>
              <ScrollView keyboardShouldPersistTaps="handled" horizontal showsHorizontalScrollIndicator={false} style={styles.categoryScroll} contentContainerStyle={{ flexDirection: 'row', alignItems: 'center' }}>
                {categories.map((cat) => (
                  <TouchableOpacity
                    key={cat.id}
                    style={[
                      styles.categoryChip,
                      { backgroundColor: categoryId === cat.id ? cat.color : colors.surface }
                    ]}
                    onPress={() => {
                      if (categoryId !== cat.id) {
                        setCategoryId(cat.id);
                        setSubCategoryId(undefined);
                        setSubCategoryError('');
                        setIsAddingSubCategory(false);
                        setNewSubCategoryName('');
                        setNewSubCategoryError('');
                      }
                      setCategoryError('');
                    }}
                  >
                    <Ionicons name={cat.icon as any} size={16} color={categoryId === cat.id ? '#fff' : cat.color} style={{ marginRight: 6 }} />
                    <AppText style={{ color: categoryId === cat.id ? '#fff' : colors.text, fontWeight: '600' }}>{cat.name}</AppText>
                  </TouchableOpacity>
                ))}
                {categories.length === 0 && (
                  <TouchableOpacity
                    style={[styles.categoryChip, { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.primary, borderStyle: 'dashed' }]}
                    onPress={() => setShowAddCategory(true)}
                  >
                    <Ionicons name="add" size={16} color={colors.primary} style={{ marginRight: 4 }} />
                    <AppText style={{ color: colors.primary, fontWeight: '600' }}>Add New</AppText>
                  </TouchableOpacity>
                )}
              </ScrollView>
              {categoryError ? <AppText style={styles.fieldErrorText}>{categoryError}</AppText> : null}
            </View>

            {selectedCategory && (
              <View style={styles.inputWrapper}>
                <AppText style={styles.label}>Sub-Category *</AppText>
                <ScrollView keyboardShouldPersistTaps="handled" horizontal showsHorizontalScrollIndicator={false} style={styles.categoryScroll} contentContainerStyle={{ flexDirection: 'row', alignItems: 'center' }}>
                  {subCategories.map((sc) => {
                    const isSelected = subCategoryId === sc.id;
                    return (
                      <TouchableOpacity
                        key={sc.id}
                        style={[
                          styles.categoryChip,
                          {
                            backgroundColor: isSelected ? selectedCategory.color : colors.surface,
                            borderWidth: isSelected ? 0 : 1,
                            borderColor: colors.border,
                          }
                        ]}
                        onPress={() => { setSubCategoryId(sc.id); setSubCategoryError(''); }}
                      >
                        <AppText style={{ color: isSelected ? '#fff' : colors.text, fontWeight: '600' }}>{sc.name}</AppText>
                      </TouchableOpacity>
                    );
                  })}
                  <TouchableOpacity
                    style={[styles.categoryChip, { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.primary, borderStyle: 'dashed' }]}
                    onPress={() => {
                      setIsAddingSubCategory(prev => !prev);
                      setNewSubCategoryError('');
                    }}
                  >
                    <Ionicons name={isAddingSubCategory ? 'close' : 'add'} size={16} color={colors.primary} style={{ marginRight: 4 }} />
                    <AppText style={{ color: colors.primary, fontWeight: '600' }}>
                      {isAddingSubCategory ? 'Cancel' : 'Add New'}
                    </AppText>
                  </TouchableOpacity>
                </ScrollView>
                {isAddingSubCategory && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
                    <TextInput
                      style={[styles.input, { flex: 1, height: 44, marginRight: 8, backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
                      placeholder={`New ${selectedCategory.name} sub-category`}
                      placeholderTextColor={placeholderColor}
                      value={newSubCategoryName}
                      onChangeText={(text) => { setNewSubCategoryName(text); setNewSubCategoryError(''); }}
                      onSubmitEditing={handleQuickAddSubCategory}
                      returnKeyType="done"
                    />
                    <TouchableOpacity
                      style={{ height: 44, paddingHorizontal: 14, borderRadius: 12, backgroundColor: colors.primary, justifyContent: 'center', alignItems: 'center' }}
                      onPress={handleQuickAddSubCategory}
                    >
                      <AppText style={{ color: '#fff', fontWeight: 'bold' }}>Add</AppText>
                    </TouchableOpacity>
                  </View>
                )}
                {newSubCategoryError ? <AppText style={styles.fieldErrorText}>{newSubCategoryError}</AppText> : null}
                {subCategoryError ? <AppText style={styles.fieldErrorText}>{subCategoryError}</AppText> : null}
              </View>
            )}

            <View style={styles.inputWrapper}>
              <AppText style={styles.label}>Payment Mode</AppText>
              <ScrollView keyboardShouldPersistTaps="handled" horizontal showsHorizontalScrollIndicator={false} style={styles.categoryScroll} contentContainerStyle={{ flexDirection: 'row', alignItems: 'center' }}>
                {paymentModes.map((mode) => (
                  <TouchableOpacity
                    key={mode.id}
                    style={[
                      styles.categoryChip,
                      { backgroundColor: paymentModeId === mode.id ? mode.color : colors.surface }
                    ]}
                    onPress={() => { setPaymentModeId(mode.id); setPaymentModeError(''); }}
                  >
                    <Ionicons name={mode.icon as any} size={16} color={paymentModeId === mode.id ? '#fff' : mode.color} style={{ marginRight: 6 }} />
                    <AppText style={{ color: paymentModeId === mode.id ? '#fff' : colors.text, fontWeight: '600' }}>{mode.name}</AppText>
                  </TouchableOpacity>
                ))}
                {paymentModes.length === 0 && (
                  <TouchableOpacity
                    style={[styles.categoryChip, { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.primary, borderStyle: 'dashed' }]}
                    onPress={() => setShowAddPaymentMode(true)}
                  >
                    <Ionicons name="add" size={16} color={colors.primary} style={{ marginRight: 4 }} />
                    <AppText style={{ color: colors.primary, fontWeight: '600' }}>Add New</AppText>
                  </TouchableOpacity>
                )}
              </ScrollView>
              {paymentModeError ? <AppText style={styles.fieldErrorText}>{paymentModeError}</AppText> : null}
            </View>

            {showDatePicker && (
              <DateTimePicker
                value={date}
                mode="date"
                display="default"
                onChange={onChangeDate}
              />
            )}

            <TouchableOpacity style={[styles.saveButton, { backgroundColor: colors.primary }]} onPress={handleSave}>
              <AppText style={styles.saveButtonText}>
                {expenseToEdit ? 'Update Expense' : 'Save Expense'}
              </AppText>
            </TouchableOpacity>

            {expenseToEdit && (
              <TouchableOpacity style={styles.deleteButton} onPress={handleDelete}>
                <Ionicons name="trash-outline" size={20} color="#ff4444" style={{ marginRight: 8 }} />
                <AppText style={styles.deleteButtonText}>Delete Expense</AppText>
              </TouchableOpacity>
            )}
            </ScrollView>

          </KeyboardAvoidingView>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
    <AddCategoryModal visible={showAddCategory} onClose={() => setShowAddCategory(false)} />
    <AddPaymentModeModal visible={showAddPaymentMode} onClose={() => setShowAddPaymentMode(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    minHeight: 400,
    maxHeight: '90%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 10,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  title: {
    fontSize: 22,
    fontWeight: 'bold',
  },
  errorText: {
    color: '#ff4444',
    marginBottom: 16,
    textAlign: 'center',
    fontWeight: '600',
  },
  fieldErrorText: {
    color: '#ff4444',
    fontSize: 12,
    marginTop: 4,
    marginLeft: 4,
  },
  inputWrapper: {
    marginBottom: 20,
  },
  label: {
    fontSize: 14,
    color: '#888',
    marginBottom: 8,
    marginLeft: 4,
    fontWeight: '600',
  },
  input: {
    height: 52,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    fontSize: 16,
  },
  textArea: {
    height: 80,
    paddingTop: 12,
    paddingBottom: 12,
  },
  dateButton: {
    height: 52,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  categoryScroll: {
    paddingVertical: 4,
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    marginRight: 12,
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
  deleteButton: {
    height: 52,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 10,
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: '#ff4444',
    backgroundColor: 'transparent',
  },
  deleteButtonText: {
    color: '#ff4444',
    fontSize: 16,
    fontWeight: 'bold',
  },
});

