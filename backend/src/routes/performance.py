# ============================================================
# AI Performance Reviews — Tier 3
# POST /api/performance/generate/{user_id}  — admin: generate AI review
# GET  /api/performance/my                  — employee: my reviews
# GET  /api/performance/{user_id}           — admin: employee reviews
# PUT  /api/performance/{id}/publish        — admin: publish to employee
# PUT  /api/performance/{id}/acknowledge    — employee: acknowledge
# ============================================================
import asyncio
from datetime import date
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from src.config.db import fetch_one, fetch_all, execute
from src.config.logger import logger
from src.middleware.auth import require_auth, require_admin

router = APIRouter()


class AdminNotes(BaseModel):
    admin_notes: str = ""


# POST /api/performance/generate/{user_id} (admin)
@router.post("/generate/{user_id}")
async def generate_review(user_id: str, admin: dict = Depends(require_admin)):
    month = date.today().strftime("%Y-%m")

    # Check if already exists
    existing = await fetch_one(
        "SELECT id FROM performance_reviews WHERE user_id = $1 AND review_month = $2",
        user_id, month,
    )
    if existing:
        raise HTTPException(400, "Review already exists for this month. Delete it first to regenerate.")

    # Gather data for scoring
    user_row = await fetch_one("SELECT name, department FROM users WHERE id = $1", user_id)
    if not user_row:
        raise HTTPException(404, "User not found")

    att_rows, task_rows, log_rows, mood_rows = await asyncio.gather(
        fetch_all(
            "SELECT * FROM attendance WHERE user_id = $1 AND date >= $2 AND date <= $3",
            user_id, f"{month}-01", f"{month}-31",
        ),
        fetch_all(
            """SELECT a.* FROM assignments a
               WHERE a.assigned_to = $1 AND a.created_at >= $2 AND a.created_at <= $3""",
            user_id, f"{month}-01", f"{month}-31 23:59:59",
        ),
        fetch_all(
            "SELECT * FROM work_logs WHERE user_id = $1 AND date >= $2 AND date <= $3",
            user_id, f"{month}-01", f"{month}-31",
        ),
        fetch_all(
            "SELECT * FROM mood_logs WHERE user_id = $1 AND date >= $2 AND date <= $3",
            user_id, f"{month}-01", f"{month}-31",
        ),
    )

    # Calculate scores
    working_days = max(date.today().day, 1)
    att_records = [dict(r) for r in att_rows]
    present = sum(1 for a in att_records if a.get("status") in ("present", "late"))
    late = sum(1 for a in att_records if a.get("status") == "late")

    attendance_score = min(100, (present / working_days) * 100) if working_days else 0
    punctuality_score = max(0, 100 - (late / max(present, 1)) * 100) if present else 0

    tasks = [dict(r) for r in task_rows]
    completed = sum(1 for t in tasks if t.get("status") == "completed")
    task_score = (completed / len(tasks) * 100) if tasks else 50

    logs = [dict(r) for r in log_rows]
    work_log_score = min(100, (len(logs) / working_days) * 100) if working_days else 0

    overall = round((attendance_score * 0.25 + punctuality_score * 0.15 + task_score * 0.35 + work_log_score * 0.25), 1)

    # Generate AI summary
    strengths = []
    improvements = []
    if attendance_score >= 90:
        strengths.append("Excellent attendance record")
    elif attendance_score < 70:
        improvements.append("Attendance needs improvement")
    if punctuality_score >= 90:
        strengths.append("Consistently punctual")
    elif punctuality_score < 70:
        improvements.append("Frequent late arrivals")
    if task_score >= 80:
        strengths.append("Strong task completion rate")
    elif task_score < 50:
        improvements.append("Task completion rate is below expectations")
    if work_log_score >= 80:
        strengths.append("Regularly submits daily work logs")
    elif work_log_score < 50:
        improvements.append("Work log submissions are inconsistent")

    ai_summary = (
        f"Performance review for {user_row['name']} ({user_row['department']}) — {month}. "
        f"Overall score: {overall}/100. "
        f"Attended {present}/{working_days} working days. "
        f"Completed {completed}/{len(tasks)} assigned tasks. "
        f"Submitted {len(logs)}/{working_days} daily work logs."
    )

    row = await fetch_one(
        """INSERT INTO performance_reviews
           (user_id, review_month, attendance_score, task_score, punctuality_score,
            work_log_score, overall_score, ai_summary, strengths, improvements)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *""",
        user_id, month,
        round(attendance_score, 1), round(task_score, 1), round(punctuality_score, 1),
        round(work_log_score, 1), overall,
        ai_summary, "; ".join(strengths), "; ".join(improvements),
    )
    logger.info(f"[Performance] Generated review for {user_row['name']}: {overall}/100")
    return dict(row)


# GET /api/performance/my
@router.get("/my")
async def my_reviews(user: dict = Depends(require_auth)):
    rows = await fetch_all(
        """SELECT * FROM performance_reviews
           WHERE user_id = $1 AND status = 'published'
           ORDER BY review_month DESC""",
        user["id"],
    )
    return [dict(r) for r in rows]


# GET /api/performance/{user_id} (admin)
@router.get("/{user_id}")
async def user_reviews(user_id: str, admin: dict = Depends(require_admin)):
    rows = await fetch_all(
        "SELECT * FROM performance_reviews WHERE user_id = $1 ORDER BY review_month DESC",
        user_id,
    )
    return [dict(r) for r in rows]


# PUT /api/performance/{review_id}/publish (admin)
@router.put("/{review_id}/publish")
async def publish_review(review_id: str, body: AdminNotes = AdminNotes(), admin: dict = Depends(require_admin)):
    row = await fetch_one(
        """UPDATE performance_reviews SET status = 'published', admin_notes = $1, updated_at = NOW()
           WHERE id = $2 RETURNING *""",
        body.admin_notes, review_id,
    )
    if not row:
        raise HTTPException(404, "Review not found")
    return {"published": True, "review": dict(row)}


# PUT /api/performance/{review_id}/acknowledge (employee)
@router.put("/{review_id}/acknowledge")
async def acknowledge_review(review_id: str, user: dict = Depends(require_auth)):
    row = await fetch_one(
        """UPDATE performance_reviews SET status = 'acknowledged', acknowledged_at = NOW()
           WHERE id = $1 AND user_id = $2 AND status = 'published' RETURNING *""",
        review_id, user["id"],
    )
    if not row:
        raise HTTPException(404, "Review not found or not published")
    return {"acknowledged": True}