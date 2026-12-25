import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { BottomBar, TabKey } from './src/components/BottomBar';
import { FeedAndConfirmModal } from './src/components/FeedAndConfirmModal';
import { LaunchSplashOverlay } from './src/components/LaunchSplashOverlay';
import { PermissionOnboardingModal } from './src/components/PermissionOnboardingModal';
import { TaskDetailModal } from './src/components/TaskDetailModal';
import { UpdateModal } from './src/components/UpdateModal';
import { AppThemeProvider, useAppTheme } from './src/context/AppThemeContext';
import { HomeScreen } from './src/screens/HomeScreen';
import { SettingsScreen, SettingsSubPage } from './src/screens/SettingsScreen';
import { ParsedBackupResult } from './src/services/backupService';
import {
  removeTaskFromSystemCalendar,
  syncAllTasksToSystemCalendar,
  syncSingleTaskToSystemCalendar,
} from './src/services/calendarService';
import {
  ensureNotificationHandler,
  ReminderSyncSummary,
  syncTaskNotifications,
} from './src/services/notificationService';
import {
  createSampleTasks,
  getDefaultSettings,
  loadSettings,
  loadTasks,
  pruneExpiredCompletedTasks,
  saveSettings,
  saveTasks,
} from './src/services/storage';
import {
  checkForAppUpdate,
  getEffectiveManifestUrl,
  RemoteReleaseInfo,
  UpdateCheckResult,
} from './src/services/updateService';
import { AppSettings, ExtractedDraftItem, TaskItem } from './src/types';

function AppShell({
  tasks,
  settings,
  isHydrated,
  syncSummary,
  availableRelease,
  updateModalVisible,
  onCloseUpdateModal,
  onOpenUpdateModal,
  onCheckUpdate,
  onIgnoreUpdateVersion,
  onUpdateSettings,
  onResyncNotifications,
  onSyncAllCalendar,
  onCompleteOnboarding,
  onConfirmAdd,
  onSaveTask,
  onCalendarSynced,
  onToggleCompleteTask,
  onDeleteTask,
  onDeleteTasks,
  onImportBackup,
  onLoadSampleData,
  onClearCompleted,
  onClearAllTasks,
}: {
  tasks: TaskItem[];
  settings: AppSettings;
  isHydrated: boolean;
  syncSummary: ReminderSyncSummary;
  availableRelease: RemoteReleaseInfo | null;
  updateModalVisible: boolean;
  onCloseUpdateModal: () => void;
  onOpenUpdateModal: () => void;
  onCheckUpdate: (customUrl?: string) => Promise<UpdateCheckResult>;
  onIgnoreUpdateVersion: (version: string) => void;
  onUpdateSettings: (next: AppSettings) => void;
  onResyncNotifications: () => void;
  onSyncAllCalendar: () => Promise<{ ok: boolean; message: string }>;
  onCompleteOnboarding: (
    res: {
      notificationsGranted: boolean;
      calendarGranted: boolean;
    },
    isFirstLaunch: boolean
  ) => void;
  onConfirmAdd: (
    drafts: ExtractedDraftItem[],
    rawInput: string,
    imageUri?: string
  ) => void;
  onSaveTask: (updated: TaskItem) => void;
  onCalendarSynced: (taskId: string, calendarEventId?: string) => void;
  onToggleCompleteTask: (task: TaskItem) => void;
  onDeleteTask: (id: string) => void;
  onDeleteTasks: (ids: string[]) => void;
  onImportBackup: (data: ParsedBackupResult, mode: 'merge' | 'replace') => void;
  onLoadSampleData: () => void;
  onClearCompleted: () => void;
  onClearAllTasks: () => void;
}) {
  const { colors, isDark } = useAppTheme();

  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [settingsSubPage, setSettingsSubPage] =
    useState<SettingsSubPage>('main');
  const [feedVisible, setFeedVisible] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [permissionManageVisible, setPermissionManageVisible] = useState(false);

  const selectedTask = useMemo(
    () => (selectedTaskId ? tasks.find((t) => t.id === selectedTaskId) ?? null : null),
    [selectedTaskId, tasks]
  );

  const completedCount = useMemo(
    () => tasks.filter((t) => t.status === '已完成').length,
    [tasks]
  );

  if (!isHydrated) {
    return (
      <SafeAreaView
        style={[styles.loadingScreen, { backgroundColor: colors.bg }]}
        edges={['top', 'left', 'right']}
      >
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
          正在加载拾刻...
        </Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.surface }]}
      edges={['top', 'left', 'right']}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <View style={[styles.mainContent, { backgroundColor: colors.bg }]}>
        {activeTab === 'home' ? (
          <HomeScreen
            tasks={tasks}
            settings={settings}
            onSelectTask={(t) => setSelectedTaskId(t.id)}
            onToggleCompleteTask={onToggleCompleteTask}
            onDeleteTask={onDeleteTask}
            onDeleteTasks={onDeleteTasks}
            onOpenFeed={() => setFeedVisible(true)}
            onOpenSettings={() => {
              setActiveTab('settings');
              setSettingsSubPage('ai');
            }}
            onLoadSampleData={onLoadSampleData}
          />
        ) : (
          <SettingsScreen
            settings={settings}
            tasks={tasks}
            completedCount={completedCount}
            subPage={settingsSubPage}
            syncSummary={syncSummary}
            onSetSubPage={setSettingsSubPage}
            onUpdateSettings={onUpdateSettings}
            onResyncNotifications={onResyncNotifications}
            onSyncAllCalendar={onSyncAllCalendar}
            onOpenPermissions={() => setPermissionManageVisible(true)}
            availableRelease={availableRelease}
            onCheckUpdate={onCheckUpdate}
            onOpenUpdateModal={onOpenUpdateModal}
            onImportBackup={onImportBackup}
            onLoadSampleData={() => {
              onLoadSampleData();
              setActiveTab('home');
            }}
            onClearCompleted={onClearCompleted}
            onClearAllTasks={onClearAllTasks}
          />
        )}
      </View>

      <BottomBar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab === 'settings') {
            setSettingsSubPage('main');
          }
        }}
        onPressAdd={() => setFeedVisible(true)}
      />

      <FeedAndConfirmModal
        visible={feedVisible}
        settings={settings}
        onClose={() => setFeedVisible(false)}
        onOpenSettings={() => {
          setActiveTab('settings');
          setSettingsSubPage('ai');
        }}
        onConfirmAdd={(drafts, rawInput, imageUri) => {
          onConfirmAdd(drafts, rawInput, imageUri);
          setActiveTab('home');
        }}
      />

      <TaskDetailModal
        visible={selectedTask !== null}
        task={selectedTask}
        categories={settings.basic.categories}
        reminders={settings.reminders}
        autoCleanCompletedDays={settings.basic.autoCleanCompletedDays}
        onClose={() => setSelectedTaskId(null)}
        onSave={onSaveTask}
        onCalendarSynced={onCalendarSynced}
        onDelete={onDeleteTask}
      />

      <PermissionOnboardingModal
        visible={
          isHydrated &&
          (!settings.onboardingCompleted || permissionManageVisible)
        }
        mode={!settings.onboardingCompleted ? 'onboarding' : 'manage'}
        onComplete={(res) => {
          const isFirstLaunch = !settings.onboardingCompleted;
          setPermissionManageVisible(false);
          onCompleteOnboarding(res, isFirstLaunch);
        }}
      />

      <UpdateModal
        visible={updateModalVisible && availableRelease !== null}
        release={availableRelease}
        onClose={onCloseUpdateModal}
        onIgnoreVersion={onIgnoreUpdateVersion}
      />

      <LaunchSplashOverlay ready={isHydrated} />
    </SafeAreaView>
  );
}

export default function App() {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [settings, setSettings] = useState<AppSettings>(getDefaultSettings());
  const [isHydrated, setIsHydrated] = useState(false);
  const [syncSummary, setSyncSummary] = useState<ReminderSyncSummary>({
    scheduledCount: 0,
  });
  const [availableRelease, setAvailableRelease] =
    useState<RemoteReleaseInfo | null>(null);
  const [updateModalVisible, setUpdateModalVisible] = useState(false);
  const [launchUpdateChecked, setLaunchUpdateChecked] = useState(false);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.title = '拾刻';
    }
    ensureNotificationHandler();
    let mounted = true;
    (async () => {
      const [loadedTasks, loadedSettings] = await Promise.all([
        loadTasks(),
        loadSettings(),
      ]);
      if (!mounted) return;
      const { keptTasks, removedTasks } = pruneExpiredCompletedTasks(
        loadedTasks,
        loadedSettings.basic.autoCleanCompletedDays
      );
      if (removedTasks.length > 0) {
        void saveTasks(keptTasks);
        for (const t of removedTasks) {
          void removeTaskFromSystemCalendar(t.calendarEventId, t);
        }
      }
      setTasks(keptTasks);
      setSettings(loadedSettings);
      setIsHydrated(true);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // 应用切回前台或调整自动清理天数时，自动清理超过期限的已完成任务
  const runAutoCleanCheck = useCallback(
    (autoCleanDays: number) => {
      if (!autoCleanDays || autoCleanDays <= 0) return;
      setTasks((prev) => {
        const { keptTasks, removedTasks } = pruneExpiredCompletedTasks(
          prev,
          autoCleanDays
        );
        if (removedTasks.length === 0) return prev;
        void saveTasks(keptTasks);
        for (const t of removedTasks) {
          void removeTaskFromSystemCalendar(t.calendarEventId, t);
        }
        return keptTasks;
      });
    },
    []
  );

  useEffect(() => {
    if (!isHydrated) return;
    runAutoCleanCheck(settings.basic.autoCleanCompletedDays);
  }, [isHydrated, settings.basic.autoCleanCompletedDays, runAutoCleanCheck]);

  useEffect(() => {
    if (!isHydrated) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        runAutoCleanCheck(settings.basic.autoCleanCompletedDays);
      }
    });
    return () => sub.remove();
  }, [isHydrated, settings.basic.autoCleanCompletedDays, runAutoCleanCheck]);

  const triggerSync = useCallback(
    async (currentTasks: TaskItem[], currentReminders: AppSettings['reminders']) => {
      const res = await syncTaskNotifications(currentTasks, currentReminders);
      setSyncSummary(res);
    },
    []
  );

  useEffect(() => {
    if (!isHydrated) return;
    void triggerSync(tasks, settings.reminders);
  }, [isHydrated, tasks, settings.reminders, triggerSync]);

  // 启动完成且完成首次引导后，如已配置更新源则静默检查一次新版本
  useEffect(() => {
    if (!isHydrated || !settings.onboardingCompleted || launchUpdateChecked) {
      return;
    }
    setLaunchUpdateChecked(true);
    if (!settings.updates.autoCheckOnLaunch) return;
    if (!getEffectiveManifestUrl(settings.updates.manifestUrl)) return;

    void (async () => {
      const res = await checkForAppUpdate(settings.updates.manifestUrl);
      if (res.status === 'update-available' && res.latest) {
        setAvailableRelease(res.latest);
        if (
          res.latest.mandatory ||
          res.latest.version !== settings.updates.ignoredVersion
        ) {
          setUpdateModalVisible(true);
        }
      }
    })();
  }, [
    isHydrated,
    settings.onboardingCompleted,
    settings.updates.autoCheckOnLaunch,
    settings.updates.manifestUrl,
    settings.updates.ignoredVersion,
    launchUpdateChecked,
  ]);

  const handleCheckUpdate = useCallback(
    async (customUrl?: string): Promise<UpdateCheckResult> => {
      const url = customUrl ?? settings.updates.manifestUrl;
      const res = await checkForAppUpdate(url);
      if (res.status === 'update-available' && res.latest) {
        setAvailableRelease(res.latest);
        setUpdateModalVisible(true);
      } else if (res.status === 'up-to-date') {
        setAvailableRelease(null);
      }
      return res;
    },
    [settings.updates.manifestUrl]
  );

  const handleIgnoreUpdateVersion = (version: string) => {
    handleUpdateSettings({
      ...settings,
      updates: {
        ...settings.updates,
        ignoredVersion: version,
      },
    });
  };

  const persistTasks = (updater: (prev: TaskItem[]) => TaskItem[]) => {
    setTasks((prev) => {
      const next = updater(prev);
      void saveTasks(next);
      return next;
    });
  };

  const handleUpdateSettings = (next: AppSettings) => {
    setSettings(next);
    void saveSettings(next);
  };

  const handleConfirmAdd = (
    drafts: ExtractedDraftItem[],
    rawInput: string,
    imageUri?: string
  ) => {
    const now = Date.now();
    const newItems: TaskItem[] = drafts.map((d, index) => ({
      id: `task_${now}_${index}_${Math.random().toString(36).slice(2, 6)}`,
      title: d.title.trim(),
      deadline: d.deadline.trim(),
      category: d.category.trim() || '其他',
      locationOrMethod: d.locationOrMethod.trim() || '待补充',
      status: d.status,
      notes: d.notes.trim(),
      rawInput: rawInput || undefined,
      imageUri: imageUri || undefined,
      completedAt: d.status === '已完成' ? now + index : undefined,
      createdAt: now + index,
      updatedAt: now + index,
    }));

    persistTasks((prev) => [...prev, ...newItems]);

    // 若已开启自动同步系统日历，在后台静默写入移动端系统日历并回写 calendarEventId
    if (settings.reminders.syncToCalendar) {
      void (async () => {
        for (const item of newItems) {
          if (!item.deadline) continue;
          const res = await syncSingleTaskToSystemCalendar(
            item,
            settings.reminders
          );
          if (res.ok && res.calendarEventId) {
            persistTasks((prev) =>
              prev.map((t) =>
                t.id === item.id
                  ? { ...t, calendarEventId: res.calendarEventId }
                  : t
              )
            );
          }
        }
      })();
    }
  };

  const handleSaveTask = (updated: TaskItem) => {
    const existing = tasks.find((item) => item.id === updated.id);
    const now = Date.now();
    let normalizedCompletedAt = updated.completedAt;
    if (updated.status === '已完成') {
      normalizedCompletedAt =
        existing?.status === '已完成'
          ? (updated.completedAt ?? existing.completedAt ?? existing.updatedAt ?? now)
          : (updated.completedAt ?? now);
    } else {
      normalizedCompletedAt = undefined;
    }
    const normalizedTask: TaskItem = {
      ...updated,
      completedAt: normalizedCompletedAt,
      updatedAt: now,
    };

    persistTasks((prev) =>
      prev.map((item) => (item.id === normalizedTask.id ? normalizedTask : item))
    );
    if (settings.reminders.syncToCalendar) {
      void (async () => {
        const res = await syncSingleTaskToSystemCalendar(
          normalizedTask,
          settings.reminders
        );
        if (res.ok && res.calendarEventId !== normalizedTask.calendarEventId) {
          persistTasks((prev) =>
            prev.map((t) =>
              t.id === normalizedTask.id
                ? { ...t, calendarEventId: res.calendarEventId }
                : t
            )
          );
        }
      })();
    }
  };

  const handleCalendarSynced = useCallback(
    (taskId: string, calendarEventId?: string) => {
      persistTasks((prev) =>
        prev.map((t) =>
          t.id === taskId ? { ...t, calendarEventId } : t
        )
      );
    },
    []
  );

  const handleToggleCompleteTask = (task: TaskItem) => {
    const nextStatus = task.status === '已完成' ? '待办' : '已完成';
    handleSaveTask({
      ...task,
      status: nextStatus,
      completedAt: nextStatus === '已完成' ? Date.now() : undefined,
      updatedAt: Date.now(),
    });
  };

  const handleDeleteTask = (id: string) => {
    const target = tasks.find((t) => t.id === id);
    if (target) {
      void removeTaskFromSystemCalendar(target.calendarEventId, target);
    }
    persistTasks((prev) => prev.filter((item) => item.id !== id));
  };

  const handleDeleteTasks = (ids: string[]) => {
    const idSet = new Set(ids);
    for (const t of tasks) {
      if (idSet.has(t.id)) {
        void removeTaskFromSystemCalendar(t.calendarEventId, t);
      }
    }
    persistTasks((prev) => prev.filter((item) => !idSet.has(item.id)));
  };

  const handleSyncAllCalendar = async (): Promise<{
    ok: boolean;
    message: string;
  }> => {
    const res = await syncAllTasksToSystemCalendar(tasks, settings.reminders);
    if (res.ok && res.updatedTasks !== tasks) {
      persistTasks(() => res.updatedTasks);
    }
    return { ok: res.ok, message: res.message };
  };

  const handleCompleteOnboarding = (
    res: {
      notificationsGranted: boolean;
      calendarGranted: boolean;
    },
    isFirstLaunch: boolean
  ) => {
    const nextSettings: AppSettings = {
      ...settings,
      onboardingCompleted: true,
      reminders: {
        ...settings.reminders,
        enabled: res.notificationsGranted || settings.reminders.enabled,
        syncToCalendar: res.calendarGranted || settings.reminders.syncToCalendar,
      },
    };
    handleUpdateSettings(nextSettings);
    if (isFirstLaunch && res.calendarGranted && tasks.length > 0) {
      void (async () => {
        const synced = await syncAllTasksToSystemCalendar(
          tasks,
          nextSettings.reminders
        );
        if (synced.ok && synced.updatedTasks !== tasks) {
          persistTasks(() => synced.updatedTasks);
        }
      })();
    }
  };

  const handleImportBackup = (
    data: ParsedBackupResult,
    mode: 'merge' | 'replace'
  ) => {
    if (mode === 'replace') {
      persistTasks(() => data.tasks);
    } else {
      persistTasks((prev) => {
        const existingIds = new Set(prev.map((t) => t.id));
        const additions = data.tasks.filter((t) => !existingIds.has(t.id));
        return [...prev, ...additions];
      });
    }

    if (data.profile || data.basic || data.appearance || data.reminders) {
      const nextSettings: AppSettings = {
        ...settings,
        profile: data.profile
          ? { ...settings.profile, ...data.profile }
          : settings.profile,
        basic: data.basic ? { ...settings.basic, ...data.basic } : settings.basic,
        appearance: data.appearance
          ? { ...settings.appearance, ...data.appearance }
          : settings.appearance,
        reminders: data.reminders
          ? { ...settings.reminders, ...data.reminders }
          : settings.reminders,
      };
      handleUpdateSettings(nextSettings);
    }
  };

  const handleLoadSampleData = () => {
    const samples = createSampleTasks();
    persistTasks((prev) => [...prev, ...samples]);
  };

  const handleClearCompleted = () => {
    persistTasks((prev) => prev.filter((t) => t.status !== '已完成'));
  };

  const handleClearAllTasks = () => {
    persistTasks(() => []);
  };

  return (
    <SafeAreaProvider>
      <AppThemeProvider appearance={settings.appearance}>
        <AppShell
          tasks={tasks}
          settings={settings}
          isHydrated={isHydrated}
          syncSummary={syncSummary}
          availableRelease={availableRelease}
          updateModalVisible={updateModalVisible}
          onCloseUpdateModal={() => setUpdateModalVisible(false)}
          onOpenUpdateModal={() => setUpdateModalVisible(true)}
          onCheckUpdate={handleCheckUpdate}
          onIgnoreUpdateVersion={handleIgnoreUpdateVersion}
          onUpdateSettings={handleUpdateSettings}
          onResyncNotifications={() =>
            void triggerSync(tasks, settings.reminders)
          }
          onSyncAllCalendar={handleSyncAllCalendar}
          onCompleteOnboarding={handleCompleteOnboarding}
          onConfirmAdd={handleConfirmAdd}
          onSaveTask={handleSaveTask}
          onCalendarSynced={handleCalendarSynced}
          onToggleCompleteTask={handleToggleCompleteTask}
          onDeleteTask={handleDeleteTask}
          onDeleteTasks={handleDeleteTasks}
          onImportBackup={handleImportBackup}
          onLoadSampleData={handleLoadSampleData}
          onClearCompleted={handleClearCompleted}
          onClearAllTasks={handleClearAllTasks}
        />
      </AppThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  mainContent: {
    flex: 1,
  },
  loadingScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
