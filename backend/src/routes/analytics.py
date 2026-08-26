# ============================================================
# Analytics Routes — migrated from routes/analytics.js
# GET /api/analytics/summary
# GET /api/analytics/activity
# ============================================================
import asyncio
from fastapi import APIRouter, Depends, Query
from src.config.db import fetch_all
from src.middleware.auth import require_auth

router = APIRouter()


# GET /api/analytics/summary
@router.get("/summary")
async def analytics_summary(user: dict = Depends(require_auth)):
    # asyncio.gather = Promise.all
    task_stats, agent_activity, recent_logs = await asyncio.gather(
        fetch_all(
            "SELECT status, COUNT(*) AS count FROM tasks GROUP BY status"
        ),
        fetch_all(
            """SELECT a.name, a.role, a.avatar_color,
                 COUNT(t.id)                                               AS total_tasks,
                 COUNT(t.id) FILTER (WHERE t.status = 'completed')         AS completed,
                 COUNT(t.id) FILTER (WHERE t.status = 'pending_approval')  AS pending,
                 COUNT(t.id) FILTER (WHERE t.status = 'in_progress')       AS in_progress
               FROM agents a
               LEFT JOIN tasks t ON t.agent_id = a.id
               GROUP BY a.id ORDER BY completed DESC"""
        ),
        fetch_all(
            """SELECT al.*, a.name AS agent_name, a.role AS agent_role
               FROM activity_logs al
               LEFT JOIN agents a ON al.agent_id = a.id
               ORDER BY al.created_at DESC LIMIT 20"""
        ),
    )

    return {
        "taskStats":     [dict(r) for r in task_stats],
        "agentActivity": [dict(r) for r in agent_activity],
        "recentLogs":    [dict(r) for r in recent_logs],
    }


# GET /api/analytics/activity?limit=50
@router.get("/activity")
async def analytics_activity(
    limit: int = Query(50, ge=1, le=500),
    user: dict = Depends(require_auth),
):
    rows = await fetch_all(
        """SELECT al.*, a.name AS agent_name, a.role AS agent_role, a.avatar_color
           FROM activity_logs al
           LEFT JOIN agents a ON al.agent_id = a.id
           ORDER BY al.created_at DESC LIMIT $1""",
        limit,
    )
    return [dict(r) for r in rows]