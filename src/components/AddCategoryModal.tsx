import React, { useState } from 'react';
import { useThemeColors } from '../hooks/useThemeColors';
import { View, TextInput, TouchableOpacity, StyleSheet, Modal, KeyboardAvoidingView, TouchableWithoutFeedback, Keyboard, ScrollView } from 'react-native';
import AppText from '../components/AppText';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemeContext } from '../context/ThemeContext';
import { useExpenseContext, Category, SubCategory } from '../context/ExpenseContext';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { PRESET_COLORS, PRESET_ICONS } from '../constants/presets';
import ColorPickerModal from './ColorPickerModal';
import IconPickerModal from './IconPickerModal';
import { useAlert } from '../context/AlertContext';

interface AddCategoryModalProps {
  visible: boolean;
  onClose: () => void;
  categoryToEdit?: Category | null;
}

export default function AddCategoryModal({ visible, onClose, categoryToEdit }: AddCategoryModalProps) {
  const { showAlert } = useAlert();
  const colors = useThemeColors();
  const { isDarkTheme } = useThemeContext();
  const { categories, addCategory, updateCategory, deleteCategory } = useExpenseContext();
  const insets = useSafeAreaInsets();

  const [name, setName] = useState('');
  const [icon, setIcon] = useState('');
  const [color, setColor] = useState('');
  const [subCategories, setSubCategories] = useState<SubCategory[]>([]);
  const [subCategoryInput, setSubCategoryInput] = useState('');
  const [subCategoryError, setSubCategoryError] = useState('');
  const [editingSubCategoryId, setEditingSubCategoryId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [colorPickerVisible, setColorPickerVisible] = useState(false);
  const [iconPickerVisible, setIconPickerVisible] = useState(false);

  React.useEffect(() => {
    if (visible) {
      if (categoryToEdit) {
        setName(categoryToEdit.name);
        setIcon(categoryToEdit.icon);
        setColor(categoryToEdit.color);
        setSubCategories(categoryToEdit.subCategories ? [...categoryToEdit.subCategories] : []);
      } else {
        setName('');
        setIcon('');
        setColor('');
        setSubCategories([]);
      }
      setSubCategoryInput('');
      setSubCategoryError('');
      setEditingSubCategoryId(null);
      setError('');
    }
  }, [visible, categoryToEdit]);

  const handleAddOrUpdateSubCategory = () => {
    const trimmed = subCategoryInput.trim();
    if (!trimmed) {
      setSubCategoryError('Please enter a sub-category name.');
      return;
    }

    if (editingSubCategoryId) {
      const exists = subCategories.some(
        sc => sc.id !== editingSubCategoryId && sc.name.toLowerCase() === trimmed.toLowerCase()
      );
      if (exists) {
        setSubCategoryError('A sub-category with this name already exists.');
        return;
      }
      setSubCategories(prev =>
        prev
          .map(sc => (sc.id === editingSubCategoryId ? { ...sc, name: trimmed } : sc))
          .sort((a, b) => a.name.localeCompare(b.name))
      );
      setEditingSubCategoryId(null);
      setSubCategoryInput('');
      setSubCategoryError('');
      return;
    }

    const exists = subCategories.some(sc => sc.name.toLowerCase() === trimmed.toLowerCase());
    if (exists) {
      setSubCategoryError('Sub-category already added.');
      return;
    }
    const newSub: SubCategory = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed,
    };
    setSubCategories(prev => [...prev, newSub].sort((a, b) => a.name.localeCompare(b.name)));
    setSubCategoryInput('');
    setSubCategoryError('');
  };

  const handleEditSubCategory = (sc: SubCategory) => {
    setEditingSubCategoryId(sc.id);
    setSubCategoryInput(sc.name);
    setSubCategoryError('');
  };

  const handleCancelEditSubCategory = () => {
    setEditingSubCategoryId(null);
    setSubCategoryInput('');
    setSubCategoryError('');
  };

  const handleRemoveSubCategory = (id: string) => {
    if (editingSubCategoryId === id) {
      handleCancelEditSubCategory();
    }
    setSubCategories(prev => prev.filter(sc => sc.id !== id));
  };

  const placeholderColor = colors.textMuted;

  const handleSave = async () => {
    setError('');

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Please enter a category name.');
      return;
    }

    const nameExists = categories.some(
      (c) => c.name.toLowerCase() === trimmedName.toLowerCase() && c.id !== categoryToEdit?.id
    );

    if (nameExists) {
      setError('A category with this name already exists.');
      return;
    }

    let finalIcon = icon;
    let finalColor = color;

    if (!finalIcon) {
      finalIcon = PRESET_ICONS[Math.floor(Math.random() * PRESET_ICONS.length)];
    }
    if (!finalColor) {
      finalColor = PRESET_COLORS[Math.floor(Math.random() * PRESET_COLORS.length)];
    }

    try {
      let finalSubCategories = subCategories;
      const pendingSub = subCategoryInput.trim();
      if (editingSubCategoryId && pendingSub) {
        const duplicate = finalSubCategories.some(
          sc => sc.id !== editingSubCategoryId && sc.name.toLowerCase() === pendingSub.toLowerCase()
        );
        if (!duplicate) {
          finalSubCategories = finalSubCategories.map(sc =>
            sc.id === editingSubCategoryId ? { ...sc, name: pendingSub } : sc
          );
        }
      } else if (pendingSub && !finalSubCategories.some(sc => sc.name.toLowerCase() === pendingSub.toLowerCase())) {
        finalSubCategories = [
          ...finalSubCategories,
          { id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, name: pendingSub },
        ];
      }

      if (categoryToEdit) {
        await updateCategory(categoryToEdit.id, name, finalIcon, finalColor, finalSubCategories);
      } else {
        await addCategory(name, finalIcon, finalColor, finalSubCategories);
      }
      onClose();
    } catch (e: any) {
      setError(e.message || 'Failed to save category.');
    }
  };

  const handleDelete = () => {
    if (categoryToEdit) {
      showAlert(
        "Delete Category",
        "Are you sure you want to delete this category? This action cannot be undone.",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Delete",
            style: "destructive",
            onPress: async () => {
              try {
                await deleteCategory(categoryToEdit.id);
                onClose();
              } catch (e: any) {
                setError(e.message || 'Failed to delete category.');
              }
            }
          }
        ]
      );
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
        <View style={styles.modalOverlay}>
          <KeyboardAvoidingView
            style={[styles.modalContent, { backgroundColor: colors.background, paddingBottom: Math.max(24, insets.bottom + 16) }]}
          >
            <View style={styles.header}>
              <AppText style={[styles.title, { color: colors.text }]}>
                {categoryToEdit ? 'Edit Category' : 'Add Category'}
              </AppText>
              <TouchableOpacity onPress={onClose}>
                <Ionicons name="close" size={24} color={colors.text} />
              </TouchableOpacity>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 20 }}>
              {error ? <AppText style={styles.errorText}>{error}</AppText> : null}

              <View style={styles.inputWrapper}>
                <AppText style={styles.label}>Category Name</AppText>
                <TextInput
                  style={[styles.input, { backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
                  placeholder="Category Name"
                  placeholderTextColor={placeholderColor}
                  value={name}
                  onChangeText={(text) => { setName(text); setError(''); }}
                />
              </View>

              <View style={styles.inputWrapper}>
                <AppText style={styles.label}>Select Color</AppText>
                <TouchableOpacity
                  style={[styles.pickerButton, { borderColor: colors.border, backgroundColor: colors.surface }]}
                  onPress={() => setColorPickerVisible(true)}
                >
                  {color ? (
                    <View style={[styles.colorSwatchSmall, { backgroundColor: color, borderWidth: color === '#ffffff' ? 1 : 0, borderColor: '#ddd' }]} />
                  ) : (
                    <View style={[styles.colorSwatchSmall, { backgroundColor: '#888' }]} />
                  )}
                  <AppText style={[styles.pickerButtonText, { color: colors.text }]}>
                    {color ? color.toUpperCase() : 'Random Color (Default)'}
                  </AppText>
                  <Ionicons name="chevron-forward" size={20} color={colors.text} />
                </TouchableOpacity>
              </View>

              <View style={styles.inputWrapper}>
                <AppText style={styles.label}>Select Icon</AppText>
                <TouchableOpacity
                  style={[styles.pickerButton, { borderColor: colors.border, backgroundColor: colors.surface }]}
                  onPress={() => setIconPickerVisible(true)}
                >
                  {icon ? (
                    <View style={[styles.iconSwatchSmall, { backgroundColor: colors.primary }]}>
                      <Ionicons name={icon as any} size={18} color="#fff" />
                    </View>
                  ) : (
                    <View style={[styles.iconSwatchSmall, { backgroundColor: '#888' }]}>
                      <Ionicons name="help" size={18} color="#fff" />
                    </View>
                  )}
                  <AppText style={[styles.pickerButtonText, { color: colors.text }]}>
                    {icon ? icon : 'Random Icon (Default)'}
                  </AppText>
                  <Ionicons name="chevron-forward" size={20} color={colors.text} />
                </TouchableOpacity>
              </View>

              <View style={styles.inputWrapper}>
                <AppText style={styles.label}>
                  {editingSubCategoryId ? 'Edit Sub-Category' : 'Sub-Categories (Tap to edit)'}
                </AppText>
                <View style={styles.subCatInputRow}>
                  <TextInput
                    style={[styles.input, styles.subCatInput, { backgroundColor: colors.surface, color: colors.text, borderColor: editingSubCategoryId ? colors.primary : colors.border }]}
                    placeholder={editingSubCategoryId ? 'Update sub-category name' : 'Add sub-category (e.g. Groceries)'}
                    placeholderTextColor={placeholderColor}
                    value={subCategoryInput}
                    onChangeText={(text) => { setSubCategoryInput(text); setSubCategoryError(''); }}
                    onSubmitEditing={handleAddOrUpdateSubCategory}
                    returnKeyType="done"
                  />
                  <TouchableOpacity
                    style={[styles.addSubCatBtn, { backgroundColor: colors.primary }]}
                    onPress={handleAddOrUpdateSubCategory}
                  >
                    <Ionicons name={editingSubCategoryId ? 'checkmark' : 'add'} size={24} color="#fff" />
                  </TouchableOpacity>
                  {editingSubCategoryId && (
                    <TouchableOpacity
                      style={[styles.addSubCatBtn, { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, marginLeft: 8 }]}
                      onPress={handleCancelEditSubCategory}
                    >
                      <Ionicons name="close" size={22} color={colors.text} />
                    </TouchableOpacity>
                  )}
                </View>
                {subCategoryError ? <AppText style={styles.subCatErrorText}>{subCategoryError}</AppText> : null}
                {subCategories.length > 0 ? (
                  <View style={styles.subCatChipsContainer}>
                    {subCategories.map((sc) => {
                      const isEditing = editingSubCategoryId === sc.id;
                      return (
                        <View
                          key={sc.id}
                          style={[
                            styles.subCatChip,
                            {
                              backgroundColor: isEditing ? `${colors.primary}1F` : colors.surface,
                              borderColor: isEditing ? colors.primary : colors.border,
                            },
                          ]}
                        >
                          <TouchableOpacity
                            style={{ flexDirection: 'row', alignItems: 'center' }}
                            onPress={() => handleEditSubCategory(sc)}
                            hitSlop={{ top: 4, bottom: 4, left: 4, right: 2 }}
                          >
                            <AppText style={[styles.subCatChipText, { color: isEditing ? colors.primary : colors.text }]}>
                              {sc.name}
                            </AppText>
                            <Ionicons
                              name="pencil-outline"
                              size={12}
                              color={isEditing ? colors.primary : colors.textMuted}
                              style={{ marginLeft: 5 }}
                            />
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() => handleRemoveSubCategory(sc.id)}
                            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                            style={{ marginLeft: 6 }}
                          >
                            <Ionicons name="close-circle" size={16} color={colors.textMuted} />
                          </TouchableOpacity>
                        </View>
                      );
                    })}
                  </View>
                ) : (
                  <AppText style={[styles.subCatHint, { color: colors.textMuted }]}>
                    No sub-categories yet. Adding expenses requires selecting a sub-category.
                  </AppText>
                )}
              </View>

              <TouchableOpacity style={[styles.saveButton, { backgroundColor: colors.primary }]} onPress={handleSave}>
                <AppText style={styles.saveButtonText}>
                  {categoryToEdit ? 'Update Category' : 'Save Category'}
                </AppText>
              </TouchableOpacity>

              {categoryToEdit && (
                <TouchableOpacity style={styles.deleteButton} onPress={handleDelete}>
                  <Ionicons name="trash-outline" size={20} color="#ff4444" style={{ marginRight: 8 }} />
                  <AppText style={styles.deleteButtonText}>Delete Category</AppText>
                </TouchableOpacity>
              )}
            </ScrollView>

          </KeyboardAvoidingView>
        </View>
      </TouchableWithoutFeedback>

      <ColorPickerModal
        visible={colorPickerVisible}
        onClose={() => setColorPickerVisible(false)}
        color={color}
        onSelect={setColor}
      />

      <IconPickerModal
        visible={iconPickerVisible}
        onClose={() => setIconPickerVisible(false)}
        icon={icon}
        onSelect={setIcon}
      />
    </Modal>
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
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 10,
    maxHeight: '90%',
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
  pickerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    height: 56,
  },
  pickerButtonText: {
    flex: 1,
    fontSize: 16,
    marginLeft: 12,
  },
  colorSwatchSmall: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  iconSwatchSmall: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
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
  subCatInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  subCatInput: {
    flex: 1,
    marginRight: 10,
  },
  addSubCatBtn: {
    width: 52,
    height: 52,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  subCatErrorText: {
    color: '#ff4444',
    fontSize: 12,
    marginTop: 6,
    marginLeft: 4,
  },
  subCatChipsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 12,
    gap: 8,
  },
  subCatChip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  subCatChipText: {
    fontSize: 13,
    fontWeight: '500',
  },
  subCatHint: {
    fontSize: 12,
    marginTop: 8,
    marginLeft: 4,
    fontStyle: 'italic',
  },
});

