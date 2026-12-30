# ============================================================
# Auth Routes — migrated from routes/auth.js (the route file)
# POST /api/auth/login
# POST /api/auth/register  (admin only)
# GET  /api/auth/me
# ============================================================
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel, EmailStr
from src.config.db import fetch_one, fetch_all, execute
from src.config.logger import logger
from src.middleware.auth import (
    generate_token, hash_password, verify_password,
    require_auth, require_admin, random_avatar_color,
)

router = APIRouter()


# ── Request models ────────────────────────────────────────────
class LoginRequest(BaseModel):
    email: str
    password: str

class RegisterRequest(BaseModel):
    name: str
    email: str
    password: str
    department: str | None = None
    position: str | None = None
    role: str = "employee"


# POST /api/auth/login
@router.post("/login")
async def login(body: LoginRequest):
    email = body.email.lower().strip()

    row = await fetch_one(
        "SELECT * FROM users WHERE email = $1 AND is_active = TRUE",
        email,
    )
    if not row:
        raise HTTPException(401, "Invalid credentials")

    if not verify_password(body.password, row["password_hash"]):
        raise HTTPException(401, "Invalid credentials")

    # Update last login
    await execute("UPDATE users SET last_login = NOW() WHERE id = $1", row["id"])

    token = generate_token(row["id"])
    return {
        "token": token,
        "user": {
            "id": row["id"],
            "name": row["name"],
            "email": row["email"],
            "role": row["role"],
            "department": row["department"],
            "position": row["position"],
            "avatar_color": row["avatar_color"],
        },
    }


# POST /api/auth/register  (admin creates employees)
@router.post("/register", status_code=201)
async def register(body: RegisterRequest, user: dict = Depends(require_admin)):
    email = body.email.lower().strip()

    exists = await fetch_one("SELECT id FROM users WHERE email = $1", email)
    if exists:
        raise HTTPException(409, "Email already registered")

    hashed = hash_password(body.password)
    color = random_avatar_color()

    row = await fetch_one(
        """INSERT INTO users (name, email, password_hash, role, department, position, avatar_color)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING id, name, email, role, department, position, avatar_color""",
        body.name, email, hashed, body.role, body.department, body.position, color,
    )
    return dict(row)


# GET /api/auth/me
@router.get("/me")
async def get_me(user: dict = Depends(require_auth)):
    return user
