-- Optimize inventory management loading:
-- 1. Partial index covering only active/transfer/discard boxes (~7% of rows)
--    so active-only dashboard reads avoid scanning ~29k historical shipped boxes.
-- 2. Missing lookup indexes for incremental delta reads (dev_sheet_outbox.state_version)
--    and product-scoped box/record fetches.
-- 3. Single-roundtrip active inventory snapshot RPC for instant initial rendering
--    of Inventory Management before full historical boxes hydrate in the background.

create index if not exists dev_inventory_boxes_active_inbounds_idx
  on public.dev_inventory_boxes (management_id, product_id)
  where (
    coalesce(nullif(data->>'rawStatus', ''), data->>'status', '') not like '출고완료%'
    or coalesce(data->>'shippingType', '') like '이관%'
  );

create index if not exists dev_sheet_outbox_state_version_idx
  on public.dev_sheet_outbox (state_version)
  where state_version is not null;

create index if not exists dev_inventory_boxes_product_id_idx
  on public.dev_inventory_boxes (product_id);

create index if not exists dev_inventory_records_product_id_idx
  on public.dev_inventory_records (product_id);

create or replace function public.read_dev_active_inventory_snapshot()
returns json
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  return (
    with active_inbounds as materialized (
      select distinct management_id, product_id
      from public.dev_inventory_boxes
      where coalesce(nullif(data->>'rawStatus', ''), data->>'status', '') not like '출고완료%'
         or coalesce(data->>'shippingType', '') like '이관%'
    )
    select json_build_object(
      'recordRows', coalesce((
        select json_agg(r) from (
          select rec.data, rec.record_key, rec.storage
          from public.dev_inventory_records rec
          join active_inbounds ai using (management_id, product_id)
        ) r
      ), '[]'::json),
      'boxRows', coalesce((
        select json_agg(b) from (
          select bx.data, bx.box_id, bx.management_id, bx.product_id, bx.storage, bx.box_number
          from public.dev_inventory_boxes bx
          join active_inbounds ai using (management_id, product_id)
        ) b
      ), '[]'::json),
      'products', coalesce((
        select json_agg(p) from (
          select
            product_id,
            data->>'productName' as product_name,
            data->>'trayQuantity' as tray_quantity,
            data->>'boxQuantity' as box_quantity,
            data->>'productImageUrl' as product_image_url,
            data->'productImageUrls' as product_image_urls,
            data->'isCommonContainer' as is_common_container,
            data->>'commonContainerProduct' as common_container_product,
            data->'shippingProductNames' as shipping_product_names
          from public.dev_products
          where product_id in (select distinct product_id from active_inbounds)
        ) p
      ), '[]'::json),
      'qrInbounds', coalesce((
        select json_agg(q) from (
          select i.management_id, i.product_id, i.data->>'qrGeneratedCount' as qr_generated_count
          from public.dev_inbounds i
          join active_inbounds ai using (management_id, product_id)
        ) q
      ), '[]'::json)
    )
  );
end;
$$;

create or replace function public.read_dev_active_inventory_snapshot_bytes()
returns public."application/vnd.seungjin.inventory+json"
language plpgsql
stable
security invoker
set search_path = ''
set statement_timeout = '25s'
set work_mem = '32MB'
as $$
begin
  return pg_catalog.convert_to(public.read_dev_active_inventory_snapshot()::text, 'UTF8')
    ::public."application/vnd.seungjin.inventory+json";
end;
$$;

revoke execute on function public.read_dev_active_inventory_snapshot() from public, anon, authenticated;
grant execute on function public.read_dev_active_inventory_snapshot() to service_role;

revoke execute on function public.read_dev_active_inventory_snapshot_bytes() from public, anon, authenticated;
grant execute on function public.read_dev_active_inventory_snapshot_bytes() to service_role;

notify pgrst, 'reload schema';
