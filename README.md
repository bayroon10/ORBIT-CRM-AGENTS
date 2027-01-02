<div align="center">
  <img src="./img/3_deals.png" alt="Orbit CRM pipeline board" width="100%">

  <h1>Orbit CRM</h1>

  <p><strong>A sales CRM where AI agents score leads and flag deals at risk,<br>and the database, not the UI, decides who sees what.</strong></p>

  <p>
    <img src="https://img.shields.io/badge/Vue-3-success" alt="Vue 3">
    <img src="https://img.shields.io/badge/Supabase-Postgres_+_RLS-green" alt="Supabase">
    <img src="https://img.shields.io/badge/n8n-1.72.0-red" alt="n8n">
    <img src="https://img.shields.io/badge/AI-Gemini_2.5_Flash-blue" alt="Gemini 2.5 Flash">
  </p>
</div>

## Try it in one command

```bash
git clone https://github.com/bayroon10/ORBIT-CRM-AGENTS.git
cd ORBIT-CRM-AGENTS
npm install
npm run demo
```

You need a current Node.js 22 or 24. No account, no `.env`, no Docker. Open the URL that Vite prints and choose who to sign in as:

- **Camila, administrator:** the whole team's pipeline, the agents and the settings.
- **Diego, sales rep:** only his own leads, deals and tasks.

Switch between them and the data changes, because the demo runs the project's real migrations and Row Level Security policies on a Postgres compiled to WebAssembly, inside your browser tab. The data is fictional, resets on reload, and AI scoring is simulated with fixed rules.

## What it does

| | |
|---|---|
| **Pipeline** | Kanban board for deals, plus leads, companies, tasks and quotes. Calls, notes, emails and meetings are logged on each lead and deal |
| **Forecast** | Expected revenue by month, weighted by probability and adjusted by the AI risk score, with a list of the deals to look at today and why |
| **AI agents** | Score new leads, assess deal risk, write a weekly summary, answer questions and create leads from chat |
| **Live updates** | Activity feed and an alert when a lead is scored as high priority |
| **Roles** | Sales reps work on their own records, administrators see the team |

## How it works

```text
  Browser (Vue 3)
      │  public key + user session
      ▼
  Supabase: Postgres + Auth + Realtime  ◄── Row Level Security filters every query
      ▲
      │  service_role key (never leaves the server)
  n8n workflows  ──►  Gemini 2.5 Flash
```

The UI never calls Gemini or n8n directly. It asks an Edge Function, which adds the webhook secret on the server. The agents write their results to Postgres, and the UI receives them through Realtime.

## Decisions worth explaining

### The database enforces permissions

Hiding a button is not security: anyone can open the console and call the API. RLS is enabled on every table, so a request that skips the UI gets the same answer.

This is also where the most serious bug was. Users could update their own profile, and the policy did not restrict which columns:

```sql
-- What any sales rep could run from the browser console
UPDATE profiles SET role = 'admin' WHERE id = auth.uid();
```

An earlier fix had closed the same hole at sign-up, but not here. A column-level `REVOKE` would not work, because in Supabase administrators and sales reps share one Postgres role. The fix is a [trigger](./supabase/migrations/20261224000000_fix_role_escalation_and_integrity.sql) that rejects changes to `role` and `tenant_id` unless the caller is an administrator. The [test](./tests/db/security.test.js) attempts the attack.

### The demo replaces the network, not the app

The usual way to build a demo is to mock the services, but then the demo proves nothing about the real code. Here `supabase-js` and every view stay untouched, and only its transport changes: `fetch` goes to a [small PostgREST-to-SQL translator](./src/demo/postgrest.js) and the WebSocket to a [local change feed](./src/demo/realtime.js) that re-checks RLS for each subscriber.

- **What it gains:** the same backend powers the tests, so security rules run on real Postgres in CI without Docker.
- **What it costs:** the translator covers only the operators this app uses. It throws on anything else, because a silently ignored filter would return too much data.

A normal build contains none of it: the demo is behind a build-time constant and a dynamic import.

### The forecast shows its reasoning

```text
weighted = value × probability
adjusted = weighted × (1 − 0.5 × risk / 100)
```

Risk counts for half because part of it is already in the probability the sales rep entered; subtracting it in full would count the same bad news twice. That 0.5 is a judgment call, not a trained parameter, so it is a [named constant](./src/utils/forecast.js) and the screen explains it. Deals without an AI score are not adjusted, overdue deals are kept out of the current month, and a missing probability is flagged instead of hidden.

### `updated_at` ignores the AI

The risk agent measures how long a deal has been quiet by reading `updated_at`. If saving its own score moved that date, each analysis would make an abandoned deal look active. The trigger skips the columns that agents write.

### Totals are added up in the database

The dashboard used to download rows and add them up in the browser. Supabase returns at most 1,000 rows per query, with no error, so with 1,200 sales the total was too low and looked right. Dashboard and Sales now read one row from a [view](./supabase/migrations/20270102000000_crm_totals_view.sql).

The view is declared with `security_invoker`. Without it, a Postgres view runs with its owner's permissions, and every sales rep would see the whole team's totals. A [test](./tests/db/totals.test.js) checks that they don't.

### Workflows are code, so they have tests

The n8n files looked right, but the prompts were missing the `=` prefix that n8n needs to evaluate an expression. As written, Gemini would receive the text `{{ $json.full_name }}` instead of the lead's name, with no error anywhere. [`workflows.test.js`](./tests/unit/workflows.test.js) now reads the exported JSON and checks expressions, webhook authentication and prompts containing quotes and line breaks.

## Tests

```bash
npm test          # everything
npm run test:db   # policies and triggers, on the real migrations
```

| Suite | What it covers |
|---|---|
| `tests/db` | Role escalation, isolation between sales reps, totals, quote numbering, triggers |
| `tests/unit` | Forecast, dates in Chile's time zone, demo backend, n8n workflows |
| `tests/app` | The full app in jsdom: sign in, open each main screen, create and edit records. Fails on any console error or Vue warning |

They do not cover visual layout, the live n8n and Gemini services, or Supabase's hosted Auth.

## Known limits

- One organization per installation. Some tables have a `tenant_id`, but [multi-tenancy](./docs/rfc/RFC-0002-multi-tenancy.md) is only designed.
- The `quick-processor` Edge Function is deployed in Supabase and is not in this repository yet.
- The chat agent reads with `service_role`, so it must stay limited to administrators.
- The pipeline board and the forecast read at most 1,000 deals, Supabase's default limit per query.

## Run it with your own Supabase

1. Copy `.env.example` to `.env` and fill in your project's URL and public key.
2. Apply the files in `supabase/migrations` with `supabase db push`. `20260722115547` copies legacy rows and does nothing on an empty database.
3. Create the trigger that adds a profile for each new user (it lives in the `auth` schema, so the schema dump does not include it):

   ```sql
   CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
   FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
   ```
4. Run `npm run dev`.

For the agents, start n8n with `docker-compose up -d`, import `n8n/workflows/orchestrator.json` and the `sub_*.json` files, assign the Supabase and Gemini credentials, and follow [Webhook setup](./WEBHOOK_SETUP.md).

## Stack

Vue 3, Vue Router, Vite, Tailwind CSS and GSAP on the front end. Supabase (Postgres, Auth, Realtime, Edge Functions) on the back end. n8n and Gemini 2.5 Flash for the agents. Vitest and PGlite for tests and the demo.

## More documentation

[Architecture](./ARCHITECTURE.md) · [Deployment](./DEPLOY.md) · [Data contracts](./docs/DATA_CONTRACTS.md) · [How it was built](./docs/WORKFLOW.md) · [n8n rules](./SKILL_N8N.md) · [Security](./.github/SECURITY.md) · [Changelog](./CHANGELOG.md)

MIT License.
