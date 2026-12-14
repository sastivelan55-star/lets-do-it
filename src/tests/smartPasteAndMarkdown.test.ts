import { describe, it, expect } from 'vitest';
import { htmlToMarkdown, stripMarkdownToSummary } from '../utils/htmlToMarkdown';

describe('Smart Paste HTML-to-Markdown & Summary', () => {
  it('strips Markdown syntax cleanly for card summaries', () => {
    const md = '# Heading\n\n- **Bold** item with [Docs](https://example.com)\n\n```ts\nconst x = 1;\n```';
    const summary = stripMarkdownToSummary(md);
    expect(summary).toContain('Heading');
    expect(summary).toContain('Bold item with Docs');
    expect(summary).toContain('[code]');
    expect(summary).not.toContain('#');
    expect(summary).not.toContain('**');
  });

  it('provides clean text fallback in non-DOM environments', () => {
    const out = htmlToMarkdown('<h1>Hello</h1><p>World</p>');
    expect(out).toContain('Hello');
    expect(out).toContain('World');
  });
});
