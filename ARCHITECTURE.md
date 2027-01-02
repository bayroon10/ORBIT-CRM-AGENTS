# Orbit CRM — Architecture

## System Overview

```text
  Browser (Vue 3 + Vite)
       │  anon key + RLS
       ▼
  Supabase (Postgres + Auth + Realtime)
       │  service_role key (ONLY in n8n)
       ▼
  n8n (Docker) ──► Gemini 2.5 Flash API
       │
       ▼
  automation_logs (Supabase)
```

## Why `service_role` only in n8n?

The `service_role` key bypasses Row Level Security (RLS) entirely. It is never exposed to the frontend because if it were, any user inspecting the browser's network requests could retrieve the key and read or mutate the entire database. Instead, the frontend uses the `anon` key, which is restricted by RLS policies so users only access their own data. n8n safely runs in a secured backend environment (Docker) and handles administrative operations using the `service_role` key securely.

## Data Model

| Table | Description | RLS Policy Summary |
|-------|-------------|--------------------|
| `profiles` | User profiles associated with Auth accounts. | Admins see all; users see and edit their own. |
| `companies` | Companies and organizations records. | Users access companies associated with their deals. |
| `leads` | Individual contacts and prospects. | Sellers read and manage only their assigned leads. |
| `deals` | Sales opportunities linked to companies/leads. | Sellers read and manage only their assigned deals. |
| `tasks` | Action items tied to leads or deals. | Tasks are scoped and visible only to the assigned user. |
| `activities` | Global and entity-specific audit trail feed. | Read-only for sellers; Admins can manage. |
| `provider_settings` | Configurations for external integrations. | Read-only for sellers; Admins can edit. |
| `automations` | Workflow configuration and rules logic. | Read-only for sellers; Admins can edit. |
| `automation_logs` | Execution history of n8n automations. | Insert-only via `service_role` in n8n. |

## AI Lead Scoring Pipeline

1. **Trigger:** User clicks "Re-analizar" in `LeadDetailView`.
2. **Request:** Frontend invokes the `quick-processor` Edge Function with the user's session; the function adds the webhook secret and calls n8n. The secret never reaches the browser.
3. **Data Retrieval:** n8n retrieves the lead's data from Supabase (bypassing RLS via `service_role`).
4. **AI Processing:** n8n constructs a prompt and calls the Gemini 2.5 Flash API.
5. **Data Update:** n8n updates the `leads` table with the results (`ai_score`, `ai_category`, `ai_summary`, `ai_next_step`, `ai_analyzed_at`).
6. **Audit Trail:** n8n writes an execution log to the `automation_logs` table.
7. **Frontend Update:** Frontend UI reads the updated lead record via a standard SELECT query.

New leads take the same path without a click. Because the score arrives after the row exists, the UI listens for `UPDATE` events, not only `INSERT`.

## Demo Mode

`npm run demo` swaps the transport of `supabase-js` and nothing else:

```text
  Views and services (unchanged)
       │
  supabase-js (unchanged)
       │ fetch                    │ WebSocket
       ▼                          ▼
  src/demo/server.js         src/demo/realtime.js
  Auth + REST → SQL          NOTIFY → postgres_changes
       └──────────► PGlite ◄──────┘
          supabase/migrations/*.sql + seed.sql
```

Each request runs in a transaction with `SET LOCAL ROLE` and the JWT claims, as PostgREST does, so RLS applies. `tests/db` and `tests/app` use the same pieces.

## Design System

- **`OrbitModal`**: Core modal component utilizing `Teleport` and `Transition`.
- **`OrbitPageHeader`**: Standardized header layout with title, breadcrumbs, and actions.
- **`OrbitEmptyState`**: UI component for displaying "No data" feedback.
- **`BaseBadge`**: Reusable primitive for colored tag indicators.
- **`BaseCard`**: Generic container component with consistent shadow and padding.

## n8n Workflows

- **Lead Qualifier**: Triggered via a webhook. It fetches lead data, evaluates the quality using Gemini 2.5 Flash, assigns an AI score, and logs the execution.
- **Deal Risk** (`sub_deal_risk`): Reads a deal with its tasks and activities, and stores a risk score with its main factor.
- **Weekly Summary** (`sub_weekly_summary`): Aggregates the week and publishes a report to the activity feed.
- **Orchestrator**: Routes chat messages and CRM events to the sub-workflows. Its webhooks require a secret header.

## Database Migrations

To ensure the database schema evolves in a controlled and versioned manner, we use a migration system.

- **Location**: `supabase/migrations/`, named with a timestamp. `database/migrations/` holds two older manual files, kept as history.
- **Before applying**: `npm run test:db` runs every migration from scratch and checks policies and triggers.
- **Application**: `supabase db push`, after a backup.

This approach provides a clear audit trail of schema changes and ensures consistency across development and potential future production environments.
