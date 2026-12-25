import React, { useMemo, useState } from 'react';
import {
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SwipeableTaskRow } from '../components/SwipeableTaskRow';
import { getProviderPreset } from '../constants/aiProviders';
import { useAppTheme } from '../context/AppThemeContext';
import { AppSettings, TaskItem } from '../types';
import {
  getRemainingDaysInfo,
  RemainingDaysInfo,
  sortTasksChronologically,
} from '../utils/date';

interface HomeScreenProps {
  tasks: TaskItem[];
  settings: AppSettings;
  onSelectTask: (task: TaskItem) => void;
  onToggleCompleteTask: (task: TaskItem) => void;
  onDeleteTask: (id: string) => void;
  onDeleteTasks: (ids: string[]) => void;
  onOpenFeed: () => void;
  onOpenSettings: () => void;
  onLoadSampleData: () => void;
}

export function getUrgencyDotColor(
  urgency: RemainingDaysInfo['urgency']
): string {
  switch (urgency) {
    case 'overdue':
      return '#EF4444';
    case 'today':
      return '#F43F5E';
    case 'urgent':
      return '#F59E0B';
    case 'soon':
      return '#3B82F6';
    case 'normal':
      return '#10B981';
    case 'done':
      return '#22C55E';
    case 'none':
    default:
      return '#94A3B8';
  }
}

export function HomeScreen({
  tasks,
  settings,
  onSelectTask,
  onToggleCompleteTask,
  onDeleteTask,
  onDeleteTasks,
  onOpenFeed,
  onOpenSettings,
  onLoadSampleData,
}: HomeScreenProps) {
  const { colors, isDark, fs, density } = useAppTheme();

  const [searchText, setSearchText] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('全部');
  const [statusFilter, setStatusFilter] = useState<'全部' | '未完成' | '已完成'>('全部');
  const [manageMode, setManageMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [openSwipeId, setOpenSwipeId] = useState<string | null>(null);

  const isCompact = density === 'compact';

  const activePreset = getProviderPreset(settings.ai.activeProviderId);
  const activeConfig = settings.ai.providers[settings.ai.activeProviderId];
  const hasApiKey =
    Boolean(activeConfig?.apiKey?.trim()) ||
    activeConfig?.baseUrl?.includes('localhost') ||
    activeConfig?.baseUrl?.includes('127.0.0.1');

  const stats = useMemo(() => {
    let pending = 0;
    let urgent = 0;
    let completed = 0;
    for (const item of tasks) {
      if (item.status === '已完成') {
        completed += 1;
      } else {
        pending += 1;
        const info = getRemainingDaysInfo(item.deadline, item.status, isDark);
        if (
          info.urgency === 'overdue' ||
          info.urgency === 'today' ||
          info.urgency === 'urgent'
        ) {
          urgent += 1;
        }
      }
    }
    return { pending, urgent, completed };
  }, [tasks, isDark]);

  const sortedAndFiltered = useMemo(() => {
    const ordered = sortTasksChronologically(tasks, settings.basic.sinkCompleted);
    const keyword = searchText.trim().toLowerCase();

    return ordered.filter((item) => {
      if (settings.basic.hideCompleted && item.status === '已完成') {
        return false;
      }
      if (statusFilter === '未完成' && item.status === '已完成') {
        return false;
      }
      if (statusFilter === '已完成' && item.status !== '已完成') {
        return false;
      }
      if (selectedCategory !== '全部' && item.category !== selectedCategory) {
        return false;
      }
      if (keyword) {
        const hay = `${item.title} ${item.category} ${item.locationOrMethod} ${item.notes || ''}`.toLowerCase();
        if (!hay.includes(keyword)) return false;
      }
      return true;
    });
  }, [
    tasks,
    settings.basic.sinkCompleted,
    settings.basic.hideCompleted,
    searchText,
    selectedCategory,
    statusFilter,
  ]);

  const todayHeader = useMemo(() => {
    const d = new Date();
    const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    return `${d.getMonth() + 1}月${d.getDate()}日 ${weekdays[d.getDay()]}`;
  }, []);

  const toggleManageMode = () => {
    setManageMode((v) => !v);
    setSelectedIds([]);
    setOpenSwipeId(null);
  };

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === sortedAndFiltered.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(sortedAndFiltered.map((t) => t.id));
    }
  };

  const confirmDelete = (title: string, msg: string, onConfirm: () => void) => {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(`${title}\n\n${msg}`)) {
        onConfirm();
      }
      return;
    }
    Alert.alert(title, msg, [
      { text: '取消', style: 'cancel' },
      { text: '删除', style: 'destructive', onPress: onConfirm },
    ]);
  };

  const handleDeleteSingle = (item: TaskItem) => {
    confirmDelete('删除事项', `确定删除「${item.title}」吗？`, () => {
      onDeleteTask(item.id);
      setSelectedIds((prev) => prev.filter((id) => id !== item.id));
    });
  };

  const handleBatchDelete = () => {
    if (selectedIds.length === 0) return;
    confirmDelete(
      '批量删除事项',
      `确定删除已选中的 ${selectedIds.length} 条事项吗？此操作无法撤销。`,
      () => {
        onDeleteTasks(selectedIds);
        setSelectedIds([]);
        setManageMode(false);
      }
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      {/* 顶部标题栏 */}
      <View
        style={[
          styles.header,
          {
            backgroundColor: colors.surface,
            borderBottomColor: colors.border,
          },
        ]}
      >
        <View style={{ flex: 1, paddingRight: 10 }}>
          <Text
            style={[
              styles.appTitle,
              { color: colors.textPrimary, fontSize: fs(21) },
            ]}
          >
            拾刻
          </Text>
          <Text
            style={[
              styles.dateSubtitle,
              { color: colors.textSecondary, fontSize: fs(12) },
            ]}
          >
            {todayHeader}
          </Text>
        </View>
        <TouchableOpacity
          style={[
            styles.aiChip,
            {
              backgroundColor: hasApiKey
                ? colors.surfaceMuted
                : colors.warningSoft,
              borderColor: hasApiKey ? colors.border : colors.warning,
            },
          ]}
          onPress={onOpenSettings}
          activeOpacity={0.8}
        >
          <View
            style={[
              styles.aiDot,
              { backgroundColor: hasApiKey ? colors.success : colors.warning },
            ]}
          />
          <Text
            style={[
              styles.aiChipText,
              {
                fontSize: fs(12),
                color: hasApiKey ? colors.textPrimary : colors.warningText,
              },
            ]}
            numberOfLines={1}
          >
            {hasApiKey ? activePreset.shortName : '待配置 AI'}
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scrollBody}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* 概览统计卡片 */}
        {settings.basic.showStatsBanner && (
          <View style={styles.statsRow}>
            <View
              style={[
                styles.statCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.statNumber,
                  { color: colors.textPrimary, fontSize: fs(22) },
                ]}
              >
                {stats.pending}
              </Text>
              <Text
                style={[
                  styles.statLabel,
                  { color: colors.textSecondary, fontSize: fs(11) },
                ]}
              >
                待办
              </Text>
            </View>
            <View
              style={[
                styles.statCard,
                {
                  backgroundColor:
                    stats.urgent > 0 ? colors.dangerSoft : colors.surface,
                  borderColor:
                    stats.urgent > 0 ? colors.danger : colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.statNumber,
                  {
                    fontSize: fs(22),
                    color: stats.urgent > 0 ? colors.danger : colors.textPrimary,
                  },
                ]}
              >
                {stats.urgent}
              </Text>
              <Text
                style={[
                  styles.statLabel,
                  { color: colors.textSecondary, fontSize: fs(11) },
                ]}
              >
                紧急
              </Text>
            </View>
            <View
              style={[
                styles.statCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.statNumber,
                  { color: colors.success, fontSize: fs(22) },
                ]}
              >
                {stats.completed}
              </Text>
              <Text
                style={[
                  styles.statLabel,
                  { color: colors.textSecondary, fontSize: fs(11) },
                ]}
              >
                已完成
              </Text>
            </View>
          </View>
        )}

        {/* 搜索与筛选栏 */}
        <View style={styles.filterBlock}>
          <View
            style={[
              styles.searchBar,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <Ionicons name="search" size={16} color={colors.textMuted} />
            <TextInput
              style={[
                styles.searchInput,
                { color: colors.textPrimary, fontSize: fs(14) },
              ]}
              value={searchText}
              onChangeText={setSearchText}
              placeholder="搜索事项..."
              placeholderTextColor={colors.textMuted}
            />
            {!!searchText && (
              <TouchableOpacity onPress={() => setSearchText('')}>
                <Ionicons name="close-circle" size={16} color={colors.textMuted} />
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.filterRows}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterChipsRow}
            >
              {(['全部', '未完成', '已完成'] as const).map((sf) => {
                const active = statusFilter === sf;
                return (
                  <TouchableOpacity
                    key={sf}
                    style={[
                      styles.filterPill,
                      {
                        backgroundColor: active
                          ? colors.textPrimary
                          : colors.surface,
                        borderColor: active ? colors.textPrimary : colors.border,
                      },
                    ]}
                    onPress={() => setStatusFilter(sf)}
                  >
                    <Text
                      style={[
                        styles.filterPillText,
                        {
                          fontSize: fs(12),
                          color: active ? colors.surface : colors.textSecondary,
                        },
                      ]}
                    >
                      {sf}
                    </Text>
                  </TouchableOpacity>
                );
              })}

              <View
                style={[
                  styles.dividerVertical,
                  { backgroundColor: colors.borderStrong },
                ]}
              />

              {['全部', ...settings.basic.categories].map((cat) => {
                const active = selectedCategory === cat;
                return (
                  <TouchableOpacity
                    key={cat}
                    style={[
                      styles.filterPill,
                      {
                        backgroundColor: active
                          ? colors.primarySoft
                          : colors.surface,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                    onPress={() => setSelectedCategory(cat)}
                  >
                    <Text
                      style={[
                        styles.filterPillText,
                        {
                          fontSize: fs(12),
                          color: active ? colors.primary : colors.textSecondary,
                        },
                      ]}
                    >
                      {cat === '全部' ? '全部分类' : cat}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>

        {/* 极简主页表格：仅保留紧急度色点 + 事项简略名 + 截止时间 (DDL)，支持管理/批量删除 */}
        <View
          style={[
            styles.tableCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
            },
          ]}
        >
          <View
            style={[
              styles.tableTopBar,
              {
                backgroundColor: colors.surfaceMuted,
                borderBottomColor: colors.border,
              },
            ]}
          >
            <View style={styles.tableTitleRow}>
              <Ionicons name="albums-outline" size={16} color={colors.primary} />
              <Text
                style={[
                  styles.tableTitle,
                  { color: colors.textPrimary, fontSize: fs(14) },
                ]}
              >
                事项总览（{sortedAndFiltered.length}）
              </Text>
            </View>

            <View style={styles.topBarRight}>
              {!manageMode && (
                <View style={styles.legendRow}>
                  <View style={styles.legendItem}>
                    <View
                      style={[styles.legendDot, { backgroundColor: '#EF4444' }]}
                    />
                    <Text
                      style={[
                        styles.legendText,
                        { color: colors.textMuted, fontSize: fs(10.5) },
                      ]}
                    >
                      急
                    </Text>
                  </View>
                  <View style={styles.legendItem}>
                    <View
                      style={[styles.legendDot, { backgroundColor: '#F59E0B' }]}
                    />
                    <Text
                      style={[
                        styles.legendText,
                        { color: colors.textMuted, fontSize: fs(10.5) },
                      ]}
                    >
                      3天
                    </Text>
                  </View>
                  <View style={styles.legendItem}>
                    <View
                      style={[styles.legendDot, { backgroundColor: '#3B82F6' }]}
                    />
                    <Text
                      style={[
                        styles.legendText,
                        { color: colors.textMuted, fontSize: fs(10.5) },
                      ]}
                    >
                      1周
                    </Text>
                  </View>
                  <View style={styles.legendItem}>
                    <View
                      style={[styles.legendDot, { backgroundColor: '#10B981' }]}
                    />
                    <Text
                      style={[
                        styles.legendText,
                        { color: colors.textMuted, fontSize: fs(10.5) },
                      ]}
                    >
                      充裕
                    </Text>
                  </View>
                </View>
              )}

              {sortedAndFiltered.length > 0 && (
                <TouchableOpacity
                  style={[
                    styles.manageToggleBtn,
                    {
                      backgroundColor: manageMode
                        ? colors.primarySoft
                        : colors.surface,
                      borderColor: manageMode ? colors.primary : colors.border,
                    },
                  ]}
                  onPress={toggleManageMode}
                >
                  <Ionicons
                    name={manageMode ? 'checkmark' : 'trash-outline'}
                    size={13}
                    color={manageMode ? colors.primary : colors.textSecondary}
                  />
                  <Text
                    style={{
                      fontSize: fs(11.5),
                      fontWeight: '700',
                      color: manageMode ? colors.primary : colors.textSecondary,
                    }}
                  >
                    {manageMode ? '完成' : '管理'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* 批量删除操作条（管理模式时展开） */}
          {manageMode && sortedAndFiltered.length > 0 && (
            <View
              style={[
                styles.batchBar,
                {
                  backgroundColor: colors.primarySoft,
                  borderBottomColor: colors.border,
                },
              ]}
            >
              <TouchableOpacity
                style={styles.selectAllBtn}
                onPress={toggleSelectAll}
              >
                <Ionicons
                  name={
                    selectedIds.length === sortedAndFiltered.length
                      ? 'checkbox'
                      : 'square-outline'
                  }
                  size={17}
                  color={colors.primary}
                />
                <Text
                  style={{
                    color: colors.primaryDark,
                    fontSize: fs(12.5),
                    fontWeight: '700',
                  }}
                >
                  {selectedIds.length === sortedAndFiltered.length
                    ? '取消全选'
                    : '全选'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.batchDeleteBtn,
                  {
                    backgroundColor:
                      selectedIds.length > 0
                        ? colors.danger
                        : colors.borderStrong,
                  },
                ]}
                onPress={handleBatchDelete}
                disabled={selectedIds.length === 0}
              >
                <Ionicons name="trash-outline" size={14} color="#FFFFFF" />
                <Text
                  style={{
                    color: '#FFFFFF',
                    fontSize: fs(12),
                    fontWeight: '700',
                  }}
                >
                  删除所选（{selectedIds.length}）
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {sortedAndFiltered.length === 0 ? (
            <View style={styles.emptyState}>
              <View
                style={[
                  styles.emptyIconWrap,
                  { backgroundColor: colors.primarySoft },
                ]}
              >
                <Ionicons
                  name="sparkles-outline"
                  size={30}
                  color={colors.primary}
                />
              </View>
              <Text
                style={[
                  styles.emptyTitle,
                  { color: colors.textPrimary, fontSize: fs(16) },
                ]}
              >
                {tasks.length === 0 ? '暂无事项' : '无匹配事项'}
              </Text>
              <Text
                style={[
                  styles.emptyDesc,
                  { color: colors.textSecondary, fontSize: fs(13) },
                ]}
              >
                {tasks.length === 0
                  ? '点击底部「+」添加事项'
                  : '试试更换筛选条件'}
              </Text>
              {tasks.length === 0 && (
                <View style={styles.emptyActions}>
                  <TouchableOpacity
                    style={[
                      styles.emptyPrimaryBtn,
                      { backgroundColor: colors.primary },
                    ]}
                    onPress={onOpenFeed}
                  >
                    <Ionicons
                      name="add-circle-outline"
                      size={17}
                      color="#FFFFFF"
                    />
                    <Text
                      style={[styles.emptyPrimaryText, { fontSize: fs(13.5) }]}
                    >
                      添加事项
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.emptySecondaryBtn,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderColor: colors.border,
                      },
                    ]}
                    onPress={onLoadSampleData}
                  >
                    <Text
                      style={[
                        styles.emptySecondaryText,
                        { color: colors.textSecondary, fontSize: fs(13.5) },
                      ]}
                    >
                      载入示例
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          ) : (
            <View>
              {/* 极简表头：仅 事项 | 截止时间(DDL) */}
              <View
                style={[
                  styles.tableHeaderRow,
                  {
                    backgroundColor: colors.tableHeaderBg,
                    borderBottomColor: colors.borderStrong,
                    paddingVertical: isCompact ? 7 : 10,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.thTitle,
                    { color: colors.textSecondary, fontSize: fs(12) },
                  ]}
                >
                  事项
                </Text>
                <Text
                  style={[
                    styles.thDeadline,
                    { color: colors.textSecondary, fontSize: fs(12) },
                  ]}
                >
                  {manageMode ? '操作' : '截止时间 (DDL)'}
                </Text>
              </View>

              {/* 数据行（支持左滑快速完成 / 删除） */}
              {sortedAndFiltered.map((item, idx) => {
                const rem = getRemainingDaysInfo(
                  item.deadline,
                  item.status,
                  isDark
                );
                const isDone = item.status === '已完成';
                const dotColor = getUrgencyDotColor(rem.urgency);
                const checked = selectedIds.includes(item.id);
                const rowBgColor = checked
                  ? colors.primarySoft
                  : idx % 2 === 1
                    ? colors.tableRowAlt
                    : colors.surface;

                return (
                  <SwipeableTaskRow
                    key={item.id}
                    id={item.id}
                    isDone={isDone}
                    disabled={manageMode}
                    isOpen={openSwipeId === item.id}
                    onOpen={(rowId) => setOpenSwipeId(rowId)}
                    onClose={() => setOpenSwipeId(null)}
                    rowBgColor={rowBgColor}
                    onPressRow={() =>
                      manageMode ? toggleSelectId(item.id) : onSelectTask(item)
                    }
                    onToggleComplete={() => onToggleCompleteTask(item)}
                    onDelete={() => handleDeleteSingle(item)}
                  >
                    <View
                      style={[
                        styles.tableRow,
                        {
                          minHeight: isCompact ? 46 : 56,
                          paddingVertical: isCompact ? 8 : 12,
                          borderBottomColor: colors.border,
                          backgroundColor: rowBgColor,
                        },
                        idx === sortedAndFiltered.length - 1 && {
                          borderBottomWidth: 0,
                        },
                        isDone && !manageMode && styles.tableRowDone,
                      ]}
                    >
                      <View style={styles.titleCol}>
                        {manageMode ? (
                          <Ionicons
                            name={checked ? 'checkbox' : 'square-outline'}
                            size={19}
                            color={checked ? colors.primary : colors.textMuted}
                          />
                        ) : (
                          <View
                            style={[
                              styles.urgencyDot,
                              {
                                backgroundColor: isDone
                                  ? 'transparent'
                                  : dotColor,
                                borderColor: dotColor,
                                borderWidth: isDone ? 2 : 0,
                              },
                            ]}
                          />
                        )}
                        <Text
                          style={[
                            styles.cellTitle,
                            {
                              color: isDone
                                ? colors.textMuted
                                : colors.textPrimary,
                              fontSize: fs(14),
                              lineHeight: fs(20),
                            },
                            isDone && styles.cellTitleDone,
                          ]}
                          numberOfLines={1}
                        >
                          {item.title}
                        </Text>
                      </View>

                      {manageMode ? (
                        <TouchableOpacity
                          style={[
                            styles.rowDeleteBtn,
                            { backgroundColor: colors.dangerSoft },
                          ]}
                          onPress={() => handleDeleteSingle(item)}
                        >
                          <Ionicons
                            name="trash-outline"
                            size={15}
                            color={colors.danger}
                          />
                          <Text
                            style={{
                              color: colors.danger,
                              fontSize: fs(11.5),
                              fontWeight: '700',
                            }}
                          >
                            删除
                          </Text>
                        </TouchableOpacity>
                      ) : (
                        <View style={styles.deadlineCol}>
                          <Text
                            style={[
                              styles.cellDate,
                              {
                                fontSize: fs(12.5),
                                color: item.deadline
                                  ? colors.textSecondary
                                  : colors.textMuted,
                              },
                            ]}
                            numberOfLines={1}
                          >
                            {item.deadline || '未设定'}
                          </Text>
                          <Ionicons
                            name="chevron-forward"
                            size={15}
                            color={colors.textMuted}
                          />
                        </View>
                      )}
                    </View>
                  </SwipeableTaskRow>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  appTitle: {
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  dateSubtitle: {
    marginTop: 2,
  },
  aiChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
    maxWidth: 136,
  },
  aiDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  aiChipText: {
    fontWeight: '700',
  },
  scrollBody: {
    flex: 1,
  },
  scrollContent: {
    padding: 14,
    paddingBottom: 32,
    gap: 12,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  statCard: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  statNumber: {
    fontWeight: '800',
  },
  statLabel: {
    fontWeight: '600',
    marginTop: 2,
  },
  filterBlock: {
    gap: 8,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    padding: 0,
  },
  filterRows: {
    flexDirection: 'row',
  },
  filterChipsRow: {
    alignItems: 'center',
    gap: 6,
    paddingRight: 8,
  },
  filterPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
  },
  filterPillText: {
    fontWeight: '600',
  },
  dividerVertical: {
    width: 1,
    height: 16,
    marginHorizontal: 2,
  },
  tableCard: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  tableTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  tableTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tableTitle: {
    fontWeight: '700',
  },
  topBarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  legendDot: {
    width: 6.5,
    height: 6.5,
    borderRadius: 4,
  },
  legendText: {
    fontWeight: '600',
  },
  manageToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  batchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderBottomWidth: 1,
  },
  selectAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  batchDeleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 9,
  },
  tableHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    borderBottomWidth: 1,
  },
  thTitle: {
    flex: 1,
    fontWeight: '700',
  },
  thDeadline: {
    fontWeight: '700',
    textAlign: 'right',
    paddingRight: 12,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    gap: 10,
    borderBottomWidth: 1,
  },
  tableRowDone: {
    opacity: 0.62,
  },
  titleCol: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    minWidth: 0,
  },
  urgencyDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    flexShrink: 0,
  },
  cellTitle: {
    fontWeight: '700',
    flex: 1,
  },
  cellTitleDone: {
    textDecorationLine: 'line-through',
  },
  deadlineCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  cellDate: {
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  rowDeleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 44,
    paddingHorizontal: 24,
  },
  emptyIconWrap: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    fontWeight: '700',
    marginBottom: 6,
  },
  emptyDesc: {
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  emptyActions: {
    flexDirection: 'row',
    gap: 10,
  },
  emptyPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  emptyPrimaryText: {
    fontWeight: '700',
    color: '#FFFFFF',
  },
  emptySecondaryBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  emptySecondaryText: {
    fontWeight: '600',
  },
});
