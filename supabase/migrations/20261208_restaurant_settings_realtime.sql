-- Ensure restaurant_settings emits Realtime UPDATE events reliably.
-- Additive/idempotent migration. Does NOT modify existing tables, data, RLS policies,
-- grants, functions, or any other publication tables.
-- Safe to run after 20261208_restaurant_order_status.sql (and safe to rerun).

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'restaurant_settings'
    ) then
      -- Add only restaurant_settings; no other publication tables are touched.
      alter publication supabase_realtime add table public.restaurant_settings;
    end if;
  end if;
end
$$;

-- REPLICA IDENTITY FULL ensures UPDATE events include row data needed for
-- postgres_changes payloads/filter evaluation (id=eq.main) on this singleton row.
alter table public.restaurant_settings replica identity full;
