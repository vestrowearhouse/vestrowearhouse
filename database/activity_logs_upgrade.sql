-- ============================================================================
-- Vestro Wear House — Activity Logs Upgrade Migration (Non-Destructive)
-- Review carefully before executing in Supabase Dashboard -> SQL Editor.
--
-- What this migration does:
--   1. Adds structured audit columns to public.activity_logs (idempotent).
--   2. Backfills defaults on existing rows without touching or deleting data.
--   3. Adds B-tree indexes for fast filtering, sorting, and pagination.
--   4. Enforces append-only immutability via BEFORE UPDATE OR DELETE trigger.
--   5. Hardens RLS and revokes UPDATE/DELETE/TRUNCATE from client roles.
-- ============================================================================

-- 1. Add structured columns cleanly (safe if columns already exist)
ALTER TABLE public.activity_logs
  ADD COLUMN IF NOT EXISTS actor_id TEXT,
  ADD COLUMN IF NOT EXISTS actor_name TEXT,
  ADD COLUMN IF NOT EXISTS actor_role TEXT,
  ADD COLUMN IF NOT EXISTS action TEXT,
  ADD COLUMN IF NOT EXISTS category TEXT,
  ADD COLUMN IF NOT EXISTS severity TEXT DEFAULT 'info',
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'success',
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS target_type TEXT,
  ADD COLUMN IF NOT EXISTS target_id TEXT,
  ADD COLUMN IF NOT EXISTS before_data JSONB,
  ADD COLUMN IF NOT EXISTS after_data JSONB,
  ADD COLUMN IF NOT EXISTS ip_address TEXT,
  ADD COLUMN IF NOT EXISTS user_agent TEXT,
  ADD COLUMN IF NOT EXISTS request_id TEXT;

-- Ensure legacy columns stay compatible (or nullable where appropriate for new writes)
ALTER TABLE public.activity_logs
  ALTER COLUMN created_at SET DEFAULT now();

-- 2. Backfill structured columns from legacy fields if any existing rows exist
UPDATE public.activity_logs
SET
  action = COALESCE(action, action_type),
  category = COALESCE(category, table_name, 'system'),
  target_type = COALESCE(target_type, table_name),
  target_id = COALESCE(target_id, record_id),
  actor_name = COALESCE(actor_name, details->>'actor', 'System'),
  severity = COALESCE(severity, 'info'),
  status = COALESCE(status, COALESCE(details->>'status', 'success')),
  description = COALESCE(description, details->>'description'),
  ip_address = COALESCE(ip_address, details->>'ip')
WHERE action IS NULL OR category IS NULL OR actor_name IS NULL;

-- 3. Indexes for fast server-side filtering, search, and pagination
CREATE INDEX IF NOT EXISTS idx_activity_logs_created_at
  ON public.activity_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_activity_logs_category_created
  ON public.activity_logs (category, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_activity_logs_action_created
  ON public.activity_logs (action, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_activity_logs_severity_created
  ON public.activity_logs (severity, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_activity_logs_status_created
  ON public.activity_logs (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_activity_logs_actor_id_created
  ON public.activity_logs (actor_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_activity_logs_actor_name_created
  ON public.activity_logs (actor_name, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_activity_logs_ip_created
  ON public.activity_logs (ip_address, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_activity_logs_target_id_created
  ON public.activity_logs (target_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_activity_logs_table_name_created
  ON public.activity_logs (table_name, created_at DESC);

-- 4. Append-only enforcement trigger (blocks any UPDATE or DELETE at DB level)
CREATE OR REPLACE FUNCTION public.prevent_activity_logs_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'activity_logs is append-only: % operations are strictly prohibited', TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_activity_logs_immutable ON public.activity_logs;
CREATE TRIGGER trg_activity_logs_immutable
  BEFORE UPDATE OR DELETE ON public.activity_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_activity_logs_mutation();

-- 5. Enable Row Level Security & lock down client privileges
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Deny public access to activity_logs" ON public.activity_logs;
CREATE POLICY "Deny public access to activity_logs"
  ON public.activity_logs
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

REVOKE UPDATE, DELETE, TRUNCATE ON public.activity_logs FROM anon, authenticated;
REVOKE SELECT, INSERT ON public.activity_logs FROM anon, authenticated;
