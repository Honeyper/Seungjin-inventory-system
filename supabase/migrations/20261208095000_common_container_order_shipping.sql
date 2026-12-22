CREATE TABLE IF NOT EXISTS seungjin_internal.shipped_by_order (
  purchase_order_id text PRIMARY KEY,
  quantity numeric NOT NULL
);
REVOKE ALL ON TABLE seungjin_internal.shipped_by_order FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE seungjin_internal.shipped_by_order TO service_role;

CREATE TABLE IF NOT EXISTS seungjin_internal.available_by_product (
  product_id text PRIMARY KEY,
  quantity numeric NOT NULL
);
REVOKE ALL ON TABLE seungjin_internal.available_by_product FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE seungjin_internal.available_by_product TO service_role;

CREATE OR REPLACE FUNCTION seungjin_internal.parse_box_quantity(raw_value text)
RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE
    WHEN units ~ '^[+]?[0-9]{1,13}([.][0-9]{1,6})?$' THEN units::numeric
    ELSE 0 END
  FROM (
    SELECT btrim(regexp_replace(replace(COALESCE(raw_value, ''), ',', ''), '[[:space:]]*ea[[:space:]]*$', '', 'i')) AS units
  ) parsed;
$$;

CREATE OR REPLACE FUNCTION seungjin_internal.box_order_allocations(box jsonb)
RETURNS TABLE(purchase_order_id text, quantity numeric)
LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  WITH valid_box AS (
    SELECT box AS data
    WHERE regexp_replace(COALESCE(NULLIF(box->>'rawStatus', ''), box->>'status', ''), '[[:space:]]', '', 'g') = '출고완료'
      AND regexp_replace(COALESCE(box->>'shippingType', ''), '[[:space:]]', '', 'g') IN ('', '정상출고')
      AND jsonb_typeof(box->'shippingAllocations') = 'array'
  ), raw_entries AS (
    SELECT
      btrim(COALESCE(oa->>'purchaseOrderId', '')) AS purchase_order_id,
      seungjin_internal.parse_box_quantity(oa->>'quantity') AS qty
    FROM valid_box v
    CROSS JOIN LATERAL jsonb_array_elements(v.data->'shippingAllocations') AS alloc
    CROSS JOIN LATERAL jsonb_array_elements(alloc->'orderAllocations') AS oa
    WHERE jsonb_typeof(alloc->'orderAllocations') = 'array'
      AND jsonb_array_length(alloc->'orderAllocations') > 0
    UNION ALL
    SELECT
      btrim(COALESCE(alloc->>'purchaseOrderId', '')) AS purchase_order_id,
      seungjin_internal.parse_box_quantity(alloc->>'quantity') AS qty
    FROM valid_box v
    CROSS JOIN LATERAL jsonb_array_elements(v.data->'shippingAllocations') AS alloc
    WHERE (jsonb_typeof(alloc->'orderAllocations') IS DISTINCT FROM 'array'
           OR jsonb_array_length(alloc->'orderAllocations') = 0)
      AND btrim(COALESCE(alloc->>'purchaseOrderId', '')) <> ''
  )
  SELECT r.purchase_order_id, sum(r.qty) AS quantity
  FROM raw_entries r
  WHERE r.purchase_order_id <> '' AND r.qty > 0
  GROUP BY r.purchase_order_id;
$$;

CREATE OR REPLACE FUNCTION seungjin_internal.has_order_allocations(box jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM seungjin_internal.box_order_allocations(box));
$$;

CREATE OR REPLACE FUNCTION seungjin_internal.normal_shipped_amount(box jsonb)
RETURNS numeric LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT CASE
    WHEN regexp_replace(COALESCE(NULLIF(box->>'rawStatus', ''), box->>'status', ''), '[[:space:]]', '', 'g') = '출고완료'
      AND regexp_replace(COALESCE(box->>'shippingType', ''), '[[:space:]]', '', 'g') IN ('', '정상출고')
      AND NOT seungjin_internal.has_order_allocations(box)
    THEN seungjin_internal.parse_box_quantity(box->>'quantity')
    ELSE 0 END;
$$;

CREATE OR REPLACE FUNCTION seungjin_internal.available_box_amount(box jsonb)
RETURNS numeric LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT CASE
    WHEN COALESCE(box->>'inboundCancelled', '') = 'true' THEN 0
    WHEN regexp_replace(COALESCE(NULLIF(box->>'rawStatus', ''), box->>'status', ''), '[[:space:]]', '', 'g') ~ '(출고완료|폐기|보류|입고취소)' THEN 0
    ELSE seungjin_internal.parse_box_quantity(box->>'quantity')
  END;
$$;

-- Populate internal summary tables safely using idempotent upserts.
INSERT INTO seungjin_internal.shipped_by_order (purchase_order_id, quantity)
SELECT alloc.purchase_order_id, sum(alloc.quantity)
FROM public.dev_inventory_boxes b
CROSS JOIN LATERAL seungjin_internal.box_order_allocations(b.data) AS alloc
GROUP BY alloc.purchase_order_id
HAVING sum(alloc.quantity) > 0
ON CONFLICT (purchase_order_id) DO UPDATE SET quantity = EXCLUDED.quantity;

INSERT INTO seungjin_internal.available_by_product (product_id, quantity)
SELECT product_id, sum(seungjin_internal.available_box_amount(data))
FROM public.dev_inventory_boxes
WHERE product_id <> ''
GROUP BY product_id
HAVING sum(seungjin_internal.available_box_amount(data)) > 0
ON CONFLICT (product_id) DO UPDATE SET quantity = EXCLUDED.quantity;

CREATE OR REPLACE FUNCTION seungjin_internal.adjust_common_order_totals()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  prev_avail numeric := 0;
  curr_avail numeric := 0;
  rec record;
BEGIN
  -- 1. Update order-attributed shipping totals (common container allocations).
  IF TG_OP <> 'INSERT' THEN
    FOR rec IN SELECT purchase_order_id, quantity FROM seungjin_internal.box_order_allocations(OLD.data) LOOP
      UPDATE seungjin_internal.shipped_by_order
      SET quantity = quantity - rec.quantity
      WHERE purchase_order_id = rec.purchase_order_id;
    END LOOP;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    FOR rec IN SELECT purchase_order_id, quantity FROM seungjin_internal.box_order_allocations(NEW.data) LOOP
      INSERT INTO seungjin_internal.shipped_by_order AS totals (purchase_order_id, quantity)
      VALUES (rec.purchase_order_id, rec.quantity)
      ON CONFLICT (purchase_order_id) DO UPDATE SET quantity = totals.quantity + EXCLUDED.quantity;
    END LOOP;
  END IF;

  -- 2. Update available stock totals by product_id.
  IF TG_OP <> 'INSERT' THEN prev_avail := seungjin_internal.available_box_amount(OLD.data); END IF;
  IF TG_OP <> 'DELETE' THEN curr_avail := seungjin_internal.available_box_amount(NEW.data); END IF;
  IF TG_OP = 'UPDATE' AND OLD.product_id = NEW.product_id THEN
    curr_avail := curr_avail - prev_avail;
    prev_avail := 0;
  END IF;
  IF prev_avail <> 0 AND OLD.product_id <> '' THEN
    UPDATE seungjin_internal.available_by_product
    SET quantity = quantity - prev_avail
    WHERE product_id = OLD.product_id;
  END IF;
  IF curr_avail <> 0 AND NEW.product_id <> '' THEN
    INSERT INTO seungjin_internal.available_by_product AS totals (product_id, quantity)
    VALUES (NEW.product_id, curr_avail)
    ON CONFLICT (product_id) DO UPDATE SET quantity = totals.quantity + EXCLUDED.quantity;
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE TRIGGER seungjin_adjust_common_order_totals
AFTER INSERT OR UPDATE OR DELETE ON public.dev_inventory_boxes
FOR EACH ROW EXECUTE FUNCTION seungjin_internal.adjust_common_order_totals();

CREATE OR REPLACE FUNCTION public.read_seungjin_purchase_order_list()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  WITH links AS (
    SELECT i.management_id, i.product_id,
      min(o.data->>'purchaseOrderId') AS purchase_order_id
    FROM public.dev_inbounds i
    JOIN public.dev_purchase_orders o
      ON i.data->>'purchaseOrderId' = o.data->>'purchaseOrderId'
     AND i.product_id = o.data->>'productId'
    WHERE i.management_id <> ''
    GROUP BY i.management_id, i.product_id
    HAVING count(DISTINCT o.data->>'purchaseOrderId') = 1
  ), shipped_inbound AS (
    SELECT l.purchase_order_id, sum(t.quantity) AS quantity
    FROM links l
    JOIN seungjin_internal.shipped_by_inbound t
      ON t.management_id = l.management_id AND t.product_id = l.product_id
    WHERE t.quantity > 0
    GROUP BY l.purchase_order_id
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_array(
        o.data,
        COALESCE(si.quantity, 0) + GREATEST(0, COALESCE(so.quantity, 0)),
        GREATEST(0, COALESCE(av.quantity, 0)),
        COALESCE(
          (p.data->>'isCommonContainer') = 'true'
          OR (p.data->>'commonContainerProduct') IN ('유', '예', 'true', '1'),
          false
        )
      )
      ORDER BY o.updated_at DESC, o.purchase_order_id DESC
    ),
    '[]'::jsonb
  )
  FROM public.dev_purchase_orders o
  LEFT JOIN shipped_inbound si ON si.purchase_order_id = o.data->>'purchaseOrderId'
  LEFT JOIN seungjin_internal.shipped_by_order so ON so.purchase_order_id = o.data->>'purchaseOrderId'
  LEFT JOIN seungjin_internal.available_by_product av ON av.product_id = o.data->>'productId'
  LEFT JOIN public.dev_products p ON p.product_id = o.data->>'productId';
$$;

REVOKE ALL ON FUNCTION public.read_seungjin_purchase_order_list() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.read_seungjin_purchase_order_list() TO service_role;
