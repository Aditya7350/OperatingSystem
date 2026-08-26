# ============================================================
# Claude Service — Full Implementation
# Anthropic Python SDK for agent completions & CEO orchestration
# ============================================================
import os
import json
import anthropic
from src.config.db import fetch_one, fetch_all, execute
from src.config.logger import logger

ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY")
MODEL = os.getenv("CLAUDE_MODEL", "claude-sonnet-4-6")

client = anthropic.AsyncAnthropic(api_key=ANTHROPIC_API_KEY)


async def run_agent_completion(
    agent_id: str,
    user_message: str,
    task_id: str | None = None,
) -> dict:
    """
    Run a completion with a specific department agent.
    Loads the agent's system prompt, fetches conversation history,
    calls Claude, saves the messages, and returns the response.
    """
    # Load agent
    agent = await fetch_one("SELECT * FROM agents WHERE id = $1", agent_id)
    if not agent:
        raise ValueError(f"Agent {agent_id} not found")

    # Update agent status
    await execute("UPDATE agents SET status = 'working' WHERE id = $1", agent_id)

    # Load recent conversation history (last 20 messages)
    history_rows = await fetch_all(
        """SELECT role, content FROM messages
           WHERE agent_id = $1 ORDER BY created_at DESC LIMIT 20""",
        agent_id,
    )
    # Reverse to chronological order
    history = [{"role": r["role"], "content": r["content"]} for r in reversed(history_rows)]

    # Add the new user message
    history.append({"role": "user", "content": user_message})

    # Save user message to DB
    await execute(
        """INSERT INTO messages (agent_id, task_id, role, content)
           VALUES ($1, $2, 'user', $3)""",
        agent_id, task_id, user_message,
    )

    try:
        # Call Claude
        response = await client.messages.create(
            model=MODEL,
            max_tokens=2048,
            system=agent["system_prompt"],
            messages=history,
        )

        # Extract text
        text = response.content[0].text if response.content else ""
        usage = {
            "input_tokens": response.usage.input_tokens,
            "output_tokens": response.usage.output_tokens,
        }

        # Save assistant message to DB
        await execute(
            """INSERT INTO messages (agent_id, task_id, role, content, tokens)
               VALUES ($1, $2, 'assistant', $3, $4)""",
            agent_id, task_id, text, usage.get("output_tokens", 0),
        )

        # Log activity
        await execute(
            """INSERT INTO activity_logs (agent_id, task_id, event_type, description, metadata)
               VALUES ($1, $2, 'agent_message', $3, $4)""",
            agent_id, task_id,
            f"{agent['name']} responded ({usage.get('output_tokens', 0)} tokens)",
            json.dumps(usage),
        )

        # Reset agent status
        await execute("UPDATE agents SET status = 'idle' WHERE id = $1", agent_id)

        logger.info(f"[Claude] {agent['name']} responded — {usage.get('output_tokens', 0)} tokens")
        return {"text": text, "usage": usage}

    except Exception as e:
        await execute("UPDATE agents SET status = 'error' WHERE id = $1", agent_id)
        logger.error(f"[Claude] Error for {agent.get('name', agent_id)}: {e}")
        raise


async def ceo_orchestrate(ceo_agent_id: str, goal: str) -> dict:
    """
    CEO agent breaks a high-level goal into department-specific tasks.
    Returns a structured plan with tasks assigned to agent roles.
    """
    # Load CEO agent
    ceo = await fetch_one("SELECT * FROM agents WHERE id = $1", ceo_agent_id)
    if not ceo:
        raise ValueError("CEO agent not found")

    # Load all available agents for context
    agents = await fetch_all("SELECT name, role, description, capabilities FROM agents")
    agent_list = "\n".join(
        f"- {a['name']} (role: {a['role']}): {a['description']}"
        for a in agents
    )

    orchestration_prompt = f"""You are orchestrating a business goal. Break it into specific, actionable tasks and assign each to the most appropriate department agent.

Available agents:
{agent_list}

The user's goal: "{goal}"

Respond ONLY with valid JSON in this exact format, no other text:
{{
  "summary": "Brief summary of the plan",
  "tasks": [
    {{
      "agentRole": "hr",
      "title": "Short task title",
      "description": "Detailed task description",
      "priority": "normal"
    }}
  ]
}}

Rules:
- Break the goal into 2-6 concrete tasks
- Each task must have a valid agentRole: ceo, hr, sales, finance, operations, marketing, developer, legal
- Priority: low, normal, high, or urgent
- Be specific and actionable in descriptions"""

    await execute("UPDATE agents SET status = 'working' WHERE id = $1", ceo_agent_id)

    try:
        response = await client.messages.create(
            model=MODEL,
            max_tokens=2048,
            system=ceo["system_prompt"],
            messages=[{"role": "user", "content": orchestration_prompt}],
        )

        text = response.content[0].text if response.content else "{}"

        # Parse JSON response — strip markdown fences if present
        clean = text.strip()
        if clean.startswith("```"):
            clean = clean.split("\n", 1)[-1]
        if clean.endswith("```"):
            clean = clean.rsplit("```", 1)[0]
        clean = clean.strip()

        try:
            plan = json.loads(clean)
        except json.JSONDecodeError:
            logger.warning(f"[CEO] Failed to parse plan JSON, returning raw text")
            plan = {"summary": goal, "tasks": [], "raw_response": text}

        # Save to messages
        await execute(
            """INSERT INTO messages (agent_id, role, content)
               VALUES ($1, 'user', $2)""",
            ceo_agent_id, f"[ORCHESTRATE] {goal}",
        )
        await execute(
            """INSERT INTO messages (agent_id, role, content, tokens)
               VALUES ($1, 'assistant', $2, $3)""",
            ceo_agent_id, text, response.usage.output_tokens,
        )

        # Log activity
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
    """
    Execute an approved task by running the assigned agent.
    Called after task approval.
    """
    task = await fetch_one(
        """SELECT t.*, a.id AS agent_uuid, a.name AS agent_name
           FROM tasks t JOIN agents a ON t.agent_id = a.id
           WHERE t.id = $1""",
        task_id,
    )
    if not task:
        raise ValueError(f"Task {task_id} not found")

    # Build the execution prompt
    prompt = f"""Execute this task:

Title: {task['title']}
Description: {task.get('description', 'No description provided')}
Priority: {task.get('priority', 'normal')}

Provide your complete output for this task. Be thorough and actionable."""

    # Update task status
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

        # Mark task completed
        await execute(
            """UPDATE tasks SET status = 'completed', result = $1, completed_at = NOW()
               WHERE id = $2""",
            result["text"], task_id,
        )

        # Log activity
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