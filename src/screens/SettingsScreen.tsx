import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { SelectDropdown } from '../components/SelectDropdown';
import { getProviderPreset } from '../constants/aiProviders';
import { APP_VERSION } from '../constants/appVersion';
import {
  getUserIdentityPreset,
  USER_IDENTITY_PRESETS,
} from '../constants/userIdentities';
import { useAppTheme } from '../context/AppThemeContext';
import {
  buildSafeBackupJson,
  buildTasksCsv,
  buildTasksMarkdown,
  exportContent,
  parseBackupJson,
  ParsedBackupResult,
} from '../services/backupService';
import { ReminderSyncSummary } from '../services/notificationService';
import {
  RemoteReleaseInfo,
  UpdateCheckResult,
} from '../services/updateService';
import {
  AppSettings,
  FontSizeLevel,
  TableDensity,
  TaskItem,
  ThemeMode,
} from '../types';
import { AIConfigScreen } from './AIConfigScreen';
import { ReminderSettingsScreen } from './ReminderSettingsScreen';

export type SettingsSubPage =
  | 'main'
  | 'identity'
  | 'ai'
  | 'reminders'
  | 'appearance'
  | 'basic'
  | 'backup'
  | 'updates';

interface SettingsScreenProps {
  settings: AppSettings;
  tasks: TaskItem[];
  completedCount: number;
  subPage: SettingsSubPage;
  syncSummary: ReminderSyncSummary;
  availableRelease: RemoteReleaseInfo | null;
  onSetSubPage: (page: SettingsSubPage) => void;
  onUpdateSettings: (next: AppSettings) => void;
  onResyncNotifications: () => void;
  onSyncAllCalendar: () => Promise<{ ok: boolean; message: string }>;
  onOpenPermissions: () => void;
  onCheckUpdate: (customUrl?: string) => Promise<UpdateCheckResult>;
  onOpenUpdateModal: () => void;
  onImportBackup: (data: ParsedBackupResult, mode: 'merge' | 'replace') => void;
  onLoadSampleData: () => void;
  onClearCompleted: () => void;
  onClearAllTasks: () => void;
}

const THEME_OPTIONS: Array<{ value: ThemeMode; label: string }> = [
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
  { value: 'system', label: '跟随系统' },
];

const FONT_OPTIONS: Array<{ value: FontSizeLevel; label: string }> = [
  { value: 'small', label: '小' },
  { value: 'medium', label: '标准' },
  { value: 'large', label: '大' },
  { value: 'xlarge', label: '特大' },
];

const DENSITY_OPTIONS: Array<{ value: TableDensity; label: string }> = [
  { value: 'compact', label: '紧凑' },
  { value: 'comfortable', label: '舒适' },
];

const AUTO_CLEAN_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 7, label: '7 天后' },
  { value: 14, label: '14 天后' },
  { value: 30, label: '30 天后' },
  { value: 0, label: '不自动删除' },
];

const THEME_LABEL: Record<ThemeMode, string> = {
  light: '浅色',
  dark: '深色',
  system: '跟随系统',
};

const FONT_LABEL: Record<FontSizeLevel, string> = {
  small: '小字号',
  medium: '标准',
  large: '大字号',
  xlarge: '特大',
};

const DENSITY_LABEL: Record<TableDensity, string> = {
  compact: '紧凑',
  comfortable: '舒适',
};

function SubPageHeader({
  title,
  onBack,
}: {
  title: string;
  onBack: () => void;
}) {
  const { colors, fs } = useAppTheme();
  return (
    <View
      style={[
        styles.subHeader,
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
          styles.subHeaderTitle,
          { color: colors.textPrimary, fontSize: fs(16.5) },
        ]}
      >
        {title}
      </Text>
      <View style={styles.headerRightSpacer} />
    </View>
  );
}

export function SettingsScreen({
  settings,
  tasks,
  completedCount,
  subPage,
  syncSummary,
  availableRelease,
  onSetSubPage,
  onUpdateSettings,
  onResyncNotifications,
  onSyncAllCalendar,
  onOpenPermissions,
  onCheckUpdate,
  onOpenUpdateModal,
  onImportBackup,
  onLoadSampleData,
  onClearCompleted,
  onClearAllTasks,
}: SettingsScreenProps) {
  const { colors, fs } = useAppTheme();

  const [newCategory, setNewCategory] = useState('');
  const [backupFeedback, setBackupFeedback] = useState<string>('');
  const [importModalVisible, setImportModalVisible] = useState(false);
  const [importJsonText, setImportJsonText] = useState('');
  const [importError, setImportError] = useState('');
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateStatusMsg, setUpdateStatusMsg] = useState('');
  const [updateStatusOk, setUpdateStatusOk] = useState<boolean | null>(null);

  const activeIdentity = getUserIdentityPreset(settings.profile.identityId);
  const activePreset = getProviderPreset(settings.ai.activeProviderId);
  const activeConfig = settings.ai.providers[settings.ai.activeProviderId];
  const hasApiKey =
    Boolean(activeConfig?.apiKey?.trim()) ||
    activeConfig?.baseUrl?.includes('localhost') ||
    activeConfig?.baseUrl?.includes('127.0.0.1');

  const shortestLead =
    settings.reminders.leadHours.length > 0
      ? Math.min(...settings.reminders.leadHours)
      : 6;
  const shortestLabel =
    shortestLead < 1
      ? `${Math.round(shortestLead * 60)} 分钟前`
      : `${shortestLead} 小时前`;

  const appearanceSummary = `${THEME_LABEL[settings.appearance.themeMode]} · ${FONT_LABEL[settings.appearance.fontSize]} · ${DENSITY_LABEL[settings.appearance.tableDensity]}`;
  const autoCleanLabel =
    settings.basic.autoCleanCompletedDays > 0
      ? `已完成 ${settings.basic.autoCleanCompletedDays} 天自动清理`
      : '不自动清理';
  const basicSummary = `${autoCleanLabel} · ${settings.basic.categories.length} 个标签`;
  const backupSummary = `共 ${tasks.length} 条事项`;

  const updateProfile = (patch: Partial<AppSettings['profile']>) => {
    onUpdateSettings({
      ...settings,
      profile: { ...settings.profile, ...patch },
    });
  };

  const handleAppendQuickFocus = (chip: string) => {
    const current = settings.profile.customFocus.trim();
    if (current.includes(chip)) return;
    updateProfile({
      customFocus: current ? `${current}；${chip}` : chip,
    });
  };

  const updateBasic = (patch: Partial<AppSettings['basic']>) => {
    onUpdateSettings({
      ...settings,
      basic: { ...settings.basic, ...patch },
    });
  };

  const updateAppearance = (patch: Partial<AppSettings['appearance']>) => {
    onUpdateSettings({
      ...settings,
      appearance: { ...settings.appearance, ...patch },
    });
  };

  const updateUpdates = (patch: Partial<AppSettings['updates']>) => {
    onUpdateSettings({
      ...settings,
      updates: { ...settings.updates, ...patch },
    });
  };

  const handleManualCheckUpdate = async () => {
    setCheckingUpdate(true);
    setUpdateStatusMsg('');
    setUpdateStatusOk(null);
    try {
      const res = await onCheckUpdate(settings.updates.manifestUrl);
      setUpdateStatusMsg(res.message);
      setUpdateStatusOk(
        res.status === 'update-available' || res.status === 'up-to-date'
      );
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleAddCategory = () => {
    const trimmed = newCategory.trim();
    if (!trimmed) return;
    if (settings.basic.categories.includes(trimmed)) {
      setNewCategory('');
      return;
    }
    updateBasic({ categories: [...settings.basic.categories, trimmed] });
    setNewCategory('');
  };

  const handleRemoveCategory = (cat: string) => {
    if (settings.basic.categories.length <= 1) {
      Alert.alert('提示', '至少保留一个分类标签');
      return;
    }
    updateBasic({
      categories: settings.basic.categories.filter((c) => c !== cat),
    });
  };

  const handleExportCsv = async () => {
    const csv = buildTasksCsv(tasks);
    const stamp = new Date().toISOString().slice(0, 10);
    const res = await exportContent(
      csv,
      `拾刻_事项表_${stamp}.csv`,
      'text/csv;charset=utf-8'
    );
    setBackupFeedback(res.message);
  };

  const handleExportMarkdown = async () => {
    const md = buildTasksMarkdown(tasks);
    const stamp = new Date().toISOString().slice(0, 10);
    const res = await exportContent(
      md,
      `拾刻_事项表_${stamp}.md`,
      'text/markdown;charset=utf-8'
    );
    setBackupFeedback(res.message);
  };

  const handleExportJson = async () => {
    const json = buildSafeBackupJson(tasks, settings);
    const stamp = new Date().toISOString().slice(0, 10);
    const res = await exportContent(
      json,
      `拾刻_安全备份_${stamp}.json`,
      'application/json;charset=utf-8'
    );
    setBackupFeedback(`${res.message}（已自动剔除 API Key）`);
  };

  const handlePickWebJsonFile = () => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        setImportJsonText(String(reader.result || ''));
        setImportError('');
      };
      reader.readAsText(file);
    };
    input.click();
  };

  const handlePasteBackup = async () => {
    try {
      const clip = await Clipboard.getStringAsync();
      if (clip && clip.trim()) {
        setImportJsonText(clip.trim());
        setImportError('');
      }
    } catch {
      setImportError('读取剪贴板失败，请直接粘贴文本');
    }
  };

  const handleConfirmImport = (mode: 'merge' | 'replace') => {
    setImportError('');
    try {
      const parsed = parseBackupJson(importJsonText);
      onImportBackup(parsed, mode);
      setImportModalVisible(false);
      setImportJsonText('');
      setBackupFeedback(
        `已成功${mode === 'merge' ? '合并导入' : '覆盖恢复'} ${parsed.tasks.length} 条事项备份。`
      );
    } catch (err) {
      setImportError(err instanceof Error ? err.message : '导入失败');
    }
  };

  const confirmAction = (title: string, msg: string, action: () => void) => {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(`${title}\n\n${msg}`)) {
        action();
      }
      return;
    }
    Alert.alert(title, msg, [
      { text: '取消', style: 'cancel' },
      { text: '确定', style: 'destructive', onPress: action },
    ]);
  };

  // --- 子页：AI 模型与接口配置 ---
  if (subPage === 'ai') {
    return (
      <AIConfigScreen
        settings={settings}
        onUpdateSettings={onUpdateSettings}
        onBack={() => onSetSubPage('main')}
      />
    );
  }

  // --- 子页：提醒自定义 ---
  if (subPage === 'reminders') {
    return (
      <ReminderSettingsScreen
        settings={settings}
        syncSummary={syncSummary}
        onUpdateSettings={onUpdateSettings}
        onResync={onResyncNotifications}
        onSyncAllCalendar={onSyncAllCalendar}
        onBack={() => onSetSubPage('main')}
      />
    );
  }

  // --- 子页：版本更新 ---
  if (subPage === 'updates') {
    return (
      <View style={[styles.container, { backgroundColor: colors.bg }]}>
        <SubPageHeader
          title="版本更新"
          onBack={() => onSetSubPage('main')}
        />
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.switchRow}>
              <View style={{ gap: 2 }}>
                <Text
                  style={{
                    color: colors.textPrimary,
                    fontSize: fs(16),
                    fontWeight: '800',
                  }}
                >
                  拾刻 v{APP_VERSION}
                </Text>
                <Text style={{ color: colors.textMuted, fontSize: fs(12) }}>
                  {availableRelease
                    ? `有新版本 v${availableRelease.version}`
                    : '当前版本'}
                </Text>
              </View>
              {availableRelease ? (
                <TouchableOpacity
                  style={[
                    styles.addTagBtn,
                    { backgroundColor: colors.primary },
                  ]}
                  onPress={onOpenUpdateModal}
                >
                  <Text
                    style={{
                      color: '#FFFFFF',
                      fontSize: fs(13),
                      fontWeight: '700',
                    }}
                  >
                    立即更新
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>

            <TouchableOpacity
              style={[
                styles.importBtn,
                {
                  backgroundColor: colors.primary,
                  flexDirection: 'row',
                  gap: 7,
                  opacity: checkingUpdate ? 0.72 : 1,
                },
              ]}
              onPress={() => void handleManualCheckUpdate()}
              disabled={checkingUpdate}
              activeOpacity={0.85}
            >
              {checkingUpdate ? (
                <>
                  <ActivityIndicator size="small" color="#FFFFFF" />
                  <Text
                    style={{
                      color: '#FFFFFF',
                      fontWeight: '700',
                      fontSize: fs(14),
                    }}
                  >
                    检查中...
                  </Text>
                </>
              ) : (
                <>
                  <Ionicons name="refresh-outline" size={17} color="#FFFFFF" />
                  <Text
                    style={{
                      color: '#FFFFFF',
                      fontWeight: '700',
                      fontSize: fs(14),
                    }}
                  >
                    检查更新
                  </Text>
                </>
              )}
            </TouchableOpacity>

            {!!updateStatusMsg && (
              <View
                style={[
                  styles.feedbackBanner,
                  {
                    backgroundColor:
                      updateStatusOk === false
                        ? colors.warningSoft
                        : colors.successSoft,
                    borderColor:
                      updateStatusOk === false ? colors.warning : colors.success,
                  },
                ]}
              >
                <Ionicons
                  name={
                    updateStatusOk === false
                      ? 'information-circle'
                      : 'checkmark-circle'
                  }
                  size={15}
                  color={
                    updateStatusOk === false ? colors.warning : colors.success
                  }
                />
                <Text
                  style={{
                    flex: 1,
                    fontSize: fs(12),
                    color:
                      updateStatusOk === false
                        ? colors.warningText
                        : colors.successText,
                  }}
                >
                  {updateStatusMsg}
                </Text>
              </View>
            )}
          </View>

          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.switchRow}>
              <Text
                style={[
                  styles.switchTitle,
                  { flex: 1, color: colors.textPrimary, fontSize: fs(14) },
                ]}
              >
                启动时自动检查更新
              </Text>
              <Switch
                value={settings.updates.autoCheckOnLaunch}
                onValueChange={(v) => updateUpdates({ autoCheckOnLaunch: v })}
                trackColor={{ false: colors.borderStrong, true: '#93C5FD' }}
                thumbColor={
                  settings.updates.autoCheckOnLaunch ? colors.primary : '#F8FAFC'
                }
              />
            </View>

            <View style={[styles.divider, { backgroundColor: colors.border }]} />

            <Text
              style={[
                styles.fieldLabel,
                { color: colors.textSecondary, fontSize: fs(12.5) },
              ]}
            >
              更新源地址（version.json 或 GitHub Releases API）
            </Text>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  color: colors.textPrimary,
                  fontSize: fs(13),
                },
              ]}
              value={settings.updates.manifestUrl}
              onChangeText={(v) => {
                updateUpdates({ manifestUrl: v });
                setUpdateStatusMsg('');
              }}
              placeholder="https://.../version.json"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
        </ScrollView>
      </View>
    );
  }

  // --- 子页：我的身份 ---
  if (subPage === 'identity') {
    return (
      <View style={[styles.container, { backgroundColor: colors.bg }]}>
        <SubPageHeader
          title="我的身份"
          onBack={() => onSetSubPage('main')}
        />
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <SelectDropdown
              label="当前身份"
              value={settings.profile.identityId}
              options={USER_IDENTITY_PRESETS.map((p) => ({
                value: p.id,
                label: p.name,
                subtitle: p.subtitle,
              }))}
              onSelect={(id) => updateProfile({ identityId: id })}
            />
          </View>

          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text
              style={[
                styles.fieldLabel,
                { color: colors.textSecondary, fontSize: fs(13) },
              ]}
            >
              个人偏好（可选）
            </Text>
            <View style={styles.tagWrap}>
              {activeIdentity.quickFocusChips.map((chip) => (
                <TouchableOpacity
                  key={chip}
                  style={[
                    styles.tagItem,
                    {
                      backgroundColor: colors.primarySoft,
                      borderColor: colors.primary,
                    },
                  ]}
                  onPress={() => handleAppendQuickFocus(chip)}
                >
                  <Ionicons name="add" size={13} color={colors.primary} />
                  <Text
                    style={{
                      fontSize: fs(12),
                      fontWeight: '600',
                      color: colors.primary,
                    }}
                  >
                    {chip}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  color: colors.textPrimary,
                  fontSize: fs(13.5),
                  minHeight: 84,
                  textAlignVertical: 'top',
                },
              ]}
              value={settings.profile.customFocus}
              onChangeText={(v) => updateProfile({ customFocus: v })}
              placeholder="如：关注竞赛截止时间和文件命名格式"
              placeholderTextColor={colors.textMuted}
              multiline
            />
          </View>
        </ScrollView>
      </View>
    );
  }

  // --- 子页：外观 ---
  if (subPage === 'appearance') {
    return (
      <View style={[styles.container, { backgroundColor: colors.bg }]}>
        <SubPageHeader
          title="外观"
          onBack={() => onSetSubPage('main')}
        />
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <SelectDropdown
              label="主题"
              value={settings.appearance.themeMode}
              options={THEME_OPTIONS}
              onSelect={(v) => updateAppearance({ themeMode: v })}
            />

            <View style={[styles.divider, { backgroundColor: colors.border }]} />

            <SelectDropdown
              label="字体大小"
              value={settings.appearance.fontSize}
              options={FONT_OPTIONS}
              onSelect={(v) => updateAppearance({ fontSize: v })}
            />

            <View style={[styles.divider, { backgroundColor: colors.border }]} />

            <SelectDropdown
              label="表格密度"
              value={settings.appearance.tableDensity}
              options={DENSITY_OPTIONS}
              onSelect={(v) => updateAppearance({ tableDensity: v })}
            />
          </View>
        </ScrollView>
      </View>
    );
  }

  // --- 子页：表格与标签 ---
  if (subPage === 'basic') {
    return (
      <View style={[styles.container, { backgroundColor: colors.bg }]}>
        <SubPageHeader
          title="表格与标签"
          onBack={() => onSetSubPage('main')}
        />
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.switchRow}>
              <Text
                style={[
                  styles.switchTitle,
                  { flex: 1, color: colors.textPrimary, fontSize: fs(14) },
                ]}
              >
                已完成事项自动沉底
              </Text>
              <Switch
                value={settings.basic.sinkCompleted}
                onValueChange={(v) => updateBasic({ sinkCompleted: v })}
                trackColor={{ false: colors.borderStrong, true: '#93C5FD' }}
                thumbColor={
                  settings.basic.sinkCompleted ? colors.primary : '#F8FAFC'
                }
              />
            </View>

            <View style={[styles.divider, { backgroundColor: colors.border }]} />

            <View style={styles.switchRow}>
              <Text
                style={[
                  styles.switchTitle,
                  { flex: 1, color: colors.textPrimary, fontSize: fs(14) },
                ]}
              >
                首页隐藏已完成事项
              </Text>
              <Switch
                value={settings.basic.hideCompleted}
                onValueChange={(v) => updateBasic({ hideCompleted: v })}
                trackColor={{ false: colors.borderStrong, true: '#93C5FD' }}
                thumbColor={
                  settings.basic.hideCompleted ? colors.primary : '#F8FAFC'
                }
              />
            </View>

            <View style={[styles.divider, { backgroundColor: colors.border }]} />

            <View style={styles.switchRow}>
              <Text
                style={[
                  styles.switchTitle,
                  { flex: 1, color: colors.textPrimary, fontSize: fs(14) },
                ]}
              >
                显示顶部统计概览
              </Text>
              <Switch
                value={settings.basic.showStatsBanner}
                onValueChange={(v) => updateBasic({ showStatsBanner: v })}
                trackColor={{ false: colors.borderStrong, true: '#93C5FD' }}
                thumbColor={
                  settings.basic.showStatsBanner ? colors.primary : '#F8FAFC'
                }
              />
            </View>

            <View style={[styles.divider, { backgroundColor: colors.border }]} />

            <SelectDropdown
              label="已完成任务自动清理"
              value={settings.basic.autoCleanCompletedDays}
              options={AUTO_CLEAN_OPTIONS}
              onSelect={(v) => updateBasic({ autoCleanCompletedDays: v })}
            />
          </View>

          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text
              style={[
                styles.fieldLabel,
                { color: colors.textSecondary, fontSize: fs(13) },
              ]}
            >
              分类标签
            </Text>
            <View style={styles.tagWrap}>
              {settings.basic.categories.map((cat) => (
                <View
                  key={cat}
                  style={[
                    styles.tagItem,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.tagItemText,
                      { color: colors.textPrimary, fontSize: fs(12.5) },
                    ]}
                  >
                    {cat}
                  </Text>
                  <TouchableOpacity
                    onPress={() => handleRemoveCategory(cat)}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    <Ionicons name="close" size={14} color={colors.textMuted} />
                  </TouchableOpacity>
                </View>
              ))}
            </View>
            <View style={styles.addTagRow}>
              <TextInput
                style={[
                  styles.input,
                  {
                    flex: 1,
                    backgroundColor: colors.surfaceMuted,
                    borderColor: colors.border,
                    color: colors.textPrimary,
                    fontSize: fs(13.5),
                  },
                ]}
                value={newCategory}
                onChangeText={setNewCategory}
                placeholder="新增标签"
                placeholderTextColor={colors.textMuted}
                onSubmitEditing={handleAddCategory}
              />
              <TouchableOpacity
                style={[
                  styles.addTagBtn,
                  { backgroundColor: colors.textPrimary },
                ]}
                onPress={handleAddCategory}
              >
                <Text
                  style={[
                    styles.addTagBtnText,
                    { color: colors.surface, fontSize: fs(13) },
                  ]}
                >
                  添加
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </View>
    );
  }

  // --- 子页：数据与备份 ---
  if (subPage === 'backup') {
    return (
      <View style={[styles.container, { backgroundColor: colors.bg }]}>
        <SubPageHeader
          title="数据与备份"
          onBack={() => onSetSubPage('main')}
        />
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text
              style={[
                styles.subHint,
                { color: colors.textSecondary, fontSize: fs(12.5) },
              ]}
            >
              共 {tasks.length} 条事项（已完成 {completedCount} 条）
            </Text>

            <View style={styles.dataBtnRow}>
              <TouchableOpacity
                style={[
                  styles.dataBtn,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderColor: colors.border,
                  },
                ]}
                onPress={handleExportCsv}
              >
                <Ionicons
                  name="grid-outline"
                  size={15}
                  color={colors.success}
                />
                <Text
                  style={[
                    styles.dataBtnText,
                    { color: colors.textPrimary, fontSize: fs(12.5) },
                  ]}
                >
                  导出 CSV
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.dataBtn,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderColor: colors.border,
                  },
                ]}
                onPress={handleExportMarkdown}
              >
                <Ionicons
                  name="document-text-outline"
                  size={15}
                  color={colors.primary}
                />
                <Text
                  style={[
                    styles.dataBtnText,
                    { color: colors.textPrimary, fontSize: fs(12.5) },
                  ]}
                >
                  导出 Markdown
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.dataBtn,
                  {
                    backgroundColor: colors.primarySoft,
                    borderColor: colors.primary,
                  },
                ]}
                onPress={handleExportJson}
              >
                <Ionicons
                  name="download-outline"
                  size={15}
                  color={colors.primary}
                />
                <Text
                  style={[
                    styles.dataBtnText,
                    { color: colors.primary, fontSize: fs(12.5) },
                  ]}
                >
                  导出 JSON
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.dataBtn,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderColor: colors.border,
                  },
                ]}
                onPress={() => {
                  setImportError('');
                  setImportModalVisible(true);
                }}
              >
                <Ionicons name="push-outline" size={15} color={colors.purple} />
                <Text
                  style={[
                    styles.dataBtnText,
                    { color: colors.purple, fontSize: fs(12.5) },
                  ]}
                >
                  导入 JSON
                </Text>
              </TouchableOpacity>
            </View>

            {!!backupFeedback && (
              <View
                style={[
                  styles.feedbackBanner,
                  {
                    backgroundColor: colors.successSoft,
                    borderColor: colors.success,
                  },
                ]}
              >
                <Ionicons
                  name="checkmark-circle"
                  size={15}
                  color={colors.success}
                />
                <Text
                  style={{
                    flex: 1,
                    fontSize: fs(12),
                    color: colors.successText,
                  }}
                >
                  {backupFeedback}
                </Text>
              </View>
            )}
          </View>

          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text
              style={[
                styles.fieldLabel,
                { color: colors.textSecondary, fontSize: fs(13) },
              ]}
            >
              本地数据清理与示例
            </Text>
            <View style={styles.dataBtnRow}>
              <TouchableOpacity
                style={[
                  styles.dataBtn,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderColor: colors.border,
                  },
                ]}
                onPress={onLoadSampleData}
              >
                <Ionicons
                  name="sparkles-outline"
                  size={15}
                  color={colors.primary}
                />
                <Text
                  style={[
                    styles.dataBtnText,
                    { color: colors.textPrimary, fontSize: fs(12.5) },
                  ]}
                >
                  导入示例数据
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.dataBtn,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderColor: colors.border,
                  },
                ]}
                onPress={() =>
                  confirmAction(
                    '清空已完成事项',
                    `确定清理已完成的 ${completedCount} 条记录吗？`,
                    onClearCompleted
                  )
                }
                disabled={completedCount === 0}
              >
                <Ionicons
                  name="checkmark-done-outline"
                  size={15}
                  color={colors.textSecondary}
                />
                <Text
                  style={[
                    styles.dataBtnText,
                    { color: colors.textPrimary, fontSize: fs(12.5) },
                  ]}
                >
                  清空已完成
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.dataBtn,
                  {
                    backgroundColor: colors.dangerSoft,
                    borderColor: colors.danger,
                  },
                ]}
                onPress={() =>
                  confirmAction(
                    '清空全部事项',
                    '确定删除首页表格中的所有记录吗？此操作无法撤销。',
                    onClearAllTasks
                  )
                }
                disabled={tasks.length === 0}
              >
                <Ionicons name="trash-outline" size={15} color={colors.danger} />
                <Text
                  style={[
                    styles.dataBtnText,
                    { color: colors.danger, fontSize: fs(12.5) },
                  ]}
                >
                  清空全部
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>

        {/* 导入 JSON 恢复输入弹窗 */}
        <Modal
          visible={importModalVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setImportModalVisible(false)}
        >
          <Pressable
            style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}
            onPress={() => setImportModalVisible(false)}
          >
            <Pressable
              style={[
                styles.modalCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
              onPress={(e) => e.stopPropagation()}
            >
              <View
                style={[
                  styles.modalHeader,
                  { borderBottomColor: colors.border },
                ]}
              >
                <Text
                  style={[
                    styles.modalTitle,
                    { color: colors.textPrimary, fontSize: fs(16) },
                  ]}
                >
                  导入 JSON 安全备份
                </Text>
                <TouchableOpacity onPress={() => setImportModalVisible(false)}>
                  <Ionicons
                    name="close"
                    size={22}
                    color={colors.textSecondary}
                  />
                </TouchableOpacity>
              </View>

              <View style={styles.modalBody}>
                <View style={styles.dataBtnRow}>
                  {Platform.OS === 'web' && (
                    <TouchableOpacity
                      style={[
                        styles.dataBtn,
                        {
                          backgroundColor: colors.primarySoft,
                          borderColor: colors.primary,
                        },
                      ]}
                      onPress={handlePickWebJsonFile}
                    >
                      <Ionicons
                        name="folder-open-outline"
                        size={15}
                        color={colors.primary}
                      />
                      <Text
                        style={[
                          styles.dataBtnText,
                          { color: colors.primary, fontSize: fs(12.5) },
                        ]}
                      >
                        选择本地 .json 文件
                      </Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    style={[
                      styles.dataBtn,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderColor: colors.border,
                      },
                    ]}
                    onPress={handlePasteBackup}
                  >
                    <Ionicons
                      name="clipboard-outline"
                      size={15}
                      color={colors.textPrimary}
                    />
                    <Text
                      style={[
                        styles.dataBtnText,
                        { color: colors.textPrimary, fontSize: fs(12.5) },
                      ]}
                    >
                      粘贴备份文本
                    </Text>
                  </TouchableOpacity>
                </View>

                <TextInput
                  style={[
                    styles.importInput,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                      color: colors.textPrimary,
                      fontSize: fs(12.5),
                    },
                  ]}
                  value={importJsonText}
                  onChangeText={(v) => {
                    setImportJsonText(v);
                    setImportError('');
                  }}
                  placeholder="在此粘贴备份 JSON 内容，或点击上方选择本地文件..."
                  placeholderTextColor={colors.textMuted}
                  multiline
                  textAlignVertical="top"
                />

                {!!importError && (
                  <Text style={{ color: colors.danger, fontSize: fs(12) }}>
                    {importError}
                  </Text>
                )}

                <View style={styles.importActions}>
                  <TouchableOpacity
                    style={[
                      styles.importBtn,
                      {
                        backgroundColor: colors.primarySoft,
                        borderColor: colors.primary,
                        borderWidth: 1,
                      },
                    ]}
                    onPress={() => handleConfirmImport('merge')}
                  >
                    <Text
                      style={{
                        color: colors.primary,
                        fontWeight: '700',
                        fontSize: fs(13.5),
                      }}
                    >
                      合并导入
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.importBtn,
                      { backgroundColor: colors.primary },
                    ]}
                    onPress={() => handleConfirmImport('replace')}
                  >
                    <Text
                      style={{
                        color: '#FFFFFF',
                        fontWeight: '700',
                        fontSize: fs(13.5),
                      }}
                    >
                      覆盖恢复
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </Pressable>
          </Pressable>
        </Modal>
      </View>
    );
  }

  // --- 设置主页：6 个统一入口卡片，点击进入对应二级子页 ---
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
        <Text
          style={[
            styles.headerTitle,
            { color: colors.textPrimary, fontSize: fs(20) },
          ]}
        >
          设置
        </Text>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. 我的身份 */}
        <TouchableOpacity
          style={[
            styles.menuCard,
            {
              backgroundColor: colors.surface,
              borderColor:
                settings.profile.identityId !== 'general'
                  ? colors.primary
                  : colors.border,
            },
          ]}
          onPress={() => onSetSubPage('identity')}
          activeOpacity={0.8}
        >
          <View
            style={[styles.entryIcon, { backgroundColor: colors.primarySoft }]}
          >
            <Ionicons
              name="person-circle-outline"
              size={22}
              color={colors.primary}
            />
          </View>
          <View style={styles.entryBody}>
            <View style={styles.entryTopRow}>
              <Text
                style={[
                  styles.entryTitle,
                  { color: colors.textPrimary, fontSize: fs(15) },
                ]}
              >
                我的身份
              </Text>
              <View
                style={[
                  styles.statusPill,
                  {
                    backgroundColor:
                      settings.profile.identityId !== 'general'
                        ? colors.primarySoft
                        : colors.surfaceMuted,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.statusPillText,
                    {
                      fontSize: fs(11),
                      color:
                        settings.profile.identityId !== 'general'
                          ? colors.primary
                          : colors.textSecondary,
                    },
                  ]}
                >
                  {activeIdentity.shortName}
                </Text>
              </View>
            </View>
            <Text
              style={[
                styles.entrySub,
                { color: colors.textSecondary, fontSize: fs(12.5) },
              ]}
              numberOfLines={1}
            >
              {settings.profile.customFocus.trim() || activeIdentity.subtitle}
            </Text>
          </View>
          <Ionicons
            name="chevron-forward"
            size={19}
            color={colors.textMuted}
          />
        </TouchableOpacity>

        {/* 2. AI 模型 */}
        <TouchableOpacity
          style={[
            styles.menuCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
          onPress={() => onSetSubPage('ai')}
          activeOpacity={0.8}
        >
          <View
            style={[styles.entryIcon, { backgroundColor: colors.primarySoft }]}
          >
            <Ionicons name="sparkles" size={20} color={colors.primary} />
          </View>
          <View style={styles.entryBody}>
            <View style={styles.entryTopRow}>
              <Text
                style={[
                  styles.entryTitle,
                  { color: colors.textPrimary, fontSize: fs(15) },
                ]}
              >
                AI 模型
              </Text>
              <View
                style={[
                  styles.statusPill,
                  {
                    backgroundColor: hasApiKey
                      ? colors.successSoft
                      : colors.warningSoft,
                  },
                ]}
              >
                <View
                  style={[
                    styles.statusDot,
                    {
                      backgroundColor: hasApiKey
                        ? colors.success
                        : colors.warning,
                    },
                  ]}
                />
                <Text
                  style={[
                    styles.statusPillText,
                    {
                      fontSize: fs(11),
                      color: hasApiKey
                        ? colors.successText
                        : colors.warningText,
                    },
                  ]}
                >
                  {hasApiKey ? '已配置' : '未配置'}
                </Text>
              </View>
            </View>
            <Text
              style={[
                styles.entrySub,
                { color: colors.textSecondary, fontSize: fs(12.5) },
              ]}
              numberOfLines={1}
            >
              {activePreset.shortName} · {activeConfig.model}
            </Text>
          </View>
          <Ionicons
            name="chevron-forward"
            size={19}
            color={colors.textMuted}
          />
        </TouchableOpacity>

        {/* 3. 提醒与日历 */}
        <TouchableOpacity
          style={[
            styles.menuCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
          onPress={() => onSetSubPage('reminders')}
          activeOpacity={0.8}
        >
          <View
            style={[styles.entryIcon, { backgroundColor: colors.dangerSoft }]}
          >
            <Ionicons
              name="notifications-outline"
              size={20}
              color={colors.danger}
            />
          </View>
          <View style={styles.entryBody}>
            <View style={styles.entryTopRow}>
              <Text
                style={[
                  styles.entryTitle,
                  { color: colors.textPrimary, fontSize: fs(15) },
                ]}
              >
                提醒与日历
              </Text>
              <View
                style={[
                  styles.statusPill,
                  {
                    backgroundColor: settings.reminders.enabled
                      ? colors.successSoft
                      : colors.surfaceMuted,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.statusPillText,
                    {
                      fontSize: fs(11),
                      color: settings.reminders.enabled
                        ? colors.successText
                        : colors.textMuted,
                    },
                  ]}
                >
                  {settings.reminders.enabled ? '已开启' : '未开启'}
                </Text>
              </View>
            </View>
            <Text
              style={[
                styles.entrySub,
                { color: colors.textSecondary, fontSize: fs(12.5) },
              ]}
              numberOfLines={1}
            >
              {settings.reminders.enabled
                ? `提前 ${shortestLabel}${
                    settings.reminders.todayAlertEnabled
                      ? ` · 当日 ${settings.reminders.todayAlertTime}`
                      : ''
                  }`
                : '未开启'}
            </Text>
          </View>
          <Ionicons
            name="chevron-forward"
            size={19}
            color={colors.textMuted}
          />
        </TouchableOpacity>

        {/* 4. 外观 */}
        <TouchableOpacity
          style={[
            styles.menuCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
          onPress={() => onSetSubPage('appearance')}
          activeOpacity={0.8}
        >
          <View
            style={[styles.entryIcon, { backgroundColor: colors.purpleSoft }]}
          >
            <Ionicons
              name="color-palette-outline"
              size={20}
              color={colors.purple}
            />
          </View>
          <View style={styles.entryBody}>
            <Text
              style={[
                styles.entryTitle,
                { color: colors.textPrimary, fontSize: fs(15) },
              ]}
            >
              外观
            </Text>
            <Text
              style={[
                styles.entrySub,
                { color: colors.textSecondary, fontSize: fs(12.5) },
              ]}
              numberOfLines={1}
            >
              {appearanceSummary}
            </Text>
          </View>
          <Ionicons
            name="chevron-forward"
            size={19}
            color={colors.textMuted}
          />
        </TouchableOpacity>

        {/* 5. 表格与标签 */}
        <TouchableOpacity
          style={[
            styles.menuCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
          onPress={() => onSetSubPage('basic')}
          activeOpacity={0.8}
        >
          <View
            style={[styles.entryIcon, { backgroundColor: colors.successSoft }]}
          >
            <Ionicons
              name="options-outline"
              size={20}
              color={colors.success}
            />
          </View>
          <View style={styles.entryBody}>
            <Text
              style={[
                styles.entryTitle,
                { color: colors.textPrimary, fontSize: fs(15) },
              ]}
            >
              表格与标签
            </Text>
            <Text
              style={[
                styles.entrySub,
                { color: colors.textSecondary, fontSize: fs(12.5) },
              ]}
              numberOfLines={1}
            >
              {basicSummary}
            </Text>
          </View>
          <Ionicons
            name="chevron-forward"
            size={19}
            color={colors.textMuted}
          />
        </TouchableOpacity>

        {/* 6. 数据与备份 */}
        <TouchableOpacity
          style={[
            styles.menuCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
          onPress={() => {
            setBackupFeedback('');
            onSetSubPage('backup');
          }}
          activeOpacity={0.8}
        >
          <View
            style={[styles.entryIcon, { backgroundColor: colors.warningSoft }]}
          >
            <Ionicons
              name="cloud-download-outline"
              size={20}
              color={colors.warning}
            />
          </View>
          <View style={styles.entryBody}>
            <Text
              style={[
                styles.entryTitle,
                { color: colors.textPrimary, fontSize: fs(15) },
              ]}
            >
              数据与备份
            </Text>
            <Text
              style={[
                styles.entrySub,
                { color: colors.textSecondary, fontSize: fs(12.5) },
              ]}
              numberOfLines={1}
            >
              {backupSummary}
            </Text>
          </View>
          <Ionicons
            name="chevron-forward"
            size={19}
            color={colors.textMuted}
          />
        </TouchableOpacity>

        {/* 7. 权限管理 */}
        <TouchableOpacity
          style={[
            styles.menuCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
          onPress={onOpenPermissions}
          activeOpacity={0.8}
        >
          <View
            style={[styles.entryIcon, { backgroundColor: colors.primarySoft }]}
          >
            <Ionicons
              name="shield-checkmark-outline"
              size={20}
              color={colors.primary}
            />
          </View>
          <View style={styles.entryBody}>
            <Text
              style={[
                styles.entryTitle,
                { color: colors.textPrimary, fontSize: fs(15) },
              ]}
            >
              权限管理
            </Text>
            <Text
              style={[
                styles.entrySub,
                { color: colors.textSecondary, fontSize: fs(12.5) },
              ]}
              numberOfLines={1}
            >
              通知、日历、麦克风、相册、相机
            </Text>
          </View>
          <Ionicons
            name="chevron-forward"
            size={19}
            color={colors.textMuted}
          />
        </TouchableOpacity>

        {/* 8. 版本更新 */}
        <TouchableOpacity
          style={[
            styles.menuCard,
            {
              backgroundColor: colors.surface,
              borderColor: availableRelease ? colors.primary : colors.border,
            },
          ]}
          onPress={() => {
            setUpdateStatusMsg('');
            onSetSubPage('updates');
          }}
          activeOpacity={0.8}
        >
          <View
            style={[styles.entryIcon, { backgroundColor: colors.successSoft }]}
          >
            <Ionicons
              name="arrow-up-circle-outline"
              size={21}
              color={colors.success}
            />
          </View>
          <View style={styles.entryBody}>
            <View style={styles.entryTopRow}>
              <Text
                style={[
                  styles.entryTitle,
                  { color: colors.textPrimary, fontSize: fs(15) },
                ]}
              >
                版本更新
              </Text>
              <View
                style={[
                  styles.statusPill,
                  {
                    backgroundColor: availableRelease
                      ? colors.primarySoft
                      : colors.surfaceMuted,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.statusPillText,
                    {
                      fontSize: fs(11),
                      color: availableRelease
                        ? colors.primary
                        : colors.textSecondary,
                    },
                  ]}
                >
                  {availableRelease
                    ? `新版本 v${availableRelease.version}`
                    : `v${APP_VERSION}`}
                </Text>
              </View>
            </View>
            <Text
              style={[
                styles.entrySub,
                { color: colors.textSecondary, fontSize: fs(12.5) },
              ]}
              numberOfLines={1}
            >
              {availableRelease
                ? availableRelease.changelog[0] || '点击查看更新内容'
                : '检查新版本'}
            </Text>
          </View>
          <Ionicons
            name="chevron-forward"
            size={19}
            color={colors.textMuted}
          />
        </TouchableOpacity>

        <Text
          style={[
            styles.versionFooter,
            { color: colors.textMuted, fontSize: fs(11.5) },
          ]}
        >
          拾刻 v{APP_VERSION}
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  headerTitle: {
    fontWeight: '800',
  },
  headerSubtitle: {
    marginTop: 3,
  },
  subHeader: {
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
  subHeaderTitle: {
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
    gap: 11,
  },
  menuCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 16,
    padding: 15,
    borderWidth: 1.2,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  card: {
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    gap: 13,
  },
  entryIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  entryBody: {
    flex: 1,
    gap: 4,
  },
  entryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  entryTitle: {
    fontWeight: '800',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 99,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusPillText: {
    fontWeight: '700',
  },
  entrySub: {},
  versionFooter: {
    textAlign: 'center',
    paddingVertical: 10,
  },
  identityBenefitBox: {
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    gap: 5,
  },
  subHint: {
    lineHeight: 19,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  switchInfo: {
    flex: 1,
    gap: 2,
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
  fieldLabel: {
    fontWeight: '700',
  },
  input: {
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  tagWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  tagItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
  },
  tagItemText: {
    fontWeight: '600',
  },
  addTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  addTagBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 11,
  },
  addTagBtnText: {
    fontWeight: '700',
  },
  dataBtnRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  dataBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  dataBtnText: {
    fontWeight: '700',
  },
  feedbackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    padding: 18,
  },
  modalCard: {
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  modalTitle: {
    fontWeight: '800',
  },
  modalBody: {
    padding: 16,
    gap: 12,
  },
  importInput: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    height: 150,
  },
  importActions: {
    flexDirection: 'row',
    gap: 10,
  },
  importBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    borderRadius: 11,
  },
});
