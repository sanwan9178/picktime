import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { APP_VERSION } from '../constants/appVersion';
import { useAppTheme } from '../context/AppThemeContext';
import {
  openUpdateDownload,
  RemoteReleaseInfo,
} from '../services/updateService';

interface UpdateModalProps {
  visible: boolean;
  release: RemoteReleaseInfo | null;
  onClose: () => void;
  onIgnoreVersion: (version: string) => void;
}

export function UpdateModal({
  visible,
  release,
  onClose,
  onIgnoreVersion,
}: UpdateModalProps) {
  const { colors, fs } = useAppTheme();
  const [actionTip, setActionTip] = useState('');

  if (!release) return null;

  const handleUpdateNow = async () => {
    setActionTip('');
    const res = await openUpdateDownload(release);
    if (!res.ok) {
      setActionTip(res.message);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={release.mandatory ? undefined : onClose}
    >
      <View style={[styles.overlay, { backgroundColor: colors.overlay }]}>
        {!release.mandatory && (
          <Pressable style={styles.backdrop} onPress={onClose} />
        )}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <View style={styles.headerLeft}>
              <View
                style={[
                  styles.iconWrap,
                  { backgroundColor: colors.primarySoft },
                ]}
              >
                <Ionicons
                  name="arrow-up-circle"
                  size={22}
                  color={colors.primary}
                />
              </View>
              <View>
                <Text
                  style={[
                    styles.title,
                    { color: colors.textPrimary, fontSize: fs(16.5) },
                  ]}
                >
                  发现新版本 v{release.version}
                </Text>
                <Text
                  style={{
                    color: colors.textMuted,
                    fontSize: fs(11.5),
                    marginTop: 2,
                  }}
                >
                  当前 v{APP_VERSION}
                  {release.releaseDate ? ` · ${release.releaseDate}` : ''}
                </Text>
              </View>
            </View>
            {!release.mandatory && (
              <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                <Ionicons
                  name="close"
                  size={21}
                  color={colors.textSecondary}
                />
              </TouchableOpacity>
            )}
          </View>

          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            nestedScrollEnabled
            showsVerticalScrollIndicator={false}
          >
            {release.changelog.map((line, idx) => (
              <View key={`${idx}_${line}`} style={styles.logRow}>
                <View
                  style={[styles.bullet, { backgroundColor: colors.primary }]}
                />
                <Text
                  style={[
                    styles.logText,
                    { color: colors.textPrimary, fontSize: fs(13.5) },
                  ]}
                >
                  {line}
                </Text>
              </View>
            ))}

            {!!actionTip && (
              <Text style={{ color: colors.danger, fontSize: fs(12) }}>
                {actionTip}
              </Text>
            )}
          </ScrollView>

          <View style={[styles.footer, { borderTopColor: colors.border }]}>
            <TouchableOpacity
              style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
              onPress={() => void handleUpdateNow()}
              activeOpacity={0.85}
            >
              <Ionicons name="download-outline" size={17} color="#FFFFFF" />
              <Text style={[styles.primaryBtnText, { fontSize: fs(14) }]}>
                立即更新
              </Text>
            </TouchableOpacity>

            {!release.mandatory && (
              <View style={styles.secondaryRow}>
                <TouchableOpacity onPress={onClose} style={styles.textBtn}>
                  <Text
                    style={{
                      color: colors.textSecondary,
                      fontSize: fs(12.5),
                      fontWeight: '600',
                    }}
                  >
                    暂不更新
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    onIgnoreVersion(release.version);
                    onClose();
                  }}
                  style={styles.textBtn}
                >
                  <Text
                    style={{
                      color: colors.textMuted,
                      fontSize: fs(12.5),
                      fontWeight: '600',
                    }}
                  >
                    忽略此版本
                  </Text>
                </TouchableOpacity>
              </View>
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
    padding: 20,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    maxHeight: '80%',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.2,
    shadowRadius: 24,
    elevation: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontWeight: '800',
  },
  closeBtn: {
    padding: 4,
  },
  body: {
    flexGrow: 0,
  },
  bodyContent: {
    padding: 16,
    gap: 9,
  },
  logRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  bullet: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginTop: 7,
  },
  logText: {
    flex: 1,
    lineHeight: 20,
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
    color: '#FFFFFF',
    fontWeight: '700',
  },
  secondaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingTop: 2,
  },
  textBtn: {
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
});
