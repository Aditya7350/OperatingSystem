# ============================================================
# Task Briefing Service — Claude generates rich briefings
# When an agent assigns a task to an employee, this creates the
# full "briefing document" the employee sees
# ============================================================
import json
from src.config.db import fetch_one, execute
from src.config.logger import logger
from src.services.ai_provider import generate_json, get_active_provider


async def generate_briefing(
    agent_id: str,
    assignment_id: str,
    task_title: str,
    task_description: str,
    priority: str,
    due_date: str | None,
    employee_name: str,
) -> dict:
    """
    Use the assigned agent's persona to generate a full briefing
    document for the human employee.
    """
    agent = await fetch_one("SELECT name, role, system_prompt FROM agents WHERE id = $1", agent_id)
    if not agent:
        raise ValueError(f"Agent {agent_id} not found")

    if get_active_provider() == "none":
        briefing_text = _fallback_briefing(agent["name"], task_title, task_description, priority)
        return await _save_briefing(assignment_id, agent_id, briefing_text, "", "", "")

    prompt = f"""You are {agent['name']}, and you're delegating this task to {employee_name} — a human team member.

Task title: {task_title}
Task description: {task_description or 'No description provided'}
Priority: {priority}
Deadline: {due_date or 'Flexible'}

Write a briefing document for {employee_name} in this exact JSON format (no other text, no markdown fences):

{{
  "briefing": "A clear, motivating briefing (3-5 sentences). Address them by name. Explain what needs to be done, why it matters to the business, and how to approach it.",
  "expected_output": "Specific deliverables they should produce (2-3 bullet-style sentences).",
  "deadline_reason": "One sentence explaining why this deadline matters.",
  "priority_reason": "One sentence explaining why this is {priority} priority."
}}

Be warm, direct, and specific. Give them just enough context to succeed. Do not include any references to being an AI."""

    try:
        data = await generate_json(
            system=agent["system_prompt"],
            user_prompt=prompt,
            max_tokens=1024,
            fallback={
                "briefing": _fallback_briefing(agent["name"], task_title, task_description, priority),
                "expected_output": "Complete the task as described.",
                "deadline_reason": f"This is {priority} priority.",
                "priority_reason": f"Marked as {priority}.",
            },
        )

        return await _save_briefing(
            assignment_id, agent_id,
            data.get("briefing", ""),
            data.get("expected_output", ""),
            data.get("deadline_reason", ""),
            data.get("priority_reason", ""),
        )

    except Exception as e:
        logger.error(f"[Briefing] AI generation failed: {e}")
        briefing_text = _fallback_briefing(agent["name"], task_title, task_description, priority)
        return await _save_briefing(assignment_id, agent_id, briefing_text, "", "", "")


async def _save_briefing(
    assignment_id: str,
    agent_id: str,
    briefing: str,
    expected_output: str,
    deadline_reason: str,
    priority_reason: str,
) -> dict:
    """Save the briefing to DB."""
    row = await fetch_one("""
        INSERT INTO task_briefings
            (assignment_id, agent_id, briefing, expected_output, deadline_reason, priority_reason)
        VALUES (%s, %s, %s, %s, %s, %s)
        ON CONFLICT (assignment_id) DO UPDATE SET
            briefing = %s,
            expected_output = %s,
            deadline_reason = %s,
            priority_reason = %s
        RETURNING *
    """, assignment_id, agent_id, briefing, expected_output, deadline_reason, priority_reason,
        briefing, expected_output, deadline_reason, priority_reason)
    return dict(row) if row else {}


def _fallback_briefing(agent_name: str, title: str, description: str, priority: str) -> str:
    """Simple template if Claude is unavailable."""
    return (
        f"Hi team,\n\n"
        f"Please handle: {title}\n\n"
        f"Details: {description}\n\n"
        f"Priority: {priority}\n\n"
        f"— {agent_name}"
    )