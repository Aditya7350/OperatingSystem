# ============================================================
# Task Service — Full Implementation
# Create, approve (triggers agent execution), reject tasks
# ============================================================
import json
from src.config.db import fetch_one, execute
from src.config.logger import logger
from src.services.socket_manager import manager


async def create_task(
    agent_id: str,
    title: str,
    description: str = "",
    priority: str = "normal",
    delegated_by: str | None = None,
) -> dict:
    """Create a pending task and notify dashboard."""
    row = await fetch_one(
        """INSERT INTO tasks (agent_id, title, description, priority, delegated_by, status)
           VALUES ($1, $2, $3, $4, $5, 'pending_approval')
           RETURNING *""",
        agent_id, title, description, priority, delegated_by,
    )
    result = dict(row)

    # Log activity
    await execute(
        """INSERT INTO activity_logs (agent_id, task_id, event_type, description)
           VALUES ($1, $2, 'task_created', $3)""",
        agent_id, result["id"], f"Task created: {title}",
    )

    await manager.emit_to_dashboard("task:new", {
        "id": str(result["id"]), "title": title, "priority": priority,
    })
    logger.info(f"[Task] Created: {title} for agent {agent_id}")
    return result


async def approve_task(task_id: str) -> dict:
    """Approve a pending task, then trigger agent execution."""
    row = await fetch_one(
        """UPDATE tasks SET status = 'in_progress', started_at = NOW(), updated_at = NOW()
           WHERE id = $1 RETURNING *""",
        task_id,
    )
    if not row:
        raise ValueError("Task not found")

    result = dict(row)

    # Log activity
    await execute(
        """INSERT INTO activity_logs (agent_id, task_id, event_type, description)
           VALUES ($1, $2, 'task_approved', $3)""",
        result["agent_id"], task_id, f"Task approved: {result['title']}",
    )

    await manager.emit_to_dashboard("task:updated", {
        "id": str(result["id"]), "status": "in_progress",
    })

    # Trigger agent execution in background
    import asyncio
    asyncio.create_task(_execute_in_background(task_id))

    logger.info(f"[Task] Approved: {result['title']} (id={task_id})")
    return result


async def reject_task(task_id: str, reason: str = "") -> dict:
    """Reject a pending task."""
    row = await fetch_one(
        """UPDATE tasks SET status = 'rejected', rejection_reason = $2, updated_at = NOW()
           WHERE id = $1 RETURNING *""",
        task_id, reason,
    )
    if not row:
        raise ValueError("Task not found")

    result = dict(row)

    await execute(
        """INSERT INTO activity_logs (agent_id, task_id, event_type, description)
           VALUES ($1, $2, 'task_rejected', $3)""",
        result["agent_id"], task_id, f"Task rejected: {result['title']} — {reason}",
    )

    await manager.emit_to_dashboard("task:updated", {
        "id": str(result["id"]), "status": "rejected",
    })
    logger.info(f"[Task] Rejected: {result['title']} (id={task_id})")
    return result


async def _execute_in_background(task_id: str):
    """Run agent execution as a background task after approval."""
    try:
        from services.claudeService import execute_task_with_agent
        result = await execute_task_with_agent(task_id)

        await manager.emit_to_dashboard("task:completed", {
            "id": task_id, "status": "completed",
        })
    except Exception as e:
        logger.error(f"[Task] Background execution failed for {task_id}: {e}")
        await manager.emit_to_dashboard("task:failed", {
            "id": task_id, "status": "failed", "error": str(e),
        })