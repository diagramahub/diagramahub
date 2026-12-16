"""
FastAPI routes for diagrams.
"""

import logging
from typing import NoReturn, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import Response
from app.api.deps import get_current_user_id
from app.api.v1.projects.repository import ProjectRepository
from app.api.v1.ai_providers.repository import AIProviderRepository
from app.api.v1.folders.repository import FolderRepository
from app.api.v1.subscriptions.usage_limiter import UsageLimiter
from app.api.v1.subscriptions.limiter_factory import build_usage_limiter
from app.api.v1.shared_links.repository import SharedLinkRepository
from app.core.config import settings
from app.core.client_ip import get_client_ip
from app.api.v1.activity.repository import ActivityRepository
from app.api.v1.diagram_files.repository import DiagramFileRepository
from .repository import DiagramRepository
from .services import DiagramService
from .fix_service import (
    DiagramFixService,
    AIProviderRateLimitError,
    AIProviderTimeoutError,
    AIProviderAuthError,
    AIProviderInvalidResponseError,
)
from .d2_icons import D2IconEmbedder
from .kroki_client import IKrokiClient, KrokiClient, KrokiRenderError, KrokiTimeoutError
from .schemas import (
    DiagramCreate,
    DiagramMove,
    DiagramUpdate,
    DiagramResponse,
    DiagramDuplicate,
    FixDiagramRequest,
    FixDiagramResponse,
    RenderDiagramRequest,
    ConvertDiagramRequest,
    ConvertDiagramResponse,
    DiagramSearchResult,
    FavoriteDiagrams,
    FavoriteState,
    SEARCHABLE_DIAGRAM_TYPES,
)
from .conversion_service import DiagramConversionService

router = APIRouter()


# Dependency injection
def get_diagram_service() -> DiagramService:
    """Get diagram service instance."""
    return DiagramService(
        diagram_repository=DiagramRepository(),
        project_repository=ProjectRepository(),
        shared_link_repository=SharedLinkRepository(),
        folder_repository=FolderRepository(),
        activity_repository=ActivityRepository(),
        diagram_file_repository=DiagramFileRepository(),
    )


def get_diagram_fix_service() -> DiagramFixService:
    """Get diagram fix service instance."""
    return DiagramFixService(
        diagram_repository=DiagramRepository(),
        ai_provider_repository=AIProviderRepository(),
        project_repository=ProjectRepository(),
    )


def get_diagram_conversion_service() -> DiagramConversionService:
    """Get diagram conversion service instance."""
    return DiagramConversionService(ai_provider_repository=AIProviderRepository())


def get_usage_limiter() -> UsageLimiter:
    """Get usage limiter instance."""
    return build_usage_limiter()


def get_kroki_client() -> KrokiClient:
    """Get a KrokiClient instance configured with the application settings."""
    return KrokiClient(base_url=settings.KROKI_URL)


# One per process: it keeps the icons already downloaded.
_d2_icon_embedder = D2IconEmbedder()


def get_d2_icon_embedder() -> D2IconEmbedder:
    """Get the shared D2 icon embedder."""
    return _d2_icon_embedder


logger = logging.getLogger(__name__)


def _parse_kroki_error(raw_detail: str, status_code: int) -> str:
    """
    Parse raw Kroki error into a user-friendly message.

    Extracts the meaningful error from the stack trace and provides
    actionable guidance to the user.
    """
    import re

    # Extract the core error message (before the stack trace)
    # Pattern: "Error 400: ErrorType: message\n    at ..."
    core_match = re.match(r"Error \d+:\s*(?:\w+:\s*)?(.*?)(?:\n\s+at\s|$)", raw_detail, re.DOTALL)
    core_message = core_match.group(1).strip() if core_match else raw_detail

    # Remove "Error 400: " prefix if present
    core_message = re.sub(r"^Error\s+\d+:\s*", "", core_message).strip()
    # Remove error class prefix like "SyntaxError: " or "Error: "
    error_class_match = re.match(r"^(\w+Error):\s*(.*)", core_message, re.DOTALL)
    if error_class_match:
        core_message = error_class_match.group(2).strip()

    # Truncate at first newline (stack trace)
    if "\n" in core_message:
        core_message = core_message.split("\n")[0].strip()

    # Provide user-friendly messages based on error patterns
    if "does not exist" in core_message.lower():
        # e.g., "Table locations does not exist"
        return (
            f"⚠️ {core_message}. "
            "Verifica que todas las tablas referenciadas en Ref estén definidas en el diagrama."
        )

    if "could not parse input" in core_message.lower():
        # Extract line info
        line_match = re.search(r"at line (\d+):(\d+)", core_message)
        if line_match:
            line_num = line_match.group(1)
            # Extract "Expected ... but ... found"
            expected_match = re.search(r"Expected (.+?) but (.+?) found", core_message)
            if expected_match:
                found = expected_match.group(2).strip('"').strip("'")
                if found == "end of input":
                    return (
                        f"⚠️ Error de sintaxis en línea {line_num}: el código está incompleto. "
                        "Verifica que todas las llaves {{ }} estén cerradas y que no falte contenido al final."
                    )
                return f'⚠️ Error de sintaxis en línea {line_num}: carácter inesperado "{found}". Revisa la sintaxis en esa línea.'
            return f"⚠️ Error de sintaxis en línea {line_num}. Revisa la sintaxis del diagrama."
        return "⚠️ Error de sintaxis en el diagrama. Revisa que la estructura sea correcta."

    if "end of input" in core_message.lower():
        return "⚠️ El código del diagrama está incompleto. Verifica que todas las definiciones estén cerradas correctamente."

    # Default: return cleaned message
    if core_message:
        return f"⚠️ Error de renderizado: {core_message}"

    return f"Error de renderizado (código {status_code}). Verifica la sintaxis del diagrama."


# ============ Public Endpoints (no auth required) ============


@router.get("/diagrams/recent")
async def get_recent_diagrams(
    user_id: str = Depends(get_current_user_id),
    service: DiagramService = Depends(get_diagram_service),
):
    """Get the 4 most recently updated diagrams for the current user."""
    return await service.get_recent_diagrams(user_id, limit=4)


@router.get("/diagrams/favorites", response_model=FavoriteDiagrams)
async def get_favorite_diagrams(
    limit: int = Query(10, ge=1, le=50),
    user_id: str = Depends(get_current_user_id),
    service: DiagramService = Depends(get_diagram_service),
) -> FavoriteDiagrams:
    """The user's starred diagrams, most recently edited first, and how many there are."""
    return await service.get_favorite_diagrams(user_id, limit)


@router.get("/diagrams/search", response_model=list[DiagramSearchResult])
async def search_diagrams(
    q: str = Query(..., min_length=2, max_length=100, description="Text to find"),
    project_id: Optional[str] = Query(None, description="Search only this project"),
    diagram_type: Optional[str] = Query(
        None, alias="type", pattern="^(" + "|".join(SEARCHABLE_DIAGRAM_TYPES) + ")$"
    ),
    limit: int = Query(30, ge=1, le=50),
    user_id: str = Depends(get_current_user_id),
    service: DiagramService = Depends(get_diagram_service),
) -> list[DiagramSearchResult]:
    """Search the user's diagrams by title, description and content (case-insensitive)."""
    return await service.search_diagrams(user_id, q.strip(), project_id, diagram_type, limit)


@router.post("/diagrams/render")
async def render_diagram(
    request: RenderDiagramRequest,
    http_request: Request,
    kroki_client: IKrokiClient = Depends(get_kroki_client),
    service: DiagramService = Depends(get_diagram_service),
    icon_embedder: D2IconEmbedder = Depends(get_d2_icon_embedder),
) -> Response:
    """
    Renderizar diagrama vía Kroki. Endpoint público (sin autenticación).

    Acepta código fuente y tipo de diagrama, delega al servicio Kroki,
    y retorna el SVG renderizado.
    """
    client_ip = get_client_ip(http_request)
    source = service.validate_render_request(request, client_ip)

    try:
        svg = await kroki_client.render(
            diagram_type=request.diagram_type,
            source=source,
        )
        if request.diagram_type == "d2":
            svg = await icon_embedder.embed(svg)
        return Response(content=svg, media_type="image/svg+xml")

    except KrokiRenderError as exc:
        # Parse Kroki error to provide a user-friendly message
        user_message = _parse_kroki_error(exc.detail, exc.status_code)
        raise HTTPException(
            status_code=(
                status.HTTP_400_BAD_REQUEST
                if exc.status_code == 400
                else status.HTTP_502_BAD_GATEWAY
            ),
            detail=user_message,
        )

    except KrokiTimeoutError:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="El servicio de renderizado no respondió a tiempo",
        )


# ============ Diagram Endpoints (auth required) ============


@router.post(
    "/projects/{project_id}/diagrams",
    response_model=DiagramResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_diagram(
    project_id: str,
    diagram_data: DiagramCreate,
    user_id: str = Depends(get_current_user_id),
    service: DiagramService = Depends(get_diagram_service),
    usage_limiter: UsageLimiter = Depends(get_usage_limiter),
):
    """Create a new diagram in a project."""
    # Validar límite de diagramas
    await usage_limiter.enforce_diagram_limit(user_id)

    return await service.create_diagram(diagram_data, project_id, user_id)


@router.get("/diagrams/{diagram_id}", response_model=DiagramResponse)
async def get_diagram(
    diagram_id: str,
    user_id: str = Depends(get_current_user_id),
    service: DiagramService = Depends(get_diagram_service),
):
    """Get a diagram by ID."""
    return await service.get_diagram(diagram_id, user_id)


@router.put("/diagrams/{diagram_id}", response_model=DiagramResponse)
async def update_diagram(
    diagram_id: str,
    diagram_data: DiagramUpdate,
    user_id: str = Depends(get_current_user_id),
    service: DiagramService = Depends(get_diagram_service),
):
    """Update a diagram."""
    return await service.update_diagram(diagram_id, diagram_data, user_id)


@router.put("/diagrams/{diagram_id}/favorite", response_model=FavoriteState)
async def star_diagram(
    diagram_id: str,
    user_id: str = Depends(get_current_user_id),
    service: DiagramService = Depends(get_diagram_service),
) -> FavoriteState:
    """Mark a diagram as favorite (it shows up on the dashboard)."""
    return await service.set_favorite(diagram_id, user_id, True)


@router.delete("/diagrams/{diagram_id}/favorite", response_model=FavoriteState)
async def unstar_diagram(
    diagram_id: str,
    user_id: str = Depends(get_current_user_id),
    service: DiagramService = Depends(get_diagram_service),
) -> FavoriteState:
    """Remove a diagram from the favorites."""
    return await service.set_favorite(diagram_id, user_id, False)


@router.post("/diagrams/{diagram_id}/move", response_model=DiagramResponse)
async def move_diagram(
    diagram_id: str,
    move_data: DiagramMove,
    user_id: str = Depends(get_current_user_id),
    service: DiagramService = Depends(get_diagram_service),
):
    """Move a diagram to another project owned by the current user."""
    return await service.move_diagram(diagram_id, move_data, user_id)


@router.post("/diagrams/{diagram_id}/duplicate", response_model=DiagramResponse)
async def duplicate_diagram(
    diagram_id: str,
    duplicate_data: DiagramDuplicate,
    user_id: str = Depends(get_current_user_id),
    service: DiagramService = Depends(get_diagram_service),
    usage_limiter: UsageLimiter = Depends(get_usage_limiter),
):
    """Duplicate a diagram in the same project with a new title."""
    # A copy is a new diagram: it counts against the plan like any other.
    await usage_limiter.enforce_diagram_limit(user_id)

    return await service.duplicate_diagram(diagram_id, duplicate_data, user_id)


@router.delete("/diagrams/{diagram_id}")
async def delete_diagram(
    diagram_id: str,
    user_id: str = Depends(get_current_user_id),
    service: DiagramService = Depends(get_diagram_service),
):
    """Delete a diagram."""
    return await service.delete_diagram(diagram_id, user_id)


def _raise_fix_diagram_http_error(error: Exception) -> NoReturn:
    """
    Map DiagramFixService exceptions to their HTTP responses.

    HTTP-layer error mapping: business decisions live in the service, while
    translating its exceptions into status codes is a routing concern.
    """
    if isinstance(error, HTTPException):
        raise error

    if isinstance(error, PermissionError):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"No tiene permisos para este diagrama: {str(error)}",
        )

    if isinstance(error, ValueError):
        error_msg = str(error)

        # Diagrama no encontrado
        if "no encontrado" in error_msg.lower():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=error_msg)

        # Código corregido inválido
        if "no pasó validación" in error_msg.lower():
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=error_msg)

        # Otros errores de validación
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=error_msg)

    if isinstance(error, AIProviderRateLimitError):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Servicio de IA temporalmente no disponible: {str(error)}",
        )

    if isinstance(error, (AIProviderTimeoutError, TimeoutError)):
        raise HTTPException(
            status_code=status.HTTP_408_REQUEST_TIMEOUT,
            detail=f"La corrección excedió el tiempo límite: {str(error)}",
        )

    if isinstance(error, AIProviderAuthError):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Error de autenticación con proveedor de IA: {str(error)}",
        )

    if isinstance(error, AIProviderInvalidResponseError):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Respuesta inválida del proveedor de IA: {str(error)}",
        )

    # Log error interno
    logger.error(f"Unexpected error in fix_diagram endpoint: {str(error)}", exc_info=True)

    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail=f"Error interno del servidor: {str(error)}",
    )


@router.post("/diagrams/{diagram_id}/fix", response_model=FixDiagramResponse)
async def fix_diagram(
    diagram_id: str,
    request: FixDiagramRequest,
    user_id: str = Depends(get_current_user_id),
    service: DiagramFixService = Depends(get_diagram_fix_service),
):
    """
    Corregir errores de sintaxis en un diagrama usando IA.

    Args:
        diagram_id: ID del diagrama a corregir
        request: Contexto del error y preferencias
        user_id: ID del usuario autenticado
        service: Servicio de corrección inyectado

    Returns:
        FixDiagramResponse con código corregido, diff y explicación

    Raises:
        HTTPException 401: Usuario no autenticado
        HTTPException 403: Usuario sin permisos
        HTTPException 404: Diagrama no encontrado
        HTTPException 408: Timeout de corrección
        HTTPException 422: Código corregido inválido
        HTTPException 429: Límite de tasa excedido
        HTTPException 500: Error interno del servidor
    """
    try:
        result = await service.fix_diagram(
            diagram_id=diagram_id,
            user_id=user_id,
            error_context=request.error_context,
            provider_name=request.provider,
            language=request.language,
        )
        return result

    except Exception as e:
        _raise_fix_diagram_http_error(e)


# ============ Diagram Conversion Endpoint (auth required) ============


@router.post("/diagrams/convert", response_model=ConvertDiagramResponse)
async def convert_diagram(
    request: ConvertDiagramRequest,
    user_id: str = Depends(get_current_user_id),
    service: DiagramConversionService = Depends(get_diagram_conversion_service),
):
    """
    Convertir un diagrama de un tipo a otro usando IA.

    Retorna un preview del diagrama convertido. El usuario puede aceptar
    o rechazar la conversión antes de aplicar los cambios.

    Args:
        request: Datos de conversión (código fuente, tipo origen, tipo destino)
        user_id: ID del usuario autenticado
        service: Servicio de conversión inyectado

    Returns:
        ConvertDiagramResponse con código convertido para preview

    Raises:
        HTTPException 400: Tipos no válidos o iguales
        HTTPException 401: Usuario no autenticado
        HTTPException 404: Sin proveedor de IA configurado
        HTTPException 500: Error en la conversión
    """
    return await service.convert_diagram(user_id=user_id, request=request)
