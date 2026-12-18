-- Central de notificações da Gestão de Demandas DelRio
-- Executar após as migrações de Pedidos de Materiais e de solicitações multiárea.
--
-- Esta migration preserva a implementação de notificações de pedidos de materiais
-- já instalada em produção. Não substitui notify_material_order_events() nem
-- recria material_order_notifications_trigger.

-- Cria a tabela somente em instalações nas quais ela ainda não exista.
-- Em instalações existentes, a estrutura e os privilégios atuais são preservados.
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  message text NOT NULL,
  notification_type text NOT NULL,
  material_order_id uuid REFERENCES public.material_orders(id) ON DELETE CASCADE,
  request_id uuid,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Compatibilidade com instalações nas quais a tabela já existia sem request_id.
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS request_id uuid;

-- Mantém o histórico da notificação caso a solicitação seja excluída fisicamente.
-- A coluna fica NULL; notificações antigas e o histórico não são apagados.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.notifications'::regclass
      AND conname = 'notifications_request_id_fkey'
  ) THEN
    ALTER TABLE public.notifications
      ADD CONSTRAINT notifications_request_id_fkey
      FOREIGN KEY (request_id)
      REFERENCES public.requests(id)
      ON DELETE SET NULL;
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS notifications_request_id_idx
  ON public.notifications(request_id)
  WHERE request_id IS NOT NULL;

-- Mantém RLS habilitado sem remover ou enfraquecer as políticas existentes.
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- Se as políticas já existem, atualiza suas expressões preservando a validação
-- de usuário ativo. Se não existem (instalação nova), cria-as.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'notifications'
      AND policyname = 'notifications_read_own'
  ) THEN
    ALTER POLICY notifications_read_own
      ON public.notifications
      TO authenticated
      USING (
        recipient_id = (SELECT auth.uid())
        AND public.is_active_user()
      );
  ELSE
    CREATE POLICY notifications_read_own
      ON public.notifications
      FOR SELECT
      TO authenticated
      USING (
        recipient_id = (SELECT auth.uid())
        AND public.is_active_user()
      );
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'notifications'
      AND policyname = 'notifications_update_own'
  ) THEN
    ALTER POLICY notifications_update_own
      ON public.notifications
      TO authenticated
      USING (
        recipient_id = (SELECT auth.uid())
        AND public.is_active_user()
      )
      WITH CHECK (
        recipient_id = (SELECT auth.uid())
        AND public.is_active_user()
      );
  ELSE
    CREATE POLICY notifications_update_own
      ON public.notifications
      FOR UPDATE
      TO authenticated
      USING (
        recipient_id = (SELECT auth.uid())
        AND public.is_active_user()
      )
      WITH CHECK (
        recipient_id = (SELECT auth.uid())
        AND public.is_active_user()
      );
  END IF;
END;
$$;

-- Grants aditivos e mínimos. Não revoga nem substitui privilégios existentes.
-- authenticated pode consultar notificações e atualizar somente is_read.
GRANT SELECT ON public.notifications TO authenticated;
GRANT UPDATE (is_read) ON public.notifications TO authenticated;

-- Notifica o responsável sempre que uma área é atribuída ou reatribuída.
-- A função é independente da rotina de notificações de pedidos de materiais.
CREATE OR REPLACE FUNCTION public.notify_request_area_assignment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_protocol bigint;
  v_request_title text;
  v_area_name text;
BEGIN
  -- Em UPDATE, só notifica quando o responsável realmente mudou.
  IF TG_OP = 'UPDATE'
     AND NEW.owner_id IS NOT DISTINCT FROM OLD.owner_id THEN
    RETURN NEW;
  END IF;

  -- Só envia notificação para responsáveis ativos e atribuições válidas.
  SELECT r.protocol, r.title, a.name
    INTO v_protocol, v_request_title, v_area_name
  FROM public.requests AS r
  JOIN public.areas AS a
    ON a.id = NEW.area_id
  JOIN public.profiles AS p
    ON p.id = NEW.owner_id
   AND p.active = true
  WHERE r.id = NEW.request_id;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.notifications (
    recipient_id,
    title,
    message,
    notification_type,
    request_id
  )
  VALUES (
    NEW.owner_id,
    'Nova solicitação atribuída a você',
    'A solicitação #' || v_protocol || ' — ' || v_request_title ||
      ' foi atribuída a você na área ' || v_area_name || '.',
    'request_area_assigned',
    NEW.request_id
  );

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_request_area_assignment()
  FROM PUBLIC, anon, authenticated;

-- Idempotente: substitui somente o trigger específico desta nova funcionalidade.
DROP TRIGGER IF EXISTS request_area_assignment_notification_trigger
  ON public.request_areas;

CREATE TRIGGER request_area_assignment_notification_trigger
  AFTER INSERT OR UPDATE OF owner_id
  ON public.request_areas
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_request_area_assignment();

-- A tabela já participa do Realtime em produção. Em instalações novas,
-- adiciona-a somente se ainda não estiver na publicação.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime
      ADD TABLE public.notifications;
  END IF;
END;
$$;
