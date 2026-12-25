import { TaskItem, TaskStatus } from '../types';

/**
 * 将 YYYY-MM-DD 或 YYYY-MM-DD HH:mm 按本地时间解析为 Date，避免 UTC 时区偏移
 */
export function parseDeadline(deadline: string): Date | null {
  if (!deadline || !deadline.trim()) return null;
  const trimmed = deadline.trim().replace(/\//g, '-');
  const match = trimmed.match(
    /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{1,2}))?/
  );
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const hasTime = match[4] !== undefined && match[5] !== undefined;
  const hour = hasTime ? Number(match[4]) : 23;
  const minute = hasTime ? Number(match[5]) : 59;
  const date = new Date(year, month, day, hour, minute, 0, 0);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

export function formatDateTime(date: Date, includeTime = true): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = date.getFullYear();
  const m = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  if (!includeTime) return `${y}-${m}-${d}`;
  const hh = pad(date.getHours());
  const mm = pad(date.getMinutes());
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

export function getQuickDeadline(offsetDays: number, hour = 18, minute = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  d.setHours(hour, minute, 0, 0);
  return formatDateTime(d, true);
}

export interface RemainingDaysInfo {
  label: string;
  days: number | null;
  urgency: 'done' | 'overdue' | 'today' | 'urgent' | 'soon' | 'normal' | 'none';
  bg: string;
  text: string;
}

export function getRemainingDaysInfo(
  deadline: string,
  status?: TaskStatus,
  isDark = false
): RemainingDaysInfo {
  if (status === '已完成') {
    return {
      label: '已完成',
      days: null,
      urgency: 'done',
      bg: isDark ? '#064E3B' : '#ECFDF5',
      text: isDark ? '#6EE7B7' : '#059669',
    };
  }

  const parsed = parseDeadline(deadline);
  if (!parsed) {
    return {
      label: '未设定',
      days: null,
      urgency: 'none',
      bg: isDark ? '#1E293B' : '#F1F5F9',
      text: isDark ? '#94A3B8' : '#64748B',
    };
  }

  const now = new Date();
  const diffMs = parsed.getTime() - now.getTime();
  const diffHours = diffMs / (1000 * 60 * 60);

  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const targetStart = new Date(
    parsed.getFullYear(),
    parsed.getMonth(),
    parsed.getDate()
  );
  const diffDays = Math.round(
    (targetStart.getTime() - todayStart.getTime()) / (1000 * 60 * 60 * 24)
  );

  if (diffDays < 0) {
    return {
      label: `逾期 ${Math.abs(diffDays)} 天`,
      days: diffDays,
      urgency: 'overdue',
      bg: isDark ? '#450A0A' : '#FEF2F2',
      text: isDark ? '#FCA5A5' : '#DC2626',
    };
  }

  if (diffMs <= 0) {
    return {
      label: '今日已超时',
      days: 0,
      urgency: 'overdue',
      bg: isDark ? '#450A0A' : '#FEF2F2',
      text: isDark ? '#FCA5A5' : '#DC2626',
    };
  }

  if (diffHours <= 6) {
    const label =
      diffHours < 1
        ? `剩 ${Math.max(1, Math.round(diffHours * 60))} 分钟`
        : `剩 ${Math.ceil(diffHours)} 小时`;
    return {
      label,
      days: 0,
      urgency: 'today',
      bg: isDark ? '#4C0519' : '#FFF1F2',
      text: isDark ? '#FDA4AF' : '#E11D48',
    };
  }

  if (diffDays === 0) {
    return {
      label: '今天截止',
      days: 0,
      urgency: 'today',
      bg: isDark ? '#4C0519' : '#FFF1F2',
      text: isDark ? '#FDA4AF' : '#E11D48',
    };
  }

  if (diffDays <= 3) {
    return {
      label: `剩 ${diffDays} 天`,
      days: diffDays,
      urgency: 'urgent',
      bg: isDark ? '#451A03' : '#FFFBEB',
      text: isDark ? '#FCD34D' : '#D97706',
    };
  }

  if (diffDays <= 7) {
    return {
      label: `剩 ${diffDays} 天`,
      days: diffDays,
      urgency: 'soon',
      bg: isDark ? '#172554' : '#EFF6FF',
      text: isDark ? '#93C5FD' : '#2563EB',
    };
  }

  return {
    label: `剩 ${diffDays} 天`,
    days: diffDays,
    urgency: 'normal',
    bg: isDark ? '#052E16' : '#F0FDF4',
    text: isDark ? '#86EFAC' : '#15803D',
  };
}

/**
 * 按截止时间由近到远（时间顺序由上到下）排序
 */
export function sortTasksChronologically(
  tasks: TaskItem[],
  sinkCompleted = true
): TaskItem[] {
  return [...tasks].sort((a, b) => {
    if (sinkCompleted) {
      const aDone = a.status === '已完成' ? 1 : 0;
      const bDone = b.status === '已完成' ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;
    }

    const da = parseDeadline(a.deadline);
    const db = parseDeadline(b.deadline);

    if (da && db) {
      const diff = da.getTime() - db.getTime();
      if (diff !== 0) return diff;
    } else if (da && !db) {
      return -1;
    } else if (!da && db) {
      return 1;
    }

    return a.createdAt - b.createdAt;
  });
}

export function getCurrentDateTimeContext(): string {
  const now = new Date();
  const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  return `${formatDateTime(now, true)}（${weekdays[now.getDay()]}）`;
}
