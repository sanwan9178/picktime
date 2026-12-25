import React, { createContext, useContext, useMemo } from 'react';
import { useColorScheme } from 'react-native';
import {
  DARK_COLORS,
  DARK_STATUS_COLORS,
  FONT_SCALE_MAP,
  getCategoryStyle,
  LIGHT_COLORS,
  STATUS_COLORS,
  ThemePalette,
} from '../constants/theme';
import { AppearanceSettings, TableDensity, TaskStatus } from '../types';

export interface AppThemeValue {
  colors: ThemePalette;
  isDark: boolean;
  fontScale: number;
  density: TableDensity;
  /** 按当前字号档位缩放字号 */
  fs: (size: number) => number;
  statusColors: Record<TaskStatus, { bg: string; text: string; dot: string }>;
  categoryStyle: (category: string) => { bg: string; text: string };
}

const defaultTheme: AppThemeValue = {
  colors: LIGHT_COLORS,
  isDark: false,
  fontScale: 1,
  density: 'comfortable',
  fs: (size) => size,
  statusColors: STATUS_COLORS,
  categoryStyle: (cat) => getCategoryStyle(cat, false),
};

const AppThemeContext = createContext<AppThemeValue>(defaultTheme);

export function AppThemeProvider({
  appearance,
  children,
}: {
  appearance: AppearanceSettings;
  children: React.ReactNode;
}) {
  const systemScheme = useColorScheme();

  const value = useMemo<AppThemeValue>(() => {
    const isDark =
      appearance.themeMode === 'dark' ||
      (appearance.themeMode === 'system' && systemScheme === 'dark');
    const fontScale = FONT_SCALE_MAP[appearance.fontSize] || 1;
    const colors = isDark ? DARK_COLORS : LIGHT_COLORS;
    const statusColors = isDark ? DARK_STATUS_COLORS : STATUS_COLORS;

    return {
      colors,
      isDark,
      fontScale,
      density: appearance.tableDensity || 'comfortable',
      fs: (size: number) => Math.round(size * fontScale * 10) / 10,
      statusColors,
      categoryStyle: (cat: string) => getCategoryStyle(cat, isDark),
    };
  }, [appearance.themeMode, appearance.fontSize, appearance.tableDensity, systemScheme]);

  return (
    <AppThemeContext.Provider value={value}>{children}</AppThemeContext.Provider>
  );
}

export function useAppTheme(): AppThemeValue {
  return useContext(AppThemeContext);
}
