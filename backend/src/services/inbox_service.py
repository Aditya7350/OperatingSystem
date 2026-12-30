# ============================================================
# Inbox Service — IMAP Email Sync, AI Triage & Smart Replies
# Zero Telegram dependency; works directly with Gmail/SMTP app password
# ============================================================
import os
import re
import email
import imaplib
import asyncio
from datetime import datetime, timezone
from email.header import decode_header
from email.utils import parseaddr, parsedate_to_datetime
from typing import Any

from src.config.db import fetch_all, fetch_one, execute
from src.config.logger import logger
from src.services.ai_provider import generate_json, get_active_provider
from src.services.emailService import send_plain_reply_email


def get_imap_config() -> dict[str, Any]:
    smtp_host = os.getenv("SMTP_HOST", "")
    default_imap = "imap.gmail.com" if "gmail" in smtp_host.lower() else smtp_host.replace("smtp.", "imap.")
    host = os.getenv("IMAP_HOST", "").strip() or default_imap or "imap.gmail.com"
    port = int(os.getenv("IMAP_PORT", "993"))
    user = os.getenv("IMAP_USER", "").strip() or os.getenv("SMTP_USER", "").strip()
    password = os.getenv("IMAP_PASSWORD", "").strip() or os.getenv("SMTP_PASSWORD", "").strip()
    return {
        "host": host,
        "port": port,
        "user": user,
        "password": password,
        "configured": bool(host and user and password),
    }


def _decode_mime(value: str | None) -> str:
    if not value:
        return ""
    parts = decode_header(value)
    decoded = []
    for content, charset in parts:
        if isinstance(content, bytes):
            try:
                decoded.append(content.decode(charset or "utf-8", errors="replace"))
            except LookupError:
                decoded.append(content.decode("utf-8", errors="replace"))
        else:
            decoded.append(str(content))
    return "".join(decoded).strip()


def _strip_html(raw: str) -> str:
    text = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", raw, flags=re.S | re.I)
    text = re.sub(r"<br\s*/?>|</p>|</div>|</tr>", "\n", text, flags=re.I)
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _extract_body(msg: email.message.Message) -> str:
    plain_parts = []
    html_parts = []
    if msg.is_multipart():
        for part in msg.walk():
            disposition = str(part.get("Content-Disposition") or "").lower()
            if "attachment" in disposition:
                continue
            ctype = part.get_content_type()
            payload = part.get_payload(decode=True)
            if not payload:
                continue
            charset = part.get_content_charset() or "utf-8"
            try:
                text = payload.decode(charset, errors="replace")
            except LookupError:
                text = payload.decode("utf-8", errors="replace")
            if ctype == "text/plain":
                plain_parts.append(text)
            elif ctype == "text/html":
                html_parts.append(text)
    else:
        payload = msg.get_payload(decode=True)
        if payload:
            charset = msg.get_content_charset() or "utf-8"
            try:
                text = payload.decode(charset, errors="replace")
            except LookupError:
                text = payload.decode("utf-8", errors="replace")
            if msg.get_content_type() == "text/html":
                html_parts.append(text)
            else:
                plain_parts.append(text)

    if plain_parts:
        return "\n".join(plain_parts).strip()[:12000]
    if html_parts:
        return _strip_html("\n".join(html_parts))[:12000]
    return ""


def _fetch_imap_sync(limit: int = 20, folder: str = "INBOX") -> list[dict[str, Any]]:
    cfg = get_imap_config()
    if not cfg["configured"]:
        raise RuntimeError("IMAP credentials not configured. Set SMTP_USER/SMTP_PASSWORD (or IMAP_USER/IMAP_PASSWORD) in backend/.env.")

    mail = imaplib.IMAP4_SSL(cfg["host"], cfg["port"])
    try:
        mail.login(cfg["user"], cfg["password"])
        status, _ = mail.select(folder, readonly=True)
        if status != "OK":
            raise RuntimeError(f"Could not select folder '{folder}'")
        _, data = mail.search(None, "ALL")
        ids = (data[0] or b"").split()
        recent_ids = ids[-limit:] if len(ids) > limit else ids
        recent_ids.reverse()

        items = []
        for mid in recent_ids:
            res, msg_data = mail.fetch(mid, "(RFC822)")
            if res != "OK" or not msg_data or not isinstance(msg_data[0], tuple):
                continue
            raw_bytes = msg_data[0][1]
            msg = email.message_from_bytes(raw_bytes)
            message_id = (msg.get("Message-ID") or "").strip() or f"imap-{mid.decode()}-{hash(raw_bytes)}"
            from_name, from_email = parseaddr(_decode_mime(msg.get("From")))
            to_name, to_email = parseaddr(_decode_mime(msg.get("To")))
            subject = _decode_mime(msg.get("Subject")) or "(No subject)"
            body_text = _extract_body(msg)
            date_hdr = msg.get("Date")
            try:
                received_at = parsedate_to_datetime(date_hdr) if date_hdr else datetime.now(timezone.utc)
                if received_at.tzinfo is None:
                    received_at = received_at.replace(tzinfo=timezone.utc)
            except Exception:
                received_at = datetime.now(timezone.utc)

            items.append({
                "message_id": message_id[:500],
                "thread_id": (msg.get("In-Reply-To") or message_id)[:500],
                "from_name": (from_name or from_email.split("@")[0] or "Unknown")[:200],
                "from_email": (from_email or "unknown@unknown").lower()[:250],
                "to_email": (to_email or cfg["user"]).lower()[:250],
                "subject": subject[:500],
                "body_preview": re.sub(r"\s+", " ", body_text)[:280],
                "body_text": body_text,
                "received_at": received_at.astimezone(timezone.utc),
                "folder": folder,
            })
        return items
    finally:
        try:
            mail.logout()
        except Exception:
            pass


async def triage_email_with_ai(from_name: str, from_email: str, subject: str, body: str) -> dict[str, str]:
    """Classify priority/category, summarize, and draft a reply using the active AI provider."""
    fallback = {
        "category": "general",
        "priority": "normal",
        "summary": (subject or body[:120] or "Email received")[:180],
        "draft_reply": "",
    }
    if get_active_provider() == "none":
        return fallback

    system = (
        "You are the executive email triage assistant for Daymark, an AI-powered business operations platform. "
        "Analyze incoming emails concisely and accurately. Respond ONLY with valid JSON."
    )
    prompt = f"""Analyze this incoming email:
From: {from_name} <{from_email}>
Subject: {subject}
Body:
{body[:2500]}

Respond ONLY with JSON:
{{
  "category": "lead|client|urgent|internal|billing|newsletter|spam|general",
  "priority": "urgent|high|normal|low",
  "summary": "Crisp 1-sentence summary of what the sender wants or is reporting",
  "draft_reply": "Concise, classy, ready-to-send reply (empty string for newsletter/spam/automated alerts)"
}}"""
    try:
        data = await generate_json(system=system, user_prompt=prompt, max_tokens=500, fallback=fallback)
        cat = str(data.get("category", "general")).lower()
        if cat not in ("lead", "client", "urgent", "internal", "billing", "newsletter", "spam", "general"):
            cat = "general"
        pri = str(data.get("priority", "normal")).lower()
        if pri not in ("urgent", "high", "normal", "low"):
            pri = "normal"
        return {
            "category": cat,
            "priority": pri,
            "summary": str(data.get("summary") or fallback["summary"])[:300],
            "draft_reply": str(data.get("draft_reply") or "").strip(),
        }
    except Exception as e:
        logger.warning(f"[Inbox] AI triage failed for '{subject}': {e}")
        return fallback


async def sync_inbox(limit: int = 20) -> dict[str, Any]:
    """Fetch latest emails over IMAP, deduplicate, triage with AI, and link lead replies."""
    cfg = get_imap_config()
    if not cfg["configured"]:
        return {
            "synced": 0,
            "new_emails": 0,
            "configured": False,
            "message": "Configure SMTP_USER/SMTP_PASSWORD (or IMAP_USER/IMAP_PASSWORD) in backend/.env to sync your inbox.",
        }

    items = await asyncio.to_thread(_fetch_imap_sync, limit, "INBOX")
    new_count = 0
    lead_replies = 0

    for item in items:
        existing = await fetch_one(
            "SELECT id FROM inbox_emails WHERE message_id = $1", item["message_id"]
        )
        if existing:
            continue

        # Check if sender matches an existing acquisition lead
        linked_lead = await fetch_one(
            "SELECT id, status FROM acquisition_leads WHERE LOWER(email) = $1 LIMIT 1",
            item["from_email"],
        )
        linked_lead_id = str(linked_lead["id"]) if linked_lead else None

        triage = await triage_email_with_ai(
            item["from_name"], item["from_email"], item["subject"], item["body_text"]
        )
        status = "draft_ready" if triage["draft_reply"] else "triaged"
        if linked_lead and triage["category"] not in ("spam", "newsletter"):
            triage["category"] = "lead"
            if linked_lead["status"] in ("sent", "draft", "checked", "new"):
                await execute(
                    "UPDATE acquisition_leads SET status = 'replied-positive', updated_at = NOW() WHERE id = $1",
                    linked_lead_id,
                )
                lead_replies += 1

        row = await fetch_one(
            """INSERT INTO inbox_emails
               (message_id, thread_id, from_name, from_email, to_email, subject,
                body_preview, body_text, received_at, folder, category, priority,
                ai_summary, draft_reply, status, linked_lead_id)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
               ON CONFLICT (message_id) DO NOTHING
               RETURNING id""",
            item["message_id"], item["thread_id"], item["from_name"], item["from_email"],
            item["to_email"], item["subject"], item["body_preview"], item["body_text"],
            item["received_at"], item["folder"], triage["category"], triage["priority"],
            triage["summary"], triage["draft_reply"], status, linked_lead_id,
        )
        if row:
            new_count += 1
            if linked_lead_id:
                await execute(
                    """INSERT INTO acquisition_messages
                       (lead_id, channel, subject, body, direction, touch_number, provider_message_id)
                       VALUES ($1, 'email', $2, $3, 'inbound', 1, $4)""",
                    linked_lead_id, item["subject"], item["body_text"][:4000], item["message_id"],
                )

    logger.info(f"[Inbox] Synced {len(items)} fetched, {new_count} new, {lead_replies} lead replies matched")
    return {
        "synced": len(items),
        "new_emails": new_count,
        "lead_replies": lead_replies,
        "configured": True,
        "message": f"Synced {len(items)} emails ({new_count} new, {lead_replies} lead replies).",
    }


async def inbox_summary() -> dict[str, Any]:
    cfg = get_imap_config()
    counts = await fetch_all(
        """SELECT
             COUNT(*)::int AS total,
             COUNT(*) FILTER (WHERE is_read = FALSE AND status != 'archived')::int AS unread,
             COUNT(*) FILTER (WHERE priority = 'urgent' AND status NOT IN ('replied','archived'))::int AS urgent,
             COUNT(*) FILTER (WHERE category = 'lead' AND status != 'archived')::int AS leads,
             COUNT(*) FILTER (WHERE status = 'draft_ready')::int AS drafts_ready,
             COUNT(*) FILTER (WHERE status = 'replied')::int AS replied
           FROM inbox_emails"""
    )
    row = dict(counts[0]) if counts else {}
    return {
        **row,
        "configured": cfg["configured"],
        "imap_host": cfg["host"],
        "account": cfg["user"] if cfg["configured"] else None,
    }


async def regenerate_reply_draft(email_id: str, instruction: str = "") -> dict[str, Any]:
    row = await fetch_one("SELECT * FROM inbox_emails WHERE id = $1", email_id)
    if not row:
        raise ValueError("Email not found")
    system = "You write concise, executive, warm email replies for Daymark. Return JSON only."
    prompt = f"""Draft a reply to this email.
From: {row['from_name']} <{row['from_email']}>
Subject: {row['subject']}
Email Body:
{(row['body_text'] or row['body_preview'] or '')[:3000]}

Extra admin instruction: {instruction or 'Write a helpful, clear, professional reply.'}

Respond ONLY with JSON: {{"draft_reply": "..."}}"""
    data = await generate_json(system=system, user_prompt=prompt, max_tokens=600, fallback={"draft_reply": ""})
    draft = str(data.get("draft_reply") or "").strip()
    updated = await fetch_one(
        """UPDATE inbox_emails
           SET draft_reply = $1, status = CASE WHEN status = 'new' THEN 'draft_ready' ELSE status END,
               updated_at = NOW()
           WHERE id = $2 RETURNING *""",
        draft, email_id,
    )
    return dict(updated)


async def send_inbox_reply(email_id: str, body_text: str | None = None, subject: str | None = None) -> dict[str, Any]:
    row = await fetch_one("SELECT * FROM inbox_emails WHERE id = $1", email_id)
    if not row:
        raise ValueError("Email not found")
    reply_body = (body_text if body_text is not None else row["draft_reply"] or "").strip()
    if not reply_body:
        raise ValueError("Reply body cannot be empty")
    reply_subject = subject or (
        row["subject"] if str(row["subject"]).lower().startswith("re:") else f"Re: {row['subject']}"
    )
    sent = await send_plain_reply_email(
        to_email=row["from_email"],
        subject=reply_subject,
        body_text=reply_body,
        in_reply_to=row["message_id"],
    )
    if not sent:
        raise RuntimeError("Email delivery failed. Check SMTP_USER and SMTP_PASSWORD in backend/.env.")

    updated = await fetch_one(
        """UPDATE inbox_emails
           SET draft_reply = $1, status = 'replied', is_read = TRUE, updated_at = NOW()
           WHERE id = $2 RETURNING *""",
        reply_body, email_id,
    )
    return {"sent": True, "email": dict(updated)}
