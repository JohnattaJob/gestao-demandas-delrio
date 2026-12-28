-- Dados fictícios no Docker de homologação. O savepoint desfaz os testes.
savepoint owners_test;
do $test$
declare
  adm uuid;
  members uuid[];
  first_id uuid;
  second_id uuid;
  area uuid;
  task uuid;
  first_link jsonb;
  second_link jsonb;
  initial jsonb;
  progress jsonb;
  partial_result jsonb;
begin
  -- O e-mail de acesso fica em auth.users. Perfis sem login não podem
  -- simular a troca de sessão nem receber as notificações deste ensaio.
  select p.id into adm
    from public.profiles p join auth.users u on u.id=p.auth_user_id
    where p.active and p.role='admin' and u.email like '%@example.test'
    order by p.id limit 1;
  if adm is null then
    raise exception 'Ensaio requer um administrador ativo com login de teste.';
  end if;
  members:=array(
    select p.id from public.profiles p join auth.users u on u.id=p.auth_user_id
    where p.active and p.role='colaborador' and u.email like '%@example.test'
    order by p.id limit 2
  );
  if cardinality(members)<2 then
    raise exception 'Ensaio requer dois colaboradores ativos com login de teste. Encontrados: %.',cardinality(members);
  end if;
  first_id:=members[1];
  second_id:=members[2];
  select id into area from public.areas where active order by name,id limit 1;
  if area is null then raise exception 'Ensaio requer uma área ativa.'; end if;
  perform set_config('request.jwt.claim.sub',adm::text,true);
  perform public.admin_update_profile_areas(first_id,'Teste Rafael','colaborador',array[area],true);
  perform public.admin_update_profile_areas(second_id,'Teste Bianca','colaborador',array[area],true);
  begin
    perform public.create_request_with_areas('Duplicada',null,array[area,area],array[first_id,first_id],'media',current_date+1);
    raise exception 'Duplicidade aceita';
  exception when raise_exception then
    if sqlerrm<>'Responsável repetido na mesma área.' then raise; end if;
  end;
  task:=public.create_request_with_areas('Compartilhada',null,array[area,area],array[first_id,second_id],'media',current_date+1);
  if (select count(*) from public.request_areas where request_id=task)<>2
    or (select count(distinct recipient_id) from public.notifications where request_id=task
        and recipient_id in (first_id,second_id) and notification_type='request_area_assigned')<>2
    then raise exception 'Falha na criação ou nas notificações'; end if;
  first_link:=jsonb_build_object('area_id',area,'owner_id',first_id,'status','recebida','is_primary',true);
  second_link:=jsonb_build_object('area_id',area,'owner_id',second_id,'status','recebida','is_primary',false);
  initial:=jsonb_build_array(first_link,second_link);
  progress:=jsonb_set(initial,'{1,status}','"em_execucao"');
  perform set_config('request.jwt.claim.sub',first_id::text,true);
  begin
    perform public.save_request_area_edit(task,initial,progress);
    raise exception 'Alterou o status do colega';
  exception when raise_exception then
    if sqlerrm<>'Alteração de status não permitida.' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub',second_id::text,true);
  perform public.save_request_area_edit(task,initial,progress);
  perform set_config('request.jwt.claim.sub',first_id::text,true);
  begin
    perform public.save_request_area_edit(task,initial,initial);
    raise exception 'Edição desatualizada aceita';
  exception when raise_exception then
    if sqlerrm not like 'As atribuições mudaram.%' then raise; end if;
  end;
  partial_result:=jsonb_set(progress,'{0,status}','"concluida"');
  perform public.save_request_area_edit(task,progress,partial_result);
  if not exists(select from public.requests where id=task and status='em_execucao' and completed_at is null)
    or not exists(select from public.request_areas where request_id=task and owner_id=first_id and completed_at is not null)
    or not exists(select from public.request_areas where request_id=task and owner_id=second_id and status='em_execucao')
    then raise exception 'Conclusão individual incorreta'; end if;
  perform set_config('request.jwt.claim.sub',second_id::text,true);
  perform public.save_request_area_edit(task,partial_result,jsonb_set(partial_result,'{1,status}','"concluida"'));
  if not exists(select from public.requests where id=task and status='concluida' and completed_at is not null)
    then raise exception 'Falha na conclusão geral'; end if;

  perform set_config('request.jwt.claim.sub',adm::text,true);
  task:=public.create_request_with_areas('Editar',null,array[area],array[first_id],'media',current_date+1);
  perform public.save_request_area_edit(task,jsonb_build_array(first_link),initial);
  perform public.save_request_area_edit(task,initial,progress);
  perform public.save_request_area_edit(task,progress,jsonb_build_array((progress->1)||'{"is_primary":true}'::jsonb));
  if not exists(select from public.requests where id=task and owner_id=second_id and status='em_execucao')
    or (select count(*) from public.request_areas where request_id=task)<>1
    then raise exception 'Falha ao trocar responsável principal'; end if;
end;
$test$;
set constraints all immediate;
rollback to savepoint owners_test;
