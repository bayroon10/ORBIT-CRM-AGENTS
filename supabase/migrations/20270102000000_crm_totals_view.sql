-- ============================================================================
-- Migration: totales del CRM calculados en la base
-- ============================================================================
-- ESTADO: NO aplicada. Probada en local con `npm run test:db`.
-- Alcance: crea una vista. No toca tablas ni datos.
-- ORDEN: aplicar ANTES de publicar el frontend que la usa (Dashboard y Ventas).
--
-- El navegador descargaba las filas y las sumaba. Supabase entrega 1.000 por consulta,
-- sin error ni aviso: con 1.200 ventas el total salía menor y parecía correcto.
--
-- security_invoker es lo que mantiene los permisos: la vista consulta con el rol de quien
-- pregunta y RLS filtra. Sin esa opción correría con los permisos de su dueño (postgres)
-- y un vendedor vería los totales de todo el equipo.
-- ============================================================================
CREATE OR REPLACE VIEW "public"."crm_totals" WITH ("security_invoker"='true') AS
SELECT l.*, d.*, q.*
FROM (
  SELECT
    count(*)                                          AS leads_total,
    count(*) FILTER (WHERE status = 'nuevo')          AS leads_new,
    count(ai_score)                                   AS leads_analyzed,
    COALESCE(round(avg(ai_score)), 0)::int            AS leads_avg_score,
    count(ai_score) FILTER (WHERE ai_category = 'Hot')  AS leads_hot,
    count(ai_score) FILTER (WHERE ai_category = 'Warm') AS leads_warm,
    count(ai_score) FILTER (WHERE ai_category = 'Cold') AS leads_cold
  FROM public.leads
) l
CROSS JOIN (
  SELECT
    count(*) FILTER (WHERE stage IN ('prospecto', 'cotizado', 'negociando')) AS deals_open,
    count(*) FILTER (WHERE stage = 'ganado')                                 AS deals_won,
    count(*) FILTER (WHERE stage = 'perdido')                                AS deals_lost,
    COALESCE(sum(value) FILTER (WHERE stage = 'ganado'), 0)                  AS deals_won_value
  FROM public.deals
) d
CROSS JOIN (
  SELECT count(*) FILTER (WHERE status = 'sent') AS quotes_sent
  FROM public.quotes
) q;

COMMENT ON VIEW "public"."crm_totals" IS
  'Una fila con los totales que puede ver quien consulta (RLS aplica por security_invoker).';

REVOKE ALL ON "public"."crm_totals" FROM PUBLIC, "anon", "authenticated";
GRANT SELECT ON "public"."crm_totals" TO "authenticated", "service_role";

-- ROLLBACK: DROP VIEW public.crm_totals;  (antes, volver al frontend anterior)
