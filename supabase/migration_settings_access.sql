-- Executar uma vez antes da interface. Nenhum perfil ganha acesso delegado por padrão.
begin;
create table public.settings_access (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  granted_at timestamptz not null default now(),
  granted_by uuid default auth.uid() references public.profiles(id) on delete set null
);
alter table public.settings_access enable row level security;
revoke all on public.settings_access from public, anon, authenticated;
grant select (profile_id), insert (profile_id) on public.settings_access to authenticated;
grant delete on public.settings_access to authenticated;

create policy settings_self_read on public.settings_access for select to authenticated
  using (profile_id = (select auth.uid()) and public.is_active_user());

-- Acesso à seção nunca implica poder conceder ou revogar acessos.
create policy settings_admin on public.settings_access for all to authenticated
  using (exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.active and p.role = 'admin'
  ))
  with check (exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.active and p.role = 'admin'
  ));
commit;
