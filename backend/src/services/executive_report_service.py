# ============================================================
# Executive Daily Report Service
# Combines Team Attendance + Tasks + Work Logs + Leaves +
# Inbox Triage + Lead Acquisition into one Admin Briefing.
# Delivered to Dashboard AND Email (zero Telegram needed).
# ============================================================
import json
from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo
from typing import Any

from src.config.db import fetch_all, fetch_one, execute
from src.config.logger import logger
from src.services.ai_provider import generate_text, get_active_provider
from src.services.emailService import send_custom_email
from src.services.acquisition_service import acquisition_summary
from src.services.inbox_service import inbox_summary

IST = ZoneInfo("Asia/Kolkata")


async def collect_org_snapshot(target_date: str | None = None) -> dict[str, Any]:
    today = target_date or datetime.now(IST).date().isoformat()

    # Team & Attendance
    employees = await fetch_all(
        "SELECT id, name, department, position FROM users WHERE role = 'employee' AND is_active = TRUE ORDER BY name"
    )
    att_rows = await fetch_all(
        """SELECT u.name, u.department, a.status, a.check_in, a.check_out, a.total_hours
           FROM attendance a JOIN users u ON u.id = a.user_id
           WHERE a.date = $1""",
        today,
    )
    att_list = [dict(r) for r in att_rows]
    present = sum(1 for r in att_list if r["status"] in ("present", "late"))
    late = sum(1 for r in att_list if r["status"] == "late")
    absent = max(0, len(employees) - present)

    # Assignments & Tasks
    assign_stats = await fetch_one(
        """SELECT
             COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
             COUNT(*) FILTER (WHERE status = 'in_progress')::int AS in_progress,
             COUNT(*) FILTER (WHERE status = 'completed' AND completed_at::date = $1::date)::int AS completed_today,
             COUNT(*) FILTER (WHERE due_date < $2::date AND status != 'completed')::int AS overdue
           FROM assignments""",
        today, today,
    )
    recent_notes = await fetch_all(
        """SELECT a.title, a.status, a.notes, u.name AS employee_name, a.updated_at
           FROM assignments a JOIN users u ON u.id = a.assigned_to
           WHERE a.notes IS NOT NULL AND TRIM(a.notes) != ''
           ORDER BY a.updated_at DESC LIMIT 6"""
    )

    # Pending agent tasks
    pending_agent_tasks = await fetch_one(
        "SELECT COUNT(*)::int AS c FROM tasks WHERE status = 'pending_approval'"
    )

    # Leaves
    pending_leaves = await fetch_all(
        """SELECT u.name, l.leave_type, l.start_date, l.end_date, l.days
           FROM leaves l JOIN users u ON u.id = l.user_id
           WHERE l.status = 'pending' ORDER BY l.created_at DESC LIMIT 10"""
    )

    # Work logs
    work_logs = await fetch_all(
        """SELECT u.name, w.content, w.blockers, w.tasks_done
           FROM work_logs w JOIN users u ON u.id = w.user_id
           WHERE w.date = $1""",
        today,
    )

    # Inbox
    inb = await inbox_summary()
    urgent_emails = await fetch_all(
        """SELECT from_name, from_email, subject, category, priority, ai_summary, status
           FROM inbox_emails
           WHERE status != 'archived' AND (priority IN ('urgent','high') OR category IN ('lead','client'))
           ORDER BY received_at DESC LIMIT 8"""
    )

    # Acquisition (LIVE only for clean reporting, plus total counts)
    acq_live = await acquisition_summary(source="live")

    return {
        "date": today,
        "team": {
            "total_employees": len(employees),
            "present": present,
            "late": late,
            "absent_or_unmarked": absent,
            "pending_leaves": len(pending_leaves),
        },
        "tasks": {
            "pending_assignments": assign_stats["pending"] if assign_stats else 0,
            "in_progress": assign_stats["in_progress"] if assign_stats else 0,
            "completed_today": assign_stats["completed_today"] if assign_stats else 0,
            "overdue": assign_stats["overdue"] if assign_stats else 0,
            "pending_ai_approvals": pending_agent_tasks["c"] if pending_agent_tasks else 0,
        },
        "inbox": {
            "unread": inb.get("unread", 0),
            "urgent": inb.get("urgent", 0),
            "leads": inb.get("leads", 0),
            "drafts_ready": inb.get("drafts_ready", 0),
            "configured": inb.get("configured", False),
            "highlights": [dict(r) for r in urgent_emails],
        },
        "acquisition": {
            "live_found": acq_live.get("found", 0),
            "live_checked": acq_live.get("checked", 0),
            "live_drafts": acq_live.get("draft", 0),
            "live_sent": acq_live.get("sent", 0),
            "live_replied": acq_live.get("replied_positive", 0),
            "live_booked": acq_live.get("booked", 0),
            "demo_total": acq_live.get("demo_total", 0),
        },
        "recent_updates": [dict(r) for r in recent_notes],
        "pending_leave_list": [dict(r) for r in pending_leaves],
        "work_logs": [dict(r) for r in work_logs],
    }


def _render_report_html(title: str, summary: str, snapshot: dict[str, Any]) -> str:
    t = snapshot["team"]
    tk = snapshot["tasks"]
    inb = snapshot["inbox"]
    acq = snapshot["acquisition"]

    safe_summary = summary.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\n", "<br>")
    email_rows = "".join(
        f"<tr><td style='padding:8px;border-bottom:1px solid #e2e8f0;font-size:12px;'><strong>{e['from_name']}</strong><br><span style='color:#64748b'>{e['subject']}</span></td>"
        f"<td style='padding:8px;border-bottom:1px solid #e2e8f0;font-size:11px;text-transform:uppercase;color:#6366f1;'>{e['category']}</td></tr>"
        for e in inb.get("highlights", [])[:5]
    ) or "<tr><td colspan='2' style='padding:10px;color:#94a3b8;font-size:12px;'>No urgent or lead emails yet.</td></tr>"

    return f"""<!DOCTYPE html><html><body style="margin:0;padding:24px;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
      <div style="max-width:660px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
        <div style="background:linear-gradient(135deg,#4f46e5,#6d28d9);padding:24px 28px;color:#fff;">
          <div style="font-size:11px;letter-spacing:1.2px;text-transform:uppercase;opacity:.85;font-weight:700;">Daymark Executive Briefing</div>
          <h1 style="margin:6px 0 0;font-size:22px;font-weight:800;">{title}</h1>
        </div>
        <div style="padding:24px 28px;">
          <table width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:20px;">
            <tr>
              <td width="25%" style="padding:8px;"><div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px;text-align:center;"><div style="font-size:22px;font-weight:800;color:#4f46e5;">{t['present']}/{t['total_employees']}</div><div style="font-size:11px;color:#64748b;">Present Today</div></div></td>
              <td width="25%" style="padding:8px;"><div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px;text-align:center;"><div style="font-size:22px;font-weight:800;color:#dc2626;">{tk['overdue']}</div><div style="font-size:11px;color:#64748b;">Overdue Tasks</div></div></td>
              <td width="25%" style="padding:8px;"><div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px;text-align:center;"><div style="font-size:22px;font-weight:800;color:#d97706;">{inb['unread']}</div><div style="font-size:11px;color:#64748b;">Unread Emails</div></div></td>
              <td width="25%" style="padding:8px;"><div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px;text-align:center;"><div style="font-size:22px;font-weight:800;color:#059669;">{acq['live_found']}</div><div style="font-size:11px;color:#64748b;">Live Leads</div></div></td>
            </tr>
          </table>
          <h3 style="margin:0 0 8px;font-size:13px;text-transform:uppercase;letter-spacing:.8px;color:#64748b;">AI Executive Summary</h3>
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:16px;font-size:13px;line-height:1.65;color:#334155;margin-bottom:20px;">{safe_summary}</div>
          <h3 style="margin:0 0 8px;font-size:13px;text-transform:uppercase;letter-spacing:.8px;color:#64748b;">Priority Inbox Highlights</h3>
          <table width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">{email_rows}</table>
          <p style="margin:20px 0 0;font-size:11px;color:#94a3b8;text-align:center;">Automated report by Daymark AI Operations · {snapshot['date']}</p>
        </div>
      </div>
    </body></html>"""


def _default_summary(snapshot: dict[str, Any]) -> str:
    t = snapshot["team"]
    tk = snapshot["tasks"]
    inb = snapshot["inbox"]
    acq = snapshot["acquisition"]
    return (
        f"Team: {t['present']}/{t['total_employees']} present today ({t['late']} late, {t['pending_leaves']} pending leave requests).\n"
        f"Tasks: {tk['in_progress']} in progress, {tk['completed_today']} completed today, {tk['overdue']} overdue, {tk['pending_ai_approvals']} waiting approval.\n"
        f"Inbox: {inb['unread']} unread ({inb['urgent']} urgent, {inb['leads']} leads, {inb['drafts_ready']} reply drafts ready).\n"
        f"Lead Pipeline (Live): {acq['live_found']} found, {acq['live_checked']} qualified, {acq['live_drafts']} drafts waiting approval, {acq['live_sent']} sent, {acq['live_replied']} positive replies, {acq['live_booked']} booked."
    )


async def generate_executive_report(
    period: str = "daily",
    send_email: bool = False,
    recipient_email: str | None = None,
) -> dict[str, Any]:
    snapshot = await collect_org_snapshot()
    today = snapshot["date"]
    title = f"Daily Operations Report — {today}"

    summary = _default_summary(snapshot)
    if get_active_provider() != "none":
        try:
            res = await generate_text(
                system=(
                    "You are the Chief of Staff AI agent for Daymark. Write a crisp, scannable, executive daily briefing "
                    "for the CEO/Admin covering Team, Tasks & Blockers, Email Inbox, Lead Pipeline, and Top 3 Priorities Today. "
                    "No fluff. Plain text with short bullet points."
                ),
                messages=[{
                    "role": "user",
                    "content": f"Generate the executive briefing from this live organization snapshot:\n{json.dumps(snapshot, default=str)[:5000]}",
                }],
                max_tokens=700,
            )
            if res["text"].strip():
                summary = res["text"].strip()
        except Exception as e:
            logger.warning(f"[Report] AI summary fallback: {e}")

    metrics = {
        "team": snapshot["team"],
        "tasks": snapshot["tasks"],
        "inbox": {k: v for k, v in snapshot["inbox"].items() if k != "highlights"},
        "acquisition": snapshot["acquisition"],
    }

    emailed_to = None
    emailed_at = None
    if send_email:
        recipients = []
        if recipient_email:
            recipients = [recipient_email.strip()]
        else:
            admins = await fetch_all(
                "SELECT email FROM users WHERE role = 'admin' AND is_active = TRUE AND email IS NOT NULL"
            )
            recipients = [a["email"] for a in admins if a.get("email")]

        html = _render_report_html(title, summary, snapshot)
        sent_list = []
        for addr in recipients:
            if await send_custom_email(addr, title, html, summary):
                sent_list.append(addr)
        if sent_list:
            emailed_to = ", ".join(sent_list)
            emailed_at = datetime.now(timezone.utc)

    row = await fetch_one(
        """INSERT INTO daily_reports
           (report_date, period, title, executive_summary, metrics, sections, emailed_to, emailed_at)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8)
           RETURNING *""",
        today, period, title, summary,
        json.dumps(metrics, default=str),
        json.dumps({
            "inbox_highlights": snapshot["inbox"]["highlights"],
            "recent_updates": snapshot["recent_updates"],
            "pending_leaves": snapshot["pending_leave_list"],
            "work_logs": snapshot["work_logs"],
        }, default=str),
        emailed_to, emailed_at,
    )
    return dict(row)
