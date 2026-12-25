import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  buildDefaultProviderConfigs,
  LEGACY_DEFAULT_MODELS,
} from '../constants/aiProviders';
import { DEFAULT_UPDATE_MANIFEST_URL } from '../constants/appVersion';
import { DEFAULT_CATEGORIES } from '../constants/theme';
import { AIProviderId, AppSettings, TaskItem } from '../types';
import { getQuickDeadline } from '../utils/date';
import { loadKeyVault, saveKeyVault } from './keyVault';

const TASKS_STORAGE_KEY = '@life_assistant/tasks_v1';
const SETTINGS_STORAGE_KEY = '@life_assistant/settings_v1';

export function getDefaultSettings(): AppSettings {
  return {
    onboardingCompleted: false,
    profile: {
      identityId: 'general',
      customFocus: '',
    },
    ai: {
      activeProviderId: 'deepseek',
      providers: buildDefaultProviderConfigs(),
      sttBaseUrl: '',
      sttApiKey: '',
      sttModel: 'whisper-1',
    },
    basic: {
      sinkCompleted: true,
      hideCompleted: false,
      showStatsBanner: true,
      autoCleanCompletedDays: 7,
      categories: [...DEFAULT_CATEGORIES],
    },
    appearance: {
      themeMode: 'light',
      fontSize: 'medium',
      tableDensity: 'comfortable',
    },
    reminders: {
      enabled: false,
      syncToCalendar: false,
      leadHours: [6, 1],
      todayAlertEnabled: true,
      todayAlertTime: '08:30',
    },
    updates: {
      autoCheckOnLaunch: true,
      manifestUrl: DEFAULT_UPDATE_MANIFEST_URL,
      ignoredVersion: '',
    },
  };
}

export function createSampleTasks(): TaskItem[] {
  const now = Date.now();
  return [
    {
      id: `sample_${now}_1`,
      title: '缴纳本月水电燃气费',
      deadline: getQuickDeadline(1, 20, 0),
      category: '财务',
      locationOrMethod: '支付宝 · 生活缴费',
      status: '待办',
      notes: '物业群通知逾期将产生滞纳金',
      rawInput:
        '【物业通知】各位业主您好，请于明天晚上20:00前在支付宝生活缴费完成本月水电燃气费用缴纳，避免影响正常使用。',
      createdAt: now - 3000,
      updatedAt: now - 3000,
    },
    {
      id: `sample_${now}_2`,
      title: '年度体检预约与空腹抽血',
      deadline: getQuickDeadline(3, 9, 30),
      category: '健康',
      locationOrMethod: '市中心医院体检中心 3楼',
      status: '进行中',
      notes: '需带身份证，前一晚22点后禁食',
      rawInput:
        '短信提醒：您已预约三天后上午9:30在市中心医院体检中心3楼进行年度体检，请携带身份证并保持空腹。',
      createdAt: now - 2000,
      updatedAt: now - 2000,
    },
    {
      id: `sample_${now}_3`,
      title: '提交社区公益活动报名表',
      deadline: getQuickDeadline(6, 17, 0),
      category: '生活',
      locationOrMethod: '微信群接龙 / 社区居委会窗口',
      status: '待办',
      notes: '可线上接龙或线下纸质提交',
      rawInput:
        '社区通知：周末公益徒步活动报名截止到6天后下午5点，有意向的居民请在微信群接龙或到居委会窗口登记。',
      createdAt: now - 1000,
      updatedAt: now - 1000,
    },
  ];
}

export async function loadTasks(): Promise<TaskItem[]> {
  try {
    const raw = await AsyncStorage.getItem(TASKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.warn('Failed to load tasks:', err);
    return [];
  }
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * 清理已完成且超过指定天数（默认 7 天）的任务。
 * 对于历史上尚未记录 completedAt 的已完成任务，回退使用 updatedAt / createdAt 判定。
 */
export function pruneExpiredCompletedTasks(
  tasks: TaskItem[],
  autoCleanDays: number,
  now = Date.now()
): { keptTasks: TaskItem[]; removedTasks: TaskItem[] } {
  if (!autoCleanDays || autoCleanDays <= 0) {
    return { keptTasks: tasks, removedTasks: [] };
  }
  const thresholdMs = autoCleanDays * MS_PER_DAY;
  const keptTasks: TaskItem[] = [];
  const removedTasks: TaskItem[] = [];

  for (const task of tasks) {
    if (task.status === '已完成') {
      const doneAt = task.completedAt ?? task.updatedAt ?? task.createdAt;
      if (typeof doneAt === 'number' && now - doneAt >= thresholdMs) {
        removedTasks.push(task);
        continue;
      }
    }
    keptTasks.push(task);
  }

  return { keptTasks, removedTasks };
}

export async function saveTasks(tasks: TaskItem[]): Promise<void> {
  try {
    await AsyncStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(tasks));
  } catch (err) {
    console.warn('Failed to save tasks:', err);
  }
}

export async function loadSettings(): Promise<AppSettings> {
  const defaults = getDefaultSettings();
  try {
    const [raw, vault] = await Promise.all([
      AsyncStorage.getItem(SETTINGS_STORAGE_KEY),
      loadKeyVault(),
    ]);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const mergedProviders = {
      ...defaults.ai.providers,
      ...(parsed.ai?.providers || {}),
    };

    let hadPlaintextLegacyKey = false;

    (Object.keys(defaults.ai.providers) as AIProviderId[]).forEach((pid) => {
      const saved = mergedProviders[pid];
      const def = defaults.ai.providers[pid];
      const legacyPlainKey = (saved?.apiKey || '').trim();
      const vaultKey = (vault.providers[pid] || '').trim();
      const effectiveKey = vaultKey || legacyPlainKey;
      if (legacyPlainKey) {
        hadPlaintextLegacyKey = true;
      }

      if (saved) {
        mergedProviders[pid] = {
          ...saved,
          apiKey: effectiveKey,
          model:
            !effectiveKey && LEGACY_DEFAULT_MODELS.has(saved.model)
              ? def.model
              : saved.model,
        };
      }
    });

    const legacySttKey = (parsed.ai?.sttApiKey || '').trim();
    const effectiveSttKey = (vault.sttApiKey || '').trim() || legacySttKey;
    if (legacySttKey) {
      hadPlaintextLegacyKey = true;
    }

    const loaded: AppSettings = {
      onboardingCompleted: parsed.onboardingCompleted ?? false,
      profile: {
        ...defaults.profile,
        ...(parsed.profile || {}),
      },
      ai: {
        ...defaults.ai,
        ...(parsed.ai || {}),
        sttApiKey: effectiveSttKey,
        providers: mergedProviders,
      },
      basic: {
        ...defaults.basic,
        ...(parsed.basic || {}),
        categories:
          parsed.basic?.categories && parsed.basic.categories.length > 0
            ? parsed.basic.categories
            : defaults.basic.categories,
      },
      appearance: {
        ...defaults.appearance,
        ...(parsed.appearance || {}),
      },
      reminders: {
        ...defaults.reminders,
        ...(parsed.reminders || {}),
        leadHours:
          parsed.reminders?.leadHours && parsed.reminders.leadHours.length > 0
            ? parsed.reminders.leadHours
            : defaults.reminders.leadHours,
      },
      updates: {
        ...defaults.updates,
        ...(parsed.updates || {}),
      },
    };

    // 若发现旧版本明文落盘的 Key，立即迁移到加密保险箱并擦除 settings 中的明文
    if (hadPlaintextLegacyKey) {
      void saveSettings(loaded);
    }

    return loaded;
  } catch (err) {
    console.warn('Failed to load settings:', err);
    return defaults;
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  try {
    // 1. 将所有 API Key 单独加密写入密钥保险箱
    const vaultProviders: Partial<Record<AIProviderId, string>> = {};
    const sanitizedProviders = { ...settings.ai.providers };
    (Object.keys(settings.ai.providers) as AIProviderId[]).forEach((pid) => {
      const cfg = settings.ai.providers[pid];
      if (cfg?.apiKey?.trim()) {
        vaultProviders[pid] = cfg.apiKey.trim();
      }
      sanitizedProviders[pid] = {
        ...cfg,
        apiKey: '',
      };
    });

    await saveKeyVault({
      providers: vaultProviders,
      sttApiKey: settings.ai.sttApiKey?.trim() || '',
    });

    // 2. 常规设置存储中彻底剔除所有明文 API Key
    const sanitizedSettings: AppSettings = {
      ...settings,
      ai: {
        ...settings.ai,
        sttApiKey: '',
        providers: sanitizedProviders,
      },
    };
    await AsyncStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify(sanitizedSettings)
    );
  } catch (err) {
    console.warn('Failed to save settings:', err);
  }
}
