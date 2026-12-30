# ============================================================
# Orchestration Routes — FIXED admin id resolution
# ============================================================
from datetime import date, timedelta
import json
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from src.config.db import fetch_one, fetch_all, execute
from config.logger import logger
from middleware.auth import require_auth, require_admin
from services.socket_manager import manager
from services.assignment_engine import (
    find_best_employee_for_task, update_employee_workload, recalculate_performance_score,
)
from services.task_briefing import generate_briefing
from services.agent_review import review_submitted_work
from services.claudeService import ceo_orchestrate

router = APIRouter()


class StartOrchestrationRequest(BaseModel):
    goal: str

class SubmitWorkRequest(BaseModel):
    content: str


# def _get_user_id(user_dict: dict) -> str | None:
#     """Try multiple keys to find the user ID."""
#     return (
#         user_dict.get("id")
#         or user_dict.get("userId")
#         or user_dict.get("user_id")
#         or user_dict.get("sub")
#     )
def _get_user_id(user_dict: dict) -> str | None:
    """Try multiple keys to find the user ID and convert to string."""
    uid = (
        user_dict.get("id")
        or user_dict.get("userId")
        or user_dict.get("user_id")
        or user_dict.get("sub")
    )
    return str(uid) if uid else None

# ═════════════════════════════════════════════════════════════
# STEP 1: CEO plans
# ═════════════════════════════════════════════════════════════
@router.post("/start")
async def start_orchestration(body: StartOrchestrationRequest, user: dict = Depends(require_admin)):
    user_id = _get_user_id(user)
    if not user_id:
        logger.error(f"[Orchestration/start] No user id. Keys: {list(user.keys())}")
        raise HTTPException(500, "Session invalid — please log out and log back in")

    ceo = await fetch_one("SELECT id FROM agents WHERE role = 'ceo' LIMIT 1")
    if not ceo:
        raise HTTPException(404, "CEO agent not found")

    plan = await ceo_orchestrate(ceo_agent_id=str(ceo["id"]), goal=body.goal)

    plan_json = json.dumps(plan)
    task_count = len(plan.get("tasks", []))

    session = await fetch_one("""
         INTO orchestration_sessions
        (goal, initiated_by, ceo_plan, total_tasks, status)
        VALUES ($1, $2, $3::jsonb, $4, 'planning')
        RETURNING *
    """,
        body.goal, user_id, plan_json, task_count,
    )

    created_tasks = []
    for t in plan.get("tasks", []):
        agent_row = await fetch_one(
            "SELECT id FROM agents WHERE role = $1 LIMIT 1", t.get("agentRole", "operations")
        )
        if not agent_row:
            continue

        task_row = await fetch_one(
            """INSERT INTO tasks (agent_id, delegated_by, title, description, priority, status)
               VALUES ($1, $2, $3, $4, $5, 'pending_approval')
               RETURNING *""",
            agent_row["id"], ceo["id"],
            t.get("title", "Untitled"),
            t.get("description", ""),
            t.get("priority", "normal"),
        )
        d = dict(task_row)
        d["agent_role"] = t.get("agentRole")
        created_tasks.append(d)

    await manager.emit_to_dashboard("orchestration:started", {
        "session_id": str(session["id"]),
        "goal": body.goal,
        "task_count": len(created_tasks),
    })

    return {
        "session_id": str(session["id"]),
        "goal": body.goal,
        "plan": plan,
        "tasks": created_tasks,
        "message": f"CEO created {len(created_tasks)} tasks. Review and approve to auto-assign.",
    }


# ═════════════════════════════════════════════════════════════
# STEP 2: Auto-assign
# ═════════════════════════════════════════════════════════════
@router.post("/approve-all/{session_id}")
async def approve_and_auto_assign(session_id: str, admin: dict = Depends(require_admin)):
    # ── FIXED: resolve admin id from multiple possible keys ──
    admin_id = _get_user_id(admin)
    logger.info(f"[Orchestration] admin dict keys: {list(admin.keys())}, resolved id: {admin_id}")

    if not admin_id:
        logger.error(f"[Orchestration] Admin has no id. Full dict: {admin}")
        raise HTTPException(500, "Admin session invalid — please log out and log back in")

    session = await fetch_one("SELECT * FROM orchestration_sessions WHERE id = $1", session_id)
    if not session:
        raise HTTPException(404, "Orchestration session not found")

    ceo = await fetch_one("SELECT id FROM agents WHERE role = 'ceo' LIMIT 1")
    tasks = await fetch_all(
        """SELECT t.*, a.role AS agent_role, a.name AS agent_name
           FROM tasks t
           JOIN agents a ON a.id = t.agent_id
           WHERE t.delegated_by = $1 AND t.status = 'pending_approval'
           AND t.created_at >= $2
           ORDER BY
             CASE t.priority
               WHEN 'urgent' THEN 1 WHEN 'high' THEN 2
               WHEN 'normal' THEN 3 ELSE 4
             END""",
        ceo["id"], session["created_at"],
    )

    if not tasks:
        raise HTTPException(400, "No pending tasks to assign")

    assigned = []
    unassigned = []

    for task in tasks:
        task_dict = dict(task)
        agent_role = task_dict["agent_role"]

        best = await find_best_employee_for_task(
            agent_role=agent_role,
            task_priority=task_dict["priority"],
        )

        if not best:
            unassigned.append({
                "task_id": str(task_dict["id"]),
                "title": task_dict["title"],
                "reason": "No suitable employee available",
            })
            continue

        priority_days = {"urgent": 1, "high": 2, "normal": 3, "low": 7}
        due = (date.today() + timedelta(days=priority_days.get(task_dict["priority"], 3))).isoformat()

        # ── FIXED: cast UUIDs properly + use resolved admin_id ──
        assignment_row = await fetch_one(
            """INSERT INTO assignments
                 (task_id, assigned_to, assigned_by, title, description, due_date, priority, status)
               VALUES ($1, $2::uuid, $3::uuid, $4, $5, $6, $7, 'pending')
               RETURNING *""",
            task_dict["id"], best["user_id"], admin_id,
            task_dict["title"], task_dict["description"],
            due, task_dict["priority"],
        )

        await execute(
            "UPDATE tasks SET status = 'in_progress', started_at = NOW() WHERE id = $1",
            task_dict["id"],
        )

        try:
            briefing = await generate_briefing(
                agent_id=str(task_dict["agent_id"]),
                assignment_id=str(assignment_row["id"]),
                task_title=task_dict["title"],
                task_description=task_dict["description"] or "",
                priority=task_dict["priority"],
                due_date=due,
                employee_name=best["name"],
            )
        except Exception as e:
            logger.warning(f"[Orchestration] Briefing failed: {e}")
            briefing = {}

        await update_employee_workload(best["user_id"], delta=1)

        await manager.emit_to_user(best["user_id"], "assignment:new", {
            "assignment_id": str(assignment_row["id"]),
            "title": task_dict["title"],
            "priority": task_dict["priority"],
            "due_date": due,
            "agent_name": task_dict["agent_name"],
        })
        await manager.emit_to_dashboard("orchestration:assigned", {
            "task_title": task_dict["title"],
            "agent": task_dict["agent_name"],
            "employee": best["name"],
            "match_score": best["match_score"],
        })

        try:
            if best.get("phone"):
                from services.whatsappService import send_task_template
                await send_task_template(
                    to=best["phone"],
                    employee_name=best["name"],
                    agent_name=task_dict["agent_name"],
                    task_title=task_dict["title"],
                    priority=task_dict["priority"],
                    due_date=due,
                )

                # await send_whatsapp(best["phone"],
                #     f"📋 *New Task Assigned*\n\n"
                #     f"From: {task_dict['agent_name']}\n"
                #     f"Task: *{task_dict['title']}*\n"
                #     f"Priority: {task_dict['priority'].upper()}\n"
                #     f"Due: {due}\n\n"
                #     f"Open your dashboard to see the full briefing.\n\n"
                #     f"— AI Business OS")
        except Exception as e:
            logger.warning(f"[Orchestration] WhatsApp notify failed: {e}")

        # Send Email notification
        try:
            if best.get("email"):
                from services.emailService import send_task_assignment_email
                await send_task_assignment_email(
                    to_email=best["email"],
                    employee_name=best["name"],
                    task_title=task_dict["title"],
                    priority=task_dict["priority"],
                    due_date=due,
                    description=task_dict.get("description"),
                    assigned_by_name=task_dict.get("agent_name", "AI Orchestrator"),
                    assignment_id=str(assignment_row["id"]),
                )
        except Exception as e:
            logger.warning(f"[Orchestration] Email notify failed: {e}")

        assigned.append({
            "task_id": str(task_dict["id"]),
            "assignment_id": str(assignment_row["id"]),
            "task_title": task_dict["title"],
            "agent_name": task_dict["agent_name"],
            "employee_name": best["name"],
            "employee_id": best["user_id"],
            "match_score": best["match_score"],
            "due_date": due,
            "priority": task_dict["priority"],
            "briefing_preview": briefing.get("briefing", "")[:200] if briefing else "",
        })

    await execute(
        """UPDATE orchestration_sessions
           SET tasks_assigned = $1, status = 'executing'
           WHERE id = $2""",
        len(assigned), session_id,
    )

    logger.info(f"[Orchestration] Session {session_id}: {len(assigned)} assigned, {len(unassigned)} skipped")

    return {
        "session_id": session_id,
        "assigned_count": len(assigned),
        "unassigned_count": len(unassigned),
        "assigned": assigned,
        "unassigned": unassigned,
        "message": f"✅ Auto-assigned {len(assigned)} tasks to your team!",
    }


# ═════════════════════════════════════════════════════════════
# STEP 3: Submit work
# ═════════════════════════════════════════════════════════════
@router.post("/submit/{assignment_id}")
async def submit_work(assignment_id: str, body: SubmitWorkRequest, user: dict = Depends(require_auth)):
    user_id = _get_user_id(user)
    assignment = await fetch_one("SELECT * FROM assignments WHERE id = $1", assignment_id)
    if not assignment:
        raise HTTPException(404, "Assignment not found")
    if str(assignment["assigned_to"]) != str(user_id) and user.get("role") != "admin":
        raise HTTPException(403, "This is not your task")

    await execute(
        """UPDATE assignments SET status = 'completed', notes = $1,
           completed_at = NOW(), updated_at = NOW() WHERE id = $2""",
        body.content, assignment_id,
    )

    review = await review_submitted_work(assignment_id, body.content)

    verdict = review.get("verdict", "approved")
    if verdict == "needs_revision":
        await execute("UPDATE assignments SET status = 'in_progress' WHERE id = $1", assignment_id)
    elif verdict == "escalate":
        await execute("UPDATE assignments SET status = 'needs_admin_review' WHERE id = $1", assignment_id)

    await update_employee_workload(str(assignment["assigned_to"]), delta=-1)
    await recalculate_performance_score(str(assignment["assigned_to"]))

    await manager.emit_to_dashboard("assignment:reviewed", {
        "assignment_id": assignment_id,
        "verdict": verdict,
        "score": review.get("score"),
    })

    return {
        "assignment_id": assignment_id,
        "review": review,
        "message": {
            "approved": "✅ Great work! Your submission was approved.",
            "needs_revision": "🔄 Please review the feedback and resubmit.",
            "escalate": "⚠️ This has been sent to admin for review.",
        }.get(verdict, "Submitted."),
    }


# ═════════════════════════════════════════════════════════════
# Live Dashboard
# ═════════════════════════════════════════════════════════════
@router.get("/live")
async def live_orchestration_view(admin: dict = Depends(require_admin)):
    rows = await fetch_all(
        """SELECT
             a.id AS assignment_id, a.title, a.status, a.priority, a.due_date,
             a.created_at, a.completed_at,
             u.id AS employee_id, u.name AS employee_name, u.avatar_color AS employee_color,
             ag.id AS agent_id, ag.name AS agent_name, ag.role AS agent_role,
             ag.avatar_color AS agent_color,
             tb.briefing,
             ps.current_score AS employee_score
           FROM assignments a
           JOIN users u ON a.assigned_to = u.id
           LEFT JOIN task_briefings tb ON tb.assignment_id = a.id
           LEFT JOIN agents ag ON ag.id = tb.agent_id
           LEFT JOIN performance_scores ps ON ps.user_id = u.id
           WHERE a.status IN ('pending', 'in_progress', 'needs_admin_review')
           ORDER BY
             CASE a.priority
               WHEN 'urgent' THEN 1 WHEN 'high' THEN 2
               WHEN 'normal' THEN 3 ELSE 4
             END,
             a.due_date"""
    )
    return [dict(r) for r in rows]


@router.get("/sessions")
async def list_sessions(admin: dict = Depends(require_admin)):
    rows = await fetch_all(
        "SELECT * FROM orchestration_sessions ORDER BY created_at DESC LIMIT 30"
    )
    return [dict(r) for r in rows]


@router.get("/sessions/{session_id}")
async def session_detail(session_id: str, admin: dict = Depends(require_admin)):
    session = await fetch_one("SELECT * FROM orchestration_sessions WHERE id = $1", session_id)
    if not session:
        raise HTTPException(404, "Session not found")

    tasks = await fetch_all(
        """SELECT
             t.id AS task_id, t.title, t.description, t.status AS task_status, t.priority,
             ag.name AS agent_name, ag.role AS agent_role, ag.avatar_color AS agent_color,
             a.id AS assignment_id, a.status AS assignment_status,
             u.id AS employee_id, u.name AS employee_name, u.avatar_color AS employee_color,
             ar.score AS review_score, ar.verdict AS review_verdict
           FROM tasks t
           LEFT JOIN agents ag ON ag.id = t.agent_id
           LEFT JOIN assignments a ON a.task_id = t.id
           LEFT JOIN users u ON u.id = a.assigned_to
           LEFT JOIN agent_reviews ar ON ar.assignment_id = a.id
           WHERE t.delegated_by = (SELECT id FROM agents WHERE role = 'ceo' LIMIT 1)
           AND t.created_at >= $1 AND t.created_at <= $2""",
        session["created_at"], session["created_at"] + timedelta(minutes=5),
    )

    return {"session": dict(session), "tasks": [dict(t) for t in tasks]}


@router.get("/my-assignment/{assignment_id}")
async def get_my_assignment_briefing(assignment_id: str, user: dict = Depends(require_auth)):
    user_id = _get_user_id(user)
    assignment = await fetch_one(
        """SELECT
             a.*,
             tb.briefing, tb.expected_output, tb.deadline_reason, tb.priority_reason,
             ag.name AS agent_name, ag.role AS agent_role, ag.avatar_color AS agent_color,
             b.name AS assigned_by_name
           FROM assignments a
           LEFT JOIN task_briefings tb ON tb.assignment_id = a.id
           LEFT JOIN agents ag ON ag.id = tb.agent_id
           LEFT JOIN users b ON a.assigned_by = b.id
           WHERE a.id = $1""",
        assignment_id,
    )

    if not assignment:
        raise HTTPException(404, "Assignment not found")
    if str(assignment["assigned_to"]) != str(user_id) and user.get("role") != "admin":
        raise HTTPException(403, "This is not your assignment")

    reviews = await fetch_all(
        "SELECT * FROM agent_reviews WHERE assignment_id = $1 ORDER BY created_at DESC",
        assignment_id,
    )

    return {"assignment": dict(assignment), "reviews": [dict(r) for r in reviews]}