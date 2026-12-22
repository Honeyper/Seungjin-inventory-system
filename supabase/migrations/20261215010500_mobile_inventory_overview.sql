-- Overview rows are for counting only, never for a shipment or an inventory write.
create or replace function public.read_dev_mobile_overview(p_products text[])
returns json language sql stable security invoker
set search_path = ''
as $$
  with grouped as (
    select b.management_id, b.product_id,
      json_agg(json_build_object(
        'number', b.box_number, 'storage', b.storage, 'quantity', b.data->'quantity',
        'currentQuantity', b.data->'currentQuantity', 'status', b.data->'status',
        'rawStatus', b.data->'rawStatus'
      )) as boxes
    from public.dev_inventory_boxes b
    where (cardinality(p_products) = 0 or b.product_id = any(p_products))
      and coalesce(nullif(b.data->>'rawStatus',''), b.data->>'status','') !~ '출고완료|폐기|입고취소'
      and coalesce(b.data->>'quantity','0') ~ '[1-9]'
    group by b.management_id, b.product_id
  )
  select json_build_object('rows', coalesce(json_agg(snapshot),'[]'::json))
  from (
    select g.management_id as "managementId", g.product_id as "productId",
      coalesce(nullif(p.data->>'productName',''), r.data->>'productName') as "productName",
      r.data->>'clientName' as "clientName", r.data->>'inboundDate' as "inboundDate",
      g.boxes as "allShippingBoxes"
    from grouped g
    join lateral (select data from public.dev_inventory_records i
      where i.management_id = g.management_id and i.product_id = g.product_id
      order by record_key limit 1) r on true
    left join public.dev_products p on p.product_id = g.product_id
  ) snapshot;
$$;
revoke execute on function public.read_dev_mobile_overview(text[]) from public, anon, authenticated;
grant execute on function public.read_dev_mobile_overview(text[]) to service_role;
notify pgrst, 'reload schema';
