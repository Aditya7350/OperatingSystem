# ============================================================
# Agent Review Service — AI agent reviews employee's submitted work
# Called when employee marks task as "submitted"
# ============================================================
import json
import os
import anthropic
from src.config.db import fetch_one
from config.logger import logger
from services.assignment_engine import recalculate_performance_score

ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY")
MODEL = os.getenv("CLAUDE_MODEL", "claude-sonnet-4-6")

client = anthropic.AsyncAnthropic(api_key=ANTHROPIC_API_KEY) if ANTHROPIC_API_KEY else None


async def review_submitted_work(
    assignment_id: str,
    submitted_content: str,
) -> dict:
    """
    The agent that assigned this task reviews the employee's submission.
    Returns a verdict (approved/needs_revision/escalate) with feedback.
    """
    # Load assignment + briefing + agent context
    assignment = await fetch_one("""
        SELECT a.*, u.name AS employee_name,
               tb.briefing, tb.expected_output,
               ag.id AS agent_id, ag.name AS agent_name, ag.system_prompt
        FROM assignments a
        JOIN users u ON a.assigned_to = u.id
        LEFT JOIN task_briefings tb ON tb.assignment_id = a.id
        LEFT JOIN agents ag ON ag.id = tb.agent_id
        WHERE a.id = %s
    """, assignment_id)

    if not assignment:
        raise ValueError(f"Assignment {assignment_id} not found")

    agent_id = assignment.get("agent_id")
    if not agent_id:
        # No agent = admin-created task, no auto review
        return {"verdict": "pending_admin", "message": "Waiting for admin review"}

    if not client:
        return await _save_review(
            assignment_id, str(agent_id),
            score=75, verdict="approved",
            feedback="Auto-approved (AI review unavailable).",
            strengths="", improvements="",
        )

    briefing = assignment.get("briefing") or assignment.get("description") or ""
    expected = assignment.get("expected_output") or "Complete the task as briefed."

    prompt = f"""You assigned this task to {assignment['employee_name']}. They have now submitted their work. Review it.

Task: {assignment['title']}
Original briefing: {briefing}
Expected output: {expected}

Employee's submission:
---
{submitted_content}
---

Evaluate their work and respond ONLY with JSON in this exact format:

{{
  "score": <integer 0-100>,
  "verdict": "approved" | "needs_revision" | "escalate",
  "feedback": "Direct, constructive feedback (2-4 sentences).",
  "strengths": "What they did well (1-2 sentences).",
  "improvements": "What could be better (1-2 sentences, or empty if approved).",
  "revision_notes": "Specific changes needed (empty if approved)."
}}

Scoring guide:
- 90-100: Excellent, exceeds expectations → approved
- 75-89: Good, meets expectations → approved
- 60-74: Partially meets expectations → needs_revision
- Below 60: Major gaps → escalate to admin

Be fair and specific. Reference concrete parts of their submission."""

    try:
        response = await client.messages.create(
            model=MODEL,
            max_tokens=1024,
            system=assignment["system_prompt"] or "You are a helpful AI department head.",
            messages=[{"role": "user", "content": prompt}],
        )
        text = response.content[0].text if response.content else "{}"

        clean = text.strip()
        if clean.startswith("```"):
            clean = clean.split("\n", 1)[-1]
        if clean.endswith("```"):
            clean = clean.rsplit("```", 1)[0]
        clean = clean.strip()

        try:
            data = json.loads(clean)
        except json.JSONDecodeError:
            logger.warning("[Review] JSON parse failed")
            data = {"score": 75, "verdict": "approved", "feedback": text[:500],
                    "strengths": "", "improvements": "", "revision_notes": ""}

        result = await _save_review(
            assignment_id, str(agent_id),
            score=int(data.get("score", 75)),
            verdict=data.get("verdict", "approved"),
            feedback=data.get("feedback", ""),
            strengths=data.get("strengths", ""),
            improvements=data.get("improvements", ""),
            revision_notes=data.get("revision_notes", ""),
        )

        # Update employee's performance score
        await recalculate_performance_score(str(assignment["assigned_to"]))

        return result

    except Exception as e:
        logger.error(f"[Review] Claude failed: {e}")
        return await _save_review(
            assignment_id, str(agent_id),
            score=75, verdict="approved",
            feedback="Auto-approved due to review error.",
            strengths="", improvements="",
        )


async def _save_review(
    assignment_id: str,
    agent_id: str,
    score: int,
    verdict: str,
    feedback: str,
    strengths: str = "",
    improvements: str = "",
    revision_notes: str = "",
) -> dict:
    """Save review to DB."""
    row = await fetch_one("""
        INSERT INTO agent_reviews
            (assignment_id, agent_id, score, verdict, feedback, strengths, improvements, revision_notes)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
        RETURNING *
    """, assignment_id, agent_id, score, verdict, feedback, strengths, improvements, revision_notes)

    logger.info(f"[Review] Assignment {assignment_id}: {verdict} (score: {score})")
    return dict(row) if row else {}