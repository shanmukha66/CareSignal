# CareSignal

CareSignal is a real-time ward command center for nurses and emergency care teams. It keeps patient records in Butterbase, builds searchable clinical context, monitors live ward activity, and exposes the same workflow through a web dashboard and Telegram bot.

The project was built for an agent-native hackathon around a practical healthcare operations problem: nurses need a fast way to see who is deteriorating, where patients are assigned, what changed recently, and what context matters before an emergency handoff.

> CareSignal is a decision-support demo. It organizes patient context and highlights risk signals, but it does not diagnose, prescribe, or replace clinical judgment.

## Features

- Real-time ward dashboard with active patients, outpatients, room status, risk watch, and live activity.
- Butterbase-backed patient profiles, contacts, health events, clinical documents, RAG chunks, incident reports, agent events, and ward movements.
- Telegram bot for nurse-friendly commands such as `/status`, `/predict`, `/live`, `/inpatients`, `/outpatients`, `/risk`, and patient questions.
- Early-warning prediction layer based on acuity, live status changes, recent notes, symptoms, medications, and clinical context.
- Background ward agents that can admit patients, update patient states, generate emergency incidents, and monitor risk signals.
- Optional Evermind / EverOS memory sync for local memory search over patient context.
- Optional Spectrum / Photon WhatsApp bridge for vendor demos.

## Architecture

```mermaid
flowchart LR
  Nurse["Nurse or Care Team"] --> Web["Next.js Ward Dashboard"]
  Nurse --> Telegram["Telegram Bot"]

  Web --> API["Next.js API Routes"]
  Telegram --> API
  Agents["Background Ward Agents"] --> API

  API --> Butterbase["Butterbase Backend\nDatabase, API, Auth-ready storage"]
  API --> RAG["CareSignal RAG Store\nrag_chunks table"]
  API --> EverOS["Evermind / EverOS\nOptional local memory search"]
  API --> LLM["OpenAI-compatible LLM Gateway\nOptional intent and handoff reasoning"]

  Butterbase --> DashboardData["Patients, contacts, events,\ndocuments, movements, incidents"]
  RAG --> Context["Patient-specific retrieval context"]
  EverOS --> Context
  LLM --> Telegram
  LLM --> Web
```

## Data Flow

1. A patient is created from the dashboard, Telegram, or a background admission agent.
2. CareSignal writes structured records to Butterbase.
3. Patient profile notes, health events, and documents are also stored as searchable RAG chunks.
4. The web dashboard reads live patient state from the API.
5. Telegram commands call the same API, so nurses see the same state from chat.
6. The prediction endpoint scores active patients and returns near-term watch reasons.
7. Ward agents can create movements, emergency incidents, and monitoring events.

## Tech Stack

- Next.js 14
- React 18
- TypeScript
- Butterbase backend API
- Telegram Bot API
- Optional Evermind / EverOS memory server
- Optional OpenAI-compatible LLM gateway such as OpenRouter or Butterbase AI gateway
- Optional Spectrum / Photon WhatsApp bridge

## Getting Started

```bash
git clone https://github.com/shanmukha66/CareSignal.git
cd CareSignal
npm install
cp .env.example .env.local
```

Fill `.env.local` with your own credentials. Do not commit `.env.local`.

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Environment Variables

Required for the real Butterbase data path:

```bash
BUTTERBASE_API_BASE=https://api.butterbase.ai
BUTTERBASE_APP_ID=
BUTTERBASE_SERVICE_KEY=
BUTTERBASE_RAG_COLLECTION=care-docs
```

Optional Evermind / EverOS memory server:

```bash
EVEROS_BASE_URL=http://127.0.0.1:8000/api/v1
```

Optional LLM gateway:

```bash
AI_GATEWAY_BASE_URL=https://openrouter.ai/api/v1
AI_GATEWAY_API_KEY=
AI_GATEWAY_MODEL=openrouter/free
```

Telegram bot:

```bash
TELEGRAM_BOT_TOKEN=
TELEGRAM_ALERT_CHAT_ID=
```

Background simulation controls:

```bash
MONITOR_INTERVAL_MS=30000
ADMISSION_INTERVAL_MS=180000
ADMISSION_MAX_PATIENTS=100
WARD_MONITOR_INTERVAL_MS=5000
WARD_EMERGENCY_EVERY_MS=300000
WARD_STATE_INTERVAL_MS=30000
```

Optional Spectrum / Photon WhatsApp bridge:

```bash
CARESIGNAL_APP_URL=http://localhost:3000
PHOTON_PROJECT_ID=
PHOTON_PROJECT_SECRET=
WHATSAPP_ACCESS_TOKEN=
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_APP_SECRET=
```

## Butterbase Setup

The app expects the schema described in [butterbase.schema.json](./butterbase.schema.json).

Core tables:

- `patients`
- `emergency_contacts`
- `health_events`
- `documents`
- `rag_chunks`
- `incidents`
- `incident_outputs`
- `agent_events`
- `ward_movements`

Butterbase is used for:

- Patient and contact storage
- Live ward state
- Clinical timeline events
- RAG chunk persistence
- Incident and generated handoff history
- Agent activity audit trail

## Evermind / EverOS

Evermind / EverOS is optional for local memory search. When running, CareSignal can sync memory events and query them alongside Butterbase RAG chunks.

```bash
everos init
everos server start
```

Then verify:

```bash
curl http://127.0.0.1:8000/health
```

## Telegram Bot

Start the web app first, then run:

```bash
npm run telegram:agent
```

Useful commands:

- `/status` - ward counts and top risk patients
- `/predict` - early-warning watchlist
- `/live` - latest ward movement and incident updates
- `/inpatients` - active admitted patients
- `/outpatients` - discharged, deceased, or left-hospital records
- `/risk` - compact risk summary
- `/recent` - recent ward activity
- `/emergencies` - emergency watchlist
- `what is happening with Iris?` - fuzzy patient lookup and context retrieval
- `Elena oxygen 89 heart rate 128 confused` - adds vitals-style note and can trigger a handoff

The Telegram bot uses deterministic rules first. If `AI_GATEWAY_API_KEY` is configured, it can use the LLM gateway for more flexible intent parsing.

## Background Agents

Run only the agents you need for a demo or local testing:

```bash
npm run admit:bulk50
npm run admit:patients
npm run monitor:patients
npm run ward:orchestrator
npm run ward:state
npm run ward:emergency-loop
```

Recommended demo setup:

1. `npm run dev`
2. `npm run telegram:agent`
3. `npm run ward:state`
4. `npm run ward:orchestrator`

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Next.js development server |
| `npm run build` | Create a production build |
| `npm run start` | Run the production server |
| `npm run telegram:agent` | Start Telegram polling bot |
| `npm run admit:bulk50` | Seed up to 50 realistic patients |
| `npm run admit:patients` | Continuously admit patients on an interval |
| `npm run monitor:patients` | Monitor patient timelines for risk signals |
| `npm run ward:orchestrator` | Run ward-level monitoring and emergency generation |
| `npm run ward:state` | Randomly update ward status, rooms, and outcomes |
| `npm run ward:emergency-loop` | Generate periodic emergency scenarios |
| `npm run spectrum:whatsapp` | Start optional Spectrum WhatsApp bridge |

## Repository Hygiene

This repository intentionally excludes:

- `.env.local` and all real API keys
- `node_modules`
- `.next` build output
- local logs and pid files
- TypeScript build cache

Use `.env.example` as the safe template for local development.

## Submission Assets

Hackathon submission notes and the 3-slide deck are in [outputs/submission](./outputs/submission).

## License

This project is provided as a hackathon prototype. Add an explicit license before using it in production or distributing it broadly.
