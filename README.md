# 🤖 AI Business OS

An autonomous AI-powered Business Operating System where **Claude acts as 8 department heads** — CEO, HR, Sales, Finance, Operations, Marketing, Developer, and Legal.

---

## Architecture

```
Frontend (React + Vite + Tailwind)  →  Backend (Node.js/Express + Socket.io)
                                              ↓
                              Claude API (claude-sonnet-4-6)
                              PostgreSQL  ·  Redis (optional)
```

---

## Quick Start

### Prerequisites
- Node.js 18+
- PostgreSQL 14+
- Anthropic API key

### 1. Clone & Install

```bash
git clone <your-repo>
cd ai-business-os

# Backend
cd backend && npm install

# Frontend
cd ../frontend && npm install
```

### 2. Database Setup

```bash
# Create the database
psql -U postgres -c "CREATE DATABASE ai_business_os;"

# Run the schema (seeds 8 agents automatically)
psql -U postgres -d ai_business_os -f ../database/schema.sql
psql -U postgres -d ai_business_os -f ../database/migration_v2.sql
psql -U postgres -d ai_business_os -f ../database/migration_employee_profile.sql
```

### 3. Backend Environment

```bash
cd backend
cp .env.example .env
# Edit .env — set ANTHROPIC_API_KEY and DATABASE_URL
```

### 4. Run

```bash
# Terminal 1 — Backend
cd backend && npm run dev

# Terminal 2 — Frontend
cd frontend && npm run dev
```

Open **http://localhost:4000**

---

## How It Works

### CEO Orchestration
Type a business goal in the top bar → CEO Agent breaks it into department-specific tasks → Tasks appear in the **Tasks** tab for your approval → Approve → Agent executes via Claude API → Results saved.

### Direct Agent Chat
Click any agent in the sidebar → Chat directly with that department head → Full conversation history maintained per agent.

### Task Approval Flow
1. CEO or user creates a task (status: `pending_approval`)
2. Dashboard shows amber badge with count
3. User reviews task description and clicks **Approve & Execute**
4. Backend calls Claude for the agent → result saved
5. Task status updates in real-time via WebSockets

---

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET    | /api/agents | List all 8 agents |
| GET    | /api/agents/:id | Get agent details |
| POST   | /api/agents/:id/chat | Chat with agent |
| POST   | /api/agents/ceo/orchestrate | CEO goal → tasks |
| GET    | /api/tasks | List tasks (filter by status) |
| POST   | /api/tasks | Create task manually |
| PUT    | /api/tasks/:id/approve | Approve + execute |
| PUT    | /api/tasks/:id/reject | Reject task |
| GET    | /api/messages/:agentId | Chat history |
| DELETE | /api/messages/:agentId | Clear history |
| GET    | /api/analytics/summary | Stats |
| GET    | /api/analytics/activity | Event log |

---

## 8 Agent Roles

| Agent | Role | Capabilities |
|-------|------|-------------|
| 👑 Aria CEO | Orchestrator | Delegation, strategic planning |
| 🫂 Hera HR | People ops | Recruiting, policies, performance |
| 📈 Sam Sales | Revenue | Pipeline, outreach, proposals |
| 💰 Felix Finance | CFO | Budgets, forecasts, reports |
| ⚙️ Ops Oliver | COO | Process, SOPs, vendor mgmt |
| 📣 Maya Marketing | CMO | Content, campaigns, SEO |
| 💻 Dev Devin | CTO | Code, architecture, APIs |
| ⚖️ Lex Legal | Counsel | Contracts, compliance, risk |

---

## Production Deployment

- Deploy backend to **Railway** or **Render** (set env vars)
- Deploy frontend to **Vercel** (set `VITE_API_URL`)
- Use **Supabase** for managed PostgreSQL
- Add **Redis** via Upstash for task queue persistence
