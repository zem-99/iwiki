/** Markdown ↔ HTML（编辑器所见即所得用，覆盖常用块/行内语法） */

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
    .replace(/</g, '&lt;');
}

function inlineMd(text: string): string {
  let s = escapeHtml(text);
  const slots: string[] = [];
  const park = (html: string) => {
    const i = slots.length;
    slots.push(html);
    return `\u0000${i}\u0000`;
  };
  s = s.replace(/`([^`]+)`/g, (_m, c: string) => park(`<code>${c}</code>`));
  s = s.replace(/!\[(.*?)\]\(([^)\s]+)\)/g, (_m, alt: string, href: string) =>
    park(`<img src="${escapeAttr(href)}" alt="${escapeAttr(alt)}" />`)
  );
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, label: string, href: string) =>
    park(`<a href="${escapeAttr(href)}">${label}</a>`)
  );
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, '$1<em>$2</em>');
  s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  s = s.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => slots[Number(i)] ?? '');
  return s;
}

/** Markdown → 可 contenteditable 的 HTML */
export function markdownToEditableHtml(src: string): string {
  if (!src.trim()) return '<p><br></p>';
  const lines = src.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let inCode = false;
  let codeLang = '';
  let codeBuf: string[] = [];
  let listType: 'ul' | 'ol' | null = null;
  let listItems: string[] = [];

  const flushList = () => {
    if (!listType) return;
    const tag = listType;
    out.push(
      `<${tag}>${listItems.map((t) => `<li>${inlineMd(t)}</li>`).join('')}</${tag}>`
    );
    listType = null;
    listItems = [];
  };

  for (const line of lines) {
    if (inCode) {
      if (line.startsWith('```')) {
        out.push(
          `<pre data-lang="${escapeAttr(codeLang)}"><code>${escapeHtml(codeBuf.join('\n'))}</code></pre>`
        );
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
      inCode = true;
      codeLang = line.slice(3).trim();
      continue;
    }

    const ol = line.match(/^\d+\.\s+(.*)$/);
    const ul = line.match(/^[-*]\s+(.*)$/);
    if (ol || ul) {
      const nextType = ol ? 'ol' : 'ul';
      const text = (ol ? ol[1] : ul![1]) as string;
      if (listType && listType !== nextType) flushList();
      listType = nextType;
      listItems.push(text);
      continue;
    }
    flushList();

    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      const lv = heading[1].length;
      out.push(`<h${lv}>${inlineMd(heading[2])}</h${lv}>`);
      continue;
    }
    if (/^---+$/.test(line.trim()) || /^\*\*\*+$/.test(line.trim())) {
      out.push('<hr>');
      continue;
    }
    if (line.startsWith('> ')) {
      out.push(`<blockquote><p>${inlineMd(line.slice(2))}</p></blockquote>`);
      continue;
    }
    const imgOnly = line.trim().match(/^!\[(.*)\]\(([^)\s]+)\)$/);
    if (imgOnly) {
      out.push(
        `<p><img src="${escapeAttr(imgOnly[2])}" alt="${escapeAttr(imgOnly[1])}"></p>`
      );
      continue;
    }
    if (!line.trim()) {
      out.push('<p><br></p>');
      continue;
    }
    out.push(`<p>${inlineMd(line)}</p>`);
  }
  flushList();
  if (inCode && codeBuf.length) {
    out.push(`<pre><code>${escapeHtml(codeBuf.join('\n'))}</code></pre>`);
  }
  return out.join('') || '<p><br></p>';
}

function textOf(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent || '';
  if (node.nodeType !== Node.ELEMENT_NODE) return '';
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (tag === 'br') return '\n';
  if (tag === 'img') {
    const alt = (el.getAttribute('alt') || 'image').replace(/[\[\]\(\)]/g, '');
    const src = el.getAttribute('src') || '';
    return src ? `![${alt}](${src})` : '';
  }
  if (tag === 'strong' || tag === 'b') return `**${inlineChildren(el)}**`;
  if (tag === 'em' || tag === 'i') return `*${inlineChildren(el)}*`;
  if (tag === 'code' && el.parentElement?.tagName.toLowerCase() !== 'pre') {
    return `\`${el.textContent || ''}\``;
  }
  if (tag === 'a') {
    const href = el.getAttribute('href') || '';
    return href ? `[${inlineChildren(el)}](${href})` : inlineChildren(el);
  }
  if (tag === 'del' || tag === 's') return `~~${inlineChildren(el)}~~`;
  return inlineChildren(el);
}

function inlineChildren(el: HTMLElement): string {
  let s = '';
  for (const child of Array.from(el.childNodes)) s += textOf(child);
  return s;
}

function blockToMd(el: HTMLElement): string {
  const tag = el.tagName.toLowerCase();
  if (tag === 'h1') return `# ${inlineChildren(el).trim()}\n\n`;
  if (tag === 'h2') return `## ${inlineChildren(el).trim()}\n\n`;
  if (tag === 'h3') return `### ${inlineChildren(el).trim()}\n\n`;
  if (tag === 'h4') return `#### ${inlineChildren(el).trim()}\n\n`;
  if (tag === 'h5') return `##### ${inlineChildren(el).trim()}\n\n`;
  if (tag === 'h6') return `###### ${inlineChildren(el).trim()}\n\n`;
  if (tag === 'p') {
    const t = inlineChildren(el).replace(/\n+/g, ' ').trim();
    return t ? `${t}\n\n` : '';
  }
  if (tag === 'blockquote') {
    const inner = Array.from(el.children)
      .map((c) => blockToMd(c as HTMLElement).trim())
      .filter(Boolean)
      .join('\n');
    return `${inner
      .split('\n')
      .map((l) => `> ${l}`)
      .join('\n')}\n\n`;
  }
  if (tag === 'ul') {
    return (
      Array.from(el.children)
        .filter((c) => (c as HTMLElement).tagName.toLowerCase() === 'li')
        .map((li) => `- ${inlineChildren(li as HTMLElement).trim()}`)
        .join('\n') + '\n\n'
    );
  }
  if (tag === 'ol') {
    return (
      Array.from(el.children)
        .filter((c) => (c as HTMLElement).tagName.toLowerCase() === 'li')
        .map((li, i) => `${i + 1}. ${inlineChildren(li as HTMLElement).trim()}`)
        .join('\n') + '\n\n'
    );
  }
  if (tag === 'pre') {
    const code = el.querySelector('code');
    const lang = el.getAttribute('data-lang') || '';
    const body = (code?.textContent ?? el.textContent ?? '').replace(/\n$/, '');
    return `\`\`\`${lang}\n${body}\n\`\`\`\n\n`;
  }
  if (tag === 'hr') return '---\n\n';
  if (tag === 'div' || tag === 'section' || tag === 'article') {
    return Array.from(el.childNodes)
      .map((n) => {
        if (n.nodeType === Node.ELEMENT_NODE) return blockToMd(n as HTMLElement);
        if (n.nodeType === Node.TEXT_NODE && n.textContent?.trim()) {
          return `${n.textContent.trim()}\n\n`;
        }
        return '';
      })
      .join('');
  }
  if (tag === 'table') {
    const rows = Array.from(el.querySelectorAll('tr'));
    if (!rows.length) return '';
    const cells = (tr: Element) =>
      Array.from(tr.querySelectorAll('th,td')).map((c) => (c.textContent || '').trim());
    const head = cells(rows[0]);
    const lines = [
      `| ${head.join(' | ')} |`,
      `| ${head.map(() => '---').join(' | ')} |`,
      ...rows.slice(1).map((r) => `| ${cells(r).join(' | ')} |`),
    ];
    return `${lines.join('\n')}\n\n`;
  }
  // 裸 img
  if (tag === 'img') {
    return `${textOf(el)}\n\n`;
  }
  const t = inlineChildren(el).trim();
  return t ? `${t}\n\n` : '';
}

/** contenteditable 根节点 HTML → Markdown */
export function editableHtmlToMarkdown(root: HTMLElement): string {
  let md = '';
  for (const child of Array.from(root.childNodes)) {
    if (child.nodeType === Node.ELEMENT_NODE) {
      md += blockToMd(child as HTMLElement);
    } else if (child.nodeType === Node.TEXT_NODE) {
      const t = (child.textContent || '').trim();
      if (t) md += `${t}\n\n`;
    }
  }
  return md.replace(/\n{3,}/g, '\n\n').trim() + (md.trim() ? '\n' : '');
}
