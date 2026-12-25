import React, { useEffect, useState } from 'react';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { TASK_STATUS_LIST } from '../constants/theme';
import { useAppTheme } from '../context/AppThemeContext';
import { getUrgencyDotColor } from '../screens/HomeScreen';
import { syncSingleTaskToSystemCalendar } from '../services/calendarService';
import { ReminderSettings, TaskItem, TaskStatus } from '../types';
import { getQuickDeadline, getRemainingDaysInfo } from '../utils/date';
import { SelectDropdown } from './SelectDropdown';

interface TaskDetailModalProps {
  visible: boolean;
  task: TaskItem | null;
  categories: string[];
  reminders: ReminderSettings;
  autoCleanCompletedDays: number;
  onClose: () => void;
  onSave: (updated: TaskItem) => void;
  onCalendarSynced: (taskId: string, calendarEventId?: string) => void;
  onDelete: (id: string) => void;
}

function extractFirstUrl(text: string): string | null {
  const m = text.match(/https?:\/\/[^\s\]）】)>，,]+/i);
  return m ? m[0] : null;
}

export function TaskDetailModal({
  visible,
  task,
  categories,
  reminders,
  autoCleanCompletedDays,
  onClose,
  onSave,
  onCalendarSynced,
  onDelete,
}: TaskDetailModalProps) {
  const { colors, isDark, fs, statusColors, categoryStyle } = useAppTheme();
  const { height: windowHeight } = useWindowDimensions();

  const [mode, setMode] = useState<'table' | 'edit'>('table');
  const [calTip, setCalTip] = useState('');
  const [syncingCal, setSyncingCal] = useState(false);
  const [title, setTitle] = useState('');
  const [deadline, setDeadline] = useState('');
  const [category, setCategory] = useState('生活');
  const [locationOrMethod, setLocationOrMethod] = useState('');
  const [status, setStatus] = useState<TaskStatus>('待办');
  const [notes, setNotes] = useState('');

  // 仅当切换查看的事项 ID 时重置界面模式，避免异步回写 calendarEventId 时重置编辑态
  useEffect(() => {
    if (task) {
      setMode('table');
      setCalTip('');
      setSyncingCal(false);
    }
  }, [task?.id]);

  useEffect(() => {
    if (task) {
      setTitle(task.title);
      setDeadline(task.deadline);
      setCategory(task.category);
      setLocationOrMethod(task.locationOrMethod);
      setStatus(task.status);
      setNotes(task.notes || '');
    }
  }, [task]);

  if (!task) return null;

  const currentStatus = mode === 'table' ? task.status : status;
  const currentDeadline = mode === 'table' ? task.deadline : deadline;
  const remaining = getRemainingDaysInfo(currentDeadline, currentStatus, isDark);
  const dotColor = getUrgencyDotColor(remaining.urgency);
  const catStyle = categoryStyle(task.category);
  const statusPalette = statusColors[task.status] || statusColors['待办'];
  const detectedUrl = extractFirstUrl(
    `${task.locationOrMethod || ''} ${task.notes || ''} ${task.rawInput || ''}`
  );

  const handleSyncToCalendar = async () => {
    if (syncingCal) return;
    if (!task.deadline) {
      setCalTip('未设定截止时间');
      return;
    }
    setSyncingCal(true);
    try {
      const res = await syncSingleTaskToSystemCalendar(task, reminders);
      setCalTip(res.message);
      if (res.ok && res.calendarEventId !== task.calendarEventId) {
        onCalendarSynced(task.id, res.calendarEventId);
      }
    } finally {
      setSyncingCal(false);
    }
  };

  const handleToggleDoneQuick = () => {
    const nextStatus: TaskStatus =
      task.status === '已完成' ? '待办' : '已完成';
    const now = Date.now();
    onSave({
      ...task,
      status: nextStatus,
      completedAt: nextStatus === '已完成' ? now : undefined,
      updatedAt: now,
    });
    setStatus(nextStatus);
  };

  const handleSave = () => {
    if (!title.trim()) {
      Alert.alert('提示', '事项名称不能为空');
      return;
    }
    const now = Date.now();
    onSave({
      ...task,
      title: title.trim(),
      deadline: deadline.trim(),
      category: category.trim() || '其他',
      locationOrMethod: locationOrMethod.trim() || '待补充',
      status,
      completedAt:
        status === '已完成'
          ? (task.status === '已完成' ? (task.completedAt ?? task.updatedAt ?? now) : now)
          : undefined,
      notes: notes.trim(),
      updatedAt: now,
    });
    setMode('table');
  };

  const handleConfirmDelete = () => {
    if (Platform.OS === 'web') {
      const ok =
        typeof window !== 'undefined' && window.confirm('确定要删除这条事项吗？');
      if (ok) {
        onDelete(task.id);
        onClose();
      }
      return;
    }
    Alert.alert('删除事项', '确定要删除这条事项吗？此操作无法撤销。', [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: () => {
          onDelete(task.id);
          onClose();
        },
      },
    ]);
  };

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={[styles.overlay, { backgroundColor: colors.overlay }]}>
          <Pressable style={styles.backdrop} onPress={onClose} />
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                maxHeight: Math.round(windowHeight * 0.86),
              },
            ]}
          >
            {/* 头部 */}
            <View style={[styles.header, { borderBottomColor: colors.border }]}>
              <View style={styles.headerTitleRow}>
                <View
                  style={[styles.headerDot, { backgroundColor: dotColor }]}
                />
                <Text
                  style={[
                    styles.headerTitle,
                    { color: colors.textPrimary, fontSize: fs(16.5) },
                  ]}
                >
                  {mode === 'table' ? '事项详情' : '编辑事项'}
                </Text>
              </View>
              <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            {mode === 'table' ? (
              <>
                <ScrollView
                  style={styles.body}
                  contentContainerStyle={styles.bodyContent}
                  nestedScrollEnabled
                  overScrollMode="always"
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator
                >
                  {/* 事件完整结构化表格 */}
                  <View
                    style={[
                      styles.detailTable,
                      {
                        borderColor: colors.border,
                        backgroundColor: colors.surface,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.kvRow,
                        { borderBottomColor: colors.border },
                      ]}
                    >
                      <Text
                        style={[
                          styles.kvKey,
                          {
                            backgroundColor: colors.tableHeaderBg,
                            color: colors.textSecondary,
                            fontSize: fs(12.5),
                          },
                        ]}
                      >
                        事项
                      </Text>
                      <View style={styles.kvValBox}>
                        <Text
                          style={[
                            styles.kvValBold,
                            { color: colors.textPrimary, fontSize: fs(14) },
                          ]}
                        >
                          {task.title}
                        </Text>
                      </View>
                    </View>

                    <View
                      style={[
                        styles.kvRow,
                        { borderBottomColor: colors.border },
                      ]}
                    >
                      <Text
                        style={[
                          styles.kvKey,
                          {
                            backgroundColor: colors.tableHeaderBg,
                            color: colors.textSecondary,
                            fontSize: fs(12.5),
                          },
                        ]}
                      >
                        截止时间
                      </Text>
                      <View style={styles.kvValBox}>
                        <Text
                          style={[
                            styles.kvVal,
                            {
                              color: colors.textPrimary,
                              fontSize: fs(13.5),
                              fontVariant: ['tabular-nums'],
                              fontWeight: '600',
                            },
                          ]}
                        >
                          {task.deadline || '未设定'}
                        </Text>
                        {!!task.deadline && (
                          <TouchableOpacity
                            style={[
                              styles.openUrlChip,
                              {
                                backgroundColor: colors.primarySoft,
                                opacity: syncingCal ? 0.65 : 1,
                              },
                            ]}
                            onPress={() => void handleSyncToCalendar()}
                            disabled={syncingCal}
                          >
                            <Ionicons
                              name="calendar-outline"
                              size={13}
                              color={colors.primary}
                            />
                            <Text
                              style={{
                                color: colors.primary,
                                fontSize: fs(11.5),
                                fontWeight: '700',
                              }}
                            >
                              {syncingCal
                                ? '同步中...'
                                : Platform.OS === 'web'
                                  ? '导出 .ics 日历提醒'
                                  : task.calendarEventId
                                    ? '更新系统日历'
                                    : '写入系统日历'}
                            </Text>
                          </TouchableOpacity>
                        )}
                        {!!calTip && (
                          <Text
                            style={{
                              fontSize: fs(11.5),
                              color: colors.successText,
                              lineHeight: 16,
                            }}
                          >
                            {calTip}
                          </Text>
                        )}
                      </View>
                    </View>

                    <View
                      style={[
                        styles.kvRow,
                        { borderBottomColor: colors.border },
                      ]}
                    >
                      <Text
                        style={[
                          styles.kvKey,
                          {
                            backgroundColor: colors.tableHeaderBg,
                            color: colors.textSecondary,
                            fontSize: fs(12.5),
                          },
                        ]}
                      >
                        剩余天数
                      </Text>
                      <View style={styles.kvValBox}>
                        <View
                          style={[
                            styles.badge,
                            { backgroundColor: remaining.bg },
                          ]}
                        >
                          <Text
                            style={[
                              styles.badgeText,
                              { color: remaining.text, fontSize: fs(12) },
                            ]}
                          >
                            {remaining.label}
                          </Text>
                        </View>
                      </View>
                    </View>

                    <View
                      style={[
                        styles.kvRow,
                        { borderBottomColor: colors.border },
                      ]}
                    >
                      <Text
                        style={[
                          styles.kvKey,
                          {
                            backgroundColor: colors.tableHeaderBg,
                            color: colors.textSecondary,
                            fontSize: fs(12.5),
                          },
                        ]}
                      >
                        分类标签
                      </Text>
                      <View style={styles.kvValBox}>
                        <View
                          style={[styles.badge, { backgroundColor: catStyle.bg }]}
                        >
                          <Text
                            style={[
                              styles.badgeText,
                              { color: catStyle.text, fontSize: fs(12) },
                            ]}
                          >
                            {task.category || '其他'}
                          </Text>
                        </View>
                      </View>
                    </View>

                    <View
                      style={[
                        styles.kvRow,
                        { borderBottomColor: colors.border },
                      ]}
                    >
                      <Text
                        style={[
                          styles.kvKey,
                          {
                            backgroundColor: colors.tableHeaderBg,
                            color: colors.textSecondary,
                            fontSize: fs(12.5),
                          },
                        ]}
                      >
                        地点/方式
                      </Text>
                      <View style={styles.kvValBox}>
                        <Text
                          style={[
                            styles.kvVal,
                            { color: colors.textPrimary, fontSize: fs(13) },
                          ]}
                          selectable
                        >
                          {task.locationOrMethod || '待补充'}
                        </Text>
                        {!!detectedUrl && (
                          <TouchableOpacity
                            style={[
                              styles.openUrlChip,
                              { backgroundColor: colors.primarySoft },
                            ]}
                            onPress={() => void Linking.openURL(detectedUrl)}
                          >
                            <Ionicons
                              name="open-outline"
                              size={13}
                              color={colors.primary}
                            />
                            <Text
                              style={{
                                color: colors.primary,
                                fontSize: fs(11.5),
                                fontWeight: '700',
                              }}
                            >
                              打开通知链接
                            </Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>

                    <View
                      style={[
                        styles.kvRow,
                        { borderBottomColor: colors.border },
                      ]}
                    >
                      <Text
                        style={[
                          styles.kvKey,
                          {
                            backgroundColor: colors.tableHeaderBg,
                            color: colors.textSecondary,
                            fontSize: fs(12.5),
                          },
                        ]}
                      >
                        当前状态
                      </Text>
                      <View style={styles.kvValBox}>
                        <View
                          style={[
                            styles.statusBadge,
                            { backgroundColor: statusPalette.bg },
                          ]}
                        >
                          <View
                            style={[
                              styles.dot,
                              { backgroundColor: statusPalette.dot },
                            ]}
                          />
                          <Text
                            style={[
                              styles.badgeText,
                              { color: statusPalette.text, fontSize: fs(12) },
                            ]}
                          >
                            {task.status}
                          </Text>
                        </View>
                        {task.status === '已完成' &&
                          autoCleanCompletedDays > 0 && (() => {
                            const doneAt =
                              task.completedAt ?? task.updatedAt ?? task.createdAt;
                            const elapsedDays = Math.floor(
                              Math.max(0, Date.now() - doneAt) /
                                (24 * 60 * 60 * 1000)
                            );
                            const leftDays = Math.max(
                              0,
                              autoCleanCompletedDays - elapsedDays
                            );
                            return (
                              <Text
                                style={{
                                  fontSize: fs(11.5),
                                  color: colors.textMuted,
                                }}
                              >
                                {leftDays === 0
                                  ? '下次启动自动清理'
                                  : `${leftDays} 天后自动清理`}
                              </Text>
                            );
                          })()}
                      </View>
                    </View>

                    <View style={[styles.kvRow, { borderBottomWidth: 0 }]}>
                      <Text
                        style={[
                          styles.kvKey,
                          {
                            backgroundColor: colors.tableHeaderBg,
                            color: colors.textSecondary,
                            fontSize: fs(12.5),
                          },
                        ]}
                      >
                        补充备注
                      </Text>
                      <View style={styles.kvValBox}>
                        <Text
                          style={[
                            styles.kvVal,
                            {
                              color: task.notes
                                ? colors.textPrimary
                                : colors.textMuted,
                              fontSize: fs(13),
                              lineHeight: fs(19),
                            },
                          ]}
                          selectable
                        >
                          {task.notes || '无'}
                        </Text>
                      </View>
                    </View>
                  </View>

                  {(task.rawInput || task.imageUri) && (
                    <View
                      style={[
                        styles.rawBox,
                        {
                          backgroundColor: colors.surfaceMuted,
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      <View style={styles.rawHeader}>
                        <Ionicons
                          name="document-text-outline"
                          size={15}
                          color={colors.textSecondary}
                        />
                        <Text
                          style={[
                            styles.rawTitle,
                            { color: colors.textSecondary, fontSize: fs(12) },
                          ]}
                        >
                          原始内容
                        </Text>
                      </View>
                      {!!task.rawInput && (
                        <Text
                          style={[
                            styles.rawText,
                            { color: colors.textSecondary, fontSize: fs(12) },
                          ]}
                          selectable
                        >
                          {task.rawInput}
                        </Text>
                      )}
                      {!!task.imageUri && (
                        <Image
                          source={{ uri: task.imageUri }}
                          style={styles.rawImage}
                          resizeMode="contain"
                        />
                      )}
                    </View>
                  )}
                </ScrollView>

                <View
                  style={[
                    styles.footer,
                    {
                      borderTopColor: colors.border,
                      backgroundColor: colors.surface,
                    },
                  ]}
                >
                  <TouchableOpacity
                    style={[
                      styles.deleteBtn,
                      { backgroundColor: colors.dangerSoft },
                    ]}
                    onPress={handleConfirmDelete}
                  >
                    <Ionicons
                      name="trash-outline"
                      size={16}
                      color={colors.danger}
                    />
                    <Text
                      style={{
                        fontSize: fs(13),
                        fontWeight: '700',
                        color: colors.danger,
                      }}
                    >
                      删除
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.doneBtn,
                      {
                        backgroundColor:
                          task.status === '已完成'
                            ? colors.surfaceMuted
                            : colors.successSoft,
                        borderColor:
                          task.status === '已完成'
                            ? colors.border
                            : colors.success,
                      },
                    ]}
                    onPress={handleToggleDoneQuick}
                  >
                    <Ionicons
                      name={
                        task.status === '已完成'
                          ? 'refresh-outline'
                          : 'checkmark-circle-outline'
                      }
                      size={17}
                      color={
                        task.status === '已完成'
                          ? colors.textSecondary
                          : colors.successText
                      }
                    />
                    <Text
                      style={{
                        fontSize: fs(13.5),
                        fontWeight: '700',
                        color:
                          task.status === '已完成'
                            ? colors.textSecondary
                            : colors.successText,
                      }}
                    >
                      {task.status === '已完成' ? '恢复待办' : '标记完成'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.saveBtn,
                      { backgroundColor: colors.primary },
                    ]}
                    onPress={() => setMode('edit')}
                  >
                    <Ionicons
                      name="create-outline"
                      size={17}
                      color="#FFFFFF"
                    />
                    <Text style={[styles.saveBtnText, { fontSize: fs(14) }]}>
                      编辑
                    </Text>
                  </TouchableOpacity>
                </View>
              </>
            ) : (
              <>
                <ScrollView
                  style={styles.body}
                  contentContainerStyle={styles.bodyContent}
                  nestedScrollEnabled
                  overScrollMode="always"
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator
                >
                  <View style={styles.field}>
                    <Text
                      style={[
                        styles.label,
                        { color: colors.textSecondary, fontSize: fs(13) },
                      ]}
                    >
                      事项
                    </Text>
                    <TextInput
                      style={[
                        styles.input,
                        {
                          backgroundColor: colors.surfaceMuted,
                          borderColor: colors.border,
                          color: colors.textPrimary,
                          fontSize: fs(14),
                        },
                      ]}
                      value={title}
                      onChangeText={setTitle}
                      placeholder="输入事项名称"
                      placeholderTextColor={colors.textMuted}
                    />
                  </View>

                  <View style={styles.field}>
                    <View style={styles.labelRow}>
                      <Text
                        style={[
                          styles.label,
                          { color: colors.textSecondary, fontSize: fs(13) },
                        ]}
                      >
                        截止时间 (DDL)
                      </Text>
                      <View
                        style={[styles.badge, { backgroundColor: remaining.bg }]}
                      >
                        <Text
                          style={[
                            styles.badgeText,
                            { color: remaining.text, fontSize: fs(12) },
                          ]}
                        >
                          {remaining.label}
                        </Text>
                      </View>
                    </View>
                    <TextInput
                      style={[
                        styles.input,
                        {
                          backgroundColor: colors.surfaceMuted,
                          borderColor: colors.border,
                          color: colors.textPrimary,
                          fontSize: fs(14),
                        },
                      ]}
                      value={deadline}
                      onChangeText={setDeadline}
                      placeholder="例如 2026-12-28 18:00"
                      placeholderTextColor={colors.textMuted}
                    />
                    <View style={styles.quickRow}>
                      {[
                        { label: '今天18点', val: getQuickDeadline(0, 18, 0) },
                        { label: '明天18点', val: getQuickDeadline(1, 18, 0) },
                        { label: '3天后', val: getQuickDeadline(3, 18, 0) },
                        { label: '7天后', val: getQuickDeadline(7, 18, 0) },
                        { label: '清空', val: '' },
                      ].map((q) => (
                        <TouchableOpacity
                          key={q.label}
                          style={[
                            styles.quickChip,
                            { backgroundColor: colors.primarySoft },
                          ]}
                          onPress={() => setDeadline(q.val)}
                        >
                          <Text
                            style={[
                              styles.quickChipText,
                              { color: colors.primary, fontSize: fs(12) },
                            ]}
                          >
                            {q.label}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>

                  <SelectDropdown
                    label="完成状态"
                    modalTitle="选择完成状态"
                    value={status}
                    options={TASK_STATUS_LIST.map((st) => ({
                      value: st,
                      label: st,
                      dotColor: statusColors[st].dot,
                    }))}
                    onSelect={(v) => setStatus(v)}
                  />

                  <SelectDropdown
                    label="分类标签"
                    modalTitle="选择分类标签"
                    value={category}
                    options={categories.map((cat) => ({
                      value: cat,
                      label: cat,
                    }))}
                    onSelect={(v) => setCategory(v)}
                  />

                  <View style={styles.field}>
                    <Text
                      style={[
                        styles.label,
                        { color: colors.textSecondary, fontSize: fs(13) },
                      ]}
                    >
                      地点 / 提交方式
                    </Text>
                    <TextInput
                      style={[
                        styles.input,
                        {
                          backgroundColor: colors.surfaceMuted,
                          borderColor: colors.border,
                          color: colors.textPrimary,
                          fontSize: fs(14),
                        },
                      ]}
                      value={locationOrMethod}
                      onChangeText={setLocationOrMethod}
                      placeholder="如：支付宝生活缴费 / 邮箱 / 会议室"
                      placeholderTextColor={colors.textMuted}
                    />
                  </View>

                  <View style={styles.field}>
                    <Text
                      style={[
                        styles.label,
                        { color: colors.textSecondary, fontSize: fs(13) },
                      ]}
                    >
                      补充备注
                    </Text>
                    <TextInput
                      style={[
                        styles.input,
                        styles.textArea,
                        {
                          backgroundColor: colors.surfaceMuted,
                          borderColor: colors.border,
                          color: colors.textPrimary,
                          fontSize: fs(14),
                        },
                      ]}
                      value={notes}
                      onChangeText={setNotes}
                      placeholder="注意事项、联系人或附件要求等"
                      placeholderTextColor={colors.textMuted}
                      multiline
                    />
                  </View>
                </ScrollView>

                <View
                  style={[
                    styles.footer,
                    {
                      borderTopColor: colors.border,
                      backgroundColor: colors.surface,
                    },
                  ]}
                >
                  <TouchableOpacity
                    style={[
                      styles.doneBtn,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderColor: colors.border,
                      },
                    ]}
                    onPress={() => setMode('table')}
                  >
                    <Text
                      style={{
                        color: colors.textSecondary,
                        fontWeight: '700',
                        fontSize: fs(14),
                      }}
                    >
                      取消
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.saveBtn,
                      { backgroundColor: colors.primary },
                    ]}
                    onPress={handleSave}
                  >
                    <Ionicons name="checkmark" size={18} color="#FFFFFF" />
                    <Text style={[styles.saveBtnText, { fontSize: fs(14.5) }]}>
                      保存修改
                    </Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    padding: 16,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  sheet: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.18,
    shadowRadius: 24,
    elevation: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  headerTitle: {
    fontWeight: '800',
  },
  closeBtn: {
    padding: 4,
  },
  body: {
    flexShrink: 1,
  },
  bodyContent: {
    padding: 16,
    gap: 14,
  },
  detailTable: {
    borderWidth: 1,
    borderRadius: 14,
    overflow: 'hidden',
  },
  kvRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
  },
  kvKey: {
    width: 88,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontWeight: '700',
  },
  kvValBox: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    justifyContent: 'center',
    gap: 6,
  },
  kvValBold: {
    fontWeight: '800',
    lineHeight: 20,
  },
  kvVal: {
    lineHeight: 19,
  },
  openUrlChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 99,
  },
  badgeText: {
    fontWeight: '700',
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  field: {
    gap: 7,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: {
    fontWeight: '600',
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  textArea: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  quickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  quickChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  quickChipText: {
    fontWeight: '600',
  },
  rawBox: {
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    gap: 8,
  },
  rawHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rawTitle: {
    fontWeight: '700',
  },
  rawText: {
    lineHeight: 18,
  },
  rawImage: {
    width: '100%',
    height: 180,
    borderRadius: 8,
    backgroundColor: '#1E293B',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 12,
  },
  doneBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  saveBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 11,
    borderRadius: 12,
  },
  saveBtnText: {
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
