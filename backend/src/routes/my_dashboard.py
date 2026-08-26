# ============================================================
# Employee Self-Service Dashboard — Tier 1
# GET /api/me/dashboard   — full personal dashboard data
# GET /api/me/stats       — quick stats
# ============================================================
import asyncio
from datetime import date, timedelta
from fastapi import APIRouter, Depends
from src.config.db import fetch_one, fetch_all
from src.middleware.auth import require_auth

router = APIRouter()


# GET /api/me/dashboard — everything an employee needs in one call
@router.get("/dashboard")
async def my_dashboard(user: dict = Depends(require_auth)):
    uid = user["id"]
    today = date.today().isoformat()
    month = date.today().strftime("%Y-%m")
    week_ago = (date.today() - timedelta(days=7)).isoformat()

    (
        attendance_today, attendance_month, assignments_pending,
        assignments_completed, work_log_today, leave_balance,
        goals_active, mood_week, breaks_today, overtime_month
    ) = await asyncio.gather(
        # Today's attendance
        fetch_one("SELECT * FROM attendance WHERE user_id = $1 AND date = $2", uid, today),
        # This month attendance count
        fetch_all(
            "SELECT status, COUNT(*) AS c FROM attendance WHERE user_id = $1 AND date >= $2 GROUP BY status",
            uid, f"{month}-01",
        ),
        # Pending assignments
        fetch_all(
            "SELECT * FROM assignments WHERE assigned_to = $1 AND status = 'pending' ORDER BY due_date ASC LIMIT 5",
            uid,
        ),
        # Completed this month
        fetch_one(
            "SELECT COUNT(*) AS c FROM assignments WHERE assigned_to = $1 AND status = 'completed' AND updated_at >= $2",
            uid, f"{month}-01",
        ),
        # Today's work log
        fetch_one("SELECT * FROM work_logs WHERE user_id = $1 AND date = $2", uid, today),
        # Leave balance
        fetch_one("SELECT * FROM leave_balances WHERE user_id = $1 AND year = $2", uid, date.today().year),
        # Active goals
        fetch_all("SELECT * FROM goals WHERE user_id = $1 AND status = 'active' ORDER BY progress DESC LIMIT 5", uid),
        # Mood this week
        fetch_all("SELECT * FROM mood_logs WHERE user_id = $1 AND date >= $2 ORDER BY date", uid, week_ago),
        # Breaks today
        fetch_all("SELECT * FROM breaks WHERE user_id = $1 AND date = $2 ORDER BY break_start", uid, today),
        # Overtime this month
        fetch_one(
            "SELECT COALESCE(SUM(overtime_hours), 0) AS total FROM overtime_logs WHERE user_id = $1 AND date >= $2",
            uid, f"{month}-01",
        ),
    )

    # Build attendance summary
    att_summary = {}
    for r in attendance_month:
        att_summary[r["status"]] = r["c"]

    return {
        "user": {
            "id": user["id"], "name": user["name"],
            "department": user.get("department"), "avatar_color": user.get("avatar_color"),
        },
        "today": {
            "attendance": dict(attendance_today) if attendance_today else None,
            "work_log": dict(work_log_today) if work_log_today else None,
            "breaks": [dict(b) for b in breaks_today],
            "on_break": any(b["break_end"] is None for b in breaks_today),
        },
        "month": {
            "attendance": att_summary,
            "tasks_completed": assignments_completed["c"] if assignments_completed else 0,
            "overtime_hours": float(overtime_month["total"]) if overtime_month else 0,
        },
        "pending_tasks": [dict(a) for a in assignments_pending],
        "goals": [dict(g) for g in goals_active],
        "leave_balance": {
            "casual": (leave_balance["casual_total"] - leave_balance["casual_used"]) if leave_balance else 12,
            "sick": (leave_balance["sick_total"] - leave_balance["sick_used"]) if leave_balance else 12,
            "earned": (leave_balance["earned_total"] - leave_balance["earned_used"]) if leave_balance else 15,
        } if leave_balance else {"casual": 12, "sick": 12, "earned": 15},
        "mood_week": [dict(m) for m in mood_week],
    }


# GET /api/me/stats — lightweight quick stats
@router.get("/stats")
async def my_quick_stats(user: dict = Depends(require_auth)):
    uid = user["id"]
    month = date.today().strftime("%Y-%m")

    present, tasks_done, streak = await asyncio.gather(
        fetch_one(
            "SELECT COUNT(*) AS c FROM attendance WHERE user_id = $1 AND date >= $2 AND status IN ('present','late')",
            uid, f"{month}-01",
        ),
        fetch_one(
            "SELECT COUNT(*) AS c FROM assignments WHERE assigned_to = $1 AND status = 'completed' AND updated_at >= $2",
            uid, f"{month}-01",
        ),
        fetch_one(
            """SELECT COUNT(*) AS c FROM attendance
               WHERE user_id = $1 AND status IN ('present','late')
               AND date >= CURRENT_DATE - INTERVAL '30 days'""",
            uid,
        ),
    )

    return {
        "days_present_this_month": present["c"] if present else 0,
        "tasks_completed_this_month": tasks_done["c"] if tasks_done else 0,
        "attendance_streak": streak["c"] if streak else 0,
    }