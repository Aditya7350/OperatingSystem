# ============================================================
# Command Agent & Daily Executive Reports Routes
# ============================================================
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from src.middleware.auth import require_admin
from src.config.db import fetch_all, fetch_one
from src.services.command_agent_service import run_command_agent
from src.services.executive_report_service import generate_executive_report, collect_org_snapshot

router = APIRouter()


class CommandRequest(BaseModel):
    command: str


class ReportRequest(BaseModel):
    period: str = "manual"
    send_email: bool = False
    recipient_email: str | None = None


@router.post("/ask")
async def ask_agent(body: CommandRequest, admin: dict = Depends(require_admin)):
    try:
        return await run_command_agent(body.command, admin)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        raise HTTPException(500, str(e))


@router.get("/history")
async def command_history(limit: int = 30, admin: dict = Depends(require_admin)):
    rows = await fetch_all(
        """SELECT id, command, response, tools_used, status, created_at
           FROM agent_command_logs
           ORDER BY created_at DESC LIMIT $1""",
        max(1, min(limit, 100)),
    )
    return [dict(r) for r in rows]


@router.get("/snapshot")
async def live_snapshot(admin: dict = Depends(require_admin)):
    return await collect_org_snapshot()


@router.get("/reports")
async def list_reports(limit: int = 30, admin: dict = Depends(require_admin)):
    rows = await fetch_all(
        """SELECT id, report_date, period, title, executive_summary, metrics, emailed_to, emailed_at, created_at
           FROM daily_reports
           ORDER BY created_at DESC LIMIT $1""",
        max(1, min(limit, 100)),
    )
    return [dict(r) for r in rows]


@router.get("/reports/{report_id}")
async def get_report(report_id: str, admin: dict = Depends(require_admin)):
    row = await fetch_one("SELECT * FROM daily_reports WHERE id = $1", report_id)
    if not row:
        raise HTTPException(404, "Report not found")
    return dict(row)


@router.post("/reports/generate")
async def create_report(body: ReportRequest = ReportRequest(), admin: dict = Depends(require_admin)):
    try:
        return await generate_executive_report(
            period=body.period,
            send_email=body.send_email,
            recipient_email=body.recipient_email,
        )
    except Exception as e:
        raise HTTPException(500, str(e))
