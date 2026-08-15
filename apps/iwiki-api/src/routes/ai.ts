import { Router } from 'express';
import { authMiddleware } from '../middleware/auth.js';
import {
  buildRagSystemPrompt,
  retrieveForQuestion,
} from '../services/ai-rag.js';
import {
  getModelDefinition,
  isKnownModel,
  listAllModels,
  pickDefaultModel,
} from '../services/ai-models.js';
import { streamChatCompletion } from '../services/openai-chat.js';
import { isModelAvailableToUser, isModelConfigured } from '../services/platform-settings.js';
import { isPlatformAdmin } from '../services/platform-admin.js';

const router = Router();

type AskScope = 'global' | 'document' | 'space' | 'pages';

type AskBody = {
  question?: string;
  model?: string;
  scope?: AskScope;
  pageId?: string;
  spaceId?: string;
  pageIds?: string[];
  searchQuery?: string;
  history?: { role: 'user' | 'assistant'; content: string }[];
};

const ASK_SCOPES = new Set<AskScope>(['global', 'document', 'space', 'pages']);

function listModelsPayload(isAdmin: boolean) {
  const models = listAllModels().map((model) => ({
    id: model.id,
    label: model.label,
    provider: model.provider,
    format: model.format,
    available: isModelAvailableToUser(model.id, isAdmin),
  }));
  const availableIds = models.filter((model) => model.available).map((model) => model.id);
  const defaultModel = pickDefaultModel(availableIds);

  return {
    models,
    default: defaultModel,
    configured: availableIds.length > 0,
  };
}

function validateAskBody(body: AskBody, isAdmin: boolean) {
  const {
    question,
    model,
    scope: rawScope = 'global',
    pageId,
    spaceId,
    pageIds,
    searchQuery,
    history = [],
  } = body;

  if (!question?.trim()) {
    return { error: '缺少 question' as const };
  }

  const scope: AskScope = ASK_SCOPES.has(rawScope) ? rawScope : 'global';

  if (scope === 'document' && !pageId?.trim()) {
    return { error: 'document 范围需要 pageId' as const };
  }
  if (scope === 'space' && !spaceId?.trim()) {
    return { error: 'space 范围需要 spaceId' as const };
  }
  if (scope === 'pages' && (!Array.isArray(pageIds) || pageIds.length === 0)) {
    return { error: 'pages 范围需要非空 pageIds' as const };
  }

  const modelPayload = listModelsPayload(isAdmin);
  if (!modelPayload.configured) {
    return {
      error: 'AI 服务未配置，请在平台管理或 .env 中设置 DeepSeek / MiMo API Key',
      status: 503 as const,
    };
  }

  const resolvedModel = model?.trim() || modelPayload.default;
  if (!resolvedModel || !isKnownModel(resolvedModel)) {
    return { error: '不支持的模型' as const };
  }
  if (!isModelConfigured(resolvedModel)) {
    const definition = getModelDefinition(resolvedModel);
    return {
      error: `${definition?.label ?? resolvedModel} 未配置 API Key`,
      status: 503 as const,
    };
  }
  if (!isModelAvailableToUser(resolvedModel, isAdmin)) {
    const definition = getModelDefinition(resolvedModel);
    return {
      error: `${definition?.label ?? resolvedModel} 未对普通用户开放，请联系管理员`,
      status: 403 as const,
    };
  }

  const cleanedPageIds = Array.isArray(pageIds)
    ? [...new Set(pageIds.map((id) => String(id).trim()).filter(Boolean))].slice(0, 200)
    : undefined;

  return {
    question: question.trim(),
    model: resolvedModel,
    scope,
    pageId: pageId?.trim() || undefined,
    spaceId: spaceId?.trim() || undefined,
    pageIds: cleanedPageIds,
    searchQuery,
    history,
  };
}

function buildChatMessages(
  userId: string,
  question: string,
  options: {
    scope: AskScope;
    pageId?: string;
    spaceId?: string;
    pageIds?: string[];
    searchQuery?: string;
    history: { role: 'user' | 'assistant'; content: string }[];
  }
) {
  return retrieveForQuestion(userId, question, {
    scope: options.scope,
    pageId: options.pageId,
    spaceId: options.spaceId,
    pageIds: options.pageIds,
    searchQuery: options.searchQuery,
    history: options.history,
  }).then(({ citations, contextBlocks, scopePage }) => {
    if (options.scope === 'document' && options.pageId && !scopePage) {
      return { error: '无权访问该文档' as const, status: 403 as const };
    }

    const system = buildRagSystemPrompt(contextBlocks);
    const prior = options.history
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.content }));

    return {
      citations,
      messages: [
        { role: 'system' as const, content: system },
        ...prior,
        { role: 'user' as const, content: question },
      ],
    };
  });
}

function writeSse(res: import('express').Response, data: unknown) {
  res.write(`data: ${JSON.stringify(data)}\n\n`);
  (res as import('express').Response & { flush?: () => void }).flush?.();
}

router.get('/models', authMiddleware, (req, res) => {
  res.json(listModelsPayload(isPlatformAdmin(req.user!.id)));
});

router.post('/ask', authMiddleware, async (req, res) => {
  const validated = validateAskBody(req.body as AskBody, isPlatformAdmin(req.user!.id));
  if ('error' in validated) {
    res.status(validated.status ?? 400).json({ error: validated.error });
    return;
  }

  const userId = req.user!.id;
  const built = await buildChatMessages(userId, validated.question, {
    scope: validated.scope,
    pageId: validated.pageId,
    spaceId: validated.spaceId,
    pageIds: validated.pageIds,
    searchQuery: validated.searchQuery,
    history: validated.history,
  });

  if ('error' in built) {
    res.status(built.status ?? 403).json({ error: built.error });
    return;
  }

  try {
    let answer = '';
    await streamChatCompletion(
      built.messages,
      {
        onContent: (delta) => {
          answer += delta;
        },
        onThinking: () => {},
      },
      validated.model
    );

    res.json({ answer, citations: built.citations, model: validated.model });
  } catch (e) {
    res.status(502).json({
      error: e instanceof Error ? e.message : 'AI 服务暂时不可用',
    });
  }
});

router.post('/ask/stream', authMiddleware, async (req, res) => {
  const validated = validateAskBody(req.body as AskBody, isPlatformAdmin(req.user!.id));
  if ('error' in validated) {
    res.status(validated.status ?? 400).json({ error: validated.error });
    return;
  }

  const userId = req.user!.id;
  const built = await buildChatMessages(userId, validated.question, {
    scope: validated.scope,
    pageId: validated.pageId,
    spaceId: validated.spaceId,
    pageIds: validated.pageIds,
    searchQuery: validated.searchQuery,
    history: validated.history,
  });

  if ('error' in built) {
    res.status(built.status ?? 403).json({ error: built.error });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  writeSse(res, { type: 'meta', citations: built.citations, model: validated.model });

  let clientAborted = false;
  req.on('aborted', () => {
    clientAborted = true;
  });

  try {
    await streamChatCompletion(
      built.messages,
      {
        onContent: (delta) => {
          if (clientAborted) return;
          writeSse(res, { type: 'delta', content: delta });
        },
        onThinking: (thinking) => {
          if (clientAborted) return;
          writeSse(res, { type: 'thinking', content: thinking });
        },
      },
      validated.model
    );

    if (!clientAborted) {
      writeSse(res, { type: 'done' });
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : 'AI 服务暂时不可用';
    if (!clientAborted) {
      writeSse(res, {
        type: 'error',
        message,
      });
    }
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
});

export default router;
