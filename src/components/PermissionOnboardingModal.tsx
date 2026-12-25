import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '../context/AppThemeContext';
import {
  APP_PERMISSIONS,
  AppPermissionDescriptor,
  AppPermissionKey,
  AppPermissionStatus,
  getAllPermissionStatuses,
  PermissionStatusMap,
  requestSinglePermission,
} from '../services/permissionService';

interface PermissionOnboardingModalProps {
  visible: boolean;
  /** onboarding: 首次启动引导；manage: 从设置页重新查看与管理 */
  mode?: 'onboarding' | 'manage';
  onComplete: (result: {
    notificationsGranted: boolean;
    calendarGranted: boolean;
  }) => void;
}

const INITIAL_STATUSES: PermissionStatusMap = {
  notifications: 'undetermined',
  calendar: 'undetermined',
  microphone: 'undetermined',
  photos: 'undetermined',
  camera: 'undetermined',
};

export function PermissionOnboardingModal({
  visible,
  mode = 'onboarding',
  onComplete,
}: PermissionOnboardingModalProps) {
  const { colors, fs } = useAppTheme();

  const [statuses, setStatuses] =
    useState<PermissionStatusMap>(INITIAL_STATUSES);
  const [busyKey, setBusyKey] = useState<AppPermissionKey | 'batch' | null>(
    null
  );

  useEffect(() => {
    if (!visible) return;
    let mounted = true;
    void (async () => {
      const current = await getAllPermissionStatuses();
      if (mounted) {
        setStatuses(current);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [visible]);

  const handleAllowSingle = async (key: AppPermissionKey) => {
    setBusyKey(key);
    try {
      const next = await requestSinglePermission(key);
      setStatuses((prev) => ({ ...prev, [key]: next }));
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeclineSingle = (key: AppPermissionKey) => {
    setStatuses((prev) => ({ ...prev, [key]: 'skipped' }));
  };

  const handleBatchRecommendedAndEnter = async () => {
    setBusyKey('batch');
    try {
      const nextStatuses: PermissionStatusMap = { ...statuses };
      const recommendedKeys: AppPermissionKey[] = ['notifications', 'calendar'];
      for (const key of recommendedKeys) {
        const cur = nextStatuses[key];
        if (cur === 'undetermined') {
          nextStatuses[key] = await requestSinglePermission(key);
        }
      }
      setStatuses(nextStatuses);
      onComplete({
        notificationsGranted: nextStatuses.notifications === 'granted',
        calendarGranted: nextStatuses.calendar === 'granted',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleEnterDirectly = () => {
    onComplete({
      notificationsGranted: statuses.notifications === 'granted',
      calendarGranted: statuses.calendar === 'granted',
    });
  };

  const hasPendingRecommended =
    statuses.notifications === 'undetermined' ||
    (Platform.OS !== 'web' && statuses.calendar === 'undetermined');

  const recommendedList = APP_PERMISSIONS.filter(
    (p) => p.tier === 'recommended'
  );
  const optionalList = APP_PERMISSIONS.filter((p) => p.tier === 'optional');

  const getAccentColors = (accent: AppPermissionDescriptor['accent']) => {
    switch (accent) {
      case 'danger':
        return { bg: colors.dangerSoft, fg: colors.danger };
      case 'purple':
        return { bg: colors.purpleSoft, fg: colors.purple };
      case 'success':
        return { bg: colors.successSoft, fg: colors.success };
      case 'warning':
        return { bg: colors.warningSoft, fg: colors.warning };
      default:
        return { bg: colors.primarySoft, fg: colors.primary };
    }
  };

  const renderStatusPill = (status: AppPermissionStatus) => {
    if (status === 'granted') {
      return (
        <View style={[styles.tag, { backgroundColor: colors.successSoft }]}>
          <Text
            style={[
              styles.tagText,
              { color: colors.successText, fontSize: fs(11) },
            ]}
          >
            已允许
          </Text>
        </View>
      );
    }
    if (status === 'skipped' || status === 'denied') {
      return (
        <View style={[styles.tag, { backgroundColor: colors.surface }]}>
          <Text
            style={[
              styles.tagText,
              { color: colors.textMuted, fontSize: fs(11) },
            ]}
          >
            {status === 'skipped' ? '已拒绝/跳过' : '系统未开启'}
          </Text>
        </View>
      );
    }
    if (status === 'web_fallback') {
      return (
        <View style={[styles.tag, { backgroundColor: colors.primarySoft }]}>
          <Text
            style={[styles.tagText, { color: colors.primary, fontSize: fs(11) }]}
          >
            网页无需预授权
          </Text>
        </View>
      );
    }
    return (
      <View style={[styles.tag, { backgroundColor: colors.warningSoft }]}>
        <Text
          style={[
            styles.tagText,
            { color: colors.warningText, fontSize: fs(11) },
          ]}
        >
          待选择
        </Text>
      </View>
    );
  };

  const renderPermissionCard = (item: AppPermissionDescriptor) => {
    const status = statuses[item.key];
    const accent = getAccentColors(item.accent);
    const isBusy = busyKey === item.key || busyKey === 'batch';
    const isWebFallback =
      status === 'web_fallback' || (Platform.OS === 'web' && !item.webRequestable);
    const isSkipped = status === 'skipped';
    const reasonText =
      Platform.OS === 'web' && item.webReason ? item.webReason : item.reason;

    return (
      <View
        key={item.key}
        style={[
          styles.permCard,
          {
            backgroundColor: colors.surfaceMuted,
            borderColor:
              status === 'granted' ? colors.success : colors.border,
            opacity: isSkipped ? 0.76 : 1,
          },
        ]}
      >
        <View style={styles.permHeaderRow}>
          <View style={[styles.permIcon, { backgroundColor: accent.bg }]}>
            <Ionicons name={item.icon} size={19} color={accent.fg} />
          </View>
          <View style={styles.permHeaderInfo}>
            <View style={styles.permTitleRow}>
              <Text
                style={[
                  styles.permTitle,
                  { color: colors.textPrimary, fontSize: fs(14) },
                ]}
              >
                {item.title}
              </Text>
              {renderStatusPill(isWebFallback ? 'web_fallback' : status)}
            </View>
            <Text
              style={[
                styles.tierLabel,
                {
                  color:
                    item.tier === 'recommended'
                      ? colors.primary
                      : colors.textMuted,
                  fontSize: fs(11),
                },
              ]}
            >
              {item.tierLabel}
            </Text>
          </View>
        </View>

        <Text
          style={[
            styles.permReason,
            { color: colors.textSecondary, fontSize: fs(12.2) },
          ]}
        >
          {reasonText}
        </Text>

        {!isWebFallback && status !== 'granted' && (
          <View style={styles.permActionRow}>
            <TouchableOpacity
              style={[
                styles.allowBtn,
                { backgroundColor: colors.primary },
                isBusy && { opacity: 0.65 },
              ]}
              onPress={() => void handleAllowSingle(item.key)}
              disabled={isBusy}
              activeOpacity={0.8}
            >
              {busyKey === item.key ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={[styles.allowBtnText, { fontSize: fs(12) }]}>
                  {isSkipped || status === 'denied' ? '重新允许' : '允许'}
                </Text>
              )}
            </TouchableOpacity>

            {!isSkipped && (
              <TouchableOpacity
                style={[
                  styles.declineBtn,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.borderStrong,
                  },
                ]}
                onPress={() => handleDeclineSingle(item.key)}
                disabled={isBusy}
                activeOpacity={0.75}
              >
                <Text
                  style={[
                    styles.declineBtnText,
                    { color: colors.textSecondary, fontSize: fs(12) },
                  ]}
                >
                  拒绝
                </Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>
    );
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={mode === 'manage' ? handleEnterDirectly : undefined}
    >
      <View style={[styles.overlay, { backgroundColor: colors.overlay }]}>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          {/* 顶部固定标题 */}
          <View style={[styles.cardHeader, { borderBottomColor: colors.border }]}>
            <View style={styles.headerLeft}>
              <View
                style={[
                  styles.heroIcon,
                  { backgroundColor: colors.primarySoft },
                ]}
              >
                <Ionicons
                  name="shield-checkmark"
                  size={20}
                  color={colors.primary}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.title,
                    { color: colors.textPrimary, fontSize: fs(17) },
                  ]}
                >
                  {mode === 'onboarding' ? '权限申请' : '权限管理'}
                </Text>
                <Text
                  style={[
                    styles.subtitle,
                    { color: colors.textSecondary, fontSize: fs(12) },
                  ]}
                >
                  按需开启，可随时拒绝
                </Text>
              </View>
            </View>
            {mode === 'manage' && (
              <TouchableOpacity
                onPress={handleEnterDirectly}
                style={styles.closeBtn}
              >
                <Ionicons
                  name="close"
                  size={22}
                  color={colors.textSecondary}
                />
              </TouchableOpacity>
            )}
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.body}
            showsVerticalScrollIndicator={false}
          >
            {/* 分组一：提醒权限 */}
            <Text
              style={[
                styles.groupTitle,
                { color: colors.textSecondary, fontSize: fs(12) },
              ]}
            >
              提醒（推荐）
            </Text>
            {recommendedList.map(renderPermissionCard)}

            {/* 分组二：录入权限 */}
            <Text
              style={[
                styles.groupTitle,
                { color: colors.textSecondary, fontSize: fs(12), marginTop: 4 },
              ]}
            >
              语音与识图（可选）
            </Text>
            {optionalList.map(renderPermissionCard)}

            <Text
              style={[
                styles.privacyNote,
                {
                  color: colors.textMuted,
                  fontSize: fs(11.5),
                  textAlign: 'center',
                  marginTop: 2,
                },
              ]}
            >
              网络仅用于请求你配置的 AI 接口，数据仅存本机。
            </Text>
          </ScrollView>

          {/* 底部固定按钮 */}
          <View
            style={[
              styles.footer,
              {
                borderTopColor: colors.border,
                backgroundColor: colors.surface,
              },
            ]}
          >
            {mode === 'onboarding' ? (
              <>
                <TouchableOpacity
                  style={[
                    styles.primaryBtn,
                    { backgroundColor: colors.primary },
                    busyKey !== null && { opacity: 0.72 },
                  ]}
                  onPress={
                    hasPendingRecommended
                      ? () => void handleBatchRecommendedAndEnter()
                      : handleEnterDirectly
                  }
                  disabled={busyKey !== null}
                  activeOpacity={0.85}
                >
                  {busyKey === 'batch' ? (
                    <>
                      <ActivityIndicator size="small" color="#FFFFFF" />
                      <Text
                        style={[styles.primaryBtnText, { fontSize: fs(14) }]}
                      >
                        正在向系统申请权限...
                      </Text>
                    </>
                  ) : (
                    <>
                      <Ionicons
                        name="checkmark-circle-outline"
                        size={18}
                        color="#FFFFFF"
                      />
                      <Text
                        style={[styles.primaryBtnText, { fontSize: fs(14) }]}
                      >
                        {hasPendingRecommended
                          ? '开启推荐权限并进入'
                          : '进入应用'}
                      </Text>
                    </>
                  )}
                </TouchableOpacity>

                {hasPendingRecommended && (
                  <TouchableOpacity
                    style={styles.skipBtn}
                    onPress={handleEnterDirectly}
                    disabled={busyKey !== null}
                  >
                    <Text
                      style={[
                        styles.skipBtnText,
                        { color: colors.textMuted, fontSize: fs(12.5) },
                      ]}
                    >
                      暂不开启，直接进入
                    </Text>
                  </TouchableOpacity>
                )}
              </>
            ) : (
              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  { backgroundColor: colors.primary },
                ]}
                onPress={handleEnterDirectly}
                activeOpacity={0.85}
              >
                <Text style={[styles.primaryBtnText, { fontSize: fs(14) }]}>
                  完成
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 20,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    maxHeight: '90%',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.2,
    shadowRadius: 24,
    elevation: 16,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  heroIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontWeight: '800',
  },
  subtitle: {
    marginTop: 2,
  },
  closeBtn: {
    padding: 4,
    marginLeft: 6,
  },
  scroll: {
    flexGrow: 0,
  },
  body: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 10,
  },
  groupTitle: {
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  permCard: {
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    gap: 7,
  },
  permHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  permIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permHeaderInfo: {
    flex: 1,
    gap: 2,
  },
  permTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  permTitle: {
    fontWeight: '700',
  },
  tierLabel: {
    fontWeight: '600',
  },
  permReason: {
    lineHeight: 18,
  },
  permDeclineNote: {
    lineHeight: 16,
  },
  permActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  allowBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 78,
  },
  allowBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  declineBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  declineBtnText: {
    fontWeight: '600',
  },
  tag: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 99,
  },
  tagText: {
    fontWeight: '700',
  },
  privacyBox: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    gap: 5,
    marginTop: 2,
  },
  privacyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  privacyNote: {
    lineHeight: 17,
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 14,
    borderTopWidth: 1,
    gap: 8,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 12,
    borderRadius: 12,
  },
  primaryBtnText: {
    fontWeight: '700',
    color: '#FFFFFF',
  },
  skipBtn: {
    alignItems: 'center',
    paddingVertical: 4,
  },
  skipBtnText: {
    fontWeight: '600',
  },
});
