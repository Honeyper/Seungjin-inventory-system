CREATE FUNCTION public.read_seungjin_purchase_order_list()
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
  ), shipped AS (
    SELECT l.purchase_order_id, sum(t.quantity) AS quantity
    FROM links l
    JOIN seungjin_internal.shipped_by_inbound t
      ON t.management_id = l.management_id AND t.product_id = l.product_id
    WHERE t.quantity > 0
    GROUP BY l.purchase_order_id
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_array(o.data, COALESCE(s.quantity, 0))
      ORDER BY o.updated_at DESC, o.purchase_order_id DESC
    ),
    '[]'::jsonb
  )
  FROM public.dev_purchase_orders o
  LEFT JOIN shipped s ON s.purchase_order_id = o.data->>'purchaseOrderId';
$$;

REVOKE ALL ON FUNCTION public.read_seungjin_purchase_order_list() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.read_seungjin_purchase_order_list() TO service_role;
