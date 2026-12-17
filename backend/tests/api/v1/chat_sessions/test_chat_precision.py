"""Chat precision: stream idle timeout, render checks, corrective requests, history."""

import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from app.api.v1.ai_providers.clients.base import iterate_with_idle_timeout
from app.api.v1.chat_sessions.schemas import ImprovementStatus, MessageRole
from app.api.v1.chat_sessions.services import ChatSessionService
from app.api.v1.chat_sessions.sse_events import phase_event
from app.api.v1.diagrams.syntax_validator import SyntaxValidator, ValidationResult


async def _slow_then_fast(first_delay: float):
    await asyncio.sleep(first_delay)
    yield "a"
    yield "b"


async def _collect(stream):
    return [item async for item in stream]


@pytest.mark.asyncio
async def test_a_slow_first_token_inside_the_idle_window_is_kept():
    # The old check discarded the first token after a long reasoning phase.
    items = await _collect(iterate_with_idle_timeout(_slow_then_fast(0.05), "P", timeout=1))
    assert items == ["a", "b"]


@pytest.mark.asyncio
async def test_a_stream_that_sends_nothing_times_out():
    with pytest.raises(ValueError, match="no data received"):
        await _collect(iterate_with_idle_timeout(_slow_then_fast(0.5), "P", timeout=0.05))


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "kind,renderer", [("plantuml", "plantuml"), ("uml", "plantuml"), ("dbml", "dbml")]
)
async def test_render_check_sends_plantuml_and_dbml_to_kroki(kind, renderer):
    verdict = ValidationResult(is_valid=False, error_message="boom", error_line=None)
    with patch.object(SyntaxValidator, "kroki_verdict", AsyncMock(return_value=verdict)) as kroki:
        result = await SyntaxValidator.render_check("code", kind)
    kroki.assert_awaited_once_with(renderer, "code")
    assert result is verdict


@pytest.mark.asyncio
async def test_render_check_keeps_the_structural_check_for_mermaid():
    with patch.object(SyntaxValidator, "kroki_verdict", AsyncMock()) as kroki:
        result = await SyntaxValidator.render_check("flowchart TD\n  A --> B", "mermaid")
    kroki.assert_not_awaited()
    assert result.is_valid


@pytest.mark.asyncio
async def test_render_check_rejects_empty_dbml_without_calling_kroki():
    with patch.object(SyntaxValidator, "kroki_verdict", AsyncMock()) as kroki:
        result = await SyntaxValidator.render_check("  ", "dbml")
    kroki.assert_not_awaited()
    assert not result.is_valid


def test_retry_message_quotes_the_failing_lines():
    code = "\n".join(f"line {i}" for i in range(1, 11))
    validation = ValidationResult(
        is_valid=False, error_message="Parse error on line 6", error_line=None
    )
    message = ChatSessionService._retry_message(code, validation, "es")
    assert "Parse error on line 6" in message
    assert ">   6 | line 6" in message
    assert "    4 | line 4" in message and "    8 | line 8" in message
    assert "line 9" not in message
    assert "Corrige solo lo que causa el error" in message


def test_retry_message_without_a_line_still_asks_for_a_minimal_fix():
    validation = ValidationResult(is_valid=False, error_message="unknown shape", error_line=None)
    message = ChatSessionService._retry_message("a -> b", validation, "en")
    assert "unknown shape" in message and "Lines" not in message
    assert "Fix only what causes the error" in message


def _msg(role, content, code=None, status=None):
    return SimpleNamespace(
        role=role, content=content, improved_code=code, improvement_status=status
    )


@pytest.mark.parametrize(
    "status,expected",
    [
        (ImprovementStatus.ACCEPTED, "la aplicó"),
        (ImprovementStatus.REJECTED, "la rechazó"),
        (ImprovementStatus.PENDING, "aún no la aplica"),
    ],
)
def test_history_tells_the_model_what_became_of_each_proposal(status, expected):
    messages = [
        _msg(MessageRole.USER, "agrega un paso"),
        _msg(MessageRole.ASSISTANT, "Agregué el paso.", code="flowchart TD\n A-->B", status=status),
        _msg(MessageRole.USER, "deshazlo"),
    ]
    history = ChatSessionService._build_message_history(messages)
    assert expected in history[1]["content"]
    assert history[1]["content"].startswith("Agregué el paso.")


def test_history_leaves_text_answers_untouched():
    messages = [
        _msg(MessageRole.USER, "¿qué hace?"),
        _msg(MessageRole.ASSISTANT, "Muestra el login."),
        _msg(MessageRole.USER, "gracias"),
    ]
    assert ChatSessionService._build_message_history(messages)[1]["content"] == "Muestra el login."


def test_phase_events_carry_a_stable_step():
    assert '"step": "fixing"' in phase_event("Corrigiendo…", step="fixing", attempt=1)
    assert '"attempt": 1' in phase_event("Corrigiendo…", step="fixing", attempt=1)
    assert "step" not in phase_event("Pensando…")
