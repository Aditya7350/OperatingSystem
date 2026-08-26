-- ============================================================
-- Attendance V2 Migration — Multiple sessions + Task tracking
-- Run in pgAdmin Query Tool
-- ============================================================

-- Drop old attendance table constraints if upgrading
-- ALTER TABLE attendance DROP CONSTRAINT IF EXISTS attendance_user_id_date_key;

-- ── Attendance Sessions (multiple check-in/out per day) ───────
CREATE TABLE IF NOT EXISTS attendance_sessions (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id       UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date          DATE        NOT NULL DEFAULT CURRENT_DATE,
  check_in      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  check_out     TIMESTAMPTZ,
  duration_mins INTEGER,    -- calculated on checkout
  session_type  VARCHAR(20) NOT NULL DEFAULT 'work', -- work | break | emergency
  note          TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── Daily Attendance Summary (computed from sessions) ─────────
CREATE TABLE IF NOT EXISTS attendance_daily (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date            DATE        NOT NULL DEFAULT CURRENT_DATE,
  first_check_in  TIMESTAMPTZ,
  last_check_out  TIMESTAMPTZ,
  total_work_mins INTEGER     DEFAULT 0,
  total_break_mins INTEGER    DEFAULT 0,
  sessions_count  INTEGER     DEFAULT 0,
  status          VARCHAR(20) NOT NULL DEFAULT 'absent',
  -- absent | present | late | half_day
  is_active       BOOLEAN     NOT NULL DEFAULT FALSE, -- currently checked in?
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, date)
);

-- ── Task Time Tracking ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS task_time_logs (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id       UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assignment_id UUID        REFERENCES assignments(id) ON DELETE SET NULL,
  task_title    VARCHAR(255) NOT NULL,
  started_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  stopped_at    TIMESTAMPTZ,
  duration_mins INTEGER,    -- calculated on stop
  note          TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── Indexes ───────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_att_sessions_user_date ON attendance_sessions(user_id, date);
CREATE INDEX IF NOT EXISTS idx_att_daily_user_date    ON attendance_daily(user_id, date);
CREATE INDEX IF NOT EXISTS idx_task_time_user         ON task_time_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_task_time_assignment   ON task_time_logs(assignment_id);

CREATE TRIGGER attendance_daily_updated_at BEFORE UPDATE ON attendance_daily
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
