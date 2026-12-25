import { Platform } from 'react-native';
import * as Calendar from 'expo-calendar';
import { ReminderSettings, TaskItem } from '../types';
import { parseDeadline } from '../utils/date';
import { exportContent } from './backupService';

export type CalendarPermissionState =
  | 'granted'
  | 'denied'
  | 'undetermined'
  | 'web-ics';

const ASSISTANT_CALENDAR_TITLE = '拾刻';

export async function getCalendarPermissionStatus(): Promise<CalendarPermissionState> {
  if (Platform.OS === 'web') {
    return 'web-ics';
  }
  try {
    const res = await Calendar.getCalendarPermissions();
    if (res.status === 'granted') return 'granted';
    if (res.status === 'denied') return 'denied';
    return 'undetermined';
  } catch {
    return 'denied';
  }
}

export async function requestCalendarPermission(): Promise<CalendarPermissionState> {
  if (Platform.OS === 'web') {
    return 'web-ics';
  }
  try {
    const res = await Calendar.requestCalendarPermissions();
    if (res.status === 'granted') return 'granted';
    if (res.status === 'denied') return 'denied';
    return 'undetermined';
  } catch {
    return 'denied';
  }
}

async function getWritableCalendar(): Promise<Calendar.ExpoCalendar | null> {
  if (Platform.OS === 'web') return null;

  try {
    const calendars = await Calendar.getCalendars(Calendar.EntityTypes.EVENT);
    // 1. 优先复用名为「拾刻」的可写日历
    const existing = calendars.find(
      (c) => c.title === ASSISTANT_CALENDAR_TITLE && c.allowsModifications
    );
    if (existing) return existing;

    // 2. iOS 尝试使用默认可写日历或创建专属日历
    if (Platform.OS === 'ios') {
      try {
        const defaultCal = Calendar.getDefaultCalendarSync();
        if (defaultCal?.source) {
          return await Calendar.createCalendar({
            title: ASSISTANT_CALENDAR_TITLE,
            color: '#2563EB',
            entityType: Calendar.EntityTypes.EVENT,
            sourceId: defaultCal.source.id,
            source: defaultCal.source,
            name: 'lifeAssistant',
            ownerAccount: 'personal',
            accessLevel: Calendar.CalendarAccessLevel.OWNER,
          });
        }
        if (defaultCal?.allowsModifications) return defaultCal;
      } catch {
        // fallback below
      }
    }

    // 3. Android 优先选择主可写日历，否则创建本地日历
    const primaryWritable =
      calendars.find((c) => c.allowsModifications && c.isPrimary) ||
      calendars.find((c) => c.allowsModifications);
    if (primaryWritable) return primaryWritable;

    if (Platform.OS === 'android') {
      return await Calendar.createCalendar({
        title: ASSISTANT_CALENDAR_TITLE,
        color: '#2563EB',
        entityType: Calendar.EntityTypes.EVENT,
        source: {
          isLocalAccount: true,
          name: ASSISTANT_CALENDAR_TITLE,
          type: Calendar.SourceType.LOCAL,
        },
        name: 'lifeAssistant',
        ownerAccount: 'personal',
        accessLevel: Calendar.CalendarAccessLevel.OWNER,
      });
    }

    return null;
  } catch (err) {
    console.warn('getWritableCalendar failed:', err);
    return null;
  }
}

function buildAlarms(reminders: ReminderSettings): Calendar.Alarm[] {
  const hours =
    reminders.leadHours.length > 0 ? reminders.leadHours : [6, 1];
  return hours
    .filter((h) => h > 0)
    .map((h) => ({
      relativeOffset: -Math.round(h * 60),
      method: Calendar.AlarmMethod.ALERT,
    }));
}

function buildEventNotes(task: TaskItem): string {
  const parts: string[] = [];
  if (task.category) parts.push(`分类：${task.category}`);
  if (task.locationOrMethod) parts.push(`地点/方式：${task.locationOrMethod}`);
  if (task.notes) parts.push(`备注：${task.notes}`);
  parts.push('—— 由「拾刻」同步');
  return parts.join('\n');
}

/**
 * 将单条事项同步至手机系统日历（若已完成则自动移除对应日历事件）
 */
export async function syncSingleTaskToSystemCalendar(
  task: TaskItem,
  reminders: ReminderSettings
): Promise<{
  ok: boolean;
  calendarEventId?: string;
  message: string;
}> {
  if (Platform.OS === 'web') {
    const ics = buildTasksIcs([task], reminders);
    const safeTitle = task.title.replace(/[\\/:*?"<>|]/g, '').slice(0, 18) || '日程';
    const res = await exportContent(
      ics,
      `${safeTitle}.ics`,
      'text/calendar;charset=utf-8'
    );
    return {
      ok: res.ok,
      calendarEventId: task.calendarEventId,
      message: '已导出标准 .ics 日历文件，双击即可导入系统日历并保留提醒闹钟。',
    };
  }

  const perm = await getCalendarPermissionStatus();
  if (perm !== 'granted') {
    return {
      ok: false,
      calendarEventId: task.calendarEventId,
      message: '尚未授权系统日历权限',
    };
  }

  // 若事项已完成、已搁置或没有截止时间，移除已有日历事件
  const ddl = parseDeadline(task.deadline);
  if (task.status === '已完成' || task.status === '已搁置' || !ddl) {
    if (task.calendarEventId) {
      await removeTaskFromSystemCalendar(task.calendarEventId);
    }
    return { ok: true, calendarEventId: undefined, message: '已清理对应日历日程' };
  }

  // 在日历中以 DDL 时刻作为日程结束前 30 分钟的提醒事件
  const startDate = new Date(ddl.getTime());
  const endDate = new Date(ddl.getTime() + 30 * 60 * 1000);
  const eventPayload = {
    title: `[DDL] ${task.title}`,
    startDate,
    endDate,
    location: task.locationOrMethod || undefined,
    notes: buildEventNotes(task),
    alarms: buildAlarms(reminders),
  };

  try {
    if (task.calendarEventId) {
      try {
        const existing = await Calendar.ExpoCalendarEvent.get(
          task.calendarEventId
        );
        await existing.update(eventPayload);
        return {
          ok: true,
          calendarEventId: task.calendarEventId,
          message: '已更新系统日历中的对应日程',
        };
      } catch {
        // 原事件可能已被用户手动删除，重新创建
      }
    }

    const cal = await getWritableCalendar();
    if (!cal) {
      return {
        ok: false,
        calendarEventId: task.calendarEventId,
        message: '未找到可写入的系统日历账户',
      };
    }

    const created = await cal.createEvent(eventPayload);
    return {
      ok: true,
      calendarEventId: created.id,
      message: '已同步写入手机系统日历（关闭后台也会准时提醒）',
    };
  } catch (err) {
    return {
      ok: false,
      calendarEventId: task.calendarEventId,
      message: err instanceof Error ? err.message : '写入系统日历失败',
    };
  }
}

export async function removeTaskFromSystemCalendar(
  calendarEventId?: string
): Promise<void> {
  if (Platform.OS === 'web' || !calendarEventId) return;
  try {
    const perm = await getCalendarPermissionStatus();
    if (perm !== 'granted') return;
    const ev = await Calendar.ExpoCalendarEvent.get(calendarEventId);
    await ev.delete();
  } catch {
    // ignore if already deleted
  }
}

/**
 * 批量同步所有未完成且带 DDL 的事项到系统日历（Web 端则打包导出为一份 .ics 文件）
 */
export async function syncAllTasksToSystemCalendar(
  tasks: TaskItem[],
  reminders: ReminderSettings
): Promise<{
  ok: boolean;
  syncedCount: number;
  updatedTasks: TaskItem[];
  message: string;
}> {
  const activeDated = tasks.filter(
    (t) =>
      t.status !== '已完成' &&
      t.status !== '已搁置' &&
      parseDeadline(t.deadline) !== null
  );

  if (activeDated.length === 0) {
    return {
      ok: true,
      syncedCount: 0,
      updatedTasks: tasks,
      message: '当前没有带截止时间的未完成事项可同步。',
    };
  }

  if (Platform.OS === 'web') {
    const ics = buildTasksIcs(activeDated, reminders);
    const stamp = new Date().toISOString().slice(0, 10);
    await exportContent(
      ics,
      `拾刻_日历提醒_${stamp}.ics`,
      'text/calendar;charset=utf-8'
    );
    return {
      ok: true,
      syncedCount: activeDated.length,
      updatedTasks: tasks,
      message: `已导出 ${activeDated.length} 条未完成事项的 .ics 日历文件（含提前提醒闹钟），双击即可导入系统日历！`,
    };
  }

  const perm = await getCalendarPermissionStatus();
  if (perm !== 'granted') {
    const req = await requestCalendarPermission();
    if (req !== 'granted') {
      return {
        ok: false,
        syncedCount: 0,
        updatedTasks: tasks,
        message: '未获得系统日历权限，请在手机系统设置中开启日历访问权限。',
      };
    }
  }

  let syncedCount = 0;
  const updatedTasks: TaskItem[] = [];

  for (const task of tasks) {
    const ddl = parseDeadline(task.deadline);
    if (task.status !== '已完成' && task.status !== '已搁置' && ddl) {
      const res = await syncSingleTaskToSystemCalendar(task, reminders);
      if (res.ok && res.calendarEventId) {
        syncedCount += 1;
        updatedTasks.push({ ...task, calendarEventId: res.calendarEventId });
        continue;
      }
    }
    updatedTasks.push(task);
  }

  return {
    ok: true,
    syncedCount,
    updatedTasks,
    message: `已将 ${syncedCount} 条未完成事项同步至手机系统日历！`,
  };
}

function formatIcsUtc(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    date.getUTCFullYear() +
    pad(date.getUTCMonth() + 1) +
    pad(date.getUTCDate()) +
    'T' +
    pad(date.getUTCHours()) +
    pad(date.getUTCMinutes()) +
    pad(date.getUTCSeconds()) +
    'Z'
  );
}

function escapeIcsText(text: string): string {
  return (text || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/**
 * 生成标准 RFC 5545 .ics 日历文件（包含多级 VALARM 提醒闹钟）
 */
export function buildTasksIcs(
  tasks: TaskItem[],
  reminders: ReminderSettings
): string {
  const nowUtc = formatIcsUtc(new Date());
  const leadHours =
    reminders.leadHours.length > 0 ? reminders.leadHours : [6, 1];

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//LifeAssistant//PersonalAssistant//ZH',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:拾刻',
  ];

  for (const task of tasks) {
    const ddl = parseDeadline(task.deadline);
    if (!ddl) continue;
    const end = new Date(ddl.getTime() + 30 * 60 * 1000);

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${task.id}@life-assistant.local`);
    lines.push(`DTSTAMP:${nowUtc}`);
    lines.push(`DTSTART:${formatIcsUtc(ddl)}`);
    lines.push(`DTEND:${formatIcsUtc(end)}`);
    lines.push(`SUMMARY:${escapeIcsText(`[DDL] ${task.title}`)}`);
    if (task.locationOrMethod) {
      lines.push(`LOCATION:${escapeIcsText(task.locationOrMethod)}`);
    }
    lines.push(`DESCRIPTION:${escapeIcsText(buildEventNotes(task))}`);

    for (const h of leadHours) {
      if (h <= 0) continue;
      const mins = Math.round(h * 60);
      lines.push('BEGIN:VALARM');
      lines.push('ACTION:DISPLAY');
      lines.push(
        `DESCRIPTION:${escapeIcsText(`临近截止提醒：${task.title}`)}`
      );
      lines.push(`TRIGGER:-PT${mins}M`);
      lines.push('END:VALARM');
    }

    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
