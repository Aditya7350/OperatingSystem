import os
import random
import jwt
import bcrypt
from datetime import datetime, timedelta, timezone
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from src.config.db import fetch_one
from src.config.logger import logger

security = HTTPBearer(auto_error=False)

SECRET = os.getenv("JWT_SECRET", "change_this_secret")


def generate_token(user_id: str) -> str:
    """Generate JWT — mirrors generateToken(userId)."""
    payload = {
        "userId": str(user_id),
        "exp": datetime.now(timezone.utc) + timedelta(days=7),
    }
    return jwt.encode(payload, SECRET, algorithm="HS256")


def hash_password(password: str) -> str:
    """Hash password with bcrypt (salt rounds = 10)."""
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt(10)).decode()


def verify_password(password: str, hashed: str) -> bool:
    """Compare password against bcrypt hash."""
    return bcrypt.checkpw(password.encode(), hashed.encode())


async def require_auth(
    credentials: HTTPAuthorizationCredentials = Depends(security),
) -> dict:
    """
    Replaces requireAuth middleware.
    Loads fresh user from DB on every request — same as Node version.
    """
    if not credentials:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "No token provided")

    token = credentials.credentials
    try:
        decoded = jwt.decode(token, SECRET, algorithms=["HS256"])
    except jwt.ExpiredSignatureError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token")
    except jwt.InvalidTokenError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token")

    # Load fresh user from DB — same query as Node version
    row = await fetch_one(
        "SELECT id, name, email, role, department, position, avatar_color, is_active, phone "
        "FROM users WHERE id = $1",
        decoded["userId"],
    )
    if not row or not row["is_active"]:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "User not found or inactive")

    return dict(row)


async def require_admin(
    user: dict = Depends(require_auth),
) -> dict:
    """Replaces requireAdmin — ensures admin role."""
    if user.get("role") != "admin":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Admin access required")
    return user


# ── Utility ───────────────────────────────────────────────────
AVATAR_COLORS = [
    "#2563EB", "#0D9488", "#D97706", "#DB2777",
    "#16A34A", "#DC2626", "#6D28D9",
]

def random_avatar_color() -> str:
    return random.choice(AVATAR_COLORS)
