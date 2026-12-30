# ============================================================
# Leave Management — Tier 1
# POST   /api/leaves              — apply for leave
# GET    /api/leaves/my           — my leave history
# GET    /api/leaves/balance      — my leave balance
# GET    /api/leaves/pending      — admin: pending requests
# PUT    /api/leaves/{id}/approve — admin: approve
# PUT    /api/leaves/{id}/reject  — admin: reject
# GET    /api/leaves/team         — admin: team leave calendar
# ============================================================
import calendar
from datetime import date, timedelta
from fastapi import APIRouter, HTTPException, Depends, Query
from pydantic import BaseModel
from src.config.db import fetch_one, fetch_all, execute
from src.config.logger import logger
from src.middleware.auth import require_auth, require_admin
from src.services.socket_manager import manager

router = APIRouter()


class LeaveRequest(BaseModel):
    leave_type: str = "casual"
    start_date: str
    end_date: str
    days: float = 1
    reason: str = ""

class LeaveAction(BaseModel):
    admin_note: str = ""


ALLOWED_LEAVE_TYPES = {"casual", "sick", "earned", "comp_off"}


def _validate_leave_type(leave_type: str) -> str:
    lt = (leave_type or "").strip().lower()
    if lt not in ALLOWED_LEAVE_TYPES:
        raise HTTPException(400, f"Invalid leave_type. Allowed: {', '.join(sorted(ALLOWED_LEAVE_TYPES))}")
    return lt


def _month_bounds(month_str: str) -> tuple[str, str]:
    try:
        year, mon = int(month_str.split("-")[0]), int(month_str.split("-")[1])
        last_day = calendar.monthrange(year, mon)[1]
        return f"{year:04d}-{mon:02d}-01", f"{year:04d}-{mon:02d}-{last_day:02d}"
    except Exception:
        raise HTTPException(400, "Invalid month format. Expected YYYY-MM.")


# POST /api/leaves — apply
@router.post("/", status_code=201)
async def apply_leave(body: LeaveRequest, user: dict = Depends(require_auth)):
    leave_type = _validate_leave_type(body.leave_type)
    if body.days <= 0:
        raise HTTPException(400, "Days must be greater than zero")
    # Check balance
    year = int(body.start_date[:4])
    balance = await _get_or_create_balance(user["id"], year)
    col_total = f"{leave_type}_total"
    col_used = f"{leave_type}_used"
    available = balance.get(col_total, 0) - balance.get(col_used, 0)

    if body.days > available and leave_type != "comp_off":
        raise HTTPException(400, f"Insufficient {leave_type} leave. Available: {available}")

    row = await fetch_one(
        """INSERT INTO leaves (user_id, leave_type, start_date, end_date, days, reason)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING *""",
        user["id"], leave_type, body.start_date, body.end_date, body.days, body.reason,
    )
    result = dict(row)

    # Notify admin
    await manager.emit_to_dashboard("leave:new", {
        "userName": user["name"], "type": leave_type,
        "dates": f"{body.start_date} to {body.end_date}", "days": body.days,
    })

    # WhatsApp notify admins
    try:
        from src.services.whatsappService import send_whatsapp, get_admin_phones
        admins = await get_admin_phones()
        for admin in admins:
            await send_whatsapp(admin["phone"],
                f"📋 *Leave Request*\n\n"
                f"👤 *{user['name']}*\n"
                f"Type: {leave_type.title()}\n"
                f"Dates: {body.start_date} → {body.end_date} ({body.days} days)\n"
                f"Reason: {body.reason or 'Not specified'}\n\n"
                f"— Daymark OS")
    except Exception as e:
        logger.warning(f"WhatsApp leave notify failed: {e}")

    return {"leave": result, "message": "Leave request submitted!"}


# GET /api/leaves/my
@router.get("/my")
async def my_leaves(
    status: str | None = None,
    year: int | None = None,
    user: dict = Depends(require_auth),
):
    sql = "SELECT * FROM leaves WHERE user_id = $1"
    params = [user["id"]]
    if status:
        params.append(status)
        sql += f" AND status = ${len(params)}"
    if year:
        params.append(f"{year}-01-01")
        sql += f" AND start_date >= ${len(params)}"
        params.append(f"{year}-12-31")
        sql += f" AND start_date <= ${len(params)}"
    sql += " ORDER BY created_at DESC"
    rows = await fetch_all(sql, *params)
    return [dict(r) for r in rows]


# GET /api/leaves/balance
@router.get("/balance")
async def my_leave_balance(user: dict = Depends(require_auth)):
    year = date.today().year
    balance = await _get_or_create_balance(user["id"], year)
    return {
        "year": year,
        "casual": {"total": balance["casual_total"], "used": balance["casual_used"], "available": balance["casual_total"] - balance["casual_used"]},
        "sick": {"total": balance["sick_total"], "used": balance["sick_used"], "available": balance["sick_total"] - balance["sick_used"]},
        "earned": {"total": balance["earned_total"], "used": balance["earned_used"], "available": balance["earned_total"] - balance["earned_used"]},
        "comp_off": {"total": balance["comp_off_total"], "used": balance["comp_off_used"], "available": balance["comp_off_total"] - balance["comp_off_used"]},
    }


# GET /api/leaves/pending (admin)
@router.get("/pending")
async def pending_leaves(admin: dict = Depends(require_admin)):
    rows = await fetch_all(
        """SELECT l.*, u.name, u.department, u.avatar_color
           FROM leaves l JOIN users u ON l.user_id = u.id
           WHERE l.status = 'pending'
           ORDER BY l.created_at ASC"""
    )
    return [dict(r) for r in rows]


# PUT /api/leaves/{leave_id}/approve (admin)
@router.put("/{leave_id}/approve")
async def approve_leave(leave_id: str, body: LeaveAction = LeaveAction(), admin: dict = Depends(require_admin)):
    leave = await fetch_one("SELECT * FROM leaves WHERE id = $1 AND status = 'pending'", leave_id)
    if not leave:
        raise HTTPException(404, "Leave not found or already processed")

    await execute(
        """UPDATE leaves SET status = 'approved', approved_by = $1, admin_note = $2, updated_at = NOW()
           WHERE id = $3""",
        admin["id"], body.admin_note, leave_id,
    )

    # Deduct from balance
    year = leave["start_date"].year if hasattr(leave["start_date"], "year") else int(str(leave["start_date"])[:4])
    leave_type = _validate_leave_type(leave["leave_type"])
    col_used = f"{leave_type}_used"
    await _get_or_create_balance(str(leave["user_id"]), year)
    await execute(
        f"UPDATE leave_balances SET {col_used} = {col_used} + $1, updated_at = NOW() WHERE user_id = $2 AND year = $3",
        float(leave["days"]), leave["user_id"], year,
    )

    # Mark attendance as 'on_leave' for those dates
    logger.info(f"[Leave] Approved: {leave_id} for user {leave['user_id']}")

    # Notify employee
    await manager.emit_to_user(leave["user_id"], "leave:approved", {"leave_id": leave_id})

    return {"approved": True, "leave_id": leave_id}


# PUT /api/leaves/{leave_id}/reject (admin)
@router.put("/{leave_id}/reject")
async def reject_leave(leave_id: str, body: LeaveAction = LeaveAction(), admin: dict = Depends(require_admin)):
    leave = await fetch_one("SELECT * FROM leaves WHERE id = $1 AND status = 'pending'", leave_id)
    if not leave:
        raise HTTPException(404, "Leave not found or already processed")

    await execute(
        """UPDATE leaves SET status = 'rejected', approved_by = $1, admin_note = $2, updated_at = NOW()
           WHERE id = $3""",
        admin["id"], body.admin_note, leave_id,
    )
    await manager.emit_to_user(leave["user_id"], "leave:rejected", {"leave_id": leave_id})
    return {"rejected": True, "leave_id": leave_id}


# GET /api/leaves/team?month=2026-07 (admin)
@router.get("/team")
async def team_leave_calendar(month: str | None = None, admin: dict = Depends(require_admin)):
    m = month or date.today().strftime("%Y-%m")
    start_date, end_date = _month_bounds(m)
    rows = await fetch_all(
        """SELECT l.*, u.name, u.department, u.avatar_color
           FROM leaves l JOIN users u ON l.user_id = u.id
           WHERE l.status = 'approved'
           AND l.start_date <= $1 AND l.end_date >= $2
           ORDER BY l.start_date""",
        end_date, start_date,
    )
    return [dict(r) for r in rows]


# ── Helper ────────────────────────────────────────────────────
async def _get_or_create_balance(user_id: str, year: int) -> dict:
    row = await fetch_one(
        "SELECT * FROM leave_balances WHERE user_id = $1 AND year = $2",
        user_id, year,
    )
    if row:
        return dict(row)
    row = await fetch_one(
        """INSERT INTO leave_balances (user_id, year)
           VALUES ($1, $2) RETURNING *""",
        user_id, year,
    )
    return dict(row)