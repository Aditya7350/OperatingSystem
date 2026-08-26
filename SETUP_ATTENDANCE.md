# Attendance System — Setup Guide

## Step 1 — Run DB migration in pgAdmin

```sql
CREATE TABLE IF NOT EXISTS attendance (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id       UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date          DATE        NOT NULL DEFAULT CURRENT_DATE,
  check_in      TIMESTAMPTZ,
  check_out     TIMESTAMPTZ,
  total_hours   DECIMAL(4,2),
  status        VARCHAR(20) NOT NULL DEFAULT 'absent',
  check_in_note  TEXT,
  check_out_note TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, date)
);

CREATE TABLE IF NOT EXISTS work_schedule (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id       UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE UNIQUE,
  shift_start   TIME        NOT NULL DEFAULT '09:00:00',
  shift_end     TIME        NOT NULL DEFAULT '18:00:00',
  late_after    INTEGER     NOT NULL DEFAULT 15,
  working_days  INTEGER[]   NOT NULL DEFAULT '{1,2,3,4,5}',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_attendance_user ON attendance(user_id);
CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance(date);

CREATE TRIGGER attendance_updated_at BEFORE UPDATE ON attendance
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
```

## Step 2 — Copy backend route

```powershell
copy "attendance.js" "backend\src\routes\attendance.js"
```

## Step 3 — Register route in backend/src/index.js

Add after other route imports:
```js
const attendanceRoutes = require('./routes/attendance');
```

Add after other app.use() lines:
```js
app.use('/api/attendance', attendanceRoutes);
```

## Step 4 — Copy frontend components

```powershell
copy "AttendanceWidget.jsx" "frontend\src\components\employee\AttendanceWidget.jsx"
copy "AttendanceDashboard.jsx" "frontend\src\components\admin\AttendanceDashboard.jsx"
```

## Step 5 — Add to Employee Dashboard

In frontend/src/components/employee/EmployeeDashboard.jsx:

Add import at top:
```jsx
import AttendanceWidget from './AttendanceWidget';
```

Add widget at top of the main content (before tasks list):
```jsx
<AttendanceWidget />
```

## Step 6 — Add to Admin sidebar and routes

In frontend/src/App.jsx, add:
```jsx
import AttendanceDashboard from './components/admin/AttendanceDashboard';
// In AdminShell routes:
<Route path="/attendance" element={<AttendanceDashboard />} />
```

In frontend/src/components/dashboard/Sidebar.jsx:
```js
import { ..., ClipboardList } from 'lucide-react';

// Add to navItems:
{ path: '/attendance', icon: ClipboardList, label: 'Attendance' },
```

## Step 7 — Rebuild and test

```powershell
cd frontend
npm run build
```

Then open http://localhost:4000

## How it works

### Employee experience:
- Opens their dashboard → sees Check In button with live clock
- Clicks Check In → system records time, calculates if present/late
- Works all day → clicks Check Out → system calculates total hours
- Can add optional note (e.g. "Working from home")

### Admin experience:
- Goes to Attendance → Live Status tab
- Sees all employees: who is working now, who left, who is absent
- Auto-refreshes every 30 seconds
- Switches to Daily Report → picks any date → full report
- Shows: Present / Late / Half Day / Absent with exact times

### Late detection:
- Default: employees are marked "late" if they check in 15+ minutes after shift start (9:00 AM)
- Customize per employee by adding a row to work_schedule table
- Late check-ins automatically notify admin via WhatsApp
