import React, { useState, useMemo } from 'react';
import { useThemeColors } from '../hooks/useThemeColors';
import { View, StyleSheet, ScrollView, Dimensions, TouchableOpacity, ActivityIndicator } from 'react-native';
import AppText from '../components/AppText';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { PieChart as GiftedPieChart } from 'react-native-gifted-charts';
import { Svg, G, Path, Defs, Mask, Rect, Circle, Text as SvgText } from 'react-native-svg';
import { useThemeContext } from '../context/ThemeContext';
import { useExpenseContext } from '../context/ExpenseContext';
import DateTimePicker from '@react-native-community/datetimepicker';
import FilterModal from '../components/FilterModal';
import { formatAmount } from '../utils/format';
import { generatePDF } from 'react-native-html-to-pdf';
import Share from 'react-native-share';
import RNFS from 'react-native-fs';
import SAF from 'react-native-saf-x';
import { generateAnalyticsPDFHTML } from '../utils/pdfGenerator';
import { parseISOYear, parseISOMonth } from '../utils/dateUtils';
import DownloadProgressModal from '../components/DownloadProgressModal';
const isExpoGo = false;


import notifee from '@notifee/react-native';
import { useAlert } from '../context/AlertContext';

const screenWidth = Dimensions.get('window').width;

const darkenColor = (color: string, amount: number) => {
  let hex = color.replace('#', '');
  if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
  if (hex.length !== 6) return color;
  let r = parseInt(hex.substring(0, 2), 16) - amount;
  let g = parseInt(hex.substring(2, 4), 16) - amount;
  let b = parseInt(hex.substring(4, 6), 16) - amount;
  r = Math.max(0, Math.min(255, r));
  g = Math.max(0, Math.min(255, g));
  b = Math.max(0, Math.min(255, b));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
};

type TimeFilter = 'This Month' | 'Last Month' | 'This Year' | 'All Time' | 'Custom';

export default function AnalyticsScreen() {
  const { showAlert } = useAlert();
  const colors = useThemeColors();
  const { isDarkTheme } = useThemeContext();
  const {
    expenses, categories, paymentModes, currency,
    analyticsChartType, chartStyle, downloadPathUri, isAmountsVisible
  } = useExpenseContext();

  const [isAmountsHidden, setIsAmountsHidden] = React.useState(!isAmountsVisible);
  React.useEffect(() => {
    setIsAmountsHidden(!isAmountsVisible);
  }, [isAmountsVisible]);
  const [activeFilter, setActiveFilter] = useState<TimeFilter>('This Month');
  const [isFilterModalVisible, setIsFilterModalVisible] = useState(false);
  const [selectedYears, setSelectedYears] = useState<number[]>([]);
  const [selectedMonths, setSelectedMonths] = useState<number[]>([]);
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [selectedSubCategoryIds, setSelectedSubCategoryIds] = useState<string[]>([]);
  const [selectedPaymentModeIds, setSelectedPaymentModeIds] = useState<string[]>([]);
  const [isDownloading, setIsDownloading] = useState(false);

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

  const filteredExpenses = useMemo(() => {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    return expenses.filter(exp => {
      const expYear = parseISOYear(exp.date);
      const expMonth = parseISOMonth(exp.date);

      if (activeFilter === 'This Month') {
        if (!(expMonth === currentMonth && expYear === currentYear)) return false;
      } else if (activeFilter === 'Last Month') {
        const lastMonthDate = new Date(currentYear, currentMonth - 1, 1);
        if (!(expMonth === lastMonthDate.getMonth() && expYear === lastMonthDate.getFullYear())) return false;
      } else if (activeFilter === 'This Year') {
        if (expYear !== currentYear) return false;
      } else if (activeFilter === 'Custom') {
        // Filter by Year
        if (selectedYears.length > 0 && !selectedYears.includes(expYear)) return false;
        // Filter by Month
        if (selectedMonths.length > 0 && !selectedMonths.includes(expMonth)) return false;
        // Filter by Category
        if (selectedCategoryIds.length > 0 && (!exp.categoryId || !selectedCategoryIds.includes(exp.categoryId))) return false;
        // Filter by Sub-Category
        if (selectedSubCategoryIds.length > 0 && (!exp.subCategoryId || !selectedSubCategoryIds.includes(exp.subCategoryId))) return false;
        // Filter by Payment Mode
        if (selectedPaymentModeIds.length > 0 && (!exp.paymentModeId || !selectedPaymentModeIds.includes(exp.paymentModeId))) return false;
      }
      return true;
    });
  }, [expenses, activeFilter, selectedYears, selectedMonths, selectedCategoryIds, selectedSubCategoryIds, selectedPaymentModeIds]);

  const totalSpent = useMemo(
    () => filteredExpenses.reduce((sum, exp) => sum + exp.amount, 0),
    [filteredExpenses]
  );

  // Data for Pie Chart (Categories)
  const { pieChartData, fullCategoryData } = useMemo(() => {
    const categoryMap = new Map(categories.map(c => [c.id, c]));
    const categoryTotals: Record<string, number> = {};
    let categoryTotalSum = 0;
    filteredExpenses.forEach(exp => {
      const catId = exp.categoryId || 'uncategorized';
      categoryTotals[catId] = (categoryTotals[catId] || 0) + exp.amount;
      categoryTotalSum += exp.amount;
    });

    const allData = Object.keys(categoryTotals).map(catId => {
      const cat = categoryMap.get(catId);
      const percentage = categoryTotalSum > 0 ? ((categoryTotals[catId] / categoryTotalSum) * 100).toFixed(2) + '%' : '0.00%';
      return {
        value: categoryTotals[catId],
        color: cat ? cat.color : '#888',
        text: percentage,
        name: cat ? cat.name : (catId === 'uncategorized' ? 'Uncategorized' : 'Other'),
        amount: categoryTotals[catId]
      };
    }).sort((a, b) => b.value - a.value);

    return { pieChartData: allData, fullCategoryData: allData };
  }, [filteredExpenses, categories]);

  // Data for Payment Modes
  const paymentModeData = useMemo(() => {
    const modeMap = new Map(paymentModes.map(m => [m.id, m]));
    const modeTotals: Record<string, number> = {};
    let modeTotalSum = 0;
    filteredExpenses.forEach(exp => {
      const modeId = exp.paymentModeId || 'unknown';
      modeTotals[modeId] = (modeTotals[modeId] || 0) + exp.amount;
      modeTotalSum += exp.amount;
    });

    return Object.keys(modeTotals).map(modeId => {
      const mode = modeMap.get(modeId);
      const percentage = modeTotalSum > 0 ? ((modeTotals[modeId] / modeTotalSum) * 100).toFixed(2) + '%' : '0.00%';
      return {
        value: modeTotals[modeId],
        name: mode ? mode.name : (modeId === 'unknown' ? 'Unknown' : 'Other'),
        amount: modeTotals[modeId],
        color: mode ? mode.color : '#888',
        text: percentage
      };
    }).sort((a, b) => b.amount - a.amount);
  }, [filteredExpenses, paymentModes]);

  const totalCategoryAmount = useMemo(() => {
    return fullCategoryData.reduce((sum, item) => sum + item.amount, 0);
  }, [fullCategoryData]);

  const totalPaymentModeAmount = useMemo(() => {
    return paymentModeData.reduce((sum, item) => sum + item.amount, 0);
  }, [paymentModeData]);

  // Insights
  const highestExpense = useMemo(() => {
    if (filteredExpenses.length === 0) return null;
    return filteredExpenses.reduce((prev, current) => (prev.amount > current.amount) ? prev : current);
  }, [filteredExpenses]);

  const mostUsedCategory = fullCategoryData.length > 0 ? fullCategoryData[0] : null;

  const handleDownloadPDF = async () => {
    try {
      setIsDownloading(true);
      const filterName = activeFilter === 'Custom' ? 'Custom Filter' : activeFilter;
      const html = generateAnalyticsPDFHTML(filterName, totalSpent, fullCategoryData, paymentModeData, currency, analyticsChartType, chartStyle);

      const options = {
        html,
        fileName: `Analytics_Report_${new Date().getTime()}`,
        directory: 'Documents',
        base64: true
      };

      const file = await generatePDF(options);

      if (!file.filePath || !file.base64) {
        throw new Error("Failed to generate PDF");
      }

      if (downloadPathUri) {
        const fileName = `Analytics_Report_${new Date().getTime()}.pdf`;
        const fileUri = await SAF.createFile(downloadPathUri + '%2F' + encodeURIComponent(fileName), {
          mimeType: 'application/pdf'
        });
        await SAF.writeFile(fileUri.uri, file.base64, { encoding: 'base64' });

        if (notifee) {
          await notifee.displayNotification({ title: "Download Complete", body: "Analytics report saved.", android: { channelId: 'daily_accounts', showTimestamp: true, smallIcon: 'ic_notification', largeIcon: 'ic_launcher', circularLargeIcon: true } });
        }
        showAlert('Success', 'PDF saved successfully.');
      } else {
        await Share.open({
          url: `file://${file.filePath}`,
          type: 'application/pdf',
          title: 'Share PDF'
        });
      }
    } catch (error) {
      if (notifee) {
        await notifee.displayNotification({ title: "Download Failed", body: `Failed to generate analytics report.`, android: { channelId: 'daily_accounts', showTimestamp: true, smallIcon: 'ic_notification', largeIcon: 'ic_launcher', circularLargeIcon: true } });
      }
      showAlert('Error', 'Failed to generate or save PDF report.' + error);
    } finally {
      setIsDownloading(false);
    }
  };

  const renderChart = (data: any[], chartId: string) => {
    const isDonut = analyticsChartType === 'Donut';
    const baseProps = {
      radius: 150,
      innerRadius: isDonut ? (chartStyle === '3D' ? 60 : 70) : 0,
      innerCircleColor: chartStyle === '3D' ? 'transparent' : colors.card,
      donut: isDonut,
      showText: false,
      semiCircle: chartStyle === 'Semi-Circle',
      strokeWidth: chartStyle === 'Spaced' ? 4 : 0,
      strokeColor: colors.card,
    };

    if (chartStyle === '3D') {
      const layers = 15;

      const total = data.reduce((sum, slice) => sum + slice.value, 0);
      let cumulativePercent = 0;
      const paths: { d: string, color: string }[] = [];

      data.forEach(slice => {
        const percent = total > 0 ? slice.value / total : 0;
        if (percent === 0) return;

        if (percent === 1) {
          paths.push({ d: `M 0 0 m -150, 0 a 150,150 0 1,0 300,0 a 150,150 0 1,0 -300,0`, color: slice.color });
          return;
        }

        const startX = 150 * Math.cos(2 * Math.PI * cumulativePercent);
        const startY = 150 * Math.sin(2 * Math.PI * cumulativePercent);
        cumulativePercent += percent;
        const endX = 150 * Math.cos(2 * Math.PI * cumulativePercent);
        const endY = 150 * Math.sin(2 * Math.PI * cumulativePercent);

        const largeArcFlag = percent > 0.5 ? 1 : 0;
        paths.push({ d: `M 0 0 L ${startX} ${startY} A 150 150 0 ${largeArcFlag} 1 ${endX} ${endY} Z`, color: slice.color });
      });

      return (
        <View style={{ alignItems: 'center', marginVertical: 0, height: 160, justifyContent: 'center', overflow: 'visible', marginTop: 20 }}>
          <View style={{ transform: [{ scaleY: 0.5 }] }}>
            <Svg width={300} height={400} viewBox="-150 -150 300 400">
              <Defs>
                <Mask id={`donut-mask-${chartId}`}>
                  <Rect x="-150" y="-150" width="300" height="400" fill="white" />
                  <Circle cx="0" cy="0" r="75" fill="black" />
                </Mask>
              </Defs>

              {Array.from({ length: layers }).map((_, i) => {
                const shiftY = i * 4;
                const isTop = i === 0;
                return (
                  <G key={i} y={shiftY}>
                    <G rotation="-90" mask={isDonut ? `url(#donut-mask-${chartId})` : undefined}>
                      {paths.map((p, j) => (
                        <Path key={j} d={p.d} fill={isTop ? p.color : darkenColor(p.color, 40)} />
                      ))}
                    </G>
                  </G>
                );
              }).reverse()}
            </Svg>
          </View>
        </View>
      );
    }

    return (
      <View style={{ alignItems: 'center', marginVertical: chartStyle === 'Semi-Circle' ? 10 : 30 }}>
        <GiftedPieChart
          {...baseProps}
          data={data}
          isThreeD={false}
        />
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <DownloadProgressModal visible={isDownloading} message="Generating analytics report…" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scrollContent}>

        {/* Filter Pills */}
        <ScrollView keyboardShouldPersistTaps="handled" horizontal showsHorizontalScrollIndicator={false} style={styles.filterContainer}>
          {(['This Month', 'Last Month', 'This Year', 'All Time'] as TimeFilter[]).map(filter => (
            <TouchableOpacity
              key={filter}
              style={[
                styles.filterPill,
                {
                  backgroundColor: activeFilter === filter ? colors.primary : (colors.border),
                  marginRight: 10
                }
              ]}
              onPress={() => setActiveFilter(filter)}
            >
              <AppText style={{ color: activeFilter === filter ? '#fff' : colors.text, fontWeight: '600' }}>{filter}</AppText>
            </TouchableOpacity>
          ))}

          {/* Custom Filter Button */}
          <TouchableOpacity
            style={[
              styles.filterPill,
              {
                backgroundColor: activeFilter === 'Custom' ? colors.primary : (colors.border),
                marginRight: 20,
                flexDirection: 'row',
                alignItems: 'center'
              }
            ]}
            onPress={() => {
              setActiveFilter('Custom');
              setIsFilterModalVisible(true);
            }}
          >
            <AppText style={{ color: activeFilter === 'Custom' ? '#fff' : colors.text, fontWeight: '600', marginRight: 4 }}>Custom</AppText>
            <Ionicons name="filter" size={16} color={activeFilter === 'Custom' ? '#fff' : colors.text} />
          </TouchableOpacity>
        </ScrollView>

        <View style={[styles.card, { backgroundColor: colors.card, shadowColor: colors.shadow }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <AppText style={styles.cardLabel}>Total Spent ({activeFilter === 'Custom' ? 'Filtered' : activeFilter})</AppText>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <TouchableOpacity onPress={() => setIsAmountsHidden(!isAmountsHidden)} style={{ padding: 4, marginRight: 12 }}>
                <Ionicons name={isAmountsHidden ? 'eye-off-outline' : 'eye-outline'} size={24} color={colors.primary} />
              </TouchableOpacity>
              <TouchableOpacity onPress={handleDownloadPDF} style={{ padding: 4 }} disabled={isDownloading}>
                {isDownloading ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <Ionicons name="download-outline" size={24} color={colors.primary} />
                )}
              </TouchableOpacity>
            </View>
          </View>
          <AppText style={[styles.totalSpent, { color: colors.text }]}>
            {isAmountsHidden ? '••••••' : `${currency}${formatAmount(totalSpent)}`}
          </AppText>
        </View>

        {filteredExpenses.length === 0 ? (
          <View style={styles.emptyState}>
            <AppText style={styles.emptyText}>No data for this period.</AppText>
          </View>
        ) : (
          <>


            {/* Category Breakdown */}
            <View style={[styles.card, { backgroundColor: colors.card, shadowColor: colors.shadow, overflow: 'visible' }]}>
              <AppText style={[styles.cardTitle, { color: colors.text }]}>Category Breakdown</AppText>

              {renderChart(pieChartData, 'category')}

              <View style={{ marginTop: 20 }}>
                {fullCategoryData.map((cat, index) => (
                  <View key={index} style={styles.paymentModeRow}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 8 }}>
                      <View style={[styles.colorDot, { backgroundColor: cat.color }]} />
                      <AppText style={{ color: colors.text, fontSize: 12, flexShrink: 1 }} numberOfLines={1}>{cat.name} ({cat.text})</AppText>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <AppText style={{ color: colors.text, fontWeight: 'bold', fontSize: 12 }}>
                        {isAmountsHidden ? '•••••' : `${currency}${formatAmount(cat.amount)}`}
                      </AppText>
                    </View>
                  </View>
                ))}

                {fullCategoryData.length > 0 && (
                  <View style={[styles.listTotalRow, { borderTopColor: colors.border }]}>
                    <AppText style={[styles.listTotalLabel, { color: colors.text }]}>
                      Total ({fullCategoryData.length})
                    </AppText>
                    <AppText style={[styles.listTotalAmount, { color: colors.primary }]}>
                      {isAmountsHidden ? '••••••' : `${currency}${formatAmount(totalCategoryAmount)}`}
                    </AppText>
                  </View>
                )}
              </View>
            </View>

            {/* Payment Modes */}
            <View style={[styles.card, { backgroundColor: colors.card, shadowColor: colors.shadow, marginBottom: 10 }]}>
              <AppText style={[styles.cardTitle, { color: colors.text }]}>Payment Modes</AppText>

              {renderChart(paymentModeData, 'payment')}

              <View style={{ marginTop: 20 }}>
                {paymentModeData.map((mode, index) => (
                  <View key={index} style={styles.paymentModeRow}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 8 }}>
                      <View style={[styles.colorDot, { backgroundColor: mode.color }]} />
                      <AppText style={{ color: colors.text, fontSize: 12, flexShrink: 1 }} numberOfLines={1}>{mode.name} ({mode.text})</AppText>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <AppText style={{ color: colors.text, fontWeight: 'bold', fontSize: 12 }}>
                        {isAmountsHidden ? '•••••' : `${currency}${formatAmount(mode.amount)}`}
                      </AppText>
                    </View>
                  </View>
                ))}

                {paymentModeData.length > 0 && (
                  <View style={[styles.listTotalRow, { borderTopColor: colors.border }]}>
                    <AppText style={[styles.listTotalLabel, { color: colors.text }]}>
                      Total ({paymentModeData.length})
                    </AppText>
                    <AppText style={[styles.listTotalAmount, { color: colors.primary }]}>
                      {isAmountsHidden ? '••••••' : `${currency}${formatAmount(totalPaymentModeAmount)}`}
                    </AppText>
                  </View>
                )}
              </View>
            </View>
          </>
        )}
      </ScrollView>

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
        onClearAll={() => setActiveFilter('This Month')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    padding: 20,
  },
  header: {
    marginBottom: 20,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
  },
  filterContainer: {
    flexDirection: 'row',
    marginBottom: 20,
  },
  filterPill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: {
    borderRadius: 20,
    padding: 20,
    marginBottom: 20,
    elevation: 8,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
  },
  cardLabel: {
    fontSize: 14,
    color: '#888',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 8,
  },
  totalSpent: {
    fontSize: 36,
    fontWeight: 'bold',
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 16,
  },
  listTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    paddingTop: 12,
    marginTop: 4,
  },
  listTotalLabel: {
    fontSize: 13,
    fontWeight: 'bold',
  },
  listTotalAmount: {
    fontSize: 13,
    fontWeight: 'bold',
  },
  emptyState: {
    padding: 40,
    alignItems: 'center',
  },
  emptyText: {
    color: '#888',
    fontSize: 16,
    fontStyle: 'italic',
  },
  highlightsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  highlightCard: {
    flex: 1,
    borderRadius: 20,
    padding: 16,
    marginHorizontal: 5,
    elevation: 4,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
  },
  highlightLabel: {
    fontSize: 12,
    color: '#888',
    marginBottom: 8,
  },
  highlightValue: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  highlightSub: {
    fontSize: 12,
    color: '#888',
  },
  paymentModeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  colorDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: 10,
  },
});



