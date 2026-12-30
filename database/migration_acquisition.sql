CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS acquisition_leads (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    title TEXT,
    company TEXT,
    city TEXT,
    linkedin_url TEXT,
    ig_handle TEXT,
    email TEXT,
    followers INTEGER DEFAULT 0,
    posts_per_week INTEGER DEFAULT 0,
    has_website BOOLEAN DEFAULT FALSE,
    lead_score INTEGER DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'new',
    touches INTEGER NOT NULL DEFAULT 0,
    last_touch_at TIMESTAMPTZ,
    next_action_at TIMESTAMPTZ,
    cal_event_id TEXT,
    source TEXT NOT NULL DEFAULT 'live',
    notes JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE acquisition_leads
    ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'live';

UPDATE acquisition_leads
SET source = 'demo'
WHERE linkedin_url LIKE 'https://linkedin.com/in/demo-founder-%';

CREATE UNIQUE INDEX IF NOT EXISTS uq_acquisition_lead_linkedin
    ON acquisition_leads (linkedin_url)
    WHERE linkedin_url IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_acquisition_leads_status
    ON acquisition_leads (status);

CREATE TABLE IF NOT EXISTS acquisition_runs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    agent TEXT NOT NULL,
    status TEXT NOT NULL,
    input_count INTEGER NOT NULL DEFAULT 0,
    output_count INTEGER NOT NULL DEFAULT 0,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    error TEXT,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS acquisition_messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    lead_id UUID NOT NULL REFERENCES acquisition_leads(id) ON DELETE CASCADE,
    channel TEXT NOT NULL DEFAULT 'email',
    subject TEXT,
    body TEXT NOT NULL,
    direction TEXT NOT NULL DEFAULT 'outbound',
    touch_number INTEGER NOT NULL DEFAULT 1,
    provider_message_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS acquisition_calls (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    lead_id UUID NOT NULL REFERENCES acquisition_leads(id) ON DELETE CASCADE,
    starts_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ NOT NULL,
    google_event_id TEXT,
    meet_link TEXT,
    status TEXT NOT NULL DEFAULT 'scheduled',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
