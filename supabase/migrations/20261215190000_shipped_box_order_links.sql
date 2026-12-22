-- Support per-box shipped purchase order attribution for normal products
-- (via shippingPurchaseOrderId) and explicit per-box unlinking
-- (via shippingOrderOverride = 'unlinked') without double-counting.

CREATE OR REPLACE FUNCTION seungjin_internal.box_order_allocations(box jsonb)
RETURNS TABLE(purchase_order_id text, quantity numeric)
LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  WITH valid_box AS (
    SELECT box AS data
    WHERE regexp_replace(COALESCE(NULLIF(box->>'rawStatus', ''), box->>'status', ''), '[[:space:]]', '', 'g') = '출고완료'
      AND regexp_replace(COALESCE(box->>'shippingType', ''), '[[:space:]]', '', 'g') IN ('', '정상출고')
  ), raw_entries AS (
    SELECT
      btrim(COALESCE(oa->>'purchaseOrderId', '')) AS purchase_order_id,
      seungjin_internal.parse_box_quantity(oa->>'quantity') AS qty
    FROM valid_box v
    CROSS JOIN LATERAL jsonb_array_elements(v.data->'shippingAllocations') AS alloc
    CROSS JOIN LATERAL jsonb_array_elements(alloc->'orderAllocations') AS oa
    WHERE jsonb_typeof(v.data->'shippingAllocations') = 'array'
      AND jsonb_typeof(alloc->'orderAllocations') = 'array'
      AND jsonb_array_length(alloc->'orderAllocations') > 0
    UNION ALL
    SELECT
      btrim(COALESCE(alloc->>'purchaseOrderId', '')) AS purchase_order_id,
      seungjin_internal.parse_box_quantity(alloc->>'quantity') AS qty
    FROM valid_box v
    CROSS JOIN LATERAL jsonb_array_elements(v.data->'shippingAllocations') AS alloc
    WHERE jsonb_typeof(v.data->'shippingAllocations') = 'array'
      AND (jsonb_typeof(alloc->'orderAllocations') IS DISTINCT FROM 'array'
           OR jsonb_array_length(alloc->'orderAllocations') = 0)
      AND btrim(COALESCE(alloc->>'purchaseOrderId', '')) <> ''
    UNION ALL
    SELECT
      btrim(COALESCE(v.data->>'shippingPurchaseOrderId', '')) AS purchase_order_id,
      seungjin_internal.parse_box_quantity(v.data->>'quantity') AS qty
    FROM valid_box v
    WHERE (jsonb_typeof(v.data->'shippingAllocations') IS DISTINCT FROM 'array'
           OR jsonb_array_length(v.data->'shippingAllocations') = 0)
      AND btrim(COALESCE(v.data->>'shippingPurchaseOrderId', '')) <> ''
  )
  SELECT r.purchase_order_id, sum(r.qty) AS quantity
  FROM raw_entries r
  WHERE r.purchase_order_id <> '' AND r.qty > 0
  GROUP BY r.purchase_order_id;
$$;

CREATE OR REPLACE FUNCTION seungjin_internal.normal_shipped_amount(box jsonb)
RETURNS numeric LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT CASE
    WHEN regexp_replace(COALESCE(NULLIF(box->>'rawStatus', ''), box->>'status', ''), '[[:space:]]', '', 'g') = '출고완료'
      AND regexp_replace(COALESCE(box->>'shippingType', ''), '[[:space:]]', '', 'g') IN ('', '정상출고')
      AND COALESCE(box->>'shippingOrderOverride', '') <> 'unlinked'
      AND NOT seungjin_internal.has_order_allocations(box)
    THEN seungjin_internal.parse_box_quantity(box->>'quantity')
    ELSE 0 END;
$$;
