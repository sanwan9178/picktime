import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  MultiSelectDropdown,
  SelectDropdown,
} from '../components/SelectDropdown';
import { useAppTheme } from '../context/AppThemeContext';
import {
  CalendarPermissionState,
  getCalendarPermissionStatus,
  requestCalendarPermission,
} from '../services/calendarService';
import {
  getNotificationPermissionStatus,
  NotificationPermissionState,
  ReminderSyncSummary,
  requestNotificationPermission,
  sendTestNotification,
} from '../services/notificationService';
import { AppSettings } from '../types';

interface ReminderSettingsScreenProps {
  settings: AppSettings;
  syncSummary: ReminderSyncSummary;
  onUpdateSettings: (next: AppSettings) => void;
  onResync: () => void;
  onSyncAllCalendar: () => Promise<{ ok: boolean; message: string }>;
  onBack: () => void;
}

const LEAD_PRESETS = [
  { value: 0.5, label: '30 分钟前', group: '≤6小时短时' },
  { value: 1, label: '1 小时前', group: '≤6小时短时' },
  { value: 2, label: '2 小时前', group: '≤6小时短时' },
  { value: 3, label: '3 小时前', group: '≤6小时短时' },
  { value: 6, label: '6 小时前', group: '≤6小时短时' },
  { value: 12, label: '12 小时前', group: '常规预警' },
  { value: 24, label: '提前 1 天', group: '常规预警' },
  { value: 48, label: '提前 2 天', group: '常规预警' },
];

const TODAY_TIME_OPTIONS = [
  { value: '07:30', label: '07:30' },
  { value: '08:00', label: '08:00' },
  { value: '08:30', label: '08:30' },
  { value: '09:00', label: '09:00' },
  { value: '12:00', label: '12:00' },
  { value: '18:00', label: '18:00' },
];

function formatHourTag(h: number): string {
  if (h < 1) return `${Math.round(h * 60)} 分钟前`;
  if (h >= 24 && h % 24 === 0) return `提前 ${h / 24} 天`;
  return `${h} 小时前`;
}

export function ReminderSettingsScreen({
  settings,
  syncSummary,
  onUpdateSettings,
  onResync,
  onSyncAllCalendar,
  onBack,
}: ReminderSettingsScreenProps) {
  const { colors, fs } = useAppTheme();
  const [permStatus, setPermStatus] =
    useState<NotificationPermissionState>('undetermined');
  const [calPermStatus, setCalPermStatus] =
    useState<CalendarPermissionState>('undetermined');
  const [syncingCal, setSyncingCal] = useState(false);
  const [calFeedback, setCalFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [customHoursInput, setCustomHoursInput] = useState('');
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const reminders = settings.reminders;

  useEffect(() => {
    void (async () => {
      const [status, calStatus] = await Promise.all([
        getNotificationPermissionStatus(),
        getCalendarPermissionStatus(),
      ]);
      setPermStatus(status);
      setCalPermStatus(calStatus);
    })();
  }, []);

  const updateReminders = (patch: Partial<AppSettings['reminders']>) => {
    onUpdateSettings({
      ...settings,
      reminders: {
        ...reminders,
        ...patch,
      },
    });
  };

  const leadOptions = useMemo(() => {
    const presetValues = new Set(LEAD_PRESETS.map((p) => p.value));
    const customOpts = reminders.leadHours
      .filter((h) => !presetValues.has(h))
      .map((h) => ({
        value: h,
        label: formatHourTag(h),
        group: '自定义',
      }));
    return [...LEAD_PRESETS, ...customOpts];
  }, [reminders.leadHours]);

  const leadSummary = useMemo(() => {
    if (reminders.leadHours.length === 0) return '点击选择提醒时间点';
    const sorted = [...reminders.leadHours].sort((a, b) => a - b);
    return sorted.map(formatHourTag).join('、');
  }, [reminders.leadHours]);

  const timeOptions = useMemo(() => {
    const exists = TODAY_TIME_OPTIONS.some(
      (o) => o.value === reminders.todayAlertTime
    );
    if (exists || !reminders.todayAlertTime) return TODAY_TIME_OPTIONS;
    return [
      { value: reminders.todayAlertTime, label: `${reminders.todayAlertTime}（自定义）` },
      ...TODAY_TIME_OPTIONS,
    ];
  }, [reminders.todayAlertTime]);

  const handleRequestPermission = async () => {
    setFeedback(null);
    const nextPerm = await requestNotificationPermission();
    setPermStatus(nextPerm);
    if (nextPerm === 'granted') {
      updateReminders({ enabled: true });
      setFeedback({
        ok: true,
        text: '已获得系统通知权限，临近截止提醒已自动开启！',
      });
    } else if (nextPerm === 'denied') {
      setFeedback({
        ok: false,
        text: '通知权限已被拒绝，请在浏览器地址栏设置或手机系统通知设置中手动开启。',
      });
    } else {
      setFeedback({
        ok: false,
        text: '当前环境暂不支持系统通知。',
      });
    }
  };

  const handleToggleEnabled = async (nextVal: boolean) => {
    setFeedback(null);
    if (nextVal && permStatus !== 'granted') {
      const granted = await requestNotificationPermission();
      setPermStatus(granted);
      if (granted !== 'granted') {
        setFeedback({
          ok: false,
          text: '开启提醒需要先允许系统通知权限。',
        });
        return;
      }
    }
    updateReminders({ enabled: nextVal });
  };

  const handleToggleLeadHour = (hours: number) => {
    const exists = reminders.leadHours.includes(hours);
    if (exists) {
      if (reminders.leadHours.length <= 1 && !reminders.todayAlertEnabled) {
        Alert.alert('提示', '请至少保留一个提醒时间点');
        return;
      }
      updateReminders({
        leadHours: reminders.leadHours.filter((h) => h !== hours),
      });
    } else {
      const next = [...reminders.leadHours, hours].sort((a, b) => b - a);
      updateReminders({ leadHours: next });
    }
  };

  const handleAddCustomHours = () => {
    const num = Number(customHoursInput.trim());
    if (Number.isNaN(num) || num < 0.25 || num > 72) {
      setFeedback({
        ok: false,
        text: '请输入 0.25 ~ 72 之间的小时数（如 0.5 表示 30 分钟，4 表示 4 小时前）。',
      });
      return;
    }
    const rounded = Math.round(num * 100) / 100;
    if (!reminders.leadHours.includes(rounded)) {
      const next = [...reminders.leadHours, rounded].sort((a, b) => b - a);
      updateReminders({ leadHours: next });
    }
    setCustomHoursInput('');
    setFeedback(null);
  };

  const handleSendTest = async () => {
    const res = await sendTestNotification();
    const updatedPerm = await getNotificationPermissionStatus();
    setPermStatus(updatedPerm);
    setFeedback({ ok: res.ok, text: res.message });
  };

  const handleToggleCalendarSync = async (nextVal: boolean) => {
    setCalFeedback(null);
    if (nextVal && Platform.OS !== 'web' && calPermStatus !== 'granted') {
      const granted = await requestCalendarPermission();
      setCalPermStatus(granted);
      if (granted !== 'granted') {
        setCalFeedback({
          ok: false,
          text: '未获得系统日历权限，请在手机系统设置中开启日历访问权限。',
        });
        return;
      }
    }
    updateReminders({ syncToCalendar: nextVal });
  };

  const handleSyncAllCalendarNow = async () => {
    setSyncingCal(true);
    setCalFeedback(null);
    try {
      const res = await onSyncAllCalendar();
      const updated = await getCalendarPermissionStatus();
      setCalPermStatus(updated);
      setCalFeedback({ ok: res.ok, text: res.message });
    } finally {
      setSyncingCal(false);
    }
  };

  const permBadge =
    permStatus === 'granted'
      ? { bg: colors.successSoft, text: colors.successText, label: '已授权通知' }
      : permStatus === 'denied'
        ? { bg: colors.dangerSoft, text: colors.dangerText, label: '权限被拒绝' }
        : permStatus === 'unsupported'
          ? { bg: colors.surfaceMuted, text: colors.textMuted, label: '暂不支持' }
          : { bg: colors.warningSoft, text: colors.warningText, label: '待授权' };

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <View
        style={[
          styles.header,
          {
            backgroundColor: colors.surface,
            borderBottomColor: colors.border,
          },
        ]}
      >
        <TouchableOpacity
          style={styles.backBtn}
          onPress={onBack}
          activeOpacity={0.75}
        >
          <Ionicons name="chevron-back" size={22} color={colors.textPrimary} />
          <Text
            style={[
              styles.backText,
              { color: colors.textPrimary, fontSize: fs(15) },
            ]}
          >
            设置
          </Text>
        </TouchableOpacity>
        <Text
          style={[
            styles.headerTitle,
            { color: colors.textPrimary, fontSize: fs(16.5) },
          ]}
        >
          提醒与日历
        </Text>
        <View style={styles.headerRightSpacer} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* 卡片 1：通知权限与总开关 */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.rowBetween}>
            <View style={styles.titleIconRow}>
              <Ionicons
                name="notifications-outline"
                size={18}
                color={colors.primary}
              />
              <Text
                style={[
                  styles.sectionTitle,
                  { color: colors.textPrimary, fontSize: fs(15) },
                ]}
              >
                通知提醒
              </Text>
            </View>
            <View style={[styles.badge, { backgroundColor: permBadge.bg }]}>
              <Text
                style={[
                  styles.badgeText,
                  { color: permBadge.text, fontSize: fs(11.5) },
                ]}
              >
                {permBadge.label}
              </Text>
            </View>
          </View>

          <View style={styles.switchRow}>
            <Text
              style={[
                styles.switchTitle,
                { flex: 1, color: colors.textPrimary, fontSize: fs(14) },
              ]}
            >
              开启截止提醒
            </Text>
            <Switch
              value={reminders.enabled}
              onValueChange={handleToggleEnabled}
              trackColor={{ false: colors.borderStrong, true: '#93C5FD' }}
              thumbColor={reminders.enabled ? colors.primary : '#F8FAFC'}
            />
          </View>

          <View style={styles.actionRow}>
            {permStatus !== 'granted' && (
              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  { backgroundColor: colors.primary },
                ]}
                onPress={handleRequestPermission}
              >
                <Ionicons
                  name="shield-checkmark-outline"
                  size={16}
                  color="#FFFFFF"
                />
                <Text style={[styles.primaryBtnText, { fontSize: fs(13.5) }]}>
                  授权系统通知权限
                </Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={[
                styles.secondaryBtn,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  flex: permStatus === 'granted' ? 1 : undefined,
                },
              ]}
              onPress={handleSendTest}
            >
              <Ionicons
                name="paper-plane-outline"
                size={15}
                color={colors.primary}
              />
              <Text
                style={[
                  styles.secondaryBtnText,
                  { color: colors.primary, fontSize: fs(13) },
                ]}
              >
                发送测试通知
              </Text>
            </TouchableOpacity>
          </View>

          {feedback && (
            <View
              style={[
                styles.feedbackBox,
                {
                  backgroundColor: feedback.ok
                    ? colors.successSoft
                    : colors.dangerSoft,
                  borderColor: feedback.ok ? colors.success : colors.danger,
                },
              ]}
            >
              <Ionicons
                name={feedback.ok ? 'checkmark-circle' : 'alert-circle'}
                size={16}
                color={feedback.ok ? colors.success : colors.danger}
              />
              <Text
                style={{
                  flex: 1,
                  fontSize: fs(12.5),
                  color: feedback.ok ? colors.successText : colors.dangerText,
                  lineHeight: 18,
                }}
              >
                {feedback.text}
              </Text>
            </View>
          )}
        </View>

        {/* 卡片 2：同步到手机系统日历（关闭后台也能准时提醒） */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.rowBetween}>
            <View style={styles.titleIconRow}>
              <Ionicons
                name="calendar-outline"
                size={18}
                color={colors.primary}
              />
              <Text
                style={[
                  styles.sectionTitle,
                  { color: colors.textPrimary, fontSize: fs(15) },
                ]}
              >
                系统日历同步
              </Text>
            </View>
            <View
              style={[
                styles.badge,
                {
                  backgroundColor:
                    calPermStatus === 'granted'
                      ? colors.successSoft
                      : calPermStatus === 'web-ics'
                        ? colors.primarySoft
                        : colors.warningSoft,
                },
              ]}
            >
              <Text
                style={[
                  styles.badgeText,
                  {
                    fontSize: fs(11.5),
                    color:
                      calPermStatus === 'granted'
                        ? colors.successText
                        : calPermStatus === 'web-ics'
                          ? colors.primary
                          : colors.warningText,
                  },
                ]}
              >
                {calPermStatus === 'granted'
                  ? '已授权日历'
                  : calPermStatus === 'web-ics'
                    ? '支持 .ics 导出'
                    : '待授权'}
              </Text>
            </View>
          </View>

          {Platform.OS !== 'web' && (
            <View style={styles.switchRow}>
              <Text
                style={[
                  styles.switchTitle,
                  { flex: 1, color: colors.textPrimary, fontSize: fs(14) },
                ]}
              >
                自动写入系统日历
              </Text>
              <Switch
                value={reminders.syncToCalendar}
                onValueChange={handleToggleCalendarSync}
                trackColor={{ false: colors.borderStrong, true: '#93C5FD' }}
                thumbColor={
                  reminders.syncToCalendar ? colors.primary : '#F8FAFC'
                }
              />
            </View>
          )}

          <TouchableOpacity
            style={[
              styles.secondaryBtn,
              {
                backgroundColor: colors.primarySoft,
                borderColor: colors.primary,
              },
            ]}
            onPress={handleSyncAllCalendarNow}
            disabled={syncingCal}
          >
            {syncingCal ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Ionicons
                name="sync-outline"
                size={16}
                color={colors.primary}
              />
            )}
            <Text
              style={[
                styles.secondaryBtnText,
                { color: colors.primary, fontSize: fs(13) },
              ]}
            >
              {syncingCal
                ? '同步中...'
                : Platform.OS === 'web'
                  ? '导出 .ics 日历文件'
                  : '同步全部到系统日历'}
            </Text>
          </TouchableOpacity>

          {calFeedback && (
            <View
              style={[
                styles.feedbackBox,
                {
                  backgroundColor: calFeedback.ok
                    ? colors.successSoft
                    : colors.dangerSoft,
                  borderColor: calFeedback.ok ? colors.success : colors.danger,
                },
              ]}
            >
              <Ionicons
                name={calFeedback.ok ? 'checkmark-circle' : 'alert-circle'}
                size={16}
                color={calFeedback.ok ? colors.success : colors.danger}
              />
              <Text
                style={{
                  flex: 1,
                  fontSize: fs(12.5),
                  color: calFeedback.ok ? colors.successText : colors.dangerText,
                  lineHeight: 18,
                }}
              >
                {calFeedback.text}
              </Text>
            </View>
          )}
        </View>

        {/* 卡片 3：悬浮层多选临近提醒时长 + 当日提醒 */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.titleIconRow}>
            <Ionicons name="alarm-outline" size={18} color={colors.danger} />
            <Text
              style={[
                styles.sectionTitle,
                { color: colors.textPrimary, fontSize: fs(15) },
              ]}
            >
              提醒时间
            </Text>
          </View>

          <MultiSelectDropdown
            label="提前提醒"
            modalTitle="选择提前提醒时间"
            summaryText={leadSummary}
            options={leadOptions}
            selectedValues={reminders.leadHours}
            onToggle={handleToggleLeadHour}
            footerContent={
              <View style={styles.customRow}>
                <TextInput
                  style={[
                    styles.input,
                    {
                      flex: 1,
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                      color: colors.textPrimary,
                      fontSize: fs(13),
                    },
                  ]}
                  value={customHoursInput}
                  onChangeText={setCustomHoursInput}
                  placeholder="自定义小时（如 0.5 / 4）"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="decimal-pad"
                />
                <TouchableOpacity
                  style={[styles.addBtn, { backgroundColor: colors.textPrimary }]}
                  onPress={handleAddCustomHours}
                >
                  <Text
                    style={{
                      color: colors.surface,
                      fontWeight: '700',
                      fontSize: fs(13),
                    }}
                  >
                    添加
                  </Text>
                </TouchableOpacity>
              </View>
            }
          />

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <View style={styles.switchRow}>
            <Text
              style={[
                styles.switchTitle,
                { flex: 1, color: colors.textPrimary, fontSize: fs(14) },
              ]}
            >
              当日提醒
            </Text>
            <Switch
              value={reminders.todayAlertEnabled}
              onValueChange={(v) => updateReminders({ todayAlertEnabled: v })}
              trackColor={{ false: colors.borderStrong, true: '#93C5FD' }}
              thumbColor={
                reminders.todayAlertEnabled ? colors.primary : '#F8FAFC'
              }
            />
          </View>

          {reminders.todayAlertEnabled && (
            <SelectDropdown
              label="当日提醒时刻"
              modalTitle="选择提醒时刻"
              value={reminders.todayAlertTime}
              options={timeOptions}
              onSelect={(v) => updateReminders({ todayAlertTime: v })}
            />
          )}
        </View>

        {/* 卡片 3：排程状态 */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.rowBetween}>
            <Text
              style={[
                styles.sectionTitle,
                { color: colors.textPrimary, fontSize: fs(14.5) },
              ]}
            >
              排程状态
            </Text>
            <TouchableOpacity onPress={onResync}>
              <Text
                style={{
                  color: colors.primary,
                  fontWeight: '700',
                  fontSize: fs(12.5),
                }}
              >
                刷新
              </Text>
            </TouchableOpacity>
          </View>
          <Text
            style={[
              styles.subHint,
              { color: colors.textSecondary, fontSize: fs(12.5) },
            ]}
          >
            {!reminders.enabled
              ? '未开启'
              : permStatus !== 'granted'
                ? '待授权通知权限'
                : syncSummary.scheduledCount > 0
                  ? `已排程 ${syncSummary.scheduledCount} 条${
                      syncSummary.nextFireLabel
                        ? ` · 下次 ${syncSummary.nextFireLabel}`
                        : ''
                    }`
                  : '暂无待提醒事项'}
          </Text>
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
    paddingHorizontal: 12,
    paddingVertical: 13,
    borderBottomWidth: 1,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 2,
    paddingRight: 8,
    minWidth: 68,
  },
  backText: {
    fontWeight: '600',
  },
  headerTitle: {
    fontWeight: '800',
  },
  headerRightSpacer: {
    minWidth: 68,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 14,
    paddingBottom: 36,
    gap: 14,
  },
  card: {
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    gap: 12,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  sectionTitle: {
    fontWeight: '800',
  },
  badge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 99,
  },
  badgeText: {
    fontWeight: '700',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  switchTitle: {
    fontWeight: '700',
  },
  switchDesc: {
    lineHeight: 17,
  },
  divider: {
    height: 1,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 11,
  },
  primaryBtnText: {
    fontWeight: '700',
    color: '#FFFFFF',
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 11,
    borderWidth: 1,
  },
  secondaryBtnText: {
    fontWeight: '700',
  },
  feedbackBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 11,
    borderRadius: 11,
    borderWidth: 1,
  },
  subHint: {
    lineHeight: 19,
  },
  customRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  input: {
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  addBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 11,
  },
});
