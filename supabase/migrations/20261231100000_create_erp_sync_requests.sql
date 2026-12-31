CREATE TABLE IF NOT EXISTS public.seungjin_erp_sync_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_code text NOT NULL DEFAULT 'all' CHECK (company_code IN ('all', 'jeonghun', 'kr', 'jangup')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'done', 'error')),
  requested_by text NOT NULL DEFAULT '',
  requested_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  error_message text NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS seungjin_erp_sync_requests_status_idx
  ON public.seungjin_erp_sync_requests (status, requested_at DESC);

ALTER TABLE public.seungjin_erp_sync_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.seungjin_erp_sync_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.seungjin_erp_sync_requests TO service_role;
