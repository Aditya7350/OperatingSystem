# ============================================================
# Agents Routes — migrated from routes/agents.js
# GET  /api/agents
# GET  /api/agents/:id
# POST /api/agents/:id/chat
# POST /api/agents/ceo/orchestrate
# ============================================================
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from src.config.db import fetch_one, fetch_all
from src.config.logger import logger
from src.middleware.auth import require_auth
from src.services.socket_manager import manager

# These will be migrated when you upload claudeService.js / taskService.js
# For now, stubs that you'll replace:
from src.services.claudeService import run_agent_completion, ceo_orchestrate
from src.services.taskService import create_task

router = APIRouter()


class ChatRequest(BaseModel):
    message: str
    taskId: str | None = None

class OrchestratRequest(BaseModel):
    goal: str


# GET /api/agents
@router.get("/")
async def list_agents(user: dict = Depends(require_auth)):
    rows = await fetch_all(
        """SELECT a.*,
             (SELECT COUNT(*) FROM tasks t WHERE t.agent_id = a.id AND t.status = 'pending_approval') AS pending_tasks,
             (SELECT COUNT(*) FROM tasks t WHERE t.agent_id = a.id AND t.status = 'completed')        AS completed_tasks
           FROM agents a ORDER BY a.created_at"""
    )
    return [dict(r) for r in rows]


# GET /api/agents/{agent_id}
@router.get("/{agent_id}")
async def get_agent(agent_id: str, user: dict = Depends(require_auth)):
    row = await fetch_one("SELECT * FROM agents WHERE id = $1", agent_id)
    if not row:
        raise HTTPException(404, "Agent not found")
    return dict(row)


# POST /api/agents/{agent_id}/chat
@router.post("/{agent_id}/chat")
async def chat_with_agent(agent_id: str, body: ChatRequest, user: dict = Depends(require_auth)):
    result = await run_agent_completion(
        agent_id=agent_id,
        user_message=body.message,
        task_id=body.taskId,
    )

    # Broadcast to all dashboard clients
    await manager.emit_to_dashboard("new_message", {
        "agentId": agent_id,
        "role": "assistant",
        "content": result["text"],
    })

    return {"response": result["text"], "usage": result["usage"]}


# POST /api/agents/ceo/orchestrate
@router.post("/ceo/orchestrate")
async def orchestrate_goal(body: OrchestratRequest, user: dict = Depends(require_auth)):
    # Get CEO agent id
    ceo = await fetch_one("SELECT id FROM agents WHERE role = 'ceo' LIMIT 1")
    if not ceo:
        raise HTTPException(404, "CEO agent not found")
    ceo_agent_id = ceo["id"]

    plan = await ceo_orchestrate(ceo_agent_id=ceo_agent_id, goal=body.goal)

    # Create pending tasks for each planned task
    created_tasks = []
    for t in plan.get("tasks", []):
        agent_row = await fetch_one(
            "SELECT id FROM agents WHERE role = $1 LIMIT 1", t["agentRole"]
        )
        if not agent_row:
            continue

        task = await create_task(
            agent_id=agent_row["id"],
            title=t["title"],
            description=t.get("description", ""),
            priority=t.get("priority", "normal"),
            delegated_by=ceo_agent_id,
        )
        created_tasks.append(task)

    return {"plan": plan, "tasksCreated": created_tasks}

@router.get("/test")
async def test():
    return {"message": "Agents router loaded"}