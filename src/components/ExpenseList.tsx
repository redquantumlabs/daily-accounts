import React, { useState, useMemo, useRef, useCallback } from 'react';
import { useThemeColors } from '../hooks/useThemeColors';
import { View, StyleSheet, TouchableOpacity, TextInput, ActivityIndicator, Animated, Modal, TouchableWithoutFeedback } from 'react-native';
import Swipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import Reanimated, { SharedValue, useAnimatedStyle, interpolate, Extrapolation } from 'react-native-reanimated';
import DraggableFlatList, { ScaleDecorator, RenderItemParams } from 'react-native-draggable-flatlist';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppText from '../components/AppText';
import { useTheme, useNavigation } from '@react-navigation/native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { useThemeContext } from '../context/ThemeContext';
import { useExpenseContext, Expense } from '../context/ExpenseContext';
import AddExpenseModal from '../components/AddExpenseModal';
import FilterModal from '../components/FilterModal';
import EmptyState from '../components/EmptyState';
import { formatAmount } from '../utils/format';
import { generatePDF } from 'react-native-html-to-pdf';
import Share from 'react-native-share';
import RNFS from 'react-native-fs';
import SAF from 'react-native-saf-x';
import notifee from '@notifee/react-native';
import { generateDashboardPDFHTML } from '../utils/pdfGenerator';
import Svg, { Circle, Text as SvgText } from 'react-native-svg';
import { parseISOYear, parseISOMonth, getMonthYearString } from '../utils/dateUtils';
import { useAlert } from '../context/AlertContext';
import DownloadProgressModal from '../components/DownloadProgressModal';
import DeleteProgressModal from '../components/DeleteProgressModal';
import ThreeDotsLoader from '../components/ThreeDotsLoader';
const isExpoGo = false;


export type ListItem =
  | { type: 'header'; id: string; title: string; totalAmount?: number }
  | { type: 'expense'; id: string; expense: Expense };

interface ExpenseListProps {
  ListHeaderComponent?: React.ReactNode;
  hideTitle?: boolean;
  isExpensesScreen?: boolean;
  dateFilter?: string;
  monthFilter?: { month: number; year: number };
  forceHiddenState?: boolean;
}

const RightSwipeAction = ({ dragX, onPress, style }: { dragX: SharedValue<number>; onPress: () => void; style: any }) => {
  const animatedStyle = useAnimatedStyle(() => {
    const trans = interpolate(dragX.value, [-80, 0], [1, 0], Extrapolation.CLAMP);
    return {
      transform: [{ scale: trans }]
    };
  });
  return (
    <TouchableOpacity style={style} onPress={onPress}>
      <Reanimated.View style={animatedStyle}>
        <Ionicons name="trash" size={24} color="#fff" />
      </Reanimated.View>
    </TouchableOpacity>
  );
};

const LeftSwipeAction = ({ dragX, onPress, style }: { dragX: SharedValue<number>; onPress: () => void; style: any }) => {
  const animatedStyle = useAnimatedStyle(() => {
    const trans = interpolate(dragX.value, [0, 80], [0, 1], Extrapolation.CLAMP);
    return {
      transform: [{ scale: trans }]
    };
  });
  return (
    <TouchableOpacity style={style} onPress={onPress}>
      <Reanimated.View style={animatedStyle}>
        <Ionicons name="pencil" size={24} color="#fff" />
      </Reanimated.View>
    </TouchableOpacity>
  );
};

export default function ExpenseList({ ListHeaderComponent, hideTitle, isExpensesScreen, dateFilter, monthFilter, forceHiddenState }: ExpenseListProps) {
  const { showAlert } = useAlert();
  const colors = useThemeColors();
  const navigation = useNavigation<any>();
  const { isDarkTheme } = useThemeContext();
  const { getCurrentMonthTotal, getPreviousMonthTotal, expenses, categories, paymentModes, currency, monthlyBudget, yearlyBudget, bulkDeleteExpenses, showMonthlyBudget, showYearlyBudget, downloadPathUri, reorderExpensesByDate, isAmountsVisible, isLoading } = useExpenseContext();
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [selectedExpense, setSelectedExpense] = useState<Expense | null>(null);
  const [displayCount, setDisplayCount] = useState(10);
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedExpenseIds, setSelectedExpenseIds] = useState<string[]>([]);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [downloadMessage, setDownloadMessage] = useState('Preparing PDF reports…');
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteProgress, setDeleteProgress] = useState<number | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const draggedItemDateRef = useRef<string | null>(null);
  const [flatDataState, setFlatDataState] = useState<ListItem[]>([]);
  const [prevDerived, setPrevDerived] = useState<ListItem[] | null>(null);

  const [isListHidden, setIsListHidden] = useState(!isAmountsVisible);
  React.useEffect(() => {
    setIsListHidden(!isAmountsVisible);
  }, [isAmountsVisible]);
  const displayHidden = forceHiddenState !== undefined ? forceHiddenState : isListHidden;

  const [isMenuVisible, setIsMenuVisible] = useState(false);
  const [isReorderMode, setIsReorderMode] = useState(false);

  const multiExpenseDates = useMemo(() => {
    const counts: Record<string, number> = {};
    expenses.forEach(exp => {
      const d = new Date(exp.date).toDateString();
      counts[d] = (counts[d] || 0) + 1;
    });
    const multiDates = new Set<string>();
    Object.keys(counts).forEach(k => {
      if (counts[k] > 1) multiDates.add(k);
    });
    return multiDates;
  }, [expenses]);

  // Search and Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [isFilterModalVisible, setIsFilterModalVisible] = useState(false);
  const [selectedYears, setSelectedYears] = useState<number[]>([]);
  const [selectedMonths, setSelectedMonths] = useState<number[]>([]);
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [selectedSubCategoryIds, setSelectedSubCategoryIds] = useState<string[]>([]);
  const [selectedPaymentModeIds, setSelectedPaymentModeIds] = useState<string[]>([]);

  // Compute available filter options dynamically from expenses
  const availableYears = useMemo(() => {
    const years = new Set(expenses.map(e => parseISOYear(e.date)));
    return Array.from(years).sort((a, b) => b - a);
  }, [expenses]);

  const availableMonths = useMemo(() => {
    const months = new Set(expenses.map(e => parseISOMonth(e.date)));
    return Array.from(months).sort((a, b) => a - b);
  }, [expenses]);

  const availableCategories = useMemo(() => {
    const usedIds = new Set(expenses.map(e => e.categoryId).filter(Boolean));
    return categories.filter(c => usedIds.has(c.id));
  }, [expenses, categories]);

  const availableSubCategories = useMemo(() => {
    const usedIds = new Set(expenses.map(e => e.subCategoryId).filter(Boolean));
    const result: { id: string; name: string; categoryId: string; categoryName: string }[] = [];
    categories.forEach(cat => {
      (cat.subCategories || []).forEach(sc => {
        if (usedIds.has(sc.id)) {
          result.push({ id: sc.id, name: sc.name, categoryId: cat.id, categoryName: cat.name });
        }
      });
    });
    return result.sort((a, b) => a.name.localeCompare(b.name));
  }, [expenses, categories]);

  const availablePaymentModes = useMemo(() => {
    const usedIds = new Set(expenses.map(e => e.paymentModeId).filter(Boolean));
    return paymentModes.filter(p => usedIds.has(p.id));
  }, [expenses, paymentModes]);

  // Derived filtered expenses
  const filteredExpenses = useMemo(() => {
    return expenses.filter(exp => {
      // Filter by Search Query
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const cat = categories.find(c => c.id === exp.categoryId);
        const subCat = cat?.subCategories?.find(sc => sc.id === exp.subCategoryId);
        const pMode = paymentModes.find(m => m.id === exp.paymentModeId);

        const matchDesc = exp.description.toLowerCase().includes(query);
        const matchAmt = formatAmount(exp.amount).includes(query);
        const matchCat = cat && cat.name.toLowerCase().includes(query);
        const matchSubCat = subCat && subCat.name.toLowerCase().includes(query);
        const matchMode = pMode && pMode.name.toLowerCase().includes(query);
        const matchDate = new Date(exp.date).toLocaleDateString().toLowerCase().includes(query);

        if (!matchDesc && !matchAmt && !matchCat && !matchSubCat && !matchMode && !matchDate) {
          return false;
        }
      }

      // Filter by precise date if dateFilter is provided
      if (dateFilter) {
        const d = new Date(exp.date);
        const localDateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        if (localDateStr !== dateFilter) {
          return false;
        }
      }

      // Filter by precise month and year if monthFilter is provided
      if (monthFilter) {
        const d = new Date(exp.date);
        if (d.getMonth() !== monthFilter.month || d.getFullYear() !== monthFilter.year) {
          return false;
        }
      }

      // Filter by Year
      const expYear = parseISOYear(exp.date);
      if (selectedYears.length > 0 && !selectedYears.includes(expYear)) {
        return false;
      }

      // Filter by Month
      const expMonth = parseISOMonth(exp.date);
      if (selectedMonths.length > 0 && !selectedMonths.includes(expMonth)) {
        return false;
      }

      // Filter by Category
      if (selectedCategoryIds.length > 0 && (!exp.categoryId || !selectedCategoryIds.includes(exp.categoryId))) {
        return false;
      }

      // Filter by Sub-Category
      if (selectedSubCategoryIds.length > 0 && (!exp.subCategoryId || !selectedSubCategoryIds.includes(exp.subCategoryId))) {
        return false;
      }

      // Filter by Payment Mode
      if (selectedPaymentModeIds.length > 0 && (!exp.paymentModeId || !selectedPaymentModeIds.includes(exp.paymentModeId))) {
        return false;
      }

      return true;
    }).sort((a, b) => a.date < b.date ? 1 : (a.date > b.date ? -1 : 0));
  }, [expenses, searchQuery, selectedYears, selectedMonths, selectedCategoryIds, selectedSubCategoryIds, selectedPaymentModeIds, categories, paymentModes, dateFilter, monthFilter]);

  const total = getCurrentMonthTotal();
  const prevTotal = getPreviousMonthTotal();
  const currentMonthName = new Date().toLocaleString('default', { month: 'long', year: 'numeric' });

  const currentYear = new Date().getFullYear();
  const currentYearTotal = expenses
    .filter(exp => parseISOYear(exp.date) === currentYear)
    .reduce((sum, exp) => sum + exp.amount, 0);

  // Calculate percentage diff
  let diffPercent = null;
  let diffColor = colors.text;
  let diffPrefix = '';

  if (prevTotal > 0) {
    const diff = ((prevTotal - total) / prevTotal) * 100;
    diffPercent = Math.abs(diff).toFixed(1);
    if (diff > 0) {
      // Saved money
      diffColor = '#00C851'; // Green
      diffPrefix = '+';
    } else if (diff < 0) {
      // Spent more
      diffColor = '#ff4444'; // Red
      diffPrefix = '-';
    } else {
      diffColor = '#888';
      diffPrefix = '';
    }
  }

  const handleOpenAddModal = () => {
    setSelectedExpense(null);
    setIsModalVisible(true);
  };

  const handleEditExpense = (expense: Expense) => {
    setSelectedExpense(expense);
    setIsModalVisible(true);
  };

  const handleRowPress = (exp: Expense) => {
    if (isSelectMode) {
      if (selectedExpenseIds.includes(exp.id)) {
        setSelectedExpenseIds(selectedExpenseIds.filter(id => id !== exp.id));
      } else {
        setSelectedExpenseIds([...selectedExpenseIds, exp.id]);
      }
    } else {
      handleEditExpense(exp);
    }
  };

  const handleSelectAll = () => {
    const currentlyDisplayedIds = filteredExpenses.slice(0, displayCount).map(e => e.id);
    if (selectedExpenseIds.length === currentlyDisplayedIds.length && currentlyDisplayedIds.length > 0) {
      setSelectedExpenseIds([]);
    } else {
      setSelectedExpenseIds(currentlyDisplayedIds);
    }
  };

  const executeDeleteWithProgress = async (ids: string[]) => {
    try {
      setIsDeleting(true);
      setDeleteProgress(0);

      const total = ids.length;
      const steps = Math.min(Math.max(total, 1), 20);
      const batchSize = Math.max(1, Math.ceil(total / steps));
      let completed = 0;

      for (let i = 0; i < total; i += batchSize) {
        completed = Math.min(completed + batchSize, total);
        setDeleteProgress(Math.round((completed / total) * 100));
        await new Promise(resolve => setTimeout(resolve, 25));
      }

      await bulkDeleteExpenses(ids);
      setDeleteProgress(100);
      await new Promise(resolve => setTimeout(resolve, 150));
    } catch (e: any) {
      showAlert('Error', 'Failed to delete expenses: ' + (e?.message || e));
    } finally {
      setIsDeleting(false);
      setDeleteProgress(null);
    }
  };

  const handleDeleteSelected = () => {
    if (selectedExpenseIds.length === 0) return;
    showAlert(
      "Delete Expenses",
      `Are you sure you want to delete ${selectedExpenseIds.length} selected expenses?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            const idsToDelete = [...selectedExpenseIds];
            setIsSelectMode(false);
            setSelectedExpenseIds([]);
            await executeDeleteWithProgress(idsToDelete);
          }
        }
      ]
    );
  };

  const isFiltered = Boolean(
    searchQuery ||
    selectedYears.length > 0 ||
    selectedMonths.length > 0 ||
    selectedCategoryIds.length > 0 ||
    selectedSubCategoryIds.length > 0 ||
    selectedPaymentModeIds.length > 0 ||
    dateFilter ||
    monthFilter
  );
  const targetExpenses = isFiltered ? filteredExpenses : expenses;

  const handleDeleteAll = () => {
    if (targetExpenses.length === 0) {
      showAlert('No Expenses', 'There are no expenses to delete.');
      return;
    }

    const message = isFiltered
      ? `Are you sure you want to delete all ${targetExpenses.length} filtered expenses? This action cannot be undone.`
      : `Are you sure you want to delete all ${targetExpenses.length} expenses? This action cannot be undone.`;

    showAlert(
      "Delete All Expenses",
      message,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete All",
          style: "destructive",
          onPress: async () => {
            const idsToDelete = targetExpenses.map(e => e.id);
            setIsSelectMode(false);
            setSelectedExpenseIds([]);
            await executeDeleteWithProgress(idsToDelete);
          }
        }
      ]
    );
  };

  const handleDownloadPDF = async () => {
    const generateWithTimeout = (options: any, timeoutMs = 30000) =>
      Promise.race([
        generatePDF(options),
        new Promise<any>((_, reject) =>
          setTimeout(() => reject(new Error('PDF generation timed out')), timeoutMs)
        ),
      ]);

    const generatePdfSafely = async (options: any) => {
      try {
        return await generateWithTimeout(options);
      } catch (err: any) {
        const msg = String(err?.message || err || '');
        if (err?.code === 'CONVERSION_IN_PROGRESS' || msg.toLowerCase().includes('in progress')) {
          await new Promise<void>(resolve => setTimeout(() => resolve(), 800));
          return await generateWithTimeout(options);
        }
        throw err;
      }
    };

    try {
      const uniqueYears = Array.from(new Set(filteredExpenses.map((exp: any) => parseISOYear(exp.date)))).sort((a: any, b: any) => (b as number) - (a as number));

      if (uniqueYears.length === 0) {
        showAlert('No Expenses', 'There are no expenses to download.');
        return;
      }

      setIsDownloading(true);
      setDownloadProgress(0);
      setDownloadMessage('Preparing expense reports…');

      const totalYears = uniqueYears.length;
      let completedYears = 0;

      for (const year of uniqueYears) {
        const fileName = `Account - ${year}`;
        const basePercent = (completedYears / totalYears) * 100;
        const stepWeight = 100 / totalYears;

        setDownloadProgress(Math.round(basePercent + stepWeight * 0.1));
        setDownloadMessage(`Generating ${fileName}…`);

        const yearExpenses = filteredExpenses.filter((exp: any) => parseISOYear(exp.date) === year);
        const html = generateDashboardPDFHTML(yearExpenses, categories, paymentModes, currency);

        const options = {
          html,
          fileName: fileName + `_${Date.now()}`, // temp internal name
          directory: 'Documents',
          base64: true,
        };

        if (completedYears > 0) {
          await new Promise<void>(resolve => setTimeout(() => resolve(), 500));
        }

        const file = await generatePdfSafely(options);

        if (!file?.filePath || !file?.base64) {
          completedYears++;
          setDownloadProgress(Math.round((completedYears / totalYears) * 100));
          continue;
        }

        setDownloadProgress(Math.round(basePercent + stepWeight * 0.7));
        setDownloadMessage(`Saving ${fileName}…`);

        if (downloadPathUri) {
          const fullFileName = `${fileName}.pdf`;
          const fileUriString = downloadPathUri + '%2F' + encodeURIComponent(fullFileName);

          const fileExists = await SAF.exists(fileUriString);
          if (fileExists) {
            await SAF.unlink(fileUriString);
          }

          const fileUri = await SAF.createFile(downloadPathUri + '%2F' + encodeURIComponent(fullFileName), {
            mimeType: 'application/pdf'
          });
          await SAF.writeFile(fileUri.uri, file.base64, { encoding: 'base64' });
        } else {
          // Fallback if SAF download path isn't set
          const shareOptions = {
            title: 'Share Expense Report',
            url: `file://${file.filePath}`,
            type: 'application/pdf',
          };
          await Share.open(shareOptions);
        }

        completedYears++;
        setDownloadProgress(Math.round((completedYears / totalYears) * 100));
      }

      setDownloadProgress(100);
      setDownloadMessage('Completed!');

      if (downloadPathUri && notifee) {
        await notifee.displayNotification({ title: "Download Complete", body: "Expense reports saved.", android: { channelId: 'daily_accounts', showTimestamp: true, smallIcon: 'ic_notification', largeIcon: 'ic_launcher', circularLargeIcon: true } });
        showAlert('Success', 'PDFs saved successfully.');
      }
    } catch (error) {
      if (notifee) {
        await notifee.displayNotification({ title: "Download Failed", body: `Failed to generate expense report.`, android: { channelId: 'daily_accounts', showTimestamp: true, smallIcon: 'ic_notification', largeIcon: 'ic_launcher', circularLargeIcon: true } });
      }
      showAlert('Error', 'Failed to generate or save PDF report. ' + error);
    } finally {
      setIsDownloading(false);
      setDownloadProgress(null);
      setDownloadMessage('Preparing PDF reports…');
    }
  };

  const derivedFlatData = useMemo(() => {
    const visibleExpenses = filteredExpenses.slice(0, displayCount);
    const data: ListItem[] = [];
    let lastGroupTitle = '';

    const monthTotals: Record<string, number> = {};
    filteredExpenses.forEach(exp => {
      const monthYear = getMonthYearString(exp.date);
      monthTotals[monthYear] = (monthTotals[monthYear] || 0) + exp.amount;
    });

    visibleExpenses.forEach(exp => {
      const monthYear = getMonthYearString(exp.date);
      if (monthYear !== lastGroupTitle && !dateFilter && !monthFilter) {
        data.push({ type: 'header', id: `header-${monthYear}`, title: monthYear, totalAmount: monthTotals[monthYear] });
        lastGroupTitle = monthYear;
      }
      data.push({ type: 'expense', id: exp.id, expense: exp });
    });
    return data;
  }, [filteredExpenses, displayCount, dateFilter, monthFilter]);

  if (derivedFlatData !== prevDerived) {
    setPrevDerived(derivedFlatData);
    setFlatDataState(derivedFlatData);
  }

  const handleDragEnd = async ({ data, from, to }: { data: ListItem[], from: number, to: number }) => {
    const draggedDate = draggedItemDateRef.current;
    if (!draggedDate) return;

    if (from !== to) {
      let crossedDifferentDate = false;
      const minIdx = Math.min(from, to);
      const maxIdx = Math.max(from, to);

      for (let i = minIdx; i <= maxIdx; i++) {
        if (i === to) continue;
        const item = data[i];
        if (item.type === 'header') {
          crossedDifferentDate = true;
          break;
        } else if (item.type === 'expense') {
          if (new Date(item.expense.date).toDateString() !== draggedDate) {
            crossedDifferentDate = true;
            break;
          }
        }
      }

      if (crossedDifferentDate) {
        // Temporarily accept the invalid data so the list internal state syncs up
        setFlatDataState(data);
        showAlert(
          "Invalid Move",
          "You can only reorder transactions within the same date.",
          [
            {
              text: "OK",
              onPress: () => {
                setFlatDataState([...derivedFlatData]); // Revert UI
                draggedItemDateRef.current = null;
              }
            }
          ]
        );
        return;
      }
    }

    setFlatDataState(data);
    const reorderedDayExpenses = data
      .filter(item => item.type === 'expense' && new Date((item as any).expense.date).toDateString() === draggedDate)
      .map(item => (item as any).expense as Expense);
    await reorderExpensesByDate(draggedDate, reorderedDayExpenses);
    draggedItemDateRef.current = null;
  };

  const renderItem = useCallback(({ item, drag, isActive }: RenderItemParams<ListItem>) => {
    if (item.type === 'header') {
      return (
        <View style={styles.monthHeaderContainer}>
          <AppText style={[styles.monthHeader, { color: colors.text }]}>{item.title}</AppText>
          {item.totalAmount !== undefined && (
            <AppText style={[styles.monthHeaderTotal, { color: '#ff4444' }]}>
              {displayHidden ? '••••••' : `-${currency}${formatAmount(item.totalAmount)}`}
            </AppText>
          )}
        </View>
      );
    }

    const exp = item.expense;
    const category = categories.find(c => c.id === exp.categoryId);
    const subCategory = category?.subCategories?.find(sc => sc.id === exp.subCategoryId);
    const paymentMode = paymentModes.find(m => m.id === exp.paymentModeId);

    const renderRightActions = (_progress: SharedValue<number>, dragX: SharedValue<number>) => (
      <RightSwipeAction
        dragX={dragX}
        style={[styles.swipeAction, { backgroundColor: '#ff4444', marginLeft: 10 }]}
        onPress={() => {
          showAlert(
            "Delete Expense",
            "Are you sure you want to delete this expense?",
            [
              { text: "Cancel", style: "cancel" },
              {
                text: "Delete",
                style: "destructive",
                onPress: () => bulkDeleteExpenses([exp.id])
              }
            ]
          );
        }}
      />
    );

    const renderLeftActions = (_progress: SharedValue<number>, dragX: SharedValue<number>) => (
      <LeftSwipeAction
        dragX={dragX}
        style={[styles.swipeAction, { backgroundColor: colors.primary, marginRight: 10 }]}
        onPress={() => handleEditExpense(exp)}
      />
    );

    return (
      <ScaleDecorator>
        <Swipeable
          renderRightActions={renderRightActions}
          renderLeftActions={renderLeftActions}
          enabled={!(isSelectMode || isReorderMode)}
        >
          <TouchableOpacity
            style={[styles.expenseRow, { backgroundColor: isActive ? colors.surface : colors.card, elevation: isActive ? 10 : 0 }]}
            onPress={() => handleRowPress(exp)}
            onLongPress={() => {
              if (isSelectMode || isReorderMode) return;
              setIsSelectMode(true);
              setSelectedExpenseIds([exp.id]);

            }}
            disabled={isActive}
            activeOpacity={0.8}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
              {isReorderMode && multiExpenseDates.has(new Date(exp.date).toDateString()) && (
                <TouchableOpacity onPressIn={() => {
                  draggedItemDateRef.current = new Date(exp.date).toDateString();
                  drag();
                }} style={{ marginRight: 12 }}>
                  <Ionicons name="reorder-two" size={24} color={colors.textMuted} />
                </TouchableOpacity>
              )}
              {isSelectMode && (
                <View style={[styles.checkbox, { borderColor: colors.primary, backgroundColor: selectedExpenseIds.includes(exp.id) ? colors.primary : 'transparent' }]}>
                  {selectedExpenseIds.includes(exp.id) && <Ionicons name="checkmark" size={16} color="#fff" />}
                </View>
              )}
              {category ? (
                <View style={[styles.expenseIcon, { backgroundColor: category.color }]}>
                  <Ionicons name={category.icon as any} size={20} color="#fff" />
                </View>
              ) : (
                <View style={[styles.expenseIcon, { backgroundColor: isDarkTheme ? '#333' : '#eee' }]}>
                  <Ionicons name="cash-outline" size={20} color={colors.text} />
                </View>
              )}
              <View style={{ flex: 1, paddingRight: 10 }}>
                <AppText style={[styles.expenseDesc, { color: colors.text }]} numberOfLines={1}>{exp.description}</AppText>
                {(subCategory || paymentMode) && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                    {subCategory && (
                      <View
                        style={{
                          paddingHorizontal: 6,
                          paddingVertical: 1,
                          borderRadius: 5,
                          backgroundColor: category?.color ? `${category.color}1F` : colors.surface,
                          flexShrink: 1,
                        }}
                      >
                        <AppText
                          style={{
                            fontSize: 10,
                            fontWeight: '600',
                            color: category?.color || colors.textMuted,
                          }}
                          numberOfLines={1}
                        >
                          {subCategory.name}
                        </AppText>
                      </View>
                    )}
                    {paymentMode && (
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          paddingHorizontal: 6,
                          paddingVertical: 1,
                          borderRadius: 5,
                          backgroundColor: paymentMode.color ? `${paymentMode.color}1F` : colors.surface,
                          flexShrink: 1,
                        }}
                      >
                        <Ionicons name={paymentMode.icon as any} size={10} color={paymentMode.color} style={{ marginRight: 3 }} />
                        <AppText
                          style={{
                            fontSize: 10,
                            fontWeight: '600',
                            color: paymentMode.color,
                            flexShrink: 1,
                          }}
                          numberOfLines={1}
                        >
                          {paymentMode.name}
                        </AppText>
                      </View>
                    )}
                  </View>
                )}
              </View>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <AppText style={[styles.expenseAmount, { color: '#ff4444' }]}>
                {displayHidden ? '••••••' : `-${currency}${formatAmount(exp.amount)}`}
              </AppText>
              <AppText style={[styles.expenseDate, { fontSize: 11, marginTop: 3 }]}>
                {new Date(exp.date).toLocaleDateString()}
              </AppText>
            </View>
          </TouchableOpacity>
        </Swipeable>
      </ScaleDecorator>
    );
  }, [categories, paymentModes, colors, isDarkTheme, isSelectMode, isReorderMode, multiExpenseDates, displayHidden, selectedExpenseIds, currency, bulkDeleteExpenses]);

  const actionBars = (
    <>
      {(!dateFilter && !monthFilter && expenses.length > 0) ? (
        <View style={styles.searchFilterContainer}>
          <View style={[styles.searchBar, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Ionicons name="search" size={20} color={colors.textMuted} style={styles.searchIcon} />
            <TextInput
              style={[styles.searchInput, { color: colors.text }]}
              placeholder="Search..."
              placeholderTextColor={colors.textMuted}
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <Ionicons name="close-circle" size={20} color={colors.textMuted} />
              </TouchableOpacity>
            )}
          </View>
          {isExpensesScreen && (
            <>
              <TouchableOpacity
                style={[styles.filterButton, { backgroundColor: colors.surface, borderColor: colors.border }]}
                onPress={() => setIsFilterModalVisible(true)}
              >
                <Ionicons
                  name="options-outline"
                  size={22}
                  color={(selectedYears.length > 0 || selectedMonths.length > 0 || selectedCategoryIds.length > 0 || selectedSubCategoryIds.length > 0 || selectedPaymentModeIds.length > 0) ? colors.primary : colors.text}
                />
                {(selectedYears.length > 0 || selectedMonths.length > 0 || selectedCategoryIds.length > 0 || selectedSubCategoryIds.length > 0 || selectedPaymentModeIds.length > 0) && (
                  <View style={[styles.filterBadge, { backgroundColor: colors.primary }]} />
                )}
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.filterButton, { backgroundColor: colors.surface, borderColor: colors.border, marginLeft: 10 }]}
                onPress={() => setIsListHidden(!isListHidden)}
              >
                <Ionicons
                  name={isListHidden ? "eye-off-outline" : "eye-outline"}
                  size={22}
                  color={colors.text}
                />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.filterButton, { backgroundColor: colors.surface, borderColor: colors.border, marginLeft: 10 }]}
                onPress={() => setIsMenuVisible(true)}
              >
                <Ionicons
                  name="ellipsis-vertical"
                  size={22}
                  color={colors.text}
                />
              </TouchableOpacity>
            </>
          )}
        </View>
      ) : null}

      {/* ACTION BAR FOR SELECTION */}
      {isSelectMode && expenses.length > 0 && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, paddingHorizontal: 4 }}>
          {/* Left Side: Select All */}
          <TouchableOpacity onPress={handleSelectAll} style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Ionicons
              name={selectedExpenseIds.length === filteredExpenses.slice(0, displayCount).length && filteredExpenses.length > 0 ? "checkmark-circle" : "ellipse-outline"}
              size={22}
              color={colors.primary}
            />
            <AppText style={{ marginLeft: 8, color: colors.primary, fontWeight: '600' }}>Select All</AppText>
          </TouchableOpacity>

          {/* Right Side: Actions */}
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <TouchableOpacity onPress={() => { setIsSelectMode(false); setSelectedExpenseIds([]); }} style={{ marginRight: 16 }}>
              <AppText style={{ color: colors.textMuted, fontWeight: '500' }}>Cancel</AppText>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleDeleteSelected}
              disabled={selectedExpenseIds.length === 0}
              style={{ opacity: selectedExpenseIds.length === 0 ? 0.5 : 1 }}
            >
              <AppText style={{ color: '#ff4444', fontWeight: '600' }}>Delete ({selectedExpenseIds.length})</AppText>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* ACTION BAR FOR REORDER */}
      {isReorderMode && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: 16, paddingHorizontal: 4 }}>
          <TouchableOpacity onPress={() => setIsReorderMode(false)} style={{ backgroundColor: colors.primary, paddingHorizontal: 24, paddingVertical: 10, borderRadius: 20 }}>
            <AppText style={{ color: '#FFF', fontWeight: 'bold' }}>Done Reordering</AppText>
          </TouchableOpacity>
        </View>
      )}
    </>
  );

  const listHeader = (
    <>
      {ListHeaderComponent}

      {!isExpensesScreen && (
        <View style={styles.sectionHeader}>
          {!hideTitle && <AppText style={[styles.sectionTitle, { color: colors.text }]}>Recent Activity</AppText>}
          {expenses.length > 0 && (
            <TouchableOpacity onPress={() => navigation.navigate('Expenses')}>
              <AppText style={{ color: colors.primary, fontWeight: '600' }}>See All</AppText>
            </TouchableOpacity>
          )}
        </View>
      )}

      {!isExpensesScreen && actionBars}
    </>
  );

  const listFooter = (
    <>
      {filteredExpenses.length > displayCount && (
        <TouchableOpacity
          style={[styles.loadMoreButton, { backgroundColor: isDarkTheme ? '#2a2a2a' : '#f0f0f0' }]}
          onPress={() => {
            if (isLoadingMore) return;
            setIsLoadingMore(true);
            setTimeout(() => {
              setDisplayCount(prev => prev + 20);
              setIsLoadingMore(false);
            }, 500);
          }}
        >
          {isLoadingMore ? (
            <ThreeDotsLoader color={colors.primary} />
          ) : (
            <>
              <AppText style={[styles.loadMoreText, { color: colors.primary }]}>Load More</AppText>
              <Ionicons name="chevron-down" size={16} color={colors.primary} />
            </>
          )}
        </TouchableOpacity>
      )}
    </>
  );

  const listEmpty = isLoading ? (
    <View style={{ padding: 40, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator size="large" color={colors.primary} />
    </View>
  ) : (
    <EmptyState
      icon={expenses.length === 0 ? "wallet-outline" : "search-outline"}
      title={expenses.length === 0 ? "No Expenses Yet" : "No Results"}
      message={expenses.length === 0 ? "Start tracking your spending by adding your first expense." : "We couldn't find any expenses matching your search or filters."}
      actionLabel={expenses.length === 0 ? "Add Expense" : undefined}
      onAction={expenses.length === 0 ? handleOpenAddModal : undefined}
    />
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <DownloadProgressModal
        visible={isDownloading}
        message={downloadMessage}
        progress={downloadProgress}
      />
      {isExpensesScreen && (
        <View style={{ paddingHorizontal: 20, paddingTop: 20, zIndex: 10 }}>
          {actionBars}
        </View>
      )}
      <DraggableFlatList
        data={flatDataState}
        onDragEnd={handleDragEnd}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        ListHeaderComponent={listHeader}
        ListFooterComponent={listFooter}
        ListEmptyComponent={listEmpty}
        contentContainerStyle={[styles.scrollContent, isExpensesScreen && { paddingTop: 0 }]}
        activationDistance={20}
      />

      {/* Floating Action Button */}
      {(!dateFilter && !monthFilter) ? (
        <TouchableOpacity
          style={[styles.fab, { backgroundColor: colors.primary, shadowColor: colors.primary }]}
          onPress={handleOpenAddModal}
        >
          <Ionicons name="add" size={32} color="#fff" />
        </TouchableOpacity>
      ) : null}

      <AddExpenseModal
        visible={isModalVisible}
        onClose={() => setIsModalVisible(false)}
        expenseToEdit={selectedExpense}
      />

      <FilterModal
        visible={isFilterModalVisible}
        onClose={() => setIsFilterModalVisible(false)}
        availableYears={availableYears}
        availableMonths={availableMonths}
        availableCategories={availableCategories}
        availableSubCategories={availableSubCategories}
        availablePaymentModes={availablePaymentModes}
        selectedYears={selectedYears}
        setSelectedYears={setSelectedYears}
        selectedMonths={selectedMonths}
        setSelectedMonths={setSelectedMonths}
        selectedCategoryIds={selectedCategoryIds}
        setSelectedCategoryIds={setSelectedCategoryIds}
        selectedSubCategoryIds={selectedSubCategoryIds}
        setSelectedSubCategoryIds={setSelectedSubCategoryIds}
        selectedPaymentModeIds={selectedPaymentModeIds}
        setSelectedPaymentModeIds={setSelectedPaymentModeIds}
      />

      <Modal
        visible={isMenuVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setIsMenuVisible(false)}
      >
        <TouchableWithoutFeedback onPress={() => setIsMenuVisible(false)}>
          <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.1)' }}>
            <TouchableWithoutFeedback>
              <View style={{ position: 'absolute', top: 100, right: 20, backgroundColor: colors.surface, borderRadius: 8, elevation: 5, padding: 8, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 3.84, minWidth: 150 }}>
                <TouchableOpacity style={{ padding: 12, flexDirection: 'row', alignItems: 'center' }} onPress={() => { setIsSelectMode(true); setIsMenuVisible(false); }}>
                  <Ionicons name="checkmark-circle-outline" size={20} color={colors.text} style={{ marginRight: 8 }} />
                  <AppText style={{ color: colors.text, fontSize: 16 }}>Select</AppText>
                </TouchableOpacity>
                <View style={{ height: 1, backgroundColor: colors.border }} />
                <TouchableOpacity style={{ padding: 12, flexDirection: 'row', alignItems: 'center' }} onPress={() => { setIsReorderMode(true); setIsMenuVisible(false); }}>
                  <Ionicons name="reorder-two-outline" size={20} color={colors.text} style={{ marginRight: 8 }} />
                  <AppText style={{ color: colors.text, fontSize: 16 }}>Reorder</AppText>
                </TouchableOpacity>
                <View style={{ height: 1, backgroundColor: colors.border }} />
                <TouchableOpacity style={{ padding: 12, flexDirection: 'row', alignItems: 'center' }} onPress={() => { setIsMenuVisible(false); handleDownloadPDF(); }} disabled={isDownloading}>
                  {isDownloading ? (
                    <ActivityIndicator size="small" color={colors.primary} style={{ marginRight: 8 }} />
                  ) : (
                    <Ionicons name="download-outline" size={20} color={colors.text} style={{ marginRight: 8 }} />
                  )}
                  <AppText style={{ color: colors.text, fontSize: 16 }}>Download</AppText>
                </TouchableOpacity>
                <View style={{ height: 1, backgroundColor: colors.border }} />
                <TouchableOpacity
                  style={{ padding: 12, flexDirection: 'row', alignItems: 'center', opacity: targetExpenses.length === 0 ? 0.5 : 1 }}
                  onPress={() => { setIsMenuVisible(false); handleDeleteAll(); }}
                  disabled={targetExpenses.length === 0}
                >
                  <Ionicons name="trash-outline" size={20} color="#ff4444" style={{ marginRight: 8 }} />
                  <AppText style={{ color: '#ff4444', fontSize: 16 }}>Delete All</AppText>
                </TouchableOpacity>
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
      <DeleteProgressModal visible={isDeleting} progress={deleteProgress} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 100, // padding for FAB
  },
  card: {
    borderRadius: 20,
    padding: 24,
    marginBottom: 30,
    elevation: 8,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
    marginBottom: 8,
  },
  diffBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  diffText: {
    fontSize: 12,
    fontWeight: 'bold',
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: 'bold',
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginTop: 15,
  },
  summaryItem: {
    flex: 1,
  },
  summaryDivider: {
    width: 1,
    height: '70%',
    alignSelf: 'center',
    marginHorizontal: 15,
  },
  summaryLabel: {
    fontSize: 12,
    color: '#888',
    textTransform: 'uppercase',
    letterSpacing: 1,
    fontWeight: '600',
    marginBottom: 6,
  },
  summaryAmount: {
    fontSize: 28,
    fontWeight: 'bold',
  },
  budgetSubtext: {
    fontSize: 13,
    color: '#888',
    marginTop: 4,
  },
  progressSection: {
    width: '100%',
    marginTop: 20,
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  progressLabel: {
    fontSize: 12,
    color: '#888',
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  progressPercent: {
    fontSize: 12,
    color: '#888',
    fontWeight: 'bold',
  },
  progressBarContainer: {
    width: '100%',
    height: 8,
    backgroundColor: '#e0e0e0',
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressBar: {
    height: '100%',
    borderRadius: 4,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
  },
  searchFilterContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  searchBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
    marginRight: 10,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    height: '100%',
    fontSize: 16,
  },
  filterButton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  bulkActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    paddingHorizontal: 8,
  },
  emptyState: {
    padding: 20,
    alignItems: 'center',
  },
  emptyStateText: {
    fontSize: 16,
    color: '#888',
    fontStyle: 'italic',
  },
  monthHeaderContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 16,
    marginBottom: 8,
    marginLeft: 4,
    marginRight: 4,
  },
  monthHeader: {
    fontSize: 15,
    fontWeight: 'bold',
    opacity: 0.8,
  },
  monthHeaderTotal: {
    fontSize: 15,
    fontWeight: 'bold',
  },
  expenseRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderRadius: 12,
    marginBottom: 12,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    marginRight: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  expenseIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  expenseDesc: {
    fontSize: 16,
    fontWeight: '600',
  },
  expenseDate: {
    fontSize: 12,
    color: '#888',
  },
  dotSeparator: {
    fontSize: 12,
    color: '#888',
    marginHorizontal: 4,
  },
  paymentModeText: {
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 1,
  },
  expenseAmount: {
    fontSize: 16,
    fontWeight: 'bold',
  },
  loadMoreButton: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    marginTop: 8,
    marginBottom: 12,
  },
  loadMoreText: {
    fontSize: 14,
    fontWeight: 'bold',
    marginRight: 4,
  },
  fab: {
    position: 'absolute',
    right: 24,
    bottom: 24,
    width: 64,
    height: 64,
    borderRadius: 32,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 8,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  swipeAction: {
    justifyContent: 'center',
    alignItems: 'center',
    width: 80,
    borderRadius: 12,
    marginBottom: 12,
  },
});





