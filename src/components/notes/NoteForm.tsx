import React, { useState, useEffect, useRef } from 'react';
import { Pin, AlertCircle } from 'lucide-react';
import type { Note } from '../../types';
import { htmlToMarkdown } from '../../utils/htmlToMarkdown';
import RichMarkdownRenderer from './RichMarkdownRenderer';

interface NoteFormProps {
  initial?: Partial<Note>;
  onSubmit: (data: Omit<Note, 'id' | 'createdAt' | 'updatedAt'>) => void | Promise<void>;
  onCancel: () => void;
}

const CATEGORY_PRESETS = [
  'General',
  'Personal',
  'Work',
  'Study',
  'Projects & Ideas',
  'Technical & DSA',
  'System Design',
  'Career & Interview',
  'Placement Prep',
  'English & Speaking',
  'Personal Reflection',
];

export default function NoteForm({ initial = {}, onSubmit, onCancel }: NoteFormProps) {
  const [title, setTitle] = useState(initial.title ?? '');
  const [content, setContent] = useState(initial.content ?? '');
  const [category, setCategory] = useState(initial.category ?? 'General');
  const [customCategory, setCustomCategory] = useState('');
  const [isPinned, setIsPinned] = useState(initial.isPinned ?? false);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const submitLockRef = useRef(false);
  const [editorMode, setEditorMode] = useState<'edit' | 'preview' | 'split'>('edit');
  const [plainPaste, setPlainPaste] = useState(false);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const availableCategories =
    initial.category && !CATEGORY_PRESETS.includes(initial.category)
      ? [initial.category, ...CATEGORY_PRESETS]
      : CATEGORY_PRESETS;

  const handleSmartPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (plainPaste) return;
    const html = e.clipboardData?.getData('text/html');
    if (!html || !html.trim()) return;

    const md = htmlToMarkdown(html);
    if (!md) return;

    e.preventDefault();
    const ta = e.currentTarget;
    const start = ta.selectionStart ?? content.length;
    const end = ta.selectionEnd ?? content.length;
    const next = `${content.slice(0, start)}${md}${content.slice(end)}`;
    setContent(next);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        const cursor = start + md.length;
        textareaRef.current.selectionStart = cursor;
        textareaRef.current.selectionEnd = cursor;
      }
    });
  };

  useEffect(() => {
    const focusTitle = () => titleInputRef.current?.focus();
    const rafId = requestAnimationFrame(focusTitle);
    const timerId = window.setTimeout(focusTitle, 40);
    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || isSaving) return;
    if (!title.trim()) {
      setError('Title is required');
      return;
    }

    const finalCategory =
      category === 'Custom…'
        ? customCategory.trim() || undefined
        : category.trim() || undefined;

    setError('');
    submitLockRef.current = true;
    setIsSaving(true);
    try {
      await onSubmit({
        title: title.trim(),
        content: content.trim(),
        category: finalCategory,
        isPinned,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save note right now.');
    } finally {
      submitLockRef.current = false;
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      {error && (
        <div role="alert" className="alert alert-error">
          <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{error}</span>
        </div>
      )}

      <div>
        <label htmlFor="note-title">Note Title *</label>
        <input
          ref={titleInputRef}
          id="note-title"
          className="input"
          placeholder="e.g. Weekend checklist, meeting takeaways, or ideas"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          aria-invalid={Boolean(error) && !title.trim()}
          autoFocus
          data-autofocus
        />
      </div>

      <div className="form-grid-2">
        <div>
          <label htmlFor="note-category">Category</label>
          <select
            id="note-category"
            className="input select"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              if (e.target.value !== 'Custom…') setCustomCategory('');
            }}
          >
            {availableCategories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
            <option value="Custom…">Custom Category…</option>
          </select>
        </div>

        {category === 'Custom…' && (
          <div>
            <label htmlFor="note-custom-cat">Custom Category Name</label>
            <input
              id="note-custom-cat"
              className="input"
              placeholder="e.g. Cloud Architecture"
              value={customCategory}
              onChange={(e) => setCustomCategory(e.target.value)}
            />
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', marginTop: 'var(--space-5)' }}>
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 'var(--space-2)',
              cursor: 'pointer',
              fontSize: 'var(--text-sm)',
              color: isPinned ? 'var(--accent)' : 'var(--text-secondary)',
              fontWeight: isPinned ? 600 : 500,
              marginBottom: 0,
            }}
          >
            <input
              type="checkbox"
              checked={isPinned}
              onChange={(e) => setIsPinned(e.target.checked)}
              className="sr-only"
            />
            <div
              style={{
                width: 20,
                height: 20,
                borderRadius: 'var(--radius-xs)',
                border: `1.5px solid ${isPinned ? 'var(--accent)' : 'var(--border-strong)'}`,
                background: isPinned ? 'var(--accent-soft)' : 'transparent',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Pin size={12} color={isPinned ? 'var(--accent)' : 'var(--text-muted)'} />
            </div>
            <span>Pin note to top</span>
          </label>
        </div>
      </div>

      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '6px' }}>
          <label htmlFor="note-content" style={{ margin: 0 }}>Note Content</label>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setPlainPaste((p) => !p)}
              className="btn btn-secondary btn-xs"
              title="Toggle Smart HTML-to-Markdown paste (or use Ctrl+Shift+V for plain paste)"
              style={{
                fontSize: '0.7rem',
                color: !plainPaste ? 'var(--accent)' : 'var(--text-muted)',
                borderColor: !plainPaste ? 'var(--accent-border)' : undefined,
              }}
            >
              {plainPaste ? 'Plain Paste' : 'Smart Paste'}
            </button>
            {(['edit', 'preview', 'split'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setEditorMode(m)}
                className={`btn btn-xs ${editorMode === m ? 'btn-primary' : 'btn-secondary'}`}
                style={{ fontSize: '0.7rem', textTransform: 'capitalize' }}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: editorMode === 'split' ? '1fr 1fr' : '1fr',
            gap: '0.75rem',
          }}
        >
          {(editorMode === 'edit' || editorMode === 'split') && (
            <textarea
              ref={textareaRef}
              id="note-content"
              className="input"
              style={{ resize: 'vertical', minHeight: '200px', fontFamily: 'inherit', lineHeight: 1.5 }}
              placeholder="Write Markdown or paste formatted text/URLs from anywhere…"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              onPaste={handleSmartPaste}
            />
          )}
          {(editorMode === 'preview' || editorMode === 'split') && (
            <div
              style={{
                minHeight: '200px',
                maxHeight: '340px',
                overflowY: 'auto',
                padding: '0.85rem 1rem',
                borderRadius: 'var(--radius-md)',
                background: 'var(--bg-surface-2, var(--bg-surface))',
                border: '1px solid var(--border)',
              }}
            >
              <RichMarkdownRenderer content={content} />
            </div>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
        <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={isSaving}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={isSaving}>
          {isSaving ? 'Saving…' : initial.id ? 'Save Note' : 'Create Note'}
        </button>
      </div>
    </form>
  );
}
