# ============================================================
# Scheduler — Full Implementation
# APScheduler cron jobs for automated business operations
# ============================================================
import os
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from config.logger import logger

scheduler = AsyncIOScheduler()

SERVER_URL = os.getenv("SERVER_URL", "http://localhost:4000")


# ── Job: Morning Digest (9:00 AM Mon-Fri) ────────────────────
async def morning_digest_job():
    """Send morning digest to all admins via WhatsApp."""
    try:
        from services.whatsappService import run_morning_digest
        await run_morning_digest(SERVER_URL)
        logger.info("[Scheduler] Morning digest sent")
    except Exception as e:
        logger.error(f"[Scheduler] Morning digest failed: {e}")


# ── Job: Overdue Alert (6:00 PM Mon-Fri) ─────────────────────
async def overdue_alert_job():
    """Send overdue task alerts to admins."""
    try:
        from services.whatsappService import run_overdue_alert
        await run_overdue_alert(SERVER_URL)
        logger.info("[Scheduler] Overdue alert sent")
    except Exception as e:
        logger.error(f"[Scheduler] Overdue alert failed: {e}")


# ── Job: Auto-detect Overtime (7:00 PM daily) ────────────────
async def detect_overtime_job():
    """Auto-detect employees who worked beyond shift hours."""
    try:
        from datetime import date
        from src.config.db import fetch_all, fetch_one, execute

        today = date.today().isoformat()

        # Get all checked-out employees today with their shift info
        rows = await fetch_all(
            """SELECT a.id AS att_id, a.user_id, a.total_hours, a.check_in,
                      COALESCE(ws.shift_end, '18:00:00') AS shift_end
               FROM attendance a
               LEFT JOIN work_schedule ws ON ws.user_id = a.user_id
               WHERE a.date = $1 AND a.check_out IS NOT NULL AND a.total_hours IS NOT NULL""",
            today,
        )

        for r in rows:
            total = float(r["total_hours"] or 0)
            # Standard shift = 9 hours (9AM-6PM). Overtime = anything beyond
            standard_hours = 9.0
            if total > standard_hours:
                ot_hours = round(total - standard_hours, 2)

                # Check if already logged
                existing = await fetch_one(
                    "SELECT id FROM overtime_logs WHERE user_id = $1 AND date = $2",
                    r["user_id"], today,
                )
                if not existing:
                    await execute(
                        """INSERT INTO overtime_logs (user_id, attendance_id, date, overtime_hours, overtime_type)
                           VALUES ($1, $2, $3, $4, 'auto')""",
                        r["user_id"], r["att_id"], today, ot_hours,
                    )
                    logger.info(f"[Overtime] Detected {ot_hours}h for user {r['user_id']}")

        logger.info(f"[Scheduler] Overtime detection complete — checked {len(rows)} records")
    except Exception as e:
        logger.error(f"[Scheduler] Overtime detection failed: {e}")


# ── Job: Auto-mark Absent (10:30 AM Mon-Fri) ─────────────────
async def mark_absent_job():
    """Mark employees as absent if they haven't checked in by 10:30 AM."""
    try:
        from datetime import date
        from src.config.db import fetch_all, execute

        today = date.today().isoformat()

        # Find active employees who haven't checked in today
        missing = await fetch_all(
            """SELECT u.id FROM users u
               WHERE u.role = 'employee' AND u.is_active = TRUE
               AND u.id NOT IN (
                   SELECT user_id FROM attendance WHERE date = $1
               )""",
            today,
        )

        for emp in missing:
            await execute(
                """INSERT INTO attendance (user_id, date, status)
                   VALUES ($1, $2, 'absent')
                   ON CONFLICT (user_id, date) DO NOTHING""",
                emp["id"], today,
            )

        if missing:
            logger.info(f"[Scheduler] Marked {len(missing)} employees absent")
    except Exception as e:
        logger.error(f"[Scheduler] Absent marking failed: {e}")


# ── Job: Weekly Performance Nudge (Monday 9:30 AM) ───────────
async def weekly_work_log_reminder():
    """Remind employees via WhatsApp who haven't submitted work logs."""
    try:
        from datetime import date, timedelta
        from src.config.db import fetch_all
        from services.whatsappService import send_whatsapp

        last_week = (date.today() - timedelta(days=7)).isoformat()

        # Employees with < 3 work logs in the past week
        slackers = await fetch_all(
            """SELECT u.id, u.name, u.phone, COUNT(w.id) AS log_count
               FROM users u
               LEFT JOIN work_logs w ON w.user_id = u.id AND w.date >= $1
               WHERE u.role = 'employee' AND u.is_active = TRUE AND u.phone IS NOT NULL
               GROUP BY u.id
               HAVING COUNT(w.id) < 3""",
            last_week,
        )

        for emp in slackers:
            try:
                await send_whatsapp(
                    emp["phone"],
                    f"👋 Hi *{emp['name']}*!\n\n"
                    f"You submitted only {emp['log_count']} work logs last week. "
                    f"Daily logs help track your contributions and build your performance score.\n\n"
                    f"Quick tip: Submit today's log before checkout!\n\n"
                    f"— AI Business OS 🤖",
                )
            except Exception:
                pass

        logger.info(f"[Scheduler] Sent work log reminders to {len(slackers)} employees")
    except Exception as e:
        logger.error(f"[Scheduler] Work log reminder failed: {e}")


# ── Job: Leave Balance Reset (Jan 1, midnight) ───────────────
async def yearly_leave_reset():
    """Create new leave balances for the new year, carry forward earned leaves."""
    try:
        from datetime import date
        from src.config.db import fetch_all, fetch_one, execute

        new_year = date.today().year
        old_year = new_year - 1

        employees = await fetch_all(
            "SELECT id FROM users WHERE role = 'employee' AND is_active = TRUE"
        )

        for emp in employees:
            # Check if balance already exists for new year
            existing = await fetch_one(
                "SELECT id FROM leave_balances WHERE user_id = $1 AND year = $2",
                emp["id"], new_year,
            )
            if existing:
                continue

            # Get old balance for carry-forward
            old = await fetch_one(
                "SELECT earned_total, earned_used FROM leave_balances WHERE user_id = $1 AND year = $2",
                emp["id"], old_year,
            )
            carry = 0
            if old:
                carry = min((old["earned_total"] - old["earned_used"]), 10)  # max 10 carry

            await execute(
                """INSERT INTO leave_balances (user_id, year, earned_total)
                   VALUES ($1, $2, $3)""",
                emp["id"], new_year, 15 + max(carry, 0),
            )

        logger.info(f"[Scheduler] Leave balances created for {new_year} — {len(employees)} employees")
    except Exception as e:
        logger.error(f"[Scheduler] Leave reset failed: {e}")


# ── Start all jobs ────────────────────────────────────────────
def start_scheduler():
    """Register all cron jobs and start the scheduler."""

    # Morning digest — 9:00 AM Mon-Fri
    scheduler.add_job(morning_digest_job, "cron", hour=9, minute=0, day_of_week="mon-fri", id="morning_digest")

    # Overdue alert — 6:00 PM Mon-Fri
    scheduler.add_job(overdue_alert_job, "cron", hour=18, minute=0, day_of_week="mon-fri", id="overdue_alert")

    # Overtime detection — 7:00 PM daily
    scheduler.add_job(detect_overtime_job, "cron", hour=19, minute=0, id="overtime_detect")

    # Auto-mark absent — 10:30 AM Mon-Fri
    scheduler.add_job(mark_absent_job, "cron", hour=10, minute=30, day_of_week="mon-fri", id="mark_absent")

    # Weekly work log reminder — Monday 9:30 AM
    scheduler.add_job(weekly_work_log_reminder, "cron", hour=9, minute=30, day_of_week="mon", id="worklog_reminder")

    # Yearly leave reset — Jan 1 midnight
    scheduler.add_job(yearly_leave_reset, "cron", month=1, day=1, hour=0, minute=5, id="leave_reset")

    scheduler.start()
    logger.info("📅 Scheduler started — 6 jobs registered")
    logger.info("   • 09:00 Mon-Fri  → Morning digest")
    logger.info("   • 10:30 Mon-Fri  → Auto-mark absent")
    logger.info("   • 18:00 Mon-Fri  → Overdue alerts")
    logger.info("   • 19:00 Daily    → Overtime detection")
    logger.info("   • 09:30 Monday   → Work log reminders")
    logger.info("   • Jan 1 00:05    → Leave balance reset")