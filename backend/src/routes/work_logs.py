# ============================================================
# Work Logs / Daily Standup — Fixed SQL Placeholders & Dates
# POST /api/work-logs          — submit daily log
# GET  /api/work-logs/today    — my today's log
# GET  /api/work-logs/my       — my history
# GET  /api/work-logs/team     — admin: all team logs for a date
# ============================================================
import calendar
from datetime import date
from fastapi import APIRouter, HTTPException, Depends, Query
from pydantic import BaseModel
from src.config.db import fetch_one, fetch_all
from src.middleware.auth import require_auth, require_admin

router = APIRouter()


class WorkLogRequest(BaseModel):
    content: str
    tasks_done: int = 0
    blockers: str = ""
    plan_tomorrow: str = ""


def _month_bounds(month_str: str) -> tuple[str, str]:
    try:
        year, mon = int(month_str.split("-")[0]), int(month_str.split("-")[1])
        last_day = calendar.monthrange(year, mon)[1]
        return f"{year:04d}-{mon:02d}-01", f"{year:04d}-{mon:02d}-{last_day:02d}"
    except Exception:
        raise HTTPException(400, "Invalid month format. Expected YYYY-MM.")


# POST /api/work-logs
@router.post("/", status_code=201)
async def submit_work_log(body: WorkLogRequest, user: dict = Depends(require_auth)):
    today = date.today().isoformat()

    existing = await fetch_one(
        "SELECT id FROM work_logs WHERE user_id = $1 AND date = $2",
        user["id"], today,
    )

    if existing:
        row = await fetch_one(
            """UPDATE work_logs
               SET content = $1, tasks_done = $2, blockers = $3,
                   plan_tomorrow = $4, updated_at = NOW()
               WHERE user_id = $5 AND date = $6
               RETURNING *""",
            body.content, body.tasks_done, body.blockers,
            body.plan_tomorrow, user["id"], today,
        )
        return {"work_log": dict(row), "message": "Work log updated"}

    row = await fetch_one(
        """INSERT INTO work_logs (user_id, date, content, tasks_done, blockers, plan_tomorrow)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING *""",
        user["id"], today, body.content, body.tasks_done,
        body.blockers, body.plan_tomorrow,
    )
    return {"work_log": dict(row), "message": "Work log submitted!"}


# GET /api/work-logs/today
@router.get("/today")
async def my_today_log(user: dict = Depends(require_auth)):
    today = date.today().isoformat()
    row = await fetch_one(
        "SELECT * FROM work_logs WHERE user_id = $1 AND date = $2",
        user["id"], today,
    )
    return {"work_log": dict(row) if row else None}


# GET /api/work-logs/my?month=2026-12
@router.get("/my")
async def my_work_logs(month: str | None = None, user: dict = Depends(require_auth)):
    sql = "SELECT * FROM work_logs WHERE user_id = $1"
    params = [user["id"]]
    if month:
        start, end = _month_bounds(month)
        params.extend([start, end])
        sql += " AND date >= $2 AND date <= $3"
    sql += " ORDER BY date DESC LIMIT 31"
    rows = await fetch_all(sql, *params)
    return [dict(r) for r in rows]


# GET /api/work-logs/team?date=2026-12-28 (admin)
@router.get("/team")
async def team_work_logs(
    date_param: str | None = Query(None, alias="date"),
    admin: dict = Depends(require_admin),
):
    target_date = date_param or date.today().isoformat()
    rows = await fetch_all(
        """SELECT w.*, u.name, u.department, u.avatar_color
           FROM work_logs w
           JOIN users u ON w.user_id = u.id
           WHERE w.date = $1
           ORDER BY u.department, u.name""",
        target_date,
    )
    submitted = [dict(r) for r in rows]

    missing = await fetch_all(
        """SELECT u.id, u.name, u.department, u.avatar_color
           FROM users u
           WHERE u.role = 'employee' AND u.is_active = TRUE
           AND u.id NOT IN (SELECT user_id FROM work_logs WHERE date = $1)
           ORDER BY u.name""",
        target_date,
    )

    return {
        "date": target_date,
        "submitted": submitted,
        "missing": [dict(r) for r in missing],
        "stats": {
            "total_employees": len(submitted) + len(missing),
            "submitted": len(submitted),
            "pending": len(missing),
        },
    }
