-- Executar em uma transação. Mantém os vínculos existentes e o índice de principal.
SET LOCAL lock_timeout = '5s';
DO $check$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_trigger WHERE tgrelid='public.requests'::regclass
    AND tgname='zz_requests_mirror_primary' AND tgenabled IN ('O','A'))
    OR NOT EXISTS (SELECT FROM pg_trigger WHERE tgrelid='public.request_areas'::regclass
    AND tgname='request_areas_check_open' AND tgenabled IN ('O','A'))
    THEN RAISE EXCEPTION 'Aplique migration_editar_areas.sql antes desta migração.'; END IF;
END;
$check$;
ALTER TABLE public.request_areas
  DROP CONSTRAINT request_areas_pkey,
  ADD CONSTRAINT request_areas_pkey PRIMARY KEY (request_id, area_id, owner_id);

CREATE OR REPLACE FUNCTION public.create_request_with_areas(p_title text, p_description text, p_area_ids uuid[], p_owner_ids uuid[], p_priority public.request_priority, p_due_date date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_request_id uuid;
  v_count integer;
  i integer;
BEGIN
  IF NOT public.is_active_user() THEN
    RAISE EXCEPTION 'Usuário inativo ou não autenticado.';
  END IF;

  IF NULLIF(btrim(p_title), '') IS NULL
     OR p_due_date IS NULL
     OR p_priority IS NULL THEN
    RAISE EXCEPTION 'Informe o título, a prioridade e o prazo da solicitação.';
  END IF;

  IF p_area_ids IS NULL OR p_owner_ids IS NULL
     OR cardinality(p_area_ids) < 1
     OR cardinality(p_area_ids) <> cardinality(p_owner_ids) THEN
    RAISE EXCEPTION 'Selecione ao menos uma área e um responsável para cada área.';
  END IF;

  v_count := cardinality(p_area_ids);

  IF EXISTS (
    SELECT 1
    FROM unnest(p_area_ids) AS x(area_id)
    WHERE x.area_id IS NULL
  ) OR EXISTS (
    SELECT 1
    FROM unnest(p_owner_ids) AS x(owner_id)
    WHERE x.owner_id IS NULL
  ) THEN
    RAISE EXCEPTION 'Área e responsável são obrigatórios em todas as atribuições.';
  END IF;

  IF (SELECT count(DISTINCT (x.area_id,x.owner_id)) FROM unnest(p_area_ids,p_owner_ids) AS x(area_id,owner_id)) <> v_count THEN
    RAISE EXCEPTION 'Responsável repetido na mesma área.';
  END IF;

  INSERT INTO public.requests (
    title, description, area_id, requester_id, owner_id,
    priority, status, due_date
  )
  VALUES (
    btrim(p_title), NULLIF(btrim(COALESCE(p_description, '')), ''),
    p_area_ids[1], (SELECT auth.uid()), p_owner_ids[1],
    p_priority, 'recebida', p_due_date
  )
  RETURNING id INTO v_request_id;

  IF v_count > 1 THEN
    FOR i IN 2..v_count LOOP
      INSERT INTO public.request_areas (
        request_id, area_id, owner_id, status, is_primary
      )
      VALUES (
        v_request_id, p_area_ids[i], p_owner_ids[i], 'recebida', false
      );
    END LOOP;
  END IF;

  RETURN v_request_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.save_request_area_edit(p_id uuid, p_before jsonb, p_after jsonb, p_fields jsonb DEFAULT '{}'::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
     'is_primary',is_primary) ORDER BY area_id,owner_id) INTO current_rows
 FROM public.request_areas WHERE request_id=p_id;
 IF current_rows IS NULL OR current_rows IS DISTINCT FROM
    (SELECT jsonb_agg(x ORDER BY (x->>'area_id')::uuid,(x->>'owner_id')::uuid) FROM jsonb_array_elements(p_before) x)
 THEN RAISE EXCEPTION 'As atribuições mudaram. Feche e reabra a solicitação antes de editar.'; END IF;

 IF EXISTS (SELECT FROM jsonb_to_recordset(p_after) AS x(area_id uuid,owner_id uuid,status public.request_status,is_primary boolean)
   WHERE area_id IS NULL OR owner_id IS NULL OR status IS NULL OR is_primary IS NULL)
 OR (SELECT count(DISTINCT ((x->>'area_id')::uuid,(x->>'owner_id')::uuid)) FROM jsonb_array_elements(p_after) x)<>jsonb_array_length(p_after)
 OR (SELECT count(*) FROM jsonb_array_elements(p_after) x WHERE (x->>'is_primary')::boolean)<>1
 THEN RAISE EXCEPTION 'Informe responsáveis distintos em cada área e uma única atribuição principal.'; END IF;

 SELECT jsonb_agg(to_jsonb(x) ORDER BY area_id,owner_id) INTO target_rows
 FROM jsonb_to_recordset(p_after) x(area_id uuid,owner_id uuid,status public.request_status,is_primary boolean);
 IF NOT (manager OR author) AND (
   jsonb_array_length(target_rows)<>jsonb_array_length(current_rows) OR EXISTS (
     SELECT FROM jsonb_to_recordset(target_rows) x(area_id uuid, owner_id uuid, is_primary boolean)
     LEFT JOIN public.request_areas a ON a.request_id=p_id AND a.area_id=x.area_id AND a.owner_id=x.owner_id
     WHERE a.area_id IS NULL OR a.is_primary<>x.is_primary
   )) THEN RAISE EXCEPTION 'Sem permissão para alterar as atribuições.'; END IF;

 IF EXISTS (
   SELECT FROM jsonb_to_recordset(target_rows) x(area_id uuid,owner_id uuid,status public.request_status)
   LEFT JOIN public.request_areas a ON a.request_id=p_id AND a.area_id=x.area_id AND a.owner_id=x.owner_id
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
   AND NOT EXISTS (SELECT FROM jsonb_to_recordset(target_rows) x(area_id uuid,owner_id uuid,is_primary boolean)
                   WHERE x.area_id=a.area_id AND x.owner_id=a.owner_id AND x.is_primary);

 -- Um comando para que os gatilhos AFTER vejam o conjunto final.
 WITH wanted AS MATERIALIZED (
   SELECT * FROM jsonb_to_recordset(target_rows)
    x(area_id uuid,owner_id uuid,status public.request_status,is_primary boolean)
 ), removed AS (
   DELETE FROM public.request_areas a WHERE a.request_id=p_id
    AND NOT EXISTS (SELECT FROM wanted w WHERE w.area_id=a.area_id AND w.owner_id=a.owner_id)
 ), changed AS (
   UPDATE public.request_areas a SET status=w.status,is_primary=w.is_primary
   FROM wanted w WHERE a.request_id=p_id AND a.area_id=w.area_id AND a.owner_id=w.owner_id
   AND (a.owner_id,a.status,a.is_primary) IS DISTINCT FROM (w.owner_id,w.status,w.is_primary)
 )
 INSERT INTO public.request_areas(request_id,area_id,owner_id,status,is_primary)
 SELECT p_id,w.area_id,w.owner_id,w.status,w.is_primary FROM wanted w
 WHERE NOT EXISTS (SELECT FROM public.request_areas a WHERE a.request_id=p_id AND a.area_id=w.area_id AND a.owner_id=w.owner_id);

 IF NOT EXISTS (SELECT FROM public.requests p JOIN public.request_areas a
   ON a.request_id=p.id AND a.is_primary AND a.area_id=p.area_id AND a.owner_id=p.owner_id WHERE p.id=p_id)
 THEN RAISE EXCEPTION 'Falha ao sincronizar a área principal.'; END IF;
END $function$;

-- A chamada legada sem identificação do responsável anterior mantém a
-- substituição quando há um único vínculo. Nunca escolhe entre vários.
CREATE OR REPLACE FUNCTION public.assign_request_area(p_request_id uuid, p_area_id uuid, p_owner_id uuid, p_is_primary boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  prior jsonb;
  proposed jsonb;
  promote boolean;
  n integer;
BEGIN
  IF public.is_manager() IS NOT TRUE OR public.is_active_user() IS NOT TRUE THEN
    RAISE EXCEPTION 'Somente gestores podem reatribuir responsáveis.';
  END IF;
  PERFORM 1 FROM public.requests WHERE id=p_request_id FOR UPDATE;
  SELECT count(*), coalesce(bool_or(is_primary),false) OR coalesce(p_is_primary,false)
    INTO n,promote FROM public.request_areas
    WHERE request_id=p_request_id AND area_id=p_area_id;
  IF n>1 THEN RAISE EXCEPTION 'Use a edição individual de responsáveis.'; END IF;

  SELECT jsonb_agg(to_jsonb(x)),
    coalesce(jsonb_agg(to_jsonb(x) || jsonb_build_object('is_primary',x.is_primary AND NOT promote))
      FILTER (WHERE x.area_id<>p_area_id),'[]'::jsonb)
  INTO prior,proposed FROM (
    SELECT area_id,owner_id,status,is_primary FROM public.request_areas WHERE request_id=p_request_id
  ) x;
  proposed:=proposed || jsonb_build_array(jsonb_build_object(
    'area_id',p_area_id,'owner_id',p_owner_id,'is_primary',promote,
    'status',coalesce((SELECT status FROM public.request_areas WHERE request_id=p_request_id
      AND area_id=p_area_id AND owner_id=p_owner_id),'recebida')));
  PERFORM public.save_request_area_edit(p_request_id,prior,proposed,'{}'::jsonb);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.create_request_with_areas(text,text,uuid[],uuid[],public.request_priority,date),
 public.save_request_area_edit(uuid,jsonb,jsonb,jsonb),public.assign_request_area(uuid,uuid,uuid,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.create_request_with_areas(text,text,uuid[],uuid[],public.request_priority,date),
 public.save_request_area_edit(uuid,jsonb,jsonb,jsonb),public.assign_request_area(uuid,uuid,uuid,boolean) TO authenticated;
NOTIFY pgrst, 'reload schema';
