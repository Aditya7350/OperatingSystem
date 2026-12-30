# ============================================================
# Notification Service — WATI with debug logging to diagnose
# empty/unexpected responses
# ============================================================
import os
import re
import httpx
from src.config.db import fetch_all, fetch_one
from src.config.logger import logger

WATI_API_ENDPOINT = (os.getenv("WATI_API_ENDPOINT") or "").rstrip("/")
WATI_ACCESS_TOKEN = os.getenv("WATI_ACCESS_TOKEN")


def _clean_whatsapp_number(phone: str) -> str:
    digits = re.sub(r"\D", "", phone or "")
    if digits.startswith("0") and len(digits) == 11:
        digits = digits[1:]
    if len(digits) == 10:
        digits = "91" + digits
    return digits


async def send_whatsapp(to: str, body: str) -> str | None:
    """Sends a WhatsApp session message via WATI — with full debug logging."""
    if not WATI_API_ENDPOINT or not WATI_ACCESS_TOKEN:
        logger.error("[WATI] WATI_API_ENDPOINT or WATI_ACCESS_TOKEN not set in .env")
        raise RuntimeError("WATI credentials not configured")

    number = _clean_whatsapp_number(to)
    if len(number) < 11:
        logger.error(f"[WATI] Invalid WhatsApp number: {to} -> {number}")
        raise ValueError(f"Invalid phone number: {to}")

    url = f"{WATI_API_ENDPOINT}/api/v1/sendSessionMessage/{number}"
    headers = {
        "Authorization": f"Bearer {WATI_ACCESS_TOKEN}",
        "Content-Type": "application/json",
    }
    params = {"messageText": body}

    logger.info(f"[WATI DEBUG] Requesting URL: {url}")
    logger.info(f"[WATI DEBUG] Params: {params}")
    logger.info(f"[WATI DEBUG] Token prefix: {WATI_ACCESS_TOKEN[:20] if WATI_ACCESS_TOKEN else 'MISSING'}...")

    try:
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.post(url, headers=headers, params=params)

        # ── DEBUG: log everything about the raw response ──
        logger.info(f"[WATI DEBUG] Status code: {resp.status_code}")
        logger.info(f"[WATI DEBUG] Response headers: {dict(resp.headers)}")
        logger.info(f"[WATI DEBUG] Raw response text: {resp.text[:500]!r}")

        if not resp.text or not resp.text.strip():
            logger.error(f"[WATI] Empty response body. Status: {resp.status_code}. URL: {url}")
            raise RuntimeError(
                f"WATI returned empty response (status {resp.status_code}). "
                f"Check your WATI_API_ENDPOINT is correct (should look like "
                f"https://live-mt-server.wati.io/12345 with NO trailing /api part)."
            )

        try:
            data = resp.json()
        except Exception:
            logger.error(f"[WATI] Non-JSON response: {resp.text[:300]}")
            raise RuntimeError(f"WATI returned non-JSON response: {resp.text[:200]}")

        if resp.status_code == 200 and data.get("result") in (True, "true", "success"):
            msg_id = data.get("id") or data.get("messageId") or "sent"
            logger.info(f"[WATI] Sent to {number}: {msg_id}")
            return str(msg_id)
        else:
            logger.error(f"[WATI] Send failed to {number}: {data}")
            raise RuntimeError(data.get("info") or data.get("message") or f"WATI send failed: {data}")

    except httpx.HTTPError as e:
        logger.error(f"[WATI] HTTP error sending to {number}: {e}")
        raise

async def send_task_template(
    to: str,
    employee_name: str,
    agent_name: str,
    task_title: str,
    priority: str,
    due_date: str,
) -> str | None:
    """Send task assignment using an approved WATI template."""

    if not WATI_API_ENDPOINT or not WATI_ACCESS_TOKEN:
        raise RuntimeError("WATI credentials not configured")

    number = _clean_whatsapp_number(to)

    if len(number) < 11:
        raise ValueError(f"Invalid phone number: {to}")

    url = (
        f"{WATI_API_ENDPOINT}"
        f"/api/v2/sendTemplateMessage"
    )

    headers = {
        "Authorization": f"Bearer {WATI_ACCESS_TOKEN}",
        "Content-Type": "application/json",
    }

    payload = {
        "template_name": "task_assigned",
        "broadcast_name": "AI_Business_OS_Task_Assignment",
        "parameters": [
            {
                "name": "1",
                "value": employee_name,
            },
            {
                "name": "2",
                "value": agent_name,
            },
            {
                "name": "3",
                "value": task_title,
            },
            {
                "name": "4",
                "value": priority.upper(),
            },
            {
                "name": "5",
                "value": due_date,
            },
        ],
    }

    logger.info(
        f"[WATI] Sending task template to {number}"
    )

    try:
        async with httpx.AsyncClient(timeout=15) as client:
            response = await client.post(
                url,
                headers=headers,
                params={
                    "whatsappNumber": number
                },
                json=payload,
            )

        logger.info(
            f"[WATI] Template status: {response.status_code}"
        )

        logger.info(
            f"[WATI] Template response: "
            f"{response.text[:500]}"
        )

        response.raise_for_status()

        data = response.json()

        if data.get("result") is True:
            receivers = data.get("receivers", [])

            if receivers:
                return str(
                    receivers[0].get(
                        "localMessageId",
                        "sent"
                    )
                )

            return "sent"

        raise RuntimeError(
            data.get("error")
            or data.get("message")
            or f"WATI template failed: {data}"
        )

    except httpx.HTTPError as e:
        logger.error(
            f"[WATI] Template HTTP error: {e}"
        )
        raise

async def get_admin_phones() -> list[dict]:
    rows = await fetch_all(
        "SELECT phone, name FROM users WHERE role='admin' AND is_active=TRUE AND phone IS NOT NULL"
    )
    return [dict(r) for r in rows]


async def send_employee_note_alert(
    admin_phones, employee_name: str, task_title: str, note: str
) -> None:
    """Notify every configured admin when an employee adds a note."""
    message = (
        f"📝 *Employee Update*\n\n"
        f"Employee: *{employee_name}*\n"
        f"Task: *{task_title}*\n"
        f"Note: {note}"
    )
    for admin in admin_phones:
        phone = admin["phone"] if isinstance(admin, dict) else admin
        name = admin.get("name", phone) if isinstance(admin, dict) else phone
        try:
            await send_whatsapp(phone, message)
        except Exception as exc:
            logger.warning(f"[Employee note] Failed for {name}: {exc}")


async def send_task_completion_summary(
    admin_phones,
    employee_name: str,
    task_title: str,
    notes: str | None,
    description: str | None,
) -> None:
    """Send admins the employee's complete task completion summary."""
    message = (
        f"✅ *Task Complete*\n\n"
        f"Employee: *{employee_name}*\n"
        f"Task: *{task_title}*\n\n"
        f"*Work description:*\n{description or '—'}\n\n"
        f"*Employee notes:*\n{notes or '—'}"
    )
    for admin in admin_phones:
        phone = admin["phone"] if isinstance(admin, dict) else admin
        name = admin.get("name", phone) if isinstance(admin, dict) else phone
        try:
            await send_whatsapp(phone, message)
        except Exception as exc:
            logger.warning(f"[Task completion] Failed for {name}: {exc}")


async def run_morning_digest(server_url: str):
    admins = await get_admin_phones()
    pending = await fetch_one("SELECT COUNT(*) AS c FROM tasks WHERE status = 'pending_approval'")
    in_progress = await fetch_one("SELECT COUNT(*) AS c FROM tasks WHERE status = 'in_progress'")
    completed = await fetch_one("SELECT COUNT(*) AS c FROM tasks WHERE status = 'completed'")
    msg = (
        f"☀️ *Good Morning — AI Business OS Digest*\n\n"
        f"📋 Pending approval: *{pending['c']}*\n"
        f"⚡ In progress: *{in_progress['c']}*\n"
        f"✅ Completed: *{completed['c']}*\n\n"
        f"🔗 {server_url}/dashboard"
    )
    for admin in admins:
        try:
            await send_whatsapp(admin["phone"], msg)
        except Exception as e:
            logger.warning(f"[Digest] Failed for {admin['name']}: {e}")
    logger.info(f"[Digest] Morning digest sent to {len(admins)} admins via WATI")


async def run_overdue_alert(server_url: str):
    admins = await get_admin_phones()
    overdue = await fetch_all(
        """SELECT t.title, a.name AS agent_name
           FROM tasks t JOIN agents a ON t.agent_id = a.id
           WHERE t.status = 'in_progress'
           AND t.started_at < NOW() - INTERVAL '24 hours'
           LIMIT 10"""
    )
    if not overdue:
        logger.info("[Overdue] No overdue tasks")
        return
    task_lines = "\n".join(f"• {r['title']} ({r['agent_name']})" for r in overdue)
    msg = f"⚠️ *Overdue Tasks Alert*\n\n{task_lines}\n\n🔗 {server_url}/tasks"
    for admin in admins:
        try:
            await send_whatsapp(admin["phone"], msg)
        except Exception as e:
            logger.warning(f"[Overdue] Failed for {admin['name']}: {e}")
    logger.info(f"[Overdue] Alert sent to {len(admins)} admins via WATI")


async def add_contact(phone: str, name: str) -> bool:
    """
    Adds a phone number as a WATI Contact.
    Must be done before send_whatsapp() will work for that number
    (WATI requires an existing contact for session messages).
    """
    if not WATI_API_ENDPOINT or not WATI_ACCESS_TOKEN:
        raise RuntimeError("WATI credentials not configured")

    number = _clean_whatsapp_number(phone)
    if len(number) < 11:
        raise ValueError(f"Invalid phone number: {phone}")

    url = f"{WATI_API_ENDPOINT}/api/v1/addContact/{number}"
    headers = {
        "Authorization": f"Bearer {WATI_ACCESS_TOKEN}",
        "Content-Type": "application/json",
    }
    payload = {"name": name}

    try:
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.post(url, headers=headers, json=payload)

        if not resp.text or not resp.text.strip():
            logger.error(f"[WATI] addContact empty response for {number}")
            return False

        data = resp.json()

        if resp.status_code == 200 and data.get("result") in (True, "true", "success"):
            logger.info(f"[WATI] Contact added/updated: {name} ({number})")
            return True
        else:
            # WATI returns result:false with "Contact already exists" sometimes —
            # treat that as success since the contact IS there
            info = str(data.get("info", "")).lower()
            if "already exist" in info:
                logger.info(f"[WATI] Contact already exists: {name} ({number})")
                return True
            logger.warning(f"[WATI] addContact failed for {name} ({number}): {data}")
            return False

    except Exception as e:
        logger.error(f"[WATI] addContact error for {name} ({number}): {e}")
        return False