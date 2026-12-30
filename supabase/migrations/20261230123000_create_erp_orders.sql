CREATE TABLE IF NOT EXISTS public.seungjin_erp_orders (
  order_key text PRIMARY KEY,
  company_code text NOT NULL CHECK (company_code IN ('jeonghun', 'kr', 'jangup')),
  company_name text NOT NULL,
  external_order_no text NOT NULL DEFAULT '',
  order_date text NOT NULL DEFAULT '',
  expected_inbound_date text NOT NULL DEFAULT '',
  due_date text NOT NULL DEFAULT '',
  product_code text NOT NULL DEFAULT '',
  product_name text NOT NULL DEFAULT '',
  part_name text NOT NULL DEFAULT '',
  process_name text NOT NULL DEFAULT '',
  order_quantity integer NOT NULL DEFAULT 0 CHECK (order_quantity >= 0),
  delivered_quantity integer NOT NULL DEFAULT 0 CHECK (delivered_quantity >= 0),
  remaining_quantity integer NOT NULL DEFAULT 0 CHECK (remaining_quantity >= 0),
  note text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT '',
  photo_url text NOT NULL DEFAULT '',
  raw_payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(raw_payload) = 'object'),
  linked_purchase_order_id text NOT NULL DEFAULT '',
  linked_purchase_order_round text NOT NULL DEFAULT '',
  linked_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  synced_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS seungjin_erp_orders_company_active_idx
  ON public.seungjin_erp_orders (company_code, is_active, order_date DESC);

CREATE INDEX IF NOT EXISTS seungjin_erp_orders_linked_po_idx
  ON public.seungjin_erp_orders (linked_purchase_order_id)
  WHERE linked_purchase_order_id <> '';

ALTER TABLE public.seungjin_erp_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.seungjin_erp_orders FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.seungjin_erp_orders TO service_role;

CREATE TABLE IF NOT EXISTS public.seungjin_erp_sync_runs (
  company_code text PRIMARY KEY CHECK (company_code IN ('jeonghun', 'kr', 'jangup')),
  company_name text NOT NULL,
  status text NOT NULL DEFAULT 'idle' CHECK (status IN ('idle', 'ok', 'error')),
  fetched_count integer NOT NULL DEFAULT 0 CHECK (fetched_count >= 0),
  active_count integer NOT NULL DEFAULT 0 CHECK (active_count >= 0),
  source_mode text NOT NULL DEFAULT '',
  message text NOT NULL DEFAULT '',
  synced_at timestamptz NOT NULL DEFAULT now(),
  synced_by text NOT NULL DEFAULT ''
);

ALTER TABLE public.seungjin_erp_sync_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.seungjin_erp_sync_runs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.seungjin_erp_sync_runs TO service_role;
