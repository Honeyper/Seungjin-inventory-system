CREATE TABLE IF NOT EXISTS public.seungjin_erp_sync_tokens (
  token_hash text PRIMARY KEY,
  label text NOT NULL DEFAULT 'mac-sync',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);

ALTER TABLE public.seungjin_erp_sync_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.seungjin_erp_sync_tokens FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.seungjin_erp_sync_tokens TO service_role;
