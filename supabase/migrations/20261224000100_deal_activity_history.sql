-- ============================================================================
-- Migration: historial de actividad del negocio
-- ============================================================================
-- ESTADO: NO aplicada. Probada en local con `npm run test:db`.
--
-- Mover una tarjeta del kanban no dejaba rastro: el feed de actividad y el agente
-- de riesgo no se enteraban. El registro vive en la base y no en Vue para que
-- cubra todos los caminos: kanban, formulario de edición, n8n o SQL directo.
-- ============================================================================
CREATE OR REPLACE FUNCTION "public"."log_deal_stage_change"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  INSERT INTO public.activities (type, description, deal_id, lead_id, created_by, tenant_id)
  VALUES (
    'cambio_etapa',
    format('%s: %s → %s', NEW.title, initcap(coalesce(OLD.stage, 'sin etapa')), initcap(coalesce(NEW.stage, 'sin etapa'))),
    NEW.id, NEW.lead_id, auth.uid(), NEW.tenant_id
  );
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS "trg_log_deal_stage_change" ON "public"."deals";
CREATE TRIGGER "trg_log_deal_stage_change"
    AFTER UPDATE OF "stage" ON "public"."deals"
    FOR EACH ROW WHEN (OLD.stage IS DISTINCT FROM NEW.stage)
    EXECUTE FUNCTION "public"."log_deal_stage_change"();

-- ----------------------------------------------------------------------------
-- Registrar una llamada, nota o reunión cuenta como movimiento
-- ----------------------------------------------------------------------------
-- Sin esto, un negocio con una llamada de ayer seguiría apareciendo como "21 días sin
-- cambios". Solo cuenta lo que hace una persona (created_by): lo que escriben los
-- agentes no revive un negocio. INVOKER: si RLS no deja tocar la fila, no pasa nada.
CREATE OR REPLACE FUNCTION "public"."touch_records_on_activity"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  UPDATE public.deals SET updated_at = NEW.created_at
   WHERE id = NEW.deal_id AND updated_at < NEW.created_at;
  UPDATE public.leads SET last_activity_at = NEW.created_at
   WHERE id = NEW.lead_id AND last_activity_at < NEW.created_at;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS "trg_touch_records_on_activity" ON "public"."activities";
CREATE TRIGGER "trg_touch_records_on_activity"
    AFTER INSERT ON "public"."activities"
    FOR EACH ROW WHEN (NEW.created_by IS NOT NULL)
    EXECUTE FUNCTION "public"."touch_records_on_activity"();

-- ROLLBACK: DROP TRIGGER trg_touch_records_on_activity ON public.activities;
--           DROP TRIGGER trg_log_deal_stage_change ON public.deals;
--           DROP FUNCTION public.touch_records_on_activity(), public.log_deal_stage_change();
