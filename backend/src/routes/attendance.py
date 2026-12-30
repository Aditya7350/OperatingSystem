import asyncio
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, HTTPException, Depends, Query
from fastapi.encoders import jsonable_encoder
from pydantic import BaseModel

from src.config.db import fetch_one, fetch_all, execute
from src.config.logger import logger
from src.middleware.auth import require_auth, require_admin
from src.services.socket_manager import manager


router = APIRouter()

# MODELS
class CheckNote(BaseModel):
    note: str | None = None


class BreakRequest(BaseModel):
    session_type: str = "break"
    note: str | None = None


# ============================================================
# HELPERS
# ============================================================

async def get_shift(user_id: str) -> dict:
    row = await fetch_one(
        "SELECT * FROM work_schedule WHERE user_id = $1",
        user_id,
    )

    if row:
        return dict(row)

    return {
        "shift_start": "09:00:00",
        "shift_end": "18:00:00",
        "late_after": 15,
    }


def calc_status(
    check_in_time: datetime,
    shift_start: str,
    late_after: int,
) -> str:

    parts = shift_start.split(":")
    sh = int(parts[0])
    sm = int(parts[1])

    shift_minutes = sh * 60 + sm
    check_minutes = (
        check_in_time.hour * 60
        + check_in_time.minute
    )

    return (
        "present"
        if check_minutes <= shift_minutes + late_after
        else "late"
    )


def minutes_between(start, end) -> int:
    if not start or not end:
        return 0

    return max(
        0,
        int((end - start).total_seconds() / 60)
    )

async def sync_daily_summary(user_id: str):
    """
    Rebuild today's attendance_daily record
    directly from attendance_sessions.
    """

    today_str = date.today().isoformat()
    now = datetime.now(timezone.utc)

    attendance = await fetch_one(
        """
        SELECT *
        FROM attendance
        WHERE user_id = $1
          AND date = $2
        """,
        user_id,
        today_str,
    )

    if not attendance:
        return None

    sessions = await fetch_all(
        """
        SELECT
            session_type,
            started_at,
            ended_at
        FROM attendance_sessions
        WHERE user_id = $1
          AND started_at::date = $2
        ORDER BY started_at
        """,
        user_id,
        today_str,
    )

    total_work_mins = 0
    total_break_mins = 0

    for session in sessions:
        started = session["started_at"]
        ended = session["ended_at"] or now

        mins = minutes_between(started, ended)

        if session["session_type"] == "work":
            total_work_mins += mins

        elif session["session_type"] in ("break", "emergency"):
            total_break_mins += mins

    first_check_in = attendance["check_in"]

    last_check_out = attendance["check_out"]

    is_active = (
        attendance["check_in"] is not None
        and attendance["check_out"] is None
    )

    status = attendance["status"] or "absent"

    row = await fetch_one(
        """
        INSERT INTO attendance_daily (
            user_id,
            date,
            first_check_in,
            last_check_out,
            total_work_mins,
            total_break_mins,
            sessions_count,
            status,
            is_active,
            updated_at
        )
        VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, NOW()
        )
        ON CONFLICT (user_id, date)
        DO UPDATE SET
            first_check_in = EXCLUDED.first_check_in,
            last_check_out = EXCLUDED.last_check_out,
            total_work_mins = EXCLUDED.total_work_mins,
            total_break_mins = EXCLUDED.total_break_mins,
            sessions_count = EXCLUDED.sessions_count,
            status = EXCLUDED.status,
            is_active = EXCLUDED.is_active,
            updated_at = NOW()
        RETURNING *
        """,
        user_id,
        today_str,
        first_check_in,
        last_check_out,
        total_work_mins,
        total_break_mins,
        len(sessions),
        status,
        is_active,
    )

    return dict(row) if row else None

async def get_active_session(user_id: str):
    return await fetch_one(
        """
        SELECT *
        FROM attendance_sessions
        WHERE user_id = $1
          AND ended_at IS NULL
        ORDER BY started_at DESC
        LIMIT 1
        """,
        user_id,
    )


async def calculate_work_minutes(user_id: str) -> int:
    """
    Counts only WORK sessions.
    Break and emergency sessions are excluded.
    """

    now = datetime.now(timezone.utc)

    rows = await fetch_all(
        """
        SELECT session_type, started_at, ended_at
        FROM attendance_sessions
        WHERE user_id = $1
          AND started_at::date = CURRENT_DATE
        ORDER BY started_at
        """,
        user_id,
    )

    total = 0

    for row in rows:
        if row["session_type"] != "work":
            continue

        end_time = row["ended_at"] or now

        total += minutes_between(
            row["started_at"],
            end_time,
        )

    return total

async def calculate_break_minutes(user_id:str) -> int:
    """
    Counts only BREAK and EMERGENCY sessions.
    Work sessions are excluded.
    """

    now = datetime.now(timezone.utc)

    rows = await fetch_all(
        """
        SELECT session_type, started_at, ended_at
        FROM attendance_sessions
        WHERE user_id = $1
          AND started_at::date = CURRENT_DATE
        ORDER BY started_at
        """,
        user_id,
    )

    total = 0

    for row in rows:
        if row["session_type"] not in ("break", "emergency"):
            continue

        end_time = row["ended_at"] or now

        total += minutes_between(
            row["started_at"],
            end_time,
        )

    return total

# async def sync_daily_summary(user_id: str):
#     today = date.today().isoformat()
#     attendance = await fetch_one(
#         """
#         SELECT *
#         FROM attendance
#         WHERE user_id = $1
#           AND date = $2
#         """,
#         user_id,
#         today,  

#     )
#     if not attendance:
#         return None

#     sessions = await fetch_all(
#         """
#         SELECT *
#         FROM attendance_sessions
#         WHERE user_id = $1
#           AND started_at::date = $2
#         """,
#         user_id,
#         today,
#     )
#     work_minutes = 0
#     break_minutes = 0
#     for session in sessions:
#         end_time =(
#             session["ended_at"] or datetime.now(timezone.utc)
#         )
#         duration = minutes_between(
#             session["started_at"],
#             end_time,
#         )
#         if session["session_type"] == "work":
#             work_minutes += duration
#         elif session["session_type"] in (
#             "break", "emergency"):
#             break_minutes += duration
#     active_sessions = await get_active_session(user_id)
#     summary = await fetch_one(
#         """
#         INSERT INTO attendance_daily
#         (
#             user_id,
#             date,
#             first_check_in,
#             last_check_out,
#             total_work_mins,
#             total_break_mins,
#             sessions_count,
#             status,
#             is_active
#         )
#         VALUES
#         (
#             $1,
#             $2,
#             $3,
#             $4,
#             $5,
#             $6,
#             $7,
#             $8,
#             $9
#         )
#         ON CONFLICT (user_id, date)
#         DO UPDATE SET
#             first_check_in = EXCLUDED.first_check_in,
#             last_check_out = EXCLUDED.last_check_out,
#             total_work_mins = EXCLUDED.total_work_mins,
#             total_break_mins = EXCLUDED.total_break_mins,
#             sessions_count = EXCLUDED.sessions_count,
#             status = EXCLUDED.status,
#             is_active = EXCLUDED.is_active,
#             updated_at = NOW()
#         RETURNING *
#         """,
#         user_id,
#         today,
#         attendance["check_in"],
#         attendance["check_out"],
#         work_minutes,
#         break_minutes,
#         len(sessions),
#         attendance["status"],
#         bool(
#             attendance["check_in"]
#             and not attendance["check_out"]
#         ),
#     )
#     return dict(summary)

async def get_today_sessions(user_id: str):
    rows = await fetch_all(
        """
        SELECT
            id,
            attendance_id,
            user_id,
            session_type,
            started_at,
            ended_at,
            duration_mins,
            note,
            created_at
        FROM attendance_sessions
        WHERE user_id = $1
          AND started_at::date = CURRENT_DATE
        ORDER BY started_at ASC
        """,
        user_id,
    )

    return [dict(row) for row in rows]


async def build_today_response(user_id: str):
    today_str = date.today().isoformat()

    attendance = await fetch_one(
        """
        SELECT *
        FROM attendance
        WHERE user_id = $1
          AND date = $2
        """,
        user_id,
        today_str,
    )

    shift = await get_shift(user_id)

    sessions = await get_today_sessions(user_id)

    active_session = await get_active_session(user_id)

    if attendance:
        work_minutes = await calculate_work_minutes(user_id)

        first_check_in = attendance["check_in"]

        last_check_out = attendance["check_out"]

        daily = {
            "id": str(attendance["id"]),
            "status": attendance["status"],
            "first_check_in": first_check_in,
            "last_check_out": last_check_out,
            "total_work_mins": work_minutes,
            "sessions_count": len(sessions),
        }

        # Keep attendance.total_hours updated while working
        if not attendance["check_out"]:
            await execute(
                """
                UPDATE attendance
                SET total_hours = $1,
                    updated_at = NOW()
                WHERE id = $2
                """,
                round(work_minutes / 60, 2),
                attendance["id"],
            )

    else:
        daily = None
        work_minutes = 0

    return {
        "attendance": (
            dict(attendance)
            if attendance
            else None
        ),
        "daily": daily,
        "sessions": sessions,
        "isCheckedIn": bool(
            attendance
            and attendance["check_in"]
            and not attendance["check_out"]
        ),
        "activeSession": (
            dict(active_session)
            if active_session
            else None
        ),
        "shift": shift,
    }


# ============================================================
# CHECK IN
# ============================================================

@router.post("/checkin")
async def checkin(
    body: CheckNote = CheckNote(),
    user: dict = Depends(require_auth),
):

    user_id = user["id"]
    today_str = date.today().isoformat()
    now = datetime.now(timezone.utc)

    existing = await fetch_one(
        """
        SELECT *
        FROM attendance
        WHERE user_id = $1
          AND date = $2
        """,
        user_id,
        today_str,
    )

    # --------------------------------------------------------
    # Already checked out
    # --------------------------------------------------------

    if existing and existing["check_out"]:

        return {
            "attendance": dict(existing),
            "message": "Already checked out today",
            "already_checked_in": True,
            "already_checked_out": True,
        }

    # --------------------------------------------------------
    # Already checked in
    # --------------------------------------------------------

    if existing and existing["check_in"]:

        # If today's attendance was created before the
        # session system existed, create the initial work session.
        active_session = await get_active_session(user_id)

        if not active_session:

            session = await fetch_one(
                """
                INSERT INTO attendance_sessions
                (
                    attendance_id,
                    user_id,
                    session_type,
                    started_at,
                    note
                )
                VALUES ($1, $2, 'work', $3, $4)
                RETURNING *
                """,
                existing["id"],
                user_id,
                existing["check_in"],
                "Initial work session",
            )

            logger.info(
                f"[Attendance] Recreated work session for "
                f"{user['name']}"
            )

        response = await build_today_response(user_id)

        response["message"] = "Already checked in today"
        response["already_checked_in"] = True

        return jsonable_encoder(response)

    # --------------------------------------------------------
    # New check-in
    # --------------------------------------------------------

    shift = await get_shift(user_id)

    status = calc_status(
        now,
        shift["shift_start"],
        int(shift["late_after"]),
    )

    attendance = await fetch_one(
        """
        INSERT INTO attendance
        (
            user_id,
            date,
            check_in,
            status,
            check_in_note
        )
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (user_id, date)
        DO UPDATE SET
            check_in=EXCLUDED.check_in,
            status=EXCLUDED.status,
            check_in_note=EXCLUDED.check_in_note,
            updated_at = NOW()
        RETURNING *
        """,
        user_id,
        today_str,
        now,
        status,
        body.note,
    )

    if not attendance:
        existing = await fetch_one(
            """
            SELECT *
            FROM attendance
            WHERE user_id = $1
              AND date = $2
            """,
            user_id,
            today_str,
        )

        if existing:
            if existing["check_in"] and not existing["check_out"]:
                active_session = await get_active_session(user_id)

                if not active_session:
                    await fetch_one(
                        """
                        INSERT INTO attendance_sessions
                        (
                            attendance_id,
                            user_id,
                            session_type,
                            started_at,
                            note
                        )
                        VALUES ($1, $2, 'work', $3, $4)
                        RETURNING *
                        """,
                        attendance["id"],
                        user_id,
                        now,
                        body.note,
                        # existing["check_in"],
                        # "Initial work session",
                    )

            response = await build_today_response(user_id)
            response["message"] = (
                "Already checked in today"
                if not existing["check_out"]
                else"Already checked out today"
            )

            response["already_checked_in"] = bool(existing["check_in"])
            response["already_checked_out"] = bool(existing["check_out"])

            return jsonable_encoder(response)
        raise HTTPException(
            status_code=500,
            detail="Unable to create today's attendance record"
        )
    # Create initial WORK session
    await fetch_one(
        """
        INSERT INTO attendance_sessions
        (
            attendance_id,
            user_id,
            session_type,
            started_at,
            note
        )
        VALUES ($1, $2, 'work', $3, $4)
        RETURNING *
        """,
        attendance["id"],
        user_id,
        now,
        body.note,
    )

    # --------------------------------------------------------
    # Late notification
    # --------------------------------------------------------

    if status == "late":

        try:
            from src.services.whatsappService import (
                send_whatsapp,
                get_admin_phones,
            )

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

            logger.warning(
                f"WhatsApp late alert failed: {e}"
            )

    # --------------------------------------------------------
    # Socket update
    # --------------------------------------------------------

    await manager.emit_to_dashboard(
        "attendance:checkin",
        {
            "userId": str(user_id),
            "userName": user["name"],
            "status": status,
            "time": now.isoformat(),
        },
    )

    logger.info(
        f"[Attendance] {user['name']} checked in — {status}"
    )

    msg = (
        "Checked in (Late)"
        if status == "late"
        else "Checked in successfully!"
    )   
    await sync_daily_summary(user_id)

    response = await build_today_response(user_id)

    response["message"] = msg

    return jsonable_encoder(response)


# ============================================================
# START BREAK
# ============================================================

@router.post("/break/start")
async def start_break(
    body: BreakRequest = BreakRequest(),
    user: dict = Depends(require_auth),
):

    user_id = user["id"]
    now = datetime.now(timezone.utc)

    session_type = body.session_type.lower().strip()

    if session_type not in ("break", "emergency"):
        raise HTTPException(
            status_code=400,
            detail="Invalid break type",
        )

    today_str = date.today().isoformat()

    attendance = await fetch_one(
        """
        SELECT *
        FROM attendance
        WHERE user_id = $1
          AND date = $2
        """,
        user_id,
        today_str,
    )

    if not attendance or not attendance["check_in"]:
        raise HTTPException(
            status_code=400,
            detail="Please check in first",
        )

    if attendance["check_out"]:
        raise HTTPException(
            status_code=400,
            detail="You have already checked out today",
        )

    active_session = await get_active_session(user_id)

    if not active_session:
        raise HTTPException(
            status_code=400,
            detail="No active work session",
        )

    if active_session["session_type"] != "work":
        raise HTTPException(
            status_code=400,
            detail="You are already on a break",
        )

    # Close current WORK session
    work_duration = minutes_between(
        active_session["started_at"],
        now,
    )

    await execute(
        """
        UPDATE attendance_sessions
        SET ended_at = $1,
            duration_mins = $2
        WHERE id = $3
        """,
        now,
        work_duration,
        active_session["id"],
    )

    # Start BREAK / EMERGENCY session
    session = await fetch_one(
        """
        INSERT INTO attendance_sessions
        (
            attendance_id,
            user_id,
            session_type,
            started_at,
            note
        )
        VALUES ($1, $2, $3, $4, $5)
        RETURNING *
        """,
        attendance["id"],
        user_id,
        session_type,
        now,
        body.note,
    )

    work_minutes = await calculate_work_minutes(user_id)

    await execute(
        """
        UPDATE attendance
        SET total_hours = $1,
            updated_at = NOW()
        WHERE id = $2
        """,
        round(work_minutes / 60, 2),
        attendance["id"],
    )

    await manager.emit_to_dashboard(
        "attendance:break_start",
        {
            "userId": str(user_id),
            "userName": user["name"],
            "sessionType": session_type,
            "time": now.isoformat(),
        },
    )

    label = (
        "Emergency break started"
        if session_type == "emergency"
        else "Tea break started"
    )

    logger.info(
        f"[Attendance] {user['name']} started {session_type}"
    )
    await sync_daily_summary(user_id)
    response = await build_today_response(user_id)

    response["message"] = label

    return jsonable_encoder(response)


# ============================================================
# END BREAK / RESUME WORK
# ============================================================

@router.post("/break/end")
async def end_break(
    body: CheckNote = CheckNote(),
    user: dict = Depends(require_auth),
):

    user_id = user["id"]
    now = datetime.now(timezone.utc)

    active_session = await get_active_session(user_id)

    if not active_session:
        raise HTTPException(
            status_code=400,
            detail="No active break",
        )

    if active_session["session_type"] == "work":
        raise HTTPException(
            status_code=400,
            detail="You are already working",
        )

    break_duration = minutes_between(
        active_session["started_at"],
        now,
    )

    await execute(
        """
        UPDATE attendance_sessions
        SET ended_at = $1,
            duration_mins = $2,
            note = COALESCE($3, note)
        WHERE id = $4
        """,
        now,
        break_duration,
        body.note,
        active_session["id"],
    )

    attendance = await fetch_one(
        """
        SELECT *
        FROM attendance
        WHERE user_id = $1
          AND date = $2
        """,
        user_id,
        date.today().isoformat(),
    )

    if not attendance:
        raise HTTPException(
            status_code=404,
            detail="Attendance record not found",
        )

    # Start new WORK session
    await fetch_one(
        """
        INSERT INTO attendance_sessions
        (
            attendance_id,
            user_id,
            session_type,
            started_at,
            note
        )
        VALUES ($1, $2, 'work', $3, $4)
        RETURNING *
        """,
        attendance["id"],
        user_id,
        now,
        "Resumed work",
    )

    work_minutes = await calculate_work_minutes(user_id)

    await execute(
        """
        UPDATE attendance
        SET total_hours = $1,
            updated_at = NOW()
        WHERE id = $2
        """,
        round(work_minutes / 60, 2),
        attendance["id"],
    )

    await manager.emit_to_dashboard(
        "attendance:break_end",
        {
            "userId": str(user_id),
            "userName": user["name"],
            "time": now.isoformat(),
        },
    )

    logger.info(
        f"[Attendance] {user['name']} resumed work"
    )
    await sync_daily_summary(user_id)
    response = await build_today_response(user_id)

    response["message"] = "Break ended — back to work"

    return jsonable_encoder(response)


# ============================================================
# CHECK OUT
# ============================================================

@router.post("/checkout")
async def checkout(
    body: CheckNote = CheckNote(),
    user: dict = Depends(require_auth),
):

    user_id = user["id"]
    today_str = date.today().isoformat()
    now = datetime.now(timezone.utc)

    attendance = await fetch_one(
        """
        SELECT *
        FROM attendance
        WHERE user_id = $1
          AND date = $2
        """,
        user_id,
        today_str,
    )

    if not attendance or not attendance["check_in"]:
        raise HTTPException(
            status_code=400,
            detail="You have not checked in today",
        )

    if attendance["check_out"]:

        return jsonable_encoder({
            "attendance": dict(attendance),
            "message": "Already checked out today",
            "already_checked_out": True,
        })

    active_session = await get_active_session(user_id)

    # Don't allow checkout while on break.
    if active_session and active_session["session_type"] != "work":
        raise HTTPException(
            status_code=400,
            detail="Please end your break before checking out",
        )

    # Close active WORK session
    if active_session:

        work_duration = minutes_between(
            active_session["started_at"],
            now,
        )

        await execute(
            """
            UPDATE attendance_sessions
            SET ended_at = $1,
                duration_mins = $2
            WHERE id = $3
            """,
            now,
            work_duration,
            active_session["id"],
        )

    # Calculate only WORK sessions
    total_work_minutes = await calculate_work_minutes(user_id)

    total_hours = round(
        total_work_minutes / 60,
        2,
    )

    status = (
        "half_day"
        if total_hours < 4
        else attendance["status"]
    )

    row = await fetch_one(
        """
        UPDATE attendance
        SET check_out = $1,
            total_hours = $2,
            status = $3,
            check_out_note = $4,
            updated_at = NOW()
        WHERE user_id = $5
          AND date = $6
        RETURNING *
        """,
        now,
        total_hours,
        status,
        body.note,
        user_id,
        today_str,
    )

    await manager.emit_to_dashboard(
        "attendance:checkout",
        {
            "userId": str(user_id),
            "userName": user["name"],
            "totalHours": total_hours,
            "time": now.isoformat(),
        },
    )

    logger.info(
        f"[Attendance] {user['name']} checked out — "
        f"{total_hours}h"
    )
    await sync_daily_summary(user_id)
    response = await build_today_response(user_id)

    response["message"] = (
        f"Checked out! Total work time: "
        f"{total_hours} hours"
    )

    return jsonable_encoder(response)

# TODAY

@router.get("/today")
async def today_status(
    user: dict = Depends(require_auth),
):

    response = await build_today_response(
        user["id"]
    )

    return jsonable_encoder(response)


# MY ATTENDANCE

@router.get("/my")
async def my_attendance(
    month: str | None = None,
    user: dict = Depends(require_auth),
):

    sql = """
        SELECT *
        FROM attendance
        WHERE user_id = $1
    """

    params = [user["id"]]

    if month:

        params.append(f"{month}-01")

        sql += f"""
            AND date >= ${len(params)}
        """

        params.append(f"{month}-31")

        sql += f"""
            AND date <= ${len(params)}
        """

    sql += """
        ORDER BY date DESC
        LIMIT 31
    """

    rows = await fetch_all(
        sql,
        *params,
    )

    return jsonable_encoder(
        [dict(row) for row in rows]
    )


# LIVE ATTENDANCE - ADMIN

@router.get("/live")
async def live_attendance(
    admin: dict = Depends(require_admin),
):

    today_str = date.today().isoformat()

    rows = await fetch_all(
        """
        SELECT
            u.id,
            u.name,
            u.department,
            u.avatar_color,

            a.check_in,
            a.check_out,
            a.status,
            a.total_hours,

            s.session_type AS active_session_type,
            s.started_at AS session_started_at,

            CASE

                -- Currently on emergency break
                WHEN a.check_in IS NOT NULL
                 AND a.check_out IS NULL
                 AND s.session_type = 'emergency'
                    THEN 'emergency_break'

                -- Currently on normal/tea break
                WHEN a.check_in IS NOT NULL
                 AND a.check_out IS NULL
                 AND s.session_type = 'break'
                    THEN 'tea_break'

                -- Checked in and actively working
                WHEN a.check_in IS NOT NULL
                 AND a.check_out IS NULL
                    THEN 'checked_in'

                -- Already checked out
                WHEN a.check_in IS NOT NULL
                 AND a.check_out IS NOT NULL
                    THEN 'checked_out'

                -- No attendance record
                ELSE 'absent'

            END AS current_status

        FROM users u

        LEFT JOIN attendance a
            ON a.user_id = u.id
           AND a.date = $1

        LEFT JOIN LATERAL (
            SELECT
                session_type,
                started_at
            FROM attendance_sessions
            WHERE user_id = u.id
              AND ended_at IS NULL
            ORDER BY started_at DESC
            LIMIT 1
        ) s ON TRUE

        WHERE u.role = 'employee'
          AND u.is_active = TRUE

        ORDER BY u.name
        """,
        today_str,
    )

    result = []

    for row in rows:

        item = dict(row)

        # Calculate only WORK time
        work_minutes = await calculate_work_minutes(
            str(row["id"])
        )

        item["hours_so_far"] = round(
            work_minutes / 60,
            2,
        )

        result.append(item)

    return jsonable_encoder(result)


# REPORT - ADMIN

@router.get("/report")
async def attendance_report(
    date_param: str = Query(
        None,
        alias="date",
    ),
    admin: dict = Depends(require_admin),
):

    report_date = (
        date_param
        or date.today().isoformat()
    )

    rows = await fetch_all(
        """
        SELECT
            u.id,
            u.name,
            u.department,
            u.avatar_color,

            COALESCE(
                a.status,
                'absent'
            ) AS status,

            a.check_in,
            a.check_out,
            a.total_hours,
            a.check_in_note,
            a.check_out_note

        FROM users u

        LEFT JOIN attendance a
            ON a.user_id = u.id
           AND a.date = $1

        WHERE u.role = 'employee'
          AND u.is_active = TRUE

        ORDER BY u.department, u.name
        """,
        report_date,
    )

    employees = [
        dict(row)
        for row in rows
    ]

    summary = {
        "total": len(employees),

        "present": sum(
            1 for e in employees
            if e["status"] == "present"
        ),

        "late": sum(
            1 for e in employees
            if e["status"] == "late"
        ),

        "absent": sum(
            1 for e in employees
            if e["status"] == "absent"
        ),

        "half_day": sum(
            1 for e in employees
            if e["status"] == "half_day"
        ),

        "checked_in_now": sum(
            1 for e in employees
            if e.get("check_in")
            and not e.get("check_out")
        ),
    }

    return jsonable_encoder({
        "date": report_date,
        "summary": summary,
        "employees": employees,
    })


# USER SUMMARY - ADMIN

@router.get("/summary/{user_id}")
async def user_summary(
    user_id: str,
    month: str | None = None,
    admin: dict = Depends(require_admin),
):

    month_str = (
        month
        or date.today().strftime("%Y-%m")
    )

    user_row, att_rows = await asyncio.gather(

        fetch_one(
            """
            SELECT
                id,
                name,
                department,
                avatar_color
            FROM users
            WHERE id = $1
            """,
            user_id,
        ),

        fetch_all(
            """
            SELECT *
            FROM attendance
            WHERE user_id = $1
              AND date >= $2
              AND date <= $3
            ORDER BY date DESC
            """,
            user_id,
            f"{month_str}-01",
            f"{month_str}-31",
        ),
    )

    if not user_row:
        raise HTTPException(
            status_code=404,
            detail="User not found",
        )

    records = [
        dict(row)
        for row in att_rows
    ]

    hours_list = [
        float(r.get("total_hours") or 0)
        for r in records
        if r.get("total_hours")
    ]

    total_h = sum(hours_list)

    summary = {
        "present": sum(
            1 for r in records
            if r["status"] == "present"
        ),

        "late": sum(
            1 for r in records
            if r["status"] == "late"
        ),

        "absent": sum(
            1 for r in records
            if r["status"] == "absent"
        ),

        "half_day": sum(
            1 for r in records
            if r["status"] == "half_day"
        ),

        "total_hours": f"{total_h:.1f}",

        "avg_hours": (
            f"{total_h / len(hours_list):.1f}"
            if hours_list
            else "0"
        ),
    }

    return jsonable_encoder({
        "user": dict(user_row),
        "month": month_str,
        "summary": summary,
        "records": records,
    })

@router.get("/daily-report")
async def daily_report(
    report_date: str | None = None,
    admin: dict = Depends(require_admin),
):
    target_date = (
        report_date 
        or date.today().isoformat()
    )

    rows = await fetch_all(
        """
        SELECT
            u.id,
            u.name,
            u.department,
            u.avatar_color,

            COALESCE(
                a.status,
                'absent'
            ) AS status,
            d.first_check_in,
            d.last_check_out,
            COALESCE(d.total_work_mins, 0) AS total_work_mins,
            COALESCE(d.total_break_mins, 0) AS total_break_mins,
            COALESCE(d.sessions_count, 0) AS sessions_count,
            COALESCE(d.is_active, FALSE) AS is_active
        FROM users u

        LEFT JOIN attendance a
            ON a.user_id = u.id
           AND a.date = $1

        WHERE u.role = 'employee'
          AND u.is_active = TRUE

        ORDER BY u.department, u.name
        """,
        target_date,
    )
    employees =[
        dict(row)
        for row in rows
    ]
    summary = {
        "total_employees": len(employees),
        "present": sum(
            1 for e in employees
            if e["status"] == "present"
        ),
        "late":sum(
            1 for e in employees
            if e["status"] == "late"
        ),
        "half_day": sum(
                    1 for e in employees
                    if e["status"] == "half_day"
        ),
        "absent": sum(
            1 for e in employees
            if e["status"] == "absent"
        ),
        "total_work_mins": sum(
            e["total_work_mins"] 
            for e in employees
        ),
        "total_break_mins": sum(
            e["total_break_mins"] 
            for e in employees
        ),
        
    }
    return jsonable_encoder({
        "date": target_date,
        "summary": summary,
        "employees": employees,
    })


@router.get("/weekly-report")
async def weekly_report(
    week_start: date | None = None,
    admin: dict = Depends(require_admin),
):
    start = week_start or (date.today() - timedelta(days=date.today().weekday()))
    end = start + timedelta(days=6)
    rows = await fetch_all(
        """
        SELECT u.id, u.name, u.department,
            COUNT(a.date) FILTER (WHERE a.status IN ('present', 'late')) AS present_days,
            COUNT(a.date) FILTER (WHERE a.status = 'late') AS late_days,
            COUNT(a.date) FILTER (WHERE a.status = 'half_day') AS half_days,
            COUNT(a.date) FILTER (WHERE a.status = 'absent') AS absent_days,
            COALESCE(SUM(a.total_hours), 0) AS total_hours,
            COALESCE(l.approved_leave_days, 0) AS approved_leave_days,
            COALESCE(l.pending_requests, 0) AS pending_leave_requests
        FROM users u
        LEFT JOIN attendance a ON a.user_id = u.id AND a.date BETWEEN $1 AND $2
        LEFT JOIN (
            SELECT user_id,
                SUM(days * ((LEAST(end_date, $2) - GREATEST(start_date, $1) + 1)::numeric
                    / NULLIF((end_date - start_date + 1), 0)))
                    FILTER (WHERE status = 'approved') AS approved_leave_days,
                COUNT(*) FILTER (WHERE status = 'pending') AS pending_requests
            FROM leaves
            WHERE start_date <= $2 AND end_date >= $1
            GROUP BY user_id
        ) l ON l.user_id = u.id
        WHERE u.role = 'employee' AND u.is_active = TRUE
        GROUP BY u.id, u.name, u.department, l.approved_leave_days, l.pending_requests
        ORDER BY u.department, u.name
        """,
        start.isoformat(), end.isoformat(),
    )
    employees = [dict(row) for row in rows]
    for row in employees:
        for key in ("present_days", "late_days", "half_days", "absent_days", "pending_leave_requests"):
            row[key] = int(row.get(key) or 0)
        row["total_hours"] = round(float(row.get("total_hours") or 0), 1)
        row["approved_leave_days"] = round(float(row.get("approved_leave_days") or 0), 1)
    return jsonable_encoder({
        "week_start": start.isoformat(),
        "week_end": end.isoformat(),
        "employees": employees,
        "summary": {
            "employees": len(employees),
            "present_days": sum(row["present_days"] for row in employees),
            "approved_leave_days": round(sum(row["approved_leave_days"] for row in employees), 1),
            "pending_leave_requests": sum(row["pending_leave_requests"] for row in employees),
            "total_hours": round(sum(row["total_hours"] for row in employees), 1),
        },
    })
