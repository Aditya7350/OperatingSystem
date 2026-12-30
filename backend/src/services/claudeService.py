# ============================================================
# AI Agent Completion Service
# Unified provider (OpenAI / Anthropic with automatic fallback)
# ============================================================
import json

from src.config.db import fetch_one, fetch_all, execute
from src.config.logger import logger
from src.services.ai_provider import generate_text, generate_json


async def run_agent_completion(
    agent_id: str,
    user_message: str,
    task_id: str | None = None,
) -> dict:
    """
    Run a completion with a specific department agent.
    Loads the agent's system prompt, fetches conversation history,
    calls the configured AI provider, saves messages, and returns response.
    """
    agent = await fetch_one("SELECT * FROM agents WHERE id = $1", agent_id)
    if not agent:
        raise ValueError(f"Agent {agent_id} not found")

    await execute("UPDATE agents SET status = 'working' WHERE id = $1", agent_id)

    history_rows = await fetch_all(
        """SELECT role, content FROM messages
           WHERE agent_id = $1 ORDER BY created_at DESC LIMIT 20""",
        agent_id,
    )
    history = [{"role": r["role"], "content": r["content"]} for r in reversed(history_rows)]
    history.append({"role": "user", "content": user_message})

    await execute(
        """INSERT INTO messages (agent_id, task_id, role, content)
           VALUES ($1, $2, 'user', $3)""",
        agent_id, task_id, user_message,
    )

    try:
        res = await generate_text(
            system=agent["system_prompt"],
            messages=history,
            max_tokens=2048,
        )
        text = res["text"]
        usage = res["usage"]

        await execute(
            """INSERT INTO messages (agent_id, task_id, role, content, tokens)
               VALUES ($1, $2, 'assistant', $3, $4)""",
            agent_id, task_id, text, usage.get("output_tokens", 0),
        )

        await execute(
            """INSERT INTO activity_logs (agent_id, task_id, event_type, description, metadata)
               VALUES ($1, $2, 'agent_message', $3, $4)""",
            agent_id, task_id,
            f"{agent['name']} responded ({usage.get('output_tokens', 0)} tokens)",
            json.dumps({**usage, "provider": res["provider"], "model": res["model"]}),
        )

        await execute("UPDATE agents SET status = 'idle' WHERE id = $1", agent_id)
        logger.info(
            f"[AI:{res['provider']}] {agent.get('name', agent_id)} responded — "
            f"{usage.get('output_tokens', 0)} tokens"
        )
        return {"text": text, "usage": usage, "provider": res["provider"], "model": res["model"]}

    except Exception as e:
        await execute("UPDATE agents SET status = 'error' WHERE id = $1", agent_id)
        logger.error(f"[AI] Error for {agent.get('name', agent_id)}: {e}")
        raise


async def ceo_orchestrate(ceo_agent_id: str, goal: str) -> dict:
    """
    CEO agent breaks a high-level goal into department-specific tasks.
    Returns a structured plan with tasks assigned to agent roles.
    """
    ceo = await fetch_one("SELECT * FROM agents WHERE id = $1", ceo_agent_id)
    if not ceo:
        raise ValueError("CEO agent not found")

    agents = await fetch_all("SELECT name, role, description, capabilities FROM agents")
    agent_list = "\n".join(
        f"- {a['name']} (role: {a['role']}): {a['description']}"
        for a in agents
    )

    orchestration_prompt = f"""You are orchestrating a business goal. Break it into specific, actionable tasks and assign each to the most appropriate department agent.

Goal: "{goal}"

Available agents:
{agent_list}

Respond ONLY with valid JSON in this exact format (no markdown fences, no extra text):
{{
  "summary": "Brief 1-2 sentence executive plan",
  "tasks": [
    {{
      "agentRole": "hr|sales|finance|operations|marketing|developer|legal",
      "title": "Concise action-oriented task title",
      "description": "Detailed task instructions with clear deliverable",
      "priority": "low|normal|high|urgent"
    }}
  ]
}}

Rules:
- Only assign to roles that genuinely match the task
- Keep tasks specific and immediately executable
- Create 2-6 tasks depending on goal complexity
- Do NOT assign tasks to 'ceo'"""

    await execute("UPDATE agents SET status = 'working' WHERE id = $1", ceo_agent_id)

    try:
        plan = await generate_json(
            system=ceo["system_prompt"],
            user_prompt=orchestration_prompt,
            max_tokens=2048,
            fallback={"summary": goal, "tasks": []},
        )
        if "tasks" not in plan or not isinstance(plan["tasks"], list):
            plan["tasks"] = []
        if "summary" not in plan:
            plan["summary"] = goal

        await execute(
            """INSERT INTO messages (agent_id, role, content, tokens)
               VALUES ($1, 'assistant', $2, 0)""",
            ceo_agent_id, json.dumps(plan),
        )

        task_count = len(plan.get("tasks", []))
        await execute(
            """INSERT INTO activity_logs (agent_id, event_type, description, metadata)
               VALUES ($1, 'inter_agent_call', $2, $3)""",
            ceo_agent_id,
            f"CEO orchestrated goal into {task_count} tasks",
            json.dumps({"goal": goal, "task_count": task_count}),
        )

        await execute("UPDATE agents SET status = 'idle' WHERE id = $1", ceo_agent_id)
        logger.info(f"[CEO] Orchestrated '{goal}' → {task_count} tasks")
        return plan

    except Exception as e:
        await execute("UPDATE agents SET status = 'error' WHERE id = $1", ceo_agent_id)
        logger.error(f"[CEO] Orchestration failed: {e}")
        raise


async def execute_task_with_agent(task_id: str) -> dict:
    """Execute an approved task by running the assigned agent."""
    task = await fetch_one(
        """SELECT t.*, a.id AS agent_uuid, a.name AS agent_name
           FROM tasks t JOIN agents a ON t.agent_id = a.id
           WHERE t.id = $1""",
        task_id,
    )
    if not task:
        raise ValueError(f"Task {task_id} not found")

    prompt = f"""Execute this task:

Title: {task['title']}
Description: {task.get('description', 'No description provided')}
Priority: {task.get('priority', 'normal')}

Provide your complete output for this task. Be thorough and actionable."""

    await execute(
        "UPDATE tasks SET status = 'in_progress', started_at = NOW() WHERE id = $1",
        task_id,
    )

    try:
        result = await run_agent_completion(
            agent_id=str(task["agent_uuid"]),
            user_message=prompt,
            task_id=task_id,
        )

        await execute(
            """UPDATE tasks SET status = 'completed', result = $1, completed_at = NOW()
               WHERE id = $2""",
            result["text"], task_id,
        )

        await execute(
            """INSERT INTO activity_logs (agent_id, task_id, event_type, description)
               VALUES ($1, $2, 'task_completed', $3)""",
            task["agent_uuid"], task_id,
            f"Task completed successfully by {task['agent_name']}",
        )

        logger.info(f"[Task] {task['agent_name']} completed: {task['title']}")
        return result

    except Exception as e:
        await execute(
            """UPDATE tasks SET status = 'failed', error_message = $1 WHERE id = $2""",
            str(e), task_id,
        )
        logger.error(f"[Task] {task['agent_name']} failed: {task['title']} — {e}")
        raise
