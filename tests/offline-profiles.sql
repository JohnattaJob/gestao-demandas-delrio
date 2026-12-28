-- Somente homologação local, dentro da transação do script PowerShell.
savepoint offline_test;
do $test$
declare
  admin_id uuid;
  member_id uuid;
  person uuid;
  task uuid;
  links uuid[];
  test_name text := 'Teste ' || gen_random_uuid()::text;
begin
  select id into strict admin_id from public.profiles
    where email='admin@example.test' and active and role='admin' and auth_user_id=id;
  select id into strict member_id from public.profiles
    where email='comum@example.test' and active and role='colaborador';
  links := array(select id from public.areas where active order by name limit 2);
  if cardinality(links) <> 2 then raise exception 'Duas áreas ativas são necessárias.'; end if;
  if has_function_privilege('anon','public.admin_create_offline_profile(text,uuid[],boolean)','EXECUTE')
    or not has_function_privilege('authenticated','public.admin_create_offline_profile(text,uuid[],boolean)','EXECUTE')
    then raise exception 'Grants incorretos'; end if;
  perform set_config('request.jwt.claim.sub',member_id::text,true);
  begin
    perform public.admin_create_offline_profile(test_name,links,true);
    raise exception 'Colaborador criou perfil';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  person := public.admin_create_offline_profile(test_name,links,true);
  if exists (select 1 from auth.users where id=person) or not exists (
    select 1 from public.profiles where id=person and without_login and auth_user_id is null
      and email is null and not stock_manager and role='colaborador'
  ) then raise exception 'Identidade inválida'; end if;
  if not exists (select 1 from public.get_area_members(links[1]) where profile_id=person)
    then raise exception 'Responsável ausente'; end if;
  begin
    perform public.admin_create_offline_profile(test_name,array[links[2],links[1]],true);
    raise exception 'Cadastro repetido permitido';
  exception when unique_violation then null; end;
  begin
    update public.profiles set stock_manager=true where id=person;
    raise exception 'Estoque permitido';
  exception when check_violation then null; end;
  begin
    update public.profiles set role='admin' where id=person;
    raise exception 'Elevação de perfil permitida';
  exception when check_violation then null; end;
  begin
    insert into public.settings_access(profile_id) values(person);
    raise exception 'Configurações permitidas';
  exception when raise_exception then
    if sqlerrm <> 'Perfil sem acesso não pode receber permissões.' then raise; end if;
  end;
  task := public.create_request_with_areas('Teste local',null,links,array[person,person],'media',current_date+7);
  if (select count(*) from public.request_areas where request_id=task and owner_id=person) <> 2
     or exists (select 1 from public.notifications where recipient_id=person)
     then raise exception 'Atribuições ou notificações incorretas'; end if;
  perform public.admin_update_profile_areas(person,test_name,'colaborador',links,false);
  if exists (select 1 from public.get_area_members(links[1]) where profile_id=person)
    or not exists (select 1 from public.requests where id=task and owner_id=person)
    then raise exception 'Falha ao preservar histórico ou retirar inativo'; end if;
end;
$test$;
set constraints all immediate;
rollback to savepoint offline_test;
release savepoint offline_test;
