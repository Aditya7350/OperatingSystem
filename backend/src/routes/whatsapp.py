# ============================================================
# Notification Routes — now reports WATI status
# Path stays /api/whatsapp/* so the existing frontend
# (WhatsAppSettings.jsx) keeps working without changes
# ============================================================
import os
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from middleware.auth import require_admin
from services.whatsappService import send_whatsapp, run_morning_digest, run_overdue_alert

router = APIRouter()

SERVER_URL = os.getenv("SERVER_URL", "http://192.168.1.12:3000")


class TestRequest(BaseModel):
    phone: str


# GET /api/whatsapp/status
@router.get("/status")
async def whatsapp_status(admin: dict = Depends(require_admin)):
    configured = bool(os.getenv("WATI_API_ENDPOINT") and os.getenv("WATI_ACCESS_TOKEN"))
    return {
        "provider": "WATI",
        "configured": configured,
        "tip": (
            "Session messages only work within 24h of the employee messaging your "
            "WhatsApp number. For cold outreach, use an approved WATI Template Message."
        ),
    }


# POST /api/whatsapp/test
@router.post("/test")
async def test_whatsapp(body: TestRequest, admin: dict = Depends(require_admin)):
    result = await send_whatsapp(
        body.phone,
        "✅ Test message from AI Business OS! Your WATI WhatsApp notifications are working. 🎉\n\n— Business OS Team",
    )
    return {"success": bool(result), "sid": result}


# POST /api/whatsapp/digest
@router.post("/digest")
async def trigger_digest(admin: dict = Depends(require_admin)):
    await run_morning_digest(SERVER_URL)
    return {"success": True, "message": "Morning digest sent to all admins"}


# POST /api/whatsapp/overdue
@router.post("/overdue")
async def trigger_overdue(admin: dict = Depends(require_admin)):
    await run_overdue_alert(SERVER_URL)
    return {"success": True, "message": "Overdue alert sent to all admins"}

from src.config.db import fetch_all
from services.whatsappService import add_contact
from fastapi import APIRouter, Depends
from src.config.db import fetch_all
from src.config.logger import logger
from middleware.auth import require_admin

@router.post("/sync-contacts")
async def sync_employees_to_wati(admin: dict = Depends(require_admin)):
    """
    Adds every active employee (and admin) with a phone number as a
    WATI Contact. Must be run once before task assignment WhatsApp
    notifications will work for a given employee.
    """
    users = await fetch_all(
        "SELECT id, name, phone FROM users WHERE is_active = TRUE AND phone IS NOT NULL"
    )

    synced = []
    failed = []

    for user in users:
        try:
            success = await add_contact(user["phone"], user["name"])
            if success:
                synced.append({"name": user["name"], "phone": user["phone"]})
            else:
                failed.append({"name": user["name"], "phone": user["phone"]})
        except Exception as e:
            logger.error(f"[WATI Sync] Failed for {user['name']}: {e}")
            failed.append({"name": user["name"], "phone": user["phone"], "error": str(e)})

    logger.info(f"[WATI Sync] {len(synced)} synced, {len(failed)} failed")

    return {
        "total": len(users),
        "synced_count": len(synced),
        "failed_count": len(failed),
        "synced": synced,
        "failed": failed,
        "message": f"✅ Synced {len(synced)}/{len(users)} contacts to WATI.",
    }


@router.post("/sync-contact/{user_id}")
async def sync_single_employee(user_id: str, admin: dict = Depends(require_admin)):
    """Sync just one employee's contact to WATI (e.g. right after they register)."""
    user = await fetch_all("SELECT id, name, phone FROM users WHERE id = $1", user_id)
    if not user:
        return {"success": False, "message": "User not found"}

    user = dict(user[0])
    if not user.get("phone"):
        return {"success": False, "message": "User has no phone number"}

    success = await add_contact(user["phone"], user["name"])
    return {
        "success": success,
        "message": f"{'✅ Synced' if success else '❌ Failed to sync'} {user['name']} to WATI",
    }