import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import { getProviderPreset } from '../constants/aiProviders';
import { TASK_STATUS_LIST } from '../constants/theme';
import { useAppTheme } from '../context/AppThemeContext';
import { extractTasksWithAI, transcribeAudioFile } from '../services/aiService';
import { AppSettings, ExtractedDraftItem, TaskStatus } from '../types';
import { getQuickDeadline, getRemainingDaysInfo } from '../utils/date';
import { SelectDropdown } from './SelectDropdown';

interface FeedAndConfirmModalProps {
  visible: boolean;
  settings: AppSettings;
  onClose: () => void;
  onOpenSettings: () => void;
  onConfirmAdd: (
    drafts: ExtractedDraftItem[],
    rawInput: string,
    imageUri?: string
  ) => void;
}

interface WebSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: {
    resultIndex: number;
    results: ArrayLike<{
      isFinal: boolean;
      0: { transcript: string };
    }>;
  }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const SAMPLE_NOTIFICATION =
  '【生活提醒】1. 房东通知：本月房租与物业费请于明天晚上21:00前通过微信转账缴纳；2. 牙科诊所预约确认：后天上午10:30到万达广场B座4楼瑞尔齿科复诊洗牙，记得带医保卡。';

export function FeedAndConfirmModal({
  visible,
  settings,
  onClose,
  onOpenSettings,
  onConfirmAdd,
}: FeedAndConfirmModalProps) {
  const { colors, isDark, fs, statusColors } = useAppTheme();
  const { height: windowHeight } = useWindowDimensions();
  const twoThirdsHeight = Math.round(windowHeight * (2 / 3));
  const maxSheetHeight = Math.round(windowHeight * 0.92);

  const [step, setStep] = useState<'input' | 'confirm'>('input');
  const [rawText, setRawText] = useState('');
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [imageMimeType, setImageMimeType] = useState<string>('image/jpeg');

  const [isExtracting, setIsExtracting] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [voiceHint, setVoiceHint] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [drafts, setDrafts] = useState<ExtractedDraftItem[]>([]);

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const webSpeechRef = useRef<WebSpeechRecognition | null>(null);

  const activePreset = getProviderPreset(settings.ai.activeProviderId);
  const activeConfig = settings.ai.providers[settings.ai.activeProviderId];
  const hasApiKey =
    Boolean(activeConfig?.apiKey?.trim()) ||
    activeConfig?.baseUrl?.includes('localhost') ||
    activeConfig?.baseUrl?.includes('127.0.0.1');

  useEffect(() => {
    if (!visible) {
      stopVoiceIfActive();
    }
  }, [visible]);

  const stopVoiceIfActive = () => {
    if (webSpeechRef.current) {
      try {
        webSpeechRef.current.stop();
      } catch {
        // ignore
      }
      webSpeechRef.current = null;
    }
    setIsRecording(false);
    setVoiceHint('');
  };

  const resetAndClose = () => {
    stopVoiceIfActive();
    setStep('input');
    setRawText('');
    setImageUri(null);
    setImageBase64(null);
    setDrafts([]);
    setErrorMsg('');
    setIsExtracting(false);
    setIsTranscribing(false);
    onClose();
  };

  const handlePasteClipboard = async () => {
    try {
      const clip = await Clipboard.getStringAsync();
      if (!clip || !clip.trim()) {
        setErrorMsg('剪贴板中暂时没有可粘贴的文字内容');
        return;
      }
      setErrorMsg('');
      setRawText((prev) =>
        prev.trim() ? `${prev.trim()}\n${clip.trim()}` : clip.trim()
      );
    } catch {
      setErrorMsg('读取剪贴板失败，请直接在输入框长按粘贴');
    }
  };

  const handlePickImage = async (useCamera: boolean) => {
    setErrorMsg('');
    try {
      if (useCamera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          setErrorMsg('需要相机权限才能拍摄通知照片');
          return;
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          setErrorMsg('需要相册权限才能选择通知截图');
          return;
        }
      }

      const pickerOptions: ImagePicker.ImagePickerOptions = {
        mediaTypes: ['images'],
        base64: true,
        quality: 0.72,
      };

      const result = useCamera
        ? await ImagePicker.launchCameraAsync(pickerOptions)
        : await ImagePicker.launchImageLibraryAsync(pickerOptions);

      if (!result.canceled && result.assets && result.assets[0]) {
        const asset = result.assets[0];
        setImageUri(asset.uri);
        setImageBase64(asset.base64 || null);
        setImageMimeType(asset.mimeType || 'image/jpeg');
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? `选择图片失败：${err.message}` : '无法读取所选图片'
      );
    }
  };

  const handleToggleVoice = async () => {
    setErrorMsg('');

    if (Platform.OS === 'web') {
      if (isRecording) {
        stopVoiceIfActive();
        return;
      }
      const win =
        typeof window !== 'undefined'
          ? (window as unknown as Record<string, unknown>)
          : null;
      const SpeechCtor = (win?.SpeechRecognition ||
        win?.webkitSpeechRecognition) as
        | (new () => WebSpeechRecognition)
        | undefined;

      if (!SpeechCtor) {
        setErrorMsg(
          '当前浏览器不支持内置语音识别，请使用 Chrome / Edge 浏览器或直接输入文字。'
        );
        return;
      }

      try {
        const recognition = new SpeechCtor();
        recognition.lang = 'zh-CN';
        recognition.continuous = true;
        recognition.interimResults = false;

        recognition.onresult = (event) => {
          let spoken = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            if (event.results[i].isFinal) {
              spoken += event.results[i][0].transcript;
            }
          }
          if (spoken.trim()) {
            setRawText((prev) =>
              prev.trim() ? `${prev.trim()} ${spoken.trim()}` : spoken.trim()
            );
          }
        };

        recognition.onerror = (ev) => {
          setErrorMsg(`语音识别异常：${ev.error}，请确认已允许麦克风权限。`);
          setIsRecording(false);
          setVoiceHint('');
        };

        recognition.onend = () => {
          setIsRecording(false);
          setVoiceHint('');
          webSpeechRef.current = null;
        };

        webSpeechRef.current = recognition;
        recognition.start();
        setIsRecording(true);
        setVoiceHint('正在聆听中文语音，说完后点击停止...');
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? `启动语音失败：${err.message}` : '启动语音识别失败'
        );
      }
      return;
    }

    if (isRecording) {
      try {
        setIsRecording(false);
        setVoiceHint('');
        await recorder.stop();
        const uri = recorder.uri;
        if (!uri) {
          setErrorMsg('未获取到录音文件，请重试');
          return;
        }
        setIsTranscribing(true);
        const transcript = await transcribeAudioFile(settings.ai, uri);
        setRawText((prev) =>
          prev.trim() ? `${prev.trim()}\n${transcript}` : transcript
        );
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : '语音转写失败，请检查配置'
        );
      } finally {
        setIsTranscribing(false);
      }
      return;
    }

    try {
      const { granted } = await requestRecordingPermissionsAsync();
      if (!granted) {
        setErrorMsg('未获得麦克风权限，无法进行语音输入');
        return;
      }
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setIsRecording(true);
      setVoiceHint('录音中…说完后再次点击停止并自动转文字');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? `无法启动录音：${err.message}` : '启动录音失败'
      );
    }
  };

  const handleExtract = async () => {
    setErrorMsg('');
    if (!rawText.trim() && !imageBase64) {
      setErrorMsg('请先粘贴通知文字、使用语音输入，或上传一张通知截图');
      return;
    }

    if (!hasApiKey) {
      setErrorMsg('尚未配置当前 AI 模型的 API Key，请先前往「设置」填入并检测。');
      return;
    }

    setIsExtracting(true);
    try {
      const extracted = await extractTasksWithAI(
        activeConfig,
        {
          text: rawText,
          imageBase64,
          imageMimeType,
        },
        settings.basic.categories,
        settings.profile
      );
      setDrafts(extracted);
      setStep('confirm');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'AI 解析失败，请检查接口配置后重试'
      );
    } finally {
      setIsExtracting(false);
    }
  };

  const handleManualEntry = () => {
    setErrorMsg('');
    setDrafts([
      {
        tempId: `manual_${Date.now()}`,
        title: rawText.trim().slice(0, 30) || '',
        deadline: '',
        category: settings.basic.categories[0] || '生活',
        locationOrMethod: '',
        status: '待办',
        notes: rawText.trim().length > 30 ? rawText.trim() : '',
      },
    ]);
    setStep('confirm');
  };

  const updateDraftField = <K extends keyof ExtractedDraftItem>(
    tempId: string,
    field: K,
    value: ExtractedDraftItem[K]
  ) => {
    setDrafts((prev) =>
      prev.map((d) => (d.tempId === tempId ? { ...d, [field]: value } : d))
    );
  };

  const removeDraft = (tempId: string) => {
    setDrafts((prev) => prev.filter((d) => d.tempId !== tempId));
  };

  const appendBlankDraft = () => {
    setDrafts((prev) => [
      ...prev,
      {
        tempId: `extra_${Date.now()}`,
        title: '',
        deadline: '',
        category: settings.basic.categories[0] || '生活',
        locationOrMethod: '',
        status: '待办',
        notes: '',
      },
    ]);
  };

  const handleFinalConfirm = () => {
    const valid = drafts.filter((d) => d.title.trim().length > 0);
    if (valid.length === 0) {
      Alert.alert('提示', '请至少保留一条填写了「事项」名称的记录');
      return;
    }
    onConfirmAdd(valid, rawText.trim(), imageUri || undefined);
    resetAndClose();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={resetAndClose}
    >
      <KeyboardAvoidingView
        style={[styles.overlay, { backgroundColor: colors.overlay }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              height: step === 'input' ? twoThirdsHeight : undefined,
              minHeight: twoThirdsHeight,
              maxHeight: maxSheetHeight,
            },
          ]}
        >
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <Text
              style={[
                styles.headerTitle,
                { color: colors.textPrimary, fontSize: fs(17.5) },
              ]}
            >
              {step === 'input' ? '添加事项' : '确认事项'}
            </Text>
            <TouchableOpacity onPress={resetAndClose} style={styles.closeBtn}>
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {step === 'input' ? (
            <>
              <ScrollView
                style={styles.body}
                contentContainerStyle={[
                  styles.bodyContent,
                  styles.bodyContentFill,
                ]}
                keyboardShouldPersistTaps="handled"
              >
                <View
                  style={[
                    styles.modelBanner,
                    {
                      backgroundColor: hasApiKey
                        ? colors.primarySoft
                        : colors.warningSoft,
                    },
                  ]}
                >
                  <View style={styles.modelBannerLeft}>
                    <Ionicons
                      name={hasApiKey ? 'sparkles' : 'warning-outline'}
                      size={16}
                      color={hasApiKey ? colors.primary : colors.warningText}
                    />
                    <Text
                      style={[
                        styles.modelBannerText,
                        {
                          fontSize: fs(12.5),
                          color: hasApiKey
                            ? colors.primaryDark
                            : colors.warningText,
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {hasApiKey
                        ? `${activePreset.shortName} · ${activeConfig.model}`
                        : '未配置 API Key'}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => {
                      resetAndClose();
                      onOpenSettings();
                    }}
                  >
                    <Text
                      style={[
                        styles.modelBannerLink,
                        { color: colors.primary, fontSize: fs(12.5) },
                      ]}
                    >
                      {hasApiKey ? '切换' : '去设置'}
                    </Text>
                  </TouchableOpacity>
                </View>

                <View
                  style={[
                    styles.inputBox,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <TextInput
                    style={[
                      styles.textArea,
                      { color: colors.textPrimary, fontSize: fs(14.5) },
                    ]}
                    value={rawText}
                    onChangeText={(t) => {
                      setRawText(t);
                      if (errorMsg) setErrorMsg('');
                    }}
                    placeholder="输入、粘贴通知或语音录入..."
                    placeholderTextColor={colors.textMuted}
                    multiline
                    textAlignVertical="top"
                  />
                  {!!rawText && (
                    <TouchableOpacity
                      style={styles.clearTextBtn}
                      onPress={() => setRawText('')}
                    >
                      <Text
                        style={[
                          styles.clearTextLabel,
                          { color: colors.textMuted, fontSize: fs(12) },
                        ]}
                      >
                        清空
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>

                <View style={styles.toolGrid}>
                  <TouchableOpacity
                    style={[
                      styles.toolBtn,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderColor: colors.border,
                      },
                    ]}
                    onPress={handlePasteClipboard}
                  >
                    <Ionicons
                      name="clipboard-outline"
                      size={18}
                      color={colors.primary}
                    />
                    <Text
                      style={[
                        styles.toolBtnText,
                        { color: colors.textPrimary, fontSize: fs(12.5) },
                      ]}
                    >
                      粘贴通知
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.toolBtn,
                      {
                        backgroundColor: isRecording
                          ? colors.dangerSoft
                          : colors.surfaceMuted,
                        borderColor: isRecording
                          ? colors.danger
                          : colors.border,
                      },
                    ]}
                    onPress={handleToggleVoice}
                    disabled={isTranscribing}
                  >
                    {isTranscribing ? (
                      <ActivityIndicator size="small" color={colors.primary} />
                    ) : (
                      <Ionicons
                        name={isRecording ? 'stop-circle' : 'mic-outline'}
                        size={18}
                        color={isRecording ? colors.danger : colors.primary}
                      />
                    )}
                    <Text
                      style={[
                        styles.toolBtnText,
                        {
                          fontSize: fs(12.5),
                          color: isRecording
                            ? colors.danger
                            : colors.textPrimary,
                        },
                      ]}
                    >
                      {isTranscribing
                        ? '转写中'
                        : isRecording
                          ? '停止语音'
                          : '语音输入'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.toolBtn,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderColor: colors.border,
                      },
                    ]}
                    onPress={() => handlePickImage(false)}
                  >
                    <Ionicons
                      name="image-outline"
                      size={18}
                      color={colors.primary}
                    />
                    <Text
                      style={[
                        styles.toolBtnText,
                        { color: colors.textPrimary, fontSize: fs(12.5) },
                      ]}
                    >
                      上传截图
                    </Text>
                  </TouchableOpacity>

                  {Platform.OS !== 'web' ? (
                    <TouchableOpacity
                      style={[
                        styles.toolBtn,
                        {
                          backgroundColor: colors.surfaceMuted,
                          borderColor: colors.border,
                        },
                      ]}
                      onPress={() => handlePickImage(true)}
                    >
                      <Ionicons
                        name="camera-outline"
                        size={18}
                        color={colors.primary}
                      />
                      <Text
                        style={[
                          styles.toolBtnText,
                          { color: colors.textPrimary, fontSize: fs(12.5) },
                        ]}
                      >
                        拍照识别
                      </Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      style={[
                        styles.toolBtn,
                        {
                          backgroundColor: colors.surfaceMuted,
                          borderColor: colors.border,
                        },
                      ]}
                      onPress={() => {
                        setErrorMsg('');
                        setRawText(SAMPLE_NOTIFICATION);
                      }}
                    >
                      <Ionicons
                        name="flash-outline"
                        size={18}
                        color={colors.purple}
                      />
                      <Text
                        style={[
                          styles.toolBtnText,
                          { color: colors.purple, fontSize: fs(12.5) },
                        ]}
                      >
                        填入示例
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>

                {!!voiceHint && (
                  <View
                    style={[
                      styles.voiceHintBanner,
                      { backgroundColor: colors.dangerSoft },
                    ]}
                  >
                    <Ionicons name="radio" size={15} color={colors.danger} />
                    <Text
                      style={[
                        styles.voiceHintText,
                        { color: colors.danger, fontSize: fs(12.5) },
                      ]}
                    >
                      {voiceHint}
                    </Text>
                  </View>
                )}

                {!!imageUri && (
                  <View
                    style={[
                      styles.imagePreviewCard,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Image
                      source={{ uri: imageUri }}
                      style={styles.previewImg}
                      resizeMode="cover"
                    />
                    <View style={styles.imagePreviewInfo}>
                      <Text
                        style={[
                          styles.imagePreviewTitle,
                          { color: colors.textPrimary, fontSize: fs(13) },
                        ]}
                      >
                        已添加截图
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => {
                        setImageUri(null);
                        setImageBase64(null);
                      }}
                      style={styles.removeImgBtn}
                    >
                      <Ionicons
                        name="close-circle"
                        size={22}
                        color={colors.textMuted}
                      />
                    </TouchableOpacity>
                  </View>
                )}

                {!!errorMsg && (
                  <View
                    style={[
                      styles.errorBox,
                      {
                        backgroundColor: colors.dangerSoft,
                        borderColor: colors.danger,
                      },
                    ]}
                  >
                    <Ionicons
                      name="alert-circle"
                      size={16}
                      color={colors.danger}
                    />
                    <Text
                      style={[
                        styles.errorText,
                        { color: colors.dangerText, fontSize: fs(12.5) },
                      ]}
                    >
                      {errorMsg}
                    </Text>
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
                    styles.secondaryBtn,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                    },
                  ]}
                  onPress={handleManualEntry}
                  disabled={isExtracting}
                >
                  <Text
                    style={[
                      styles.secondaryBtnText,
                      { color: colors.textSecondary, fontSize: fs(14) },
                    ]}
                  >
                    手动录入
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.primaryBtn,
                    { backgroundColor: colors.primary },
                    isExtracting && styles.primaryBtnDisabled,
                  ]}
                  onPress={handleExtract}
                  disabled={isExtracting}
                >
                  {isExtracting ? (
                    <>
                      <ActivityIndicator size="small" color="#FFFFFF" />
                      <Text
                        style={[styles.primaryBtnText, { fontSize: fs(14.5) }]}
                      >
                        提取中...
                      </Text>
                    </>
                  ) : (
                    <>
                      <Ionicons name="sparkles" size={17} color="#FFFFFF" />
                      <Text
                        style={[styles.primaryBtnText, { fontSize: fs(14.5) }]}
                      >
                        提取信息
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </>
          ) : (
            <>
              <ScrollView
                style={styles.body}
                contentContainerStyle={[
                  styles.bodyContent,
                  styles.bodyContentFill,
                ]}
                keyboardShouldPersistTaps="handled"
              >
                {drafts.map((draft, index) => {
                  const rem = getRemainingDaysInfo(
                    draft.deadline,
                    draft.status,
                    isDark
                  );
                  return (
                    <View
                      key={draft.tempId}
                      style={[
                        styles.draftCard,
                        {
                          backgroundColor: colors.surfaceMuted,
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      <View style={styles.draftCardHeader}>
                        <View style={styles.draftIndexWrap}>
                          <Text
                            style={[
                              styles.draftIndex,
                              { color: colors.textPrimary, fontSize: fs(14) },
                            ]}
                          >
                            事项 #{index + 1}
                          </Text>
                          <View
                            style={[styles.remPill, { backgroundColor: rem.bg }]}
                          >
                            <Text
                              style={[
                                styles.remPillText,
                                { color: rem.text, fontSize: fs(11.5) },
                              ]}
                            >
                              {rem.label}
                            </Text>
                          </View>
                        </View>
                        {drafts.length > 1 && (
                          <TouchableOpacity
                            onPress={() => removeDraft(draft.tempId)}
                            style={styles.draftRemoveBtn}
                          >
                            <Ionicons
                              name="trash-outline"
                              size={16}
                              color={colors.danger}
                            />
                          </TouchableOpacity>
                        )}
                      </View>

                      <View style={styles.formItem}>
                        <Text
                          style={[
                            styles.formLabel,
                            { color: colors.textSecondary, fontSize: fs(12) },
                          ]}
                        >
                          事项 *
                        </Text>
                        <TextInput
                          style={[
                            styles.formInput,
                            {
                              backgroundColor: colors.surface,
                              borderColor: colors.border,
                              color: colors.textPrimary,
                              fontSize: fs(14),
                            },
                          ]}
                          value={draft.title}
                          onChangeText={(v) =>
                            updateDraftField(draft.tempId, 'title', v)
                          }
                          placeholder="请输入简略事项"
                          placeholderTextColor={colors.textMuted}
                        />
                      </View>

                      <View style={styles.formItem}>
                        <Text
                          style={[
                            styles.formLabel,
                            { color: colors.textSecondary, fontSize: fs(12) },
                          ]}
                        >
                          截止时间 (DDL)
                        </Text>
                        <TextInput
                          style={[
                            styles.formInput,
                            {
                              backgroundColor: colors.surface,
                              borderColor: colors.border,
                              color: colors.textPrimary,
                              fontSize: fs(14),
                            },
                          ]}
                          value={draft.deadline}
                          onChangeText={(v) =>
                            updateDraftField(draft.tempId, 'deadline', v)
                          }
                          placeholder="YYYY-MM-DD HH:mm（留空为未设定）"
                          placeholderTextColor={colors.textMuted}
                        />
                        <View style={styles.quickDateRow}>
                          {[
                            { label: '今天18点', v: getQuickDeadline(0, 18, 0) },
                            { label: '明天18点', v: getQuickDeadline(1, 18, 0) },
                            { label: '3天后', v: getQuickDeadline(3, 18, 0) },
                            { label: '7天后', v: getQuickDeadline(7, 18, 0) },
                            { label: '无DDL', v: '' },
                          ].map((q) => (
                            <TouchableOpacity
                              key={q.label}
                              style={[
                                styles.quickDateBtn,
                                { backgroundColor: colors.primarySoft },
                              ]}
                              onPress={() =>
                                updateDraftField(draft.tempId, 'deadline', q.v)
                              }
                            >
                              <Text
                                style={[
                                  styles.quickDateText,
                                  { color: colors.primary, fontSize: fs(11.5) },
                                ]}
                              >
                                {q.label}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      </View>

                      <SelectDropdown
                        label="分类标签"
                        modalTitle="选择分类标签"
                        value={draft.category}
                        options={settings.basic.categories.map((cat) => ({
                          value: cat,
                          label: cat,
                        }))}
                        onSelect={(v) =>
                          updateDraftField(draft.tempId, 'category', v)
                        }
                      />

                      <View style={styles.formItem}>
                        <Text
                          style={[
                            styles.formLabel,
                            { color: colors.textSecondary, fontSize: fs(12) },
                          ]}
                        >
                          地点 / 提交方式
                        </Text>
                        <TextInput
                          style={[
                            styles.formInput,
                            {
                              backgroundColor: colors.surface,
                              borderColor: colors.border,
                              color: colors.textPrimary,
                              fontSize: fs(14),
                            },
                          ]}
                          value={draft.locationOrMethod}
                          onChangeText={(v) =>
                            updateDraftField(
                              draft.tempId,
                              'locationOrMethod',
                              v
                            )
                          }
                          placeholder="如：微信群接龙 / 邮箱 / 某某地点"
                          placeholderTextColor={colors.textMuted}
                        />
                      </View>

                      <SelectDropdown
                        label="状态"
                        modalTitle="选择状态"
                        value={draft.status}
                        options={TASK_STATUS_LIST.map((st: TaskStatus) => ({
                          value: st,
                          label: st,
                          dotColor: statusColors[st].dot,
                        }))}
                        onSelect={(v) =>
                          updateDraftField(draft.tempId, 'status', v)
                        }
                      />

                      <View style={styles.formItem}>
                        <Text
                          style={[
                            styles.formLabel,
                            { color: colors.textSecondary, fontSize: fs(12) },
                          ]}
                        >
                          备注
                        </Text>
                        <TextInput
                          style={[
                            styles.formInput,
                            {
                              backgroundColor: colors.surface,
                              borderColor: colors.border,
                              color: colors.textPrimary,
                              fontSize: fs(14),
                            },
                          ]}
                          value={draft.notes}
                          onChangeText={(v) =>
                            updateDraftField(draft.tempId, 'notes', v)
                          }
                          placeholder="材料要求、注意事项等"
                          placeholderTextColor={colors.textMuted}
                        />
                      </View>
                    </View>
                  );
                })}

                <TouchableOpacity
                  style={[
                    styles.addMoreDraftBtn,
                    {
                      borderColor: colors.primary,
                      backgroundColor: colors.primarySoft,
                    },
                  ]}
                  onPress={appendBlankDraft}
                >
                  <Ionicons
                    name="add-circle-outline"
                    size={17}
                    color={colors.primary}
                  />
                  <Text
                    style={[
                      styles.addMoreDraftText,
                      { color: colors.primary, fontSize: fs(13) },
                    ]}
                  >
                    再补充一条事项
                  </Text>
                </TouchableOpacity>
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
                    styles.secondaryBtn,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                    },
                  ]}
                  onPress={() => setStep('input')}
                >
                  <Text
                    style={[
                      styles.secondaryBtnText,
                      { color: colors.textSecondary, fontSize: fs(14) },
                    ]}
                  >
                    返回修改
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.primaryBtn,
                    { backgroundColor: colors.primary },
                  ]}
                  onPress={handleFinalConfirm}
                >
                  <Ionicons name="checkmark-done" size={18} color="#FFFFFF" />
                  <Text
                    style={[styles.primaryBtnText, { fontSize: fs(14.5) }]}
                  >
                    确认加入（{drafts.length}）
                  </Text>
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 14,
    borderBottomWidth: 1,
  },
  headerTitle: {
    fontWeight: '800',
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
  },
  stepBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  stepBadgeTextActive: {
    fontWeight: '700',
  },
  closeBtn: {
    padding: 4,
  },
  body: {
    flex: 1,
  },
  bodyContent: {
    padding: 18,
    gap: 14,
  },
  bodyContentFill: {
    flexGrow: 1,
  },
  modelBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    gap: 8,
  },
  modelBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
  },
  modelBannerText: {
    fontWeight: '600',
    flex: 1,
  },
  modelBannerLink: {
    fontWeight: '700',
  },
  inputBox: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    minHeight: 180,
  },
  textArea: {
    flex: 1,
    lineHeight: 22,
    minHeight: 148,
  },
  clearTextBtn: {
    alignSelf: 'flex-end',
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  clearTextLabel: {
    fontWeight: '600',
  },
  toolGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  toolBtn: {
    flex: 1,
    minWidth: '22%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  toolBtnText: {
    fontWeight: '700',
  },
  sampleInlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 4,
  },
  sampleInlineText: {
    fontWeight: '600',
  },
  voiceHintBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  voiceHintText: {
    fontWeight: '600',
  },
  imagePreviewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  previewImg: {
    width: 58,
    height: 58,
    borderRadius: 8,
    backgroundColor: '#1E293B',
  },
  imagePreviewInfo: {
    flex: 1,
    gap: 3,
  },
  imagePreviewTitle: {
    fontWeight: '700',
  },
  imagePreviewDesc: {
    lineHeight: 16,
  },
  removeImgBtn: {
    padding: 2,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    padding: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  errorText: {
    flex: 1,
    lineHeight: 18,
  },
  confirmNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 11,
    borderRadius: 12,
  },
  confirmNoticeText: {
    flex: 1,
    lineHeight: 18,
    fontWeight: '500',
  },
  draftCard: {
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    gap: 12,
  },
  draftCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  draftIndexWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  draftIndex: {
    fontWeight: '800',
  },
  remPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
  },
  remPillText: {
    fontWeight: '700',
  },
  draftRemoveBtn: {
    padding: 4,
  },
  formItem: {
    gap: 6,
  },
  formLabel: {
    fontWeight: '700',
  },
  formInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  quickDateRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  quickDateBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 7,
  },
  quickDateText: {
    fontWeight: '600',
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
  },
  addMoreDraftBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  addMoreDraftText: {
    fontWeight: '700',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderTopWidth: 1,
  },
  secondaryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  secondaryBtnText: {
    fontWeight: '700',
  },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 12,
    borderRadius: 12,
  },
  primaryBtnDisabled: {
    opacity: 0.72,
  },
  primaryBtnText: {
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
