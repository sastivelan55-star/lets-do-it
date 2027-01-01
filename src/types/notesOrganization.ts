export type NotePreviewStyle =
  | 'automatic'
  | 'minimal'
  | 'text'
  | 'rich'
  | 'cover'
  | 'compact'
  | 'hidden';

export type NoteAccentColorId =
  | 'default'
  | 'lavender'
  | 'blue'
  | 'sky'
  | 'mint'
  | 'green'
  | 'amber'
  | 'peach'
  | 'rose'
  | 'coral'
  | 'neutral';

export type NoteColorTreatment = 'dot' | 'border' | 'tint' | 'icon';
export type NoteCoverCropMode = 'auto' | 'fit' | 'fill';
export type DashboardDensityMode = 'compact' | 'comfortable' | 'spacious';
export type ReadingFontSize = 'sm' | 'default' | 'lg' | 'xl';
export type ReadingLineSpacing = 'compact' | 'normal' | 'relaxed';
export type ReadingPreviewLength = 'short' | 'standard' | 'extended';
export type ExternalMediaLoadMode = 'auto' | 'request' | 'off';

export interface NoteCoverMeta {
  source: 'local' | 'vault' | 'attachment';
  localKey?: string;
  vaultId?: string;
  filePath?: string;
  attachmentId?: string;
  url?: string;
  name?: string;
  cropMode?: NoteCoverCropMode;
  positionX?: number;
  positionY?: number;
}

export interface NoteAppearanceMeta {
  previewStyle?: NotePreviewStyle;
  colorId?: NoteAccentColorId;
  colorTreatment?: NoteColorTreatment;
  iconName?: string;
  iconType?: 'lucide' | 'emoji';
  cover?: NoteCoverMeta;
}

export interface NoteFolder {
  id: string;
  userId?: string;
  name: string;
  parentId?: string | null;
  colorId?: NoteAccentColorId;
  icon?: string;
  isPrivate?: boolean;
  isDeleted?: boolean;
  deletedAt?: string;
  manualOrder?: number;
  createdAt: string;
  updatedAt: string;
}

export type SmartRuleField =
  | 'category'
  | 'folder'
  | 'tag'
  | 'contentKind'
  | 'createdDays'
  | 'updatedDays'
  | 'hasAttachments'
  | 'checklistState'
  | 'isPinned'
  | 'isFavourite';

export interface SmartRuleCondition {
  id: string;
  field: SmartRuleField;
  operator: 'equals' | 'contains' | 'within_days' | 'is';
  value: string;
}

export interface NoteSmartRule {
  id: string;
  name: string;
  matchMode: 'all' | 'any';
  conditions: SmartRuleCondition[];
  createdAt: string;
  updatedAt: string;
}

export interface NoteTemplate {
  id: string;
  name: string;
  description?: string;
  title: string;
  content: string;
  category?: string;
  tags?: string[];
  isBuiltIn?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NotesDevicePreferences {
  density: DashboardDensityMode;
  fontSize: ReadingFontSize;
  lineSpacing: ReadingLineSpacing;
  previewLength: ReadingPreviewLength;
  showCategory: boolean;
  showTimestamp: boolean;
  showAttachmentCount: boolean;
  showContentIcon: boolean;
  showTags: boolean;
  showImageThumbnails: boolean;
  showWebsitePreviews: boolean;
  showDocumentPreviews: boolean;
  showVideoThumbnails: boolean;
  showAudioControls: boolean;
  showAttachmentMetadata: boolean;
  reduceAnimations: boolean;
  lowDataMode: boolean;
  externalLoadMode: ExternalMediaLoadMode;
  hiddenBuiltinCollections: string[];
}

export interface NotesAccountPreferences {
  defaultPreviewStyle: NotePreviewStyle;
  defaultFolderId: string | null;
  defaultCategory: string;
  defaultAppearance: NoteAppearanceMeta;
  defaultTemplateId: string;
  defaultPrivacy: 'normal' | 'private';
  showTitleOnLockedNotes: boolean;
  autoRelockMinutes: number;
  relockOnBackground: boolean;
  folders: NoteFolder[];
  customSmartCollections: NoteSmartRule[];
  customTemplates: NoteTemplate[];
  userTags: string[];
  webAuthnCredentialId?: string;
}

export interface NoteAccentSwatch {
  id: NoteAccentColorId;
  label: string;
  accent: string;
  tint: string;
  border: string;
}

export const NOTE_ACCENT_PALETTE: readonly NoteAccentSwatch[] = [
  { id: 'default', label: 'Default', accent: 'var(--accent)', tint: 'transparent', border: 'var(--border)' },
  { id: 'lavender', label: 'Lavender', accent: '#a78bfa', tint: 'rgba(167, 139, 250, 0.08)', border: 'rgba(167, 139, 250, 0.36)' },
  { id: 'blue', label: 'Blue', accent: '#60a5fa', tint: 'rgba(96, 165, 250, 0.08)', border: 'rgba(96, 165, 250, 0.36)' },
  { id: 'sky', label: 'Sky blue', accent: '#38bdf8', tint: 'rgba(56, 189, 248, 0.08)', border: 'rgba(56, 189, 248, 0.36)' },
  { id: 'mint', label: 'Mint', accent: '#2dd4bf', tint: 'rgba(45, 212, 191, 0.08)', border: 'rgba(45, 212, 191, 0.36)' },
  { id: 'green', label: 'Green', accent: '#34d399', tint: 'rgba(52, 211, 153, 0.08)', border: 'rgba(52, 211, 153, 0.36)' },
  { id: 'amber', label: 'Amber', accent: '#fbbf24', tint: 'rgba(251, 191, 36, 0.08)', border: 'rgba(251, 191, 36, 0.36)' },
  { id: 'peach', label: 'Peach', accent: '#fb923c', tint: 'rgba(251, 146, 60, 0.08)', border: 'rgba(251, 146, 60, 0.36)' },
  { id: 'rose', label: 'Rose', accent: '#fb7185', tint: 'rgba(251, 113, 133, 0.08)', border: 'rgba(251, 113, 133, 0.36)' },
  { id: 'coral', label: 'Coral', accent: '#f87171', tint: 'rgba(248, 113, 113, 0.08)', border: 'rgba(248, 113, 113, 0.36)' },
  { id: 'neutral', label: 'Neutral grey', accent: '#94a3b8', tint: 'rgba(148, 163, 184, 0.07)', border: 'rgba(148, 163, 184, 0.3)' },
];

export function getNoteAccentSwatch(colorId?: NoteAccentColorId): NoteAccentSwatch {
  return NOTE_ACCENT_PALETTE.find((s) => s.id === colorId) ?? NOTE_ACCENT_PALETTE[0];
}

export const DEFAULT_NOTES_DEVICE_PREFS: NotesDevicePreferences = {
  density: 'comfortable',
  fontSize: 'default',
  lineSpacing: 'normal',
  previewLength: 'standard',
  showCategory: true,
  showTimestamp: true,
  showAttachmentCount: true,
  showContentIcon: true,
  showTags: true,
  showImageThumbnails: true,
  showWebsitePreviews: true,
  showDocumentPreviews: true,
  showVideoThumbnails: true,
  showAudioControls: true,
  showAttachmentMetadata: true,
  reduceAnimations: false,
  lowDataMode: false,
  externalLoadMode: 'auto',
  hiddenBuiltinCollections: [],
};

export const DEFAULT_NOTES_ACCOUNT_PREFS: NotesAccountPreferences = {
  defaultPreviewStyle: 'automatic',
  defaultFolderId: null,
  defaultCategory: 'General',
  defaultAppearance: {},
  defaultTemplateId: 'blank',
  defaultPrivacy: 'normal',
  showTitleOnLockedNotes: false,
  autoRelockMinutes: 5,
  relockOnBackground: true,
  folders: [],
  customSmartCollections: [],
  customTemplates: [],
  userTags: [],
};
