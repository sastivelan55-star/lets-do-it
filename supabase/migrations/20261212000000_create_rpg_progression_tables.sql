-- QUEST // ZERO Persistent RPG Progression Tables
-- Safe, reversible migration with Row-Level Security (RLS) and idempotent ledger keys.
-- Rollback:
--   DROP TABLE IF EXISTS public.hunter_achievements;
--   DROP TABLE IF EXISTS public.xp_ledger;
--   DROP TABLE IF EXISTS public.hunter_profiles;

CREATE TABLE IF NOT EXISTS public.hunter_profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  hunter_name text NOT NULL DEFAULT 'Hunter',
  total_xp integer NOT NULL DEFAULT 0 CHECK (total_xp >= 0),
  gold_balance integer NOT NULL DEFAULT 0 CHECK (gold_balance >= 0),
  best_streak integer NOT NULL DEFAULT 0 CHECK (best_streak >= 0),
  equipped_title text NOT NULL DEFAULT 'Apprentice',
  unlocked_cosmetics jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.hunter_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own hunter profile" ON public.hunter_profiles;
CREATE POLICY "Users manage own hunter profile"
  ON public.hunter_profiles
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.xp_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source_key text NOT NULL,
  source_type text NOT NULL CHECK (source_type IN ('task', 'quest', 'bounty', 'project_raid', 'achievement', 'cosmetic_spend', 'reversal')),
  task_id text,
  xp_delta integer NOT NULL DEFAULT 0,
  gold_delta integer NOT NULL DEFAULT 0,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, source_key)
);

CREATE INDEX IF NOT EXISTS idx_xp_ledger_user_created
  ON public.xp_ledger (user_id, created_at DESC);

ALTER TABLE public.xp_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own xp ledger" ON public.xp_ledger;
CREATE POLICY "Users manage own xp ledger"
  ON public.xp_ledger
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.hunter_achievements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  achievement_id text NOT NULL,
  unlocked_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, achievement_id)
);

CREATE INDEX IF NOT EXISTS idx_hunter_achievements_user
  ON public.hunter_achievements (user_id);

ALTER TABLE public.hunter_achievements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own achievements" ON public.hunter_achievements;
CREATE POLICY "Users manage own achievements"
  ON public.hunter_achievements
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
