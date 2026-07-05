import { db } from '../db/init.js';
import {
  canViewPage,
  getGrantedPageIds,
  getSpaceRow,
  mapPage,
  mapSpace,
} from './permission.js';
import {
  cosineSimilarity,
  getPageMapForIds,
  loadChunksForPages,
} from './rag-index.js';
import { isRagVectorConfigured } from './rag-settings.js';
import { createEmbeddings, rerankDocuments } from './siliconflow.js';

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

function tokenize(text: string): string[] {
  const lower = text.toLowerCase();
  const latin = lower.match(/[a-z0-9]{2,}/g) ?? [];
  const cjk = lower.match(/[\u4e00-\u9fff]{2,}/g) ?? [];
  const cjkBigrams: string[] = [];
  for (const seg of cjk) {
    for (let i = 0; i < seg.length - 1; i++) {
      cjkBigrams.push(seg.slice(i, i + 2));
    }
    if (seg.length === 1) cjkBigrams.push(seg);
  }
  return [...new Set([...latin, ...cjk, ...cjkBigrams])];
}

function scorePage(page: ReturnType<typeof mapPage>, tokens: string[]) {
  if (!tokens.length) return 0;
  const title = page.title.toLowerCase();
  const body = page.content.toLowerCase();
  let score = 0;
  for (const t of tokens) {
    if (title.includes(t)) score += t.length >= 2 ? 4 : 2;
    if (body.includes(t)) score += 1;
  }
  return score;
}

export type RagCitation = {
  pageId: string;
  spaceId: string;
  title: string;
  excerpt: string;
};

export type RagRetrieveResult = {
  citations: RagCitation[];
  contextBlocks: string[];
  scopePage?: ReturnType<typeof mapPage>;
  mode: 'vector' | 'keyword';
};

function buildResultFromPages(
  pages: ReturnType<typeof mapPage>[],
  mode: 'vector' | 'keyword'
): RagRetrieveResult {
  const citations = pages.map((page) => ({
    pageId: page.id,
    spaceId: page.spaceId,
    title: page.title,
    excerpt: excerpt(page.content, 120),
  }));

  const contextBlocks = pages.map(
    (page) => `### ${page.title} (id: ${page.id})\n${excerpt(page.content, 900)}`
  );

  return { citations, contextBlocks, mode };
}

function retrieveWithKeywords(
  userId: string,
  question: string,
  options: {
    scope?: 'global' | 'document';
    pageId?: string;
    searchQuery?: string;
  }
): RagRetrieveResult {
  const { scope = 'global', pageId, searchQuery } = options;
  let candidates = getAccessiblePages(userId);

  if (scope === 'document' && pageId) {
    candidates = candidates.filter((p) => p.id === pageId);
  }

  const qTokens = tokenize(question);
  const searchTokens = searchQuery ? tokenize(searchQuery) : [];
  const allTokens = [...new Set([...qTokens, ...searchTokens])];

  const ranked = candidates
    .map((page) => ({ page, score: scorePage(page, allTokens) }))
    .sort((a, b) => b.score - a.score || b.page.viewCount - a.page.viewCount);

  const top = (allTokens.length ? ranked.filter((r) => r.score > 0) : ranked)
    .slice(0, 6)
    .map((r) => r.page);

  return {
    ...buildResultFromPages(top, 'keyword'),
    scopePage: scope === 'document' ? candidates[0] : undefined,
  };
}

async function retrieveWithVectors(
  userId: string,
  question: string,
  options: {
    scope?: 'global' | 'document';
    pageId?: string;
    searchQuery?: string;
  }
): Promise<RagRetrieveResult> {
  const { scope = 'global', pageId, searchQuery } = options;
  let candidates = getAccessiblePages(userId);

  if (scope === 'document' && pageId) {
    candidates = candidates.filter((p) => p.id === pageId);
  }

  const query = [question, searchQuery].filter(Boolean).join(' ').trim();
  const pageIds = candidates.map((p) => p.id);
  const chunks = loadChunksForPages(pageIds);

  if (!chunks.length) {
    return retrieveWithKeywords(userId, question, options);
  }

  const [queryVector] = await createEmbeddings([query]);

  const scored = chunks
    .map((chunk) => ({
      chunk,
      score: cosineSimilarity(queryVector, chunk.embedding),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 24);

  const rerankInput = scored.map((item) => item.chunk.text);
  const reranked = await rerankDocuments(query, rerankInput, 8);
  const pickedChunks = reranked.length
    ? reranked.map((r) => scored[r.index]?.chunk).filter(Boolean)
    : scored.slice(0, 6).map((s) => s.chunk);

  const uniquePageIds = [...new Set(pickedChunks.map((c) => c!.pageId))];
  const pageMap = getPageMapForIds(uniquePageIds);

  const citations: RagCitation[] = [];
  const contextBlocks: string[] = [];
  const seenPages = new Set<string>();

  for (const chunk of pickedChunks) {
    if (!chunk) continue;
    const page = pageMap.get(chunk.pageId);
    if (!page) continue;

    if (!seenPages.has(page.id)) {
      seenPages.add(page.id);
      citations.push({
        pageId: page.id,
        spaceId: page.spaceId,
        title: page.title,
        excerpt: excerpt(chunk.text, 120),
      });
    }

    contextBlocks.push(
      `### ${page.title} (id: ${page.id}) · 片段 ${chunk.chunkIndex + 1}\n${excerpt(chunk.text, 900)}`
    );
  }

  return {
    citations,
    contextBlocks,
    scopePage: scope === 'document' ? candidates[0] : undefined,
    mode: 'vector',
  };
}

export async function retrieveForQuestion(
  userId: string,
  question: string,
  options: {
    scope?: 'global' | 'document';
    pageId?: string;
    searchQuery?: string;
  } = {}
): Promise<RagRetrieveResult> {
  if (isRagVectorConfigured()) {
    try {
      return await retrieveWithVectors(userId, question, options);
    } catch (e) {
      console.warn('[rag] vector retrieve failed, fallback keyword:', e);
    }
  }
  return retrieveWithKeywords(userId, question, options);
}

export function buildRagSystemPrompt(contextBlocks: string[]) {
  const docs =
    contextBlocks.length > 0
      ? contextBlocks.join('\n\n---\n\n')
      : '（当前未检索到相关文档片段）';

  return `你是 sse-iwiki 的智能助手。请基于用户有权限访问的知识库文档回答问题。
- 优先使用下方「参考文档」中的信息；若无相关内容，请如实说明。
- 回答使用简体中文，条理清晰，必要时使用 Markdown 列表或表格。
- 不要编造文档中不存在的内容。
- 引用信息时尽量对应文档标题。

## 参考文档

${docs}`;
}
