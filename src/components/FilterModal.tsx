import React from 'react';
import { useThemeColors } from '../hooks/useThemeColors';
import { View, StyleSheet, Modal, TouchableOpacity, ScrollView, StatusBar } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppText from '../components/AppText';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { useThemeContext } from '../context/ThemeContext';

interface FilterModalProps {
  visible: boolean;
  onClose: () => void;
  availableYears: number[];
  availableMonths: number[];
  availableCategories: { id: string; name: string }[];
  availableSubCategories?: { id: string; name: string; categoryId: string; categoryName?: string }[];
  availablePaymentModes: { id: string; name: string }[];

  selectedYears: number[];
  setSelectedYears: (val: number[]) => void;

  selectedMonths: number[];
  setSelectedMonths: (val: number[]) => void;

  selectedCategoryIds: string[];
  setSelectedCategoryIds: (val: string[]) => void;

  selectedSubCategoryIds?: string[];
  setSelectedSubCategoryIds?: (val: string[]) => void;

  selectedPaymentModeIds: string[];
  setSelectedPaymentModeIds: (val: string[]) => void;
  onClearAll?: () => void;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export default function FilterModal(props: FilterModalProps) {
  const colors = useThemeColors();
  const { isDarkTheme } = useThemeContext();

  const toggleYear = (y: number) => {
    if (props.selectedYears.includes(y)) {
      props.setSelectedYears(props.selectedYears.filter(year => year !== y));
    } else {
      props.setSelectedYears([...props.selectedYears, y]);
    }
  };

  const toggleMonth = (m: number) => {
    if (props.selectedMonths.includes(m)) {
      props.setSelectedMonths(props.selectedMonths.filter(month => month !== m));
    } else {
      props.setSelectedMonths([...props.selectedMonths, m]);
    }
  };

  const toggleCategory = (id: string) => {
    if (props.selectedCategoryIds.includes(id)) {
      const nextCatIds = props.selectedCategoryIds.filter(catId => catId !== id);
      props.setSelectedCategoryIds(nextCatIds);
      if (props.setSelectedSubCategoryIds && props.selectedSubCategoryIds && props.availableSubCategories && nextCatIds.length > 0) {
        const validSubIds = new Set(
          props.availableSubCategories
            .filter(sc => nextCatIds.includes(sc.categoryId))
            .map(sc => sc.id)
        );
        props.setSelectedSubCategoryIds(props.selectedSubCategoryIds.filter(scId => validSubIds.has(scId)));
      }
    } else {
      props.setSelectedCategoryIds([...props.selectedCategoryIds, id]);
    }
  };

  const toggleSubCategory = (id: string) => {
    if (!props.setSelectedSubCategoryIds) return;
    const current = props.selectedSubCategoryIds || [];
    if (current.includes(id)) {
      props.setSelectedSubCategoryIds(current.filter(scId => scId !== id));
    } else {
      props.setSelectedSubCategoryIds([...current, id]);
    }
  };

  const togglePaymentMode = (id: string) => {
    if (props.selectedPaymentModeIds.includes(id)) {
      props.setSelectedPaymentModeIds(props.selectedPaymentModeIds.filter(pmId => pmId !== id));
    } else {
      props.setSelectedPaymentModeIds([...props.selectedPaymentModeIds, id]);
    }
  };

  const handleClearAll = () => {
    props.setSelectedYears([]);
    props.setSelectedMonths([]);
    props.setSelectedCategoryIds([]);
    if (props.setSelectedSubCategoryIds) {
      props.setSelectedSubCategoryIds([]);
    }
    props.setSelectedPaymentModeIds([]);
    if (props.onClearAll) {
      props.onClearAll();
    }
  };

  const visibleSubCategories = (props.availableSubCategories || []).filter(sc =>
    props.selectedCategoryIds.length === 0 || props.selectedCategoryIds.includes(sc.categoryId)
  );

  const renderChip = (label: string, isSelected: boolean, onPress: () => void, chipKey?: string) => (
    <TouchableOpacity
      key={chipKey ?? label}
      style={[
        styles.chip,
        { backgroundColor: isSelected ? colors.primary : (colors.border) }
      ]}
      onPress={onPress}
    >
      <AppText style={[styles.chipText, { color: isSelected ? '#fff' : colors.text }]}>{label}</AppText>
    </TouchableOpacity>
  );

  return (
    <Modal visible={props.visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={props.onClose}>
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background, paddingTop: StatusBar.currentHeight }]}>
        <View style={[styles.header, { borderBottomColor: isDarkTheme ? '#333' : '#eee' }]}>
          <TouchableOpacity onPress={handleClearAll} style={styles.headerButton}>
            <AppText style={{ color: '#ff4444', fontSize: 16, fontWeight: 'bold' }}>Clear</AppText>
          </TouchableOpacity>
          <AppText style={[styles.headerTitle, { color: colors.text }]}>Filters</AppText>
          <TouchableOpacity onPress={props.onClose} style={styles.headerButton}>
            <AppText style={{ color: colors.primary, fontSize: 16, fontWeight: 'bold' }}>Done</AppText>
          </TouchableOpacity>
        </View>

        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scrollContent}>

          {/* Years */}
          {props.availableYears.length > 0 && (
            <View style={styles.section}>
              <AppText style={[styles.sectionTitle, { color: colors.text }]}>Year</AppText>
              <View style={styles.chipContainer}>
                {props.availableYears.map(y => renderChip(y.toString(), props.selectedYears.includes(y), () => toggleYear(y)))}
              </View>
            </View>
          )}

          {/* Months */}
          {props.availableMonths.length > 0 && (
            <View style={styles.section}>
              <AppText style={[styles.sectionTitle, { color: colors.text }]}>Month</AppText>
              <View style={styles.chipContainer}>
                {props.availableMonths.map(m => renderChip(MONTH_NAMES[m], props.selectedMonths.includes(m), () => toggleMonth(m)))}
              </View>
            </View>
          )}

          {/* Categories */}
          {props.availableCategories.length > 0 && (
            <View style={styles.section}>
              <AppText style={[styles.sectionTitle, { color: colors.text }]}>Category</AppText>
              <View style={styles.chipContainer}>
                {props.availableCategories.map(c => renderChip(c.name, props.selectedCategoryIds.includes(c.id), () => toggleCategory(c.id), c.id))}
              </View>
            </View>
          )}

          {/* Sub-Categories */}
          {props.setSelectedSubCategoryIds && visibleSubCategories.length > 0 && (
            <View style={styles.section}>
              <AppText style={[styles.sectionTitle, { color: colors.text }]}>Sub-Category</AppText>
              <View style={styles.chipContainer}>
                {visibleSubCategories.map(sc => {
                  const hasDuplicateName = visibleSubCategories.some(other => other.id !== sc.id && other.name.toLowerCase() === sc.name.toLowerCase());
                  const chipLabel = hasDuplicateName && sc.categoryName ? `${sc.name} (${sc.categoryName})` : sc.name;
                  return renderChip(
                    chipLabel,
                    (props.selectedSubCategoryIds || []).includes(sc.id),
                    () => toggleSubCategory(sc.id),
                    sc.id
                  );
                })}
              </View>
            </View>
          )}

          {/* Payment Modes */}
          {props.availablePaymentModes.length > 0 && (
            <View style={styles.section}>
              <AppText style={[styles.sectionTitle, { color: colors.text }]}>Payment Mode</AppText>
              <View style={styles.chipContainer}>
                {props.availablePaymentModes.map(p => renderChip(p.name, props.selectedPaymentModeIds.includes(p.id), () => togglePaymentMode(p.id), p.id))}
              </View>
            </View>
          )}

        </ScrollView>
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
    fontSize: 18,
    fontWeight: 'bold',
  },
  headerButton: {
    padding: 5,
  },
  scrollContent: {
    padding: 20,
  },
  section: {
    marginBottom: 30,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 12,
  },
  chipContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    marginRight: 10,
    marginBottom: 10,
  },
  chipText: {
    fontSize: 14,
    fontWeight: '600',
  },
});

