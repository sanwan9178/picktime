import { Platform, Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { AppSettings, TaskItem } from '../types';
import { getRemainingDaysInfo, sortTasksChronologically } from '../utils/date';

function escapeCsvCell(value: string): string {
  const safe = (value || '').replace(/\r?\n/g, ' ');
  if (safe.includes(',') || safe.includes('"')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildTasksCsv(tasks: TaskItem[]): string {
  const ordered = sortTasksChronologically(tasks, true);
  const header = [
    '事项',
    '截止时间(DDL)',
    '剩余天数',
    '分类标签',
    '地点/提交方式',
    '状态',
    '补充备注',
  ];
  const rows = ordered.map((t) => {
    const rem = getRemainingDaysInfo(t.deadline, t.status).label;
    return [
      escapeCsvCell(t.title),
      escapeCsvCell(t.deadline || '未设定'),
      escapeCsvCell(rem),
      escapeCsvCell(t.category || '其他'),
      escapeCsvCell(t.locationOrMethod || '待补充'),
      escapeCsvCell(t.status),
      escapeCsvCell(t.notes || ''),
    ].join(',');
  });

  // 添加 UTF-8 BOM，确保 Excel 打开中文不乱码
  return '\uFEFF' + [header.join(','), ...rows].join('\r\n');
}

export function buildTasksMarkdown(tasks: TaskItem[]): string {
  const ordered = sortTasksChronologically(tasks, true);
  const lines = [
    '| 事项 | 截止时间(DDL) | 剩余天数 | 分类标签 | 地点/提交方式 | 状态 |',
    '| :--- | :--- | :--- | :--- | :--- | :--- |',
  ];
  const clean = (s: string) => (s || '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  for (const t of ordered) {
    const rem = getRemainingDaysInfo(t.deadline, t.status).label;
    lines.push(
      `| ${clean(t.title)} | ${clean(t.deadline || '未设定')} | ${clean(rem)} | ${clean(t.category || '其他')} | ${clean(t.locationOrMethod || '待补充')} | ${clean(t.status)} |`
    );
  }
  return lines.join('\n');
}

export function buildSafeBackupJson(
  tasks: TaskItem[],
  settings: AppSettings
): string {
  // 导出时主动剥离所有 API Key，保障备份文件安全
  const sanitizedProviders = Object.fromEntries(
    Object.entries(settings.ai.providers).map(([id, cfg]) => [
      id,
      {
        baseUrl: cfg.baseUrl,
        model: cfg.model,
        apiFormat: cfg.apiFormat,
        apiKey: '',
      },
    ])
  );

  const payload = {
    app: 'life-assistant',
    version: 1,
    exportedAt: new Date().toISOString(),
    note: '安全备份文件（已自动剔除所有 API Key）',
    tasks,
    settings: {
      profile: settings.profile,
      basic: settings.basic,
      appearance: settings.appearance,
      reminders: settings.reminders,
      ai: {
        activeProviderId: settings.ai.activeProviderId,
        providers: sanitizedProviders,
      },
    },
  };
  return JSON.stringify(payload, null, 2);
}

export async function exportContent(
  content: string,
  filename: string,
  mimeType: string
): Promise<{ ok: boolean; message: string }> {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof document !== 'undefined') {
    try {
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return { ok: true, message: `已开始下载文件：${filename}` };
    } catch {
      await Clipboard.setStringAsync(content);
      return { ok: true, message: '已复制到剪贴板，可直接粘贴保存。' };
    }
  }

  try {
    await Share.share({
      title: filename,
      message: content,
    });
    return { ok: true, message: '已调起系统分享，可发送至微信、备忘录或文件应用保存。' };
  } catch {
    await Clipboard.setStringAsync(content);
    return { ok: true, message: '已复制到剪贴板，可直接粘贴保存。' };
  }
}

export interface ParsedBackupResult {
  tasks: TaskItem[];
  profile?: AppSettings['profile'];
  basic?: AppSettings['basic'];
  appearance?: AppSettings['appearance'];
  reminders?: AppSettings['reminders'];
}

export function parseBackupJson(rawText: string): ParsedBackupResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText.trim());
  } catch {
    throw new Error('备份内容不是合法的 JSON 格式，请检查后重试。');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('备份数据结构无效。');
  }

  const obj = parsed as Record<string, unknown>;
  const rawTasks = Array.isArray(obj.tasks)
    ? obj.tasks
    : Array.isArray(parsed)
      ? (parsed as unknown[])
      : null;

  if (!rawTasks) {
    throw new Error('未在备份中找到 tasks 事项列表。');
  }

  const now = Date.now();
  const tasks: TaskItem[] = rawTasks
    .filter((t): t is Record<string, unknown> => !!t && typeof t === 'object')
    .map((t, i) => ({
      id: String(t.id || `imported_${now}_${i}`),
      title: String(t.title || '未命名事项'),
      deadline: String(t.deadline || ''),
      category: String(t.category || '其他'),
      locationOrMethod: String(t.locationOrMethod || '待补充'),
      status:
        t.status === '待办' ||
        t.status === '进行中' ||
        t.status === '已完成' ||
        t.status === '已搁置'
          ? t.status
          : '待办',
      notes: t.notes ? String(t.notes) : undefined,
      rawInput: t.rawInput ? String(t.rawInput) : undefined,
      imageUri: t.imageUri ? String(t.imageUri) : undefined,
      completedAt:
        typeof t.completedAt === 'number'
          ? t.completedAt
          : t.status === '已完成' && typeof t.updatedAt === 'number'
            ? t.updatedAt
            : undefined,
      createdAt: typeof t.createdAt === 'number' ? t.createdAt : now + i,
      updatedAt: typeof t.updatedAt === 'number' ? t.updatedAt : now + i,
    }));

  const s = obj.settings as Partial<AppSettings> | undefined;
  return {
    tasks,
    profile: s?.profile,
    basic: s?.basic,
    appearance: s?.appearance,
    reminders: s?.reminders,
  };
}
