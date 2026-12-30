import { sanitizeExternalUrl } from './urlSanitizer';

function collapseInlineSpaces(text: string): string {
  return text.replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ');
}

function serializeChildren(node: Node, listDepth = 0): string {
  let out = '';
  node.childNodes.forEach((child) => {
    out += nodeToMarkdown(child, listDepth);
  });
  return out;
}

function nodeToMarkdown(node: Node, listDepth = 0): string {
  if (node.nodeType === 3) {
    return collapseInlineSpaces(node.textContent || '');
  }
  if (node.nodeType !== 1) return '';

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (tag === 'script' || tag === 'style' || tag === 'noscript') return '';
  if (tag === 'br') return '\n';
  if (tag === 'hr') return '\n\n---\n\n';

  if (/^h[1-6]$/.test(tag)) {
    const level = Number(tag[1]);
    const inner = serializeChildren(el, listDepth).trim();
    return inner ? `\n\n${'#'.repeat(level)} ${inner}\n\n` : '';
  }

  if (tag === 'strong' || tag === 'b') {
    const inner = serializeChildren(el, listDepth).trim();
    return inner ? `**${inner}**` : '';
  }

  if (tag === 'em' || tag === 'i') {
    const inner = serializeChildren(el, listDepth).trim();
    return inner ? `*${inner}*` : '';
  }

  if (tag === 'del' || tag === 's' || tag === 'strike') {
    const inner = serializeChildren(el, listDepth).trim();
    return inner ? `~~${inner}~~` : '';
  }

  if (tag === 'pre') {
    const codeEl = el.querySelector('code');
    const langMatch = (codeEl?.className || el.className || '').match(/language-([a-z0-9_-]+)/i);
    const lang = langMatch ? langMatch[1] : '';
    const rawCode = (codeEl ? codeEl.textContent : el.textContent) || '';
    return `\n\n\`\`\`${lang}\n${rawCode.replace(/\n$/, '')}\n\`\`\`\n\n`;
  }

  if (tag === 'code') {
    const text = (el.textContent || '').replace(/`/g, '');
    return text ? `\`${text}\`` : '';
  }

  if (tag === 'blockquote') {
    const inner = serializeChildren(el, listDepth).trim();
    if (!inner) return '';
    const quoted = inner
      .split('\n')
      .map((line) => `> ${line}`)
      .join('\n');
    return `\n\n${quoted}\n\n`;
  }

  if (tag === 'a') {
    const rawHref = el.getAttribute('href') || '';
    const safeHref = sanitizeExternalUrl(rawHref);
    const label = serializeChildren(el, listDepth).trim() || safeHref || '';
    if (!safeHref) return label;
    return `[${label}](${safeHref})`;
  }

  if (tag === 'ul' || tag === 'ol') {
    const ordered = tag === 'ol';
    const indent = '  '.repeat(listDepth);
    let idx = 1;
    const lines: string[] = [];
    el.childNodes.forEach((child) => {
      if (child.nodeType === 1 && (child as HTMLElement).tagName.toLowerCase() === 'li') {
        const prefix = ordered ? `${idx}. ` : '- ';
        idx += 1;
        let liText = '';
        child.childNodes.forEach((sub) => {
          if (
            sub.nodeType === 1 &&
            ['ul', 'ol'].includes((sub as HTMLElement).tagName.toLowerCase())
          ) {
            liText += '\n' + nodeToMarkdown(sub, listDepth + 1).replace(/^\n+|\n+$/g, '');
          } else {
            liText += nodeToMarkdown(sub, listDepth + 1);
          }
        });
        lines.push(`${indent}${prefix}${liText.trim()}`);
      }
    });
    const block = lines.join('\n');
    return listDepth === 0 ? `\n\n${block}\n\n` : block;
  }

  if (tag === 'table') {
    const rows = Array.from(el.querySelectorAll('tr'));
    if (rows.length === 0) return '';
    const matrix = rows.map((tr) =>
      Array.from(tr.querySelectorAll('th, td')).map((cell) =>
        collapseInlineSpaces(serializeChildren(cell, listDepth)).replace(/\|/g, '\\|').trim()
      )
    );
    const colCount = Math.max(...matrix.map((r) => r.length), 1);
    const padRow = (r: string[]) =>
      `| ${Array.from({ length: colCount }, (_, i) => r[i] || '').join(' | ')} |`;
    const header = padRow(matrix[0]);
    const sep = `| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`;
    const body = matrix.slice(1).map(padRow);
    return `\n\n${[header, sep, ...body].join('\n')}\n\n`;
  }

  if (tag === 'p' || tag === 'div' || tag === 'section' || tag === 'article') {
    const inner = serializeChildren(el, listDepth).trim();
    return inner ? `\n\n${inner}\n\n` : '';
  }

  return serializeChildren(el, listDepth);
}

export function htmlToMarkdown(html: string): string {
  if (!html || !html.trim()) return '';
  if (typeof DOMParser === 'undefined') {
    return html.replace(/<[^>]+>/g, '').trim();
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const raw = serializeChildren(doc.body, 0);
  return raw
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^[ \t]+$/gm, '')
    .trim();
}

export function stripMarkdownToSummary(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' [code] ')
    .replace(/^\s*\|[\s:|-]+\|\s*$/gm, ' ')
    .replace(/\|/g, ' ')
    .replace(/^\s*(?:[-*•]\s+)?\[([ xX])\]\s+/gm, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~`>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
