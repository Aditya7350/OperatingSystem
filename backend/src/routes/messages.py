# ============================================================
# Messages Routes — migrated from routes/messages.js
# GET    /api/messages/{agent_id}
# DELETE /api/messages/{agent_id}
# ============================================================
from fastapi import APIRouter, Depends, Query
from src.config.db import fetch_all, execute
from src.middleware.auth import require_auth

router = APIRouter()


# GET /api/messages/{agent_id}
@router.get("/{agent_id}")
async def get_messages(
    agent_id: str,
    limit: int = Query(50, ge=1, le=500),
    user: dict = Depends(require_auth),
):
    rows = await fetch_all(
        "SELECT * FROM messages WHERE agent_id = $1 ORDER BY created_at ASC LIMIT $2",
        agent_id, limit,
    )
    return [dict(r) for r in rows]


# DELETE /api/messages/{agent_id}  — clear chat history
@router.delete("/{agent_id}")
async def clear_messages(agent_id: str, user: dict = Depends(require_auth)):
    await execute("DELETE FROM messages WHERE agent_id = $1", agent_id)
    return {"cleared": True}