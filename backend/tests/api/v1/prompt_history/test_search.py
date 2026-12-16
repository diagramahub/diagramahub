"""The prompt history search takes the text literally."""

import pytest

from app.api.v1.prompt_history.repository import PromptHistoryRepository


@pytest.mark.integration
@pytest.mark.parametrize(
    ("search", "expected"),
    [(".*", []), ("(", ["call f(x)"]), ("F(X)", ["call f(x)"]), ("login", ["a login flow"])],
)
async def test_search_is_literal(test_db, search: str, expected: list[str]) -> None:
    repo = PromptHistoryRepository()
    for text in ("a login flow", "call f(x)"):
        await repo.upsert("u1", text, "creation")

    found = await repo.get_by_user("u1", 0, 10, search)

    assert [entry.prompt_text for entry in found] == expected
    assert await repo.count_by_user("u1", search) == len(expected)
