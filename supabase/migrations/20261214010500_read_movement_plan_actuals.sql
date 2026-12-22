create index if not exists dev_inventory_boxes_shipped_date_idx
  on public.dev_inventory_boxes ((data ->> 'shippingDate'))
  where coalesce(nullif(data ->> 'rawStatus', ''), data ->> 'status') like '출고완료%';

create or replace function public.read_movement_plan_actuals(p_date date)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with received as (
    select i.management_id as id, coalesce(i.data ->> 'inboundTime', '') as time,
      coalesce(nullif(p.data ->> 'productName', ''), i.data ->> 'productName', '') as "productName",
      coalesce(i.data ->> 'clientName', '') as "inboundCompany",
      coalesce(substring(replace(i.data ->> 'inboundTotalQuantity', ',', '') from '^[0-9]+'), '') as quantity,
      coalesce(substring(replace(i.data ->> 'boxTotalCount', ',', '') from '^[0-9]+'), '') as boxes,
      coalesce(nullif(i.data ->> 'registrant', '-'), '') as "confirmedBy",
      coalesce(nullif(i.data ->> 'note', '-'), '') as note
    from public.dev_inbounds i
    left join public.dev_products p on p.product_id = i.product_id
    where i.inbound_date = p_date
  ), shipments as (
    -- Group the boxes as shipping history does. Count each box before expanding allocations.
    select b.management_id, b.product_id, coalesce(b.data ->> 'shippingTime', '') as time,
      coalesce(nullif(b.data ->> 'shippingType', '-'), '') as shipping_type,
      coalesce(nullif(b.data ->> 'transferCompany', '-'), '') as transfer_company,
      coalesce(nullif(b.data ->> 'shipper', '-'), '') as shipper,
      max(nullif(b.data ->> 'productName', '')) as product_name,
      count(*)::text as boxes,
      coalesce(sum(substring(replace(b.data ->> 'quantity', ',', '') from '^[0-9]+')::numeric), 0)::text as quantity,
      jsonb_agg(b.data -> 'shippingAllocations') filter (
        where jsonb_typeof(b.data -> 'shippingAllocations') = 'array' and b.data -> 'shippingAllocations' <> '[]'::jsonb
      ) as allocations
    from public.dev_inventory_boxes b
    where b.data ->> 'shippingDate' = to_char(p_date, 'YYYY-MM-DD')
      and coalesce(nullif(b.data ->> 'rawStatus', ''), b.data ->> 'status') like '출고완료%'
    group by 1, 2, 3, 4, 5, 6
  ), shipped as (
    select s.management_id, s.time,
      coalesce(a.product_names, nullif(p.data ->> 'productName', ''), s.product_name, s.product_id) as "productName",
      s.quantity, s.boxes, s.shipper as "confirmedBy",
      concat_ws(' · ', nullif(s.shipping_type, ''),
        case when s.transfer_company <> '' and strpos(s.shipping_type, s.transfer_company) = 0 then s.transfer_company end,
        a.product_quantities) as note
    from shipments s
    left join public.dev_products p on p.product_id = s.product_id
    left join lateral (
      select string_agg(product_name, ' / ' order by product_name) as product_names,
        case when count(*) > 1 then string_agg(product_name || ' ' || quantity || ' EA', ' · ' order by product_name) end as product_quantities
      from (
        select allocation ->> 'productName' as product_name,
          sum(substring(allocation ->> 'quantity' from '^[0-9]+')::numeric)::text as quantity
        from jsonb_array_elements(s.allocations) as box_allocations(items)
        cross join lateral jsonb_array_elements(box_allocations.items) as box_items(allocation)
        where nullif(allocation ->> 'productName', '') is not null
        group by 1
      ) product_totals
    ) a on true
  )
  select jsonb_build_object(
    'inbound', coalesce((select jsonb_agg(to_jsonb(r) - 'id' order by r.time, r.id) from received r), '[]'::jsonb),
    'outbound', coalesce((select jsonb_agg(to_jsonb(s) - 'management_id' order by s.time, s."productName", s.management_id) from shipped s), '[]'::jsonb)
  )
$$;

revoke all on function public.read_movement_plan_actuals(date) from public, anon, authenticated;
grant execute on function public.read_movement_plan_actuals(date) to service_role;
