-- Restaurant operating status (manual open/close). Safe, additive migration.
-- Does NOT modify any existing tables, policies, grants, or auth logic.

create table if not exists public.restaurant_settings (
  id text primary key,
  accepting_orders boolean not null default true,
  closed_message text,
  updated_at timestamptz not null default now(),
  constraint restaurant_settings_singleton_id check (id = 'main')
);

insert into public.restaurant_settings (id, accepting_orders, closed_message)
values (
  'main',
  true,
  'نعتذر لكم، المطعم مغلق حاليًا ولا نستقبل طلبات في الوقت الحالي. ننتظركم قريبًا ❤️'
)
on conflict (id) do nothing;

alter table public.restaurant_settings enable row level security;

drop policy if exists "Public can read restaurant settings" on public.restaurant_settings;
create policy "Public can read restaurant settings"
  on public.restaurant_settings
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Admins can update restaurant settings" on public.restaurant_settings;
create policy "Admins can update restaurant settings"
  on public.restaurant_settings
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin() and id = 'main');

-- Grants: read for everyone, column-limited update for authenticated (RLS enforces admin-only).
revoke all on table public.restaurant_settings from anon, authenticated;
grant select on table public.restaurant_settings to anon, authenticated;
grant update (accepting_orders, closed_message, updated_at) on table public.restaurant_settings to authenticated;
-- No INSERT/DELETE grants. No service_role usage.
