-- Orbit Notes Phase 4: Personalization, Privacy, Folders, Appearance & Manual Ordering
-- Safe, non-destructive additive migration preserving all existing note records.

ALTER TABLE public.notes
  ADD COLUMN IF NOT EXISTS folder_id TEXT,
  ADD COLUMN IF NOT EXISTS is_favourite BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS manual_order DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS is_hidden_preview BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_locked BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS appearance JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_notes_user_folder_deleted
  ON public.notes (user_id, folder_id, is_deleted)
  WHERE is_deleted = false;

CREATE INDEX IF NOT EXISTS idx_notes_user_favourite_deleted
  ON public.notes (user_id, is_favourite, is_deleted)
  WHERE is_favourite = true AND is_deleted = false;
