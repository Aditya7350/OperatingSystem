from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from src.middleware.auth import require_admin
from src.config.db import fetch_all, fetch_one, execute
from src.services.acquisition_service import (
    acquisition_summary,
    upsert_demo_cycle,
    purge_demo_data,
    run_lead_finder,
    run_lead_checker,
    run_dm_writer,
    send_lead_draft,
    send_digest,
    run_followup_bot,
    run_call_booker,
)

router = APIRouter()


class LimitRequest(BaseModel):
    limit: int = 25
    search_query: str = "Founder OR CEO OR Owner"
    locations: list[str] | None = None
    job_titles: list[str] | None = None
    platform: str = "linkedin"


class CheckerRequest(BaseModel):
    limit: int = 50


class DmWriterRequest(BaseModel):
    min_score: int = 60
    limit: int = 50


class CreateLeadRequest(BaseModel):
    name: str
    title: str | None = None
    company: str | None = None
    city: str | None = None
    email: str | None = None
    linkedin_url: str | None = None
    ig_handle: str | None = None
    website: str | None = None
    platform: str = "manual"


class UpdateLeadRequest(BaseModel):
    name: str | None = None
    title: str | None = None
    company: str | None = None
    city: str | None = None
    email: str | None = None
    ig_handle: str | None = None
    status: str | None = None
    draft_subject: str | None = None
    draft_body: str | None = None


class SendDraftRequest(BaseModel):
    subject: str | None = None
    body: str | None = None
    email: str | None = None
    manual_channel: bool = False


@router.get("/summary")
async def summary(source: str | None = None, admin: dict = Depends(require_admin)):
    return await acquisition_summary(source=source)


@router.get("/leads")
async def leads(
    status: str | None = None,
    source: str | None = None,
    search: str | None = None,
    admin: dict = Depends(require_admin),
):
    sql = "SELECT * FROM acquisition_leads WHERE 1=1"
    params = []
    if status:
        params.append(status)
        sql += f" AND status = ${len(params)}"
    if source:
        params.append(source)
        sql += f" AND source = ${len(params)}"
    if search and search.strip():
        params.append(f"%{search.strip()}%")
        sql += f" AND (name ILIKE ${len(params)} OR company ILIKE ${len(params)} OR city ILIKE ${len(params)} OR email ILIKE ${len(params)})"
    sql += " ORDER BY (source = 'live') DESC, lead_score DESC, updated_at DESC LIMIT 500"
    rows = await fetch_all(sql, *params)
    return [dict(row) for row in rows]


@router.post("/leads", status_code=201)
async def create_lead(body: CreateLeadRequest, admin: dict = Depends(require_admin)):
    if not body.name.strip():
        raise HTTPException(400, "Lead name is required")
    row = await fetch_one(
        """INSERT INTO acquisition_leads
           (name, title, company, city, email, linkedin_url, ig_handle, website,
            status, source, platform)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'new','live',$9)
           RETURNING *""",
        body.name.strip(), body.title, body.company, body.city,
        body.email.strip().lower() if body.email else None,
        body.linkedin_url, body.ig_handle, body.website, body.platform,
    )
    return dict(row)


@router.put("/leads/{lead_id}")
async def update_lead(lead_id: str, body: UpdateLeadRequest, admin: dict = Depends(require_admin)):
    sets, vals = [], []
    for field in ("name", "title", "company", "city", "email", "ig_handle", "status", "draft_subject", "draft_body"):
        val = getattr(body, field)
        if val is not None:
            vals.append(val)
            sets.append(f"{field} = ${len(vals)}")
    if not sets:
        raise HTTPException(400, "Nothing to update")
    vals.append(lead_id)
    row = await fetch_one(
        f"UPDATE acquisition_leads SET {', '.join(sets)}, updated_at = NOW() WHERE id = ${len(vals)} RETURNING *",
        *vals,
    )
    if not row:
        raise HTTPException(404, "Lead not found")
    return dict(row)


@router.delete("/leads/{lead_id}")
async def delete_lead(lead_id: str, admin: dict = Depends(require_admin)):
    await execute("DELETE FROM acquisition_leads WHERE id = $1", lead_id)
    return {"deleted": True}


@router.post("/leads/{lead_id}/send-draft")
async def send_draft(lead_id: str, body: SendDraftRequest = SendDraftRequest(), admin: dict = Depends(require_admin)):
    try:
        return await send_lead_draft(
            lead_id=lead_id,
            subject=body.subject,
            body=body.body,
            email_override=body.email,
            manual_channel=body.manual_channel,
        )
    except ValueError as e:
        raise HTTPException(400, str(e))
    except RuntimeError as e:
        raise HTTPException(502, str(e))


@router.get("/runs")
async def runs(admin: dict = Depends(require_admin)):
    rows = await fetch_all(
        "SELECT * FROM acquisition_runs ORDER BY started_at DESC LIMIT 100"
    )
    return [dict(row) for row in rows]


@router.post("/demo-cycle")
async def demo_cycle(admin: dict = Depends(require_admin)):
    return await upsert_demo_cycle()


@router.delete("/demo-data")
async def clear_demo_data(admin: dict = Depends(require_admin)):
    return await purge_demo_data()


@router.post("/run/lead-finder")
async def lead_finder(body: LimitRequest = LimitRequest(), admin: dict = Depends(require_admin)):
    try:
        return await run_lead_finder(
            limit=body.limit,
            search_query=body.search_query,
            locations=body.locations,
            job_titles=body.job_titles,
            platform=body.platform,
        )
    except Exception as exc:
        raise HTTPException(502, str(exc))


@router.post("/run/lead-checker")
async def lead_checker(body: CheckerRequest = CheckerRequest(), admin: dict = Depends(require_admin)):
    try:
        return await run_lead_checker(limit=max(1, min(body.limit, 150)))
    except Exception as exc:
        raise HTTPException(502, str(exc))


@router.post("/run/dm-writer")
async def dm_writer(body: DmWriterRequest = DmWriterRequest(), admin: dict = Depends(require_admin)):
    return await run_dm_writer(min_score=body.min_score, limit=max(1, min(body.limit, 100)))


@router.post("/run/digest")
async def digest(admin: dict = Depends(require_admin)):
    return await send_digest()


@router.post("/run/follow-up")
async def follow_up(admin: dict = Depends(require_admin)):
    return await run_followup_bot()


@router.post("/run/call-booker")
async def call_booker(admin: dict = Depends(require_admin)):
    return await run_call_booker()
