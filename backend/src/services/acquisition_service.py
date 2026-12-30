# ============================================================
# Client Acquisition Service — Multi-Platform, No Telegram Needed
# Supports LinkedIn (Apify), Instagram (Apify), manual/email leads,
# AI qualification scoring, personalized draft generation,
# in-app approval queue, SMTP sending, and Google Calendar booking.
# ============================================================
import os
import json
import asyncio
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from typing import Any

import httpx

from src.config.db import fetch_all, fetch_one, execute
from src.config.logger import logger
from src.services.ai_provider import generate_json, get_active_provider
from src.services.emailService import send_plain_reply_email

IST = ZoneInfo("Asia/Kolkata")


def apify_actor_rest_id(actor_id: str) -> str:
    actor_id = actor_id.strip()
    if "/" in actor_id:
        actor_id = actor_id.replace("/", "~", 1)
    return actor_id


async def log_run(
    agent: str,
    status: str,
    input_count: int = 0,
    output_count: int = 0,
    details=None,
    error: str | None = None,
):
    await execute(
        """INSERT INTO acquisition_runs
           (agent, status, input_count, output_count, details, error, completed_at)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6, NOW())""",
        agent, status, input_count, output_count,
        json.dumps(details or {}), error,
    )


async def demo_leads(limit: int = 142) -> list[dict]:
    cities = ["Mumbai", "Delhi", "Bengaluru", "Pune", "Jaipur", "Hyderabad"]
    industries = ["Bakery", "Gym", "Fitness Studio", "D2C"]
    leads = []
    for i in range(1, limit + 1):
        industry = industries[(i - 1) % len(industries)]
        leads.append({
            "name": f"Founder {i}",
            "title": "Founder" if i % 2 else "Owner",
            "company": f"{industry} {i}",
            "city": cities[(i - 1) % len(cities)],
            "linkedin_url": f"https://linkedin.com/in/demo-founder-{i}",
            "ig_handle": f"demo{industry.lower().replace(' ', '')}{i}",
            "email": f"founder{i}@demo-{industry.lower().replace(' ', '')}.example",
            "followers": 500 + i * 37,
            "posts_per_week": 3 + i % 5,
            "has_website": i % 4 == 0,
            "lead_score": 82 + i % 18,
            "platform": "linkedin",
        })
    return leads


async def upsert_demo_cycle():
    leads = await demo_leads(142)
    for index, lead in enumerate(leads, start=1):
        if index <= 6:
            status, touches, lead_score = "booked", 1, 96
        elif index <= 38:
            status, touches, lead_score = "replied-positive", 1, 91
        elif index <= 64:
            status, touches, lead_score = "sent", 1, 88
        elif index <= 96:
            status, touches, lead_score = "checked", 0, 84
        else:
            status, touches, lead_score = "new", 0, 68

        subject = f"Quick idea for {lead['company']}"
        body = (
            f"Hi {lead['name']} — noticed {lead['company']} is growing quickly in {lead['city']}.\n"
            f"We help teams automate lead capture, follow-ups, and operations with AI agents.\n"
            f"Open to a quick 15-minute walkthrough this week?"
        )

        row = await fetch_one(
            """INSERT INTO acquisition_leads
               (name, title, company, city, linkedin_url, ig_handle, email, followers,
                posts_per_week, has_website, lead_score, status, source, platform,
                touches, cal_event_id, draft_subject, draft_body, notes)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'demo',$13,$14,$15,$16,$17,$18::jsonb)
               ON CONFLICT (linkedin_url) WHERE linkedin_url IS NOT NULL DO UPDATE SET
                 name=EXCLUDED.name, title=EXCLUDED.title, company=EXCLUDED.company,
                 city=EXCLUDED.city, ig_handle=EXCLUDED.ig_handle, email=EXCLUDED.email,
                 followers=EXCLUDED.followers, posts_per_week=EXCLUDED.posts_per_week,
                 has_website=EXCLUDED.has_website, lead_score=EXCLUDED.lead_score,
                 status=EXCLUDED.status, source=EXCLUDED.source, platform=EXCLUDED.platform,
                 touches=EXCLUDED.touches, cal_event_id=EXCLUDED.cal_event_id,
                 draft_subject=EXCLUDED.draft_subject, draft_body=EXCLUDED.draft_body,
                 updated_at=NOW()
               RETURNING id""",
            lead["name"], lead["title"], lead["company"], lead["city"],
            lead["linkedin_url"], lead["ig_handle"], lead["email"], lead["followers"],
            lead["posts_per_week"], lead["has_website"], lead_score, status, lead["platform"],
            touches, f"demo-event-{index}" if status == "booked" else None,
            subject, body,
            json.dumps([{"at": datetime.now(timezone.utc).isoformat(), "text": f"Demo state: {status}"}]),
        )

        # Clean parameter check (4 placeholders -> 4 args)
        lead_id = str(row["id"])
        if status in ("sent", "replied-positive", "booked"):
            existing_msg = await fetch_one(
                "SELECT id FROM acquisition_messages WHERE lead_id = $1 LIMIT 1",
                lead_id,
            )
            if not existing_msg:
                await execute(
                    """INSERT INTO acquisition_messages
                       (lead_id, channel, subject, body, direction, touch_number)
                       VALUES ($1, 'email', $2, $3, 'outbound', 1)""",
                    lead_id, subject, body,
                )

    await log_run("demo-cycle", "completed", 142, 142, {
        "found": 142, "checked": 96, "sent": 64,
        "replied_positive": 38, "booked": 6,
    })
    return await acquisition_summary(source="demo")


async def purge_demo_data() -> dict[str, int]:
    row = await fetch_one(
        "SELECT COUNT(*)::int AS cnt FROM acquisition_leads WHERE source = 'demo'"
    )
    count = row["cnt"] if row else 0
    await execute("DELETE FROM acquisition_leads WHERE source = 'demo'")
    await log_run("purge-demo", "completed", count, count)
    return {"deleted": count}


async def acquisition_summary(source: str | None = None) -> dict[str, Any]:
    if source in ("live", "demo"):
        counts = await fetch_all(
            "SELECT status, COUNT(*)::int AS count FROM acquisition_leads WHERE source = $1 GROUP BY status",
            source,
        )
        src_breakdown = []
    else:
        counts = await fetch_all(
            "SELECT status, COUNT(*)::int AS count FROM acquisition_leads GROUP BY status"
        )
        src_rows = await fetch_all(
            "SELECT source, COUNT(*)::int AS count FROM acquisition_leads GROUP BY source"
        )
        src_breakdown = [dict(r) for r in src_rows]

    status_counts = {row["status"]: row["count"] for row in counts}
    today = datetime.now(IST).date().isoformat()
    calls = await fetch_all(
        """SELECT c.id, c.starts_at, c.ends_at, c.meet_link, c.status, l.name, l.company, l.email
           FROM acquisition_calls c
           JOIN acquisition_leads l ON l.id = c.lead_id
           WHERE c.starts_at >= $1::timestamptz
           ORDER BY c.starts_at LIMIT 20""",
        f"{today}T00:00:00+05:30",
    )

    live_cnt = await fetch_one("SELECT COUNT(*)::int AS c FROM acquisition_leads WHERE source='live'")
    demo_cnt = await fetch_one("SELECT COUNT(*)::int AS c FROM acquisition_leads WHERE source='demo'")

    return {
        "found": sum(status_counts.values()),
        "checked": sum(status_counts.get(s, 0) for s in ("checked", "draft", "sent", "replied-positive", "booked")),
        "draft": status_counts.get("draft", 0),
        "sent": status_counts.get("sent", 0) + status_counts.get("replied-positive", 0) + status_counts.get("booked", 0),
        "replied_positive": status_counts.get("replied-positive", 0) + status_counts.get("booked", 0),
        "booked": status_counts.get("booked", 0),
        "live_total": live_cnt["c"] if live_cnt else 0,
        "demo_total": demo_cnt["c"] if demo_cnt else 0,
        "status_counts": status_counts,
        "source_breakdown": src_breakdown,
        "calls": [dict(row) for row in calls],
        "integrations": {
            "apify_configured": bool(os.getenv("APIFY_API_TOKEN") and os.getenv("APIFY_ACTOR_ID")),
            "instagram_configured": bool(os.getenv("APIFY_API_TOKEN") and os.getenv("APIFY_INSTAGRAM_ACTOR_ID")),
            "smtp_configured": bool(os.getenv("SMTP_USER") and os.getenv("SMTP_PASSWORD")),
            "calendar_configured": bool(
                os.getenv("GOOGLE_CLIENT_ID")
                and os.getenv("GOOGLE_CLIENT_SECRET")
                and os.getenv("GOOGLE_REFRESH_TOKEN")
            ),
            "demo_mode": os.getenv("DEMO_MODE", "false").lower() in ("true", "1", "yes"),
            "auto_send": os.getenv("AUTO_SEND", "false").lower() in ("true", "1", "yes"),
        },
    }


def _extract_linkedin_fields(item: dict[str, Any]) -> dict[str, Any]:
    """Robustly parse fields across multiple Apify LinkedIn actor output formats."""
    linkedin_url = item.get("linkedinUrl") or item.get("linkedin_url") or item.get("profileUrl") or item.get("url")
    location = item.get("location") or {}
    if isinstance(location, dict):
        city = (location.get("parsed") or {}).get("city") or location.get("linkedinText") or location.get("text")
    else:
        city = str(location) if location else None

    first_name = item.get("firstName") or item.get("first_name") or ""
    last_name = item.get("lastName") or item.get("last_name") or ""
    name = (item.get("name") or item.get("fullName") or f"{first_name} {last_name}").strip() or "Unknown"

    headline = item.get("headline") or item.get("subTitle") or item.get("occupation") or ""
    current_positions = item.get("currentPosition") or item.get("positions") or item.get("experience") or []
    current = current_positions[0] if isinstance(current_positions, list) and current_positions else {}
    if not isinstance(current, dict):
        current = {}

    title = current.get("position") or current.get("title") or item.get("title") or item.get("jobTitle") or headline[:120] or None
    company = (
        current.get("companyName")
        or current.get("company")
        or item.get("company")
        or item.get("companyName")
        or item.get("organization")
        or None
    )
    # Try parsing "Founder at Acme Corp" from headline when company is empty
    if not company and headline and " at " in headline:
        company = headline.split(" at ", 1)[1].split("|")[0].split("·")[0].strip()[:120]
    if not company and headline and " @ " in headline:
        company = headline.split(" @ ", 1)[1].split("|")[0].strip()[:120]

    email = item.get("email") or item.get("workEmail") or None
    if not email and isinstance(item.get("emails"), list) and item["emails"]:
        first_e = item["emails"][0]
        email = first_e.get("email") if isinstance(first_e, dict) else str(first_e)

    ig_handle = item.get("instagram") or item.get("instagramHandle") or None
    website = item.get("website") or item.get("companyWebsite") or current.get("companyLinkedinUrl") or None

    return {
        "name": name[:200],
        "title": title[:200] if title else None,
        "headline": headline[:300] if headline else None,
        "company": company[:200] if company else None,
        "city": city[:200] if city else None,
        "linkedin_url": linkedin_url,
        "email": email[:250] if email else None,
        "ig_handle": ig_handle[:100] if ig_handle else None,
        "website": website[:300] if website else None,
    }


async def run_lead_finder(
    limit: int = 25,
    search_query: str = "Founder OR CEO OR Owner",
    locations: list[str] | None = None,
    job_titles: list[str] | None = None,
    platform: str = "linkedin",
) -> dict[str, Any]:
    limit = max(1, min(limit, 150))
    locations = locations or ["India"]
    job_titles = job_titles or ["Founder", "Owner", "Co-Founder", "CEO"]

    if os.getenv("DEMO_MODE", "false").lower() in ("true", "1", "yes"):
        leads = await demo_leads(limit)
        inserted = 0
        for lead in leads:
            existing = await fetch_one(
                "SELECT id FROM acquisition_leads WHERE linkedin_url = $1",
                lead["linkedin_url"],
            )
            if existing:
                continue
            await execute(
                """INSERT INTO acquisition_leads
                   (name,title,company,city,linkedin_url,ig_handle,email,status,source,platform)
                   VALUES ($1,$2,$3,$4,$5,$6,$7,'new','demo',$8)""",
                lead["name"], lead["title"], lead["company"], lead["city"],
                lead["linkedin_url"], lead["ig_handle"], lead["email"], platform,
            )
            inserted += 1
        await log_run("lead-finder", "completed", limit, inserted, {"mode": "demo", "query": search_query})
        return {"inserted": inserted, "fetched": len(leads), "mode": "demo"}

    token = os.getenv("APIFY_API_TOKEN")
    actor_id = os.getenv("APIFY_ACTOR_ID")
    if not token or not actor_id:
        await log_run("lead-finder", "failed", 0, 0, error="APIFY credentials are not configured")
        raise RuntimeError("Apify credentials are not configured in backend/.env")

    payload = {
        "searchQuery": search_query,
        "locations": locations,
        "currentJobTitles": job_titles,
        "profileScraperMode": "Full",
        "takePages": max(1, (limit + 24) // 25),
        "maxItems": limit,
    }
    try:
        async with httpx.AsyncClient(timeout=180) as client:
            response = await client.post(
                f"https://api.apify.com/v2/acts/{apify_actor_rest_id(actor_id)}/run-sync-get-dataset-items",
                headers={"Authorization": f"Bearer {token}"},
                json=payload,
            )
            if response.status_code >= 400:
                # Fallback to Short mode if actor rejects Full
                payload["profileScraperMode"] = "Short"
                response = await client.post(
                    f"https://api.apify.com/v2/acts/{apify_actor_rest_id(actor_id)}/run-sync-get-dataset-items",
                    headers={"Authorization": f"Bearer {token}"},
                    json=payload,
                )
            response.raise_for_status()
            items = response.json()
            if not isinstance(items, list):
                items = []
    except Exception as exc:
        await log_run("lead-finder", "failed", limit, 0, {"query": search_query}, error=str(exc))
        raise

    inserted = 0
    for item in items[:limit]:
        parsed = _extract_linkedin_fields(item)
        if not parsed["linkedin_url"]:
            continue
        existing = await fetch_one(
            "SELECT id, title, company, email FROM acquisition_leads WHERE linkedin_url = $1",
            parsed["linkedin_url"],
        )
        if existing:
            # Enrich missing fields on existing records
            if (not existing["title"] and parsed["title"]) or (not existing["company"] and parsed["company"]) or (not existing["email"] and parsed["email"]):
                await execute(
                    """UPDATE acquisition_leads
                       SET title = COALESCE(NULLIF(title,''), $1),
                           company = COALESCE(NULLIF(company,''), $2),
                           email = COALESCE(NULLIF(email,''), $3),
                           headline = COALESCE(NULLIF(headline,''), $4),
                           website = COALESCE(NULLIF(website,''), $5),
                           updated_at = NOW()
                       WHERE id = $6""",
                    parsed["title"], parsed["company"], parsed["email"],
                    parsed["headline"], parsed["website"], str(existing["id"]),
                )
            continue

        await execute(
            """INSERT INTO acquisition_leads
               (name, title, headline, company, city, linkedin_url, email, ig_handle,
                website, status, source, platform)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'new','live',$10)""",
            parsed["name"], parsed["title"], parsed["headline"], parsed["company"],
            parsed["city"], parsed["linkedin_url"], parsed["email"], parsed["ig_handle"],
            parsed["website"], platform,
        )
        inserted += 1

    await log_run(
        "lead-finder", "completed", len(items), inserted,
        {"query": search_query, "locations": locations, "platform": platform},
    )
    return {"inserted": inserted, "fetched": len(items), "mode": "live"}


def _heuristic_score(lead: dict[str, Any]) -> tuple[int, str]:
    score = 45
    reasons = []
    title_text = f"{lead.get('title') or ''} {lead.get('headline') or ''}".lower()
    if any(k in title_text for k in ("founder", "co-founder", "ceo", "owner", "director", "head", "vp", "managing")):
        score += 25
        reasons.append("Decision-maker role")
    if lead.get("company"):
        score += 10
        reasons.append("Company identified")
    if lead.get("city"):
        score += 5
        reasons.append("Location verified")
    if lead.get("email"):
        score += 12
        reasons.append("Direct email available")
    if lead.get("linkedin_url"):
        score += 5
        reasons.append("LinkedIn profile verified")
    if lead.get("ig_handle"):
        score += 5
        reasons.append("Instagram handle available")
    if lead.get("website"):
        score += 3
        reasons.append("Website present")
    return min(100, score), "; ".join(reasons) or "Profile captured"


async def run_lead_checker(limit: int = 50) -> dict[str, Any]:
    """
    Qualify & score ALL 'new' leads (never silently skip LinkedIn leads!).
    Uses Instagram scraper when ig_handle is present; otherwise uses AI + heuristic scoring.
    """
    leads = await fetch_all(
        "SELECT * FROM acquisition_leads WHERE status = 'new' ORDER BY (source='live') DESC, created_at DESC LIMIT $1",
        limit,
    )
    if not leads:
        await log_run("lead-checker", "completed", 0, 0, {"message": "No new leads to check"})
        return {"checked": 0, "total": 0}

    use_ai = get_active_provider() != "none"
    ig_actor = os.getenv("APIFY_INSTAGRAM_ACTOR_ID")
    apify_token = os.getenv("APIFY_API_TOKEN")
    demo_mode = os.getenv("DEMO_MODE", "false").lower() in ("true", "1", "yes")

    checked = 0
    for row in leads:
        lead = dict(row)
        followers = lead.get("followers") or 0
        posts_per_week = lead.get("posts_per_week") or 0
        score, reason = _heuristic_score(lead)

        # Optional IG enrichment ONLY if lead has an ig_handle and isn't demo
        if not demo_mode and lead.get("source") == "live" and lead.get("ig_handle") and ig_actor and apify_token:
            try:
                async with httpx.AsyncClient(timeout=45) as client:
                    resp = await client.post(
                        f"https://api.apify.com/v2/acts/{apify_actor_rest_id(ig_actor)}/run-sync-get-dataset-items",
                        headers={"Authorization": f"Bearer {apify_token}"},
                        json={"directUrls": [f"https://instagram.com/{lead['ig_handle']}/"], "resultsLimit": 12},
                    )
                    resp.raise_for_status()
                    items = resp.json()
                    if items and isinstance(items, list):
                        profile = items[0]
                        followers = int(profile.get("followersCount") or followers)
                        posts_per_week = min(7, len(items) // 2)
                        score = min(100, score + (10 if followers >= 1000 else 5))
                        reason = f"{reason}; IG {followers} followers"
            except Exception as exc:
                logger.warning(f"[Acquisition] IG check skipped for {lead.get('ig_handle')}: {exc}")

        # AI qualification refinement for live leads
        if use_ai and lead.get("source") == "live":
            try:
                ai = await generate_json(
                    system="You are a B2B sales qualification analyst. Score leads 0-100 for outreach priority. JSON only.",
                    user_prompt=f"""Evaluate this prospect for AI automation / business operations software outreach:
Name: {lead.get('name')}
Title/Headline: {lead.get('title') or lead.get('headline') or 'Unknown'}
Company: {lead.get('company') or 'Unknown'}
City: {lead.get('city') or 'Unknown'}
Platform: {lead.get('platform') or 'linkedin'}
Has Email: {bool(lead.get('email'))}
Has Website: {bool(lead.get('website'))}

Respond ONLY with JSON: {{"score": <0-100>, "reason": "short 1-line rationale"}}""",
                    max_tokens=150,
                    fallback={"score": score, "reason": reason},
                )
                ai_score = int(ai.get("score", score))
                score = max(0, min(100, ai_score))
                if ai.get("reason"):
                    reason = str(ai["reason"])[:250]
            except Exception as exc:
                logger.warning(f"[Acquisition] AI scoring fallback for {lead.get('name')}: {exc}")

        await execute(
            """UPDATE acquisition_leads
               SET followers = $1, posts_per_week = $2, lead_score = $3,
                   score_reason = $4, status = 'checked', updated_at = NOW()
               WHERE id = $5""",
            followers, posts_per_week, int(score), reason, str(lead["id"]),
        )
        checked += 1

    await log_run("lead-checker", "completed", len(leads), checked)
    return {"checked": checked, "total": len(leads)}


async def run_dm_writer(min_score: int = 60, limit: int = 50) -> dict[str, Any]:
    """
    Generate personalized outreach drafts directly into the in-app approval queue.
    If AUTO_SEND=true and lead has an email, sends via SMTP immediately.
    """
    leads = await fetch_all(
        """SELECT * FROM acquisition_leads
           WHERE status = 'checked' AND lead_score >= $1
           ORDER BY (source='live') DESC, lead_score DESC
           LIMIT $2""",
        min_score, limit,
    )
    auto_send = os.getenv("AUTO_SEND", "false").lower() in ("true", "1", "yes")
    use_ai = get_active_provider() != "none"

    drafted = 0
    auto_sent = 0
    for row in leads:
        lead = dict(row)
        company_label = lead.get("company") or "your team"
        city_phrase = f" in {lead.get('city')}" if lead.get("city") else ""
        company_phrase = f" at {company_label}" if lead.get("company") else ""
        default_subject = f"Quick idea for {company_label}"
        default_body = (
            f"Hi {lead['name']},\n\n"
            f"I came across your profile{company_phrase}{city_phrase} and wanted to reach out.\n\n"
            "We build AI operations agents that help growing teams automate inbox triage, "
            "daily reporting, lead research, and team coordination in one workspace.\n\n"
            "Would you be open to a quick 15-minute walkthrough this week?\n\n"
            "Best,\nDaymark Team"
        )

        subject, body = default_subject, default_body
        if use_ai:
            try:
                ai = await generate_json(
                    system="You write short, classy, non-spammy B2B outreach messages. Max 90 words. Return JSON only.",
                    user_prompt=f"""Write a personalized cold outreach email/DM for:
Name: {lead['name']}
Title: {lead.get('title') or lead.get('headline') or 'Leader'}
Company: {lead.get('company') or 'Unknown'}
City: {lead.get('city') or 'Unknown'}
Platform: {lead.get('platform') or 'linkedin'}
Why they matched: {lead.get('score_reason') or 'Good fit'}

Our offer: AI Operations OS (manages team tasks/attendance, reads & triages emails, finds leads, sends daily executive briefings).
Respond ONLY with JSON: {{"subject": "short subject", "body": "message body"}}""",
                    max_tokens=300,
                    fallback={"subject": default_subject, "body": default_body},
                )
                subject = str(ai.get("subject") or default_subject)[:200]
                body = str(ai.get("body") or default_body).strip()
            except Exception as exc:
                logger.warning(f"[Acquisition] AI draft fallback for {lead['name']}: {exc}")

        new_status = "draft"
        touches = lead.get("touches") or 0
        if auto_send and lead.get("email"):
            sent_ok = await send_plain_reply_email(lead["email"], subject, body)
            if sent_ok:
                new_status = "sent"
                touches += 1
                auto_sent += 1

        await execute(
            """UPDATE acquisition_leads
               SET status = $1, draft_subject = $2, draft_body = $3,
                   touches = $4,
                   last_touch_at = CASE WHEN $5 = 'sent' THEN NOW() ELSE last_touch_at END,
                   updated_at = NOW()
               WHERE id = $6""",
            new_status, subject, body, touches, new_status, str(lead["id"]),
        )
        await execute(
            """INSERT INTO acquisition_messages
               (lead_id, channel, subject, body, direction, touch_number)
               VALUES ($1, $2, $3, $4, 'outbound', $5)""",
            str(lead["id"]), "email" if lead.get("email") else (lead.get("platform") or "linkedin"),
            subject, body, max(1, touches),
        )
        drafted += 1

    await log_run("dm-writer", "completed", len(leads), drafted, {"auto_sent": auto_sent})
    return {"drafted": drafted, "auto_sent": auto_sent}


async def send_lead_draft(
    lead_id: str,
    subject: str | None = None,
    body: str | None = None,
    email_override: str | None = None,
    manual_channel: bool = False,
) -> dict[str, Any]:
    """Send an approved lead draft via SMTP (or record manual LinkedIn/DM send)."""
    lead = await fetch_one("SELECT * FROM acquisition_leads WHERE id = $1", lead_id)
    if not lead:
        raise ValueError("Lead not found")

    final_subject = (subject if subject is not None else lead.get("draft_subject") or f"Quick idea for {lead.get('company') or lead['name']}").strip()
    final_body = (body if body is not None else lead.get("draft_body") or "").strip()
    if not final_body:
        raise ValueError("Draft body is empty")

    target_email = (email_override or lead.get("email") or "").strip()
    touches = int(lead.get("touches") or 0) + 1

    if manual_channel:
        channel = lead.get("platform") or "linkedin"
        await execute(
            """UPDATE acquisition_leads
               SET status = 'sent', touches = $1, draft_subject = $2, draft_body = $3,
                   last_touch_at = NOW(), last_error = NULL, updated_at = NOW()
               WHERE id = $4""",
            touches, final_subject, final_body, lead_id,
        )
    else:
        if not target_email:
            raise ValueError("Lead has no email address. Add an email or click 'Mark Sent Manually' after messaging on LinkedIn.")
        ok = await send_plain_reply_email(target_email, final_subject, final_body)
        if not ok:
            await execute(
                "UPDATE acquisition_leads SET last_error = 'SMTP send failed', updated_at = NOW() WHERE id = $1",
                lead_id,
            )
            raise RuntimeError("SMTP delivery failed. Check SMTP_USER and SMTP_PASSWORD in backend/.env.")
        channel = "email"
        await execute(
            """UPDATE acquisition_leads
               SET email = $1, status = 'sent', touches = $2, draft_subject = $3,
                   draft_body = $4, last_touch_at = NOW(), last_error = NULL, updated_at = NOW()
               WHERE id = $5""",
            target_email, touches, final_subject, final_body, lead_id,
        )

    await execute(
        """INSERT INTO acquisition_messages
           (lead_id, channel, subject, body, direction, touch_number)
           VALUES ($1, $2, $3, $4, 'outbound', $5)""",
        lead_id, channel, final_subject, final_body, touches,
    )
    updated = await fetch_one("SELECT * FROM acquisition_leads WHERE id = $1", lead_id)
    return {"sent": True, "channel": channel, "lead": dict(updated)}


async def send_digest():
    """Generate and log acquisition digest (no Telegram required — stored for Admin Report Hub)."""
    summary = await acquisition_summary()
    await log_run("crm-digest", "completed", 0, 0, {"summary": summary})
    return summary


async def run_followup_bot():
    cutoff = datetime.now(timezone.utc) - timedelta(hours=48)
    leads = await fetch_all(
        """SELECT * FROM acquisition_leads
           WHERE status = 'sent'
             AND touches > 0 AND touches < 2
             AND last_touch_at IS NOT NULL AND last_touch_at <= $1
           LIMIT 50""",
        cutoff,
    )
    processed = 0
    for row in leads:
        lead = dict(row)
        subject = f"Re: {lead.get('draft_subject') or lead.get('company') or 'Quick follow-up'}"
        body = (
            f"Hi {lead['name']},\n\n"
            "Just following up briefly — happy to share a quick 1-page breakdown of how teams "
            "automate inbox triage, lead sourcing, and daily reporting.\n\n"
            "Let me know if worth a 10-minute look!\n\nBest,\nDaymark Team"
        )
        await execute(
            """UPDATE acquisition_leads
               SET status = 'draft', draft_subject = $1, draft_body = $2,
                   next_action_at = NOW() + INTERVAL '6 hours', updated_at = NOW()
               WHERE id = $3""",
            subject, body, str(lead["id"]),
        )
        await execute(
            """INSERT INTO acquisition_messages
               (lead_id, channel, subject, body, direction, touch_number)
               VALUES ($1, 'email', $2, $3, 'outbound', 2)""",
            str(lead["id"]), subject, body,
        )
        processed += 1
    await log_run("follow-up-bot", "completed", len(leads), processed)
    return {"followups_queued": processed}


async def run_call_booker():
    leads = await fetch_all(
        "SELECT * FROM acquisition_leads WHERE status = 'replied-positive' LIMIT 50"
    )
    demo_mode = os.getenv("DEMO_MODE", "false").lower() in ("true", "1", "yes")
    calendar_ok = bool(
        os.getenv("GOOGLE_CLIENT_ID")
        and os.getenv("GOOGLE_CLIENT_SECRET")
        and os.getenv("GOOGLE_REFRESH_TOKEN")
    )
    if not demo_mode and not calendar_ok:
        await log_run(
            "call-booker", "skipped", len(leads), 0,
            {"reason": "Google Calendar OAuth credentials not configured"},
        )
        return {"booked": 0, "skipped": len(leads), "reason": "Google Calendar OAuth not configured."}

    booked = 0
    base = datetime.now(IST).replace(hour=10, minute=0, second=0, microsecond=0)
    for lead in leads:
        if lead["cal_event_id"]:
            continue
        starts = base + timedelta(days=1, minutes=30 * booked)
        ends = starts + timedelta(minutes=15)
        if demo_mode:
            event_id = f"demo-call-{lead['id']}"
            meet_link = f"https://meet.google.com/demo-{str(lead['id'])[:8]}"
        else:
            event_id, meet_link = await create_google_calendar_event(dict(lead), starts, ends)

        await execute(
            "UPDATE acquisition_leads SET status = 'booked', cal_event_id = $1, updated_at = NOW() WHERE id = $2",
            event_id, str(lead["id"]),
        )
        await execute(
            """INSERT INTO acquisition_calls
               (lead_id, starts_at, ends_at, google_event_id, meet_link, status)
               VALUES ($1, $2, $3, $4, $5, 'scheduled')""",
            str(lead["id"]), starts.astimezone(timezone.utc), ends.astimezone(timezone.utc),
            event_id, meet_link,
        )
        booked += 1
    await log_run("call-booker", "completed", len(leads), booked)
    return {"booked": booked}


async def create_google_calendar_event(lead: dict, starts: datetime, ends: datetime) -> tuple[str, str | None]:
    client_id = os.getenv("GOOGLE_CLIENT_ID")
    client_secret = os.getenv("GOOGLE_CLIENT_SECRET")
    refresh_token = os.getenv("GOOGLE_REFRESH_TOKEN")
    calendar_id = os.getenv("GOOGLE_CALENDAR_ID", "primary")
    if not all((client_id, client_secret, refresh_token)):
        raise RuntimeError("Google Calendar OAuth credentials are not configured")

    async with httpx.AsyncClient(timeout=30) as client:
        token_response = await client.post(
            "https://oauth2.googleapis.com/token",
            data={
                "client_id": client_id,
                "client_secret": client_secret,
                "refresh_token": refresh_token,
                "grant_type": "refresh_token",
            },
        )
        token_response.raise_for_status()
        access_token = token_response.json()["access_token"]

        body: dict[str, Any] = {
            "summary": f"Discovery call — {lead.get('company') or lead.get('name')}",
            "start": {"dateTime": starts.isoformat(), "timeZone": "Asia/Kolkata"},
            "end": {"dateTime": ends.isoformat(), "timeZone": "Asia/Kolkata"},
            "conferenceData": {"createRequest": {"requestId": f"acq-{lead['id']}"}},
        }
        if lead.get("email"):
            body["attendees"] = [{"email": lead["email"]}]

        event_response = await client.post(
            f"https://www.googleapis.com/calendar/v3/calendars/{calendar_id}/events",
            params={"sendUpdates": "all", "conferenceDataVersion": "1"},
            headers={"Authorization": f"Bearer {access_token}"},
            json=body,
        )
        event_response.raise_for_status()
        event = event_response.json()
        return event["id"], event.get("hangoutLink")
