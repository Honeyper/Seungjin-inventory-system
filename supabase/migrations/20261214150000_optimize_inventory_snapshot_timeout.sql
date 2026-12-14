-- Prevent premature 8s authenticator timeout and temp-disk spill (default work_mem is ~2MB)
-- when serializing the full ~26MB inventory snapshot on cold reads.
create or replace function public.read_dev_inventory_snapshot_bytes()
returns public."application/vnd.seungjin.inventory+json"
language plpgsql
stable
security invoker
set search_path = ''
set statement_timeout = '25s'
set work_mem = '32MB'
as $$
begin
  return pg_catalog.convert_to(public.read_dev_inventory_snapshot()::text, 'UTF8')
    ::public."application/vnd.seungjin.inventory+json";
end;
$$;

revoke execute on function public.read_dev_inventory_snapshot_bytes() from public, anon, authenticated;
grant execute on function public.read_dev_inventory_snapshot_bytes() to service_role;

notify pgrst, 'reload schema';
