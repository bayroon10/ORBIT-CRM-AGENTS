-- ============================================================================
-- Migration: escalada de rol en profiles + integridad de datos
-- ============================================================================
-- ESTADO: NO aplicada. Probada en local con `npm run test:db` (PGlite, Postgres 17).
-- Alcance: políticas, funciones y triggers. No borra ni modifica filas.
--
--   SEC-05 (crítico) profiles: la política "User can update own profile" no limita
--          columnas, así que cualquier vendedor podía ejecutar
--          UPDATE profiles SET role = 'admin' WHERE id = <su id> desde el navegador.
--          F-SEC-01 cerró esa puerta en el signup; esta es la misma por el UPDATE.
--   SEC-06 automation_logs: cualquier usuario autenticado leía los payloads.
--   INT-01 quotes: el correlativo se calculaba bajo RLS; el segundo vendedor
--          repetía COT-AAAA-0001 y chocaba con el UNIQUE.
--   INT-02 profiles / companies / tasks: "los admins ven todo" no se cumplía.
--   INT-03 deals.updated_at nunca cambiaba después del INSERT.
--   INT-04 Realtime: leads y activities no estaban en la publicación.
--   INT-05 automations.last_run_*: nadie los escribía, el panel mostraba "Nunca".
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. SEC-05: role y tenant_id solo los cambia un admin (o el backend)
-- ----------------------------------------------------------------------------
-- Es un trigger y no un REVOKE por columna porque admin y vendedor comparten el
-- mismo rol de Postgres (`authenticated`): un REVOKE bloquearía a los dos.
-- SECURITY INVOKER a propósito: current_user debe ser quien hace la petición.
CREATE OR REPLACE FUNCTION "public"."protect_profile_privileges"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF (NEW.role IS DISTINCT FROM OLD.role OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id)
     AND current_user IN ('authenticated', 'anon')
     AND NOT public.is_admin_or_higher() THEN
    RAISE EXCEPTION 'Solo un administrador puede cambiar el rol o el tenant de un perfil'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "trg_protect_profile_privileges" ON "public"."profiles";
CREATE TRIGGER "trg_protect_profile_privileges"
    BEFORE UPDATE ON "public"."profiles"
    FOR EACH ROW EXECUTE FUNCTION "public"."protect_profile_privileges"();

DROP POLICY IF EXISTS "Admins can view all profiles" ON "public"."profiles";
CREATE POLICY "Admins can view all profiles" ON "public"."profiles"
    FOR SELECT TO "authenticated"
    USING ("public"."is_admin_or_higher"());

DROP POLICY IF EXISTS "Admins can update all profiles" ON "public"."profiles";
CREATE POLICY "Admins can update all profiles" ON "public"."profiles"
    FOR UPDATE TO "authenticated"
    USING ("public"."is_admin_or_higher"())
    WITH CHECK ("public"."is_admin_or_higher"());

-- ----------------------------------------------------------------------------
-- 2. SEC-06: los logs de automatizaciones son de administración
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Allow authenticated read automation_logs" ON "public"."automation_logs";
DROP POLICY IF EXISTS "Admins read automation_logs" ON "public"."automation_logs";
CREATE POLICY "Admins read automation_logs" ON "public"."automation_logs"
    FOR SELECT TO "authenticated"
    USING ("public"."is_admin_or_higher"());

-- ----------------------------------------------------------------------------
-- 3. INT-01: correlativo de cotizaciones global y sin carreras
-- ----------------------------------------------------------------------------
-- SECURITY DEFINER: el correlativo es global, así que debe contar todas las filas.
-- El advisory lock serializa dos INSERT simultáneos hasta el COMMIT.
CREATE OR REPLACE FUNCTION "public"."generate_quote_number"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  prefix   text := 'COT-' || to_char(CURRENT_DATE, 'YYYY') || '-';
  next_seq int;
BEGIN
  IF NEW.quote_number IS NULL OR NEW.quote_number = '' THEN
    PERFORM pg_advisory_xact_lock(hashtext('public.quotes.quote_number'));

    SELECT COALESCE(MAX(split_part(quote_number, '-', 3)::int), 0) + 1
      INTO next_seq
      FROM public.quotes
     WHERE quote_number ~ ('^' || prefix || '[0-9]{1,9}$');

    NEW.quote_number := prefix || lpad(next_seq::text, GREATEST(4, length(next_seq::text)), '0');
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."generate_quote_number"() OWNER TO "postgres";

-- ----------------------------------------------------------------------------
-- 4. INT-02: visibilidad de administración en tareas y empresas
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "User can manage assigned tasks" ON "public"."tasks";
CREATE POLICY "User can manage assigned tasks" ON "public"."tasks"
    TO "authenticated"
    USING ((("assigned_to" = "auth"."uid"()) OR "public"."is_admin_or_higher"()))
    WITH CHECK ((("assigned_to" = "auth"."uid"()) OR "public"."is_admin_or_higher"()));

DROP POLICY IF EXISTS "User can manage own companies" ON "public"."companies";
CREATE POLICY "User can manage own companies" ON "public"."companies"
    TO "authenticated"
    USING ((("owner_id" = "auth"."uid"()) OR "public"."is_admin_or_higher"()))
    WITH CHECK ((("owner_id" = "auth"."uid"()) OR "public"."is_admin_or_higher"()));

-- ----------------------------------------------------------------------------
-- 5. INT-03: deals.updated_at refleja trabajo comercial, no al agente de IA
-- ----------------------------------------------------------------------------
-- El Deal Risk Agent mide la inactividad con updated_at. Si su propio PATCH la
-- moviera, cada análisis "reviviría" el negocio y el riesgo nunca subiría.
CREATE OR REPLACE FUNCTION "public"."touch_deal_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  ignored text[] := ARRAY['updated_at', 'stage_updated_at', 'stalled', 'ai_risk_score',
                          'ai_risk_factors', 'ai_risk_level', 'ai_recommended_action', 'ai_analyzed_at'];
BEGIN
  IF (to_jsonb(NEW) - ignored) IS DISTINCT FROM (to_jsonb(OLD) - ignored) THEN
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "trg_touch_deal_updated_at" ON "public"."deals";
CREATE TRIGGER "trg_touch_deal_updated_at"
    BEFORE UPDATE ON "public"."deals"
    FOR EACH ROW EXECUTE FUNCTION "public"."touch_deal_updated_at"();

-- ----------------------------------------------------------------------------
-- 6. INT-04: publicar las tablas a las que se suscribe el frontend
-- ----------------------------------------------------------------------------
-- Idempotente: si ya se agregaron a mano desde el panel de Supabase, no falla.
-- Realtime evalúa las políticas SELECT, así que cada usuario recibe solo lo suyo.
DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['leads', 'activities'] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = table_name
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', table_name);
    END IF;
  END LOOP;
END;
$$;

-- ----------------------------------------------------------------------------
-- 7. INT-05: la última ejecución se deriva de los logs que ya escribe n8n
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION "public"."sync_automation_last_run"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  UPDATE public.automations
     SET last_run_at = NEW.created_at, last_run_status = NEW.status
   WHERE id = NEW.automation_id
     AND (last_run_at IS NULL OR last_run_at <= NEW.created_at);
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS "trg_sync_automation_last_run" ON "public"."automation_logs";
CREATE TRIGGER "trg_sync_automation_last_run"
    AFTER INSERT ON "public"."automation_logs"
    FOR EACH ROW EXECUTE FUNCTION "public"."sync_automation_last_run"();

-- ============================================================================
-- ROLLBACK (manual)
--   DROP TRIGGER trg_protect_profile_privileges ON public.profiles;   -- reabre SEC-05
--   DROP TRIGGER trg_touch_deal_updated_at ON public.deals;
--   DROP TRIGGER trg_sync_automation_last_run ON public.automation_logs;
--   Las políticas y generate_quote_number() anteriores están en
--   20260705054055_remote_schema.sql.
-- ============================================================================
