import React, { useState } from 'react';
import { Check, Copy, ExternalLink, Globe } from 'lucide-react';
import { sanitizeExternalUrl } from '../../utils/urlSanitizer';

function CopyCodeButton({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard failures
    }
  };
  return (
    <button
      type="button"
      onClick={handleCopy}
      className="btn btn-secondary btn-xs"
      style={{ fontSize: '0.68rem', padding: '2px 8px' }}
    >
      {copied ? <Check size={11} /> : <Copy size={11} />}
      <span>{copied ? 'Copied' : 'Copy Code'}</span>
    </button>
  );
}

function renderInlineTokens(text: string): React.ReactNode[] {
  const tokenRegex =
    /(\[[^\]]+\]\([^)]+\)|`[^`]+`|\*\*[^*]+\*\*|~~[^~]+~~|\*[^*]+\*|https?:\/\/[^\s<>)"]+)/g;
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('[')) {
      const m = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      if (m) {
        const safe = sanitizeExternalUrl(m[2]);
        nodes.push(
          safe ? (
            <a
              key={key++}
              href={safe}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              style={{ color: '#38bdf8', textDecoration: 'underline', textUnderlineOffset: '2px' }}
            >
              {m[1]}
            </a>
          ) : (
            m[1]
          )
        );
      } else {
        nodes.push(token);
      }
    } else if (token.startsWith('`')) {
      nodes.push(
        <code
          key={key++}
          style={{
            fontFamily: 'JetBrains Mono, monospace',
            fontSize: '0.82em',
            padding: '1px 5px',
            borderRadius: '5px',
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
          }}
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('**')) {
      nodes.push(<strong key={key++}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('~~')) {
      nodes.push(<del key={key++}>{token.slice(2, -2)}</del>);
    } else if (token.startsWith('*')) {
      nodes.push(<em key={key++}>{token.slice(1, -1)}</em>);
    } else if (token.startsWith('http://') || token.startsWith('https://')) {
      const safe = sanitizeExternalUrl(token);
      nodes.push(
        safe ? (
          <a
            key={key++}
            href={safe}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            style={{ color: '#38bdf8', textDecoration: 'underline', wordBreak: 'break-all' }}
          >
            {token}
          </a>
        ) : (
          token
        )
      );
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

export default function RichMarkdownRenderer({ content }: { content: string }) {
  if (!content.trim()) {
    return <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>(Empty content)</span>;
  }

  const lines = content.split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced Code Block
    if (line.trim().startsWith('```')) {
      const lang = line.trim().slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing ```
      const codeStr = codeLines.join('\n');
      blocks.push(
        <div
          key={`code-${i}`}
          style={{
            borderRadius: '10px',
            border: '1px solid var(--border)',
            background: 'var(--bg-card)',
            overflow: 'hidden',
            margin: '8px 0',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '6px 10px',
              borderBottom: '1px solid var(--border)',
              fontSize: '0.7rem',
              color: 'var(--text-muted)',
            }}
          >
            <span>{lang || 'code'}</span>
            <CopyCodeButton code={codeStr} />
          </div>
          <pre style={{ margin: 0, padding: '10px 12px', overflowX: 'auto', fontSize: '0.8rem', fontFamily: 'JetBrains Mono, monospace' }}>
            <code>{codeStr}</code>
          </pre>
        </div>
      );
      continue;
    }

    // Markdown Table
    if (
      line.trim().startsWith('|') &&
      i + 1 < lines.length &&
      /^\s*\|[\s:-]+\|/.test(lines[i + 1])
    ) {
      const parseRow = (r: string) =>
        r
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const headers = parseRow(line);
      i += 2; // skip header + separator
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        bodyRows.push(parseRow(lines[i]));
        i++;
      }
      blocks.push(
        <div key={`tbl-${i}`} style={{ overflowX: 'auto', margin: '8px 0' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
            <thead>
              <tr>
                {headers.map((h, idx) => (
                  <th
                    key={idx}
                    style={{
                      textAlign: 'left',
                      padding: '6px 10px',
                      border: '1px solid var(--border)',
                      background: 'var(--bg-card)',
                      fontWeight: 700,
                    }}
                  >
                    {renderInlineTokens(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {bodyRows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {headers.map((_, cIdx) => (
                    <td
                      key={cIdx}
                      style={{
                        padding: '6px 10px',
                        border: '1px solid var(--border)',
                      }}
                    >
                      {renderInlineTokens(row[cIdx] || '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Heading h1-h6
    const hMatch = /^(#{1,6})\s+(.+)$/.exec(line.trim());
    if (hMatch) {
      const level = hMatch[1].length;
      const size = ['1.35rem', '1.18rem', '1.05rem', '0.95rem', '0.88rem', '0.84rem'][level - 1];
      blocks.push(
        <div key={`h-${i}`} style={{ fontSize: size, fontWeight: 700, margin: '10px 0 4px', color: 'var(--text-primary)' }}>
          {renderInlineTokens(hMatch[2])}
        </div>
      );
      i++;
      continue;
    }

    // Blockquote
    if (line.trim().startsWith('> ')) {
      blocks.push(
        <blockquote
          key={`bq-${i}`}
          style={{
            margin: '6px 0',
            padding: '6px 12px',
            borderLeft: '3px solid var(--accent)',
            background: 'var(--accent-soft)',
            borderRadius: '0 8px 8px 0',
            color: 'var(--text-secondary)',
          }}
        >
          {renderInlineTokens(line.trim().slice(2))}
        </blockquote>
      );
      i++;
      continue;
    }

    // Bullet / Numbered List
    const listMatch = /^(\s*)(-|\*|\d+\.)\s+(.+)$/.exec(line);
    if (listMatch) {
      const indentPx = Math.min(48, listMatch[1].length * 8);
      const isOrdered = /^\d+\./.test(listMatch[2]);
      blocks.push(
        <div
          key={`li-${i}`}
          style={{
            display: 'flex',
            gap: '8px',
            paddingLeft: `${indentPx + 4}px`,
            margin: '2px 0',
          }}
        >
          <span style={{ color: 'var(--accent)', fontWeight: 700, flexShrink: 0 }}>
            {isOrdered ? listMatch[2] : '•'}
          </span>
          <span>{renderInlineTokens(listMatch[3])}</span>
        </div>
      );
      i++;
      continue;
    }

    // Standalone URL Bookmark Chip
    const trimmed = line.trim();
    if (/^https?:\/\/\S+$/.test(trimmed)) {
      const safe = sanitizeExternalUrl(trimmed);
      if (safe) {
        let host = safe;
        try {
          host = new URL(safe).hostname;
        } catch {
          // keep full url
        }
        blocks.push(
          <a
            key={`url-${i}`}
            href={safe}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '6px 12px',
              margin: '6px 0',
              borderRadius: '999px',
              background: 'var(--bg-card)',
              border: '1px solid var(--accent-border)',
              color: '#38bdf8',
              fontSize: '0.78rem',
              fontWeight: 600,
              textDecoration: 'none',
              maxWidth: '100%',
            }}
          >
            <Globe size={13} style={{ flexShrink: 0 }} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {host}
            </span>
            <ExternalLink size={12} style={{ flexShrink: 0, opacity: 0.75 }} />
          </a>
        );
        i++;
        continue;
      }
    }

    // Empty line -> spacing
    if (!trimmed) {
      blocks.push(<div key={`sp-${i}`} style={{ height: '6px' }} />);
      i++;
      continue;
    }

    // Standard Paragraph
    blocks.push(
      <p key={`p-${i}`} style={{ margin: '3px 0', color: 'var(--text-primary)' }}>
        {renderInlineTokens(line)}
      </p>
    );
    i++;
  }

  return <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '0.88rem', lineHeight: 1.6 }}>{blocks}</div>;
}
