# ============================================================
# Tasks Routes — migrated from routes/tasks.js
# GET  /api/tasks
# GET  /api/tasks/{id}
# POST /api/tasks
# PUT  /api/tasks/{id}/approve
# PUT  /api/tasks/{id}/reject
# ============================================================
from fastapi import APIRouter, HTTPException, Depends, Query
from pydantic import BaseModel
from src.config.db import fetch_one, fetch_all
from src.middleware.auth import require_auth
from src.services.taskService import create_task, approve_task, reject_task

router = APIRouter()


class CreateTaskRequest(BaseModel):
    agentId: str
    title: str
    description: str = ""
    priority: str = "normal"

class RejectRequest(BaseModel):
    reason: str = ""


# GET /api/tasks?status=pending_approval&agentId=xxx
@router.get("/")
async def list_tasks(
    status: str | None = None,
    agentId: str | None = None,
    limit: int = Query(50, ge=1, le=500),
    user: dict = Depends(require_auth),
):
    sql = """SELECT t.*, a.name AS agent_name, a.role AS agent_role, a.avatar_color
             FROM tasks t JOIN agents a ON t.agent_id = a.id WHERE 1=1"""
    params = []

    if status:
        params.append(status)
        sql += f" AND t.status = ${len(params)}"
    if agentId:
        params.append(agentId)
        sql += f" AND t.agent_id = ${len(params)}"

    params.append(limit)
    sql += f" ORDER BY t.created_at DESC LIMIT ${len(params)}"

    rows = await fetch_all(sql, *params)
    return [dict(r) for r in rows]


# GET /api/tasks/{task_id}
@router.get("/{task_id}")
async def get_task(task_id: str, user: dict = Depends(require_auth)):
    row = await fetch_one(
        """SELECT t.*, a.name AS agent_name, a.role AS agent_role
           FROM tasks t JOIN agents a ON t.agent_id = a.id WHERE t.id = $1""",
        task_id,
    )
    if not row:
        raise HTTPException(404, "Task not found")
    return dict(row)


# POST /api/tasks
@router.post("/", status_code=201)
async def create_new_task(body: CreateTaskRequest, user: dict = Depends(require_auth)):
    task = await create_task(
        agent_id=body.agentId,
        title=body.title,
        description=body.description,
        priority=body.priority,
    )
    return task


# PUT /api/tasks/{task_id}/approve
@router.put("/{task_id}/approve")
async def approve(task_id: str, user: dict = Depends(require_auth)):
    task = await approve_task(task_id=task_id)
    return task


# PUT /api/tasks/{task_id}/reject
@router.put("/{task_id}/reject")
async def reject(task_id: str, body: RejectRequest, user: dict = Depends(require_auth)):
    task = await reject_task(task_id=task_id, reason=body.reason)
    return task