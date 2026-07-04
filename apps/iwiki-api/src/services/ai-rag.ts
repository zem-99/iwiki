import { db } from '../db/init.js';
import {
  canViewPage,
  getGrantedPageIds,
  getSpaceRow,
  mapPage,
  mapSpace,
} from './permission.js';

export function excerpt(content: string, max = 400): string {
  const plain = content.replace(/[#*`[\]()>-]/g, ' ').replace(/\s+/g, ' ').trim();
  return plain.length > max ? `${plain.slice(0, max)}…` : plain;
}

export function getAccessiblePages(userId: string) {
  const granted = getGrantedPageIds(userId);
  const allRows = db.prepare('SELECT * FROM pages').all() as Parameters<typeof mapPage>[0][];
  return allRows
    .map(mapPage)
    .filter((p) => {
      const spaceRow = getSpaceRow(p.spaceId);
      if (!spaceRow) return false;
      return canViewPage(p, mapSpace(spaceRow), userId, granted);
    });
}

function scorePage(page: ReturnType<typeof mapPage>, tokens: string[]) {
  const hay = `${page.title} ${page.content}`.toLowerCase();
  return tokens.reduce((s, t) => (hay.includes(t) ? s + 1 : s), 0);
}

export function retrieveForQuestion(
  userId: string,
  question: string,
  options: {
    scope?: 'global' | 'document';
    pageId?: string;
    searchQuery?: string;
  } = {}
) {
  const { scope = 'global', pageId, searchQuery } = options;
  let candidates = getAccessiblePages(userId);

  if (scope === 'document' && pageId) {
    candidates = candidates.filter((p) => p.id === pageId);
  }

  const tokens = question.toLowerCase().split(/\s+/).filter((t) => t.length > 1);
  const searchTokens = searchQuery
    ? searchQuery.toLowerCase().split(/\s+/).filter((t) => t.length > 1)
    : [];
  const allTokens = [...new Set([...tokens, ...searchTokens])];

  const ranked = candidates
    .map((page) => ({ page, score: scorePage(page, allTokens.length ? allTokens : tokens) }))
    .sort((a, b) => b.score - a.score);

  const top = (allTokens.length ? ranked.filter((r) => r.score > 0) : ranked).slice(0, 5);

  const citations = top.map(({ page }) => ({
    pageId: page.id,
    spaceId: page.spaceId,
    title: page.title,
    excerpt: excerpt(page.content, 120),
  }));

  const contextBlocks = top.map(({ page }) =>
    `### ${page.title} (id: ${page.id})\n${excerpt(page.content, 800)}`
  );

  return { citations, contextBlocks, scopePage: scope === 'document' ? candidates[0] : undefined };
}

export function buildRagSystemPrompt(contextBlocks: string[]) {
  const docs =
    contextBlocks.length > 0
      ? contextBlocks.join('\n\n---\n\n')
      : '（当前未检索到相关文档片段）';

  return `你是 SoftLab iWiki 的智能助手。请基于用户有权限访问的知识库文档回答问题。
- 优先使用下方「参考文档」中的信息；若无相关内容，请如实说明。
- 回答使用简体中文，条理清晰，必要时使用列表。
- 不要编造文档中不存在的内容。

## 参考文档

${docs}`;
}
