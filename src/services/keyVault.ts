import AsyncStorage from '@react-native-async-storage/async-storage';
import { AIProviderId } from '../types';

const KEY_VAULT_STORAGE_KEY = '@life_assistant/key_vault_v1';
const DEVICE_SALT_STORAGE_KEY = '@life_assistant/vault_salt_v1';
const CIPHER_PREFIX = 'enc_v1:';

export interface StoredKeyVault {
  providers: Partial<Record<AIProviderId, string>>;
  sttApiKey?: string;
}

/**
 * 将 API Key 转为不可还原的脱敏核对片段（绝不暴露完整明文）。
 * 例如：sk-1234567890abcdef -> sk-1••••••••cdef
 */
export function maskApiKey(key: string): string {
  const trimmed = (key || '').trim();
  if (!trimmed) return '';
  if (trimmed.length <= 8) {
    return '••••••••';
  }
  if (trimmed.length <= 14) {
    return `${trimmed.slice(0, 2)}••••••${trimmed.slice(-2)}`;
  }
  return `${trimmed.slice(0, 4)}••••••••${trimmed.slice(-4)}`;
}

/**
 * 过滤文本中可能意外回显的 API Key（例如 Gemini URL 中的 ?key=xxx 或网关错误回显）
 */
export function redactKeysInText(text: string, keys: Array<string | undefined>): string {
  let safe = text || '';
  for (const raw of keys) {
    const k = (raw || '').trim();
    if (k.length >= 6) {
      safe = safe.split(k).join(maskApiKey(k));
    }
  }
  return safe;
}

function randomHex(bytesLen: number): string {
  const bytes = new Uint8Array(bytesLen);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytesLen; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function getOrCreateDeviceSalt(): Promise<string> {
  try {
    const existing = await AsyncStorage.getItem(DEVICE_SALT_STORAGE_KEY);
    if (existing && existing.length >= 16) return existing;
    const created = randomHex(24);
    await AsyncStorage.setItem(DEVICE_SALT_STORAGE_KEY, created);
    return created;
  } catch {
    return 'life_assistant_local_vault_fallback_salt';
  }
}

function deriveKeystreamByte(secret: string, nonce: string, index: number): number {
  const seed = `${secret}|${nonce}|${index}`;
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 13;
  h = Math.imul(h, 1274126177);
  return (h ^ (h >>> 16)) & 0xff;
}

function utf8ToBytes(str: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }
  const encoded = unescape(encodeURIComponent(str));
  const out = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i++) {
    out[i] = encoded.charCodeAt(i);
  }
  return out;
}

function bytesToUtf8(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') {
    return new TextDecoder().decode(bytes);
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return decodeURIComponent(escape(binary));
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.length % 2 === 0 ? hex : `0${hex}`;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

function encryptString(plain: string, deviceSalt: string): string {
  if (!plain) return '';
  const nonce = randomHex(8);
  const plainBytes = utf8ToBytes(plain);
  const cipherBytes = new Uint8Array(plainBytes.length);
  for (let i = 0; i < plainBytes.length; i++) {
    cipherBytes[i] = plainBytes[i] ^ deriveKeystreamByte(deviceSalt, nonce, i);
  }
  return `${CIPHER_PREFIX}${nonce}:${bytesToHex(cipherBytes)}`;
}

function decryptString(cipher: string, deviceSalt: string): string {
  if (!cipher) return '';
  if (!cipher.startsWith(CIPHER_PREFIX)) {
    return cipher;
  }
  try {
    const rest = cipher.slice(CIPHER_PREFIX.length);
    const sep = rest.indexOf(':');
    if (sep <= 0) return '';
    const nonce = rest.slice(0, sep);
    const hex = rest.slice(sep + 1);
    const cipherBytes = hexToBytes(hex);
    const plainBytes = new Uint8Array(cipherBytes.length);
    for (let i = 0; i < cipherBytes.length; i++) {
      plainBytes[i] = cipherBytes[i] ^ deriveKeystreamByte(deviceSalt, nonce, i);
    }
    return bytesToUtf8(plainBytes);
  } catch {
    return '';
  }
}

export async function saveKeyVault(vault: StoredKeyVault): Promise<void> {
  try {
    const salt = await getOrCreateDeviceSalt();
    const encryptedProviders: Partial<Record<AIProviderId, string>> = {};
    (Object.keys(vault.providers) as AIProviderId[]).forEach((pid) => {
      const k = (vault.providers[pid] || '').trim();
      if (k) {
        encryptedProviders[pid] = encryptString(k, salt);
      }
    });
    const payload = {
      v: 1,
      providers: encryptedProviders,
      sttApiKey: vault.sttApiKey?.trim()
        ? encryptString(vault.sttApiKey.trim(), salt)
        : '',
    };
    await AsyncStorage.setItem(KEY_VAULT_STORAGE_KEY, JSON.stringify(payload));
  } catch (err) {
    console.warn('Failed to save encrypted key vault:', err);
  }
}

export async function loadKeyVault(): Promise<StoredKeyVault> {
  try {
    const raw = await AsyncStorage.getItem(KEY_VAULT_STORAGE_KEY);
    if (!raw) return { providers: {} };
    const parsed = JSON.parse(raw) as {
      providers?: Partial<Record<AIProviderId, string>>;
      sttApiKey?: string;
    };
    const salt = await getOrCreateDeviceSalt();
    const providers: Partial<Record<AIProviderId, string>> = {};
    if (parsed.providers && typeof parsed.providers === 'object') {
      (Object.keys(parsed.providers) as AIProviderId[]).forEach((pid) => {
        const enc = parsed.providers?.[pid];
        if (enc) {
          const dec = decryptString(enc, salt);
          if (dec) providers[pid] = dec;
        }
      });
    }
    const sttApiKey = parsed.sttApiKey
      ? decryptString(parsed.sttApiKey, salt)
      : '';
    return { providers, sttApiKey };
  } catch (err) {
    console.warn('Failed to load encrypted key vault:', err);
    return { providers: {} };
  }
}
