import { getModelDefinition } from './ai-models.js';
import {
  getDeepSeekApiKey,
  getMimoApiKey,
  getMimoChatCompletionsUrl,
  isProviderConfigured,
} from './platform-settings.js';

export type ChatToolCall = {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
};

export type ChatMessage = {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: ChatToolCall[];
  tool_call_id?: string;
  name?: string;
};

export type ChatToolDefinition = {
  type: 'function';
  function: {
    name: string;
    description?: string;
    parameters?: Record<string, unknown>;
  };
};

export type StreamChunkHandlers = {
  onContent: (text: string) => void;
  onThinking: (text: string) => void;
};

export type ChatCompletionResult = {
  content: string;
  tool_calls: ChatToolCall[];
  finish_reason: string | null;
};

type StreamDelta = {
  content?: string | null;
  reasoning_content?: string | null;
  role?: string | null;
  tool_calls?: {
    index?: number;
    id?: string;
    type?: string;
    function?: { name?: string; arguments?: string };
  }[];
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

function resolveEndpoint(modelId: string) {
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
  return { apiUrl, apiKey, label, model };
}

async function readErrorMessage(res: Response, label: string): Promise<string> {
  const raw = await res.text().catch(() => '');
  let message = `${label} 请求失败 (${res.status})`;
  try {
    const json = JSON.parse(raw) as { error?: { message?: string }; message?: string };
    message = json.error?.message ?? json.message ?? message;
  } catch {
    if (raw.trim()) message = `${message}: ${raw.slice(0, 200)}`;
  }
  return message;
}

export async function streamChatCompletion(
  messages: ChatMessage[],
  handlers: StreamChunkHandlers,
  modelId: string
): Promise<void> {
  const { apiUrl, apiKey, label } = resolveEndpoint(modelId);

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
    throw new Error(await readErrorMessage(res, label));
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

/**
 * 非流式补全（支持 tools）。
 * 若返回 tool_calls，调用方必须执行工具并进入下一轮（见 code-wiki-agent-runtime）。
 */
export async function chatCompletion(
  messages: ChatMessage[],
  opts: {
    modelId: string;
    tools?: ChatToolDefinition[];
    tool_choice?: 'auto' | 'none' | 'required';
    temperature?: number;
  }
): Promise<ChatCompletionResult> {
  const { apiUrl, apiKey, label } = resolveEndpoint(opts.modelId);

  const body: Record<string, unknown> = {
    model: opts.modelId,
    messages,
    stream: false,
  };
  if (opts.temperature != null) body.temperature = opts.temperature;
  if (opts.tools?.length) {
    body.tools = opts.tools;
    body.tool_choice = opts.tool_choice ?? 'auto';
  }

  const res = await fetch(apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(await readErrorMessage(res, label));
  }

  const json = (await res.json()) as {
    choices?: {
      message?: {
        content?: string | null;
        tool_calls?: ChatToolCall[];
      };
      finish_reason?: string | null;
    }[];
    error?: { message?: string };
  };

  if (json.error?.message) {
    throw new Error(json.error.message);
  }

  const choice = json.choices?.[0];
  const message = choice?.message;
  const tool_calls = Array.isArray(message?.tool_calls) ? message!.tool_calls! : [];
  const content = typeof message?.content === 'string' ? message.content : '';

  if (!content.trim() && !tool_calls.length) {
    throw new Error(`${label} 返回内容为空`);
  }

  return {
    content: content.trim(),
    tool_calls,
    finish_reason: choice?.finish_reason ?? null,
  };
}
