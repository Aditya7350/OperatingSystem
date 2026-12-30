# ============================================================
# Users Routes — migrated from routes/users.js
# GET    /api/users
# GET    /api/users/{id}
# PUT    /api/users/{id}
# DELETE /api/users/{id}
# ============================================================
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from src.config.db import fetch_one, fetch_all, execute
from src.middleware.auth import require_auth, require_admin, hash_password

router = APIRouter()


class UpdateUserRequest(BaseModel):
    name: str | None = None
    email: str | None = None
    department: str | None = None
    position: str | None = None
    role: str | None = None
    is_active: bool | None = None
    password: str | None = None


# GET /api/users
@router.get("/")
async def list_users(admin: dict = Depends(require_admin)):
    rows = await fetch_all(
        """SELECT u.id, u.name, u.email, u.role, u.department, u.position, u.avatar_color,
                  u.is_active, u.last_login, u.created_at,
                  COUNT(a.id) FILTER (WHERE a.status = 'pending')   AS pending_tasks,
                  COUNT(a.id) FILTER (WHERE a.status = 'completed') AS completed_tasks
           FROM users u
           LEFT JOIN assignments a ON a.assigned_to = u.id
           GROUP BY u.id ORDER BY u.created_at"""
    )
    return [dict(r) for r in rows]


# GET /api/users/{user_id}
@router.get("/{user_id}")
async def get_user(user_id: str, user: dict = Depends(require_auth)):
    # Employees can only see themselves
    if user["role"] != "admin" and user["id"] != user_id:
        raise HTTPException(403, "Forbidden")

    row = await fetch_one(
        "SELECT id, name, email, role, department, position, avatar_color, is_active, last_login FROM users WHERE id = $1",
        user_id,
    )
    if not row:
        raise HTTPException(404, "User not found")
    return dict(row)


# PUT /api/users/{user_id}
@router.put("/{user_id}")
async def update_user(user_id: str, body: UpdateUserRequest, admin: dict = Depends(require_admin)):
    sets = []
    vals = []

    if body.name is not None:
        vals.append(body.name)
        sets.append(f"name = ${len(vals)}")
    if body.email is not None:
        vals.append(body.email)
        sets.append(f"email = ${len(vals)}")
    if body.department is not None:
        vals.append(body.department)
        sets.append(f"department = ${len(vals)}")
    if body.position is not None:
        vals.append(body.position)
        sets.append(f"position = ${len(vals)}")
    if body.role is not None:
        vals.append(body.role)
        sets.append(f"role = ${len(vals)}")
    if body.is_active is not None:
        vals.append(body.is_active)
        sets.append(f"is_active = ${len(vals)}")
    if body.password:
        vals.append(hash_password(body.password))
        sets.append(f"password_hash = ${len(vals)}")

    if not sets:
        raise HTTPException(400, "Nothing to update")

    vals.append(user_id)
    sql = f"""UPDATE users SET {', '.join(sets)}, updated_at = NOW()
              WHERE id = ${len(vals)}
              RETURNING id, name, email, role, department, position, is_active"""

    row = await fetch_one(sql, *vals)
    return dict(row)


# DELETE /api/users/{user_id}  (soft delete)
@router.delete("/{user_id}")
async def deactivate_user(user_id: str, admin: dict = Depends(require_admin)):
    await execute("UPDATE users SET is_active = FALSE WHERE id = $1", user_id)
    return {"deactivated": True}
