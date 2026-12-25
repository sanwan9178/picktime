import { Linking, Platform } from 'react-native';
import {
  APP_BUILD_NUMBER,
  APP_VERSION,
  DEFAULT_UPDATE_MANIFEST_URL,
} from '../constants/appVersion';

export interface RemoteReleaseInfo {
  version: string;
  buildNumber?: number;
  releaseDate?: string;
  mandatory?: boolean;
  changelog: string[];
  androidUrl?: string;
  iosUrl?: string;
  webUrl?: string;
  fallbackUrl?: string;
}

export interface UpdateCheckResult {
  status: 'update-available' | 'up-to-date' | 'unconfigured' | 'error';
  latest?: RemoteReleaseInfo;
  message: string;
}

function parseSemver(version: string): number[] {
  const clean = (version || '').trim().replace(/^v/i, '').split('-')[0];
  return clean.split('.').map((part) => {
    const n = parseInt(part, 10);
    return Number.isNaN(n) ? 0 : n;
  });
}

/**
 * 比较两个版本号：a > b 返回 1，a < b 返回 -1，相等返回 0
 */
export function compareVersions(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

function isNewerRelease(info: RemoteReleaseInfo): boolean {
  const cmp = compareVersions(info.version, APP_VERSION);
  if (cmp > 0) return true;
  if (
    cmp === 0 &&
    typeof info.buildNumber === 'number' &&
    info.buildNumber > APP_BUILD_NUMBER
  ) {
    return true;
  }
  return false;
}

function parseReleasePayload(raw: unknown): RemoteReleaseInfo {
  if (!raw || typeof raw !== 'object') {
    throw new Error('更新清单格式无效');
  }
  const obj = raw as Record<string, unknown>;

  // 兼容 GitHub Releases API (/repos/{owner}/{repo}/releases/latest)
  if (typeof obj.tag_name === 'string') {
    const version = obj.tag_name.trim().replace(/^v/i, '');
    const bodyLines = String(obj.body || '')
      .split(/\r?\n/)
      .map((line) => line.replace(/^[-*•\s]+/, '').trim())
      .filter(Boolean)
      .slice(0, 8);
    const assets = Array.isArray(obj.assets)
      ? (obj.assets as Array<{ name?: string; browser_download_url?: string }>)
      : [];
    const apkAsset = assets.find((a) =>
      String(a.name || '').toLowerCase().endsWith('.apk')
    );
    return {
      version,
      releaseDate:
        typeof obj.published_at === 'string'
          ? obj.published_at.slice(0, 10)
          : undefined,
      mandatory: false,
      changelog: bodyLines.length > 0 ? bodyLines : ['常规优化与问题修复'],
      androidUrl: apkAsset?.browser_download_url || String(obj.html_url || ''),
      iosUrl: String(obj.html_url || ''),
      webUrl: String(obj.html_url || ''),
      fallbackUrl: String(obj.html_url || ''),
    };
  }

  // 标准自定义 version.json
  const version = String(obj.version || '').trim().replace(/^v/i, '');
  if (!version) {
    throw new Error('更新清单缺少 version 字段');
  }
  const changelog = Array.isArray(obj.changelog)
    ? obj.changelog.map((item) => String(item).trim()).filter(Boolean)
    : typeof obj.changelog === 'string' && obj.changelog.trim()
      ? obj.changelog
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean)
      : ['常规优化与问题修复'];

  return {
    version,
    buildNumber:
      typeof obj.buildNumber === 'number' ? obj.buildNumber : undefined,
    releaseDate:
      typeof obj.releaseDate === 'string' ? obj.releaseDate : undefined,
    mandatory: Boolean(obj.mandatory),
    changelog,
    androidUrl: typeof obj.androidUrl === 'string' ? obj.androidUrl : undefined,
    iosUrl: typeof obj.iosUrl === 'string' ? obj.iosUrl : undefined,
    webUrl: typeof obj.webUrl === 'string' ? obj.webUrl : undefined,
    fallbackUrl:
      typeof obj.downloadUrl === 'string' ? obj.downloadUrl : undefined,
  };
}

export function getEffectiveManifestUrl(customUrl?: string): string {
  return (customUrl || '').trim() || DEFAULT_UPDATE_MANIFEST_URL.trim();
}

export async function checkForAppUpdate(
  customManifestUrl?: string
): Promise<UpdateCheckResult> {
  const url = getEffectiveManifestUrl(customManifestUrl);
  if (!url) {
    return {
      status: 'unconfigured',
      message: `当前已是 v${APP_VERSION}（未配置更新源）`,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const sep = url.includes('?') ? '&' : '?';
    const requestUrl = url.includes('api.github.com')
      ? url
      : `${url}${sep}t=${Date.now()}`;
    const res = await fetch(requestUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        status: 'error',
        message: `检查更新失败（HTTP ${res.status}）`,
      };
    }
    const json = await res.json();
    const latest = parseReleasePayload(json);
    if (isNewerRelease(latest)) {
      return {
        status: 'update-available',
        latest,
        message: `发现新版本 v${latest.version}`,
      };
    }
    return {
      status: 'up-to-date',
      latest,
      message: `已是最新版本 v${APP_VERSION}`,
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { status: 'error', message: '检查更新超时，请稍后重试' };
    }
    return {
      status: 'error',
      message:
        err instanceof Error ? `检查失败：${err.message}` : '无法连接更新服务器',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function openUpdateDownload(
  release: RemoteReleaseInfo
): Promise<{ ok: boolean; message: string }> {
  const targetUrl =
    Platform.OS === 'android'
      ? release.androidUrl || release.fallbackUrl
      : Platform.OS === 'ios'
        ? release.iosUrl || release.fallbackUrl
        : release.webUrl || release.fallbackUrl;

  if (Platform.OS === 'web' && !targetUrl) {
    if (typeof window !== 'undefined') {
      window.location.reload();
      return { ok: true, message: '正在刷新加载新版本...' };
    }
  }

  if (!targetUrl) {
    return { ok: false, message: '当前平台暂无可用下载链接' };
  }

  try {
    await Linking.openURL(targetUrl);
    return { ok: true, message: '已打开新版下载页面' };
  } catch {
    return { ok: false, message: `无法打开链接：${targetUrl}` };
  }
}
