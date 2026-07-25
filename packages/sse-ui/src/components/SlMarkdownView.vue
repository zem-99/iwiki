<script setup lang="ts">
import { computed, ref, watch, nextTick } from 'vue';
import { sanitizeMermaidSource } from '../utils/mermaid-sanitize';

const props = defineProps<{ content?: string }>();
const emit = defineEmits<{ navigate: [path: string] }>();
const root = ref<HTMLElement | null>(null);

function escapeHtml(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAttr(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function unescapeAmp(text: string) {
  return text.replace(/&amp;/g, '&');
}

/** 站内路径（含 /iwiki/ 前缀）或相对 wiki 链接 */
function isInternalHref(href: string) {
  if (!href || href.startsWith('#') || href.startsWith('mailto:')) return false;
  if (/^https?:\/\//i.test(href)) {
    try {
      const u = new URL(href);
      return typeof window !== 'undefined' && u.origin === window.location.origin;
    } catch {
      return false;
    }
  }
  return href.startsWith('/');
}

function formatLink(label: string, hrefRaw: string) {
  const href = unescapeAmp(hrefRaw.trim());
  const hrefAttr = escapeAttr(href);
  if (isInternalHref(href)) {
    return `<a class="sl-md-wiki-link" href="${hrefAttr}" data-wiki-link="1">${label}</a>`;
  }
  return `<a class="sl-md-ext-link" href="${hrefAttr}" target="_blank" rel="noopener noreferrer">${label}<span class="sl-md-ext-icon" aria-hidden="true">↗</span></a>`;
}

function formatImage(alt: string, hrefRaw: string, title?: string, block = false) {
  const href = unescapeAmp(hrefRaw.trim());
  const titleAttr = title ? ` title="${escapeAttr(unescapeAmp(title))}"` : '';
  const img = `<img class="${block ? 'sl-md-img' : 'sl-md-img-inline'}" src="${escapeAttr(href)}" alt="${escapeAttr(alt)}"${titleAttr} loading="lazy" />`;
  if (!block) return img;
  return `<figure class="sl-md-figure">${img}</figure>`;
}

/** 独立成行的图片：一行一张（alt 贪婪到最后一个 ](url)，兼容旧脏数据） */
function matchBlockImage(line: string) {
  return line
    .trim()
    .match(/^!\[(.*)\]\(\s*<?([^)\s>]+)>?(?:\s+"([^"]*)")?\s*\)$/);
}

/** 逐段解析图片，避免 alt 含 ] 时截断，也不吞掉同行后续图片 */
function replaceMdImages(
  text: string,
  park: (html: string) => string,
  format: (alt: string, href: string, title?: string) => string
) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    if (text[i] === '!' && text[i + 1] === '[') {
      const altStart = i + 2;
      let j = altStart;
      let matched = false;
      while (j < text.length) {
        if (text[j] === ']' && text[j + 1] === '(') {
          let urlStart = j + 2;
          if (text[urlStart] === '<') urlStart += 1;
          let urlEnd = urlStart;
          while (urlEnd < text.length && text[urlEnd] !== ')' && text[urlEnd] !== '>' && !/\s/.test(text[urlEnd])) {
            urlEnd += 1;
          }
          let p = urlEnd;
          if (text[p] === '>') p += 1;
          let title: string | undefined;
          if (/\s/.test(text[p] || '')) {
            while (p < text.length && /\s/.test(text[p])) p += 1;
            if (text[p] === '"') {
              const t0 = p + 1;
              const t1 = text.indexOf('"', t0);
              if (t1 > t0) {
                title = text.slice(t0, t1);
                p = t1 + 1;
              }
            }
          }
          if (text[p] === ')') {
            const url = text.slice(urlStart, urlEnd);
            if (url && !url.includes('](')) {
              const alt = text.slice(altStart, j);
              out += park(format(alt, url, title));
              i = p + 1;
              matched = true;
              break;
            }
          }
        }
        j += 1;
      }
      if (matched) continue;
    }
    out += text[i];
    i += 1;
  }
  return out;
}

function inlineFormat(text: string) {
  const slots: string[] = [];
  const park = (html: string) => {
    const i = slots.length;
    slots.push(html);
    return `\u0000${i}\u0000`;
  };

  let s = text;
  // 行内代码优先，避免内部符号被解析
  s = s.replace(/`([^`]+)`/g, (_m, code: string) => park(`<code>${code}</code>`));
  // 图片必须先于链接
  s = replaceMdImages(s, park, (alt, href, title) => formatImage(alt, href, title, false));
  // 链接
  s = s.replace(/\[([^\]]+)\]\(\s*<?([^)\s>]+)>?(?:\s+"([^"]*)")?\s*\)/g, (_m, label: string, href: string) =>
    park(formatLink(label, href))
  );
  // 粗体 / 斜体（支持 ** __ * _）
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, '$1<em>$2</em>');
  s = s.replace(/(^|[^_])_([^_]+)_(?!_)/g, '$1<em>$2</em>');
  s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  s = s.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => slots[Number(i)] ?? '');
  return s;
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
  return `<div class="sl-md-table-wrap"><table class="sl-md-table">${thead}${tbody}</table></div>`;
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
        const lang = codeLang.toLowerCase();
        if (lang === 'mermaid') {
          out.push(
            `<figure class="sl-md-diagram"><figcaption class="sl-md-diagram__cap">流程图</figcaption><div class="sl-mermaid" data-mermaid="${encodeURIComponent(body)}"></div></figure>`
          );
        } else {
          const langLabel = lang ? `<span class="sl-md-code-lang">${escapeHtml(lang)}</span>` : '';
          out.push(
            `<div class="sl-md-codeblock">${langLabel}<pre><code class="language-${escapeHtml(lang || 'text')}">${escapeHtml(body)}</code></pre></div>`
          );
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

    const taskMatch = line.match(/^- \[([ xX])\] (.*)$/);
    if (taskMatch) {
      flushTable();
      if (!listBuf || listBuf.type !== 'task') {
        flushList();
        listBuf = { type: 'task', items: [] };
      }
      const mark = taskMatch[1].toLowerCase() === 'x' ? 'x' : ' ';
      listBuf.items.push(`[${mark}] ${taskMatch[2]}`);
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

    if (line.startsWith('- ') || line.startsWith('* ')) {
      flushTable();
      if (!listBuf || listBuf.type !== 'ul') {
        flushList();
        listBuf = { type: 'ul', items: [] };
      }
      listBuf.items.push(line.slice(2));
      continue;
    }

    const headingMatch = line.match(/^(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      flushList();
      flushTable();
      flushBlockquote();
      const level = headingMatch[1].length;
      const title = headingMatch[2].trim();
      const id = title
        .toLowerCase()
        .replace(/[^\w\u4e00-\u9fff-]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 64);
      out.push(
        `<h${level} id="${escapeHtml(id)}" class="sl-md-h">${inlineFormat(escapeHtml(title))}</h${level}>`
      );
      continue;
    }

    if (line.trim() === '---' || line.trim() === '***') {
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
      const blockImg = matchBlockImage(line);
      if (blockImg) {
        out.push(formatImage(blockImg[1], blockImg[2], blockImg[3], true));
      } else {
        out.push(`<p>${inlineFormat(escapeHtml(line))}</p>`);
      }
    }
  }

  flushList();
  flushTable();
  flushBlockquote();
  if (inCode && codeBuf.length) {
    const body = codeBuf.join('\n');
    if (codeLang.toLowerCase() === 'mermaid') {
      out.push(
        `<figure class="sl-md-diagram"><div class="sl-mermaid" data-mermaid="${encodeURIComponent(body)}"></div></figure>`
      );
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
    mermaid.initialize({
      startOnLoad: false,
      theme: 'neutral',
      securityLevel: 'loose',
      /** 允许语法错误时画出错图，便于对照排查 */
      suppressErrorRendering: false,
      flowchart: { curve: 'basis', htmlLabels: true },
      themeVariables: {
        fontFamily: 'inherit',
        primaryColor: '#eff6ff',
        primaryTextColor: '#0f172a',
        primaryBorderColor: '#93c5fd',
        lineColor: '#64748b',
      },
    });

    let i = 0;
    const cleanup = (id: string) => {
      document.getElementById(id)?.remove();
      document.getElementById(`d${id}`)?.remove();
    };

    type RenderResult = { ok: true; svg: string } | { ok: false; errSvg: string };

    const renderOne = async (text: string): Promise<RenderResult> => {
      const id = `sl-mermaid-${Date.now()}-${i++}`;
      try {
        const { svg } = await mermaid.render(id, text);
        cleanup(id);
        return { ok: true, svg };
      } catch {
        const errHost =
          document.getElementById(id) || document.getElementById(`d${id}`);
        const errSvg = errHost?.innerHTML || '';
        cleanup(id);
        return { ok: false, errSvg };
      }
    };

    for (const el of [...nodes]) {
      if (!el.isConnected) continue;
      const raw = decodeURIComponent(el.getAttribute('data-mermaid') ?? '');
      const src = sanitizeMermaidSource(raw);

      let result = await renderOne(src);
      // 清洗稿失败时再用原文；原文成功则出图，否则保留报错图
      if (!result.ok && src !== raw) {
        const rawResult = await renderOne(raw);
        if (rawResult.ok) result = rawResult;
        else if (!result.errSvg && rawResult.errSvg) result = rawResult;
      }

      if (result.ok) el.innerHTML = result.svg;
      else if (result.errSvg) el.innerHTML = result.errSvg;
    }
  } catch {
    /* mermaid 未安装时保留占位 */
  }
}

function onClick(e: MouseEvent) {
  const t = e.target as HTMLElement | null;
  const a = t?.closest?.('a[data-wiki-link]') as HTMLAnchorElement | null;
  if (!a) return;
  const href = a.getAttribute('href');
  if (!href || !isInternalHref(href)) return;
  e.preventDefault();
  try {
    const path = href.startsWith('http') ? new URL(href).pathname + new URL(href).search : href;
    emit('navigate', path);
  } catch {
    emit('navigate', href);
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
  <article ref="root" class="sl-markdown" v-html="html" @click="onClick" />
</template>

<style scoped>
.sl-markdown {
  color: var(--sl-text-primary, #18181b);
  font-size: 15px;
  line-height: 1.75;
  letter-spacing: -0.01em;
}
.sl-markdown :deep(.sl-md-h) {
  font-weight: 650;
  letter-spacing: -0.02em;
  color: var(--sl-text-primary, #18181b);
  scroll-margin-top: 5rem;
}
.sl-markdown :deep(h1.sl-md-h) {
  font-size: 1.75rem;
  margin: 0 0 1rem;
  padding-bottom: 0.65rem;
  border-bottom: 1px solid var(--sl-border-subtle, #eef2f7);
  line-height: 1.3;
}
.sl-markdown :deep(h2.sl-md-h) {
  font-size: 1.35rem;
  margin: 2rem 0 0.75rem;
  line-height: 1.35;
}
.sl-markdown :deep(h3.sl-md-h) {
  font-size: 1.1rem;
  margin: 1.5rem 0 0.55rem;
}
.sl-markdown :deep(h4.sl-md-h) {
  font-size: 0.98rem;
  margin: 1.25rem 0 0.45rem;
  color: #334155;
}
.sl-markdown :deep(h5.sl-md-h) {
  font-size: 0.9rem;
  margin: 1.1rem 0 0.35rem;
  color: #475569;
}
.sl-markdown :deep(h6.sl-md-h) {
  font-size: 0.82rem;
  margin: 1rem 0 0.3rem;
  color: #64748b;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.sl-markdown :deep(p) {
  margin: 0 0 0.85rem;
  line-height: 1.75;
}
.sl-markdown :deep(ul),
.sl-markdown :deep(ol) {
  margin: 0 0 0.85rem;
  padding-left: 1.35rem;
}
.sl-markdown :deep(li) {
  margin-bottom: 0.3rem;
  line-height: 1.65;
}
.sl-markdown :deep(li::marker) {
  color: #94a3b8;
}
.sl-markdown :deep(blockquote) {
  margin: 0 0 1rem;
  padding: 0.75rem 1rem;
  border-left: 3px solid #93c5fd;
  background: linear-gradient(90deg, #f8fbff, #f8fafc);
  border-radius: 0 0.5rem 0.5rem 0;
  color: #475569;
}
.sl-markdown :deep(blockquote p:last-child) {
  margin-bottom: 0;
}
.sl-markdown :deep(hr) {
  border: none;
  height: 1px;
  background: linear-gradient(90deg, transparent, #e2e8f0 20%, #e2e8f0 80%, transparent);
  margin: 1.75rem 0;
}
.sl-markdown :deep(.sl-md-table-wrap) {
  overflow-x: auto;
  margin: 0 0 1rem;
  border-radius: 0.65rem;
  border: 1px solid var(--sl-border-subtle, #e8eef5);
}
.sl-markdown :deep(.sl-md-table) {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.875rem;
}
.sl-markdown :deep(.sl-md-table th),
.sl-markdown :deep(.sl-md-table td) {
  border-bottom: 1px solid var(--sl-border-subtle, #eef2f7);
  padding: 0.6rem 0.85rem;
  text-align: left;
  vertical-align: top;
}
.sl-markdown :deep(.sl-md-table th) {
  background: #f8fafc;
  font-weight: 600;
  color: #334155;
  white-space: nowrap;
}
.sl-markdown :deep(.sl-md-table tr:last-child td) {
  border-bottom: 0;
}
.sl-markdown :deep(.sl-md-table tbody tr:hover td) {
  background: #fafbfc;
}
.sl-markdown :deep(.sl-md-task) {
  list-style: none;
  padding-left: 0.25rem;
}
.sl-markdown :deep(.sl-md-task li) {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
}
.sl-markdown :deep(.sl-md-task-box) {
  width: 1rem;
  height: 1rem;
  border: 1px solid #cbd5e1;
  border-radius: 0.25rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.625rem;
  flex-shrink: 0;
  margin-top: 0.25rem;
  background: #fff;
}
.sl-markdown :deep(.sl-md-task li.is-done) {
  opacity: 0.72;
  text-decoration: line-through;
}
.sl-markdown :deep(.sl-md-diagram) {
  margin: 0 0 1.15rem;
  padding: 0;
  border: 1px solid #e8eef5;
  border-radius: 0.75rem;
  overflow: hidden;
  background: #fcfdff;
}
.sl-markdown :deep(.sl-md-diagram__cap) {
  margin: 0;
  padding: 0.4rem 0.85rem;
  font-size: 0.7rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #94a3b8;
  background: #f8fafc;
  border-bottom: 1px solid #eef2f7;
}
.sl-markdown :deep(.sl-mermaid) {
  margin: 0;
  padding: 1.1rem 1rem;
  overflow-x: auto;
  text-align: center;
}
.sl-markdown :deep(.sl-mermaid svg) {
  max-width: 100%;
  height: auto;
}
.sl-markdown :deep(.sl-md-codeblock) {
  position: relative;
  margin: 0 0 1rem;
  border-radius: 0.7rem;
  overflow: hidden;
  border: 1px solid #1e293b;
  background: #0f172a;
}
.sl-markdown :deep(.sl-md-code-lang) {
  display: block;
  padding: 0.35rem 0.85rem;
  font-size: 0.65rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #94a3b8;
  background: #111827;
  border-bottom: 1px solid #1e293b;
}
.sl-markdown :deep(code) {
  font-family: var(--sl-font-mono, ui-monospace, monospace);
  font-size: 0.88em;
  background: #f1f5f9;
  color: #0f172a;
  padding: 0.1em 0.4em;
  border-radius: 0.3rem;
}
.sl-markdown :deep(pre) {
  background: #0f172a;
  color: #cbd5e1;
  padding: 0.95rem 1rem;
  border-radius: 0;
  overflow: auto;
  margin: 0;
  font-family: var(--sl-font-mono, ui-monospace, monospace);
  font-size: 0.8125rem;
  line-height: 1.65;
}
.sl-markdown :deep(pre code) {
  background: none;
  padding: 0;
  color: inherit;
  font-size: inherit;
}
.sl-markdown :deep(a.sl-md-wiki-link) {
  color: #2563eb;
  text-decoration: none;
  border-bottom: 1px solid rgba(37, 99, 235, 0.28);
  transition: border-color 0.15s ease, color 0.15s ease;
}
.sl-markdown :deep(a.sl-md-wiki-link:hover) {
  color: #1d4ed8;
  border-bottom-color: #2563eb;
}
.sl-markdown :deep(a.sl-md-ext-link) {
  color: #2563eb;
  text-decoration: none;
}
.sl-markdown :deep(a.sl-md-ext-link:hover) {
  text-decoration: underline;
}
.sl-markdown :deep(.sl-md-ext-icon) {
  font-size: 0.7em;
  margin-left: 0.15em;
  opacity: 0.65;
}
.sl-markdown :deep(strong) {
  font-weight: 650;
  color: #0f172a;
}
.sl-markdown :deep(em) {
  font-style: italic;
  color: #334155;
}
.sl-markdown :deep(del) {
  text-decoration: line-through;
  color: #64748b;
}
.sl-markdown :deep(.sl-md-figure) {
  margin: 0 0 1.15rem;
  padding: 0;
  border: 1px solid #e8eef5;
  border-radius: 0.75rem;
  overflow: hidden;
  background: #fcfdff;
  display: block;
  max-width: 100%;
}
.sl-markdown :deep(.sl-md-img) {
  display: block;
  width: 100%;
  max-width: 100%;
  height: auto;
  margin: 0;
  vertical-align: middle;
}
.sl-markdown :deep(.sl-md-img-inline) {
  display: inline-block;
  max-width: min(100%, 20rem);
  max-height: 12rem;
  height: auto;
  vertical-align: middle;
  border-radius: 0.35rem;
  border: 1px solid #e8eef5;
}
</style>
