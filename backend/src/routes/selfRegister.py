# ============================================================
# Self Registration Routes — migrated from routes/selfRegister.js
# POST /api/auth/self-register  (public)
# GET  /api/auth/pending        (admin)
# PUT  /api/auth/approve/{id}   (admin)
# PUT  /api/auth/reject/{id}    (admin)
# POST /api/auth/reset-password/{id}  (admin)
# ============================================================
import os
import re
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from src.config.db import fetch_one, fetch_all, execute
from src.config.logger import logger
from src.middleware.auth import (
    generate_token, hash_password, verify_password,
    require_auth, require_admin, random_avatar_color,
)

router = APIRouter()

SERVER_URL = os.getenv("SERVER_URL", "http://192.168.1.42:4000")
TWILIO_NUMBER = os.getenv("TWILIO_WHATSAPP_FROM", "+14155238886")
SANDBOX_KEYWORD = os.getenv("TWILIO_SANDBOX_KEYWORD", "join seldom-aboard")


class SelfRegisterRequest(BaseModel):
    name: str
    email: str
    phone: str
    password: str
    department: str
    position: str

class ResetPasswordRequest(BaseModel):
    newPassword: str


def clean_phone(phone: str) -> str:
    """Clean and normalize Indian phone numbers."""
    cleaned = re.sub(r"[\s\-\.]", "", phone)
    if cleaned.startswith("0"):
        cleaned = "+91" + cleaned[1:]
    if not cleaned.startswith("+"):
        cleaned = "+91" + cleaned
    return cleaned


# POST /api/auth/self-register  (PUBLIC)
@router.post("/self-register", status_code=201)
async def self_register(body: SelfRegisterRequest):
    # Validation
    if not body.name or not body.email or not body.phone or not body.password:
        raise HTTPException(400, "Name, email, phone and password are required")
    if len(body.password) < 6:
        raise HTTPException(400, "Password must be at least 6 characters")
    if len(body.name.strip()) < 2:
        raise HTTPException(400, "Please enter your full name")
    if not body.department.strip() or len(body.department.strip()) > 120:
        raise HTTPException(400, "Enter a department or domain (up to 120 characters)")
    if not body.position.strip() or len(body.position.strip()) > 120:
        raise HTTPException(400, "Enter a role or position (up to 120 characters)")

    phone = clean_phone(body.phone)
    email = body.email.lower().strip()

    # Check duplicates
    email_exists = await fetch_one(
        "SELECT id, is_active FROM users WHERE email = $1", email
    )
    if email_exists:
        if not email_exists["is_active"]:
            raise HTTPException(409, "This email is registered but pending approval. Please wait for admin to approve your account.")
        raise HTTPException(409, "This email is already registered. Please login instead.")

    phone_exists = await fetch_one("SELECT id FROM users WHERE phone = $1", phone)
    if phone_exists:
        raise HTTPException(409, "This phone number is already registered.")

    # Hash password
    hashed = hash_password(body.password)
    # Verify hash works
    if not verify_password(body.password, hashed):
        logger.error("Password hash verification failed")
        raise HTTPException(500, "Registration failed. Please try again.")

    color = random_avatar_color()

    row = await fetch_one(
        """INSERT INTO users (name, email, password_hash, phone, role, department, position, avatar_color, is_active)
           VALUES ($1, $2, $3, $4, 'employee', $5, $6, $7, FALSE)
           RETURNING id, name, email, phone, department, position""",
        body.name.strip(), email, hashed, phone, body.department.strip(), body.position.strip(), color,
    )
    new_user = dict(row)

    logger.info(f"[Register] New employee: {body.name} ({email}) — pending approval")

    # Notify admins via WhatsApp
    try:
        from src.services.whatsappService import send_whatsapp
        admins = await fetch_all(
            "SELECT phone, name FROM users WHERE role='admin' AND is_active=TRUE AND phone IS NOT NULL"
        )
        for admin in admins:
            await send_whatsapp(
                admin["phone"],
                f"🔔 *New Employee Registration!*\n\n"
                f"👤 Name: *{body.name.strip()}*\n"
                f"📧 Email: {email}\n"
                f"📱 Phone: {phone}\n"
                f"🏢 Department: {body.department}\n\n"
                f"✅ Approve their account:\n"
                f"🔗 {SERVER_URL}/team\n\n"
                f"— AI Business OS",
            )
    except Exception as e:
        logger.warning(f"[Register] WhatsApp notify failed: {e}")

    return {"message": "Registration successful! Your account is pending manager approval.", "userId": new_user["id"]}


# GET /api/auth/pending  (admin)
@router.get("/pending")
async def pending_users(admin: dict = Depends(require_admin)):
    rows = await fetch_all(
        """SELECT id, name, email, phone, department, position, avatar_color, created_at
           FROM users WHERE is_active = FALSE AND role = 'employee'
           ORDER BY created_at DESC"""
    )
    return [dict(r) for r in rows]


# PUT /api/auth/approve/{user_id}  (admin)
@router.put("/approve/{user_id}")
async def approve_user(user_id: str, admin: dict = Depends(require_admin)):
    row = await fetch_one(
        """UPDATE users SET is_active = TRUE
           WHERE id = $1 AND is_active = FALSE
           RETURNING id, name, email, phone, department, position""",
        user_id,
    )
    if not row:
        raise HTTPException(404, "User not found or already approved")

    user = dict(row)
    logger.info(f"[Register] Approved: {user['name']}")

    # Send welcome WhatsApp
    try:
        from src.services.whatsappService import send_whatsapp
        if user.get("phone"):
            await send_whatsapp(
                user["phone"],
                f"🎉 *Welcome to AI Business OS!*\n\n"
                f"Namaskar *{user['name']}*! 🙏\n\n"
                f"Aapka account approve ho gaya hai!\n\n"
                f"*Login karein:*\n"
                f"🔗 {SERVER_URL}\n"
                f"📧 Email: {user['email']}\n"
                f"🔑 Password: Jo aapne registration mein set kiya tha\n\n"
                f"*WhatsApp notifications ke liye (sirf ek baar):*\n"
                f"Is number ko save karein: *{TWILIO_NUMBER}*\n"
                f"Phir message bhejein: *{SANDBOX_KEYWORD}*\n\n"
                f"— Business OS Team 🤖",
            )
    except Exception as e:
        logger.warning(f"[Register] Welcome WhatsApp failed: {e}")

    return {"approved": True, "user": user}


# PUT /api/auth/reject/{user_id}  (admin)
@router.put("/reject/{user_id}")
async def reject_user(user_id: str, admin: dict = Depends(require_admin)):
    row = await fetch_one(
        "DELETE FROM users WHERE id = $1 AND is_active = FALSE RETURNING name, email",
        user_id,
    )
    if not row:
        raise HTTPException(404, "User not found")
    return {"rejected": True, "user": dict(row)}


# POST /api/auth/reset-password/{user_id}  (admin)
@router.post("/reset-password/{user_id}")
async def reset_password(user_id: str, body: ResetPasswordRequest, admin: dict = Depends(require_admin)):
    if not body.newPassword or len(body.newPassword) < 6:
        raise HTTPException(400, "Password must be at least 6 characters")

    hashed = hash_password(body.newPassword)
    row = await fetch_one(
        "UPDATE users SET password_hash=$1 WHERE id=$2 RETURNING name, email",
        hashed, user_id,
    )
    if not row:
        raise HTTPException(404, "User not found")

    logger.info(f"[Admin] Password reset for: {row['email']}")
    return {"success": True, "message": f"Password reset for {row['name']}"}
