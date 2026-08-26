# ============================================================
# Goals & OKRs — Tier 3
# POST /api/goals                  — create goal
# GET  /api/goals/my               — my goals
# PUT  /api/goals/{id}             — update progress
# GET  /api/goals/team             — admin: all team goals
# POST /api/goals/{id}/update      — log progress update
# ============================================================
from datetime import date
from fastapi import APIRouter, HTTPException, Depends, Query
from pydantic import BaseModel
from src.config.db import fetch_one, fetch_all, execute
from src.middleware.auth import require_auth, require_admin
from src.services.socket_manager import manager

router = APIRouter()


class GoalRequest(BaseModel):
    title: str
    description: str = ""
    category: str = "general"
    target_date: str | None = None
    quarter: str | None = None
    assigned_to: str | None = None  # admin can assign to someone else

class GoalUpdate(BaseModel):
    progress: int | None = None
    status: str | None = None
    note: str = ""


# POST /api/goals
@router.post("/", status_code=201)
async def create_goal(body: GoalRequest, user: dict = Depends(require_auth)):
    target_user = body.assigned_to if (body.assigned_to and user["role"] == "admin") else user["id"]
    quarter = body.quarter or f"Q{(date.today().month - 1) // 3 + 1}-{date.today().year}"

    row = await fetch_one(
        """INSERT INTO goals (user_id, title, description, category, target_date, quarter, created_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *""",
        target_user, body.title, body.description, body.category,
        body.target_date, quarter, user["id"],
    )
    return dict(row)


# GET /api/goals/my
@router.get("/my")
async def my_goals(
    status: str = "active",
    quarter: str | None = None,
    user: dict = Depends(require_auth),
):
    sql = "SELECT * FROM goals WHERE user_id = $1"
    params = [user["id"]]
    if status != "all":
        params.append(status)
        sql += f" AND status = ${len(params)}"
    if quarter:
        params.append(quarter)
        sql += f" AND quarter = ${len(params)}"
    sql += " ORDER BY created_at DESC"
    rows = await fetch_all(sql, *params)
    return [dict(r) for r in rows]


# PUT /api/goals/{goal_id}
@router.put("/{goal_id}")
async def update_goal(goal_id: str, body: GoalUpdate, user: dict = Depends(require_auth)):
    goal = await fetch_one("SELECT * FROM goals WHERE id = $1", goal_id)
    if not goal:
        raise HTTPException(404, "Goal not found")
    if goal["user_id"] != user["id"] and user["role"] != "admin":
        raise HTTPException(403, "Forbidden")

    sets, vals = [], []
    if body.progress is not None:
        vals.append(body.progress)
        sets.append(f"progress = ${len(vals)}")
        # Auto-complete if 100%
        if body.progress >= 100:
            sets.append("status = 'completed'")
    if body.status:
        vals.append(body.status)
        sets.append(f"status = ${len(vals)}")

    if not sets:
        raise HTTPException(400, "Nothing to update")

    vals.append(goal_id)
    row = await fetch_one(
        f"UPDATE goals SET {', '.join(sets)}, updated_at = NOW() WHERE id = ${len(vals)} RETURNING *",
        *vals,
    )

    # Log the update
    if body.progress is not None:
        await execute(
            """INSERT INTO goal_updates (goal_id, user_id, old_progress, new_progress, note)
               VALUES ($1, $2, $3, $4, $5)""",
            goal_id, user["id"], goal["progress"], body.progress, body.note,
        )

    return dict(row)


# POST /api/goals/{goal_id}/update — log a progress note
@router.post("/{goal_id}/update")
async def log_goal_update(goal_id: str, body: GoalUpdate, user: dict = Depends(require_auth)):
    return await update_goal(goal_id, body, user)


# GET /api/goals/team (admin)
@router.get("/team")
async def team_goals(
    quarter: str | None = None,
    admin: dict = Depends(require_admin),
):
    q = quarter or f"Q{(date.today().month - 1) // 3 + 1}-{date.today().year}"
    rows = await fetch_all(
        """SELECT g.*, u.name, u.department, u.avatar_color
           FROM goals g JOIN users u ON g.user_id = u.id
           WHERE g.quarter = $1
           ORDER BY u.name, g.status, g.progress DESC""",
        q,
    )
    goals = [dict(r) for r in rows]
    total = len(goals)
    completed = sum(1 for g in goals if g["status"] == "completed")
    avg_progress = sum(g["progress"] for g in goals) / total if total else 0
    return {
        "quarter": q,
        "goals": goals,
        "stats": {"total": total, "completed": completed, "avg_progress": round(avg_progress)},
    }