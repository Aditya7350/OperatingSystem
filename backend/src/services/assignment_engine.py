# ============================================================
# Assignment Engine — FIXED UUID casting
# ============================================================
from src.config.db import fetch_one, fetch_all, execute
from src.config.logger import logger


DEPARTMENT_SKILLS = {
    "hr":         ["hiring", "recruitment", "onboarding", "policy", "hr", "people"],
    "sales":      ["sales", "outreach", "crm", "negotiation", "cold_email"],
    "finance":    ["finance", "accounting", "budget", "excel", "numbers"],
    "operations": ["operations", "process", "vendor", "coordination", "logistics"],
    "marketing":  ["marketing", "content", "social_media", "design", "copywriting", "seo"],
    "developer":  ["coding", "development", "backend", "frontend", "devops", "database"],
    "legal":      ["legal", "contracts", "compliance", "review", "documentation"],
    "ceo":        ["strategy", "leadership", "planning", "management"],
}


async def find_best_employee_for_task(
    agent_role: str,
    task_priority: str = "normal",
    exclude_user_ids: list[str] | None = None,
) -> dict | None:
    """Score every available employee and return the best match."""
    exclude_ids = exclude_user_ids or []

    employees = await fetch_all("""
        SELECT
            u.id, u.name, u.email, u.department, u.avatar_color, u.phone,
            COALESCE(ps.current_score, 75.0) AS performance,
            COALESCE(ps.current_workload, 0) AS workload,
            COALESCE(ps.availability_status, 'available') AS availability,
            COALESCE(ps.avg_agent_rating, 75.0) AS agent_rating
        FROM users u
        LEFT JOIN performance_scores ps ON ps.user_id = u.id
        WHERE u.role = 'employee' AND u.is_active = TRUE
    """)

    if not employees:
        logger.warning("[Assignment] No active employees available")
        return None

    scored = []
    for emp in employees:
        emp_dict = dict(emp)
        emp_id = str(emp_dict["id"])
        if emp_id in exclude_ids:
            continue

        score = 0

        # 1. Department match
        emp_dept = (emp_dict.get("department") or "").lower()
        if emp_dept == agent_role:
            score += 40
        elif emp_dept in DEPARTMENT_SKILLS.get(agent_role, []):
            score += 30
        elif emp_dept in ["general", "management", ""]:
            score += 15

        # 2. Skill proficiency — FIXED: cast to UUID
        skills = await fetch_all(
            "SELECT skill, proficiency FROM employee_skills WHERE user_id = $1::uuid",
            emp_id,
        )
        skill_score = 0
        target_skills = DEPARTMENT_SKILLS.get(agent_role, [])
        for s in skills:
            if s["skill"] in target_skills:
                skill_score += s["proficiency"] * 2
        score += min(skill_score, 20)

        # 3. Performance score
        perf = float(emp_dict.get("performance", 75))
        score += perf / 4

        # 4. Workload penalty
        workload = int(emp_dict.get("workload", 0))
        score -= min(workload * 5, 25)

        # 5. Availability
        avail = emp_dict.get("availability", "available")
        if avail == "on_leave":
            score -= 100
        elif avail == "busy":
            score -= 15
        elif avail == "offline":
            score -= 10

        # 6. Priority adjustment
        if task_priority in ["high", "urgent"]:
            score += (perf - 75) / 5

        scored.append({
            "user_id": emp_id,
            "name": emp_dict["name"],
            "email": emp_dict.get("email"),
            "phone": emp_dict.get("phone"),
            "department": emp_dict.get("department"),
            "avatar_color": emp_dict.get("avatar_color"),
            "performance": round(perf, 1),
            "workload": workload,
            "availability": avail,
            "match_score": round(score, 1),
        })

    scored.sort(key=lambda x: x["match_score"], reverse=True)

    if not scored or scored[0]["match_score"] < 20:
        logger.warning(f"[Assignment] No suitable employee for {agent_role}")
        return None

    best = scored[0]
    logger.info(
        f"[Assignment] {agent_role} → {best['name']} "
        f"(score: {best['match_score']}, workload: {best['workload']}, perf: {best['performance']})"
    )
    return best


async def get_backup_employees(agent_role: str, primary_user_id: str, count: int = 2) -> list[dict]:
    result = []
    excluded = [primary_user_id]
    for _ in range(count):
        emp = await find_best_employee_for_task(
            agent_role=agent_role,
            exclude_user_ids=excluded,
        )
        if emp:
            result.append(emp)
            excluded.append(emp["user_id"])
        else:
            break
    return result


async def update_employee_workload(user_id: str, delta: int = 1):
    """Increment or decrement employee's workload counter."""
    from src.config.db import execute
    # FIXED: cast UUID
    await execute("""
        INSERT INTO performance_scores (user_id, current_workload)
        VALUES ($1::uuid, $2)
        ON CONFLICT (user_id) DO UPDATE
        SET current_workload = GREATEST(0, performance_scores.current_workload + $3),
            updated_at = NOW()
    """, user_id, max(0, delta), delta)


async def recalculate_performance_score(user_id: str):
    """Recalculate a user's performance score based on recent history."""
    from src.config.db import execute

    stats = await fetch_one("""
        SELECT
            COUNT(*) FILTER (WHERE status = 'completed') AS completed,
            COUNT(*) FILTER (WHERE status = 'completed' AND completed_at <= due_date::timestamp + INTERVAL '1 day') AS on_time,
            COUNT(*) FILTER (WHERE status = 'completed' AND completed_at > due_date::timestamp + INTERVAL '1 day') AS late,
            COUNT(*) FILTER (WHERE status = 'pending' OR status = 'in_progress') AS pending
        FROM assignments
        WHERE assigned_to = $1::uuid AND created_at >= NOW() - INTERVAL '30 days'
    """, user_id)

    if not stats:
        return

    completed = stats["completed"] or 0
    on_time = stats["on_time"] or 0
    late = stats["late"] or 0
    pending = stats["pending"] or 0

    rating = await fetch_one("""
        SELECT AVG(ar.score) AS avg_rating
        FROM agent_reviews ar
        JOIN assignments a ON a.id = ar.assignment_id
        WHERE a.assigned_to = $1::uuid AND ar.created_at >= NOW() - INTERVAL '30 days'
    """, user_id)

    avg_agent_rating = float(rating["avg_rating"]) if rating and rating["avg_rating"] else 75.0

    if completed + late > 0:
        on_time_rate = on_time / (completed + late) * 100
    else:
        on_time_rate = 75

    completion_score = min(100, completed * 5)
    new_score = (
        (completion_score * 0.50) +
        (avg_agent_rating * 0.30) +
        (on_time_rate * 0.20)
    )
    new_score = round(new_score, 1)

    await execute("""
        INSERT INTO performance_scores
            (user_id, current_score, tasks_completed, tasks_on_time, tasks_late, avg_agent_rating, current_workload)
        VALUES ($1, $2, $3, $4, $5, $6, $7,'pending')
        ON CONFLICT (user_id) DO UPDATE
        SET current_score = $2,
            tasks_completed = $3,
            tasks_on_time = $4,
            tasks_late = $5,
            avg_agent_rating = $6,
            current_workload = $7,
            updated_at = NOW()
    """, user_id, new_score, completed, on_time, late, avg_agent_rating, pending)

    logger.info(f"[Performance] User {user_id} score updated to {new_score}")