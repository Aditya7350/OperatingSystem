-- ============================================================
-- AI Business OS v2 — Multi-user Migration
-- Run this on top of your existing schema.sql
-- ============================================================

-- ── Users ────────────────────────────────────────────────────
CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name          VARCHAR(100) NOT NULL,
  email         VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role          VARCHAR(20)  NOT NULL DEFAULT 'employee', -- admin | employee
  department    VARCHAR(120),
  position      VARCHAR(120),
  avatar_color  VARCHAR(20)  DEFAULT '#6D28D9',
  is_active     BOOLEAN      NOT NULL DEFAULT TRUE,
  last_login    TIMESTAMPTZ,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ── Employee Task Assignments ─────────────────────────────────
CREATE TABLE assignments (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  task_id       UUID        NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  assigned_to   UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assigned_by   UUID        NOT NULL REFERENCES users(id),
  title         VARCHAR(255) NOT NULL,
  description   TEXT,
  due_date      DATE,
  priority      VARCHAR(20)  NOT NULL DEFAULT 'normal',
  status        VARCHAR(30)  NOT NULL DEFAULT 'pending', -- pending | in_progress | completed | overdue
  notes         TEXT,        -- employee can add notes
  completed_at  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ── Daily Schedules ───────────────────────────────────────────
CREATE TABLE daily_schedules (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id       UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scheduled_for DATE        NOT NULL DEFAULT CURRENT_DATE,
  created_by    UUID        NOT NULL REFERENCES users(id),
  notes         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── Indexes ───────────────────────────────────────────────────
CREATE INDEX idx_assignments_user    ON assignments(assigned_to);
CREATE INDEX idx_assignments_status  ON assignments(status);
CREATE INDEX idx_assignments_due     ON assignments(due_date);
CREATE INDEX idx_daily_user_date     ON daily_schedules(user_id, scheduled_for);

-- ── Triggers ─────────────────────────────────────────────────
CREATE TRIGGER users_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER assignments_updated_at BEFORE UPDATE ON assignments
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ── Seed: Default Admin ───────────────────────────────────────
-- Password: Admin@123 (bcrypt hash)
INSERT INTO users (name, email, password_hash, role, department, avatar_color) VALUES
(
  'Admin',
  'admin@company.com',
  '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi',
  'admin',
  'Management',
  '#7C3AED'
);
