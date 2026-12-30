# ============================================================
# Payroll Records — Tier 3
# POST /api/payroll/generate?month=2026-07  — admin: generate payroll
# GET  /api/payroll/my                      — employee: my payroll
# GET  /api/payroll/report?month=2026-07    — admin: full payroll report
# PUT  /api/payroll/{id}/finalize           — admin: finalize
# GET  /api/payroll/export?month=2026-07    — admin: CSV export data
# ============================================================
from datetime import date
from fastapi import APIRouter, HTTPException, Depends
from src.config.db import fetch_one, fetch_all, execute
from src.config.logger import logger
from src.middleware.auth import require_auth, require_admin

router = APIRouter()


# POST /api/payroll/generate (admin)
@router.post("/generate")
async def generate_payroll(month: str | None = None, admin: dict = Depends(require_admin)):
    import calendar
    m = month or date.today().strftime("%Y-%m")
    try:
        year, mon = int(m.split("-")[0]), int(m.split("-")[1])
        last_day = calendar.monthrange(year, mon)[1]
    except Exception:
        raise HTTPException(400, "Invalid month format. Expected YYYY-MM.")
    start_date = f"{year:04d}-{mon:02d}-01"
    end_date = f"{year:04d}-{mon:02d}-{last_day:02d}"

    employees = await fetch_all(
        "SELECT id, name, department FROM users WHERE role = 'employee' AND is_active = TRUE"
    )

    results = []
    for emp in employees:
        uid = emp["id"]

        # Check if already generated
        existing = await fetch_one(
            "SELECT id FROM payroll_records WHERE user_id = $1 AND month = $2", uid, m
        )
        if existing:
            continue

        # Attendance data
        att = await fetch_all(
            "SELECT status, total_hours FROM attendance WHERE user_id = $1 AND date >= $2 AND date <= $3",
            uid, start_date, end_date,
        )
        att_records = [dict(a) for a in att]

        present = sum(1 for a in att_records if a["status"] in ("present", "late"))
        late = sum(1 for a in att_records if a["status"] == "late")
        half_days = sum(1 for a in att_records if a["status"] == "half_day")
        total_hours = sum(float(a.get("total_hours") or 0) for a in att_records)

        # Leave data
        leaves = await fetch_all(
            """SELECT SUM(days) AS total FROM leaves
               WHERE user_id = $1 AND status = 'approved'
               AND start_date <= $3 AND end_date >= $2""",
            uid, start_date, end_date,
        )
        leave_days = float(leaves[0]["total"] or 0) if leaves else 0

        # Overtime data
        ot = await fetch_all(
            """SELECT SUM(overtime_hours) AS total FROM overtime_logs
               WHERE user_id = $1 AND status = 'approved'
               AND date >= $2 AND date <= $3""",
            uid, start_date, end_date,
        )
        ot_hours = float(ot[0]["total"] or 0) if ot else 0

        working_days = sum(1 for d in range(1, last_day + 1)
                          if date(year, mon, d).weekday() < 5)

        absent = max(0, working_days - present - half_days - leave_days)
        payable = present + (half_days * 0.5) + leave_days

        row = await fetch_one(
            """INSERT INTO payroll_records
               (user_id, month, total_working_days, present_days, late_days, half_days,
                leave_days, absent_days, overtime_hours, total_hours_worked, payable_days)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *""",
            uid, m, working_days, present, late, half_days,
            leave_days, absent, ot_hours, round(total_hours, 2), round(payable, 1),
        )
        results.append(dict(row))

    return {"month": m, "generated": len(results), "records": results}


# GET /api/payroll/my
@router.get("/my")
async def my_payroll(user: dict = Depends(require_auth)):
    rows = await fetch_all(
        "SELECT * FROM payroll_records WHERE user_id = $1 ORDER BY month DESC LIMIT 12",
        user["id"],
    )
    return [dict(r) for r in rows]


# GET /api/payroll/report (admin)
@router.get("/report")
async def payroll_report(month: str | None = None, admin: dict = Depends(require_admin)):
    m = month or date.today().strftime("%Y-%m")
    rows = await fetch_all(
        """SELECT p.*, u.name, u.department, u.avatar_color
           FROM payroll_records p JOIN users u ON p.user_id = u.id
           WHERE p.month = $1
           ORDER BY u.department, u.name""",
        m,
    )
    return {"month": m, "records": [dict(r) for r in rows]}


# PUT /api/payroll/{record_id}/finalize (admin)
@router.put("/{record_id}/finalize")
async def finalize_payroll(record_id: str, admin: dict = Depends(require_admin)):
    row = await fetch_one(
        """UPDATE payroll_records SET status = 'finalized', finalized_by = $1
           WHERE id = $2 RETURNING *""",
        admin["id"], record_id,
    )
    if not row:
        raise HTTPException(404, "Record not found")
    return {"finalized": True, "record": dict(row)}


# GET /api/payroll/export (admin) — returns data for CSV
@router.get("/export")
async def export_payroll(month: str | None = None, admin: dict = Depends(require_admin)):
    m = month or date.today().strftime("%Y-%m")
    rows = await fetch_all(
        """SELECT u.name, u.email, u.department,
             p.total_working_days, p.present_days, p.late_days, p.half_days,
             p.leave_days, p.absent_days, p.overtime_hours,
             p.total_hours_worked, p.payable_days, p.status
           FROM payroll_records p JOIN users u ON p.user_id = u.id
           WHERE p.month = $1
           ORDER BY u.department, u.name""",
        m,
    )
    return {"month": m, "data": [dict(r) for r in rows]}