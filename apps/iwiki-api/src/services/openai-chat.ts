import { getModelDefinition } from './ai-models.js';
import {
  getDeepSeekApiKey,
  getMimoApiKey,
  getMimoChatCompletionsUrl,
  isProviderConfigured,
} from './platform-settings.js';
export type ChatMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};

export type StreamChunkHandlers = {
  onContent: (text: string) => void;
  onThinking: (text: string) => void;
};

type StreamDelta = {
  content?: string | null;
  reasoning_content?: string | null;
  role?: string | null;
};

function parseSseLines(buffer: string, onData: (payload: string) => void): string {
  const parts = buffer.split('\n');
  const rest = parts.pop() ?? '';

  for (const line of parts) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) continue;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    onData(payload);
  }

  return rest;
}

function resolveProviderEndpoint(provider: 'deepseek' | 'mimo') {
  if (provider === 'deepseek') {
    return {
      apiUrl: 'https://api.deepseek.com/chat/completions',
      apiKey: getDeepSeekApiKey(),
      label: 'DeepSeek',
    };
  }
  return {
    apiUrl: getMimoChatCompletionsUrl(),
    apiKey: getMimoApiKey(),
    label: 'MiMo',
  };
}

export async function streamChatCompletion(
  messages: ChatMessage[],
  handlers: StreamChunkHandlers,
  modelId: string
): Promise<void> {
  const model = getModelDefinition(modelId);
  if (!model) {
    throw new Error(`不支持的模型：${modelId}`);
  }
  if (!isProviderConfigured(model.provider)) {
    throw new Error(`${model.label} 的 API Key 未配置，请在平台管理或 .env 中设置`);
  }

  const { apiUrl, apiKey, label } = resolveProviderEndpoint(model.provider);
  if (!apiKey) {
    throw new Error(`${label} API Key 未配置`);
  }

  const body: Record<string, unknown> = {
    model: modelId,
    messages,
    stream: true,
  };

  const res = await fetch(apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const raw = await res.text().catch(() => '');
    let message = `${label} 请求失败 (${res.status})`;
    try {
      const json = JSON.parse(raw) as { error?: { message?: string }; message?: string };
      message = json.error?.message ?? json.message ?? message;
    } catch {
      if (raw.trim()) message = `${message}: ${raw.slice(0, 200)}`;
    }
    throw new Error(message);
  }

  if (!res.body) {
    throw new Error(`${label} 未返回流式响应`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let gotContent = false;
  let gotThinking = false;

  const handlePayload = (payload: string) => {
    try {
      const json = JSON.parse(payload) as {
        choices?: { delta?: StreamDelta; finish_reason?: string | null }[];
        error?: { message?: string };
      };

      if (json.error?.message) {
        throw new Error(json.error.message);
      }

      const choice = json.choices?.[0];
      const delta = choice?.delta;
      const content =
        typeof delta?.content === 'string' && delta.content.length > 0 ? delta.content : '';
      const thinking =
        typeof delta?.reasoning_content === 'string' && delta.reasoning_content.length > 0
          ? delta.reasoning_content
          : '';

      if (thinking) {
        gotThinking = true;
        handlers.onThinking(thinking);
      }
      if (content) {
        gotContent = true;
        handlers.onContent(content);
      }
    } catch (e) {
      if (e instanceof Error && e.message && !e.message.includes('JSON')) {
        throw e;
      }
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (value) {
      buffer += decoder.decode(value, { stream: true });
      buffer = parseSseLines(buffer, handlePayload);
    }
    if (done) break;
  }

  if (buffer.trim()) {
    parseSseLines(`${buffer}\n`, handlePayload);
  }

  if (!gotContent && !gotThinking) {
    throw new Error(`${label} 返回内容为空`);
  }
}
