import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { useThemeColors } from '../hooks/useThemeColors';
import { View, StyleSheet, TouchableOpacity, TextInput, ActivityIndicator, Animated, Modal, TouchableWithoutFeedback } from 'react-native';
import Swipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import Reanimated, { SharedValue, useAnimatedStyle, interpolate, Extrapolation } from 'react-native-reanimated';
import DraggableFlatList, { ScaleDecorator, RenderItemParams } from 'react-native-draggable-flatlist';
import AppText from '../components/AppText';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { useThemeContext } from '../context/ThemeContext';
import { useTransactionContext, AccountTransaction } from '../context/TransactionContext';
import { useExpenseContext } from '../context/ExpenseContext';
import { formatAmount } from '../utils/format';
import AddTransactionModal from '../components/AddTransactionModal';
import AccountFilterModal from '../components/AccountFilterModal';
import EmptyState from '../components/EmptyState';
import { generatePDF } from 'react-native-html-to-pdf';
import Share from 'react-native-share';
import RNFS from 'react-native-fs';
import SAF from 'react-native-saf-x';
import notifee from '@notifee/react-native';
import { generateAccountTransactionsPDFHTML } from '../utils/pdfGenerator';
import { useAlert } from '../context/AlertContext';
import DownloadProgressModal from '../components/DownloadProgressModal';
import DeleteProgressModal from '../components/DeleteProgressModal';
import ThreeDotsLoader from '../components/ThreeDotsLoader';

interface TransactionListItemProps {
  tx: AccountTransaction;
  drag: () => void;
  isActive: boolean;
  isSelected: boolean;
  isSelectMode: boolean;
  isReorderMode: boolean;
  multiTxDates: Set<string>;
  colors: any;
  currency: string;
  accountFilter?: string;
  handleRowPress: (tx: AccountTransaction) => void;
  handleRowLongPress: (tx: AccountTransaction) => void;
  draggedItemDateRef: React.MutableRefObject<string | null>;
  onDelete: (id: string) => void;
  isAmountsVisible: boolean;
  showAlert: any;
}

const RightSwipeAction = ({ dragX, tx, onDelete, showAlert }: { dragX: SharedValue<number>, tx: AccountTransaction, onDelete: (id: string) => void, showAlert: any }) => {
  const rStyle = useAnimatedStyle(() => {
    const scale = interpolate(dragX.value, [-80, 0], [1, 0], Extrapolation.CLAMP);
    return { transform: [{ scale }] };
  });

  return (
    <TouchableOpacity
      style={[styles.swipeAction, { backgroundColor: '#ff4444', marginLeft: 10 }]}
      onPress={() => {
        showAlert(
          "Delete Transaction",
          "Are you sure you want to delete this transaction?",
          [
            { text: "Cancel", style: "cancel" },
            { text: "Delete", style: "destructive", onPress: () => onDelete(tx.id) }
          ]
        );
      }}
    >
      <Reanimated.View style={rStyle}>
        <Ionicons name="trash" size={24} color="#fff" />
      </Reanimated.View>
    </TouchableOpacity>
  );
};

const LeftSwipeAction = ({ dragX, tx, handleRowPress, colors }: { dragX: SharedValue<number>, tx: AccountTransaction, handleRowPress: (tx: AccountTransaction) => void, colors: any }) => {
  const rStyle = useAnimatedStyle(() => {
    const scale = interpolate(dragX.value, [0, 80], [0, 1], Extrapolation.CLAMP);
    return { transform: [{ scale }] };
  });

  return (
    <TouchableOpacity
      style={[styles.swipeAction, { backgroundColor: colors.primary, marginRight: 10 }]}
      onPress={() => handleRowPress(tx)}
    >
      <Reanimated.View style={rStyle}>
        <Ionicons name="pencil" size={24} color="#fff" />
      </Reanimated.View>
    </TouchableOpacity>
  );
};

const TransactionListItem = React.memo(({
  tx,
  drag,
  isActive,
  isSelected,
  isSelectMode,
  isReorderMode,
  multiTxDates,
  colors,
  currency,
  accountFilter,
  handleRowPress,
  handleRowLongPress,
  draggedItemDateRef,
  onDelete,
  isAmountsVisible,
  showAlert,
}: TransactionListItemProps) => {
  const isCredit = tx.type === 'Credit';

  const renderRightActions = (progress: SharedValue<number>, dragX: SharedValue<number>) => {
    return <RightSwipeAction dragX={dragX} tx={tx} onDelete={onDelete} showAlert={showAlert} />;
  };

  const renderLeftActions = (progress: SharedValue<number>, dragX: SharedValue<number>) => {
    return <LeftSwipeAction dragX={dragX} tx={tx} handleRowPress={handleRowPress} colors={colors} />;
  };
  return (
    <ScaleDecorator>
      <Swipeable
        renderRightActions={renderRightActions}
        renderLeftActions={renderLeftActions}
        enabled={!(isSelectMode || isReorderMode)}
      >
        <TouchableOpacity
          style={[styles.expenseRow, { backgroundColor: isSelected ? colors.surface : colors.card, elevation: isSelected ? 4 : (isActive ? 8 : 0) }]}
          onPress={() => handleRowPress(tx)}
          onLongPress={() => {
            if (isSelectMode || isReorderMode) return;
            handleRowLongPress(tx);
          }}
          disabled={isActive}
          activeOpacity={0.8}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
            {isReorderMode && multiTxDates.has(new Date(tx.date).toDateString()) && (
              <TouchableOpacity
                onPressIn={() => {
                  draggedItemDateRef.current = new Date(tx.date).toDateString();
                  drag();
                }}
                style={{ marginRight: 12 }}
              >
                <Ionicons name="reorder-two" size={24} color={colors.textMuted} />
              </TouchableOpacity>
            )}
            {isSelectMode && (
              <View style={[styles.checkbox, { borderColor: colors.primary, backgroundColor: isSelected ? colors.primary : 'transparent' }]}>
                {isSelected && <Ionicons name="checkmark" size={16} color="#fff" />}
              </View>
            )}
            <View style={[styles.expenseIcon, { backgroundColor: isCredit ? '#00C851' : '#ff4444' }]}>
              <Ionicons name={isCredit ? "arrow-down" : "arrow-up"} size={20} color="#fff" />
            </View>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <AppText style={[styles.expenseDesc, { color: colors.text }]} numberOfLines={1}>{tx.description}</AppText>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
                <AppText style={styles.expenseDate}>{new Date(tx.date).toLocaleDateString()}</AppText>
                {!accountFilter && (
                  <>
                    <AppText style={styles.dotSeparator}>•</AppText>
                    <AppText style={[styles.accountText, { color: colors.primary }]} numberOfLines={1}>{tx.account}</AppText>
                  </>
                )}
              </View>
            </View>
          </View>
          <AppText style={[styles.expenseAmount, { color: isCredit ? '#00C851' : '#ff4444' }]}>
            {!isAmountsVisible ? '••••••' : `${isCredit ? '+' : '-'}${currency}${formatAmount(tx.amount)}`}
          </AppText>
        </TouchableOpacity>
      </Swipeable>
    </ScaleDecorator>
  );
}, (prevProps, nextProps) => {
  return (
    prevProps.tx === nextProps.tx &&
    prevProps.isActive === nextProps.isActive &&
    prevProps.isSelected === nextProps.isSelected &&
    prevProps.isSelectMode === nextProps.isSelectMode &&
    prevProps.isReorderMode === nextProps.isReorderMode &&
    prevProps.currency === nextProps.currency &&
    prevProps.accountFilter === nextProps.accountFilter &&
    prevProps.isAmountsVisible === nextProps.isAmountsVisible &&
    prevProps.multiTxDates === nextProps.multiTxDates &&
    prevProps.colors === nextProps.colors
  );
});

interface AccountTransactionListProps {
  accountFilter?: string;
}

export default function AccountTransactionList({ accountFilter }: AccountTransactionListProps) {
  const { showAlert } = useAlert();
  const colors = useThemeColors();
  const { isDarkTheme } = useThemeContext();
  const { transactions, deleteTransaction, bulkDeleteTransactions, reorderTransactionsByDate, isLoading } = useTransactionContext();
  const { currency, downloadPathUri, isAmountsVisible } = useExpenseContext();

  const [selectedTransaction, setSelectedTransaction] = useState<AccountTransaction | null>(null);
  const [isModalVisible, setIsModalVisible] = useState(false);

  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isMenuVisible, setIsMenuVisible] = useState(false);
  const [isReorderMode, setIsReorderMode] = useState(false);
  const [isListHidden, setIsListHidden] = useState(!isAmountsVisible);
  useEffect(() => {
    setIsListHidden(!isAmountsVisible);
  }, [isAmountsVisible]);

  // Search and Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [isFilterModalVisible, setIsFilterModalVisible] = useState(false);
  const [selectedYears, setSelectedYears] = useState<number[]>([]);
  const [selectedMonths, setSelectedMonths] = useState<number[]>([]);
  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [downloadMessage, setDownloadMessage] = useState('Generating account PDF report…');
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteProgress, setDeleteProgress] = useState<number | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [displayCount, setDisplayCount] = useState(50);

  const [flatDataState, setFlatDataState] = useState<AccountTransaction[]>([]);
  const [prevFiltered, setPrevFiltered] = useState<AccountTransaction[] | null>(null);
  const draggedItemDateRef = React.useRef<string | null>(null);

  // Compute available filter options
  const baseTransactions = useMemo(() => {
    if (!accountFilter) return transactions;
    return transactions.filter(t => t.account === accountFilter);
  }, [transactions, accountFilter]);

  const multiTxDates = useMemo(() => {
    const counts: Record<string, number> = {};
    baseTransactions.forEach(t => {
      const d = new Date(t.date).toDateString();
      counts[d] = (counts[d] || 0) + 1;
    });
    const multiDates = new Set<string>();
    Object.keys(counts).forEach(k => {
      if (counts[k] > 1) multiDates.add(k);
    });
    return multiDates;
  }, [baseTransactions]);

  const availableYears = useMemo(() => {
    const years = new Set(baseTransactions.map(e => new Date(e.date).getFullYear()));
    return Array.from(years).sort((a, b) => b - a);
  }, [baseTransactions]);

  const availableMonths = useMemo(() => {
    const months = new Set(baseTransactions.map(e => new Date(e.date).getMonth()));
    return Array.from(months).sort((a, b) => a - b);
  }, [baseTransactions]);

  const filteredTransactions = useMemo(() => {
    return baseTransactions.filter(tx => {
      // Filter by Search Query
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const matchDesc = tx.description.toLowerCase().includes(query);
        const matchAmt = formatAmount(tx.amount).includes(query);
        const matchDate = new Date(tx.date).toLocaleDateString().toLowerCase().includes(query);

        if (!matchDesc && !matchAmt && !matchDate) {
          return false;
        }
      }

      // Filter by Year
      const txYear = new Date(tx.date).getFullYear();
      if (selectedYears.length > 0 && !selectedYears.includes(txYear)) {
        return false;
      }

      // Filter by Month
      const txMonth = new Date(tx.date).getMonth();
      if (selectedMonths.length > 0 && !selectedMonths.includes(txMonth)) {
        return false;
      }

      // Filter by Type
      if (selectedTypes.length > 0 && !selectedTypes.includes(tx.type)) {
        return false;
      }

      return true;
    }).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [baseTransactions, searchQuery, selectedYears, selectedMonths, selectedTypes]);

  const derivedFiltered = useMemo(() => filteredTransactions.slice(0, displayCount), [filteredTransactions, displayCount]);

  if (derivedFiltered !== prevFiltered) {
    setPrevFiltered(derivedFiltered);
    setFlatDataState(derivedFiltered);
  }

  const handleDragEnd = async ({ data, from, to }: { data: AccountTransaction[], from: number, to: number }) => {
    const draggedDate = draggedItemDateRef.current;
    if (!draggedDate) return;

    if (from !== to) {
      let crossedDifferentDate = false;
      const minIdx = Math.min(from, to);
      const maxIdx = Math.max(from, to);

      for (let i = minIdx; i <= maxIdx; i++) {
        if (i === to) continue;
        const item = data[i];
        if (new Date(item.date).toDateString() !== draggedDate) {
          crossedDifferentDate = true;
          break;
        }
      }

      if (crossedDifferentDate) {
        setFlatDataState(data);
        showAlert(
          "Invalid Move",
          "You can only reorder transactions within the same date.",
          [
            {
              text: "OK",
              onPress: () => {
                setFlatDataState([...derivedFiltered]);
                draggedItemDateRef.current = null;
              }
            }
          ]
        );
        return;
      }
    }

    setFlatDataState(data);
    const reorderedDayTransactions = data.filter(item => new Date(item.date).toDateString() === draggedDate);
    await reorderTransactionsByDate(draggedDate, reorderedDayTransactions);
    draggedItemDateRef.current = null;
  };

  const isSelectModeRef = useRef(isSelectMode);
  useEffect(() => { isSelectModeRef.current = isSelectMode; }, [isSelectMode]);

  const handleRowPress = useCallback((tx: AccountTransaction) => {
    if (isSelectModeRef.current) {
      setSelectedIds(prev => prev.includes(tx.id) ? prev.filter(id => id !== tx.id) : [...prev, tx.id]);
    } else {
      setSelectedTransaction(tx);
      setIsModalVisible(true);
    }
  }, []);

  const handleRowLongPress = useCallback((tx: AccountTransaction) => {
    if (isSelectModeRef.current || isReorderMode) return;
    setIsSelectMode(true);
    setSelectedIds([tx.id]);
  }, [isReorderMode]);

  const handleSelectAll = () => {
    const currentlyDisplayedIds = flatDataState.map(t => t.id);
    if (selectedIds.length === currentlyDisplayedIds.length && currentlyDisplayedIds.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(currentlyDisplayedIds);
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

      await bulkDeleteTransactions(ids);
      setDeleteProgress(100);
      await new Promise(resolve => setTimeout(resolve, 150));
    } catch (e: any) {
      showAlert('Error', 'Failed to delete transactions: ' + (e?.message || e));
    } finally {
      setIsDeleting(false);
      setDeleteProgress(null);
    }
  };

  const handleDeleteSelected = () => {
    if (selectedIds.length === 0) return;
    showAlert(
      "Delete Transactions",
      `Are you sure you want to delete ${selectedIds.length} selected transactions?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            const idsToDelete = [...selectedIds];
            setIsSelectMode(false);
            setSelectedIds([]);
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
    selectedTypes.length > 0
  );
  const targetTransactions = isFiltered ? filteredTransactions : baseTransactions;

  const handleDeleteAll = () => {
    if (targetTransactions.length === 0) {
      showAlert('No Transactions', 'There are no transactions to delete.');
      return;
    }

    const message = isFiltered
      ? `Are you sure you want to delete all ${targetTransactions.length} filtered transactions? This action cannot be undone.`
      : accountFilter
        ? `Are you sure you want to delete all ${targetTransactions.length} transactions for "${accountFilter}"? This action cannot be undone.`
        : `Are you sure you want to delete all ${targetTransactions.length} transactions? This action cannot be undone.`;

    showAlert(
      "Delete All Transactions",
      message,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete All",
          style: "destructive",
          onPress: async () => {
            const idsToDelete = targetTransactions.map(t => t.id);
            setIsSelectMode(false);
            setSelectedIds([]);
            await executeDeleteWithProgress(idsToDelete);
          }
        }
      ]
    );
  };

  const handleDownloadPDF = async () => {
    try {
      const baseFileName = `Account_${accountFilter || 'All Accounts'}`;
      setIsDownloading(true);
      setDownloadProgress(10);
      setDownloadMessage(`Preparing ${baseFileName}…`);

      const html = generateAccountTransactionsPDFHTML(
        [{ accountName: accountFilter || 'All Accounts', transactions: filteredTransactions }],
        currency
      );
      const options = {
        html,
        fileName: baseFileName,
        directory: 'Documents',
        base64: true
      };

      setDownloadProgress(35);
      setDownloadMessage(`Generating ${baseFileName}…`);
      const file = await generatePDF(options);

      if (!file.filePath || !file.base64) {
        throw new Error("Failed to generate PDF");
      }

      if (downloadPathUri) {
        setDownloadProgress(75);
        setDownloadMessage(`Saving ${baseFileName}…`);
        const fullFileName = `${baseFileName}.pdf`;
        const fileUriString = downloadPathUri + '%2F' + encodeURIComponent(fullFileName);

        const fileExists = await SAF.exists(fileUriString);
        if (fileExists) {
          await SAF.unlink(fileUriString);
        }

        const fileUri = await SAF.createFile(downloadPathUri + '%2F' + encodeURIComponent(fullFileName), {
          mimeType: 'application/pdf'
        });
        await SAF.writeFile(fileUri.uri, file.base64, { encoding: 'base64' });

        setDownloadProgress(100);
        setDownloadMessage('Completed!');

        if (notifee) {
          await notifee.displayNotification({ title: "Download Complete", body: `${accountFilter || 'All Accounts'} saved.`, android: { channelId: 'daily_accounts', showTimestamp: true, smallIcon: 'ic_notification', largeIcon: 'ic_launcher', circularLargeIcon: true } });
        }
        showAlert('Success', 'PDF saved successfully.');
      } else {
        setDownloadProgress(85);
        setDownloadMessage('Opening share menu…');
        await Share.open({
          url: `file://${file.filePath}`,
          type: 'application/pdf',
          title: 'Share PDF'
        });
        setDownloadProgress(100);
        setDownloadMessage('Completed!');
      }
    } catch (error) {
      showAlert('Error', 'Failed to generate or save PDF report.' + error);
    } finally {
      setIsDownloading(false);
      setDownloadProgress(null);
      setDownloadMessage('Generating account PDF report…');
    }
  };

  const renderItem = useCallback(({ item: tx, drag, isActive }: RenderItemParams<AccountTransaction>) => {
    return (
      <TransactionListItem
        tx={tx}
        drag={drag}
        isActive={isActive}
        isSelected={selectedIds.includes(tx.id)}
        isSelectMode={isSelectMode}
        isReorderMode={isReorderMode}
        multiTxDates={multiTxDates}
        colors={colors}
        currency={currency}
        accountFilter={accountFilter}
        handleRowPress={handleRowPress}
        handleRowLongPress={handleRowLongPress}
        draggedItemDateRef={draggedItemDateRef}
        onDelete={(id) => bulkDeleteTransactions([id])}
        isAmountsVisible={!isListHidden}
        showAlert={showAlert}
      />
    );
  }, [selectedIds, isSelectMode, isReorderMode, multiTxDates, colors, currency, accountFilter, handleRowPress, handleRowLongPress, bulkDeleteTransactions, isListHidden]);

  const listHeader = (
    <View style={{ marginBottom: 16 }}>
      {baseTransactions.length > 0 && (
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

          <>
            <TouchableOpacity
              style={[styles.filterButton, { backgroundColor: colors.surface, borderColor: colors.border }]}
              onPress={() => setIsFilterModalVisible(true)}
            >
              <Ionicons
                name="options-outline"
                size={22}
                color={(selectedYears.length > 0 || selectedMonths.length > 0 || selectedTypes.length > 0) ? colors.primary : colors.text}
              />
              {(selectedYears.length > 0 || selectedMonths.length > 0 || selectedTypes.length > 0) && (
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

      {/* ACTION BAR FOR SELECTION */}
      {isSelectMode && flatDataState.length > 0 && (
        <View style={styles.bulkActions}>
          <TouchableOpacity onPress={handleSelectAll} style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Ionicons
              name={selectedIds.length === flatDataState.length && flatDataState.length > 0 ? "checkmark-circle" : "ellipse-outline"}
              size={22}
              color={colors.primary}
            />
            <AppText style={{ marginLeft: 8, color: colors.primary, fontWeight: '600' }}>Select All</AppText>
          </TouchableOpacity>

          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <TouchableOpacity onPress={() => { setIsSelectMode(false); setSelectedIds([]); }} style={{ marginRight: 16 }}>
              <AppText style={{ color: colors.textMuted, fontWeight: '500' }}>Cancel</AppText>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleDeleteSelected}
              disabled={selectedIds.length === 0}
              style={{ opacity: selectedIds.length === 0 ? 0.5 : 1 }}
            >
              <AppText style={{ color: '#ff4444', fontWeight: '600' }}>Delete ({selectedIds.length})</AppText>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <DownloadProgressModal
        visible={isDownloading}
        message={downloadMessage}
        progress={downloadProgress}
      />
      <DraggableFlatList
        data={flatDataState}
        keyExtractor={item => item.id}
        renderItem={renderItem}
        onDragEnd={handleDragEnd}
        ListHeaderComponent={listHeader}
        contentContainerStyle={styles.scrollContent}
        activationDistance={20}
        initialNumToRender={15}
        maxToRenderPerBatch={15}
        windowSize={5}
        updateCellsBatchingPeriod={30}
        removeClippedSubviews={true}
        ListEmptyComponent={
          isLoading ? (
            <View style={{ padding: 40, alignItems: 'center', justifyContent: 'center' }}>
              <ActivityIndicator size="large" color={colors.primary} />
            </View>
          ) : (
            <EmptyState
              icon={baseTransactions.length === 0 ? "card-outline" : "search-outline"}
              title={baseTransactions.length === 0 ? "No Transactions Yet" : "No Results"}
              message={baseTransactions.length === 0 ? "You haven't added any transactions to this account yet." : "No transactions match your search or filters."}
              actionLabel={baseTransactions.length === 0 ? "Add Transaction" : undefined}
              onAction={baseTransactions.length === 0 ? () => setIsModalVisible(true) : undefined}
            />
          )
        }
        ListFooterComponent={
          filteredTransactions.length > displayCount ? (
            <TouchableOpacity
              style={[styles.loadMoreButton, { backgroundColor: isDarkTheme ? '#2a2a2a' : '#f0f0f0' }]}
              onPress={() => {
                if (isLoadingMore) return;
                setIsLoadingMore(true);
                setTimeout(() => {
                  setDisplayCount(prev => prev + 50);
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
          ) : null
        }
      />
      <AddTransactionModal
        visible={isModalVisible}
        onClose={() => setIsModalVisible(false)}
        transactionToEdit={selectedTransaction}
        initialAccount={accountFilter}
      />
      <AccountFilterModal
        visible={isFilterModalVisible}
        onClose={() => setIsFilterModalVisible(false)}
        availableYears={availableYears}
        availableMonths={availableMonths}
        selectedYears={selectedYears}
        setSelectedYears={setSelectedYears}
        selectedMonths={selectedMonths}
        setSelectedMonths={setSelectedMonths}
        selectedTypes={selectedTypes}
        setSelectedTypes={setSelectedTypes}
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
              <View style={{
                position: 'absolute',
                top: 100,
                right: 20,
                backgroundColor: colors.surface,
                borderRadius: 8,
                elevation: 5,
                padding: 8,
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 2 },
                shadowOpacity: 0.25,
                shadowRadius: 3.84,
                minWidth: 150
              }}>
                <TouchableOpacity
                  style={{ padding: 12, flexDirection: 'row', alignItems: 'center' }}
                  onPress={() => { setIsSelectMode(true); setIsMenuVisible(false); }}
                >
                  <Ionicons name="checkmark-circle-outline" size={20} color={colors.text} style={{ marginRight: 8 }} />
                  <AppText style={{ color: colors.text, fontSize: 16 }}>Select</AppText>
                </TouchableOpacity>
                <View style={{ height: 1, backgroundColor: colors.border }} />
                <TouchableOpacity
                  style={{ padding: 12, flexDirection: 'row', alignItems: 'center' }}
                  onPress={() => { setIsReorderMode(true); setIsMenuVisible(false); }}
                >
                  <Ionicons name="reorder-two-outline" size={20} color={colors.text} style={{ marginRight: 8 }} />
                  <AppText style={{ color: colors.text, fontSize: 16 }}>Reorder</AppText>
                </TouchableOpacity>
                <View style={{ height: 1, backgroundColor: colors.border }} />
                <TouchableOpacity
                  style={{ padding: 12, flexDirection: 'row', alignItems: 'center' }}
                  onPress={() => { setIsMenuVisible(false); handleDownloadPDF(); }}
                  disabled={isDownloading}
                >
                  {isDownloading ? (
                    <ActivityIndicator size="small" color={colors.primary} style={{ marginRight: 8 }} />
                  ) : (
                    <Ionicons name="download-outline" size={20} color={colors.text} style={{ marginRight: 8 }} />
                  )}
                  <AppText style={{ color: colors.text, fontSize: 16 }}>Download</AppText>
                </TouchableOpacity>
                <View style={{ height: 1, backgroundColor: colors.border }} />
                <TouchableOpacity
                  style={{ padding: 12, flexDirection: 'row', alignItems: 'center', opacity: targetTransactions.length === 0 ? 0.5 : 1 }}
                  onPress={() => { setIsMenuVisible(false); handleDeleteAll(); }}
                  disabled={targetTransactions.length === 0}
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
    paddingBottom: 100,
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
  accountText: {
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
  swipeAction: {
    justifyContent: 'center',
    alignItems: 'center',
    width: 80,
    borderRadius: 12,
    marginBottom: 12,
  },
});


