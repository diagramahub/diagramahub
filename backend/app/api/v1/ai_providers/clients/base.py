"""
Base abstract client for AI providers.
"""

import asyncio
from abc import ABC, abstractmethod
from typing import Any, AsyncGenerator, AsyncIterable, Dict, Optional, TypeVar

from ..prompts import (
    build_code_system_prompt,
    build_generate_user_prompt,
    build_image_user_prompt,
    build_improve_user_prompt,
    extract_diagram_code,
)

# Diagram code can be long, and reasoning models spend part of the output
# budget thinking: code requests (generate, improve, fix, convert) get a larger
# budget than chat.
# Seconds a streamed reply may go without receiving ANY data from the provider.
# Reasoning models can think for over a minute before the first visible token,
# while the connection stays alive (pings, reasoning deltas): that is not a stall.
STREAM_IDLE_TIMEOUT = 120.0

# Whole non-streamed completion (the chat's corrective retries, generate, fix):
# a complete diagram of CODE_MAX_TOKENS can take well over a minute.
COMPLETION_TIMEOUT = 180.0

_Item = TypeVar("_Item")


async def iterate_with_idle_timeout(
    stream: AsyncIterable[_Item], provider_name: str, timeout: float = STREAM_IDLE_TIMEOUT
) -> AsyncGenerator[_Item, None]:
    """Yield the stream's items; fail only when the provider sends nothing for ``timeout`` s.

    The previous check ran when a chunk arrived, before looking at it, so the first
    visible token after a long reasoning phase was discarded as a "timeout".
    """
    iterator = stream.__aiter__()
    while True:
        try:
            item = await asyncio.wait_for(iterator.__anext__(), timeout)
        except StopAsyncIteration:
            return
        except asyncio.TimeoutError as error:
            raise ValueError(
                f"{provider_name} stream timeout: no data received in {int(timeout)}s"
            ) from error
        yield item


CODE_MAX_TOKENS = 8192
# Code must follow a strict syntax: low temperature (ignored by models that
# don't accept it).
CODE_TEMPERATURE = 0.2


class TruncatedResponseError(ValueError):
    """The provider stopped at the output-token limit: the code is incomplete."""


class EmptyResponseError(ValueError):
    """The provider answered without any diagram code."""


class ImagesNotSupportedError(ValueError):
    """The provider (or its API in this app) can't take images as input."""


class ProviderError(ValueError):
    """A provider rejected the request, classified so users get the real reason.

    ``code`` is one of: no_credits, rate_limited, invalid_key,
    model_unavailable, provider_error.
    """

    def __init__(
        self,
        code: str,
        message: str,
        status_code: Optional[int] = None,
        provider: str = "",
    ):
        super().__init__(message)
        self.code = code
        self.status_code = status_code
        self.provider = provider

    def message_for(self, language: str) -> str:
        """The error in the user's language (the default message is Spanish)."""
        english = _ENGLISH_PROVIDER_ERRORS.get(self.code)
        if language == "en" and english:
            return english.format(provider=self.provider)
        return str(self)


_ENGLISH_PROVIDER_ERRORS = {
    "no_credits": "{provider}: the provider account has no credits or balance. "
    "Top it up in the provider's console and try again.",
    "invalid_key": "{provider}: the API key is invalid or has no permissions.",
    "model_unavailable": "{provider}: the chosen model isn't available for this key.",
    "rate_limited": "{provider}: the provider's rate limit was reached. Try again in a moment.",
}


_NO_CREDIT_HINTS = (
    "insufficient_quota",
    "credit_balance",
    "credit balance",
    "insufficient balance",
    "insufficient_balance",
    "billing",
    "payment required",
)
_MODEL_HINTS = (
    "model_not_found",
    "does not exist",
    "not exist",  # DeepSeek: "Model Not Exist"
    "not found",
    "not_found",
    "unknown model",
)
_KEY_HINTS = (
    "invalid_api_key",
    "invalid api key",
    "incorrect api key",
    "authentication",
    "api key not valid",
)


def provider_error(provider: str, status_code: int, body: str) -> ProviderError:
    """Classify a provider's HTTP error.

    Each provider says "no credits" differently: OpenAI answers 429
    ``insufficient_quota``, DeepSeek and MiniMax 402, Anthropic 400 "credit
    balance is too low". Reporting all of them as "rate limit, try again"
    sent users to wait for something that would never recover.
    """
    text = (body or "").lower()
    detail = (body or "").strip().replace("\n", " ")[:300]
    if status_code == 402 or any(hint in text for hint in _NO_CREDIT_HINTS):
        return ProviderError(
            "no_credits",
            f"{provider}: la cuenta del proveedor no tiene créditos o saldo. "
            "Recarga en el panel del proveedor e inténtalo de nuevo.",
            status_code,
            provider,
        )
    if status_code in (401, 403) or any(hint in text for hint in _KEY_HINTS):
        return ProviderError(
            "invalid_key",
            f"{provider}: la llave de API no es válida o no tiene permisos.",
            status_code,
            provider,
        )
    if status_code == 404 or ("model" in text and any(hint in text for hint in _MODEL_HINTS)):
        return ProviderError(
            "model_unavailable",
            f"{provider}: el modelo elegido no está disponible para esta llave.",
            status_code,
            provider,
        )
    if status_code == 429:
        return ProviderError(
            "rate_limited",
            f"{provider}: se alcanzó el límite de solicitudes. Inténtalo de nuevo en unos momentos.",
            status_code,
            provider,
        )
    return ProviderError(
        "provider_error", f"{provider} API error ({status_code}): {detail}", status_code, provider
    )


class BaseAIClient(ABC):
    """Abstract base class for AI provider clients."""

    def __init__(self, api_key: str, model: str, parameters: Dict[str, Any]):
        """
        Initialize AI client.

        Args:
            api_key: API key for the provider
            model: Model name to use
            parameters: Provider-specific parameters
        """
        self.api_key = api_key
        self.model = model
        self.parameters = parameters
        # Set by each provider's request method: True when the last reply was
        # cut at the output-token limit (finish/stop reason "length").
        self.last_truncated = False

    def raise_if_truncated(self) -> None:
        """Raise if the last reply stopped at the output limit (its code is incomplete).

        Reasoning models can spend the whole budget thinking and answer nothing.

        Raises:
            TruncatedResponseError: the last reply was cut off
        """
        if self.last_truncated:
            raise TruncatedResponseError(
                "The reply was cut off at the model's output limit "
                "(reasoning models can spend it thinking)"
            )

    # Providers whose API this app calls with image input (vision).
    supports_images: bool = False

    async def complete_with_image(
        self,
        system_prompt: str,
        user_prompt: str,
        image: bytes,
        mime_type: str,
        *,
        max_tokens: Optional[int] = None,
        temperature: Optional[float] = None,
    ) -> str:
        """Like ``complete`` with an image attached to the user message.

        Providers with ``supports_images`` override it.

        Raises:
            ImagesNotSupportedError: For providers without image input
        """
        raise ImagesNotSupportedError(f"{self.provider_name} doesn't accept images")

    async def generate_diagram_from_image(
        self,
        image: bytes,
        mime_type: str,
        diagram_type: str,
        language: str = "es",
        instructions: Optional[str] = None,
        sketch_context: Optional[str] = None,
    ) -> str:
        """Recreate the diagram in an image as code (same rules as ``generate_diagram``).

        ``sketch_context``: elements read from a whiteboard selection (see
        ``build_image_user_prompt``).

        Raises:
            ImagesNotSupportedError: The provider can't take images
            TruncatedResponseError / EmptyResponseError: see ``_complete_code``
        """
        if not self.supports_images:
            raise ImagesNotSupportedError(f"{self.provider_name} doesn't accept images")
        self.last_truncated = False
        reply = await self.complete_with_image(
            build_code_system_prompt(diagram_type, language),
            build_image_user_prompt(instructions, sketch_context),
            image,
            mime_type,
            max_tokens=CODE_MAX_TOKENS,
            temperature=CODE_TEMPERATURE,
        )
        if self.last_truncated:
            raise TruncatedResponseError("The diagram was cut off at the output limit")
        code = extract_diagram_code(reply)
        if not code.strip():
            raise EmptyResponseError("The model returned no diagram code")
        return code

    @abstractmethod
    async def complete(
        self,
        system_prompt: str,
        user_prompt: str,
        *,
        max_tokens: Optional[int] = None,
        temperature: Optional[float] = None,
    ) -> str:
        """
        Complete a chat request with system and user prompts.

        Single public entry point for raw prompt completion; each client
        maps this to its provider-specific request method and records
        ``last_truncated``.

        Args:
            system_prompt: System-level instructions for the model
            user_prompt: User message content
            max_tokens: Output budget for this call (default: provider settings)
            temperature: Sampling temperature (skipped where unsupported)

        Returns:
            Plain text response from the provider

        Raises:
            ValueError: If generation fails
        """
        pass

    @staticmethod
    def _chat_turns(messages: list[dict]) -> list[dict]:
        """Keep only the ``role``/``content`` keys providers accept for a turn."""
        return [{"role": m["role"], "content": m["content"]} for m in messages]

    async def complete_chat(
        self, system_prompt: str, messages: list[dict], language: str = "es"
    ) -> str:
        """
        Complete a multi-turn conversation.

        Providers with a native chat API override this to send each message as
        a real ``user``/``assistant`` turn, which keeps role adherence (the model
        doesn't "continue the transcript") and matches how they are trained.
        This default flattens the history into a single labelled transcript for
        providers without that API, ending with an assistant cue.

        Args:
            system_prompt: System-level instructions (diagram, markers, rules)
            messages: Conversation turns as ``{"role", "content"}`` dicts
            language: ``es`` or ``en``, used for the transcript labels

        Returns:
            Plain text response from the provider
        """
        user_label, assistant_label = (
            ("Usuario", "Asistente") if language == "es" else ("User", "Assistant")
        )
        lines = [
            f"{user_label if m['role'] == 'user' else assistant_label}: {m['content']}"
            for m in messages
        ]
        lines.append(f"{assistant_label}:")
        return await self.complete(system_prompt, "\n".join(lines))

    @abstractmethod
    async def generate_description(
        self, diagram_code: str, diagram_type: str, language: str = "es"
    ) -> str:
        """
        Generate diagram description using AI.

        Args:
            diagram_code: Diagram code (Mermaid, PlantUML, etc.)
            diagram_type: Type of diagram (flowchart, sequence, etc.)
            language: Language for description (es, en)

        Returns:
            Generated description

        Raises:
            ValueError: If generation fails
        """
        pass

    async def check_connection(self) -> tuple[bool, Optional[str], str]:
        """Make a minimal real call with the configured model.

        Listing models (``validate_api_key``) succeeds for a key without
        credits or without access to the chosen model; this doesn't.

        Returns:
            ``(ok, error_code, message)`` — error_code as in ``ProviderError``
        """
        try:
            await self.complete("Reply with exactly: OK", "OK", max_tokens=64)
            return True, None, "OK"
        except ProviderError as error:
            return False, error.code, str(error)
        except Exception as error:  # noqa: BLE001 - reported to the user, not raised
            return False, "provider_error", str(error)[:300]

    async def _complete_code(self, system_prompt: str, user_prompt: str) -> str:
        """Run a code request and return just the diagram code.

        Raises:
            TruncatedResponseError: the reply hit the output limit (code incomplete)
            EmptyResponseError: the reply contains no code
        """
        self.last_truncated = False
        reply = await self.complete(
            system_prompt, user_prompt, max_tokens=CODE_MAX_TOKENS, temperature=CODE_TEMPERATURE
        )
        if self.last_truncated:
            raise TruncatedResponseError("The diagram was cut off at the output limit")
        code = extract_diagram_code(reply)
        if not code.strip():
            raise EmptyResponseError("The model returned no diagram code")
        return code

    async def generate_diagram(
        self, description: str, diagram_type: str, language: str = "es"
    ) -> str:
        """
        Generate diagram code from a description (same prompt for every provider).

        Args:
            description: User's description of what they want to diagram
            diagram_type: Type of diagram (mermaid, plantuml, d2, dbml)
            language: User's language (es, en) for the labels

        Returns:
            Generated diagram code

        Raises:
            TruncatedResponseError / EmptyResponseError: see ``_complete_code``
            ValueError: If the provider call fails
        """
        return await self._complete_code(
            build_code_system_prompt(diagram_type, language),
            build_generate_user_prompt(description),
        )

    async def improve_diagram(
        self, diagram_code: str, improvement_request: str, diagram_type: str, language: str = "es"
    ) -> str:
        """
        Improve an existing diagram based on the user's request.

        Args:
            diagram_code: Current diagram code
            improvement_request: User's improvement request
            diagram_type: Type of diagram (mermaid, plantuml, d2, dbml)
            language: User's language (es, en) for the labels

        Returns:
            Improved diagram code

        Raises:
            TruncatedResponseError / EmptyResponseError: see ``_complete_code``
            ValueError: If the provider call fails
        """
        return await self._complete_code(
            build_code_system_prompt(diagram_type, language),
            build_improve_user_prompt(diagram_code, improvement_request),
        )

    @abstractmethod
    async def fix_diagram(
        self,
        diagram_code: str,
        diagram_type: str,
        error_context: str | None = None,
        language: str = "es",
    ) -> Dict[str, str]:
        """
        Corregir errores de sintaxis en código de diagrama.

        Args:
            diagram_code: Código del diagrama con errores
            diagram_type: Tipo de diagrama (mermaid, plantuml)
            error_context: Información del error (mensaje, línea)
            language: Idioma para la explicación (es, en)

        Returns:
            Dict con:
            - corrected_code: Código corregido
            - explanation: Explicación de los cambios
            - changes_summary: Resumen breve de cambios

        Raises:
            ValueError: Si la corrección falla
        """
        pass

    @abstractmethod
    async def validate_api_key(self) -> bool:
        """
        Validate that the API key is valid and has permissions.

        Returns:
            True if valid, False otherwise
        """
        pass

    @abstractmethod
    async def chat_with_context(
        self, messages: list[dict], diagram_code: str, diagram_type: str, language: str = "es"
    ) -> str:
        """
        Conversación con contexto de historial y diagrama.

        Args:
            messages: Lista de mensajes [{"role": "user"|"assistant", "content": "..."}]
            diagram_code: Código del diagrama actual
            diagram_type: Tipo de diagrama (mermaid, plantuml)
            language: Idioma (es, en)

        Returns:
            Respuesta textual de la IA

        Raises:
            ValueError: Si la generación falla
        """
        pass

    @abstractmethod
    async def summarize_conversation(self, messages: list[dict], language: str = "es") -> str:
        """
        Genera un resumen compacto de una conversación para compactación de contexto.

        Args:
            messages: Lista de mensajes [{"role": "user"|"assistant", "content": "..."}]
            language: Idioma (es, en)

        Returns:
            Resumen compacto de la conversación

        Raises:
            ValueError: Si la generación falla
        """
        pass

    @property
    @abstractmethod
    def provider_name(self) -> str:
        """
        Name of the provider (for logging/debugging).

        Returns:
            Provider name
        """
        pass

    async def chat_with_context_stream(
        self,
        messages: list[dict],
        diagram_code: str,
        diagram_type: str,
        language: str = "es",
        system_prompt: Optional[str] = None,
        max_tokens: Optional[int] = None,
    ) -> AsyncGenerator[str, None]:
        """
        Stream chat response token by token.

        Override this method in provider clients that support streaming.
        The StreamingService detects streaming support by checking whether
        this method has been overridden (not raising NotImplementedError).

        Args:
            messages: Conversation history [{"role": "user"|"assistant", "content": "..."}]
            diagram_code: Current diagram code
            diagram_type: Diagram type (mermaid, plantuml, d2, dbml)
            language: Response language (es, en)

        Yields:
            String chunks as they arrive from the provider

        Raises:
            NotImplementedError: If the provider does not support streaming
            ValueError: If streaming fails or times out
        """
        raise NotImplementedError(f"{self.provider_name} does not support streaming")
        # Make this an async generator (yield is unreachable but required by Python)
        yield ""  # pragma: no cover

    def _build_prompt(self, diagram_code: str, diagram_type: str, language: str) -> str:
        """
        Build optimized prompt for AI generation.
        Delegado al módulo centralizado de prompts.
        """
        from ..prompts import build_description_prompt

        return build_description_prompt(diagram_code, diagram_type, language)
