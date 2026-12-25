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
const PICKTIME_MARKER_PREFIX = '[PickTime-ID:';

/**
 * 进程内按 task.id 串行化日历操作，彻底杜绝并发写入两条重复日程
 */
const taskSyncQueue = new Map<string, Promise<unknown>>();
/**
 * 内存级 taskId -> calendarEventId 缓存，避免 React state 异步延迟导致的旧快照重复创建
 */
const syncedEventIdCache = new Map<string, string>();

function runSerializedForTask<T>(
  taskId: string,
  fn: () => Promise<T>
): Promise<T> {
  const prev = taskSyncQueue.get(taskId) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(fn);
  const tracked = next.finally(() => {
    if (taskSyncQueue.get(taskId) === tracked) {
      taskSyncQueue.delete(taskId);
    }
  });
  taskSyncQueue.set(taskId, tracked);
  return next;
}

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
  const uniqueHours = Array.from(
    new Set(hours.filter((h) => h > 0).map((h) => Math.round(h * 60)))
  );
  return uniqueHours.map((mins) => ({
    relativeOffset: -mins,
    method: Calendar.AlarmMethod.ALERT,
  }));
}

function buildTaskMarker(taskId: string): string {
  return `${PICKTIME_MARKER_PREFIX}${taskId}]`;
}

function buildEventNotes(task: TaskItem): string {
  const parts: string[] = [];
  if (task.category) parts.push(`分类：${task.category}`);
  if (task.locationOrMethod) parts.push(`地点/方式：${task.locationOrMethod}`);
  if (task.notes) parts.push(`备注：${task.notes}`);
  parts.push(`—— 由「拾刻」同步 ${buildTaskMarker(task.id)}`);
  return parts.join('\n');
}

/**
 * 在系统日历中查找属于当前 task 的已有日程（同时按唯一指纹与历史同标题兜底），
 * 防止任何情况下重复创建，并顺手清理历史上已经产生的重复副本。
 */
async function findMatchingCalendarEvents(
  cal: Calendar.ExpoCalendar,
  task: TaskItem,
  ddl: Date
): Promise<Calendar.ExpoCalendarEvent[]> {
  try {
    const windowMs = 24 * 60 * 60 * 1000;
    const start = new Date(ddl.getTime() - windowMs);
    const end = new Date(ddl.getTime() + windowMs);
    const events = await cal.listEvents(start, end);
    const marker = buildTaskMarker(task.id);
    const expectedTitle = `[DDL] ${task.title}`;

    return events.filter((ev) => {
      const notes = String(ev.notes || '');
      if (notes.includes(marker)) {
        return true;
      }
      // 兼容旧版本尚未写 PickTime-ID 时可能重复创建的日程
      const isSameTitle = ev.title === expectedTitle;
      const isFromShike =
        notes.includes('由「拾刻」同步') ||
        notes.includes('由「个人小助理」同步');
      return isSameTitle && isFromShike;
    });
  } catch {
    return [];
  }
}

/**
 * 将单条事项同步至手机系统日历（带串行锁 + 缓存 + 系统日历查重去重，绝不重复写入）
 */
export function syncSingleTaskToSystemCalendar(
  task: TaskItem,
  reminders: ReminderSettings
): Promise<{
  ok: boolean;
  calendarEventId?: string;
  message: string;
}> {
  if (Platform.OS === 'web') {
    return (async () => {
      const ics = buildTasksIcs([task], reminders);
      const safeTitle =
        task.title.replace(/[\\/:*?"<>|]/g, '').slice(0, 18) || '日程';
      const res = await exportContent(
        ics,
        `${safeTitle}.ics`,
        'text/calendar;charset=utf-8'
      );
      return {
        ok: res.ok,
        calendarEventId: task.calendarEventId,
        message: '已导出 .ics 日历文件',
      };
    })();
  }

  return runSerializedForTask(task.id, async () => {
    const perm = await getCalendarPermissionStatus();
    if (perm !== 'granted') {
      return {
        ok: false,
        calendarEventId: task.calendarEventId,
        message: '尚未授权系统日历权限',
      };
    }

    const effectiveEventId =
      task.calendarEventId || syncedEventIdCache.get(task.id);

    // 若事项已完成、已搁置或没有截止时间，移除已有日历事件（含可能的历史重复项）
    const ddl = parseDeadline(task.deadline);
    if (task.status === '已完成' || task.status === '已搁置' || !ddl) {
      await removeEventAndDuplicatesInternal(task, effectiveEventId);
      syncedEventIdCache.delete(task.id);
      return {
        ok: true,
        calendarEventId: undefined,
        message: '已清理对应日历日程',
      };
    }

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
      const cal = await getWritableCalendar();
      if (!cal) {
        return {
          ok: false,
          calendarEventId: effectiveEventId,
          message: '未找到可写入的系统日历账户',
        };
      }

      // 1. 先扫描系统日历中已存在的同任务日程（兼容旧版无 ID 重复项）
      const matched = await findMatchingCalendarEvents(cal, task, ddl);

      // 2. 如果已知有效 eventId，优先定位它；否则复用扫描到的第一条
      let primaryEvent: Calendar.ExpoCalendarEvent | null = null;
      if (effectiveEventId) {
        primaryEvent =
          matched.find((ev) => ev.id === effectiveEventId) || null;
        if (!primaryEvent) {
          try {
            primaryEvent = await Calendar.ExpoCalendarEvent.get(
              effectiveEventId
            );
          } catch {
            primaryEvent = null;
          }
        }
      }
      if (!primaryEvent && matched.length > 0) {
        primaryEvent = matched[0];
      }

      // 3. 若发现已有日程：原地更新，并自动清理多余的重复副本
      if (primaryEvent) {
        await primaryEvent.update(eventPayload);
        for (const dup of matched) {
          if (dup.id !== primaryEvent.id) {
            try {
              await dup.delete();
            } catch {
              // ignore
            }
          }
        }
        syncedEventIdCache.set(task.id, primaryEvent.id);
        return {
          ok: true,
          calendarEventId: primaryEvent.id,
          message: '已更新系统日历日程',
        };
      }

      // 4. 确认系统日历中尚无该任务日程，才新建一条
      const created = await cal.createEvent(eventPayload);
      syncedEventIdCache.set(task.id, created.id);
      return {
        ok: true,
        calendarEventId: created.id,
        message: '已写入手机系统日历',
      };
    } catch (err) {
      return {
        ok: false,
        calendarEventId: effectiveEventId,
        message: err instanceof Error ? err.message : '写入系统日历失败',
      };
    }
  });
}

async function removeEventAndDuplicatesInternal(
  task?: TaskItem,
  knownEventId?: string
): Promise<void> {
  const deletedIds = new Set<string>();
  if (knownEventId) {
    try {
      const ev = await Calendar.ExpoCalendarEvent.get(knownEventId);
      await ev.delete();
      deletedIds.add(knownEventId);
    } catch {
      // ignore if already deleted
    }
  }
  if (task) {
    const ddl = parseDeadline(task.deadline);
    if (ddl) {
      const cal = await getWritableCalendar();
      if (cal) {
        const matched = await findMatchingCalendarEvents(cal, task, ddl);
        for (const ev of matched) {
          if (!deletedIds.has(ev.id)) {
            try {
              await ev.delete();
            } catch {
              // ignore
            }
          }
        }
      }
    }
  }
}

export async function removeTaskFromSystemCalendar(
  calendarEventId?: string,
  task?: TaskItem
): Promise<void> {
  if (Platform.OS === 'web') return;
  const taskId = task?.id || calendarEventId;
  if (!taskId) return;

  await runSerializedForTask(taskId, async () => {
    try {
      const perm = await getCalendarPermissionStatus();
      if (perm !== 'granted') return;
      const effectiveId =
        calendarEventId || (task ? syncedEventIdCache.get(task.id) : undefined);
      await removeEventAndDuplicatesInternal(task, effectiveId);
      if (task) {
        syncedEventIdCache.delete(task.id);
      }
    } catch {
      // ignore
    }
  });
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
      message: '暂无带截止时间的未完成事项',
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
      message: `已导出 ${activeDated.length} 条事项的 .ics 日历文件`,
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
        message: '未获得系统日历权限',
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
    message: `已同步 ${syncedCount} 条事项到系统日历`,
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
    'PRODID:-//PickTime//ShikeAssistant//ZH',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:拾刻',
  ];

  for (const task of tasks) {
    const ddl = parseDeadline(task.deadline);
    if (!ddl) continue;
    const end = new Date(ddl.getTime() + 30 * 60 * 1000);

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${task.id}@picktime.local`);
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
