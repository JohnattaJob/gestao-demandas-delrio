BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['request_areas_sync_request_status','request_areas_integrity_guard',
    'request_areas_validate_assignment','request_areas_require_assignment',
    'request_area_assignment_notification_trigger','audit_request_areas_changes']
  LOOP
    IF NOT EXISTS (SELECT FROM pg_trigger WHERE tgrelid='public.request_areas'::regclass
                  AND tgname=t AND tgenabled IN ('O','A')) THEN
      RAISE EXCEPTION 'Gatilho necessário ausente ou inativo: %', t;
    END IF;
  END LOOP;
END $$;

-- A troca só pode começar com a solicitação aberta, inclusive na RPC antiga.
-- Exclusão em cascata do pai continua permitida.
CREATE OR REPLACE FUNCTION public.check_open_area_edit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.requests%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public.requests
  WHERE id=CASE WHEN TG_OP='DELETE' THEN OLD.request_id ELSE NEW.request_id END FOR UPDATE;
  IF FOUND AND (r.deleted_at IS NOT NULL OR r.status IN ('concluida','cancelada')) THEN
    RAISE EXCEPTION 'As áreas desta solicitação estão bloqueadas.';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.check_open_area_edit() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS request_areas_check_open ON public.request_areas;
CREATE TRIGGER request_areas_check_open BEFORE INSERT OR UPDATE OR DELETE ON public.request_areas
FOR EACH ROW EXECUTE FUNCTION public.check_open_area_edit();

-- O sincronizador original atualiza status e updated_at após cada alteração.
-- Apenas nessa atualização aninhada, após requests_guard_updates, derive os dois
-- campos legados da área principal validada. Nenhum ID vem do UPDATE do cliente.
CREATE OR REPLACE FUNCTION public.mirror_primary_assignment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.request_areas%ROWTYPE;
BEGIN
  SELECT * INTO a FROM public.request_areas WHERE request_id=OLD.id AND is_primary;
  IF FOUND THEN
    NEW.area_id:=a.area_id;
    NEW.owner_id:=a.owner_id;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.mirror_primary_assignment() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS zz_requests_mirror_primary ON public.requests;
CREATE TRIGGER zz_requests_mirror_primary BEFORE UPDATE OF status,updated_at ON public.requests
FOR EACH ROW WHEN (pg_trigger_depth()>0) EXECUTE FUNCTION public.mirror_primary_assignment();

CREATE OR REPLACE FUNCTION public.save_request_area_edit(
 p_id uuid, p_before jsonb, p_after jsonb, p_fields jsonb DEFAULT '{}'::jsonb
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 r public.requests%ROWTYPE;
 actor uuid:=auth.uid();
 manager boolean:=coalesce(public.is_manager(),false);
 author boolean;
 current_rows jsonb;
 target_rows jsonb;
BEGIN
 IF actor IS NULL OR public.is_active_user() IS NOT TRUE THEN RAISE EXCEPTION 'Conta inativa.'; END IF;
 SELECT * INTO r FROM public.requests WHERE id=p_id AND deleted_at IS NULL FOR UPDATE;
 IF NOT FOUND OR public.can_access_request(p_id) IS NOT TRUE THEN
   RAISE EXCEPTION 'Solicitação indisponível.';
 END IF;
 author:=coalesce(r.requester_id=actor,false);
 IF r.status IN ('concluida','cancelada') THEN RAISE EXCEPTION 'Solicitação encerrada.'; END IF;
 IF jsonb_typeof(p_after) IS DISTINCT FROM 'array' OR jsonb_typeof(p_before) IS DISTINCT FROM 'array'
    OR jsonb_typeof(p_fields) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Dados inválidos.'; END IF;

 SELECT jsonb_agg(jsonb_build_object('area_id',area_id,'owner_id',owner_id,'status',status,
     'is_primary',is_primary) ORDER BY area_id) INTO current_rows
 FROM public.request_areas WHERE request_id=p_id;
 IF current_rows IS NULL OR current_rows IS DISTINCT FROM
    (SELECT jsonb_agg(x ORDER BY (x->>'area_id')::uuid) FROM jsonb_array_elements(p_before) x)
 THEN RAISE EXCEPTION 'As áreas mudaram. Feche e reabra a solicitação antes de editar.'; END IF;

 IF EXISTS (SELECT FROM jsonb_to_recordset(p_after) AS x(area_id uuid,owner_id uuid,status public.request_status,is_primary boolean)
   WHERE area_id IS NULL OR owner_id IS NULL OR status IS NULL OR is_primary IS NULL)
 OR (SELECT count(DISTINCT (x->>'area_id')::uuid) FROM jsonb_array_elements(p_after) x)<>jsonb_array_length(p_after)
 OR (SELECT count(*) FROM jsonb_array_elements(p_after) x WHERE (x->>'is_primary')::boolean)<>1
 THEN RAISE EXCEPTION 'Informe áreas distintas, responsáveis e exatamente uma área principal.'; END IF;

 SELECT jsonb_agg(to_jsonb(x) ORDER BY area_id) INTO target_rows
 FROM jsonb_to_recordset(p_after) x(area_id uuid,owner_id uuid,status public.request_status,is_primary boolean);
 IF NOT (manager OR author) AND (
   jsonb_array_length(target_rows)<>jsonb_array_length(current_rows) OR EXISTS (
     SELECT FROM jsonb_to_recordset(target_rows) x(area_id uuid, owner_id uuid, is_primary boolean)
     LEFT JOIN public.request_areas a ON a.request_id=p_id AND a.area_id=x.area_id
     WHERE a.area_id IS NULL OR a.owner_id<>x.owner_id OR a.is_primary<>x.is_primary
   )) THEN RAISE EXCEPTION 'Sem permissão para alterar as atribuições.'; END IF;

 IF EXISTS (
   SELECT FROM jsonb_to_recordset(target_rows) x(area_id uuid,owner_id uuid,status public.request_status)
   LEFT JOIN public.request_areas a ON a.request_id=p_id AND a.area_id=x.area_id
   WHERE (a.area_id IS NULL AND x.status<>'recebida')
      OR (a.status<>x.status AND NOT manager AND (author OR a.owner_id<>actor))
 ) THEN RAISE EXCEPTION 'Alteração de status não permitida.'; END IF;

 IF (manager OR author) AND EXISTS (
    SELECT FROM jsonb_to_recordset(target_rows) x(area_id uuid,owner_id uuid)
    WHERE NOT EXISTS (SELECT FROM public.areas ar JOIN public.profile_areas pa ON pa.area_id=ar.id
       JOIN public.profiles pr ON pr.id=pa.profile_id WHERE ar.id=x.area_id AND ar.active
       AND pr.id=x.owner_id AND pr.active)
 ) THEN RAISE EXCEPTION 'Selecione um responsável ativo de cada área.'; END IF;

 IF p_fields<>'{}'::jsonb THEN
   IF NOT (manager OR author) OR (NOT manager AND p_fields?'priority')
     OR p_fields-ARRAY['title','description','due_date','priority']<>'{}'::jsonb
     OR (p_fields?'title' AND nullif(btrim(p_fields->>'title'),'') IS NULL)
     OR (p_fields?'due_date' AND p_fields->>'due_date' IS NULL)
     OR (p_fields?'priority' AND p_fields->>'priority' IS NULL)
   THEN RAISE EXCEPTION 'Campos inválidos ou sem permissão.'; END IF;
   -- Mantém em vigor o guard existente para dados gerais.
   UPDATE public.requests SET title=coalesce(btrim(p_fields->>'title'),r.title),
     description=CASE WHEN p_fields?'description' THEN p_fields->>'description' ELSE r.description END,
     due_date=coalesce((p_fields->>'due_date')::date,r.due_date),
     priority=coalesce((p_fields->>'priority')::public.request_priority,r.priority)
   WHERE id=p_id;
 END IF;

 -- Liberar a posição antes de promover outra área. A restrição é diferida.
 UPDATE public.request_areas a SET is_primary=false WHERE a.request_id=p_id AND a.is_primary
   AND NOT EXISTS (SELECT FROM jsonb_to_recordset(target_rows) x(area_id uuid,is_primary boolean)
                   WHERE x.area_id=a.area_id AND x.is_primary);

 -- Um comando para que os gatilhos AFTER vejam o conjunto final.
 WITH wanted AS MATERIALIZED (
   SELECT * FROM jsonb_to_recordset(target_rows)
    x(area_id uuid,owner_id uuid,status public.request_status,is_primary boolean)
 ), removed AS (
   DELETE FROM public.request_areas a WHERE a.request_id=p_id
    AND NOT EXISTS (SELECT FROM wanted w WHERE w.area_id=a.area_id)
 ), changed AS (
   UPDATE public.request_areas a SET owner_id=w.owner_id,status=w.status,is_primary=w.is_primary
   FROM wanted w WHERE a.request_id=p_id AND a.area_id=w.area_id
   AND (a.owner_id,a.status,a.is_primary) IS DISTINCT FROM (w.owner_id,w.status,w.is_primary)
 )
 INSERT INTO public.request_areas(request_id,area_id,owner_id,status,is_primary)
 SELECT p_id,w.area_id,w.owner_id,w.status,w.is_primary FROM wanted w
 WHERE NOT EXISTS (SELECT FROM public.request_areas a WHERE a.request_id=p_id AND a.area_id=w.area_id);

 IF NOT EXISTS (SELECT FROM public.requests p JOIN public.request_areas a
   ON a.request_id=p.id AND a.is_primary AND a.area_id=p.area_id AND a.owner_id=p.owner_id WHERE p.id=p_id)
 THEN RAISE EXCEPTION 'Falha ao sincronizar a área principal.'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.save_request_area_edit(uuid,jsonb,jsonb,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_request_area_edit(uuid,jsonb,jsonb,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
