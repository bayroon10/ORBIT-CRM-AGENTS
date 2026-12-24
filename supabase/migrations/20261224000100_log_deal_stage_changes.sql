-- ============================================================================
-- Migration: historial de etapas del negocio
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

-- ROLLBACK: DROP TRIGGER trg_log_deal_stage_change ON public.deals;
--           DROP FUNCTION public.log_deal_stage_change();
