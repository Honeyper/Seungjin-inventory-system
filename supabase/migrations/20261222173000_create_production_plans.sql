CREATE TABLE IF NOT EXISTS public.seungjin_production_plans (
  plan_key text PRIMARY KEY,
  plan_date text NOT NULL,
  factory text NOT NULL,
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  updated_by text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS seungjin_production_plans_factory_date_idx
  ON public.seungjin_production_plans (factory, plan_date);

ALTER TABLE public.seungjin_production_plans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.seungjin_production_plans FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.seungjin_production_plans TO service_role;

CREATE TABLE IF NOT EXISTS public.seungjin_production_baselines (
  baseline_key text PRIMARY KEY,
  purchase_order_id text NOT NULL DEFAULT '',
  product_id text NOT NULL DEFAULT '',
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  updated_by text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.seungjin_production_baselines ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.seungjin_production_baselines FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.seungjin_production_baselines TO service_role;
