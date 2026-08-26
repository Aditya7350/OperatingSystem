# ============================================================
# GPS Location Check-in — Tier 3
# POST /api/location/checkin     — log location with attendance
# GET  /api/location/map         — admin: today's check-in map
# GET  /api/location/history     — admin: user location history
# ============================================================
from datetime import date
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from src.config.db import fetch_one, fetch_all
from src.middleware.auth import require_auth, require_admin

router = APIRouter()


class LocationCheckin(BaseModel):
    latitude: float
    longitude: float
    accuracy_meters: float | None = None
    address: str = ""
    checkin_type: str = "checkin"


# POST /api/location/checkin
@router.post("/checkin", status_code=201)
async def log_location(body: LocationCheckin, user: dict = Depends(require_auth)):
    today = date.today().isoformat()
    att = await fetch_one(
        "SELECT id FROM attendance WHERE user_id = $1 AND date = $2", user["id"], today
    )

    row = await fetch_one(
        """INSERT INTO location_checkins
           (user_id, attendance_id, latitude, longitude, accuracy_meters, address, checkin_type)
           VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *""",
        user["id"], att["id"] if att else None,
        body.latitude, body.longitude, body.accuracy_meters,
        body.address, body.checkin_type,
    )
    return dict(row)


# GET /api/location/map (admin)
@router.get("/map")
async def today_map(admin: dict = Depends(require_admin)):
    today = date.today().isoformat()
    rows = await fetch_all(
        """SELECT DISTINCT ON (lc.user_id)
             lc.*, u.name, u.department, u.avatar_color
           FROM location_checkins lc
           JOIN users u ON lc.user_id = u.id
           WHERE lc.created_at::date = $1
           ORDER BY lc.user_id, lc.created_at DESC""",
        today,
    )
    return [dict(r) for r in rows]


# GET /api/location/history/{user_id}?days=7 (admin)
@router.get("/history/{user_id}")
async def location_history(user_id: str, days: int = 7, admin: dict = Depends(require_admin)):
    rows = await fetch_all(
        """SELECT * FROM location_checkins
           WHERE user_id = $1 AND created_at >= NOW() - INTERVAL '%s days'
           ORDER BY created_at DESC""",
        user_id, days,
    )
    return [dict(r) for r in rows]