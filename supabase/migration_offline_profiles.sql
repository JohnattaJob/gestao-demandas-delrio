-- Executar em transação única. Os perfis existentes continuam vinculados ao Auth.
alter table public.profiles add column without_login boolean not null default false;
grant select (without_login) on public.profiles to authenticated;
alter table public.profiles
  add column auth_user_id uuid generated always as
    (case when without_login then null else id end) stored,
  add constraint profiles_without_login_check check (
    not without_login or (
      email is null and role = 'colaborador' and not stock_manager
      and char_length(btrim(full_name)) between 2 and 100
      and full_name !~ '[<>[:cntrl:]]' and (not active or area_id is not null)
    )
  );
alter table public.profiles add constraint profiles_auth_user_fkey
  foreign key (auth_user_id) references auth.users(id) on delete cascade;
alter table public.profiles drop constraint profiles_id_fkey;

-- Um cadastro sem conta não pode ser convertido por uma atualização de perfil.
create function public.guard_profile_identity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id or new.without_login is distinct from old.without_login then
      raise exception 'Não é possível mudar a identidade do perfil.';
    end if;
  elsif new.without_login then
    if exists (select 1 from auth.users where id = new.id) then
      raise exception 'Identidade já utilizada.';
    end if;
  elsif exists (select 1 from public.profiles where id = new.id and without_login) then
    -- Também protege o ON CONFLICT DO NOTHING de handle_new_user.
    raise exception 'Identidade reservada a um colaborador sem acesso.';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_profile_identity() from public, anon, authenticated;
create trigger profiles_identity_guard before insert or update on public.profiles
for each row execute function public.guard_profile_identity();

create function public.guard_offline_recipient() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'notifications' then
    if exists (select 1 from public.profiles where id = new.recipient_id and without_login) then
      return null;
    end if;
  elsif exists (select 1 from public.profiles where id = new.profile_id and without_login) then
    raise exception 'Perfil sem acesso não pode receber permissões.';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_offline_recipient() from public, anon, authenticated;
create trigger notifications_skip_offline before insert or update of recipient_id on public.notifications
for each row execute function public.guard_offline_recipient();
create trigger settings_reject_offline before insert or update of profile_id on public.settings_access
for each row execute function public.guard_offline_recipient();

create function public.admin_create_offline_profile(
  p_name text, p_areas uuid[], p_active boolean
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  new_id uuid := gen_random_uuid();
  clean_name text := btrim(p_name);
begin
  if not exists (select 1 from public.profiles
      where id = auth.uid() and active and role = 'admin' and not without_login) then
    raise exception 'Acesso restrito à administração.' using errcode = '42501';
  end if;
  if clean_name is null or char_length(clean_name) not between 2 and 100
     or clean_name ~ '[<>[:cntrl:]]' or p_active is null then
    raise exception 'Confira o nome e a situação.';
  end if;
  if coalesce(cardinality(p_areas),0) = 0 or array_ndims(p_areas) <> 1
     or (select count(*) from public.areas where active and id = any(p_areas)) <> cardinality(p_areas) then
    raise exception 'Escolha uma ou mais áreas ativas, sem repetição.';
  end if;
  -- Serializa duplo clique/reenvio para a mesma pessoa e conjunto de áreas.
  perform pg_advisory_xact_lock(hashtext(lower(clean_name)));
  if exists (
    select 1 from public.profiles p where p.without_login and lower(p.full_name) = lower(clean_name)
    and array(select pa.area_id from public.profile_areas pa where pa.profile_id = p.id order by pa.area_id)
      = array(select x from unnest(p_areas) x order by x)
  ) then
    raise exception 'Já existe um cadastro sem acesso com esse nome e essas áreas.' using errcode = '23505';
  end if;
  insert into public.profiles(id,full_name,email,role,stock_manager,without_login,active,area_id)
    values(new_id,clean_name,null,'colaborador',false,true,p_active,p_areas[array_lower(p_areas,1)]);
  insert into public.profile_areas(profile_id,area_id) select new_id,x from unnest(p_areas) x;
  return new_id;
end;
$$;
revoke all on function public.admin_create_offline_profile(text,uuid[],boolean) from public, anon, authenticated;
grant execute on function public.admin_create_offline_profile(text,uuid[],boolean) to authenticated;
notify pgrst, 'reload schema';
