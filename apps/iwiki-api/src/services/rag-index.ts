import { nanoid } from 'nanoid';
import { db } from '../db/init.js';
import { mapPage } from './permission.js';
import { buildChunkTexts } from './rag-chunk.js';
import { isRagVectorConfigured } from './rag-settings.js';
import { createEmbeddings } from './siliconflow.js';

export type RagChunkRow = {
  id: string;
  page_id: string;
  chunk_index: number;
  title: string;
  text: string;
  embedding: string;
  updated_at: string;
};

export type StoredRagChunk = {
  id: string;
  pageId: string;
  chunkIndex: number;
  title: string;
  text: string;
  embedding: number[];
};

const EMBED_BATCH = 16;

function parseEmbedding(raw: string): number[] {
  try {
    return JSON.parse(raw) as number[];
  } catch {
    return [];
  }
}

export function deletePageRagChunks(pageId: string) {
  db.prepare('DELETE FROM page_rag_chunks WHERE page_id = ?').run(pageId);
}

export async function indexPage(pageId: string, title: string, content: string): Promise<number> {
  deletePageRagChunks(pageId);

  if (!isRagVectorConfigured()) return 0;

  const chunkTexts = buildChunkTexts(title, content);
  if (!chunkTexts.length) return 0;

  const now = new Date().toISOString();
  let indexed = 0;

  for (let start = 0; start < chunkTexts.length; start += EMBED_BATCH) {
    const batch = chunkTexts.slice(start, start + EMBED_BATCH);
    const vectors = await createEmbeddings(batch);
    const insert = db.prepare(
      `INSERT INTO page_rag_chunks (id, page_id, chunk_index, title, text, embedding, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );

    for (let i = 0; i < batch.length; i++) {
      const chunkIndex = start + i;
      insert.run(
        nanoid(),
        pageId,
        chunkIndex,
        title,
        batch[i]!,
        JSON.stringify(vectors[i] ?? []),
        now
      );
      indexed += 1;
    }
  }

  return indexed;
}

/** 后台索引，失败仅打日志 */
export function indexPageAsync(pageId: string, title: string, content: string) {
  if (!isRagVectorConfigured()) return;
  void indexPage(pageId, title, content).catch((e) => {
    console.warn(`[rag] index ${pageId} failed:`, e instanceof Error ? e.message : e);
  });
}

export async function reindexAllPages(): Promise<{ pages: number; chunks: number }> {
  if (!isRagVectorConfigured()) {
    throw new Error('SiliconFlow API Key 未配置，无法重建索引');
  }

  const rows = db.prepare('SELECT id, title, content FROM pages').all() as {
    id: string;
    title: string;
    content: string;
  }[];

  let chunks = 0;
  for (const row of rows) {
    chunks += await indexPage(row.id, row.title, row.content);
  }

  return { pages: rows.length, chunks };
}

export function loadChunksForPages(pageIds: string[]): StoredRagChunk[] {
  if (!pageIds.length) return [];

  const placeholders = pageIds.map(() => '?').join(',');
  const rows = db
    .prepare(`SELECT * FROM page_rag_chunks WHERE page_id IN (${placeholders})`)
    .all(...pageIds) as RagChunkRow[];

  return rows
    .map((row) => ({
      id: row.id,
      pageId: row.page_id,
      chunkIndex: row.chunk_index,
      title: row.title,
      text: row.text,
      embedding: parseEmbedding(row.embedding),
    }))
    .filter((row) => row.embedding.length > 0);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i]! * b[i]!;
    na += a[i]! * a[i]!;
    nb += b[i]! * b[i]!;
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 0 ? dot / denom : 0;
}

export function getPageMapForIds(pageIds: string[]) {
  if (!pageIds.length) return new Map<string, ReturnType<typeof mapPage>>();

  const placeholders = pageIds.map(() => '?').join(',');
  const rows = db
    .prepare(`SELECT * FROM pages WHERE id IN (${placeholders})`)
    .all(...pageIds) as Parameters<typeof mapPage>[0][];

  return new Map(rows.map((row) => [row.id, mapPage(row)]));
}
