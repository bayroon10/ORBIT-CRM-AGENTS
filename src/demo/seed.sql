-- Datos ficticios del modo demo. Las fechas son relativas a hoy para que el pipeline
-- siempre tenga negocios vencidos, del mes y futuros.

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('00000000-0000-4000-8000-000000000001', 'admin@demo.orbit',    '{"full_name":"Camila Rojas"}'),
  ('00000000-0000-4000-8000-000000000002', 'vendedor@demo.orbit', '{"full_name":"Diego Fuentes"}'),
  ('00000000-0000-4000-8000-000000000003', 'valentina@demo.orbit','{"full_name":"Valentina Soto"}');
UPDATE public.profiles SET role = 'admin' WHERE id = '00000000-0000-4000-8000-000000000001';

INSERT INTO public.workspace_settings (system_name, n8n_webhook_url) VALUES ('Orbit CRM (demo)', '');

INSERT INTO public.companies (id, name, industry, website, owner_id, created_at)
SELECT ('10000000-0000-4000-8000-00000000000' || n)::uuid, name, industry, website,
       ('00000000-0000-4000-8000-00000000000' || owner)::uuid, now() - days * interval '1 day'
FROM (VALUES
  (1, 'Viña Los Robles',        'Vitivinícola',  'vinalosrobles.example',  2, 120),
  (2, 'Transportes Andinos',    'Logística',     'andinos.example',        2, 95),
  (3, 'Clínica Santa Emilia',   'Salud',         'santaemilia.example',    3, 80),
  (4, 'Ferretería El Maestro',  'Retail',        'elmaestro.example',      3, 60),
  (5, 'Constructora Quillay',   'Construcción',  'quillay.example',        2, 45),
  (6, 'Colegio Nuevo Amanecer', 'Educación',     NULL,                     3, 20)
) AS c(n, name, industry, website, owner, days);

INSERT INTO public.leads (id, full_name, email, phone, source, status, owner_id, company_id, notes,
                          ai_score, ai_category, ai_summary, ai_next_step, ai_analyzed_at, created_at)
SELECT ('20000000-0000-4000-8000-00000000000' || n)::uuid, full_name, email, phone, source, status,
       ('00000000-0000-4000-8000-00000000000' || owner)::uuid,
       ('10000000-0000-4000-8000-00000000000' || company)::uuid, notes,
       score, category, summary, next_step,
       CASE WHEN score IS NOT NULL THEN now() - (days - 1) * interval '1 day' END,
       now() - days * interval '1 day'
FROM (VALUES
  (1, 'Rodrigo Paredes',  'rparedes@vinalosrobles.example', '+56 9 5550 1001', 'Referido', 'calificado', 2, 1,
      'Quiere reemplazar sus planillas antes de la vendimia.', 88, 'Hot',
      'Decide compras de tecnología y tiene fecha límite.', 'Enviar propuesta con calendario de implementación.', 40),
  (2, 'Marcela Ibáñez',   'mibanez@andinos.example',        '+56 9 5550 1002', 'LinkedIn', 'contactado', 2, 2,
      NULL, 64, 'Warm', 'Interés claro, falta validar presupuesto.', 'Agendar llamada con su jefatura de finanzas.', 25),
  (3, 'Andrés Villalobos','avillalobos@santaemilia.example','+56 9 5550 1003', 'Evento',   'calificado', 3, 3,
      'Pidió referencias de otras clínicas.', 79, 'Hot', 'Proyecto aprobado para este semestre.', 'Compartir caso de éxito en salud.', 33),
  (4, 'Paula Henríquez',  'paula.henriquez@gmail.com',      NULL,              'Web',      'nuevo',      3, 4,
      NULL, 0, 'Cold', 'Solo pidió una lista de precios.', 'Enviar catálogo y esperar respuesta.', 6),
  (5, 'Tomás Aguilera',   'taguilera@quillay.example',      '+56 9 5550 1005', 'Web',      'nuevo',      2, 5,
      'Consultó por integración con su ERP.', NULL, NULL, NULL, NULL, 1)
) AS l(n, full_name, email, phone, source, status, owner, company, notes, score, category, summary, next_step, days);

INSERT INTO public.deals (id, title, value, stage, probability, expected_close, lead_id, company_id, owner_id,
                          ai_risk_score, ai_risk_factors, ai_analyzed_at, created_at, updated_at, stage_updated_at)
SELECT ('30000000-0000-4000-8000-00000000000' || n)::uuid, title, value, stage, probability,
       CURRENT_DATE + close_in,
       CASE WHEN lead IS NOT NULL THEN ('20000000-0000-4000-8000-00000000000' || lead)::uuid END,
       ('10000000-0000-4000-8000-00000000000' || company)::uuid,
       ('00000000-0000-4000-8000-00000000000' || owner)::uuid,
       risk, factors, CASE WHEN risk IS NOT NULL THEN now() - interval '8 hours' END,
       now() - age * interval '1 day', now() - idle * interval '1 day', now() - idle * interval '1 day'
FROM (VALUES
  (1, 'Trazabilidad de bodega',      8400000, 'negociando', 70, 12,  1,    1, 2, 22, 'Contacto reciente y fecha de cierre realista.', 38, 2),
  (2, 'Portal de seguimiento',       5200000, 'cotizado',   45, 25,  2,    2, 2, 48, 'Falta confirmar presupuesto con finanzas.', 24, 6),
  (3, 'Agenda médica en línea',     12600000, 'negociando', 60, 40,  3,    3, 3, 35, 'Buen ritmo; depende de una validación legal.', 30, 4),
  (4, 'Catálogo B2B',                3100000, 'cotizado',   40, -9,  4,    4, 3, 84, 'Cierre vencido y 21 días sin actividad.', 58, 21),
  (5, 'Control de avance de obra',   9800000, 'prospecto',  0,  70,  5,    5, 2, NULL, NULL, 1, 1),
  (6, 'Matrícula digital',           4500000, 'prospecto',  15, 95,  NULL, 6, 3, 55, 'Todavía no hay un responsable identificado.', 18, 9),
  (7, 'Integración con facturación', 6700000, 'ganado',    100, -20, 1,    1, 2, NULL, NULL, 75, 20),
  (8, 'Sitio corporativo',           2300000, 'ganado',    100, -48, 3,    3, 3, NULL, NULL, 90, 47),
  (9, 'App de repartos',             7900000, 'perdido',    0,  -30, 2,    2, 2, NULL, NULL, 80, 29)
) AS d(n, title, value, stage, probability, close_in, lead, company, owner, risk, factors, age, idle);

INSERT INTO public.tasks (title, description, status, priority, due_date, assigned_to, lead_id, deal_id)
SELECT title, description, status, priority, (CURRENT_DATE + due)::timestamp AT TIME ZONE 'America/Santiago',
       ('00000000-0000-4000-8000-00000000000' || owner)::uuid,
       CASE WHEN lead IS NOT NULL THEN ('20000000-0000-4000-8000-00000000000' || lead)::uuid END,
       CASE WHEN deal IS NOT NULL THEN ('30000000-0000-4000-8000-00000000000' || deal)::uuid END
FROM (VALUES
  ('Enviar propuesta final',            'Incluir calendario antes de vendimia.', 'pendiente',  'Alta',  1,  2, NULL, 1),
  ('Validar presupuesto con finanzas',  NULL,                                    'pendiente',  'Media', 4,  2, NULL, 2),
  ('Retomar contacto con El Maestro',   'Lleva tres semanas sin respuesta.',     'pendiente',  'Alta', -5,  3, NULL, 4),
  ('Preparar referencias de clínicas',  NULL,                                    'completada', 'Media', -2, 3, 3,    NULL),
  ('Revisar metas del trimestre',       'Usar la vista de Pronóstico.',          'pendiente',  'Media', 7,  1, NULL, NULL)
) AS t(title, description, status, priority, due, owner, lead, deal);

INSERT INTO public.quotes (deal_id, amount, status, issue_date, valid_until, owner_id)
SELECT ('30000000-0000-4000-8000-00000000000' || deal)::uuid, amount, status, CURRENT_DATE - 5, CURRENT_DATE + valid,
       ('00000000-0000-4000-8000-00000000000' || owner)::uuid
FROM (VALUES (1, 8400000, 'sent', 20, 2), (2, 5200000, 'sent', 25, 2), (4, 3100000, 'expired', -9, 3), (7, 6700000, 'accepted', 10, 2))
  AS q(deal, amount, status, valid, owner);

INSERT INTO public.activities (type, description, lead_id, deal_id, created_by, created_at)
SELECT type, description,
       CASE WHEN lead IS NOT NULL THEN ('20000000-0000-4000-8000-00000000000' || lead)::uuid END,
       CASE WHEN deal IS NOT NULL THEN ('30000000-0000-4000-8000-00000000000' || deal)::uuid END,
       CASE WHEN owner IS NOT NULL THEN ('00000000-0000-4000-8000-00000000000' || owner)::uuid END,
       now() - hours * interval '1 hour'
FROM (VALUES
  ('llamada', 'Rodrigo confirmó que la propuesta va a directorio esta semana.',              1, 1, 2, 5),
  ('email',   'Se envió la cotización del portal con dos alternativas de alojamiento.',       2, 2, 2, 30),
  ('reunion', 'Demostración de la agenda médica con el equipo de admisión.',                  3, 3, 3, 52),
  ('nota',    'El Maestro cambió de administrador; hay que volver a presentar el proyecto.',  4, 4, 3, 510),
  ('resumen_semanal', 'Resumen de ejemplo: entró 1 prospecto nuevo y Catálogo B2B es el negocio con más riesgo.', NULL, NULL, NULL, 20)
) AS a(type, description, lead, deal, owner, hours);

INSERT INTO public.automations (id, name, description, is_active, last_run_at, last_run_status)
VALUES
  ('2a8b592d-fc8b-423a-b0b5-66793b480e37', 'Lead Qualifier Agent', 'Califica cada prospecto nuevo y sugiere el próximo paso.', true,  now() - interval '1 day',   'success'),
  ('c621c63b-8f48-45b1-b255-f7a1b5d6d03c', 'Deal Risk Agent',      'Evalúa el riesgo de los negocios abiertos.',               true,  now() - interval '8 hours', 'success'),
  ('48a75e32-9015-4394-aa67-750034e0ff0b', 'Weekly Summary Agent', 'Publica un resumen comercial cada lunes.',                 false, now() - interval '20 hours','success');

INSERT INTO public.automation_logs (automation_id, status, payload, created_at) VALUES
  ('c621c63b-8f48-45b1-b255-f7a1b5d6d03c', 'success', '{"trigger_event":"sub_deal_risk","ai_risk_score":84}', now() - interval '8 hours'),
  ('48a75e32-9015-4394-aa67-750034e0ff0b', 'success', '{"trigger_event":"sub_weekly_summary"}',               now() - interval '20 hours'),
  ('2a8b592d-fc8b-423a-b0b5-66793b480e37', 'failed',  '{"error_message":"Tiempo de espera agotado (ejemplo)"}', now() - interval '2 days');

INSERT INTO public.whatsapp_conversations (lead_id, phone, direction, message, ai_generated, read, created_at)
SELECT ('20000000-0000-4000-8000-00000000000' || lead)::uuid, phone, direction, message, ai, read, now() - mins * interval '1 minute'
FROM (VALUES
  (1, '+56955501001', 'inbound',  'Hola, ¿me confirmas si la propuesta incluye capacitación?', false, true, 190),
  (1, '+56955501001', 'outbound', 'Hola Rodrigo. Sí, incluye dos jornadas para tu equipo.',    true,  true, 188),
  (1, '+56955501001', 'inbound',  'Perfecto, lo presento el jueves.',                          false, false, 45),
  (2, '+56955501002', 'inbound',  '¿Podemos mover la llamada al viernes?',                     false, false, 20)
) AS w(lead, phone, direction, message, ai, read, mins);
