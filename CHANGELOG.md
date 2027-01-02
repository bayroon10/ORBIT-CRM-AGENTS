# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Pronóstico: pipeline ponderado por probabilidad y ajustado por el riesgo que calcula la IA, con la lista de negocios que requieren atención.
- Modo demo (`npm run demo`): la app completa sobre Postgres en el navegador, con las migraciones y políticas RLS reales.
- Crear y editar negocios con probabilidad, contacto y empresa.
- Registrar llamadas, notas, correos y reuniones desde un prospecto o un negocio.
- Editar prospectos.
- Historial de cambios de etapa; registrar una actividad cuenta como movimiento del negocio (migración pendiente de aplicar).
- Pruebas automáticas de base de datos, lógica, workflows y pantallas; corren en CI.

### Security
- Un vendedor podía ascenderse a admin con un UPDATE a su propio perfil (migración pendiente de aplicar).
- Los webhooks `/chat` y `/crm-event` de n8n exigen un encabezado secreto (requiere reimportar).
- Los logs de automatizaciones solo los lee un admin (migración pendiente de aplicar).
- Se quitó de la documentación el dominio del túnel y la variable `VITE_N8N_WEBHOOK_SECRET`.
- Dependencias actualizadas: Vite 5 a 8 y parches con avisos de seguridad.

### Fixed
- Con más de 1.000 registros, los totales del dashboard y de Ventas salían menores a los reales: se sumaban en el navegador y Supabase entrega 1.000 filas por consulta. Ahora los calcula la base (migración pendiente de aplicar; va antes que el frontend).
- "Ventas Cerradas" mostraba 0 en el dashboard después de la animación.
- Las fechas de cierre se veían un día antes en Chile y las tareas vencidas de un negocio no se marcaban.
- Editar una tarea borraba su descripción y su responsable.
- El segundo vendedor no podía crear cotizaciones: el correlativo se repetía.
- Un admin no veía empresas ni perfiles de su equipo, ni podía asignar tareas.
- El aviso de prospecto prioritario nunca llegaba: escuchaba INSERT y el puntaje llega en un UPDATE.
- El panel de agentes mostraba "Activo" fijo; ahora lee la tabla.
- La tasa de cierre contaba negocios abiertos como perdidos.
- En WhatsApp, un mensaje nuevo reemplazaba el nombre del contacto por su número.
- Los prompts a Gemini se enviaban con `{{ }}` literal en los workflows: faltaba el prefijo `=`.
- La IA no podía guardar un puntaje 0: se convertía en 50.
- Las notas de un prospecto se guardaban pero no se mostraban.

### Removed
- Tarjeta "Plan Profesional" de Configuración: anunciaba un plan y una fecha de cobro que no existen.
- `QuoteForm.vue`, un formulario de relleno sin ruta. Las cotizaciones se crean desde el modal de Cotizaciones.

## [1.0.0] - 2026-06-19
### Added
- Complete design system: Orbit components, GSAP transitions, dark theme (Phases 1-2)
- Provider Settings with Supabase integration (Phase 2)
- Automation Center with real-time toggle verified by SQL (Phase 3)
- AI Lead Qualifier: Gemini 2.5 Flash via n8n webhook (Phase 4)
- Sales Intelligence UI: `ai_score`, `ai_category`, `ai_summary`, `ai_next_step` in LeadDetailView (Phase 5)
- Supabase Realtime global activity feed (Phase 6)
- GitHub CI pipeline (Phase 6)
