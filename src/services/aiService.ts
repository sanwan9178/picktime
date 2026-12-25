import { buildNotificationExtractorPrompt } from '../prompts/notificationExtractorSkill';
import {
  AIProviderUserConfig,
  AISettings,
  ConnectionTestResult,
  ExtractedDraftItem,
  TaskStatus,
  UserProfileSettings,
} from '../types';
import { redactKeysInText } from './keyVault';

function trimTrailingSlash(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

function normalizeStatus(value: unknown): TaskStatus {
  if (
    value === '待办' ||
    value === '进行中' ||
    value === '已完成' ||
    value === '已搁置'
  ) {
    return value;
  }
  return '待办';
}

function parseAIJsonResponse(rawText: string, categories: string[]): ExtractedDraftItem[] {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    // 尝试截取最外层的 JSON 对象或数组
    const objMatch = cleaned.match(/\{[\s\S]*\}/);
    const arrMatch = cleaned.match(/\[[\s\S]*\]/);
    const candidate = objMatch ? objMatch[0] : arrMatch ? arrMatch[0] : '';
    if (!candidate) {
      throw new Error('AI 返回的内容不是标准 JSON，请重试或更换指令遵循能力更强的模型。');
    }
    parsed = JSON.parse(candidate);
  }

  let list: unknown[] = [];
  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (
    parsed &&
    typeof parsed === 'object' &&
    Array.isArray((parsed as { items?: unknown[] }).items)
  ) {
    list = (parsed as { items: unknown[] }).items;
  } else if (parsed && typeof parsed === 'object') {
    list = [parsed];
  }

  const now = Date.now();
  const fallbackCategory = categories[0] || '生活';

  const result = list
    .filter((entry): entry is Record<string, unknown> => !!entry && typeof entry === 'object')
    .map((entry, idx) => ({
      tempId: `draft_${now}_${idx}`,
      title: String(entry.title || entry.事项 || '未命名事项').trim(),
      deadline: String(entry.deadline || entry.ddl || entry.截止时间 || '').trim(),
      category: String(entry.category || entry.分类 || fallbackCategory).trim() || fallbackCategory,
      locationOrMethod:
        String(
          entry.locationOrMethod ||
            entry.location ||
            entry.method ||
            entry.地点 ||
            entry.提交方式 ||
            '待补充'
        ).trim() || '待补充',
      status: normalizeStatus(entry.status || entry.状态),
      notes: String(entry.notes || entry.备注 || '').trim(),
    }));

  if (result.length === 0) {
    throw new Error('未能从内容中提取出有效事项，请补充信息后重试。');
  }

  return result;
}

function buildFriendlyError(
  status: number,
  bodyText: string,
  secretKey?: string
): string {
  let detail = '';
  try {
    const json = JSON.parse(bodyText);
    detail =
      json?.error?.message ||
      json?.message ||
      json?.msg ||
      (typeof json?.error === 'string' ? json.error : '');
  } catch {
    detail = bodyText.slice(0, 140);
  }
  detail = redactKeysInText(String(detail || ''), [secretKey]);

  if (status === 401 || status === 403) {
    return `鉴权失败 (${status})：API Key 无效或无权限。${detail ? `详情：${detail}` : ''}`;
  }
  if (status === 404) {
    return `接口或模型不存在 (404)：请检查 Base URL 和模型名称是否正确。${detail ? `详情：${detail}` : ''}`;
  }
  if (status === 429) {
    return `请求过于频繁或额度不足 (429)。${detail ? `详情：${detail}` : ''}`;
  }
  return `请求失败 (HTTP ${status})：${detail || '请检查网络与接口配置'}`;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 35000,
  secretKey?: string
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('请求超时，请检查网络连接或接口地址是否可访问。');
    }
    const rawMsg =
      err instanceof Error
        ? err.message
        : '无法连接到接口（网页预览下部分服务商可能受 CORS 限制，手机 Expo Go 不受此限制）';
    throw new Error(`网络请求失败：${redactKeysInText(rawMsg, [secretKey])}`);
  } finally {
    clearTimeout(timer);
  }
}

export interface ExtractInput {
  text: string;
  imageBase64?: string | null;
  imageMimeType?: string;
}

export async function extractTasksWithAI(
  config: AIProviderUserConfig,
  input: ExtractInput,
  categories: string[],
  profile?: UserProfileSettings
): Promise<ExtractedDraftItem[]> {
  const baseUrl = trimTrailingSlash(config.baseUrl);
  const model = config.model.trim();
  const apiKey = config.apiKey.trim();

  if (!baseUrl) throw new Error('请先在「设置」中填写 API 接口地址 (Base URL)');
  if (!model) throw new Error('请先在「设置」中填写模型名称');
  if (!apiKey && !baseUrl.includes('localhost') && !baseUrl.includes('127.0.0.1')) {
    throw new Error('请先在「设置」中填写有效的 API Key');
  }

  const systemPrompt = buildNotificationExtractorPrompt(categories, profile);
  const userText =
    input.text.trim() ||
    (input.imageBase64
      ? '请仔细识别这张通知截图或照片中的所有关键事项、截止时间(DDL)、地点或提交方式，并提取为标准 JSON。'
      : '');

  if (!userText && !input.imageBase64) {
    throw new Error('请输入文字、语音转写内容或上传通知截图');
  }

  const mimeType = input.imageMimeType || 'image/jpeg';

  if (config.apiFormat === 'gemini') {
    const endpoint = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const parts: Array<Record<string, unknown>> = [{ text: userText }];
    if (input.imageBase64) {
      parts.push({
        inline_data: {
          mime_type: mimeType,
          data: input.imageBase64,
        },
      });
    }

    const res = await fetchWithTimeout(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      }),
    });

    const rawBody = await res.text();
    if (!res.ok) throw new Error(buildFriendlyError(res.status, rawBody, apiKey));
    const data = JSON.parse(rawBody);
    const content =
      data?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text || '')
        .join('') || '';
    return parseAIJsonResponse(content, categories);
  }

  if (config.apiFormat === 'anthropic') {
    const endpoint = baseUrl.endsWith('/messages')
      ? baseUrl
      : `${baseUrl}/messages`;
    const userContent: Array<Record<string, unknown>> = [];
    if (input.imageBase64) {
      userContent.push({
        type: 'image',
        source: {
          type: 'base64',
          media_type: mimeType,
          data: input.imageBase64,
        },
      });
    }
    userContent.push({ type: 'text', text: userText });

    const res = await fetchWithTimeout(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model,
        max_tokens: 1500,
        temperature: 0.1,
        system: systemPrompt,
        messages: [{ role: 'user', content: userContent }],
      }),
    });

    const rawBody = await res.text();
    if (!res.ok) throw new Error(buildFriendlyError(res.status, rawBody, apiKey));
    const data = JSON.parse(rawBody);
    const content =
      data?.content
        ?.map((block: { text?: string }) => block.text || '')
        .join('') || '';
    return parseAIJsonResponse(content, categories);
  }

  // 默认：OpenAI 兼容协议（DeepSeek / Qwen / GLM / Kimi / Doubao / OpenAI / SiliconFlow / Custom）
  const endpoint = baseUrl.endsWith('/chat/completions')
    ? baseUrl
    : `${baseUrl}/chat/completions`;

  const userMessageContent = input.imageBase64
    ? [
        { type: 'text', text: userText },
        {
          type: 'image_url',
          image_url: {
            url: `data:${mimeType};base64,${input.imageBase64}`,
          },
        },
      ]
    : userText;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const res = await fetchWithTimeout(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      temperature: 0.1,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userMessageContent },
      ],
    }),
  });

  const rawBody = await res.text();
  if (!res.ok) throw new Error(buildFriendlyError(res.status, rawBody));
  const data = JSON.parse(rawBody);
  const content = data?.choices?.[0]?.message?.content || '';
  return parseAIJsonResponse(content, categories);
}

/**
 * 检测当前模型接口与 API Key 是否可用
 */
export async function testAIConnection(
  config: AIProviderUserConfig
): Promise<ConnectionTestResult> {
  const start = Date.now();
  const baseUrl = trimTrailingSlash(config.baseUrl);
  const model = config.model.trim();
  const apiKey = config.apiKey.trim();

  if (!baseUrl) {
    return { ok: false, latencyMs: 0, message: '请填写 API 接口地址 (Base URL)' };
  }
  if (!model) {
    return { ok: false, latencyMs: 0, message: '请填写模型名称' };
  }
  if (!apiKey && !baseUrl.includes('localhost') && !baseUrl.includes('127.0.0.1')) {
    return { ok: false, latencyMs: 0, message: '请先填入 API Key 再进行检测' };
  }

  try {
    if (config.apiFormat === 'gemini') {
      const endpoint = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: 'Reply OK' }] }],
            generationConfig: { maxOutputTokens: 12 },
          }),
        },
        15000
      );
      const rawBody = await res.text();
      const latencyMs = Date.now() - start;
      if (!res.ok) {
        return { ok: false, latencyMs, message: buildFriendlyError(res.status, rawBody, apiKey) };
      }
      const data = JSON.parse(rawBody);
      const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || 'OK';
      return {
        ok: true,
        latencyMs,
        message: `连接成功 · ${latencyMs}ms`,
        replyPreview: reply,
      };
    }

    if (config.apiFormat === 'anthropic') {
      const endpoint = baseUrl.endsWith('/messages')
        ? baseUrl
        : `${baseUrl}/messages`;
      const res = await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
            'anthropic-dangerous-direct-browser-access': 'true',
          },
          body: JSON.stringify({
            model,
            max_tokens: 12,
            messages: [{ role: 'user', content: 'Reply OK' }],
          }),
        },
        15000
      );
      const rawBody = await res.text();
      const latencyMs = Date.now() - start;
      if (!res.ok) {
        return { ok: false, latencyMs, message: buildFriendlyError(res.status, rawBody, apiKey) };
      }
      const data = JSON.parse(rawBody);
      const reply = data?.content?.[0]?.text?.trim() || 'OK';
      return {
        ok: true,
        latencyMs,
        message: `连接成功 · ${latencyMs}ms`,
        replyPreview: reply,
      };
    }

    // OpenAI 兼容协议
    const endpoint = baseUrl.endsWith('/chat/completions')
      ? baseUrl
      : `${baseUrl}/chat/completions`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const res = await fetchWithTimeout(
      endpoint,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          max_tokens: 12,
          messages: [{ role: 'user', content: 'Reply OK' }],
        }),
      },
      15000
    );
    const rawBody = await res.text();
    const latencyMs = Date.now() - start;
    if (!res.ok) {
      return { ok: false, latencyMs, message: buildFriendlyError(res.status, rawBody) };
    }
    const data = JSON.parse(rawBody);
    const reply = data?.choices?.[0]?.message?.content?.trim() || 'OK';
    return {
      ok: true,
      latencyMs,
      message: `连接成功 · ${latencyMs}ms`,
      replyPreview: reply,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      message: redactKeysInText(
        err instanceof Error ? err.message : '连接检测失败',
        [apiKey]
      ),
    };
  }
}

/**
 * 从当前接口实时拉取该服务商最新可用模型列表
 */
export async function fetchAvailableModels(
  config: AIProviderUserConfig
): Promise<string[]> {
  const baseUrl = trimTrailingSlash(config.baseUrl);
  const apiKey = config.apiKey.trim();

  if (!baseUrl) {
    throw new Error('请先填写接口地址 (Base URL)');
  }
  if (!apiKey && !baseUrl.includes('localhost') && !baseUrl.includes('127.0.0.1')) {
    throw new Error('请先填入 API Key，再拉取该账号可用的最新模型列表');
  }

  if (config.apiFormat === 'gemini') {
    const endpoint = `${baseUrl}/models?key=${encodeURIComponent(apiKey)}`;
    const res = await fetchWithTimeout(endpoint, { method: 'GET' }, 15000);
    const rawBody = await res.text();
    if (!res.ok) throw new Error(buildFriendlyError(res.status, rawBody, apiKey));
    const data = JSON.parse(rawBody);
    const models: string[] = Array.isArray(data?.models)
      ? data.models
          .map((m: { name?: string }) =>
            String(m.name || '').replace(/^models\//, '')
          )
          .filter((name: string) => name.includes('gemini'))
      : [];
    if (models.length === 0) {
      throw new Error('未获取到可用 Gemini 模型列表');
    }
    return models.slice(0, 40);
  }

  if (config.apiFormat === 'anthropic') {
    const endpoint = `${baseUrl}/models`;
    const res = await fetchWithTimeout(
      endpoint,
      {
        method: 'GET',
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
      },
      15000
    );
    const rawBody = await res.text();
    if (!res.ok) throw new Error(buildFriendlyError(res.status, rawBody, apiKey));
    const data = JSON.parse(rawBody);
    const models: string[] = Array.isArray(data?.data)
      ? data.data.map((m: { id?: string }) => String(m.id || '')).filter(Boolean)
      : [];
    if (models.length === 0) {
      throw new Error('未获取到可用 Claude 模型列表');
    }
    return models.slice(0, 40);
  }

  // OpenAI 兼容协议：GET /models
  const normalizedBase = baseUrl.replace(/\/chat\/completions$/, '');
  const endpoint = `${normalizedBase}/models`;
  const headers: Record<string, string> = {};
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  const res = await fetchWithTimeout(endpoint, { method: 'GET', headers }, 15000);
  const rawBody = await res.text();
  if (!res.ok) throw new Error(buildFriendlyError(res.status, rawBody));
  const data = JSON.parse(rawBody);
  const rawList = Array.isArray(data?.data)
    ? data.data
    : Array.isArray(data?.models)
      ? data.models
      : [];
  const models: string[] = rawList
    .map((m: { id?: string; name?: string }) => String(m.id || m.name || ''))
    .filter(Boolean);
  if (models.length === 0) {
    throw new Error('接口未返回模型列表，请手动输入模型名称');
  }
  return Array.from(new Set(models)).slice(0, 50);
}

/**
 * 将录制的音频文件转写为文字（供移动端 Expo Go 录音后调用 Whisper/SenseVoice 兼容接口）
 */
export async function transcribeAudioFile(
  aiSettings: AISettings,
  audioUri: string
): Promise<string> {
  const activeConfig = aiSettings.providers[aiSettings.activeProviderId];
  const sttBaseUrl = trimTrailingSlash(
    aiSettings.sttBaseUrl || activeConfig.baseUrl
  );
  const sttApiKey = (aiSettings.sttApiKey || activeConfig.apiKey).trim();
  const sttModel = (aiSettings.sttModel || 'whisper-1').trim();

  if (!sttBaseUrl || !sttApiKey) {
    throw new Error(
      '尚未配置语音转写 API Key。你可在「设置 → 语音转写」中配置 OpenAI / 硅基流动等接口，或直接点击手机输入法麦克风按键进行系统听写。'
    );
  }

  const endpoint = sttBaseUrl.endsWith('/audio/transcriptions')
    ? sttBaseUrl
    : `${sttBaseUrl}/audio/transcriptions`;

  const formData = new FormData();
  formData.append('model', sttModel);
  formData.append('language', 'zh');
  formData.append('file', {
    uri: audioUri,
    name: 'voice-note.m4a',
    type: 'audio/m4a',
  } as unknown as Blob);

  const res = await fetchWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${sttApiKey}`,
      },
      body: formData,
    },
    30000
  );

  const rawBody = await res.text();
  if (!res.ok) {
    throw new Error(
      `语音转写失败 (${res.status})：当前服务商可能不支持 /audio/transcriptions。可在「设置 → 语音转写」填写支持 Whisper/SenseVoice 的接口，或直接使用系统键盘语音输入。`
    );
  }

  const data = JSON.parse(rawBody);
  const text = (data?.text || '').trim();
  if (!text) {
    throw new Error('未识别到清晰语音，请靠近麦克风重试。');
  }
  return text;
}
