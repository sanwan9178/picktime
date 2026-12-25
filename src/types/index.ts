export type TaskStatus = '待办' | '进行中' | '已完成' | '已搁置';

export interface TaskItem {
  id: string;
  /** 事项 */
  title: string;
  /** 截止时间(DDL)，标准格式 YYYY-MM-DD HH:mm 或 YYYY-MM-DD，空字符串表示无明确截止时间 */
  deadline: string;
  /** 分类标签 */
  category: string;
  /** 地点 / 提交方式 */
  locationOrMethod: string;
  /** 状态 */
  status: TaskStatus;
  /** 补充备注 */
  notes?: string;
  /** 原始投喂文本，方便用户溯源核对 */
  rawInput?: string;
  /** 原始截图（可选，data URI 或本地 URI） */
  imageUri?: string;
  /** 已同步到手机系统日历的事件 ID（避免重复创建，支持更新与删除） */
  calendarEventId?: string;
  /** 标记为已完成的时间戳（用于超过指定天数后自动清理） */
  completedAt?: number;
  /** 创建时间戳 */
  createdAt: number;
  /** 更新时间戳 */
  updatedAt: number;
}

export interface ExtractedDraftItem {
  tempId: string;
  title: string;
  deadline: string;
  category: string;
  locationOrMethod: string;
  status: TaskStatus;
  notes: string;
}

export type AIApiFormat = 'openai' | 'gemini' | 'anthropic';

export type AIProviderId =
  | 'deepseek'
  | 'openai'
  | 'qwen'
  | 'zhipu'
  | 'moonshot'
  | 'doubao'
  | 'gemini'
  | 'claude'
  | 'siliconflow'
  | 'custom';

export interface AIProviderPreset {
  id: AIProviderId;
  name: string;
  shortName: string;
  description: string;
  /** 平台主要优点 */
  pros: string[];
  /** 获取 API Key 的官方控制台链接 */
  apiKeyUrl: string;
  defaultBaseUrl: string;
  defaultModel: string;
  suggestedModels: string[];
  apiFormat: AIApiFormat;
  supportsVision: boolean;
  supportsAudioNative?: boolean;
  keyPlaceholder: string;
  docsHint: string;
}

export interface AIProviderUserConfig {
  baseUrl: string;
  model: string;
  apiKey: string;
  apiFormat: AIApiFormat;
}

export interface AISettings {
  activeProviderId: AIProviderId;
  providers: Record<AIProviderId, AIProviderUserConfig>;
  /** 可选独立语音转写接口（OpenAI Whisper 兼容，留空则尝试复用当前服务商） */
  sttBaseUrl: string;
  sttApiKey: string;
  sttModel: string;
}

export type UserIdentityId =
  | 'general'
  | 'student'
  | 'worker'
  | 'indie'
  | 'exam'
  | 'family';

export interface UserProfileSettings {
  identityId: UserIdentityId;
  /** 用户补充的个人关注重点与日常习惯 */
  customFocus: string;
}

export interface BasicSettings {
  /** 是否将已完成事项排在表格底部 */
  sinkCompleted: boolean;
  /** 是否默认隐藏已完成事项 */
  hideCompleted: boolean;
  /** 是否在首页显示顶部统计概览卡片 */
  showStatsBanner: boolean;
  /** 已完成任务超过多少天后自动删除（默认 7 天，0 表示关闭自动清理） */
  autoCleanCompletedDays: number;
  /** 自定义分类标签列表 */
  categories: string[];
}

export type ThemeMode = 'light' | 'dark' | 'system';
export type FontSizeLevel = 'small' | 'medium' | 'large' | 'xlarge';
export type TableDensity = 'compact' | 'comfortable';

export interface AppearanceSettings {
  themeMode: ThemeMode;
  fontSize: FontSizeLevel;
  tableDensity: TableDensity;
}

export interface ReminderSettings {
  /** 是否启用临近通知提醒 */
  enabled: boolean;
  /** 是否自动将带 DDL 的事项同步至手机系统日历（杀后台必达） */
  syncToCalendar: boolean;
  /** 提前提醒的小时数列表（支持最短 0.5 ~ 6 小时以内及自定义小时数） */
  leadHours: number[];
  /** 截止当天是否发送当日临近提醒 */
  todayAlertEnabled: boolean;
  /** 当日提醒时刻，格式 HH:mm，如 08:30 */
  todayAlertTime: string;
}

export interface UpdateSettings {
  /** 启动时自动检查新版本 */
  autoCheckOnLaunch: boolean;
  /** 远程更新清单地址（支持自定义 version.json 或 GitHub Releases API） */
  manifestUrl: string;
  /** 用户选择忽略的版本号 */
  ignoredVersion: string;
}

export interface AppSettings {
  onboardingCompleted: boolean;
  profile: UserProfileSettings;
  ai: AISettings;
  basic: BasicSettings;
  appearance: AppearanceSettings;
  reminders: ReminderSettings;
  updates: UpdateSettings;
}

export interface ConnectionTestResult {
  ok: boolean;
  latencyMs: number;
  message: string;
  replyPreview?: string;
}
