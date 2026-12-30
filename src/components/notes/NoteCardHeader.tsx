import React from 'react';
import {
  CheckSquare,
  Code2,
  FileText,
  Link2,
  List,
  Lock,
  Paperclip,
  Pin,
  Sigma,
  Table2,
} from 'lucide-react';
import type { NoteContentKind } from '../../utils/notePreview';

interface NoteCardHeaderProps {
  title: string;
  kind: NoteContentKind;
  isPinned?: boolean;
  isPrivate?: boolean;
  actionsMenu: React.ReactNode;
}

function getKindIcon(kind: NoteContentKind, isPrivate?: boolean) {
  if (isPrivate) return <Lock size={14} aria-hidden="true" />;
  switch (kind) {
    case 'checklist':
      return <CheckSquare size={14} aria-hidden="true" />;
    case 'list':
      return <List size={14} aria-hidden="true" />;
    case 'table':
      return <Table2 size={14} aria-hidden="true" />;
    case 'code':
      return <Code2 size={14} aria-hidden="true" />;
    case 'link':
      return <Link2 size={14} aria-hidden="true" />;
    case 'attachment':
      return <Paperclip size={14} aria-hidden="true" />;
    case 'math':
      return <Sigma size={14} aria-hidden="true" />;
    default:
      return <FileText size={14} aria-hidden="true" />;
  }
}

export default function NoteCardHeader({
  title,
  kind,
  isPinned,
  isPrivate,
  actionsMenu,
}: NoteCardHeaderProps) {
  return (
    <div className="note-card-header">
      <div className="note-card-title-group">
        <span className="note-card-type-icon">{getKindIcon(kind, isPrivate)}</span>
        <h3 className="note-card-title" title={title}>
          {title}
        </h3>
      </div>

      <div className="note-card-header-right">
        {isPinned && (
          <span className="note-card-pin-mark" title="Pinned" aria-label="Pinned note">
            <Pin size={12} />
          </span>
        )}
        {actionsMenu}
      </div>
    </div>
  );
}
