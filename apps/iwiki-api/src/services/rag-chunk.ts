/** 将 Markdown 正文切分为适合 embedding 的片段 */
export function chunkMarkdown(text: string, maxLen = 600): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const parts = normalized.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const chunks: string[] = [];
  let buf = '';

  for (const part of parts) {
    if (part.length > maxLen) {
      if (buf) {
        chunks.push(buf);
        buf = '';
      }
      for (let i = 0; i < part.length; i += maxLen) {
        chunks.push(part.slice(i, i + maxLen));
      }
      continue;
    }

    const merged = buf ? `${buf}\n\n${part}` : part;
    if (merged.length > maxLen) {
      if (buf) chunks.push(buf);
      buf = part;
    } else {
      buf = merged;
    }
  }

  if (buf) chunks.push(buf);
  return chunks;
}

export function buildChunkTexts(title: string, content: string): string[] {
  const bodyChunks = chunkMarkdown(content);
  if (!bodyChunks.length) {
    return title.trim() ? [`# ${title.trim()}`] : [];
  }
  return bodyChunks.map((chunk, index) =>
    index === 0 ? `# ${title.trim()}\n\n${chunk}` : chunk
  );
}
