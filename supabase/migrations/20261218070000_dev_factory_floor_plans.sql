CREATE TABLE IF NOT EXISTS public.factory_floor_plans (
  plan_key text PRIMARY KEY,
  revision uuid NOT NULL,
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  updated_by text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.factory_floor_plans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.factory_floor_plans FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.factory_floor_plans TO service_role;
GRANT DELETE ON TABLE public.factory_floor_plans TO service_role;
