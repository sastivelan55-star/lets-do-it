import React from 'react';
import {
  AudioLines,
  BookOpen,
  Code,
  CookingPot,
  EyeOff,
  File,
  FileText,
  Image as ImageIcon,
  Link2,
  List,
  ListChecks,
  Lock,
  MapPin,
  Paperclip,
  Pin,
  Quote,
  Receipt,
  ShoppingBasket,
  Sigma,
  Star,
  Table,
  Users,
} from 'lucide-react';
import type { NoteContentKind, NotePreviewAttachmentsSummary } from '../../utils/notePreview';
import { renderCustomNoteIconNode } from './personalization/NoteIconLibrary';

interface NoteCardHeaderProps {
  title: string;
  kind: NoteContentKind;
  secondaryKind?: NoteContentKind;
  attachmentSummary?: NotePreviewAttachmentsSummary;
  isPinned?: boolean;
  isFavourite?: boolean;
  isPrivate?: boolean;
  isLocked?: boolean;
  isHiddenPreview?: boolean;
  showContentIcon?: boolean;
  customIconName?: string;
  customIconType?: 'lucide' | 'emoji';
  iconColor?: string;
  actionsMenu: React.ReactNode;
}

export function renderNoteKindIcon(
  kind: NoteContentKind,
  isPrivate?: boolean,
  attachmentSummary?: NotePreviewAttachmentsSummary,
  secondaryKind?: NoteContentKind,
  options?: {
    customIconName?: string;
    customIconType?: 'lucide' | 'emoji';
    iconColor?: string;
    isHiddenPreview?: boolean;
    isLocked?: boolean;
  }
) {
  if (isPrivate || options?.isLocked) return <Lock size={14} aria-hidden="true" />;
  if (options?.isHiddenPreview) return <EyeOff size={14} aria-hidden="true" />;

  if (options?.customIconName) {
    const custom = renderCustomNoteIconNode(
      options.customIconName,
      options.customIconType,
      options.iconColor
    );
    if (custom) return custom;
  }

  const effectiveKind = kind === 'mixed' && secondaryKind ? secondaryKind : kind;
  const colorProp = options?.iconColor;
  switch (effectiveKind) {
    case 'checklist':
      return <ListChecks size={14} color={colorProp} aria-hidden="true" />;
    case 'list':
      return <List size={14} color={colorProp} aria-hidden="true" />;
    case 'table':
      return <Table size={14} color={colorProp} aria-hidden="true" />;
    case 'code':
      return <Code size={14} color={colorProp} aria-hidden="true" />;
    case 'quote':
      return <Quote size={14} color={colorProp} aria-hidden="true" />;
    case 'shopping':
      return <ShoppingBasket size={14} color={colorProp} aria-hidden="true" />;
    case 'recipe':
      return <CookingPot size={14} color={colorProp} aria-hidden="true" />;
    case 'meeting':
      return <Users size={14} color={colorProp} aria-hidden="true" />;
    case 'itinerary':
      return <MapPin size={14} color={colorProp} aria-hidden="true" />;
    case 'study':
      return <BookOpen size={14} color={colorProp} aria-hidden="true" />;
    case 'expense':
      return <Receipt size={14} color={colorProp} aria-hidden="true" />;
    case 'link':
      return <Link2 size={14} color={colorProp} aria-hidden="true" />;
    case 'attachment':
      if (attachmentSummary) {
        if (attachmentSummary.imageCount > 0 && attachmentSummary.imageCount === attachmentSummary.total) {
          return <ImageIcon size={14} color={colorProp} aria-hidden="true" />;
        }
        if (attachmentSummary.audioCount > 0 && attachmentSummary.audioCount === attachmentSummary.total) {
          return <AudioLines size={14} color={colorProp} aria-hidden="true" />;
        }
        if (attachmentSummary.documentCount > 0) {
          return <File size={14} color={colorProp} aria-hidden="true" />;
        }
      }
      return <Paperclip size={14} color={colorProp} aria-hidden="true" />;
    case 'math':
      return <Sigma size={14} color={colorProp} aria-hidden="true" />;
    default:
      return <FileText size={14} color={colorProp} aria-hidden="true" />;
  }
}

export default function NoteCardHeader({
  title,
  kind,
  secondaryKind,
  attachmentSummary,
  isPinned,
  isFavourite,
  isPrivate,
  isLocked,
  isHiddenPreview,
  showContentIcon = true,
  customIconName,
  customIconType,
  iconColor,
  actionsMenu,
}: NoteCardHeaderProps) {
  return (
    <div className="note-card-header">
      <div className="note-card-title-group">
        {showContentIcon && (
          <span className="note-card-type-icon">
            {renderNoteKindIcon(kind, isPrivate, attachmentSummary, secondaryKind, {
              customIconName,
              customIconType,
              iconColor,
              isHiddenPreview,
              isLocked,
            })}
          </span>
        )}
        <h3 className="note-card-title" title={title}>
          {title}
        </h3>
      </div>

      <div className="note-card-header-right">
        {isFavourite && (
          <span className="note-card-fav-mark" title="Favourite" aria-label="Favourite note">
            <Star size={12} fill="currentColor" />
          </span>
        )}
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
