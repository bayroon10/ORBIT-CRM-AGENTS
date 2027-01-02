-- ============================================================================
-- Migration: registrar el agente que crea leads desde el chat
-- ============================================================================
-- ESTADO: NO aplicada.
--
-- sub_create_lead registraba sus ejecuciones con automation_id = 'sub_create_lead_agent'.
-- La columna es uuid con llave foránea a automations, así que cada log fallaba. El
-- workflow usa ahora este id fijo; esta fila es su contraparte. Aplicar ANTES de
-- reimportar el workflow en n8n.
-- ============================================================================
INSERT INTO "public"."automations" ("id", "name", "description", "is_active")
VALUES (
  '7d0f3c52-5b1e-4c0a-9a57-1f4f6c9f2a10',
  'Create Lead Agent',
  'Crea un prospecto a partir de un mensaje en lenguaje natural.',
  true
)
ON CONFLICT ("id") DO NOTHING;
