<div align="center">
  <img src="./img/1_dashboard.png" alt="Orbit CRM Dashboard" width="100%">
  
  <h1>Orbit CRM</h1>
  
  <p><strong>Sales CRM with AI agents for lead scoring and deal-risk review</strong></p>
  
  <p>
    Personal full stack project. Orbit CRM manages leads, deals, companies and tasks, and uses n8n workflows with the Google Gemini API to score incoming leads, flag deals at risk, answer questions about CRM data and write a weekly summary.
  </p>

  <div>
    <img src="https://img.shields.io/badge/Vue-3-success" alt="Vue 3">
    <img src="https://img.shields.io/badge/Supabase-Realtime-green" alt="Supabase Realtime">
    <img src="https://img.shields.io/badge/n8n-1.72.0-red" alt="n8n">
    <img src="https://img.shields.io/badge/AI-Gemini_2.5_Flash-blue" alt="Gemini">
    <img src="https://img.shields.io/badge/Docker-Compose-2496ED" alt="Docker">
    <img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT">
  </div>
</div>

---

## 🌟 Features

### 🤖 AI agents (n8n + Gemini)
An **orchestrator** workflow receives three kinds of input and routes each one to a sub-workflow:

| Input | Sub-workflow | What it does |
|-------|--------------|--------------|
| `/crm-event` webhook (new lead) | **Lead Qualifier** | Scores the lead 0–100, labels it Hot/Warm/Cold and suggests a next action. |
| `/crm-event` webhook (deal event) | **Deal Risk** | Reviews stagnation, overdue tasks and inactivity and writes a risk score. |
| `/chat` webhook | Any of the five, chosen by Gemini | Gemini classifies the message intent; the orchestrator then runs **Query CRM**, **Create Lead** from chat, or one of the workflows above. |
| Weekly schedule | **Weekly Summary** | Collects KPIs from Supabase and writes a summary to the activity feed. |

Each run is logged in the `automation_logs` table, and sub-workflows have error triggers.

### ⚡ Real-time activity feed
Built with Supabase `postgres_changes`: interactions, deal changes and AI results appear without polling. Leads with score ≥ 70 show a toast notification.

### 🔐 Security
- **Roles:** Admin and Seller access separated with Supabase Row Level Security (RLS).
- **Secrets stay server-side:** AI calls and `service_role` mutations run inside n8n; the frontend only uses the anon key.
- **No secrets in git:** `.env` and `.env.n8n` are ignored; `.env.example` files document the variables.

### 🌐 Webhook tunnel
ngrok runs as a Docker service next to n8n with a free static domain, so webhook URLs don't change between restarts.

### 🎨 UI
Dark theme with Tailwind CSS tokens and GSAP animations.

---

## 👤 My role and what I learned

I built this project on my own: data model and RLS policies in Supabase, the Vue 3 frontend, and the n8n workflows. Main things I learned:

- Designing a database with row-level permissions per role.
- Splitting one large automation into an orchestrator plus small sub-workflows that are easier to test and debug.
- Writing prompts that return structured JSON and validating it before saving.
- Keeping API keys out of the frontend and out of the repository.

---

## 📸 Platform Walkthrough

### 1. Unified Sales Dashboard
High-level view of your pipeline, revenue metrics, and active opportunities.
<img src="./img/1_dashboard.png" alt="Dashboard View">

### 2. Intelligent Lead Management
Leads are scored by the Lead Qualifier workflow. AI badges show Hot/Warm/Cold priority in real time.
<img src="./img/2_leads.png" alt="Leads View">

### 3. Deal Pipeline & Risk Assessment
Full pipeline tracking with AI risk scores written by the Deal Risk workflow.
<img src="./img/3_deals.png" alt="Deals View">

### 4. Company & Account Tracking
Unified view of customer organizations linked to their deals, tasks, and activities.
<img src="./img/4_companies.png" alt="Companies View">

### 5. Task Management
Never miss a follow-up. Tasks are tied directly to leads and deals with priority levels.
<img src="./img/5_tasks.png" alt="Tasks View">

### 6. Automation Center
Admin-only hub to monitor the AI workflows, check execution health, and review `automation_logs` entries.
<img src="./img/6_automations.png" alt="Automation Center View">

### 7. Settings & Configuration
Complete control over user profiles, webhook endpoints, and AI provider credentials.
<img src="./img/7_settings.png" alt="Settings View">

---

## 🏗️ Technology Stack

| Layer | Technologies |
|-------|-------------|
| **Frontend** | Vue 3 (Composition API), Vite 5, Vue Router 4 |
| **Styling** | Tailwind CSS 3, Custom CSS Variables |
| **Animations** | GSAP 3 |
| **Backend / Database** | Supabase (PostgreSQL, Auth, Realtime) |
| **Automation / Orchestration** | n8n 1.72.0 (Self-hosted Docker) |
| **AI Models** | Google Gemini 2.5 Flash |
| **Tunnel** | ngrok Static Domain (Docker service) |
| **CI** | GitHub Actions |

---

## 🚀 Quick Start

### 1. Clone the repository
```bash
git clone https://github.com/bayroon10/ORBIT-CRM-AGENTS.git
cd ORBIT-CRM-AGENTS
```

### 2. Install dependencies
```bash
npm install
```

### 3. Configure environment variables
```bash
cp .env.example .env
cp .env.n8n.example .env.n8n
```

Fill out `.env` with your Supabase credentials:
```env
VITE_SUPABASE_URL=https://<YOUR_PROJECT>.supabase.co
VITE_SUPABASE_ANON_KEY=<YOUR_ANON_KEY>
VITE_N8N_WEBHOOK_URL=https://<YOUR_NGROK_DOMAIN>/webhook/lead-qualifier
VITE_N8N_WEBHOOK_SECRET=your_secure_secret_here
```

Fill out `.env.n8n` with your ngrok credentials:
```env
NGROK_DOMAIN=your-static-domain.ngrok-free.app
NGROK_AUTHTOKEN=your_ngrok_authtoken
WEBHOOK_URL=https://your-static-domain.ngrok-free.app
N8N_WEBHOOK_URL=https://your-static-domain.ngrok-free.app
```

### 4. Start the full stack
```bash
# Start n8n + ngrok tunnel (Docker)
docker-compose up -d

# Start Vue frontend (port 5173)
npm run dev
```

### 5. Import the n8n workflows
Import the sub-workflows first and the orchestrator last:
```bash
for f in sub_query_crm sub_create_lead sub_lead_qualifier sub_deal_risk sub_weekly_summary orchestrator; do
  docker cp n8n/workflows/$f.json orbit_n8n:/home/node/$f.json
  docker exec -u node orbit_n8n n8n import:workflow --input=/home/node/$f.json
done
```

Then open `http://localhost:5678`, configure the Supabase and Gemini credentials, check that the orchestrator points to the imported sub-workflows, and activate it.

---

## 📚 Documentation

- [Architecture & Data Model](./ARCHITECTURE.md)
- [Agent Specifications](./AGENTS.md)
- [Multi-Agent Development Workflow](./docs/WORKFLOW.md)
- [Data Contracts & Live Schema](./docs/DATA_CONTRACTS.md)
- [n8n Workflow Skills & Rules](./SKILL_N8N.md)
- [Webhook Setup](./WEBHOOK_SETUP.md)
- [Changelog](./CHANGELOG.md)
- [Contributing Guidelines](./CONTRIBUTING.md)

---

## 📄 License

This project is licensed under the MIT License. See the [LICENSE](LICENSE) file for details.
