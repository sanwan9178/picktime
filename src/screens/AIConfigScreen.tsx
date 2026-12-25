import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { SelectDropdown } from '../components/SelectDropdown';
import {
  AI_PROVIDER_PRESETS,
  getProviderPreset,
} from '../constants/aiProviders';
import { useAppTheme } from '../context/AppThemeContext';
import { fetchAvailableModels, testAIConnection } from '../services/aiService';
import { maskApiKey } from '../services/keyVault';
import {
  AIApiFormat,
  AIProviderId,
  AppSettings,
  ConnectionTestResult,
} from '../types';

interface AIConfigScreenProps {
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void;
  onBack: () => void;
}

const API_FORMATS: Array<{ value: AIApiFormat; label: string }> = [
  { value: 'openai', label: 'OpenAI 兼容' },
  { value: 'gemini', label: 'Google Gemini' },
  { value: 'anthropic', label: 'Anthropic Claude' },
];

export function AIConfigScreen({
  settings,
  onUpdateSettings,
  onBack,
}: AIConfigScreenProps) {
  const { colors, fs } = useAppTheme();

  const [previewMaskedKey, setPreviewMaskedKey] = useState(false);
  const [previewCountdown, setPreviewCountdown] = useState(0);
  const [isEditingKey, setIsEditingKey] = useState(false);
  const [draftApiKey, setDraftApiKey] = useState('');
  const [keyActionTip, setKeyActionTip] = useState('');
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);
  const [isFetchingModels, setIsFetchingModels] = useState(false);
  const [remoteModels, setRemoteModels] = useState<string[]>([]);
  const [remoteModelsError, setRemoteModelsError] = useState('');
  const [sttModalOpen, setSttModalOpen] = useState(false);
  const [isEditingSttKey, setIsEditingSttKey] = useState(false);
  const [draftSttKey, setDraftSttKey] = useState('');

  const activeId = settings.ai.activeProviderId;
  const activePreset = getProviderPreset(activeId);
  const activeConfig = settings.ai.providers[activeId];
  const hasSavedKey = Boolean(activeConfig.apiKey?.trim());
  const maskedSavedKey = maskApiKey(activeConfig.apiKey);

  // 脱敏核对片段 8 秒自动重新隐藏，防偷窥与截屏泄露
  useEffect(() => {
    if (!previewMaskedKey) {
      setPreviewCountdown(0);
      return;
    }
    setPreviewCountdown(8);
    const timer = setInterval(() => {
      setPreviewCountdown((prev) => {
        if (prev <= 1) {
          setPreviewMaskedKey(false);
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [previewMaskedKey, activeId]);

  const handleSelectProvider = (id: AIProviderId) => {
    setTestResult(null);
    setRemoteModels([]);
    setRemoteModelsError('');
    setPreviewMaskedKey(false);
    setIsEditingKey(false);
    setDraftApiKey('');
    setKeyActionTip('');
    onUpdateSettings({
      ...settings,
      ai: {
        ...settings.ai,
        activeProviderId: id,
      },
    });
  };

  const providerOptions = useMemo(
    () =>
      AI_PROVIDER_PRESETS.map((preset) => {
        const hasKey = Boolean(settings.ai.providers[preset.id]?.apiKey?.trim());
        return {
          value: preset.id,
          label: preset.name,
          subtitle: preset.description,
          badgeText: hasKey ? '已填 Key' : undefined,
          dotColor: hasKey ? colors.success : colors.borderStrong,
        };
      }),
    [settings.ai.providers, colors.success, colors.borderStrong]
  );

  const modelDropdownOptions = useMemo(() => {
    const merged = Array.from(
      new Set([
        ...(activeConfig.model.trim() ? [activeConfig.model.trim()] : []),
        ...activePreset.suggestedModels,
        ...remoteModels,
      ])
    );
    return merged.map((m) => ({
      value: m,
      label: m,
      badgeText: remoteModels.includes(m)
        ? '远程'
        : activePreset.suggestedModels.includes(m)
          ? '推荐'
          : undefined,
    }));
  }, [activeConfig.model, activePreset.suggestedModels, remoteModels]);

  const updateActiveProviderField = (
    patch: Partial<AppSettings['ai']['providers'][AIProviderId]>
  ) => {
    setTestResult(null);
    onUpdateSettings({
      ...settings,
      ai: {
        ...settings.ai,
        providers: {
          ...settings.ai.providers,
          [activeId]: {
            ...activeConfig,
            ...patch,
          },
        },
      },
    });
  };

  const handleResetProviderDefaults = () => {
    updateActiveProviderField({
      baseUrl: activePreset.defaultBaseUrl,
      model: activePreset.defaultModel,
      apiFormat: activePreset.apiFormat,
    });
  };

  const commitDraftApiKeyIfNeeded = (): AppSettings['ai']['providers'][AIProviderId] => {
    const trimmedDraft = draftApiKey.trim();
    if ((!hasSavedKey || isEditingKey) && trimmedDraft) {
      updateActiveProviderField({ apiKey: trimmedDraft });
      setDraftApiKey('');
      setIsEditingKey(false);
      setPreviewMaskedKey(false);
      setKeyActionTip('已保存');
      return { ...activeConfig, apiKey: trimmedDraft };
    }
    return activeConfig;
  };

  const handleSaveDraftApiKey = () => {
    const trimmed = draftApiKey.trim();
    if (!trimmed) {
      setKeyActionTip('请输入 API Key');
      return;
    }
    updateActiveProviderField({ apiKey: trimmed });
    setDraftApiKey('');
    setIsEditingKey(false);
    setPreviewMaskedKey(false);
    setKeyActionTip('已保存');
  };

  const handleClearSavedApiKey = () => {
    const doClear = () => {
      updateActiveProviderField({ apiKey: '' });
      setDraftApiKey('');
      setIsEditingKey(false);
      setPreviewMaskedKey(false);
      setKeyActionTip('已清除当前平台的 API Key');
    };
    if (Platform.OS === 'web') {
      if (
        typeof window !== 'undefined' &&
        window.confirm(`确定清除「${activePreset.shortName}」已保存的 API Key 吗？`)
      ) {
        doClear();
      }
      return;
    }
    Alert.alert(
      '清除 API Key',
      `确定清除「${activePreset.shortName}」已保存的 API Key 吗？`,
      [
        { text: '取消', style: 'cancel' },
        { text: '清除', style: 'destructive', onPress: doClear },
      ]
    );
  };

  const handlePasteApiKey = async () => {
    try {
      const clip = await Clipboard.getStringAsync();
      if (clip && clip.trim()) {
        const cleaned = clip.trim();
        updateActiveProviderField({ apiKey: cleaned });
        setDraftApiKey('');
        setIsEditingKey(false);
        setPreviewMaskedKey(false);
        setKeyActionTip('已粘贴并保存');
      } else {
        setKeyActionTip('剪贴板为空');
      }
    } catch {
      setKeyActionTip('无法读取剪贴板，请直接在输入框内粘贴');
    }
  };

  const handleOpenApiKeyUrl = async (url: string) => {
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('无法打开链接', `请手动在浏览器访问：${url}`);
    }
  };

  const handleTestConnection = async () => {
    const effectiveConfig = commitDraftApiKeyIfNeeded();
    setIsTesting(true);
    setTestResult(null);
    try {
      const result = await testAIConnection(effectiveConfig);
      setTestResult(result);
    } finally {
      setIsTesting(false);
    }
  };

  const handleFetchRemoteModels = async () => {
    const effectiveConfig = commitDraftApiKeyIfNeeded();
    setIsFetchingModels(true);
    setRemoteModelsError('');
    try {
      const list = await fetchAvailableModels(effectiveConfig);
      setRemoteModels(list);
    } catch (err) {
      setRemoteModels([]);
      setRemoteModelsError(
        err instanceof Error ? err.message : '拉取远程模型失败'
      );
    } finally {
      setIsFetchingModels(false);
    }
  };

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
          AI 模型
        </Text>
        <View style={styles.headerRightSpacer} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* 卡片 1：悬浮层平台选择器 + 优点 + 获取 API Key 入口 */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <SelectDropdown
            label="模型平台"
            modalTitle="选择 AI 模型平台"
            value={activeId}
            options={providerOptions}
            onSelect={handleSelectProvider}
          />

          <View
            style={[
              styles.infoBox,
              {
                backgroundColor: colors.surfaceMuted,
                borderColor: colors.border,
              },
            ]}
          >
            <View style={styles.infoBoxHeader}>
              <Text
                style={[
                  styles.infoBoxTitle,
                  { color: colors.textPrimary, fontSize: fs(13) },
                ]}
              >
                平台优势
              </Text>
              <TouchableOpacity onPress={handleResetProviderDefaults}>
                <Text
                  style={[
                    styles.inlineAction,
                    { color: colors.primary, fontSize: fs(12) },
                  ]}
                >
                  恢复默认参数
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.prosList}>
              {activePreset.pros.map((pro) => (
                <View key={pro} style={styles.proRow}>
                  <Ionicons
                    name="checkmark-circle"
                    size={14}
                    color={colors.success}
                  />
                  <Text
                    style={[
                      styles.proText,
                      { color: colors.textSecondary, fontSize: fs(12.5) },
                    ]}
                  >
                    {pro}
                  </Text>
                </View>
              ))}
            </View>

            <TouchableOpacity
              style={[
                styles.apiUrlBtn,
                {
                  backgroundColor: colors.primarySoft,
                  borderColor: colors.primary,
                },
              ]}
              onPress={() => handleOpenApiKeyUrl(activePreset.apiKeyUrl)}
              activeOpacity={0.8}
            >
              <View style={styles.apiUrlLeft}>
                <Ionicons name="key-outline" size={15} color={colors.primary} />
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.apiUrlTitle,
                      { color: colors.primaryDark, fontSize: fs(12.5) },
                    ]}
                  >
                    前往官方平台获取 API Key
                  </Text>
                  <Text
                    style={[
                      styles.apiUrlLink,
                      { color: colors.primary, fontSize: fs(11.5) },
                    ]}
                    numberOfLines={1}
                  >
                    {activePreset.apiKeyUrl}
                  </Text>
                </View>
              </View>
              <Ionicons name="open-outline" size={16} color={colors.primary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* 卡片 2：接口与密钥配置 */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text
            style={[
              styles.sectionTitle,
              { color: colors.textPrimary, fontSize: fs(15) },
            ]}
          >
            接口配置
          </Text>

          <SelectDropdown
            label="接口协议"
            modalTitle="选择接口协议"
            value={activeConfig.apiFormat}
            options={API_FORMATS}
            onSelect={(v) => updateActiveProviderField({ apiFormat: v })}
          />

          <View style={styles.field}>
            <Text
              style={[
                styles.fieldLabel,
                { color: colors.textSecondary, fontSize: fs(12.5) },
              ]}
            >
              Base URL
            </Text>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  color: colors.textPrimary,
                  fontSize: fs(13.5),
                },
              ]}
              value={activeConfig.baseUrl}
              onChangeText={(v) => updateActiveProviderField({ baseUrl: v })}
              placeholder={activePreset.defaultBaseUrl}
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>

          <SelectDropdown
            label="模型"
            modalTitle="选择模型"
            value={activeConfig.model}
            options={modelDropdownOptions}
            onSelect={(m) => updateActiveProviderField({ model: m })}
            rightAction={
              <TouchableOpacity
                onPress={handleFetchRemoteModels}
                disabled={isFetchingModels}
                style={styles.fetchModelsBtn}
              >
                {isFetchingModels ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <Ionicons
                    name="refresh-outline"
                    size={14}
                    color={colors.primary}
                  />
                )}
                <Text
                  style={[
                    styles.inlineAction,
                    { color: colors.primary, fontSize: fs(12) },
                  ]}
                >
                  {isFetchingModels
                    ? '拉取中...'
                    : remoteModels.length > 0
                      ? `已拉取 ${remoteModels.length} 个`
                      : '拉取模型'}
                </Text>
              </TouchableOpacity>
            }
          />

          {!!remoteModelsError && (
            <Text
              style={[
                styles.remoteErrorText,
                { color: colors.danger, fontSize: fs(11.5) },
              ]}
            >
              {remoteModelsError}
            </Text>
          )}

          <View style={styles.field}>
            <Text
              style={[
                styles.fieldLabel,
                { color: colors.textSecondary, fontSize: fs(12.5) },
              ]}
            >
              模型 ID
            </Text>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  color: colors.textPrimary,
                  fontSize: fs(13.5),
                },
              ]}
              value={activeConfig.model}
              onChangeText={(v) => updateActiveProviderField({ model: v })}
              placeholder={activePreset.defaultModel}
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>

          <View style={styles.field}>
            <View style={styles.labelRow}>
              <View style={styles.keyLabelLeft}>
                <Text
                  style={[
                    styles.fieldLabel,
                    { color: colors.textSecondary, fontSize: fs(12.5) },
                  ]}
                >
                  API Key
                </Text>
                {hasSavedKey && (
                  <View
                    style={[
                      styles.shieldPill,
                      { backgroundColor: colors.successSoft },
                    ]}
                  >
                    <Ionicons
                      name="lock-closed-outline"
                      size={11}
                      color={colors.success}
                    />
                    <Text
                      style={{
                        fontSize: fs(10.5),
                        fontWeight: '700',
                        color: colors.successText,
                      }}
                    >
                      已保护
                    </Text>
                  </View>
                )}
              </View>
              <TouchableOpacity onPress={handlePasteApiKey}>
                <Text
                  style={[
                    styles.inlineAction,
                    { color: colors.primary, fontSize: fs(12) },
                  ]}
                >
                  粘贴
                </Text>
              </TouchableOpacity>
            </View>

            {hasSavedKey && !isEditingKey ? (
              <View
                style={[
                  styles.lockedKeyBox,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderColor: colors.border,
                  },
                ]}
              >
                <View style={styles.lockedKeyTopRow}>
                  <Ionicons
                    name="lock-closed"
                    size={16}
                    color={colors.success}
                  />
                  <Text
                    selectable={false}
                    style={[
                      styles.lockedKeyValue,
                      {
                        color: colors.textPrimary,
                        fontSize: fs(13.5),
                        ...(Platform.OS === 'web'
                          ? ({ userSelect: 'none' } as object)
                          : {}),
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {previewMaskedKey ? maskedSavedKey : '••••••••••••••••'}
                  </Text>
                  <TouchableOpacity
                    onPress={() => setPreviewMaskedKey((v) => !v)}
                    style={styles.eyeBtn}
                    accessibilityLabel="查看脱敏尾号"
                  >
                    <Ionicons
                      name={
                        previewMaskedKey ? 'eye-off-outline' : 'eye-outline'
                      }
                      size={18}
                      color={colors.textSecondary}
                    />
                  </TouchableOpacity>
                </View>

                <View style={styles.lockedKeyFooter}>
                  <Text
                    selectable={false}
                    style={{
                      flex: 1,
                      fontSize: fs(11),
                      color: colors.textMuted,
                    }}
                  >
                    {previewMaskedKey ? `${previewCountdown}s 后隐藏` : ''}
                  </Text>
                  <View style={styles.lockedKeyActions}>
                    <TouchableOpacity
                      onPress={() => {
                        setPreviewMaskedKey(false);
                        setDraftApiKey('');
                        setKeyActionTip('');
                        setIsEditingKey(true);
                      }}
                    >
                      <Text
                        style={{
                          fontSize: fs(12),
                          fontWeight: '700',
                          color: colors.primary,
                        }}
                      >
                        更换
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={handleClearSavedApiKey}>
                      <Text
                        style={{
                          fontSize: fs(12),
                          fontWeight: '700',
                          color: colors.danger,
                        }}
                      >
                        清除
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            ) : (
              <View style={{ gap: 8 }}>
                <View
                  style={[
                    styles.keyInputWrap,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <TextInput
                    style={[
                      styles.keyInput,
                      { color: colors.textPrimary, fontSize: fs(13.5) },
                    ]}
                    value={draftApiKey}
                    onChangeText={(v) => {
                      setDraftApiKey(v);
                      if (keyActionTip) setKeyActionTip('');
                    }}
                    placeholder={
                      hasSavedKey
                        ? '输入新的 API Key'
                        : activePreset.keyPlaceholder
                    }
                    placeholderTextColor={colors.textMuted}
                    secureTextEntry
                    contextMenuHidden
                    autoCapitalize="none"
                    autoCorrect={false}
                    onSubmitEditing={handleSaveDraftApiKey}
                  />
                  {draftApiKey.trim().length > 0 && (
                    <TouchableOpacity
                      style={[
                        styles.saveKeyChip,
                        { backgroundColor: colors.primary },
                      ]}
                      onPress={handleSaveDraftApiKey}
                    >
                      <Text
                        style={{
                          color: '#FFFFFF',
                          fontSize: fs(11.5),
                          fontWeight: '700',
                        }}
                      >
                        保存
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>

                {hasSavedKey && isEditingKey && (
                  <View style={styles.editKeyHintRow}>
                    <View style={{ flex: 1 }} />
                    <TouchableOpacity
                      onPress={() => {
                        setDraftApiKey('');
                        setIsEditingKey(false);
                        setKeyActionTip('');
                      }}
                    >
                      <Text
                        style={{
                          fontSize: fs(12),
                          fontWeight: '700',
                          color: colors.textSecondary,
                        }}
                      >
                        取消
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            )}

            {!!keyActionTip && (
              <Text
                selectable={false}
                style={{
                  fontSize: fs(11.5),
                  color: colors.successText,
                  lineHeight: 16,
                }}
              >
                {keyActionTip}
              </Text>
            )}
          </View>

          <TouchableOpacity
            style={[
              styles.testBtn,
              { backgroundColor: colors.primary },
              isTesting && styles.testBtnDisabled,
            ]}
            onPress={handleTestConnection}
            disabled={isTesting}
            activeOpacity={0.85}
          >
            {isTesting ? (
              <>
                <ActivityIndicator size="small" color="#FFFFFF" />
                <Text style={[styles.testBtnText, { fontSize: fs(14.5) }]}>
                  检测中...
                </Text>
              </>
            ) : (
              <>
                <Ionicons name="pulse-outline" size={18} color="#FFFFFF" />
                <Text style={[styles.testBtnText, { fontSize: fs(14.5) }]}>
                  检测连通性
                </Text>
              </>
            )}
          </TouchableOpacity>

          {testResult && (
            <View
              style={[
                styles.testResultBox,
                {
                  backgroundColor: testResult.ok
                    ? colors.successSoft
                    : colors.dangerSoft,
                  borderColor: testResult.ok ? colors.success : colors.danger,
                },
              ]}
            >
              <Ionicons
                name={testResult.ok ? 'checkmark-circle' : 'close-circle'}
                size={18}
                color={testResult.ok ? colors.success : colors.danger}
              />
              <View style={{ flex: 1, gap: 2 }}>
                <Text
                  style={[
                    styles.testResultTitle,
                    {
                      fontSize: fs(13),
                      color: testResult.ok
                        ? colors.successText
                        : colors.dangerText,
                    },
                  ]}
                >
                  {testResult.message}
                </Text>
                {!!testResult.replyPreview && (
                  <Text
                    style={[
                      styles.testResultSub,
                      { color: colors.successText, fontSize: fs(12) },
                    ]}
                  >
                    模型响应正常（返回：{testResult.replyPreview}）
                  </Text>
                )}
              </View>
            </View>
          )}
        </View>

        {/* 卡片 3：手机端语音转写配置（浮层弹出，不下移主页面） */}
        <TouchableOpacity
          style={[
            styles.card,
            styles.sttTriggerCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
          onPress={() => setSttModalOpen(true)}
          activeOpacity={0.8}
        >
          <View style={styles.collapseLeft}>
            <Ionicons name="mic-outline" size={18} color={colors.purple} />
            <View>
              <Text
                style={[
                  styles.sectionTitle,
                  { color: colors.textPrimary, fontSize: fs(14.5) },
                ]}
              >
                语音转写接口
              </Text>
              <Text
                style={{
                  color: colors.textMuted,
                  fontSize: fs(11.5),
                  marginTop: 2,
                }}
              >
                {settings.ai.sttBaseUrl
                  ? settings.ai.sttModel
                  : '复用当前接口'}
              </Text>
            </View>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </TouchableOpacity>
      </ScrollView>

      {/* 手机端语音转写浮层弹窗 */}
      <Modal
        visible={sttModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSttModalOpen(false)}
      >
        <Pressable
          style={[styles.overlayBackdrop, { backgroundColor: colors.overlay }]}
          onPress={() => setSttModalOpen(false)}
        >
          <Pressable
            style={[
              styles.overlaySheet,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            <View
              style={[
                styles.overlayHeader,
                { borderBottomColor: colors.border },
              ]}
            >
              <Text
                style={[
                  styles.sectionTitle,
                  { color: colors.textPrimary, fontSize: fs(15.5) },
                ]}
              >
                手机端语音转写配置
              </Text>
              <TouchableOpacity onPress={() => setSttModalOpen(false)}>
                <Ionicons name="close" size={21} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <View style={styles.overlayBody}>
              <View style={styles.field}>
                <Text
                  style={[
                    styles.fieldLabel,
                    { color: colors.textSecondary, fontSize: fs(12.5) },
                  ]}
                >
                  Base URL（留空复用当前）
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                      color: colors.textPrimary,
                      fontSize: fs(13.5),
                    },
                  ]}
                  value={settings.ai.sttBaseUrl}
                  onChangeText={(v) =>
                    onUpdateSettings({
                      ...settings,
                      ai: { ...settings.ai, sttBaseUrl: v },
                    })
                  }
                  placeholder="如 https://api.siliconflow.cn/v1"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                />
              </View>
              <View style={styles.field}>
                <Text
                  style={[
                    styles.fieldLabel,
                    { color: colors.textSecondary, fontSize: fs(12.5) },
                  ]}
                >
                  转写模型名
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                      color: colors.textPrimary,
                      fontSize: fs(13.5),
                    },
                  ]}
                  value={settings.ai.sttModel}
                  onChangeText={(v) =>
                    onUpdateSettings({
                      ...settings,
                      ai: { ...settings.ai, sttModel: v },
                    })
                  }
                  placeholder="whisper-1 或 FunAudioLLM/SenseVoiceSmall"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                />
              </View>
              <View style={styles.field}>
                  <Text
                    style={[
                      styles.fieldLabel,
                      { color: colors.textSecondary, fontSize: fs(12.5) },
                    ]}
                  >
                    API Key（留空复用当前）
                  </Text>
                {settings.ai.sttApiKey?.trim() && !isEditingSttKey ? (
                  <View
                    style={[
                      styles.lockedKeyBox,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <View style={styles.lockedKeyTopRow}>
                      <Ionicons
                        name="lock-closed"
                        size={15}
                        color={colors.success}
                      />
                      <Text
                        selectable={false}
                        style={[
                          styles.lockedKeyValue,
                          {
                            color: colors.textPrimary,
                            fontSize: fs(13),
                            ...(Platform.OS === 'web'
                              ? ({ userSelect: 'none' } as object)
                              : {}),
                          },
                        ]}
                      >
                        已加密锁定（{maskApiKey(settings.ai.sttApiKey)}）
                      </Text>
                      <TouchableOpacity
                        onPress={() => {
                          setDraftSttKey('');
                          setIsEditingSttKey(true);
                        }}
                      >
                        <Text
                          style={{
                            fontSize: fs(12),
                            fontWeight: '700',
                            color: colors.primary,
                          }}
                        >
                          更换
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() =>
                          onUpdateSettings({
                            ...settings,
                            ai: { ...settings.ai, sttApiKey: '' },
                          })
                        }
                      >
                        <Text
                          style={{
                            fontSize: fs(12),
                            fontWeight: '700',
                            color: colors.danger,
                          }}
                        >
                          清除
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : (
                  <View
                    style={[
                      styles.keyInputWrap,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <TextInput
                      style={[
                        styles.keyInput,
                        { color: colors.textPrimary, fontSize: fs(13.5) },
                      ]}
                      value={draftSttKey}
                      onChangeText={setDraftSttKey}
                      placeholder="可选独立 API Key（只写密文）"
                      placeholderTextColor={colors.textMuted}
                      secureTextEntry
                      contextMenuHidden
                      autoCapitalize="none"
                      autoCorrect={false}
                    />
                    {draftSttKey.trim().length > 0 && (
                      <TouchableOpacity
                        style={[
                          styles.saveKeyChip,
                          { backgroundColor: colors.primary },
                        ]}
                        onPress={() => {
                          onUpdateSettings({
                            ...settings,
                            ai: {
                              ...settings.ai,
                              sttApiKey: draftSttKey.trim(),
                            },
                          });
                          setDraftSttKey('');
                          setIsEditingSttKey(false);
                        }}
                      >
                        <Text
                          style={{
                            color: '#FFFFFF',
                            fontSize: fs(11.5),
                            fontWeight: '700',
                          }}
                        >
                          锁定
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}
              </View>
              <TouchableOpacity
                style={[styles.testBtn, { backgroundColor: colors.primary }]}
                onPress={() => {
                  if (draftSttKey.trim()) {
                    onUpdateSettings({
                      ...settings,
                      ai: { ...settings.ai, sttApiKey: draftSttKey.trim() },
                    });
                    setDraftSttKey('');
                  }
                  setIsEditingSttKey(false);
                  setSttModalOpen(false);
                }}
              >
                <Text style={[styles.testBtnText, { fontSize: fs(14) }]}>
                  完成
                </Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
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
  sttTriggerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontWeight: '800',
  },
  subHint: {
    lineHeight: 18,
  },
  infoBox: {
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    gap: 10,
  },
  infoBoxHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  infoBoxTitle: {
    fontWeight: '700',
  },
  prosList: {
    gap: 6,
  },
  proRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  proText: {
    flex: 1,
    lineHeight: 18,
  },
  apiUrlBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
  },
  apiUrlLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flex: 1,
  },
  apiUrlTitle: {
    fontWeight: '700',
  },
  apiUrlLink: {
    marginTop: 1,
  },
  field: {
    gap: 7,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fieldLabel: {
    fontWeight: '700',
  },
  inlineAction: {
    fontWeight: '700',
  },
  fetchModelsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  input: {
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  remoteErrorText: {
    lineHeight: 16,
  },
  keyInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 11,
    paddingLeft: 12,
    paddingRight: 8,
    gap: 8,
  },
  keyInput: {
    flex: 1,
    paddingVertical: 10,
  },
  keyLabelLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  shieldPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 99,
  },
  lockedKeyBox: {
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  lockedKeyTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  lockedKeyValue: {
    flex: 1,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  lockedKeyFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  lockedKeyActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  saveKeyChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  editKeyHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  eyeBtn: {
    padding: 4,
  },
  testBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
    marginTop: 2,
  },
  testBtnDisabled: {
    opacity: 0.72,
  },
  testBtnText: {
    fontWeight: '700',
    color: '#FFFFFF',
  },
  testResultBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  testResultTitle: {
    fontWeight: '700',
    lineHeight: 18,
  },
  testResultSub: {},
  collapseLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  overlayBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },
  overlaySheet: {
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
  },
  overlayHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  overlayBody: {
    padding: 16,
    gap: 12,
  },
});
