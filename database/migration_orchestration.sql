-- ============================================================
-- AI Business OS v2 — Orchestration Engine Migration
-- Enables: AI agents auto-assign tasks to human employees
-- Run: psql or pgAdmin
-- ============================================================

-- ── 1. EMPLOYEE SKILLS (for smart matching) ──────────────────
CREATE TABLE IF NOT EXISTS employee_skills (
    id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    skill         VARCHAR(100) NOT NULL,        -- e.g. "writing", "design", "sales", "coding"
    proficiency   INTEGER DEFAULT 3 CHECK (proficiency BETWEEN 1 AND 5),  -- 1=beginner, 5=expert
    department    VARCHAR(50),                  -- matches agent role: hr, sales, finance, etc.
    created_at    TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(user_id, skill)
);

-- ── 2. TASK BRIEFINGS (agent's detailed instructions to employee) ─
CREATE TABLE IF NOT EXISTS task_briefings (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    assignment_id   UUID NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
    agent_id        UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    task_id         UUID REFERENCES tasks(id) ON DELETE CASCADE,
    briefing        TEXT NOT NULL,               -- full instructions from AI agent
    expected_output TEXT,                        -- what employee should deliver
    reference_data  JSONB DEFAULT '{}',          -- links, past examples, resources
    deadline_reason TEXT,                        -- why this deadline was chosen
    priority_reason TEXT,                        -- why this priority
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(assignment_id)
);

-- ── 3. AGENT REVIEWS (AI reviews submitted work) ─────────────
CREATE TABLE IF NOT EXISTS agent_reviews (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    assignment_id   UUID NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
    agent_id        UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    reviewer_type   VARCHAR(20) DEFAULT 'agent',  -- agent | admin
    score           INTEGER CHECK (score BETWEEN 0 AND 100),
    verdict         VARCHAR(30) NOT NULL,         -- approved | needs_revision | escalate
    feedback        TEXT NOT NULL,
    strengths       TEXT,
    improvements    TEXT,
    revision_notes  TEXT,
    created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ── 4. LIVE PERFORMANCE SCORES ───────────────────────────────
CREATE TABLE IF NOT EXISTS performance_scores (
    id                    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id               UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    current_score         NUMERIC(4,1) DEFAULT 75.0,   -- 0-100, starts at 75
    tasks_completed       INTEGER DEFAULT 0,
    tasks_on_time         INTEGER DEFAULT 0,
    tasks_late            INTEGER DEFAULT 0,
    avg_agent_rating      NUMERIC(4,1) DEFAULT 0,      -- avg of agent review scores
    current_workload      INTEGER DEFAULT 0,           -- pending assignments count
    availability_status   VARCHAR(20) DEFAULT 'available', -- available | busy | on_leave | offline
    updated_at            TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(user_id)
);

-- Initialize performance scores for all existing employees
INSERT INTO performance_scores (user_id, current_score)
SELECT id, 75.0 FROM users WHERE role = 'employee'
ON CONFLICT (user_id) DO NOTHING;

-- ── 5. ORCHESTRATION SESSIONS (track a full orchestration cycle) ─
CREATE TABLE IF NOT EXISTS orchestration_sessions (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    goal            TEXT NOT NULL,
    initiated_by    UUID NOT NULL REFERENCES users(id),
    ceo_plan        JSONB DEFAULT '{}',          -- full plan from CEO agent
    total_tasks     INTEGER DEFAULT 0,
    tasks_assigned  INTEGER DEFAULT 0,
    tasks_completed INTEGER DEFAULT 0,
    status          VARCHAR(30) DEFAULT 'planning',  -- planning | assigning | executing | completed
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    completed_at    TIMESTAMPTZ
);

-- ── INDEXES ──────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_skills_user ON employee_skills(user_id);
CREATE INDEX IF NOT EXISTS idx_skills_dept ON employee_skills(department);
CREATE INDEX IF NOT EXISTS idx_briefings_assignment ON task_briefings(assignment_id);
CREATE INDEX IF NOT EXISTS idx_reviews_assignment ON agent_reviews(assignment_id);
CREATE INDEX IF NOT EXISTS idx_scores_user ON performance_scores(user_id);
CREATE INDEX IF NOT EXISTS idx_orch_status ON orchestration_sessions(status);

-- ── SEED: Basic skills per department ────────────────────────
-- Populate with some sensible defaults based on department
INSERT INTO employee_skills (user_id, skill, proficiency, department)
SELECT u.id, 'general', 3, u.department
FROM users u
WHERE u.role = 'employee' AND u.department IS NOT NULL
ON CONFLICT (user_id, skill) DO NOTHING;