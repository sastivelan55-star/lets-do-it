import { useState } from 'react';
import { CopyPlus, LayoutTemplate, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { NoteTemplate } from '../../../types/notesOrganization';
import { BUILTIN_NOTE_TEMPLATES } from '../../../utils/noteTemplates';

interface NoteTemplateModalProps {
  isOpen: boolean;
  customTemplates: NoteTemplate[];
  onUseTemplate: (template: NoteTemplate) => void;
  onSaveCustomTemplate: (tpl: NoteTemplate) => void;
  onDeleteCustomTemplate: (id: string) => void;
  onClose: () => void;
}

export default function NoteTemplateModal({
  isOpen,
  customTemplates,
  onUseTemplate,
  onSaveCustomTemplate,
  onDeleteCustomTemplate,
  onClose,
}: NoteTemplateModalProps) {
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [tplName, setTplName] = useState('');
  const [tplTitle, setTplTitle] = useState('');
  const [tplCategory, setTplCategory] = useState('General');
  const [tplContent, setTplContent] = useState('');
  const [previewTpl, setPreviewTpl] = useState<NoteTemplate | null>(null);

  if (!isOpen) return null;

  const allTemplates = [...BUILTIN_NOTE_TEMPLATES, ...customTemplates];

  const handleSave = () => {
    const cleanName = tplName.trim();
    if (!cleanName) return;
    const now = new Date().toISOString();
    onSaveCustomTemplate({
      id: editingId || `tpl_${crypto.randomUUID()}`,
      name: cleanName,
      title: tplTitle.trim(),
      category: tplCategory.trim() || 'General',
      content: tplContent,
      isBuiltIn: false,
      createdAt: now,
      updatedAt: now,
    });
    setCreating(false);
    setEditingId(null);
    setTplName('');
    setTplTitle('');
    setTplContent('');
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Note Templates" onClick={onClose}>
      <div className="notes-customizer-modal" style={{ maxWidth: 620 }} onClick={(e) => e.stopPropagation()}>
        <div className="notes-drawer-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <LayoutTemplate size={16} color="var(--accent)" aria-hidden="true" />
            <h2 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700 }}>Note Templates</h2>
          </div>
          <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
            <button
              type="button"
              className="btn btn-secondary btn-xs"
              onClick={() => {
                setCreating((v) => !v);
                setEditingId(null);
              }}
            >
              <Plus size={12} /> Custom Template
            </button>
            <button type="button" className="btn btn-ghost btn-icon" aria-label="Close templates" onClick={onClose}>
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="notes-drawer-body">
          {creating && (
            <div className="notes-pref-group" style={{ marginBottom: '1rem', paddingBottom: '1rem', borderBottom: '1px solid var(--border)' }}>
              <input
                type="text"
                className="input"
                placeholder="Template name (e.g. Sprint Retro)"
                value={tplName}
                onChange={(e) => setTplName(e.target.value)}
              />
              <input
                type="text"
                className="input"
                placeholder="Default note title"
                value={tplTitle}
                onChange={(e) => setTplTitle(e.target.value)}
              />
              <input
                type="text"
                className="input"
                placeholder="Category"
                value={tplCategory}
                onChange={(e) => setTplCategory(e.target.value)}
              />
              <textarea
                className="input"
                rows={4}
                placeholder="Editable template Markdown structure…"
                value={tplContent}
                onChange={(e) => setTplContent(e.target.value)}
              />
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button type="button" className="btn btn-primary btn-xs" onClick={handleSave}>
                  Save Template
                </button>
                <button type="button" className="btn btn-ghost btn-xs" onClick={() => setCreating(false)}>
                  Cancel
                </button>
              </div>
            </div>
          )}

          {previewTpl && (
            <div className="notes-danger-confirm" style={{ marginBottom: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>Preview: {previewTpl.name}</strong>
                <button type="button" className="btn btn-ghost btn-xs" onClick={() => setPreviewTpl(null)}>
                  Close Preview
                </button>
              </div>
              <pre style={{ margin: 0, fontSize: '0.78rem', whiteSpace: 'pre-wrap' }}>
                {previewTpl.content || '(Empty blank structure)'}
              </pre>
            </div>
          )}

          <div className="notes-template-grid">
            {allTemplates.map((tpl) => (
              <div key={tpl.id} className="notes-template-card">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{tpl.name}</div>
                  {tpl.description && (
                    <div className="notes-pref-help" style={{ marginTop: 2 }}>
                      {tpl.description}
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginTop: '0.45rem' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-xs"
                    onClick={() => {
                      onUseTemplate(tpl);
                      onClose();
                    }}
                  >
                    Use
                  </button>
                  <button type="button" className="btn btn-ghost btn-xs" onClick={() => setPreviewTpl(tpl)}>
                    Preview
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    title="Duplicate as custom template"
                    onClick={() => {
                      const now = new Date().toISOString();
                      onSaveCustomTemplate({
                        ...tpl,
                        id: `tpl_${crypto.randomUUID()}`,
                        name: `${tpl.name} (Copy)`,
                        isBuiltIn: false,
                        createdAt: now,
                        updatedAt: now,
                      });
                    }}
                  >
                    <CopyPlus size={12} />
                  </button>
                  {!tpl.isBuiltIn && (
                    <>
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        aria-label={`Edit template ${tpl.name}`}
                        onClick={() => {
                          setEditingId(tpl.id);
                          setTplName(tpl.name);
                          setTplTitle(tpl.title);
                          setTplCategory(tpl.category || 'General');
                          setTplContent(tpl.content);
                          setCreating(true);
                        }}
                      >
                        <Pencil size={12} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        aria-label={`Delete template ${tpl.name}`}
                        onClick={() => onDeleteCustomTemplate(tpl.id)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
