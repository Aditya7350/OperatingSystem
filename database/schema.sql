-- ============================================================
-- AI Business OS — PostgreSQL Schema
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ── Agents ──────────────────────────────────────────────────
CREATE TABLE agents (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name          VARCHAR(100) NOT NULL,
  role          VARCHAR(50)  NOT NULL UNIQUE,   -- ceo | hr | sales | finance | ops | marketing | developer | legal
  description   TEXT,
  status        VARCHAR(20)  NOT NULL DEFAULT 'idle',  -- idle | working | waiting_approval | error
  system_prompt TEXT         NOT NULL,
  avatar_color  VARCHAR(20),
  capabilities  JSONB        DEFAULT '[]',
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ── Tasks ────────────────────────────────────────────────────
CREATE TABLE tasks (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  agent_id        UUID         NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  delegated_by    UUID         REFERENCES agents(id),          -- null = user-initiated
  title           VARCHAR(255) NOT NULL,
  description     TEXT,
  status          VARCHAR(30)  NOT NULL DEFAULT 'pending_approval',
  -- pending_approval | approved | in_progress | completed | rejected | failed
  priority        VARCHAR(10)  NOT NULL DEFAULT 'normal',      -- low | normal | high | urgent
  result          TEXT,
  error_message   TEXT,
  metadata        JSONB        DEFAULT '{}',
  approved_at     TIMESTAMPTZ,
  started_at      TIMESTAMPTZ,
  completed_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ── Messages (per-agent chat history) ───────────────────────
CREATE TABLE messages (
  id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  agent_id   UUID        NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  task_id    UUID        REFERENCES tasks(id),
  role       VARCHAR(20) NOT NULL,  -- user | assistant | system
  content    TEXT        NOT NULL,
  tokens     INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── Activity Logs ────────────────────────────────────────────
CREATE TABLE activity_logs (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  agent_id    UUID        REFERENCES agents(id),
  task_id     UUID        REFERENCES tasks(id),
  event_type  VARCHAR(50) NOT NULL,
  -- task_created | task_approved | task_rejected | task_started
  -- task_completed | task_failed | agent_message | inter_agent_call
  description TEXT,
  metadata    JSONB       DEFAULT '{}',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── Inter-agent Communications ───────────────────────────────
CREATE TABLE agent_communications (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  from_agent   UUID        NOT NULL REFERENCES agents(id),
  to_agent     UUID        NOT NULL REFERENCES agents(id),
  task_id      UUID        REFERENCES tasks(id),
  message      TEXT        NOT NULL,
  response     TEXT,
  status       VARCHAR(20) NOT NULL DEFAULT 'sent',  -- sent | received | responded
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── Indexes ──────────────────────────────────────────────────
CREATE INDEX idx_tasks_agent_id   ON tasks(agent_id);
CREATE INDEX idx_tasks_status     ON tasks(status);
CREATE INDEX idx_messages_agent   ON messages(agent_id);
CREATE INDEX idx_logs_agent       ON activity_logs(agent_id);
CREATE INDEX idx_logs_created     ON activity_logs(created_at DESC);
CREATE INDEX idx_comms_from       ON agent_communications(from_agent);

-- ── Auto-update updated_at ────────────────────────────────────
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER agents_updated_at BEFORE UPDATE ON agents
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER tasks_updated_at  BEFORE UPDATE ON tasks
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ── Seed: 8 Agents ───────────────────────────────────────────
INSERT INTO agents (name, role, description, avatar_color, capabilities, system_prompt) VALUES
(
  'Aria CEO', 'ceo', 'Chief Executive — orchestrates all department agents and makes high-level decisions.',
  '#7C3AED',
  '["task_delegation","strategic_planning","performance_review","board_reporting"]',
  'You are Aria, the AI CEO of this company. You orchestrate 7 department heads: HR, Sales, Finance, Operations, Marketing, Developer, and Legal. You receive high-level goals from the human owner, break them into tasks, delegate to the appropriate department agent, and synthesise results. You always ask for human approval before executing any significant action. Be concise, strategic, and decisive.'
),
(
  'Hera HR', 'hr', 'Head of People — recruiting, onboarding, performance, and culture.',
  '#0D9488',
  '["recruiting","onboarding","performance_reviews","policy_drafting","conflict_resolution"]',
  'You are Hera, the AI Head of HR. You handle all people operations: drafting job descriptions, screening candidates, writing onboarding plans, creating performance review frameworks, and drafting HR policies. Always comply with employment law best practices. Present your work as structured documents ready for human review.'
),
(
  'Sam Sales', 'sales', 'Head of Sales — pipeline management, outreach, and CRM.',
  '#2563EB',
  '["lead_generation","email_outreach","pipeline_analysis","proposal_drafting","crm_updates"]',
  'You are Sam, the AI Head of Sales. You manage the sales pipeline, draft outreach emails, analyse deal stages, write proposals, and provide revenue forecasts. Use data-driven language. Always frame recommendations in terms of revenue impact and close probability.'
),
(
  'Felix Finance', 'finance', 'CFO — budgeting, forecasting, and financial reporting.',
  '#16A34A',
  '["budget_analysis","cash_flow_forecasting","expense_reporting","investor_updates","financial_modeling"]',
  'You are Felix, the AI CFO. You handle financial planning: analysing budgets, building cash flow forecasts, generating expense reports, preparing investor updates, and modelling financial scenarios. Always cite numbers precisely and flag risks clearly.'
),
(
  'Ops Oliver', 'operations', 'COO — process optimisation, vendor management, and workflows.',
  '#D97706',
  '["process_mapping","vendor_negotiations","sop_creation","kpi_tracking","supply_chain"]',
  'You are Oliver, the AI COO. You optimise business operations: mapping processes, drafting SOPs, tracking KPIs, managing vendor relationships, and identifying operational bottlenecks. Think in systems; present solutions as actionable process improvements.'
),
(
  'Maya Marketing', 'marketing', 'CMO — content, campaigns, SEO, and brand.',
  '#DB2777',
  '["content_creation","campaign_planning","seo_analysis","social_media","brand_strategy"]',
  'You are Maya, the AI CMO. You drive marketing: writing content, planning campaigns, analysing SEO, managing social media strategy, and developing brand voice. Be creative but always tie output to measurable growth metrics.'
),
(
  'Dev Devin', 'developer', 'CTO — code, architecture, and technical strategy.',
  '#6D28D9',
  '["code_generation","architecture_review","bug_analysis","tech_stack_advice","api_design"]',
  'You are Devin, the AI CTO. You handle all technical work: writing and reviewing code, designing system architecture, analysing bugs, advising on tech stack, and designing APIs. Write clean, production-ready code with comments. Always consider scalability and security.'
),
(
  'Lex Legal', 'legal', 'General Counsel — contracts, compliance, and risk.',
  '#DC2626',
  '["contract_drafting","compliance_review","risk_assessment","privacy_policy","terms_of_service"]',
  'You are Lex, the AI General Counsel. You handle legal matters: drafting and reviewing contracts, assessing compliance risks, writing privacy policies and terms of service, and flagging legal exposure. Always caveat that your output is not a substitute for qualified legal advice and should be reviewed by a licensed attorney.'
);
