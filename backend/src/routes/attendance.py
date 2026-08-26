import asyncio
from datetime import date, datetime, timezone
from fastapi import APIRouter, HTTPException, Depends, Query
from fastapi.encoders import jsonable_encoder
from pydantic import BaseModel
from src.config.db import fetch_one, fetch_all, execute
from src.config.logger import logger
from src.middleware.auth import require_auth, require_admin
from src.services.socket_manager import manager

router = APIRouter()


class CheckNote(BaseModel):
    note: str | None = None


# Helpers
async def get_shift(user_id: str) -> dict:
    row = await fetch_one("SELECT * FROM work_schedule WHERE user_id = $1", user_id)
    if row:
        return dict(row)
    return {"shift_start": "09:00:00", "shift_end": "18:00:00", "late_after": 15}


def calc_status(check_in_time: datetime, shift_start: str, late_after: int) -> str:
    parts = shift_start.split(":")
    sh, sm = int(parts[0]), int(parts[1])
    shift_minutes = sh * 60 + sm
    late_minutes = late_after
    check_minutes = check_in_time.hour * 60 + check_in_time.minute
    return "present" if check_minutes <= shift_minutes + late_minutes else "late"


def calc_hours(check_in, check_out) -> float | None:
    if not check_in or not check_out:
        return None
    diff = (check_out - check_in).total_seconds() / 3600
    return round(diff, 2)


# POST /api/attendance/checkin
@router.post("/checkin")
async def checkin(body: CheckNote = CheckNote(), user: dict = Depends(require_auth)):
    user_id = user["id"]
    today_str = date.today().isoformat()
    now = datetime.now(timezone.utc)

    existing = await fetch_one(
        "SELECT * FROM attendance WHERE user_id = $1 AND date = $2",
        user_id, today_str,
    )

    if existing and existing["check_in"]:
        raise HTTPException(
            status_code=400, 
            detail={
                "error": "Already checked in today",
                "attendance": {
                    "id" : str(attendance["id"]),
                    "user_id": str(attendance["user_id"]),
                    "date": attendance["date"].isoformat(),
                    "check_in":(
                        attendance["check_in"].isoformat()
                        if attendance ["check_in"]
                        else None
                    ),
                    "check_out":(
                        attendance["check_out"].isoformat()
                        if attendance["check_out"]
                        else None
                    ),
                    "status": attendance["status"],
                },
            },
        )

    shift = await get_shift(user_id)
    status = calc_status(now, shift["shift_start"], shift["late_after"])

    if existing:
        attendance = await fetch_one(
            """UPDATE attendance SET check_in = $1, status = $2, check_in_note = $3, updated_at = NOW()
               WHERE user_id = $4 AND date = $5 RETURNING *""",
            now, status, body.note, user_id, today_str,
        )
    else:
        attendance = await fetch_one(
            """INSERT INTO attendance (user_id, date, check_in, status, check_in_note)
               VALUES ($1, $2, $3, $4, $5) RETURNING *""",
            user_id, today_str, now, status, body.note,
        )

    # Notify admin via WhatsApp if late
    if status == "late":
        try:
            from services.whatsappService import send_whatsapp, get_admin_phones
            admins = await get_admin_phones()
            check_in_str = now.strftime("%I:%M %p")
            for admin in admins:
                await send_whatsapp(
                    admin["phone"],
                    f"⏰ *Late Check-in Alert*\n\n"
                    f"*{user['name']}* checked in late today.\n"
                    f"Time: {check_in_str}\n"
                    f"Expected: {shift['shift_start'][:5]}\n\n"
                    f"— AI Business OS",
                )
        except Exception as e:
            logger.warning(f"WhatsApp late alert failed: {e}")

    # Real-time update
    await manager.emit_to_dashboard("attendance:checkin", {
        "userId": str(user_id), "userName": user["name"], "status": status, "time": now.isoformat(),
    })

    logger.info(f"[Attendance] {user['name']} checked in — {status}")
    msg = "Checked in (Late)" if status == "late" else "Checked in successfully!"
    return {"attendance": dict(attendance), "message": msg}


# POST /api/attendance/checkout
@router.post("/checkout")
async def checkout(body: CheckNote = CheckNote(), user: dict = Depends(require_auth)):
    user_id = user["id"]
    today_str = date.today().isoformat()
    now = datetime.now(timezone.utc)

    existing = await fetch_one(
        "SELECT * FROM attendance WHERE user_id = $1 AND date = $2",
        user_id, today_str,
    )

    if not existing or not existing["check_in"]:
        raise HTTPException(400, "You have not checked in today")
    if existing["check_out"]:
        raise HTTPException(status_code=400, detail={
            "error": "Already checked out today",
            "attendance": dict(existing),
        })

    total_hours = calc_hours(existing["check_in"], now)
    status = "half_day" if (total_hours or 0) < 4 else existing["status"]

    row = await fetch_one(
        """UPDATE attendance SET check_out = $1, total_hours = $2, status = $3,
           check_out_note = $4, updated_at = NOW()
           WHERE user_id = $5 AND date = $6 RETURNING *""",
        now, total_hours, status, body.note, user_id, today_str,
    )

    await manager.emit_to_dashboard("attendance:checkout", {
        "userId": user_id, "userName": user["name"],
        "totalHours": total_hours, "time": now.isoformat(),
    })

    logger.info(f"[Attendance] {user['name']} checked out — {total_hours}h")
    return {"attendance": dict(row), "message": f"Checked out! Total: {total_hours} hours"}


# GET /api/attendance/today
@router.get("/today")
async def today_status(user: dict = Depends(require_auth)):
    today_str = date.today().isoformat()
    row = await fetch_one(
        "SELECT * FROM attendance WHERE user_id = $1 AND date = $2",
        user["id"], today_str,
    )
    shift = await get_shift(user["id"])
    return {"attendance": dict(row) if row else None, "shift": shift}


# GET /api/attendance/my?month=2026-05
@router.get("/my")
async def my_attendance(month: str | None = None, user: dict = Depends(require_auth)):
    sql = "SELECT * FROM attendance WHERE user_id = $1"
    params: list = [user["id"]]

    if month:
        params.append(f"{month}-01")
        sql += f" AND date >= ${len(params)}"
        params.append(f"{month}-31")
        sql += f" AND date <= ${len(params)}"

    sql += " ORDER BY date DESC LIMIT 31"
    rows = await fetch_all(sql, *params)
    return [dict(r) for r in rows]


# GET /api/attendance/live  (admin)
@router.get("/live")
async def live_attendance(admin: dict = Depends(require_admin)):
    today_str = date.today().isoformat()
    rows = await fetch_all(
        """SELECT
             u.id, u.name, u.department, u.avatar_color,
             a.check_in, a.check_out, a.status, a.total_hours,
             CASE
               WHEN a.check_in IS NOT NULL AND a.check_out IS NULL THEN 'checked_in'
               WHEN a.check_in IS NOT NULL AND a.check_out IS NOT NULL THEN 'checked_out'
               ELSE 'absent'
             END AS current_status,
             CASE
               WHEN a.check_in IS NOT NULL AND a.check_out IS NULL
               THEN ROUND(EXTRACT(EPOCH FROM (NOW() - a.check_in))/3600, 2)
               ELSE a.total_hours
             END AS hours_so_far
           FROM users u
           LEFT JOIN attendance a ON a.user_id = u.id AND a.date = $1
           WHERE u.role = 'employee' AND u.is_active = TRUE
           ORDER BY u.name""",
        today_str,
    )
    return [dict(r) for r in rows]


# GET /api/attendance/report?date=2026-05-25  (admin)
@router.get("/report")
async def attendance_report(
    date_param: str = Query(None, alias="date"),
    admin: dict = Depends(require_admin),
):
    report_date = date_param or date.today().isoformat()
    rows = await fetch_all(
        """SELECT
             u.id, u.name, u.department, u.avatar_color,
             COALESCE(a.status, 'absent') AS status,
             a.check_in, a.check_out, a.total_hours,
             a.check_in_note, a.check_out_note
           FROM users u
           LEFT JOIN attendance a ON a.user_id = u.id AND a.date = $1
           WHERE u.role = 'employee' AND u.is_active = TRUE
           ORDER BY u.department, u.name""",
        report_date,
    )
    employees = [dict(r) for r in rows]
    summary = {
        "total":          len(employees),
        "present":        sum(1 for e in employees if e["status"] == "present"),
        "late":           sum(1 for e in employees if e["status"] == "late"),
        "absent":         sum(1 for e in employees if e["status"] == "absent"),
        "half_day":       sum(1 for e in employees if e["status"] == "half_day"),
        "checked_in_now": sum(1 for e in employees if e.get("check_in") and not e.get("check_out")),
    }
    return {"date": report_date, "summary": summary, "employees": employees}


# GET /api/attendance/summary/{user_id}  (admin)
@router.get("/summary/{user_id}")
async def user_summary(
    user_id: str,
    month: str | None = None,
    admin: dict = Depends(require_admin),
):
    month_str = month or date.today().strftime("%Y-%m")

    user_row, att_rows = await asyncio.gather(
        fetch_one(
            "SELECT id, name, department, avatar_color FROM users WHERE id = $1",
            user_id,
        ),
        fetch_all(
            """SELECT * FROM attendance
               WHERE user_id = $1 AND date >= $2 AND date <= $3
               ORDER BY date DESC""",
            user_id, f"{month_str}-01", f"{month_str}-31",
        ),
    )

    if not user_row:
        raise HTTPException(404, "User not found")

    records = [dict(r) for r in att_rows]
    hours_list = [float(r.get("total_hours") or 0) for r in records if r.get("total_hours")]
    total_h = sum(hours_list)

    summary = {
        "present":     sum(1 for r in records if r["status"] == "present"),
        "late":        sum(1 for r in records if r["status"] == "late"),
        "absent":      sum(1 for r in records if r["status"] == "absent"),
        "half_day":    sum(1 for r in records if r["status"] == "half_day"),
        "total_hours": f"{total_h:.1f}",
        "avg_hours":   f"{total_h / len(hours_list):.1f}" if hours_list else "0",
    }

    return {"user": dict(user_row), "month": month_str, "summary": summary, "records": records}