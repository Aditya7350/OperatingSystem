# Overnight Client-Acquisition Setup

## 1. Database

Apply the migration after the existing schema:

```powershell
psql -U postgres -d ai_business_os -f database/schema.sql
psql -U postgres -d ai_business_os -f database/migration_acquisition.sql
```

## 2. Environment

Copy `backend/.env.example` to `backend/.env`. Set `DATABASE_URL` and `JWT_SECRET`.
Keep `DEMO_MODE=true` and `AUTO_SEND=false` for safe testing.

## 3. Demo

```powershell
cd backend
python scripts/demo_acquisition.py
```

The demo inserts or updates fixture leads and reproduces:

`142 found -> 96 checked -> 64 sent -> 38 positive -> 6 booked`

API runs require an admin JWT:

```text
POST /api/acquisition/demo-cycle
GET  /api/acquisition/summary
GET  /api/acquisition/leads
GET  /api/acquisition/runs
```

## 4. Telegram

Create a bot with BotFather and send `/start` to it. Set `TELEGRAM_BOT_TOKEN` and
`TELEGRAM_CHAT_ID`. While `AUTO_SEND=false`, drafts and follow-ups are queued only
through Telegram and no external lead is contacted.

## 5. Live lead discovery

Set `DEMO_MODE=false`, `APIFY_API_TOKEN`, `APIFY_ACTOR_ID`, and
`APIFY_INSTAGRAM_ACTOR_ID`. Use actors you are authorized to run and comply with
platform terms and applicable data-protection rules.

## 6. Email

The existing SMTP integration can send through a Gmail app password. Set
`SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, and keep `AUTO_SEND=false` for approval
mode.

## 7. Google Calendar

Create a Google Cloud OAuth client, authorize the Calendar scope
`https://www.googleapis.com/auth/calendar.events`, and set
`GOOGLE_REFRESH_TOKEN`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and
`GOOGLE_CALENDAR_ID`.

## 8. Scheduler

APScheduler runs in `Asia/Kolkata`:

- Lead finder: 00:00
- Lead checker: 00:30
- DM writer: 01:30
- Follow-up bot: every 6 hours
- Call booker: every 15 minutes
- Telegram digest: 08:00

The system uses 2-second pauses in live discovery and 150/100 nightly limits.

## Security

Treat every API key as secret. Rotate the OpenAI, Anthropic, WATI, SMTP, and database
credentials that were previously exposed. Never commit `.env` or OAuth credentials.
