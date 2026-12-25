import { Platform } from 'react-native';
import {
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
} from 'expo-audio';
import * as ImagePicker from 'expo-image-picker';
import {
  getCalendarPermissionStatus,
  requestCalendarPermission,
} from './calendarService';
import {
  getNotificationPermissionStatus,
  requestNotificationPermission,
} from './notificationService';

export type AppPermissionKey =
  | 'notifications'
  | 'calendar'
  | 'microphone'
  | 'photos'
  | 'camera';

export type AppPermissionStatus =
  | 'granted'
  | 'denied'
  | 'undetermined'
  | 'skipped'
  | 'web_fallback';

export interface AppPermissionDescriptor {
  key: AppPermissionKey;
  title: string;
  tier: 'recommended' | 'optional';
  tierLabel: string;
  icon:
    | 'notifications-outline'
    | 'calendar-outline'
    | 'mic-outline'
    | 'images-outline'
    | 'camera-outline';
  accent: 'danger' | 'primary' | 'purple' | 'success' | 'warning';
  reason: string;
  webReason?: string;
  ifDeclined: string;
  /** 是否在 Web 端也支持真实的浏览器权限弹窗 */
  webRequestable: boolean;
}

export const APP_PERMISSIONS: AppPermissionDescriptor[] = [
  {
    key: 'notifications',
    title: '通知',
    tier: 'recommended',
    tierLabel: '推荐 · 可拒绝',
    icon: 'notifications-outline',
    accent: 'danger',
    reason: '临近截止时间时推送提醒。',
    ifDeclined: '',
    webRequestable: true,
  },
  {
    key: 'calendar',
    title: '系统日历',
    tier: 'recommended',
    tierLabel: '推荐 · 可拒绝',
    icon: 'calendar-outline',
    accent: 'primary',
    reason: '写入系统日历并设闹钟，后台关闭也能准时提醒。',
    webReason: '手机端自动写入系统日历，网页版可导出 .ics 文件。',
    ifDeclined: '',
    webRequestable: false,
  },
  {
    key: 'microphone',
    title: '麦克风',
    tier: 'optional',
    tierLabel: '可选 · 可拒绝',
    icon: 'mic-outline',
    accent: 'purple',
    reason: '用于语音录入事项。',
    ifDeclined: '',
    webRequestable: true,
  },
  {
    key: 'photos',
    title: '相册',
    tier: 'optional',
    tierLabel: '可选 · 可拒绝',
    icon: 'images-outline',
    accent: 'success',
    reason: '用于选取通知截图。',
    webReason: '网页端选图时按次授权。',
    ifDeclined: '',
    webRequestable: false,
  },
  {
    key: 'camera',
    title: '相机',
    tier: 'optional',
    tierLabel: '可选 · 可拒绝',
    icon: 'camera-outline',
    accent: 'warning',
    reason: '用于拍摄纸质或屏幕通知。',
    webReason: '仅手机端拍照使用。',
    ifDeclined: '',
    webRequestable: false,
  },
];

export type PermissionStatusMap = Record<AppPermissionKey, AppPermissionStatus>;

function mapExpoStatus(
  status: string | undefined,
  granted: boolean
): AppPermissionStatus {
  if (granted || status === 'granted') return 'granted';
  if (status === 'denied') return 'denied';
  return 'undetermined';
}

async function getWebMicStatus(): Promise<AppPermissionStatus> {
  if (typeof navigator === 'undefined') return 'web_fallback';
  try {
    if (navigator.permissions && typeof navigator.permissions.query === 'function') {
      const res = await navigator.permissions.query({
        name: 'microphone' as PermissionName,
      });
      if (res.state === 'granted') return 'granted';
      if (res.state === 'denied') return 'denied';
      return 'undetermined';
    }
  } catch {
    // 部分浏览器不支持 permissions.query('microphone')
  }
  return navigator.mediaDevices &&
    typeof navigator.mediaDevices.getUserMedia === 'function'
    ? 'undetermined'
    : 'web_fallback';
}

async function requestWebMicPermission(): Promise<AppPermissionStatus> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    return 'web_fallback';
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    // 立即释放麦克风轨道，仅做权限申请不保持录音占用
    stream.getTracks().forEach((track) => track.stop());
    return 'granted';
  } catch {
    return 'denied';
  }
}

export async function getSinglePermissionStatus(
  key: AppPermissionKey
): Promise<AppPermissionStatus> {
  if (key === 'notifications') {
    const st = await getNotificationPermissionStatus();
    if (st === 'unsupported') return 'web_fallback';
    return st;
  }

  if (key === 'calendar') {
    const st = await getCalendarPermissionStatus();
    if (st === 'web-ics') return 'web_fallback';
    return st;
  }

  if (Platform.OS === 'web') {
    if (key === 'microphone') {
      return getWebMicStatus();
    }
    return 'web_fallback';
  }

  try {
    if (key === 'microphone') {
      const res = await getRecordingPermissionsAsync();
      return mapExpoStatus(res.status, res.granted);
    }
    if (key === 'photos') {
      const res = await ImagePicker.getMediaLibraryPermissionsAsync();
      return mapExpoStatus(res.status, res.granted);
    }
    if (key === 'camera') {
      const res = await ImagePicker.getCameraPermissionsAsync();
      return mapExpoStatus(res.status, res.granted);
    }
  } catch {
    return 'undetermined';
  }

  return 'undetermined';
}

export async function requestSinglePermission(
  key: AppPermissionKey
): Promise<AppPermissionStatus> {
  if (key === 'notifications') {
    const st = await requestNotificationPermission();
    return st === 'unsupported' ? 'web_fallback' : st;
  }

  if (key === 'calendar') {
    const st = await requestCalendarPermission();
    return st === 'web-ics' ? 'web_fallback' : st;
  }

  if (Platform.OS === 'web') {
    if (key === 'microphone') {
      return requestWebMicPermission();
    }
    return 'web_fallback';
  }

  try {
    if (key === 'microphone') {
      const res = await requestRecordingPermissionsAsync();
      return mapExpoStatus(res.status, res.granted);
    }
    if (key === 'photos') {
      const res = await ImagePicker.requestMediaLibraryPermissionsAsync();
      return mapExpoStatus(res.status, res.granted);
    }
    if (key === 'camera') {
      const res = await ImagePicker.requestCameraPermissionsAsync();
      return mapExpoStatus(res.status, res.granted);
    }
  } catch {
    return 'denied';
  }

  return 'denied';
}

export async function getAllPermissionStatuses(): Promise<PermissionStatusMap> {
  const entries = await Promise.all(
    APP_PERMISSIONS.map(async (item) => [
      item.key,
      await getSinglePermissionStatus(item.key),
    ])
  );
  return Object.fromEntries(entries) as PermissionStatusMap;
}
