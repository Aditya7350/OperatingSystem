# ============================================================
# Inbox Routes — Read, Triage, Draft & Reply to Emails
# ============================================================
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from src.middleware.auth import require_admin
from src.config.db import fetch_all, fetch_one
from src.services.inbox_service import (
    inbox_summary,
    sync_inbox,
    regenerate_reply_draft,
    send_inbox_reply,
)

router = APIRouter()


class SyncRequest(BaseModel):
    limit: int = 20


class UpdateEmailRequest(BaseModel):
    is_read: bool | None = None
    status: str | None = None
    draft_reply: str | None = None
    category: str | None = None
    priority: str | None = None


class DraftReplyRequest(BaseModel):
    instruction: str = ""


class SendReplyRequest(BaseModel):
    body: str | None = None
    subject: str | None = None


@router.get("/summary")
async def get_summary(admin: dict = Depends(require_admin)):
    return await inbox_summary()


@router.get("/")
async def list_emails(
    category: str | None = None,
    priority: str | None = None,
    status: str | None = None,
    search: str | None = None,
    limit: int = 100,
    admin: dict = Depends(require_admin),
):
    sql = "SELECT * FROM inbox_emails WHERE 1=1"
    params = []
    if category:
        params.append(category)
        sql += f" AND category = ${len(params)}"
    if priority:
        params.append(priority)
        sql += f" AND priority = ${len(params)}"
    if status:
        params.append(status)
        sql += f" AND status = ${len(params)}"
    else:
        sql += " AND status != 'archived'"
    if search and search.strip():
        params.append(f"%{search.strip()}%")
        sql += f" AND (subject ILIKE ${len(params)} OR from_name ILIKE ${len(params)} OR from_email ILIKE ${len(params)} OR ai_summary ILIKE ${len(params)})"
    params.append(max(1, min(limit, 300)))
    sql += f" ORDER BY received_at DESC LIMIT ${len(params)}"
    rows = await fetch_all(sql, *params)
    return [dict(r) for r in rows]


@router.post("/sync")
async def trigger_sync(body: SyncRequest = SyncRequest(), admin: dict = Depends(require_admin)):
    try:
        return await sync_inbox(limit=max(1, min(body.limit, 100)))
    except Exception as exc:
        raise HTTPException(502, str(exc))


@router.get("/{email_id}")
async def get_email(email_id: str, admin: dict = Depends(require_admin)):
    row = await fetch_one("SELECT * FROM inbox_emails WHERE id = $1", email_id)
    if not row:
        raise HTTPException(404, "Email not found")
    return dict(row)


@router.put("/{email_id}")
async def update_email(email_id: str, body: UpdateEmailRequest, admin: dict = Depends(require_admin)):
    sets, vals = [], []
    for field in ("is_read", "status", "draft_reply", "category", "priority"):
        value = getattr(body, field)
        if value is not None:
            vals.append(value)
            sets.append(f"{field} = ${len(vals)}")
    if not sets:
        raise HTTPException(400, "Nothing to update")
    vals.append(email_id)
    row = await fetch_one(
        f"UPDATE inbox_emails SET {', '.join(sets)}, updated_at = NOW() WHERE id = ${len(vals)} RETURNING *",
        *vals,
    )
    if not row:
        raise HTTPException(404, "Email not found")
    return dict(row)


@router.post("/{email_id}/generate-reply")
async def generate_reply(email_id: str, body: DraftReplyRequest = DraftReplyRequest(), admin: dict = Depends(require_admin)):
    try:
        return await regenerate_reply_draft(email_id, body.instruction)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.post("/{email_id}/send-reply")
async def send_reply(email_id: str, body: SendReplyRequest = SendReplyRequest(), admin: dict = Depends(require_admin)):
    try:
        return await send_inbox_reply(email_id, body.body, body.subject)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except RuntimeError as e:
        raise HTTPException(502, str(e))


@router.post("/{email_id}/create-lead")
async def promote_to_lead(email_id: str, admin: dict = Depends(require_admin)):
    row = await fetch_one("SELECT * FROM inbox_emails WHERE id = $1", email_id)
    if not row:
        raise HTTPException(404, "Email not found")
    if row.get("linked_lead_id"):
        existing = await fetch_one("SELECT * FROM acquisition_leads WHERE id = $1", str(row["linked_lead_id"]))
        if existing:
            return {"lead": dict(existing), "already_linked": True}

    domain = row["from_email"].split("@")[-1] if "@" in row["from_email"] else ""
    company = domain.split(".")[0].capitalize() if domain and domain not in ("gmail.com", "yahoo.com", "outlook.com", "hotmail.com") else ""
    lead = await fetch_one(
        """INSERT INTO acquisition_leads
           (name, company, email, lead_score, status, source, platform, score_reason)
           VALUES ($1, $2, $3, 85, 'replied-positive', 'live', 'email', $4)
           RETURNING *""",
        row["from_name"] or row["from_email"],
        company or None,
        row["from_email"],
        f"Inbound email: {row['subject'][:120]}",
    )
    await fetch_one(
        "UPDATE inbox_emails SET linked_lead_id = $1, category = 'lead', updated_at = NOW() WHERE id = $2 RETURNING id",
        str(lead["id"]), email_id,
    )
    return {"lead": dict(lead), "already_linked": False}
