import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { ReminderSettings, TaskItem } from '../types';
import { formatDateTime, parseDeadline } from '../utils/date';

export type NotificationPermissionState =
  | 'granted'
  | 'denied'
  | 'undetermined'
  | 'unsupported';

export interface ReminderSyncSummary {
  scheduledCount: number;
  nextFireLabel?: string;
}

const CHANNEL_ID = 'life-assistant-ddl-reminders';

// Web 端内存定时器集合，用于在页面打开期间触发浏览器系统通知
const webTimers: Array<ReturnType<typeof setTimeout>> = [];

let handlerInitialized = false;

export function ensureNotificationHandler() {
  if (handlerInitialized || Platform.OS === 'web') return;
  handlerInitialized = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

function clearWebTimers() {
  while (webTimers.length > 0) {
    const id = webTimers.pop();
    if (id !== undefined) clearTimeout(id);
  }
}

export async function getNotificationPermissionStatus(): Promise<NotificationPermissionState> {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    const perm = window.Notification.permission;
    if (perm === 'granted') return 'granted';
    if (perm === 'denied') return 'denied';
    return 'undetermined';
  }

  try {
    const { status } = await Notifications.getPermissionsAsync();
    if (status === 'granted') return 'granted';
    if (status === 'denied') return 'denied';
    return 'undetermined';
  } catch {
    return 'unsupported';
  }
}

export async function requestNotificationPermission(): Promise<NotificationPermissionState> {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    try {
      const res = await window.Notification.requestPermission();
      if (res === 'granted') return 'granted';
      if (res === 'denied') return 'denied';
      return 'undetermined';
    } catch {
      return 'denied';
    }
  }

  try {
    ensureNotificationHandler();
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: '临近截止提醒',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 200, 250],
        lightColor: '#2563EB',
      });
    }
    const { status } = await Notifications.requestPermissionsAsync();
    if (status === 'granted') return 'granted';
    if (status === 'denied') return 'denied';
    return 'undetermined';
  } catch {
    return 'unsupported';
  }
}

export async function sendTestNotification(): Promise<{ ok: boolean; message: string }> {
  const perm = await getNotificationPermissionStatus();
  if (perm !== 'granted') {
    const requested = await requestNotificationPermission();
    if (requested !== 'granted') {
      return {
        ok: false,
        message: '未获得系统通知权限，请在浏览器或手机系统设置中允许通知。',
      };
    }
  }

  const title = '拾刻 · 通知测试成功';
  const body = '临近截止事项将在你设定的时间窗内准时提醒你！';

  if (Platform.OS === 'web') {
    try {
      new window.Notification(title, { body });
      return { ok: true, message: '已发送系统测试通知，请留意屏幕右上角/通知中心。' };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : '浏览器拦截了通知展示',
      };
    }
  }

  try {
    ensureNotificationHandler();
    await Notifications.scheduleNotificationAsync({
      content: { title, body, sound: true },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 1,
        channelId: Platform.OS === 'android' ? CHANNEL_ID : undefined,
      },
    });
    return { ok: true, message: '测试通知已触发（约 1 秒内弹出）。' };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : '发送通知失败',
    };
  }
}

function formatLeadLabel(hours: number): string {
  if (hours < 1) {
    return `${Math.round(hours * 60)} 分钟`;
  }
  if (hours >= 24 && hours % 24 === 0) {
    return `${hours / 24} 天`;
  }
  return `${hours} 小时`;
}

function parseTimeHM(hm: string): { hour: number; minute: number } {
  const match = hm.trim().match(/^(\d{1,2}):(\d{1,2})$/);
  if (!match) return { hour: 8, minute: 30 };
  const hour = Math.min(23, Math.max(0, Number(match[1])));
  const minute = Math.min(59, Math.max(0, Number(match[2])));
  return { hour, minute };
}

/**
 * 根据当前事项列表与提醒自定义规则，自动重排所有本地临近提醒通知
 */
export async function syncTaskNotifications(
  tasks: TaskItem[],
  reminders: ReminderSettings
): Promise<ReminderSyncSummary> {
  clearWebTimers();
  if (Platform.OS !== 'web') {
    try {
      await Notifications.cancelAllScheduledNotificationsAsync();
    } catch {
      // ignore
    }
  }

  if (!reminders.enabled) {
    return { scheduledCount: 0 };
  }

  const perm = await getNotificationPermissionStatus();
  if (perm !== 'granted') {
    return { scheduledCount: 0 };
  }

  const nowMs = Date.now();
  const candidates: Array<{
    fireAt: Date;
    title: string;
    body: string;
  }> = [];

  const activeTasks = tasks.filter(
    (t) => t.status !== '已完成' && t.status !== '已搁置' && Boolean(t.deadline)
  );

  for (const task of activeTasks) {
    const ddlDate = parseDeadline(task.deadline);
    if (!ddlDate) continue;
    const ddlMs = ddlDate.getTime();
    if (ddlMs <= nowMs) continue;

    // 1. 按用户设定的提前小时数（含 6 小时以内短时提醒）排程
    for (const hours of reminders.leadHours) {
      if (hours <= 0) continue;
      const fireMs = ddlMs - hours * 60 * 60 * 1000;
      if (fireMs > nowMs + 5000) {
        candidates.push({
          fireAt: new Date(fireMs),
          title: `临近截止（剩余 ${formatLeadLabel(hours)}）：${task.title}`,
          body: `截止时间 ${task.deadline} · ${task.locationOrMethod || '请及时处理'}`,
        });
      }
    }

    // 2. 当日提醒（截止当天的指定时间点）
    if (reminders.todayAlertEnabled) {
      const { hour, minute } = parseTimeHM(reminders.todayAlertTime);
      const sameDayTrigger = new Date(
        ddlDate.getFullYear(),
        ddlDate.getMonth(),
        ddlDate.getDate(),
        hour,
        minute,
        0,
        0
      );
      if (
        sameDayTrigger.getTime() > nowMs + 5000 &&
        sameDayTrigger.getTime() < ddlMs - 10 * 60 * 1000
      ) {
        candidates.push({
          fireAt: sameDayTrigger,
          title: `今日截止提醒：${task.title}`,
          body: `今天 ${task.deadline.slice(11) || '到期'} 截止 · ${task.locationOrMethod || '请记得安排时间'}`,
        });
      }
    }
  }

  candidates.sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime());
  // 限制最多排程前 48 条，符合 iOS 本地通知配额上限
  const limited = candidates.slice(0, 48);

  if (Platform.OS === 'web') {
    const MAX_TIMEOUT = 2147483647; // ~24.8 天
    for (const item of limited) {
      const delay = item.fireAt.getTime() - Date.now();
      if (delay > 0 && delay <= MAX_TIMEOUT) {
        const timer = setTimeout(() => {
          try {
            new window.Notification(item.title, { body: item.body });
          } catch {
            // ignore
          }
        }, delay);
        webTimers.push(timer);
      }
    }
  } else {
    ensureNotificationHandler();
    for (const item of limited) {
      try {
        await Notifications.scheduleNotificationAsync({
          content: {
            title: item.title,
            body: item.body,
            sound: true,
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: item.fireAt,
            channelId: Platform.OS === 'android' ? CHANNEL_ID : undefined,
          },
        });
      } catch {
        // ignore single schedule failure
      }
    }
  }

  return {
    scheduledCount: limited.length,
    nextFireLabel:
      limited.length > 0 ? formatDateTime(limited[0].fireAt, true) : undefined,
  };
}

/**
 * 判断事项是否已进入用户自定义的临近提醒窗口（如 6 小时以内）
 */
export function isTaskInImminentWindow(
  task: TaskItem,
  reminders: ReminderSettings
): { imminent: boolean; hoursLeft: number | null } {
  if (task.status === '已完成' || task.status === '已搁置' || !task.deadline) {
    return { imminent: false, hoursLeft: null };
  }
  const ddl = parseDeadline(task.deadline);
  if (!ddl) return { imminent: false, hoursLeft: null };
  const diffHours = (ddl.getTime() - Date.now()) / (1000 * 60 * 60);
  if (diffHours <= 0) return { imminent: false, hoursLeft: diffHours };
  const maxWindow =
    reminders.leadHours.length > 0 ? Math.max(...reminders.leadHours) : 6;
  return {
    imminent: diffHours <= maxWindow,
    hoursLeft: diffHours,
  };
}
