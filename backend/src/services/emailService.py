# ============================================================
# Email Notification Service — AI Business OS
# Sends rich HTML task assignments and updates via SMTP
# ============================================================

import os
import smtplib
import asyncio
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

try:
    from src.config.logger import logger
except ImportError:
    from config.logger import logger

SMTP_HOST = os.getenv("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER", "")
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "")
SMTP_FROM = os.getenv("SMTP_FROM", f"AI Business OS <{SMTP_USER}>" if SMTP_USER else "AI Business OS <noreply@businessos.com>")
SMTP_USE_TLS = os.getenv("SMTP_USE_TLS", "true").lower() in ("true", "1", "yes")
SMTP_USE_SSL = os.getenv("SMTP_USE_SSL", "false").lower() in ("true", "1", "yes")
FRONTEND_URL = (os.getenv("FRONTEND_URL") or "http://localhost:3000").rstrip("/")

PRIORITY_COLORS = {
    "urgent": {"bg": "#7f1d1d", "text": "#fca5a5", "border": "#ef4444"},
    "high":   {"bg": "#7c2d12", "text": "#fdba74", "border": "#f97316"},
    "normal": {"bg": "#1e3a8a", "text": "#93c5fd", "border": "#3b82f6"},
    "low":    {"bg": "#334155", "text": "#cbd5e1", "border": "#64748b"},
}


def _build_task_email_html(
    employee_name: str,
    task_title: str,
    priority: str,
    due_date: str | None,
    description: str | None,
    agent_name: str,
    task_url: str,
) -> str:
    p_key = (priority or "normal").lower()
    p_color = PRIORITY_COLORS.get(p_key, PRIORITY_COLORS["normal"])
    clean_desc = (description or "No additional description provided.").replace("\n", "<br>")

    return f"""<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>New Task Assignment</title>
</head>
<body style="margin:0;padding:0;background-color:#090d16;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#e2e8f0;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#090d16;padding:30px 10px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width:600px;background-color:#0f172a;border-radius:16px;border:1px solid #1e293b;overflow:hidden;box-shadow:0 10px 30px rgba(0,0,0,0.5);" cellspacing="0" cellpadding="0">
          
          <!-- Header Banner -->
          <tr>
            <td style="background:linear-gradient(135deg, #0d9488, #0284c7);padding:25px 30px;text-align:left;">
              <table role="presentation" width="100%">
                <tr>
                  <td>
                    <h1 style="margin:0;font-size:22px;font-weight:800;color:#ffffff;letter-spacing:-0.5px;">
                      🤖 Business<span style="color:#67e8f9;">OS</span>
                    </h1>
                    <p style="margin:4px 0 0;font-size:11px;color:#ccfbf1;font-weight:700;text-transform:uppercase;letter-spacing:1px;">
                      AI Workforce Workspace
                    </p>
                  </td>
                  <td align="right">
                    <span style="display:inline-block;padding:6px 14px;border-radius:999px;background-color:rgba(255,255,255,0.15);color:#ffffff;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;">
                      New Assignment
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding:32px 30px;">
              <p style="margin:0 0 16px;font-size:17px;font-weight:600;color:#f8fafc;">
                Hello {employee_name},
              </p>
              <p style="margin:0 0 24px;font-size:14px;color:#94a3b8;line-height:1.6;">
                You have received a new assignment from <strong style="color:#38bdf8;">{agent_name}</strong>. Here are the task details:
              </p>

              <!-- Task Card -->
              <table role="presentation" width="100%" style="background-color:#1e293b;border-radius:12px;border:1px solid #334155;margin-bottom:24px;" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="padding:20px;">
                    <div style="margin-bottom:12px;">
                      <span style="display:inline-block;padding:4px 10px;border-radius:999px;font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:1px;background-color:{p_color['bg']};color:{p_color['text']};border:1px solid {p_color['border']};margin-right:8px;">
                        {p_key.upper()} PRIORITY
                      </span>
                      {f'<span style="display:inline-block;padding:4px 10px;border-radius:999px;font-size:11px;font-weight:600;background-color:#0f172a;color:#cbd5e1;border:1px solid #334155;">📅 Due: {due_date}</span>' if due_date else ''}
                    </div>

                    <h2 style="margin:0 0 12px;font-size:18px;font-weight:700;color:#f1f5f9;line-height:1.4;">
                      {task_title}
                    </h2>

                    <div style="font-size:13px;color:#94a3b8;line-height:1.6;background-color:#0f172a;padding:14px;border-radius:8px;border:1px solid rgba(255,255,255,0.05);">
                      {clean_desc}
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Action Button -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="center" style="padding:10px 0 24px;">
                    <a href="{task_url}" target="_blank" style="display:inline-block;padding:14px 32px;background:linear-gradient(135deg, #06b6d4, #0284c7);color:#ffffff;text-decoration:none;font-size:14px;font-weight:700;border-radius:10px;box-shadow:0 4px 15px rgba(6,182,212,0.3);text-transform:uppercase;letter-spacing:0.5px;">
                      Open Task in Dashboard →
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin:0;font-size:12px;color:#64748b;line-height:1.5;text-align:center;">
                You can view the full AI briefing, submit your deliverables, and log your progress directly from your employee dashboard.
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color:#0b1120;padding:20px 30px;border-top:1px solid #1e293b;text-align:center;">
              <p style="margin:0;font-size:11px;color:#475569;">
                This notification was generated automatically by <strong>AI Business OS</strong>.<br>
                For questions regarding this task, consult with your department agent in the dashboard.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
"""


def _send_smtp_sync(to_email: str, subject: str, html_body: str, text_body: str) -> bool:
    """Synchronous SMTP sender meant to run via asyncio.to_thread."""
    if not SMTP_USER or not SMTP_PASSWORD:
        logger.info(
            f"[Email] SMTP_USER or SMTP_PASSWORD not set in .env. "
            f"Simulated email to <{to_email}>: '{subject}'"
        )
        return False

    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = SMTP_FROM
    msg["To"] = to_email

    msg.attach(MIMEText(text_body, "plain"))
    msg.attach(MIMEText(html_body, "html"))

    try:
        if SMTP_USE_SSL or SMTP_PORT == 465:
            server = smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT, timeout=15)
        else:
            server = smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=15)
            if SMTP_USE_TLS:
                server.starttls()

        server.login(SMTP_USER, SMTP_PASSWORD)
        server.sendmail(SMTP_FROM, [to_email], msg.as_string())
        server.quit()
        logger.info(f"[Email] ✅ Successfully sent email to {to_email}: '{subject}'")
        return True
    except Exception as e:
        logger.error(f"[Email] ❌ Failed to send email to {to_email}: {e}")
        return False


async def send_task_assignment_email(
    to_email: str,
    employee_name: str,
    task_title: str,
    priority: str = "normal",
    due_date: str | None = None,
    description: str | None = None,
    assigned_by_name: str = "AI Orchestrator",
    assignment_id: str | None = None,
) -> bool:
    """
    Sends an automated email notification when a task is assigned to an employee.
    Runs non-blocking in a background worker thread.
    """
    if not to_email or "@" not in to_email:
        logger.warning(f"[Email] Skipped sending: invalid email '{to_email}'")
        return False

    task_url = f"{FRONTEND_URL}/task/{assignment_id}" if assignment_id else f"{FRONTEND_URL}/my-tasks"
    subject = f"📋 New Task Assigned: {task_title} [{priority.upper()}]"

    text_body = (
        f"Hello {employee_name},\n\n"
        f"You have been assigned a new task by {assigned_by_name}:\n\n"
        f"Task: {task_title}\n"
        f"Priority: {priority.upper()}\n"
        f"Due Date: {due_date or 'No deadline'}\n\n"
        f"Description:\n{description or 'No additional description provided.'}\n\n"
        f"Open your dashboard to view the full briefing and start working:\n{task_url}\n\n"
        f"— AI Business OS"
    )

    html_body = _build_task_email_html(
        employee_name=employee_name,
        task_title=task_title,
        priority=priority,
        due_date=due_date,
        description=description,
        agent_name=assigned_by_name,
        task_url=task_url,
    )

    return await asyncio.to_thread(
        _send_smtp_sync,
        to_email,
        subject,
        html_body,
        text_body,
    )


async def send_custom_email(
    to_email: str,
    subject: str,
    html_body: str,
    text_body: str = "",
    in_reply_to: str | None = None,
) -> bool:
    """Send an arbitrary HTML/text email (outreach, replies, daily executive reports)."""
    if not to_email or "@" not in to_email:
        logger.warning(f"[Email] Skipped sending: invalid email '{to_email}'")
        return False

    def _send():
        if not SMTP_USER or not SMTP_PASSWORD:
            logger.info(f"[Email] SMTP not configured. Simulated send to <{to_email}>: '{subject}'")
            return False
        msg = MIMEMultipart("alternative")
        msg["Subject"] = subject
        msg["From"] = SMTP_FROM
        msg["To"] = to_email
        if in_reply_to:
            msg["In-Reply-To"] = in_reply_to
            msg["References"] = in_reply_to
        msg.attach(MIMEText(text_body or subject, "plain"))
        msg.attach(MIMEText(html_body, "html"))
        try:
            if SMTP_USE_SSL or SMTP_PORT == 465:
                server = smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT, timeout=20)
            else:
                server = smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=20)
                if SMTP_USE_TLS:
                    server.starttls()
            server.login(SMTP_USER, SMTP_PASSWORD)
            server.sendmail(SMTP_FROM, [to_email], msg.as_string())
            server.quit()
            logger.info(f"[Email] Sent '{subject}' to {to_email}")
            return True
        except Exception as e:
            logger.error(f"[Email] Failed sending '{subject}' to {to_email}: {e}")
            return False

    return await asyncio.to_thread(_send)


async def send_plain_reply_email(
    to_email: str,
    subject: str,
    body_text: str,
    in_reply_to: str | None = None,
) -> bool:
    """Clean branded email wrapper for outreach & inbox replies."""
    safe_html = body_text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\n", "<br>")
    html = f"""<!DOCTYPE html><html><body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1e293b;">
      <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:28px;line-height:1.65;font-size:14px;">
        {safe_html}
        <hr style="margin:24px 0 12px;border:none;border-top:1px solid #e2e8f0;">
        <p style="margin:0;font-size:11px;color:#94a3b8;">Sent via Daymark AI Operations</p>
      </div>
    </body></html>"""
    return await send_custom_email(to_email, subject, html, body_text, in_reply_to=in_reply_to)

