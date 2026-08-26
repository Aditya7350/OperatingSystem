# ============================================================
# Break Tracking — Tier 1
# POST /api/breaks/start        — start a break
# POST /api/breaks/end          — end current break
# GET  /api/breaks/today        — my breaks today
# GET  /api/breaks/active       — admin: who is on break
# ============================================================
from datetime import date, datetime, timezone
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from src.config.db import fetch_one, fetch_all, execute
from src.middleware.auth import require_auth, require_admin
from src.services.socket_manager import manager

router = APIRouter()


class StartBreak(BaseModel):
    break_type: str = "general"
    note: str = ""


# POST /api/breaks/start
@router.post("/start", status_code=201)
async def start_break(body: StartBreak, user: dict = Depends(require_auth)):
    today = date.today().isoformat()
    now = datetime.now(timezone.utc)

    # Check if already on break
    active = await fetch_one(
        "SELECT id FROM breaks WHERE user_id = $1 AND date = $2 AND break_end IS NULL",
        user["id"], today,
    )
    if active:
        raise HTTPException(400, "Already on a break. End it first.")

    # Get attendance_id for today
    att = await fetch_one(
        "SELECT id FROM attendance WHERE user_id = $1 AND date = $2", user["id"], today
    )

    row = await fetch_one(
        """INSERT INTO breaks (user_id, attendance_id, date, break_start, break_type, note)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING *""",
        user["id"], att["id"] if att else None, today, now, body.break_type, body.note,
    )
    await manager.emit_to_dashboard("break:start", {"userId": user["id"], "userName": user["name"], "type": body.break_type})
    return {"break": dict(row), "message": f"{body.break_type.title()} break started"}


# POST /api/breaks/end
@router.post("/end")
async def end_break(user: dict = Depends(require_auth)):
    today = date.today().isoformat()
    now = datetime.now(timezone.utc)

    active = await fetch_one(
        "SELECT * FROM breaks WHERE user_id = $1 AND date = $2 AND break_end IS NULL",
        user["id"], today,
    )
    if not active:
        raise HTTPException(400, "No active break to end")

    duration = (now - active["break_start"]).total_seconds() / 60

    row = await fetch_one(
        """UPDATE breaks SET break_end = $1, duration_minutes = $2
           WHERE id = $3 RETURNING *""",
        now, round(duration, 1), active["id"],
    )
    await manager.emit_to_dashboard("break:end", {"userId": user["id"], "userName": user["name"], "minutes": round(duration, 1)})
    return {"break": dict(row), "message": f"Break ended. Duration: {round(duration)} minutes"}


# GET /api/breaks/today
@router.get("/today")
async def my_breaks_today(user: dict = Depends(require_auth)):
    today = date.today().isoformat()
    rows = await fetch_all(
        "SELECT * FROM breaks WHERE user_id = $1 AND date = $2 ORDER BY break_start",
        user["id"], today,
    )
    breaks = [dict(r) for r in rows]
    total_mins = sum(float(b.get("duration_minutes") or 0) for b in breaks)
    active = any(b["break_end"] is None for b in breaks)
    return {"breaks": breaks, "total_minutes": round(total_mins, 1), "on_break": active}


# GET /api/breaks/active (admin)
@router.get("/active")
async def active_breaks(admin: dict = Depends(require_admin)):
    today = date.today().isoformat()
    rows = await fetch_all(
        """SELECT b.*, u.name, u.department, u.avatar_color
           FROM breaks b JOIN users u ON b.user_id = u.id
           WHERE b.date = $1 AND b.break_end IS NULL
           ORDER BY b.break_start""",
        today,
    )
    return [dict(r) for r in rows]