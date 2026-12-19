-- Life OS — Comprehensive Row-Level Security (RLS) & IDOR Isolation Hardening Script
-- Safe & idempotent: can be executed repeatedly in Supabase SQL Editor.
-- Enforces strict `auth.uid() = user_id` isolation across every user table and private `media-vault` storage.

DO $$
DECLARE
  tbl text;
  user_owned_tables text[] := ARRAY[
    'tasks',
    'schedules',
    'notes',
    'user_uploads',
    'communication_sessions',
    'vault_collections',
    'vault_resources',
    'grocery_lists',
    'grocery_items',
    'projects',
    'roadmap_milestones',
    'daily_records',
    'user_settings',
    'career_items',
    'internship_applications',
    'content_items',
    'health_entries',
    'weekly_reviews',
    'daily_task_completions',
    'custom_task_lists',
    'push_subscriptions',
    'reminders',
    'notifications',
    'notification_preferences',
    'hunter_profiles',
    'xp_ledger',
    'hunter_achievements',
    'focus_sessions'
  ];
BEGIN
  FOREACH tbl IN ARRAY user_owned_tables LOOP
    IF EXISTS (
      SELECT 1
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name = tbl
    ) THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon, public;', tbl);

      EXECUTE format('DROP POLICY IF EXISTS "rls_select_own_%s" ON public.%I;', tbl, tbl);
      EXECUTE format('DROP POLICY IF EXISTS "rls_insert_own_%s" ON public.%I;', tbl, tbl);
      EXECUTE format('DROP POLICY IF EXISTS "rls_update_own_%s" ON public.%I;', tbl, tbl);
      EXECUTE format('DROP POLICY IF EXISTS "rls_delete_own_%s" ON public.%I;', tbl, tbl);

      EXECUTE format(
        'CREATE POLICY "rls_select_own_%s" ON public.%I FOR SELECT TO authenticated USING (auth.uid() = user_id);',
        tbl, tbl
      );
      EXECUTE format(
        'CREATE POLICY "rls_insert_own_%s" ON public.%I FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);',
        tbl, tbl
      );
      EXECUTE format(
        'CREATE POLICY "rls_update_own_%s" ON public.%I FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);',
        tbl, tbl
      );
      EXECUTE format(
        'CREATE POLICY "rls_delete_own_%s" ON public.%I FOR DELETE TO authenticated USING (auth.uid() = user_id);',
        tbl, tbl
      );
    END IF;
  END LOOP;
END
$$;

-- Single-use notification action tokens: authenticated users may read their own tokens only;
-- server service_role creates and consumes tokens to prevent client replay tampering.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'notification_action_tokens'
  ) THEN
    ALTER TABLE public.notification_action_tokens ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON TABLE public.notification_action_tokens FROM anon, public;
    DROP POLICY IF EXISTS "Users read own action tokens" ON public.notification_action_tokens;
    DROP POLICY IF EXISTS "rls_select_own_notification_action_tokens" ON public.notification_action_tokens;
    CREATE POLICY "rls_select_own_notification_action_tokens"
      ON public.notification_action_tokens
      FOR SELECT
      TO authenticated
      USING (auth.uid() = user_id);
  END IF;
END
$$;

-- Storage Bucket Hardening (`media-vault` must stay private with per-user top-level folder prefix `auth.uid()::text`)
UPDATE storage.buckets
SET public = false
WHERE id = 'media-vault';

DROP POLICY IF EXISTS "Users can upload their own files to media-vault" ON storage.objects;
DROP POLICY IF EXISTS "Users can view their own files in media-vault" ON storage.objects;
DROP POLICY IF EXISTS "Users can update their own files in media-vault" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete their own files in media-vault" ON storage.objects;

CREATE POLICY "Users can upload their own files to media-vault"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'media-vault' AND
  (storage.foldername(name))[1] = auth.uid()::text
);

CREATE POLICY "Users can view their own files in media-vault"
ON storage.objects FOR SELECT
TO authenticated
USING (
  bucket_id = 'media-vault' AND
  (storage.foldername(name))[1] = auth.uid()::text
);

CREATE POLICY "Users can update their own files in media-vault"
ON storage.objects FOR UPDATE
TO authenticated
USING (
  bucket_id = 'media-vault' AND
  (storage.foldername(name))[1] = auth.uid()::text
)
WITH CHECK (
  bucket_id = 'media-vault' AND
  (storage.foldername(name))[1] = auth.uid()::text
);

CREATE POLICY "Users can delete their own files in media-vault"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'media-vault' AND
  (storage.foldername(name))[1] = auth.uid()::text
);
