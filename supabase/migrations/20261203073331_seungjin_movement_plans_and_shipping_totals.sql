CREATE SCHEMA IF NOT EXISTS seungjin_internal;
REVOKE ALL ON SCHEMA seungjin_internal FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA seungjin_internal TO service_role;

CREATE TABLE public.movement_plans (
  plan_date date PRIMARY KEY,
  revision uuid NOT NULL,
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.movement_plans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.movement_plans FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.movement_plans TO service_role;

CREATE TABLE seungjin_internal.shipped_by_inbound (
  management_id text NOT NULL,
  product_id text NOT NULL,
  quantity numeric NOT NULL,
  PRIMARY KEY (management_id, product_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE seungjin_internal.shipped_by_inbound TO service_role;

CREATE FUNCTION seungjin_internal.normal_shipped_amount(box jsonb)
RETURNS numeric LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT CASE
    WHEN regexp_replace(COALESCE(NULLIF(box->>'rawStatus',''),box->>'status',''), '[[:space:]]', '', 'g') = '출고완료'
    AND regexp_replace(COALESCE(box->>'shippingType',''), '[[:space:]]', '', 'g') IN ('', '정상출고')
    AND units ~ '^[+]?[0-9]{1,13}([.][0-9]{1,6})?$'
    THEN units::numeric
    ELSE 0 END
  FROM (SELECT btrim(regexp_replace(replace(COALESCE(box->>'quantity',''), ',', ''), '[[:space:]]*ea[[:space:]]*$', '', 'i')) AS units) qty
$$;

INSERT INTO seungjin_internal.shipped_by_inbound
SELECT management_id,product_id,sum(seungjin_internal.normal_shipped_amount(data))
FROM public.dev_inventory_boxes GROUP BY management_id,product_id
HAVING sum(seungjin_internal.normal_shipped_amount(data)) > 0;

CREATE FUNCTION seungjin_internal.adjust_shipped_by_inbound()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE previous numeric := 0; current numeric := 0;
BEGIN
  IF TG_OP <> 'INSERT' THEN previous := seungjin_internal.normal_shipped_amount(OLD.data); END IF;
  IF TG_OP <> 'DELETE' THEN current := seungjin_internal.normal_shipped_amount(NEW.data); END IF;
  IF TG_OP = 'UPDATE' AND OLD.management_id = NEW.management_id AND OLD.product_id = NEW.product_id THEN
    current := current - previous;
    previous := 0;
  END IF;
  IF previous <> 0 THEN
    UPDATE seungjin_internal.shipped_by_inbound SET quantity = quantity - previous
    WHERE management_id = OLD.management_id AND product_id = OLD.product_id;
  END IF;
  IF current <> 0 THEN
    INSERT INTO seungjin_internal.shipped_by_inbound AS totals(management_id,product_id,quantity)
    VALUES (NEW.management_id, NEW.product_id, current)
    ON CONFLICT (management_id,product_id) DO UPDATE SET quantity = totals.quantity + EXCLUDED.quantity;
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER seungjin_adjust_shipped_by_inbound
AFTER INSERT OR UPDATE OR DELETE ON public.dev_inventory_boxes
FOR EACH ROW EXECUTE FUNCTION seungjin_internal.adjust_shipped_by_inbound();

CREATE FUNCTION public.read_seungjin_shipped_totals(p_management_ids text[])
RETURNS TABLE(management_id text, product_id text, quantity numeric)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT t.management_id, t.product_id, t.quantity
  FROM seungjin_internal.shipped_by_inbound t
  WHERE t.management_id = ANY(p_management_ids) AND t.quantity > 0;
$$;
REVOKE ALL ON FUNCTION public.read_seungjin_shipped_totals(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.read_seungjin_shipped_totals(text[]) TO service_role;
CREATE INDEX IF NOT EXISTS dev_inbounds_latest_update_idx ON public.dev_inbounds(updated_at DESC);
CREATE INDEX IF NOT EXISTS dev_inbounds_order_links_idx ON public.dev_inbounds(record_key)
WHERE (data->>'purchaseOrderId') IS NOT NULL;
CREATE INDEX IF NOT EXISTS dev_sheet_outbox_business_day_idx ON public.dev_sheet_outbox(business_date DESC,id);
