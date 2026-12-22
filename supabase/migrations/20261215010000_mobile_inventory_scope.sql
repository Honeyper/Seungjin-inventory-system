-- Keep the version, lot membership and box contents in one read-only snapshot.
create or replace function public.read_dev_mobile_inventory(p_scope text, p_ids text[])
returns json
language plpgsql stable security invoker
set search_path = ''
as $$
begin
  if p_scope = 'catalog' then
    -- Manual shipping only shows a product, inbound date and original box count.
    -- Fetch the box history separately once a lot has been selected.
    return (
      with available as (
        select management_id, product_id, count(*) as total
        from public.dev_inventory_boxes
        group by management_id, product_id
        having bool_or(
          coalesce(nullif(data->>'rawStatus',''), data->>'status','') !~ '출고완료|폐기|입고취소'
          and coalesce(data->>'quantity','0') ~ '[1-9]'
        )
      )
      select json_build_object('rows', coalesce(json_agg(snapshot), '[]'::json))
      from (
        select r.management_id as "managementId", r.product_id as "productId",
          coalesce(nullif(p.data->>'productName',''), r.data->>'productName') as "productName",
          r.data->>'clientName' as "clientName", r.data->>'inboundDate' as "inboundDate",
          r.data->>'storage' as storage, r.data->>'batch' as batch,
          r.data->>'finalProcess' as "finalProcess", a.total as "boxTotalCount"
        from available a join public.dev_inventory_records r using (management_id, product_id)
        left join public.dev_products p on p.product_id = a.product_id
      ) snapshot
    );
  end if;
  if p_scope is null or p_scope not in ('shipping','lots') then
    raise exception 'Unknown inventory scope';
  end if;
  return (
    with lots as materialized (
      select management_id, product_id from public.dev_inventory_records
      where management_id = any(p_ids)
      union
      select management_id, product_id from public.dev_inventory_boxes
      where p_scope = 'shipping' and
        (data->>'rawStatus' like '%출고대기%' or data->>'status' like '%출고대기%')
    )
    select json_build_object(
      'stateVersion', (select version from public.dev_state where singleton),
      'recordRows', coalesce((select json_agg(r) from (
        select data, record_key, storage from public.dev_inventory_records
        join lots using (management_id,product_id) order by record_key
      ) r), '[]'::json),
      'boxRows', coalesce((select json_agg(b) from (
        select data, box_id, management_id, product_id, storage, box_number
        from public.dev_inventory_boxes join lots using (management_id,product_id)
      ) b), '[]'::json),
      'products', coalesce((select json_agg(data) from public.dev_products
        where product_id in (select product_id from lots)), '[]'::json)
    )
  );
end;
$$;
revoke execute on function public.read_dev_mobile_inventory(text,text[]) from public, anon, authenticated;
grant execute on function public.read_dev_mobile_inventory(text,text[]) to service_role;
notify pgrst, 'reload schema';
