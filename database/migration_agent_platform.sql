-- ============================================================
-- Daymark Enterprise AI Agent Platform Migration
-- Adds: inbox_emails, daily_reports, agent_command_logs,
--       and enriches acquisition_leads for multi-platform outreach
-- ============================================================
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ── 1. Inbox Emails (IMAP Sync + AI Triage) ─────────────────
CREATE TABLE IF NOT EXISTS inbox_emails (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    message_id      TEXT UNIQUE,
    thread_id       TEXT,
    from_name       TEXT,
    from_email      TEXT NOT NULL,
    to_email        TEXT,
    subject         TEXT NOT NULL DEFAULT '(No subject)',
    body_preview    TEXT,
    body_text       TEXT,
    received_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    folder          TEXT NOT NULL DEFAULT 'INBOX',
    is_read         BOOLEAN NOT NULL DEFAULT FALSE,
    category        TEXT NOT NULL DEFAULT 'general',
    -- lead | client | urgent | internal | billing | newsletter | spam | general
    priority        TEXT NOT NULL DEFAULT 'normal',
    -- urgent | high | normal | low
    ai_summary      TEXT,
    draft_reply     TEXT,
    status          TEXT NOT NULL DEFAULT 'new',
    -- new | triaged | draft_ready | replied | archived
    linked_lead_id  UUID REFERENCES acquisition_leads(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inbox_emails_received ON inbox_emails(received_at DESC);
CREATE INDEX IF NOT EXISTS idx_inbox_emails_category ON inbox_emails(category);
CREATE INDEX IF NOT EXISTS idx_inbox_emails_status   ON inbox_emails(status);

-- ── 2. Daily Executive Reports ──────────────────────────────
CREATE TABLE IF NOT EXISTS daily_reports (
    id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    report_date       DATE NOT NULL DEFAULT CURRENT_DATE,
    period            TEXT NOT NULL DEFAULT 'daily',
    -- morning | evening | daily | manual
    title             TEXT NOT NULL,
    executive_summary TEXT,
    metrics           JSONB NOT NULL DEFAULT '{}'::jsonb,
    sections          JSONB NOT NULL DEFAULT '{}'::jsonb,
    emailed_to        TEXT,
    emailed_at        TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_daily_reports_date ON daily_reports(report_date DESC, created_at DESC);

-- ── 3. Command Agent Logs ───────────────────────────────────
CREATE TABLE IF NOT EXISTS agent_command_logs (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id     UUID REFERENCES users(id) ON DELETE SET NULL,
    command     TEXT NOT NULL,
    response    TEXT,
    tools_used  JSONB NOT NULL DEFAULT '[]'::jsonb,
    status      TEXT NOT NULL DEFAULT 'completed',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agent_cmd_created ON agent_command_logs(created_at DESC);

-- ── 4. Enhance Acquisition Leads (Multi-platform, no Telegram needed) ──
ALTER TABLE acquisition_leads
    ADD COLUMN IF NOT EXISTS platform TEXT NOT NULL DEFAULT 'linkedin',
    ADD COLUMN IF NOT EXISTS headline TEXT,
    ADD COLUMN IF NOT EXISTS website TEXT,
    ADD COLUMN IF NOT EXISTS score_reason TEXT,
    ADD COLUMN IF NOT EXISTS draft_subject TEXT,
    ADD COLUMN IF NOT EXISTS draft_body TEXT,
    ADD COLUMN IF NOT EXISTS last_error TEXT;
