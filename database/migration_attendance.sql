-- ============================================================
-- Attendance System Migration
-- Run in pgAdmin Query Tool
-- ============================================================

CREATE TABLE IF NOT EXISTS attendance (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id       UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date          DATE        NOT NULL DEFAULT CURRENT_DATE,
  check_in      TIMESTAMPTZ,
  check_out     TIMESTAMPTZ,
  total_hours   DECIMAL(4,2),
  status        VARCHAR(20) NOT NULL DEFAULT 'absent',
  -- absent | present | late | half_day
  check_in_note  TEXT,
  check_out_note TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, date)
);

-- Work schedule config per employee (optional)
CREATE TABLE IF NOT EXISTS work_schedule (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id       UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE UNIQUE,
  shift_start   TIME        NOT NULL DEFAULT '09:00:00',
  shift_end     TIME        NOT NULL DEFAULT '18:00:00',
  late_after    INTEGER     NOT NULL DEFAULT 15, -- minutes after shift_start
  working_days  INTEGER[]   NOT NULL DEFAULT '{1,2,3,4,5}', -- 1=Mon, 7=Sun
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_attendance_user  ON attendance(user_id);
CREATE INDEX IF NOT EXISTS idx_attendance_date  ON attendance(date);
CREATE INDEX IF NOT EXISTS idx_attendance_status ON attendance(status);

CREATE TRIGGER attendance_updated_at BEFORE UPDATE ON attendance
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
