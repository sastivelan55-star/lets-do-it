import React, { useState, useEffect, useRef } from 'react';
import { FolderOpen, Lock, Paperclip, Pin, AlertCircle, Tag, X, Mic, Square } from 'lucide-react';
import type { Note, NoteAttachmentMeta, UserUpload } from '../../types';
import type { NoteFolder } from '../../types/notesOrganization';
import { deduplicateTagsCaseInsensitive, normalizeTagName } from '../../utils/noteOrganization';
import { htmlToMarkdown } from '../../utils/htmlToMarkdown';
import { SAFE_UPLOAD_ACCEPT, formatFileSize } from '../../services/uploadService';
import {
  cleanupDetachedNoteAttachment,
  storeLocalAttachmentBlob,
} from '../../services/noteMediaStorage';
import VoiceRecorderControl from './media/VoiceRecorderControl';
import RichMarkdownRenderer from './RichMarkdownRenderer';

interface NoteFormProps {
  initial?: Partial<Note>;
  vaultUploads?: UserUpload[];
  folders?: NoteFolder[];
  availableTags?: string[];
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

type SpeechResultEvent = Event & { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> };
type SpeechErrorEvent = Event & { error: string };
interface SpeechRecognizer extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type SpeechWindow = Window & { SpeechRecognition?: new () => SpeechRecognizer; webkitSpeechRecognition?: new () => SpeechRecognizer };

export default function NoteForm({
  initial = {},
  vaultUploads = [],
  folders = [],
  onSubmit,
  onCancel,
}: NoteFormProps) {
  const [title, setTitle] = useState(initial.title ?? '');
  const [content, setContent] = useState(initial.content ?? '');
  const [category, setCategory] = useState(initial.category ?? 'General');
  const [customCategory, setCustomCategory] = useState('');
  const [folderId, setFolderId] = useState<string>(initial.folderId ?? '');
  const [tags, setTags] = useState<string[]>(Array.isArray(initial.tags) ? initial.tags : []);
  const [tagDraft, setTagDraft] = useState('');
  const [isPinned, setIsPinned] = useState(initial.isPinned ?? false);
  const [isPrivate, setIsPrivate] = useState(initial.isPrivate ?? false);
  const [attachments, setAttachments] = useState<NoteAttachmentMeta[]>(
    Array.isArray(initial.attachments) ? initial.attachments : []
  );
  const [showVaultPicker, setShowVaultPicker] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const submitLockRef = useRef(false);
  const [editorMode, setEditorMode] = useState<'edit' | 'preview' | 'split'>('edit');
  const [plainPaste, setPlainPaste] = useState(false);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const recognitionRef = useRef<SpeechRecognizer | null>(null);
  const [dictating, setDictating] = useState(false);
  const [dictationLanguage, setDictationLanguage] = useState('en-IN');
  const [dictationError, setDictationError] = useState('');

  useEffect(() => () => {
    const recognition = recognitionRef.current;
    if (recognition) {
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      recognition.abort();
    }
  }, []);

  const startDictation = () => {
    if (recognitionRef.current) return;
    const speechWindow = window as SpeechWindow;
    const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      setDictationError('Speech-to-text is unavailable in this browser. Try Chrome or Edge.');
      return;
    }
    setDictationError('');
    const recognition = new Recognition();
    recognitionRef.current = recognition;
    recognition.lang = dictationLanguage;
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      let text = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) text += event.results[i][0].transcript;
      }
      const transcript = text.trim();
      if (transcript) setContent((previous) => previous + (previous && !/\s$/.test(previous) ? ' ' : '') + transcript);
    };
    recognition.onerror = (event) => {
      if (event.error === 'aborted') return;
      setDictationError(event.error === 'not-allowed' || event.error === 'service-not-allowed'
        ? 'Microphone or speech recognition permission was denied. Check browser and device permissions.'
        : event.error === 'no-speech' ? 'No speech detected. Try again.'
        : event.error === 'network' ? 'Speech recognition needs a network connection. Try again.'
        : 'Speech recognition stopped. Check your microphone and try again.');
    };
    recognition.onend = () => { recognitionRef.current = null; setDictating(false); };
    try {
      recognition.start();
      setDictating(true);
      setEditorMode('edit');
    } catch {
      recognitionRef.current = null;
      setDictationError('Could not start speech recognition. Please try again.');
    }
  };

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

  const handleLocalFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setAttaching(true);
    setError('');
    try {
      const next: NoteAttachmentMeta[] = [];
      for (const file of Array.from(files)) {
        const stored = await storeLocalAttachmentBlob(file, {
          name: file.name,
          mimeType: file.type,
        });
        next.push({
          id: `att_${crypto.randomUUID()}`,
          name: file.name,
          type: stored.mimeType,
          size: stored.size,
          source: 'local',
          localKey: stored.localKey,
        });
      }
      setAttachments((prev) => [...prev, ...next]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to attach selected file.');
    } finally {
      setAttaching(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveVoiceRecording = async (blob: Blob, durationSec: number) => {
    setAttaching(true);
    setError('');
    try {
      const ext = blob.type.includes('ogg') ? 'ogg' : blob.type.includes('mp4') ? 'm4a' : 'webm';
      const fileName = `Voice Note ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.${ext}`;
      const stored = await storeLocalAttachmentBlob(blob, {
        name: fileName,
        mimeType: blob.type || 'audio/webm',
      });
      setAttachments((prev) => [
        ...prev,
        {
          id: `voice_${crypto.randomUUID()}`,
          name: fileName,
          type: stored.mimeType,
          size: stored.size,
          source: 'local',
          localKey: stored.localKey,
          durationSec,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save recorded audio.');
    } finally {
      setAttaching(false);
    }
  };

  const handleLinkVaultFile = (upload: UserUpload) => {
    if (attachments.some((a) => a.vaultId === upload.id || (a.filePath && a.filePath === upload.filePath))) {
      setShowVaultPicker(false);
      return;
    }
    setAttachments((prev) => [
      ...prev,
      {
        id: `vault_${upload.id}`,
        name: upload.fileName,
        type: upload.mimeType,
        size: upload.fileSize,
        source: 'vault',
        vaultId: upload.id,
        filePath: upload.filePath,
      },
    ]);
    setShowVaultPicker(false);
  };

  const handleRemoveAttachment = async (att: NoteAttachmentMeta) => {
    setAttachments((prev) => prev.filter((item) => (item.id || item.name) !== (att.id || att.name)));
    // Only delete unlinked local-only blobs if not previously saved on initial note;
    // never delete shared Vault files.
    const existedInInitial = initial.attachments?.some((orig) => orig.localKey && orig.localKey === att.localKey);
    if (!existedInInitial) {
      await cleanupDetachedNoteAttachment(att);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || isSaving) return;
    if (!title.trim() && attachments.length === 0) {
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
        title: title.trim() || 'Untitled note',
        content: content.trim(),
        category: finalCategory,
        folderId: folderId || undefined,
        tags: tags.length > 0 ? tags : undefined,
        isPinned,
        isFavourite: initial.isFavourite,
        isPrivate,
        isHiddenPreview: initial.isHiddenPreview,
        isLocked: initial.isLocked,
        appearance: initial.appearance,
        attachments: attachments.length > 0 ? attachments : undefined,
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

          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 'var(--space-2)',
              cursor: 'pointer',
              fontSize: 'var(--text-sm)',
              color: isPrivate ? 'var(--accent)' : 'var(--text-secondary)',
              fontWeight: isPrivate ? 600 : 500,
              marginBottom: 0,
              marginLeft: '1rem',
            }}
          >
            <input
              type="checkbox"
              checked={isPrivate}
              onChange={(e) => setIsPrivate(e.target.checked)}
              className="sr-only"
            />
            <Lock size={13} color={isPrivate ? 'var(--accent)' : 'var(--text-muted)'} />
            <span>Private</span>
          </label>
        </div>
      </div>

      {/* Optional Folder & Tags Row */}
      <div className="form-grid-2">
        {folders.length > 0 && (
          <div>
            <label htmlFor="note-folder">Folder</label>
            <select
              id="note-folder"
              className="input select"
              value={folderId}
              onChange={(e) => setFolderId(e.target.value)}
            >
              <option value="">No folder</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}{f.isPrivate ? ' 🔒' : ''}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label htmlFor="note-tag-input">Tags</label>
          <div style={{ display: 'flex', gap: '0.4rem' }}>
            <input
              id="note-tag-input"
              type="text"
              className="input"
              placeholder="Add tag (e.g. important, தமிழ்)"
              value={tagDraft}
              onChange={(e) => setTagDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && tagDraft.trim()) {
                  e.preventDefault();
                  const clean = normalizeTagName(tagDraft);
                  if (clean) setTags((prev) => deduplicateTagsCaseInsensitive([...prev, clean]));
                  setTagDraft('');
                }
              }}
            />
            <button
              type="button"
              className="btn btn-secondary btn-xs"
              onClick={() => {
                const clean = normalizeTagName(tagDraft);
                if (clean) setTags((prev) => deduplicateTagsCaseInsensitive([...prev, clean]));
                setTagDraft('');
              }}
            >
              <Tag size={12} /> Add
            </button>
          </div>
          {tags.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.4rem' }}>
              {tags.map((t) => (
                <span key={t} className="note-preview-chip">
                  #{t}
                  <button
                    type="button"
                    aria-label={`Remove tag ${t}`}
                    onClick={() => setTags((prev) => prev.filter((x) => x !== t))}
                    style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'inherit', display: 'inline-flex' }}
                  >
                    <X size={10} />
                  </button>
                </span>
              ))}
            </div>
          )}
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

      {/* Minimal additive attachments & voice note controls */}
      <div className="note-form-attachments">
        <div className="note-form-attachments-bar">
          <label htmlFor="dictation-language" style={{ margin: 0 }}>Dictation language</label>
          <select id="dictation-language" value={dictationLanguage} disabled={dictating} onChange={(e) => setDictationLanguage(e.target.value)} className="input" style={{ width: 'auto', minHeight: 32 }}>
            <option value="en-IN">English (India)</option>
            <option value="ta-IN">தமிழ் (India)</option>
          </select>
          <button type="button" className={`btn btn-xs ${dictating ? 'btn-primary' : 'btn-secondary'}`} onClick={() => dictating ? recognitionRef.current?.stop() : startDictation()} aria-pressed={dictating}>
            {dictating ? <Square size={12} /> : <Mic size={12} />} {dictating ? 'Stop dictation' : 'Dictate text'}
          </button>
          <span aria-live="polite">{dictating ? 'Listening…' : 'Speech may be processed by your browser provider.'}</span>
        </div>
        {dictationError && <p role="alert" style={{ color: 'var(--error, #fb7185)', fontSize: '0.8rem' }}>{dictationError}</p>}
        <div className="note-form-attachments-bar">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={SAFE_UPLOAD_ACCEPT}
            style={{ display: 'none' }}
            onChange={(e) => void handleLocalFilesSelected(e.target.files)}
          />
          <button
            type="button"
            className="btn btn-secondary btn-xs"
            disabled={attaching}
            onClick={() => fileInputRef.current?.click()}
          >
            <Paperclip size={12} aria-hidden="true" />
            <span>{attaching ? 'Attaching…' : 'Attach Files'}</span>
          </button>

          {vaultUploads.length > 0 && (
            <button
              type="button"
              className="btn btn-secondary btn-xs"
              onClick={() => setShowVaultPicker((v) => !v)}
            >
              <FolderOpen size={12} aria-hidden="true" />
              <span>Link from Vault</span>
            </button>
          )}

          <VoiceRecorderControl onSaveRecording={handleSaveVoiceRecording} />
        </div>

        {showVaultPicker && vaultUploads.length > 0 && (
          <div className="note-form-vault-picker">
            {vaultUploads.slice(0, 12).map((u) => (
              <button
                key={u.id}
                type="button"
                className="note-form-vault-item"
                onClick={() => handleLinkVaultFile(u)}
              >
                <span className="note-preview-link-domain">{u.fileName}</span>
                <span className="note-preview-more">{formatFileSize(u.fileSize)}</span>
              </button>
            ))}
          </div>
        )}

        {attachments.length > 0 && (
          <div className="note-form-attachment-chips">
            {attachments.map((att, idx) => (
              <span key={att.id || `${att.name}-${idx}`} className="note-preview-chip">
                <span className="note-preview-link-domain">{att.name}</span>
                {att.size ? <span className="note-preview-more">({formatFileSize(att.size)})</span> : null}
                <button
                  type="button"
                  aria-label={`Remove attachment ${att.name}`}
                  onClick={() => void handleRemoveAttachment(att)}
                  style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'inherit', display: 'inline-flex' }}
                >
                  <X size={11} />
                </button>
              </span>
            ))}
          </div>
        )}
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
