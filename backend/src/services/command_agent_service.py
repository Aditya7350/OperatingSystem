# ============================================================
# Grok-Style Organization Command Agent (Tool-Calling Brain)
# Executes real actions across Team, Tasks, Inbox, Leads & Reports
# ============================================================
import json
from datetime import date, timedelta
from typing import Any

from src.config.db import fetch_all, fetch_one, execute
from src.config.logger import logger
from src.services.ai_provider import generate_json, generate_text, get_active_provider
from src.services.socket_manager import manager
from src.services.emailService import send_task_assignment_email
from src.services.inbox_service import sync_inbox, inbox_summary
from src.services.acquisition_service import (
    acquisition_summary,
    run_lead_finder,
    run_lead_checker,
    run_dm_writer,
)
from src.services.executive_report_service import collect_org_snapshot, generate_executive_report


TOOLS_SPEC = """Available tools (pick 0 to 3 that directly answer or execute the admin's command):
1. "get_org_status" — Check live team attendance, active/overdue tasks, leave requests, work logs. args: {}
2. "sync_and_triage_inbox" — Pull latest emails over IMAP and AI-triage them. args: {"limit": 15}
3. "get_inbox_summary" — Summarize already synced emails, urgent messages, and lead replies. args: {}
4. "find_leads" — Discover B2B leads via LinkedIn/Apify. args: {"query": "...", "locations": ["India"], "limit": 20}
5. "qualify_leads" — Score & qualify all new leads. args: {"limit": 50}
6. "draft_outreach" — Generate personalized outreach drafts for qualified leads into the approval queue. args: {"min_score": 60, "limit": 25}
7. "get_acquisition_status" — Get live lead pipeline counts, drafts waiting approval, and calls. args: {}
8. "assign_task" — Assign a task directly to an employee by name + email notification. args: {"employee_name": "...", "title": "...", "description": "...", "priority": "normal|high|urgent|low", "due_days": 2}
9. "generate_daily_report" — Create a full daily executive report across team + tasks + inbox + leads. args: {"send_email": true|false}
10. "orchestrate_goal" — Break a high-level business goal into department tasks using the CEO planner. args: {"goal": "..."}"""


async def _execute_tool(name: str, args: dict[str, Any], admin: dict) -> dict[str, Any]:
    if name == "get_org_status":
        snap = await collect_org_snapshot()
        return {"tool": name, "ok": True, "result": snap}

    if name == "sync_and_triage_inbox":
        limit = max(1, min(int(args.get("limit") or 15), 50))
        res = await sync_inbox(limit=limit)
        summary = await inbox_summary()
        return {"tool": name, "ok": True, "result": {"sync": res, "summary": summary}}

    if name == "get_inbox_summary":
        summary = await inbox_summary()
        urgent = await fetch_all(
            """SELECT from_name, from_email, subject, category, priority, ai_summary, status
               FROM inbox_emails WHERE status != 'archived'
               ORDER BY received_at DESC LIMIT 8"""
        )
        return {"tool": name, "ok": True, "result": {"summary": summary, "recent": [dict(r) for r in urgent]}}

    if name == "find_leads":
        query = str(args.get("query") or "Founder OR CEO OR Owner")
        locations = args.get("locations") or ["India"]
        if isinstance(locations, str):
            locations = [locations]
        limit = max(1, min(int(args.get("limit") or 20), 50))
        res = await run_lead_finder(limit=limit, search_query=query, locations=locations)
        return {"tool": name, "ok": True, "result": res}

    if name == "qualify_leads":
        limit = max(1, min(int(args.get("limit") or 50), 100))
        res = await run_lead_checker(limit=limit)
        return {"tool": name, "ok": True, "result": res}

    if name == "draft_outreach":
        min_score = int(args.get("min_score") or 60)
        limit = max(1, min(int(args.get("limit") or 25), 50))
        res = await run_dm_writer(min_score=min_score, limit=limit)
        return {"tool": name, "ok": True, "result": res}

    if name == "get_acquisition_status":
        res = await acquisition_summary(source="live")
        return {"tool": name, "ok": True, "result": res}

    if name == "assign_task":
        emp_name = str(args.get("employee_name") or "").strip()
        title = str(args.get("title") or "").strip()
        if not emp_name or not title:
            return {"tool": name, "ok": False, "error": "Missing employee_name or title"}
        emp = await fetch_one(
            "SELECT id, name, email FROM users WHERE role='employee' AND is_active=TRUE AND name ILIKE $1 LIMIT 1",
            f"%{emp_name}%",
        )
        if not emp:
            return {"tool": name, "ok": False, "error": f"No active employee found matching '{emp_name}'"}
        ceo = await fetch_one("SELECT id FROM agents WHERE role = 'ceo' LIMIT 1")
        priority = str(args.get("priority") or "normal").lower()
        if priority not in ("low", "normal", "high", "urgent"):
            priority = "normal"
        due = (date.today() + timedelta(days=max(0, int(args.get("due_days") or 2)))).isoformat()
        desc = str(args.get("description") or title)
        task_row = await fetch_one(
            """INSERT INTO tasks (agent_id, title, description, status, priority)
               VALUES ($1, $2, $3, 'in_progress', $4) RETURNING id""",
            ceo["id"], title, desc, priority,
        )
        assign = await fetch_one(
            """INSERT INTO assignments (task_id, assigned_to, assigned_by, title, description, due_date, priority)
               VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *""",
            task_row["id"], emp["id"], admin["id"], title, desc, due, priority,
        )
        await manager.emit_to_user(str(emp["id"]), "assignment:new", dict(assign))
        emailed = False
        if emp.get("email"):
            emailed = await send_task_assignment_email(
                to_email=emp["email"],
                employee_name=emp["name"],
                task_title=title,
                priority=priority,
                due_date=due,
                description=desc,
                assigned_by_name=admin.get("name", "Daymark AI"),
                assignment_id=str(assign["id"]),
            )
        return {
            "tool": name,
            "ok": True,
            "result": {"assigned_to": emp["name"], "title": title, "due_date": due, "priority": priority, "emailed": emailed},
        }

    if name == "generate_daily_report":
        send_email = bool(args.get("send_email", False))
        report = await generate_executive_report(period="manual", send_email=send_email)
        return {
            "tool": name,
            "ok": True,
            "result": {"report_id": str(report["id"]), "title": report["title"], "emailed_to": report.get("emailed_to"), "summary": report["executive_summary"]},
        }

    if name == "orchestrate_goal":
        goal = str(args.get("goal") or "").strip()
        if not goal:
            return {"tool": name, "ok": False, "error": "Missing goal"}
        from src.services.claudeService import ceo_orchestrate
        ceo = await fetch_one("SELECT id FROM agents WHERE role = 'ceo' LIMIT 1")
        plan = await ceo_orchestrate(str(ceo["id"]), goal)
        return {"tool": name, "ok": True, "result": plan}

    return {"tool": name, "ok": False, "error": f"Unknown tool '{name}'"}


async def run_command_agent(command: str, admin: dict) -> dict[str, Any]:
    """Plan, execute real tools, and return an executive response."""
    command = command.strip()
    if not command:
        raise ValueError("Command cannot be empty")

    if get_active_provider() == "none":
        snap = await collect_org_snapshot()
        return {
            "command": command,
            "response": "AI provider is not configured. Here is your live snapshot instead.",
            "tools_used": [{"tool": "get_org_status", "ok": True}],
            "data": snap,
        }

    # 1. Plan tool calls
    employees = await fetch_all(
        "SELECT name, department, position FROM users WHERE role='employee' AND is_active=TRUE ORDER BY name LIMIT 30"
    )
    emp_names = ", ".join(f"{e['name']} ({e.get('department') or 'General'})" for e in employees)

    planner_prompt = f"""Admin command: "{command}"
Active employees: {emp_names or 'None'}

{TOOLS_SPEC}

Decide which tools to call to completely fulfill this command. Respond ONLY with JSON:
{{
  "tools": [
    {{"name": "tool_name", "args": {{}}}}
  ],
  "reasoning": "1 short line"
}}"""

    plan = await generate_json(
        system="You are Daymark Command Agent — an autonomous enterprise operations bot (like Grok for org management). Choose precise tools. JSON only.",
        user_prompt=planner_prompt,
        max_tokens=400,
        fallback={"tools": [{"name": "get_org_status", "args": {}}]},
    )

    planned_tools = plan.get("tools") or []
    if not isinstance(planned_tools, list):
        planned_tools = []
    planned_tools = planned_tools[:3]

    # 2. Execute each tool safely
    tool_results = []
    for t in planned_tools:
        t_name = str(t.get("name") or "")
        t_args = t.get("args") or {}
        try:
            out = await _execute_tool(t_name, t_args if isinstance(t_args, dict) else {}, admin)
            tool_results.append(out)
        except Exception as exc:
            logger.error(f"[CommandAgent] Tool '{t_name}' failed: {exc}")
            tool_results.append({"tool": t_name, "ok": False, "error": str(exc)})

    # 3. Synthesize crisp executive answer
    synth = await generate_text(
        system=(
            "You are Daymark AI — an executive Chief-of-Staff bot for an organization. "
            "Summarize what you just checked or executed using ONLY the factual tool results provided. "
            "Format cleanly with short headings or bullets. Be direct, classy, and actionable. "
            "If an integration isn't configured or a step failed, state it clearly with the exact next step."
        ),
        messages=[{
            "role": "user",
            "content": f"Admin asked: \"{command}\"\n\nTool results:\n{json.dumps(tool_results, default=str)[:7000]}",
        }],
        max_tokens=800,
    )
    answer = synth["text"].strip()

    tools_summary = [
        {"tool": r["tool"], "ok": r.get("ok", False), "error": r.get("error")}
        for r in tool_results
    ]

    log_row = await fetch_one(
        """INSERT INTO agent_command_logs (user_id, command, response, tools_used, status)
           VALUES ($1, $2, $3, $4::jsonb, $5)
           RETURNING id, created_at""",
        admin["id"], command, answer, json.dumps(tools_summary),
        "completed" if all(r.get("ok", False) for r in tool_results) else "partial",
    )

    return {
        "id": str(log_row["id"]) if log_row else None,
        "command": command,
        "response": answer,
        "tools_used": tools_summary,
        "created_at": log_row["created_at"].isoformat() if log_row else None,
    }
