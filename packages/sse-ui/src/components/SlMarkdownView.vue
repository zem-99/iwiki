<script setup lang="ts">
import { computed, ref, watch, nextTick } from 'vue';

const props = defineProps<{ content?: string }>();
const root = ref<HTMLElement | null>(null);

function escapeHtml(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function inlineFormat(text: string) {
  return text
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
}

function isTableRow(line: string) {
  const t = line.trim();
  return t.startsWith('|') && t.includes('|', 1);
}

function isTableSep(line: string) {
  const t = line.trim();
  if (!t.startsWith('|')) return false;
  return /^\|[\s\-:|]+(\|[\s\-:|]+)*\|?$/.test(t);
}

function parseTableRow(line: string) {
  const t = line.trim();
  const inner = t.startsWith('|') ? t.slice(1) : t;
  const trimmed = inner.endsWith('|') ? inner.slice(0, -1) : inner;
  return trimmed.split('|').map((c) => c.trim());
}

function renderTable(rows: string[]) {
  if (rows.length < 1) return '';
  const header = parseTableRow(rows[0]);
  const bodyRows = rows.slice(1);
  const thead = `<thead><tr>${header.map((c) => `<th>${inlineFormat(escapeHtml(c))}</th>`).join('')}</tr></thead>`;
  const tbody = bodyRows.length
    ? `<tbody>${bodyRows
        .map((row) => {
          const cells = parseTableRow(row);
          return `<tr>${cells.map((c) => `<td>${inlineFormat(escapeHtml(c))}</td>`).join('')}</tr>`;
        })
        .join('')}</tbody>`
    : '';
  return `<table class="sl-md-table">${thead}${tbody}</table>`;
}

const html = computed(() => {
  const src = props.content || '';
  const lines = src.split('\n');
  const out: string[] = [];
  let inCode = false;
  let codeLang = '';
  let codeBuf: string[] = [];
  let listBuf: { type: 'ul' | 'ol' | 'task'; items: string[] } | null = null;
  let tableBuf: string[] = [];
  let blockquoteBuf: string[] = [];

  function flushList() {
    if (!listBuf) return;
    if (listBuf.type === 'task') {
      out.push(
        `<ul class="sl-md-task">${listBuf.items
          .map((item) => {
            const checked = item.startsWith('[x] ');
            const text = item.replace(/^\[[ x]\]\s*/, '');
            return `<li class="${checked ? 'is-done' : ''}"><span class="sl-md-task-box">${checked ? '✓' : ''}</span>${inlineFormat(escapeHtml(text))}</li>`;
          })
          .join('')}</ul>`
      );
    } else if (listBuf.type === 'ol') {
      out.push(
        `<ol>${listBuf.items.map((l) => `<li>${inlineFormat(escapeHtml(l))}</li>`).join('')}</ol>`
      );
    } else {
      out.push(
        `<ul>${listBuf.items.map((l) => `<li>${inlineFormat(escapeHtml(l))}</li>`).join('')}</ul>`
      );
    }
    listBuf = null;
  }

  function flushTable() {
    if (tableBuf.length) {
      out.push(renderTable(tableBuf));
      tableBuf = [];
    }
  }

  function flushBlockquote() {
    if (blockquoteBuf.length) {
      out.push(
        `<blockquote>${blockquoteBuf.map((l) => `<p>${inlineFormat(escapeHtml(l))}</p>`).join('')}</blockquote>`
      );
      blockquoteBuf = [];
    }
  }

  for (const line of lines) {
    if (inCode) {
      if (line.startsWith('```')) {
        const body = codeBuf.join('\n');
        if (codeLang === 'mermaid') {
          out.push(
            `<div class="sl-mermaid" data-mermaid="${encodeURIComponent(body)}"></div>`
          );
        } else {
          out.push(`<pre><code>${escapeHtml(body)}</code></pre>`);
        }
        codeBuf = [];
        codeLang = '';
        inCode = false;
      } else {
        codeBuf.push(line);
      }
      continue;
    }

    if (line.startsWith('```')) {
      flushList();
      flushTable();
      flushBlockquote();
      inCode = true;
      codeLang = line.slice(3).trim();
      continue;
    }

    if (isTableRow(line)) {
      flushList();
      flushBlockquote();
      if (isTableSep(line)) continue;
      tableBuf.push(line);
      continue;
    }
    flushTable();

    if (line.startsWith('> ')) {
      flushList();
      blockquoteBuf.push(line.slice(2));
      continue;
    }
    flushBlockquote();

    const taskMatch = line.match(/^- \[([ x])\] (.*)$/);
    if (taskMatch) {
      flushTable();
      if (!listBuf || listBuf.type !== 'task') {
        flushList();
        listBuf = { type: 'task', items: [] };
      }
      listBuf.items.push(`[${taskMatch[1]}] ${taskMatch[2]}`);
      continue;
    }

    const olMatch = line.match(/^\d+\.\s+(.*)$/);
    if (olMatch) {
      flushTable();
      if (!listBuf || listBuf.type !== 'ol') {
        flushList();
        listBuf = { type: 'ol', items: [] };
      }
      listBuf.items.push(olMatch[1]);
      continue;
    }

    if (line.startsWith('- ')) {
      flushTable();
      if (!listBuf || listBuf.type !== 'ul') {
        flushList();
        listBuf = { type: 'ul', items: [] };
      }
      listBuf.items.push(line.slice(2));
      continue;
    }

    if (line.startsWith('### ')) {
      flushList();
      flushTable();
      flushBlockquote();
      out.push(`<h3>${inlineFormat(escapeHtml(line.slice(4)))}</h3>`);
    } else if (line.startsWith('## ')) {
      flushList();
      flushTable();
      flushBlockquote();
      out.push(`<h2>${inlineFormat(escapeHtml(line.slice(3)))}</h2>`);
    } else if (line.startsWith('# ')) {
      flushList();
      flushTable();
      flushBlockquote();
      out.push(`<h1>${inlineFormat(escapeHtml(line.slice(2)))}</h1>`);
    } else if (line.trim() === '---') {
      flushList();
      flushTable();
      flushBlockquote();
      out.push('<hr />');
    } else if (line.trim() === '') {
      flushList();
      flushTable();
      flushBlockquote();
    } else {
      flushList();
      flushTable();
      flushBlockquote();
      out.push(`<p>${inlineFormat(escapeHtml(line))}</p>`);
    }
  }

  flushList();
  flushTable();
  flushBlockquote();
  if (inCode && codeBuf.length) {
    const body = codeBuf.join('\n');
    if (codeLang === 'mermaid') {
      out.push(`<div class="sl-mermaid" data-mermaid="${encodeURIComponent(body)}"></div>`);
    } else {
      out.push(`<pre><code>${escapeHtml(body)}</code></pre>`);
    }
  }
  return out.join('\n');
});

async function renderMermaid() {
  if (!root.value) return;
  const nodes = root.value.querySelectorAll('.sl-mermaid[data-mermaid]');
  if (!nodes.length) return;
  try {
    const mermaid = (await import('mermaid')).default;
    mermaid.initialize({ startOnLoad: false, theme: 'neutral', securityLevel: 'loose' });
    let i = 0;
    for (const el of nodes) {
      const src = decodeURIComponent(el.getAttribute('data-mermaid') ?? '');
      const id = `sl-mermaid-${Date.now()}-${i++}`;
      try {
        const { svg } = await mermaid.render(id, src);
        el.innerHTML = svg;
      } catch {
        el.innerHTML = `<pre class="sl-mermaid-fallback"><code>${escapeHtml(src)}</code></pre>`;
      }
    }
  } catch {
    /* mermaid 未安装时保留占位 */
  }
}

watch(
  () => props.content,
  async () => {
    await nextTick();
    void renderMermaid();
  },
  { immediate: true }
);
</script>

<template>
  <article ref="root" class="sl-markdown" v-html="html" />
</template>

<style scoped>
.sl-markdown :deep(h1) { font-size: 24px; font-weight: 700; margin: 0 0 16px; line-height: 1.3; }
.sl-markdown :deep(h2) { font-size: 20px; font-weight: 600; margin: 24px 0 12px; }
.sl-markdown :deep(h3) { font-size: 16px; font-weight: 600; margin: 20px 0 8px; }
.sl-markdown :deep(p) { margin: 0 0 12px; line-height: 1.7; color: var(--sl-text-primary); }
.sl-markdown :deep(ul),
.sl-markdown :deep(ol) { margin: 0 0 12px; padding-left: 24px; }
.sl-markdown :deep(li) { margin-bottom: 4px; line-height: 1.6; }
.sl-markdown :deep(blockquote) {
  margin: 0 0 16px;
  padding: 12px 16px;
  border-left: 4px solid var(--sl-primary-400, #6366f1);
  background: var(--sl-bg-muted);
  color: var(--sl-text-secondary);
}
.sl-markdown :deep(blockquote p:last-child) { margin-bottom: 0; }
.sl-markdown :deep(hr) {
  border: none;
  border-top: 1px solid var(--sl-border-subtle, #e2e8f0);
  margin: 24px 0;
}
.sl-markdown :deep(.sl-md-table) {
  width: 100%;
  border-collapse: collapse;
  margin: 0 0 16px;
  font-size: 14px;
}
.sl-markdown :deep(.sl-md-table th),
.sl-markdown :deep(.sl-md-table td) {
  border: 1px solid var(--sl-border-subtle, #e2e8f0);
  padding: 8px 12px;
  text-align: left;
}
.sl-markdown :deep(.sl-md-table th) {
  background: var(--sl-bg-muted);
  font-weight: 600;
}
.sl-markdown :deep(.sl-md-task) { list-style: none; padding-left: 4px; }
.sl-markdown :deep(.sl-md-task li) {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}
.sl-markdown :deep(.sl-md-task-box) {
  width: 1rem;
  height: 1rem;
  border: 1px solid var(--sl-border-subtle, #cbd5e1);
  border-radius: 3px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  flex-shrink: 0;
  margin-top: 3px;
}
.sl-markdown :deep(.sl-md-task li.is-done) { opacity: 0.75; }
.sl-markdown :deep(.sl-mermaid) {
  margin: 0 0 16px;
  padding: 16px;
  background: var(--sl-bg-muted);
  border-radius: var(--sl-radius-md);
  overflow-x: auto;
}
.sl-markdown :deep(.sl-mermaid svg) { max-width: 100%; height: auto; }
.sl-markdown :deep(code) {
  font-family: var(--sl-font-mono);
  font-size: 0.9em;
  background: var(--sl-bg-muted);
  padding: 2px 6px;
  border-radius: 4px;
}
.sl-markdown :deep(pre) {
  background: #0f172a;
  color: #94a3b8;
  padding: 16px;
  border-radius: var(--sl-radius-md);
  overflow: auto;
  margin: 0 0 16px;
  font-family: var(--sl-font-mono);
  font-size: 13px;
  line-height: 1.6;
}
.sl-markdown :deep(pre code) { background: none; padding: 0; color: inherit; }
.sl-markdown :deep(a) { color: var(--sl-primary-500); text-decoration: none; }
.sl-markdown :deep(a:hover) { text-decoration: underline; }
</style>
