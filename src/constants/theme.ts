import { FontSizeLevel, TaskStatus } from '../types';

export interface ThemePalette {
  bg: string;
  surface: string;
  surfaceMuted: string;
  tableHeaderBg: string;
  tableRowAlt: string;
  border: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  primarySoft: string;
  primaryDark: string;
  accent: string;
  success: string;
  successSoft: string;
  successText: string;
  warning: string;
  warningSoft: string;
  warningText: string;
  danger: string;
  dangerSoft: string;
  dangerText: string;
  purple: string;
  purpleSoft: string;
  overlay: string;
}

export const LIGHT_COLORS: ThemePalette = {
  bg: '#F4F6FA',
  surface: '#FFFFFF',
  surfaceMuted: '#F8FAFC',
  tableHeaderBg: '#F1F5F9',
  tableRowAlt: '#FAFCFF',
  border: '#E5EAF2',
  borderStrong: '#D0D9E8',
  textPrimary: '#131B2E',
  textSecondary: '#54617A',
  textMuted: '#8B97AD',
  primary: '#2563EB',
  primarySoft: '#EFF6FF',
  primaryDark: '#1D4ED8',
  accent: '#0EA5E9',
  success: '#10B981',
  successSoft: '#ECFDF5',
  successText: '#047857',
  warning: '#F59E0B',
  warningSoft: '#FFFBEB',
  warningText: '#B45309',
  danger: '#EF4444',
  dangerSoft: '#FEF2F2',
  dangerText: '#B91C1C',
  purple: '#7C3AED',
  purpleSoft: '#F5F3FF',
  overlay: 'rgba(15, 23, 42, 0.48)',
};

export const DARK_COLORS: ThemePalette = {
  bg: '#0B1120',
  surface: '#111827',
  surfaceMuted: '#1E293B',
  tableHeaderBg: '#192235',
  tableRowAlt: '#151E30',
  border: '#273449',
  borderStrong: '#384863',
  textPrimary: '#F1F5F9',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  primary: '#3B82F6',
  primarySoft: '#172554',
  primaryDark: '#93C5FD',
  accent: '#38BDF8',
  success: '#10B981',
  successSoft: '#064E3B',
  successText: '#6EE7B7',
  warning: '#F59E0B',
  warningSoft: '#451A03',
  warningText: '#FCD34D',
  danger: '#F87171',
  dangerSoft: '#450A0A',
  dangerText: '#FCA5A5',
  purple: '#A78BFA',
  purpleSoft: '#2E1065',
  overlay: 'rgba(2, 6, 23, 0.72)',
};

// 保留 COLORS 兼容引用（浅色默认）
export const COLORS = LIGHT_COLORS;

export const FONT_SCALE_MAP: Record<FontSizeLevel, number> = {
  small: 0.88,
  medium: 1.0,
  large: 1.12,
  xlarge: 1.24,
};

export const DEFAULT_CATEGORIES = [
  '生活',
  '工作',
  '学习',
  '财务',
  '健康',
  '出行',
  '社交',
  '其他',
];

export const TASK_STATUS_LIST: TaskStatus[] = ['待办', '进行中', '已完成', '已搁置'];

export const STATUS_COLORS: Record<
  TaskStatus,
  { bg: string; text: string; dot: string }
> = {
  待办: { bg: '#EFF6FF', text: '#2563EB', dot: '#3B82F6' },
  进行中: { bg: '#FFFBEB', text: '#D97706', dot: '#F59E0B' },
  已完成: { bg: '#ECFDF5', text: '#059669', dot: '#10B981' },
  已搁置: { bg: '#F1F5F9', text: '#64748B', dot: '#94A3B8' },
};

export const DARK_STATUS_COLORS: Record<
  TaskStatus,
  { bg: string; text: string; dot: string }
> = {
  待办: { bg: '#172554', text: '#93C5FD', dot: '#60A5FA' },
  进行中: { bg: '#451A03', text: '#FCD34D', dot: '#FBBF24' },
  已完成: { bg: '#064E3B', text: '#6EE7B7', dot: '#34D399' },
  已搁置: { bg: '#1E293B', text: '#94A3B8', dot: '#64748B' },
};

const LIGHT_CATEGORY_PALETTE = [
  { bg: '#EEF2FF', text: '#4338CA' },
  { bg: '#ECFEFF', text: '#0E7490' },
  { bg: '#F0FDF4', text: '#15803D' },
  { bg: '#FEF3C7', text: '#B45309' },
  { bg: '#FCE7F3', text: '#BE185D' },
  { bg: '#F3E8FF', text: '#7E22CE' },
  { bg: '#FFEDD5', text: '#C2410C' },
  { bg: '#F1F5F9', text: '#475569' },
];

const DARK_CATEGORY_PALETTE = [
  { bg: '#1E1B4B', text: '#A5B4FC' },
  { bg: '#083344', text: '#67E8F9' },
  { bg: '#052E16', text: '#86EFAC' },
  { bg: '#451A03', text: '#FCD34D' },
  { bg: '#500724', text: '#F9A8D4' },
  { bg: '#2E1065', text: '#D8B4FE' },
  { bg: '#431407', text: '#FDBA74' },
  { bg: '#1E293B', text: '#CBD5E1' },
];

export function getCategoryStyle(
  category: string,
  isDark = false
): { bg: string; text: string } {
  const palette = isDark ? DARK_CATEGORY_PALETTE : LIGHT_CATEGORY_PALETTE;
  const normalized = (category || '其他').trim();
  const idx = DEFAULT_CATEGORIES.indexOf(normalized);
  if (idx >= 0) {
    return palette[idx % palette.length];
  }
  let hash = 0;
  for (let i = 0; i < normalized.length; i++) {
    hash = (hash * 31 + normalized.charCodeAt(i)) % palette.length;
  }
  return palette[Math.abs(hash) % palette.length];
}
