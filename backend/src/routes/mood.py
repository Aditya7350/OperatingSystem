# ============================================================
# Mood / Wellness Check — Tier 1 bonus
# POST /api/mood                — log mood
# GET  /api/mood/my             — my mood history
# GET  /api/mood/team           — admin: team mood overview
# GET  /api/mood/alerts         — admin: employees with low mood streak
# ============================================================
from datetime import date, timedelta
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from src.config.db import fetch_one, fetch_all
from src.middleware.auth import require_auth, require_admin

router = APIRouter()

MOOD_LABELS = {1: "Terrible", 2: "Bad", 3: "Okay", 4: "Good", 5: "Great"}


class MoodRequest(BaseModel):
    mood: int  # 1-5
    note: str = ""


# POST /api/mood
@router.post("/", status_code=201)
async def log_mood(body: MoodRequest, user: dict = Depends(require_auth)):
    if body.mood < 1 or body.mood > 5:
        raise HTTPException(400, "Mood must be 1-5")
    today = date.today().isoformat()
    existing = await fetch_one("SELECT id FROM mood_logs WHERE user_id = $1 AND date = $2", user["id"], today)
    if existing:
        row = await fetch_one(
            "UPDATE mood_logs SET mood = $1, note = $2 WHERE id = $3 RETURNING *",
            body.mood, body.note, existing["id"],
        )
    else:
        row = await fetch_one(
            "INSERT INTO mood_logs (user_id, date, mood, note) VALUES ($1, $2, $3, $4) RETURNING *",
            user["id"], today, body.mood, body.note,
        )
    return {"mood_log": dict(row), "label": MOOD_LABELS.get(body.mood, ""), "message": "Mood logged!"}


# GET /api/mood/my?days=30
@router.get("/my")
async def my_mood(days: int = 30, user: dict = Depends(require_auth)):
    since = (date.today() - timedelta(days=days)).isoformat()
    rows = await fetch_all(
        "SELECT * FROM mood_logs WHERE user_id = $1 AND date >= $2 ORDER BY date DESC",
        user["id"], since,
    )
    records = [dict(r) for r in rows]
    avg = sum(r["mood"] for r in records) / len(records) if records else 0
    return {"records": records, "average_mood": round(avg, 1), "label": MOOD_LABELS.get(round(avg), "")}


# GET /api/mood/team?date=2026-07-21 (admin)
@router.get("/team")
async def team_mood(date_param: str | None = None, admin: dict = Depends(require_admin)):
    target = date_param or date.today().isoformat()
    rows = await fetch_all(
        """SELECT m.*, u.name, u.department, u.avatar_color
           FROM mood_logs m JOIN users u ON m.user_id = u.id
           WHERE m.date = $1 ORDER BY m.mood ASC""",
        target,
    )
    records = [dict(r) for r in rows]
    avg = sum(r["mood"] for r in records) / len(records) if records else 0
    return {"date": target, "records": records, "team_average": round(avg, 1)}


# GET /api/mood/alerts (admin) — employees with 3+ days low mood
@router.get("/alerts")
async def mood_alerts(admin: dict = Depends(require_admin)):
    since = (date.today() - timedelta(days=7)).isoformat()
    rows = await fetch_all(
        """SELECT u.id, u.name, u.department, u.avatar_color,
             AVG(m.mood) AS avg_mood, COUNT(m.id) AS days_logged,
             COUNT(m.id) FILTER (WHERE m.mood <= 2) AS low_days
           FROM users u
           JOIN mood_logs m ON m.user_id = u.id AND m.date >= $1
           WHERE u.role = 'employee' AND u.is_active = TRUE
           GROUP BY u.id
           HAVING COUNT(m.id) FILTER (WHERE m.mood <= 2) >= 3
           ORDER BY avg_mood ASC""",
        since,
    )
    return [dict(r) for r in rows]