from datetime import date
from typing import Optional
from fastapi import APIRouter, HTTPException, Depends, Query
from pydantic import BaseModel
from src.config.db import fetch_one, fetch_all, execute
from src.config.logger import logger
from src.middleware.auth import require_auth, require_admin
from src.services.socket_manager import manager
from src.services.whatsappService import (
    get_admin_phones,
    send_employee_note_alert,
    send_task_completion_summary,
)

router = APIRouter()


class CreateAssignment(BaseModel):
    assignedTo: str
    title: str
    description: str = ""
    dueDate: str | None = None
    priority: str = "normal"
    taskId: str | None = None

class BulkAssignment(BaseModel):
    userIds: list[str]
    title: str
    description: str = ""
    dueDate: str | None = None
    priority: str = "normal"

class UpdateAssignment(BaseModel):
    status: str | None = None
    notes: str | None = None
    priority: str | None = None
    dueDate: str | None = None
    title: str | None = None
    description: str | None = None


async def notify_admin_on_note(assignment: dict) -> None:
    admins = await get_admin_phones()
    await send_employee_note_alert(
        admins,
        assignment["employee_name"],
        assignment["title"],
        assignment["notes"],
    )


async def notify_admin_on_completion(assignment: dict) -> None:
    admins = await get_admin_phones()
    await send_task_completion_summary(
        admins,
        assignment["employee_name"],
        assignment["title"],
        assignment.get("notes"),
        assignment.get("description"),
    )


# GET /api/assignments
@router.get("/")
async def list_assignments(
    status: str | None = None,
    date: str | None = None,
    userId: str | None = None,
    user: dict = Depends(require_auth),
):
    sql = """
        SELECT a.*,
          u.name AS assigned_to_name, u.email AS assigned_to_email, u.avatar_color AS user_color,
          COALESCE(b.name, 'AI Orchestrator') AS assigned_by_name
        FROM assignments a
        LEFT JOIN users u ON a.assigned_to = u.id
        LEFT JOIN users b ON a.assigned_by = b.id
        WHERE 1=1
    """
    params = []

    # Employees only see their own
    if user["role"] != "admin":
        params.append(user["id"])
        sql += f" AND a.assigned_to = ${len(params)}"
    elif userId:
        params.append(userId)
        sql += f" AND a.assigned_to = ${len(params)}"

    if status:
        params.append(status)
        sql += f" AND a.status = ${len(params)}"
    if date:
        params.append(date)
        sql += f" AND a.due_date = ${len(params)}"

    sql += " ORDER BY a.due_date ASC, a.priority DESC, a.created_at DESC"

    rows = await fetch_all(sql, *params)
    return [dict(r) for r in rows]


# GET /api/assignments/today
@router.get("/today")
async def today_assignments(
    userId: str | None = None,
    user: dict = Depends(require_auth),
):
    target_user = userId if user["role"] == "admin" else user["id"]
    today_str = date.today().isoformat()

    sql = """
        SELECT a.*,
          u.name AS assigned_to_name, u.avatar_color AS user_color,
          COALESCE(b.name, 'AI Orchestrator') AS assigned_by_name
        FROM assignments a
        LEFT JOIN users u ON a.assigned_to = u.id
        LEFT JOIN users b ON a.assigned_by = b.id
        WHERE a.due_date = $1
    """
    params = [today_str]

    if target_user:
        params.append(target_user)
        sql += f" AND a.assigned_to = ${len(params)}"

    sql += " ORDER BY a.priority DESC, a.created_at"

    rows = await fetch_all(sql, *params)
    return [dict(r) for r in rows]


# GET /api/assignments/user/{user_id}  (admin only)
@router.get("/user/{user_id}")
async def user_assignments(user_id: str, admin: dict = Depends(require_admin)):
    rows = await fetch_all(
        """SELECT a.*, COALESCE(b.name, 'AI Orchestrator') AS assigned_by_name
           FROM assignments a
           LEFT JOIN users b ON a.assigned_by = b.id
           WHERE a.assigned_to = $1
           ORDER BY a.due_date ASC, a.created_at DESC""",
        user_id,
    )
    return [dict(r) for r in rows]


# GET /api/assignments/notes/recent (admin only)
@router.get("/notes/recent")
async def recent_employee_notes(admin: dict = Depends(require_admin)):
    rows = await fetch_all(
        """SELECT a.id, a.title, a.status, a.notes, a.description, a.updated_at,
                  u.name AS employee_name
           FROM assignments a
           JOIN users u ON a.assigned_to = u.id
           WHERE a.notes IS NOT NULL AND a.notes <> ''
           ORDER BY a.updated_at DESC
           LIMIT 20"""
    )
    return [dict(row) for row in rows]


# POST /api/assignments
@router.post("/", status_code=201)
async def create_assignment(body: CreateAssignment, user: dict = Depends(require_admin)):
    resolved_task_id = body.taskId

    if not resolved_task_id:
        # Create placeholder task under CEO agent
        agent = await fetch_one("SELECT id FROM agents WHERE role = 'ceo' LIMIT 1")
        task_row = await fetch_one(
            """INSERT INTO tasks (agent_id, title, description, status, priority)
               VALUES ($1, $2, $3, 'completed', $4) RETURNING id""",
            agent["id"], body.title, body.description, body.priority,
        )
        resolved_task_id = task_row["id"]

    row = await fetch_one(
        """INSERT INTO assignments (task_id, assigned_to, assigned_by, title, description, due_date, priority)
           VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *""",
        resolved_task_id, body.assignedTo, user["id"],
        body.title, body.description, body.dueDate, body.priority,
    )
    result = dict(row)

    # Notify via socket
    await manager.emit_to_user(body.assignedTo, "assignment:new", result)

    # Send Email notification
    try:
        emp = await fetch_one("SELECT name, email FROM users WHERE id = $1", body.assignedTo)
        if emp and emp.get("email"):
            from src.services.emailService import send_task_assignment_email
            await send_task_assignment_email(
                to_email=emp["email"],
                employee_name=emp["name"],
                task_title=body.title,
                priority=body.priority or "normal",
                due_date=body.dueDate,
                description=body.description,
                assigned_by_name=user.get("name", "Admin"),
                assignment_id=str(row["id"]),
            )
    except Exception as e:
        logger.warning(f"[Assignments] Email notify failed: {e}")

    return result


# POST /api/assignments/bulk
@router.post("/bulk", status_code=201)
async def bulk_assign(body: BulkAssignment, user: dict = Depends(require_admin)):
    if not body.userIds:
        raise HTTPException(400, "userIds and title required")

    agent = await fetch_one("SELECT id FROM agents WHERE role = 'ceo' LIMIT 1")
    task_row = await fetch_one(
        """INSERT INTO tasks (agent_id, title, description, status, priority)
           VALUES ($1, $2, $3, 'completed', $4) RETURNING id""",
        agent["id"], body.title, body.description, body.priority,
    )
    task_id = task_row["id"]

    created = []
    for uid in body.userIds:
        row = await fetch_one(
            """INSERT INTO assignments (task_id, assigned_to, assigned_by, title, description, due_date, priority)
               VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *""",
            task_id, uid, user["id"],
            body.title, body.description, body.dueDate, body.priority,
        )
        result = dict(row)
        created.append(result)
        await manager.emit_to_user(uid, "assignment:new", result)

        # Send Email notification
        try:
            emp = await fetch_one("SELECT name, email FROM users WHERE id = $1", uid)
            if emp and emp.get("email"):
                from src.services.emailService import send_task_assignment_email
                await send_task_assignment_email(
                    to_email=emp["email"],
                    employee_name=emp["name"],
                    task_title=body.title,
                    priority=body.priority or "normal",
                    due_date=body.dueDate,
                    description=body.description,
                    assigned_by_name=user.get("name", "Admin"),
                    assignment_id=str(row["id"]),
                )
        except Exception as e:
            logger.warning(f"[Assignments] Bulk email notify failed for {uid}: {e}")

    return created


# PUT /api/assignments/{assignment_id}
@router.put("/{assignment_id}")
async def update_assignment(assignment_id: str, body: UpdateAssignment, user: dict = Depends(require_auth)):
    # Employees can only update their own
    existing = await fetch_one("SELECT assigned_to, status FROM assignments WHERE id = $1", assignment_id)
    if not existing:
        raise HTTPException(404, "Assignment not found")
    if user["role"] == "employee":
        if str(existing["assigned_to"]) != str(user["id"]):
            raise HTTPException(403, "Forbidden")

    sets = []
    vals = []

    if body.status is not None:
        vals.append(body.status)
        sets.append(f"status = ${len(vals)}")
    if body.notes is not None:
        vals.append(body.notes)
        sets.append(f"notes = ${len(vals)}")
    if body.priority and user["role"] == "admin":
        vals.append(body.priority)
        sets.append(f"priority = ${len(vals)}")
    if body.dueDate and user["role"] == "admin":
        vals.append(body.dueDate)
        sets.append(f"due_date = ${len(vals)}")
    if body.title and user["role"] == "admin":
        vals.append(body.title)
        sets.append(f"title = ${len(vals)}")
    if body.description and user["role"] == "admin":
        vals.append(body.description)
        sets.append(f"description = ${len(vals)}")

    if body.status == "completed" and existing["status"] != "completed":
        sets.append("completed_at = NOW()")
    elif body.status is not None and body.status != "completed":
        sets.append("completed_at = NULL")

    if not sets:
        raise HTTPException(400, "Nothing to update")

    vals.append(assignment_id)
    sql = f"UPDATE assignments SET {', '.join(sets)}, updated_at = NOW() WHERE id = ${len(vals)} RETURNING *"

    row = await fetch_one(sql, *vals)
    assignment = await fetch_one(
        """SELECT a.*, u.name AS employee_name
           FROM assignments a
           JOIN users u ON a.assigned_to = u.id
           WHERE a.id = $1""",
        assignment_id,
    )
    result = dict(assignment)

    if body.notes is not None:
        await manager.emit_to_dashboard("assignment:note_update", result)
        await notify_admin_on_note(result)

    if body.status == "completed" and existing["status"] != "completed":
        await notify_admin_on_completion(result)

    return result


# DELETE /api/assignments/{assignment_id}
@router.delete("/{assignment_id}")
async def delete_assignment(assignment_id: str, admin: dict = Depends(require_admin)):
    await execute("DELETE FROM assignments WHERE id = $1", assignment_id)
    return {"deleted": True}
