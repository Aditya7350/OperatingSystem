# ============================================================
# Overtime Tracking — Tier 1
# GET  /api/overtime/my           — my overtime history
# GET  /api/overtime/pending      — admin: pending approvals
# PUT  /api/overtime/{id}/approve — admin: approve
# GET  /api/overtime/report       — admin: monthly overtime report
# ============================================================
from datetime import date
from fastapi import APIRouter, HTTPException, Depends, Query
from src.config.db import fetch_one, fetch_all, execute
from src.middleware.auth import require_auth, require_admin

router = APIRouter()


# GET /api/overtime/my
@router.get("/my")
async def my_overtime(month: str | None = None, user: dict = Depends(require_auth)):
    sql = "SELECT * FROM overtime_logs WHERE user_id = $1"
    params = [user["id"]]
    if month:
        params.append(f"{month}-01")
        sql += f" AND date >= ${len(params)}"
        params.append(f"{month}-31")
        sql += f" AND date <= ${len(params)}"
    sql += " ORDER BY date DESC"
    rows = await fetch_all(sql, *params)
    records = [dict(r) for r in rows]
    total = sum(float(r.get("overtime_hours", 0)) for r in records)
    return {"records": records, "total_hours": round(total, 2)}


# GET /api/overtime/pending (admin)
@router.get("/pending")
async def pending_overtime(admin: dict = Depends(require_admin)):
    rows = await fetch_all(
        """SELECT o.*, u.name, u.department, u.avatar_color
           FROM overtime_logs o JOIN users u ON o.user_id = u.id
           WHERE o.status = 'pending'
           ORDER BY o.date DESC"""
    )
    return [dict(r) for r in rows]


# PUT /api/overtime/{ot_id}/approve (admin)
@router.put("/{ot_id}/approve")
async def approve_overtime(ot_id: str, admin: dict = Depends(require_admin)):
    row = await fetch_one(
        """UPDATE overtime_logs SET status = 'approved', approved_by = $1
           WHERE id = $2 AND status = 'pending' RETURNING *""",
        admin["id"], ot_id,
    )
    if not row:
        raise HTTPException(404, "Overtime record not found or already processed")
    return {"approved": True, "record": dict(row)}


# GET /api/overtime/report?month=2026-07 (admin)
@router.get("/report")
async def overtime_report(month: str | None = None, admin: dict = Depends(require_admin)):
    m = month or date.today().strftime("%Y-%m")
    rows = await fetch_all(
        """SELECT u.id, u.name, u.department,
             SUM(o.overtime_hours) FILTER (WHERE o.status = 'approved') AS approved_hours,
             SUM(o.overtime_hours) FILTER (WHERE o.status = 'pending') AS pending_hours,
             COUNT(o.id) AS total_records
           FROM users u
           LEFT JOIN overtime_logs o ON o.user_id = u.id AND o.date >= $1 AND o.date <= $2
           WHERE u.role = 'employee' AND u.is_active = TRUE
           GROUP BY u.id ORDER BY approved_hours DESC NULLS LAST""",
        f"{m}-01", f"{m}-31",
    )
    return {"month": m, "report": [dict(r) for r in rows]}