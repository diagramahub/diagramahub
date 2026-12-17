"""Chat benchmark v2: the AI chat on realistic conversations.

Runs the cases of chat_v2_cases.py (edits on medium and large diagrams, several
changes in one message, questions, creation, 3-turn conversations, broken Mermaid
diagrams to fix and the newer Mermaid types) and grades every turn:

- valid: renders (Kroki for PlantUML/D2/DBML; mermaid 12 parser for Mermaid, through
  the validator in MERMAID_VALIDATOR_URL),
- applied: the requested change is there (must / must_not / must_re),
- preserved: share of the original landmarks that survived (keep),
- mode: diagram vs text answer as expected; text answers carry no diagram code and
  mention the expected fact.

It runs the real ChatSessionService.stream_message (in-memory repositories, auto
fix on) plus the frontend's Mermaid auto-fix round (one extra turn when the parser
rejects the code), as the UI does. Input/output tokens are estimated (chars / 4).

Usage (inside the benchmark container, see README.md):
  SET=base|hard|all CASES=a,b CONCURRENCY=3 \
  python chat_v2.py <email> <label> provider:model [...]
Writes the JSON results to stdout; the summary goes to stderr.
"""

import asyncio
import contextvars
import json
import os
import re
import sys
import time
import unicodedata
import urllib.request
from types import SimpleNamespace

from beanie import init_beanie
from pymongo import AsyncMongoClient

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chat_v2_cases import CASES, HARD_CASES  # noqa: E402

from app.api.v1.ai_providers.repository import AIProviderRepository  # noqa: E402
from app.api.v1.ai_providers.schemas import UserAISettingsInDB  # noqa: E402
from app.api.v1.ai_providers.services import AIProviderService  # noqa: E402
from app.api.v1.chat_sessions.schemas import ChatPresetAction  # noqa: E402
from app.api.v1.chat_sessions.services import ChatSessionService  # noqa: E402
from app.api.v1.diagrams.syntax_validator import SyntaxValidator  # noqa: E402

MERMAID_URL = os.environ.get("MERMAID_VALIDATOR_URL", "")
HISTORY_WINDOW = 4


# --------------------------------------------------------------------------- #
#  Grading
# --------------------------------------------------------------------------- #


def norm(text: str) -> str:
    text = unicodedata.normalize("NFKD", text or "")
    return "".join(c for c in text if not unicodedata.combining(c)).lower()


def mermaid_error(code: str) -> str:
    request = urllib.request.Request(
        MERMAID_URL,
        data=json.dumps({"code": code}).encode(),
        headers={"content-type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=30) as response:  # noqa: S310 - local validator
        return json.loads(response.read())["error"]


async def render_error(kind: str, code: str) -> str:
    if kind == "mermaid":
        return await asyncio.to_thread(mermaid_error, code)
    result = await SyntaxValidator.kroki_verdict(kind, code)
    return "" if result.is_valid else (result.error_message or "invalid")


def code_checks(turn: dict, code: str) -> tuple[bool, float]:
    low = norm(code)
    applied = (
        all(norm(m) in low for m in turn.get("must", []))
        and not any(norm(m) in low for m in turn.get("must_not", []))
        and all(re.search(rx, code, re.IGNORECASE) for rx in turn.get("must_re", []))
    )
    keep = turn.get("keep", [])
    preserved = sum(norm(k) in low for k in keep) / len(keep) if keep else 1.0
    return applied, round(preserved, 3)


def leaks_code(message: str) -> bool:
    """A text answer leaks code when it carries a diagram block (quoting a line is fine)."""
    if "<<<" in message:
        return True
    blocks = re.findall(r"```[^\n]*\n(.*?)```", message, re.DOTALL)
    return any(len([line for line in b.split("\n") if line.strip()]) >= 3 for b in blocks)


async def grade(turn: dict, kind: str, result: dict, diagram: str) -> dict:
    checks: dict = {"mode_ok": result["mode"] == turn["mode"]}
    if turn["mode"] == "code":
        code = result.get("code") or ""
        if not code and result["mode"] == "text" and code_checks(turn, diagram) == (True, 1.0):
            # Nothing to change: an earlier turn already did it and the reply says so.
            checks.update(
                mode_ok=True,
                valid=True,
                applied=True,
                preserved=1.0,
                render_error="",
                already_done=True,
            )
        elif not code:
            checks.update(valid=False, applied=False, preserved=0.0, render_error="no code")
        else:
            error = await render_error(kind, code)
            applied, preserved = code_checks(turn, code)
            checks.update(
                valid=not error,
                applied=applied,
                preserved=preserved,
                render_error=error[:200],
            )
        checks["ok"] = bool(
            checks["mode_ok"]
            and checks["valid"]
            and checks["applied"]
            and checks["preserved"] == 1.0
        )
    else:
        message = result.get("message") or ""
        leak = bool(result.get("code")) or leaks_code(message)
        answers = turn.get("answer_any", [])
        answer_ok = not answers or any(norm(a) in norm(message) for a in answers)
        checks.update(no_code=not leak, answer_ok=answer_ok)
        checks["ok"] = bool(checks["mode_ok"] and not leak and answer_ok)
    return checks


# --------------------------------------------------------------------------- #
#  Current flow (the real chat service, in memory)
# --------------------------------------------------------------------------- #


class MemorySessions:
    def __init__(self, user_id):
        self.session = SimpleNamespace(
            id="s1",
            status="active",
            summary=None,
            title=None,
            user_id=user_id,
            diagram_id="d",
        )

    async def get_session_by_id(self, _sid):
        return self.session

    async def update_session_last_provider(self, *a, **k):
        return self.session

    async def update_session_summary(self, _sid, summary):
        self.session.summary = summary
        return self.session

    async def update_session_title(self, *a, **k):
        return self.session


class MemoryMessages:
    def __init__(self):
        self.items = []

    async def create_message(self, session_id, role, content, **extra):
        msg = SimpleNamespace(
            id=f"m{len(self.items)}",
            session_id=session_id,
            role=role,
            content=content,
            **extra,
        )
        self.items.append(msg)
        return msg

    async def get_recent_messages(self, _sid, limit=4):
        return self.items[-limit:]

    async def count_messages_by_session(self, _sid):
        return len(self.items)


CHARS = contextvars.ContextVar("chars", default=None)


def _count(kind: str, n: int) -> None:
    counter = CHARS.get()
    if counter is not None:
        counter[kind] += n


_original_create_client = ChatSessionService.__init__.__globals__["AIClientFactory"].create_client


def _counting_client(*args, **kwargs):
    """Wrap the chat's AI client to count the characters it sends and receives."""
    client = _original_create_client(*args, **kwargs)
    stream, complete = client.chat_with_context_stream, client.complete_chat

    async def counted_stream(
        messages,
        diagram_code,
        diagram_type,
        language="es",
        system_prompt=None,
        max_tokens=None,
    ):
        _count("in", len(system_prompt or "") + sum(len(m["content"]) for m in messages))
        async for chunk in stream(
            messages,
            diagram_code,
            diagram_type,
            language,
            system_prompt=system_prompt,
            max_tokens=max_tokens,
        ):
            _count("out", len(chunk))
            yield chunk

    async def counted_complete(system_prompt, history, language="es"):
        _count("in", len(system_prompt) + sum(len(m["content"]) for m in history))
        text = await complete(system_prompt, history, language)
        _count("out", len(text or ""))
        return text

    client.chat_with_context_stream, client.complete_chat = (
        counted_stream,
        counted_complete,
    )
    return client


ChatSessionService.__init__.__globals__["AIClientFactory"].create_client = staticmethod(
    _counting_client
)


async def _always_auto_fix(self, _user_id):
    return True


ChatSessionService._auto_fix_enabled = _always_auto_fix


def auto_fix_request(code: str, error: str) -> str:
    """The frontend's Mermaid auto-fix message (frontend/src/utils/mermaidCheck.ts)."""
    return (
        f"🔧 Corrección automática: el diagrama que generaste no se puede renderizar. Error: {error}\n\n"
        f"Código:\n```mermaid\n{code}\n```\n\nCorrige solo lo que causa el error y devuelve el diagrama completo."
    )


async def stream_once(
    service, messages, user_id, provider, model, kind, diagram, prompt, preset=None
):
    events = []
    async for raw in service.stream_message(
        session_id="s1",
        user_id=user_id,
        content=prompt,
        diagram_code=diagram,
        diagram_type=kind,
        provider=provider,
        model=model,
        language="es",
        preset_action=preset,
    ):
        for line in raw.splitlines():
            if line.startswith("data: "):
                events.append(json.loads(line[6:]))
    modes = [e["mode"] for e in events if e["type"] == "mode"]
    done = next((e for e in events if e["type"] == "done"), None)
    error = next((e for e in events if e["type"] == "error"), None)
    phases = [e for e in events if e["type"] == "phase"]
    if any("step" in e for e in phases):
        retries = sum(1 for e in phases if e.get("step") == "fixing")
    else:  # servers before the step ids: one "Validando sintaxis…" per corrective retry
        retries = sum(1 for e in phases if "intaxis" in e.get("phase", ""))
    if error or not done:
        return {
            "mode": "error",
            "code": None,
            "message": "",
            "requests": 1 + retries,
            "error": str(error)[:300],
        }
    code = done.get("improved_code")
    last = messages.items[-1]
    return {
        "mode": ("code" if code else (modes[-1] if modes and modes[-1] == "text" else "text")),
        "code": code,
        "message": getattr(last, "content", "") or "",
        "requests": 1 + retries,
    }


class CurrentConversation:
    def __init__(self, user_id, provider, model, ai_service):
        self.messages = MemoryMessages()
        self.service = ChatSessionService(MemorySessions(user_id), self.messages, ai_service)
        self.args = (user_id, provider, model)

    async def turn(self, kind, diagram, prompt, preset=None):
        user_id, provider, model = self.args
        counter = {"in": 0, "out": 0}
        CHARS.set(counter)
        started = time.time()
        preset_action = ChatPresetAction(preset) if preset else None
        result = await stream_once(
            self.service,
            self.messages,
            user_id,
            provider,
            model,
            kind,
            diagram,
            prompt,
            preset_action,
        )
        result["auto_fix"] = False
        if kind == "mermaid" and result.get("code"):
            error = await asyncio.to_thread(mermaid_error, result["code"])
            if error:
                # The UI sends this fix request on its own when mermaid rejects the code.
                fixed = await stream_once(
                    self.service,
                    self.messages,
                    user_id,
                    provider,
                    model,
                    kind,
                    diagram,
                    auto_fix_request(result["code"], error),
                    ChatPresetAction.FIX,
                )
                result["requests"] += fixed["requests"]
                result["auto_fix"] = True
                if fixed.get("code"):
                    result["code"] = fixed["code"]
                    result["message"] = fixed["message"]
        result["seconds"] = round(time.time() - started, 1)
        # ~4 characters per token (estimate: the clients don't report usage)
        result["input_tokens"] = round(counter["in"] / 4)
        result["output_tokens"] = round(counter["out"] / 4)
        result["tokens_estimated"] = True
        return result


# --------------------------------------------------------------------------- #
#  Agent flow
# --------------------------------------------------------------------------- #


# --------------------------------------------------------------------------- #
#  Runner
# --------------------------------------------------------------------------- #


async def run_case(case, flow, target, ctx, sem):
    provider, model = target
    async with sem:
        conversation = CurrentConversation(ctx["user_id"], provider, model, ctx["ai_service"])
        diagram = case["diagram"]
        turns = []
        for spec in case["turns"]:
            try:
                result = await conversation.turn(
                    case["type"], diagram, spec["prompt"], spec.get("preset")
                )
            except Exception as exc:  # noqa: BLE001
                result = {
                    "mode": "error",
                    "code": None,
                    "message": "",
                    "requests": 0,
                    "seconds": 0,
                    "error": str(exc)[:300],
                }
            checks = await grade(spec, case["type"], result, diagram)
            if result.get("code") and checks.get("valid"):
                diagram = result["code"]  # the user applies a diagram that renders
            turns.append({**result, "checks": checks})
        return {
            "case": case["name"],
            "category": case["category"],
            "type": case["type"],
            "flow": flow,
            "model": f"{provider}:{model}",
            "ok": all(t["checks"]["ok"] for t in turns),
            "turns": turns,
        }


CATEGORIES = []


def summarize(results: list[dict]) -> None:
    CATEGORIES[:] = list(dict.fromkeys(r["category"] for r in results))
    groups: dict = {}
    for r in results:
        groups.setdefault((r["model"], r["flow"]), []).append(r)
    head = (
        f"{'model':<26}{'flow':<11}{'cases ok':>10}"
        + "".join(f"{c[:6]:>8}" for c in CATEGORIES)
        + ""
        f"{'valid':>8}{'applied':>9}{'kept':>7}{'mode':>7}{'s/turn':>8}{'req/turn':>9}{'tok/turn':>9}"
    )
    print(head, file=sys.stderr)
    for (model, flow), rows in sorted(groups.items()):
        turns = [t for r in rows for t in r["turns"]]
        code_turns = [t for t in turns if "valid" in t["checks"]]

        def rate(category):
            sel = [r for r in rows if r["category"] == category]
            return f"{sum(r['ok'] for r in sel)}/{len(sel)}" if sel else "-"

        def pct(values):
            values = list(values)
            return f"{round(100 * sum(values) / len(values))}%" if values else "-"

        tokens = [
            t.get("input_tokens", 0) + t.get("output_tokens", 0)
            for t in turns
            if "input_tokens" in t
        ]
        print(
            f"{model:<26}{flow:<11}{sum(r['ok'] for r in rows):>5}/{len(rows):<4}"
            + "".join(f"{rate(c):>8}" for c in CATEGORIES)
            + f"{pct(t['checks']['valid'] for t in code_turns):>8}"
            f"{pct(t['checks']['applied'] for t in code_turns):>9}"
            f"{pct(t['checks']['preserved'] == 1.0 for t in code_turns):>7}"
            f"{pct(t['checks']['mode_ok'] for t in turns):>7}"
            f"{sum(t.get('seconds', 0) for t in turns) / len(turns):>8.1f}"
            f"{sum(t.get('requests', 0) for t in turns) / len(turns):>9.1f}"
            f"{(round(sum(tokens) / len(tokens)) if tokens else '-'):>9}",
            file=sys.stderr,
        )


async def main():
    email, label = sys.argv[1], sys.argv[2]
    targets = [tuple(t.split(":", 1)) for t in sys.argv[3:]]
    only = os.environ.get("CASES")  # optional comma-separated case names
    pool = {"base": CASES, "hard": HARD_CASES, "all": CASES + HARD_CASES}[
        os.environ.get("SET", "base")
    ]
    cases = [c for c in pool if not only or c["name"] in only.split(",")]

    db = AsyncMongoClient(os.environ["MONGO_URI"])[os.environ["DATABASE_NAME"]]
    await init_beanie(database=db, document_models=[UserAISettingsInDB])
    user_id = str((await db.users.find_one({"email": email}))["_id"])
    ai_service = AIProviderService(AIProviderRepository())
    ctx = {"user_id": user_id, "ai_service": ai_service}

    tasks = []
    for target in targets:
        sem = asyncio.Semaphore(int(os.environ.get("CONCURRENCY", "3")))
        for case in cases:
            tasks.append(run_case(case, "current", target, ctx, sem))
    results = await asyncio.gather(*tasks)
    summarize(results)
    print(json.dumps({"label": label, "results": results}, ensure_ascii=False))


if __name__ == "__main__":
    asyncio.run(main())
