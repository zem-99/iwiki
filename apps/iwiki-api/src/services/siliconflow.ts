import {
  getEmbeddingModel,
  getRerankModel,
  getSiliconFlowApiKey,
  SILICONFLOW_API_BASE,
} from './rag-settings.js';

async function parseError(res: Response, label: string): Promise<string> {
  const raw = await res.text().catch(() => '');
  try {
    const json = JSON.parse(raw) as { message?: string; error?: { message?: string } };
    return json.error?.message ?? json.message ?? `${label} 请求失败 (${res.status})`;
  } catch {
    return raw.trim() ? `${label} 请求失败 (${res.status}): ${raw.slice(0, 200)}` : `${label} 请求失败 (${res.status})`;
  }
}

export async function createEmbeddings(inputs: string[], model?: string): Promise<number[][]> {
  const apiKey = getSiliconFlowApiKey();
  if (!apiKey) throw new Error('SiliconFlow API Key 未配置');

  const res = await fetch(`${SILICONFLOW_API_BASE}/embeddings`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: model ?? getEmbeddingModel(),
      input: inputs.length === 1 ? inputs[0] : inputs,
    }),
  });

  if (!res.ok) throw new Error(await parseError(res, 'Embedding'));

  const json = (await res.json()) as {
    data?: { embedding?: number[]; index?: number }[];
  };

  const rows = json.data ?? [];
  if (!rows.length) throw new Error('Embedding 返回为空');

  return rows
    .slice()
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .map((row) => row.embedding ?? []);
}

export type RerankResult = {
  index: number;
  relevanceScore: number;
  document?: string;
};

export async function rerankDocuments(
  query: string,
  documents: string[],
  topN: number,
  model?: string
): Promise<RerankResult[]> {
  const apiKey = getSiliconFlowApiKey();
  if (!apiKey) throw new Error('SiliconFlow API Key 未配置');
  if (!documents.length) return [];

  const res = await fetch(`${SILICONFLOW_API_BASE}/rerank`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: model ?? getRerankModel(),
      query,
      documents,
      return_documents: true,
      top_n: Math.min(topN, documents.length),
    }),
  });

  if (!res.ok) throw new Error(await parseError(res, 'Rerank'));

  const json = (await res.json()) as {
    results?: {
      index?: number;
      relevance_score?: number;
      document?: string | { text?: string };
    }[];
  };

  return (json.results ?? []).map((row) => ({
    index: row.index ?? 0,
    relevanceScore: row.relevance_score ?? 0,
    document:
      typeof row.document === 'string'
        ? row.document
        : row.document?.text ?? documents[row.index ?? 0],
  }));
}
