# REST API

The backend exposes a JSON REST API. FastAPI generates the full interactive reference (request and response schemas):

- **Swagger UI**: <http://localhost:5172/docs>
- **ReDoc**: <http://localhost:5172/redoc>
- **OpenAPI**: <http://localhost:5172/openapi.json>

!!! warning "Outside production only"
    With `APP_ENV=production` (the default) these three routes are disabled. To browse them, run your local environment with `APP_ENV=development`.

## Conventions

| Topic | Convention |
|---|---|
| Prefix | Every route lives under `/api/v1` (`settings.API_V1_PREFIX`). AI providers under `/api/v1/ai`. |
| Authentication | `Authorization: Bearer <JWT>` obtained from `POST /users/login` (or after MFA / OAuth), or an API key (`Bearer dh_pat_…`, see [API Keys](#api-keys-api_tokens)) on the paths its permissions cover. |
| Language | `Accept-Language: es` or `en`: error messages and AI content answer in that language. |
| Errors | FastAPI `HTTPException`: body `{"detail": ...}`, where `detail` is a string or an object with a code (e.g. `{"error": "response_truncated"}`). |
| Validation | `422` with Pydantic's detail when the body doesn't match the schema. |
| Limits | `413` when the body exceeds `MAX_REQUEST_BODY_BYTES`; `429` when a rate limit is exceeded, with `Retry-After` on the routes that compute it. |
| Invalid session | `401` when the token expired, is invalid or predates the last password change (`pca` claim). |

Common codes: `200`/`201` success, `400` business rule, `401` no session, `403` not allowed (e.g. not an admin or plan limit), `404` doesn't exist or isn't yours.

## Endpoints by group

Routes are relative to `/api/v1`. **Public** = no token; **User** = JWT; **Admin** = JWT of a user with the `admin` role.

### Users and authentication (`users/`)

| Method | Route | Access |
|---|---|---|
| GET | `/users/installation-status` | Public |
| GET | `/users/admin-count` | Public |
| POST | `/users/register` | Public |
| POST | `/users/login` | Public |
| POST | `/users/reset-password-request` | Public |
| POST | `/users/reset-password-confirm` | Public |
| GET · PUT · DELETE | `/users/me` | User |
| PUT | `/users/change-password` | User |

### MFA (`mfa/`)

| Method | Route | Access |
|---|---|---|
| POST | `/mfa/verify`, `/mfa/switch-method`, `/mfa/resend-email-code` | During login (`mfa_token` in the body) |
| GET | `/mfa/status` | User |
| POST | `/mfa/setup-totp`, `/mfa/enable-totp` | User (password if MFA is already on) |
| POST | `/mfa/enable-email`, `/mfa/verify-email-activation` | User (password if MFA is already on) |
| POST | `/mfa/disable`, `/mfa/regenerate-recovery-codes` | User, with password |
| PUT | `/mfa/default-method` | User |
| GET | `/mfa/admin/users`, `/mfa/admin/users/export` | Admin |
| POST | `/mfa/admin/users/{user_id}/reset-mfa` | Admin |

`GET /mfa/admin/users` accepts `status=active|blocked`.

### User administration (`users/admin_routes.py`)

| Method | Route | Access |
|---|---|---|
| PUT | `/users/admin/{user_id}/status` (`is_active`, `reason`) | Admin |
| DELETE | `/users/admin/{user_id}` (`confirm_email`) | Admin |
| GET | `/users/admin/{user_id}/billing` | Admin |

### OAuth (`oauth/`)

| Method | Route | Access |
|---|---|---|
| GET | `/oauth/providers` | Public |
| GET | `/oauth/authorize/{provider}` | Public |
| POST | `/oauth/callback` | Public |

### Projects, folders and diagrams

| Method | Route | Access |
|---|---|---|
| GET · POST | `/projects` | User |
| GET · PUT · DELETE | `/projects/{project_id}` | User |
| GET | `/projects/{project_id}/export`, `/projects/{project_id}/export/summary` | User |
| POST | `/projects/{project_id}/import` | User |
| POST | `/projects/{project_id}/folders` | User |
| GET · PUT · DELETE | `/folders/{folder_id}` | User |
| POST | `/projects/{project_id}/diagrams` | User |
| GET | `/diagrams/recent` | User |
| GET | `/diagrams/search?q=&project_id=&type=&limit=` | User |
| GET · PUT · DELETE | `/diagrams/{diagram_id}` | User |
| POST | `/diagrams/{diagram_id}/move`, `/diagrams/{diagram_id}/duplicate` | User |
| POST | `/diagrams/{diagram_id}/fix` | User |
| POST | `/diagrams/convert` | User |
| POST | `/diagrams/render` | Public (per-IP limit) |
| POST | `/diagrams/{diagram_id}/files` (multipart: `file`) | Owner |
| GET | `/diagrams/{diagram_id}/files/{file_id}` | Owner (anyone else gets `404`) |

Images of sketches (`freehand`) are stored apart from the scene JSON, which only names them (`fileId`). The type is detected from the bytes (PNG, JPEG, WebP or GIF; never SVG), the `file_id` is the SHA-256 of the bytes (`201` when stored, `200` when the diagram already had it) and the answer is `{"file_id", "mime_type", "size"}`. Limits: `DIAGRAM_FILE_MAX_BYTES` (3 MiB, `413`) and `DIAGRAM_FILES_MAX_PER_DIAGRAM` (100; images the scene no longer uses are deleted before answering `409` `diagram_files_limit`). They are copied on duplicate, fork and publish, and deleted with the diagram.

### API Keys (`api_tokens/`)

| Method | Path | Access |
|---|---|---|
| GET · POST | `/api-tokens` | User (session only) |
| PATCH | `/api-tokens/{token_id}` (`name` only) | User (session only) |
| POST | `/api-tokens/{token_id}/rotate` (returns the new key once) | User (session only) |
| DELETE | `/api-tokens/{token_id}` | User (session only) |

`POST` takes `name`, `expires_in_days` (30, 90, 365 or `null`) and `permissions`, a level per area (`none`, `read` or `write`; `ai`: `none` or `write`; areas left out get `none`, and at least one needs access). It returns the key (`dh_pat_…`) once; only its SHA-256 hash is stored.

Which area and level each path needs is decided by `api_tokens/permissions.py` (`RULES`, first match wins; `GET`/`HEAD`/`OPTIONS` need read, other methods write):

| Paths | Area · level |
|---|---|
| `/projects…`, `/folders…` | `projects` |
| `/projects/{id}/diagrams`, `/diagrams…` | `diagrams` (`POST /diagrams/render`: read) |
| `/projects/{id}/import` | `projects` and `diagrams` · write |
| `/diagrams/{id}/fix` | `ai` · write and `diagrams` · read (returns the code) |
| `/diagrams/convert` | `ai` · write |
| `/shared-links…` | `sharing` (`POST /shared-links`: also `diagrams` · read) |
| `/community…` | `community` (`POST /community/diagrams`, publishing: also `diagrams` · read) |
| `/community/diagrams/{id}/fork` | `community` and `diagrams` · write |
| `/community/admin…` and any other path | never with a key |

Without the permission the answer is `403` with `{"error": "api_key_permission", "message": …, "needs": {"<area>": "<level>", …}}` (only what is missing); an expired or revoked key gets `401`. Keys created before per-area permissions (global `read`/`write` `scope`) keep working with that level on every area except `ai`.

```bash
curl -H "Authorization: Bearer dh_pat_..." http://localhost:5172/api/v1/projects
```

### Community (`community/`)

| Method | Route | Access |
|---|---|---|
| GET · POST | `/community/diagrams` (list: `tab`, `q`, `category`, `type`, `sort`, `page`) | User (session) |
| GET · PUT · DELETE | `/community/diagrams/{id}` | User · owner (PUT) · owner or admin (DELETE) |
| GET | `/community/by-diagram/{diagram_id}` | User (owner) |
| GET | `/community/my-published` | User: their published diagrams (`diagram_id`, `publication_id`, `hidden`) |
| PUT · DELETE | `/community/diagrams/{id}/star` | User |
| POST | `/community/diagrams/{id}/fork` | User (plan limit applies) |
| GET · POST | `/community/diagrams/{id}/comments` | User |
| DELETE | `/community/diagrams/{id}/comments/{comment_id}` | Author, publication owner or admin |
| POST | `/community/reports` | User |
| GET | `/community/admin/reports` | Admin |
| PUT | `/community/admin/diagrams/{id}`, `/community/admin/comments/{id}` | Admin |
| POST | `/community/admin/reports/dismiss` | Admin |
| GET | `/community/{publication_id}/files/{file_id}` | Whoever can see the publication (images of a published sketch) |

### AI (`ai_providers/`, mounted at `/ai`)

| Method | Route | Access |
|---|---|---|
| GET | `/ai/settings` | User |
| PUT | `/ai/settings/default-provider`, `/ai/settings/auto-fix` | User |
| POST | `/ai/providers` | User |
| PUT · DELETE | `/ai/providers/{provider_index}` | User |
| POST | `/ai/test-provider` | User (tests a key without saving it) |
| POST | `/ai/generate-diagram`, `/ai/improve-diagram` | User |
| POST | `/ai/diagram-from-image` (multipart: `image`, `diagram_type`, `language`, `instructions`, `provider`) | User |
| POST | `/ai/generate-description`, `/ai/refine-description` | User |

### AI chat (`chat_sessions/`)

| Method | Route | Access |
|---|---|---|
| GET · POST | `/chat-sessions` | User |
| GET | `/chat-sessions/stats/provider-usage` | User |
| GET · PUT · DELETE | `/chat-sessions/{session_id}` | Owner |
| PUT | `/chat-sessions/{session_id}/model` | Owner |
| POST | `/chat-sessions/{session_id}/messages` | Owner |
| POST | `/chat-sessions/{session_id}/messages/stream` (SSE) | Owner |
| DELETE | `/chat-sessions/{session_id}/messages/{message_id}` | Owner |
| PUT | `/chat-sessions/{session_id}/messages/{message_id}/status` | Owner |

Each session belongs to the user who created it: another user's session answers `404`, like a missing one, and the message endpoints check that the message belongs to the session in the route.

### Prompt history (`prompt_history/`)

| Method | Route | Access |
|---|---|---|
| GET · POST | `/prompt-history` | User |
| DELETE | `/prompt-history/{entry_id}` | User |

### Shared links (`shared_links/`)

| Method | Route | Access |
|---|---|---|
| POST | `/shared-links` | User |
| GET | `/shared-links/diagram/{diagram_id}` | User |
| PUT · DELETE | `/shared-links/{link_id}` | User |
| GET | `/shared/{token}/info`, `/shared/{token}/diagram` | Public |
| POST | `/shared/{token}/verify` | Public (access code) |
| GET | `/shared/{token}/files/{file_id}` | Public (protected link: `?file_token=` returned by `/verify`) |

### Plans and subscriptions (`subscriptions/`)

| Method | Route | Access |
|---|---|---|
| GET | `/plans`, `/plans/{plan_id}` | Public |
| GET | `/subscriptions/me`, `/subscriptions/usage`, `/subscriptions/billing-history` | User |
| POST | `/subscriptions/checkout`, `/subscriptions/cancel`, `/subscriptions/update-payment-method` | User |
| GET | `/subscriptions/invoices/{invoice_id}/pdf-url` | User |
| GET · POST | `/admin/plans` | Admin |
| PUT · DELETE | `/admin/plans/{plan_id}` | Admin |
| POST | `/admin/plans/{plan_id}/prices` | Admin |
| DELETE | `/admin/plans/{plan_id}/prices/{currency}` | Admin |
| POST | `/webhooks/stripe` | Stripe signature (idempotent by `event_id`) |

### Integrations (`integrations/`)

| Method | Route | Access |
|---|---|---|
| GET | `/admin/integrations/status` | Admin |
| GET · POST | `/admin/integrations/vendors` | Admin |
| PUT · DELETE | `/admin/integrations/vendors/{vendor_id}` | Admin |
| GET | `/admin/integrations/vendors/{vendor_id}/config` (masked) | Admin |
| POST | `/admin/integrations/vendors/{vendor_id}/test` | Admin |
| PUT | `/admin/integrations/vendors/{vendor_id}/set-default` | Admin |

### Health

Outside `/api/v1`:

| Method | Route | Response |
|---|---|---|
| GET | `/` | Name, version, environment and status |
| GET | `/health` | `{"status": "ok"}` |

## Quick example

```bash
# 1. Sign in
TOKEN=$(curl -s -X POST http://localhost:5172/api/v1/users/login \
  -H 'Content-Type: application/json' \
  -d '{"email": "you@example.com", "password": "<your-password>"}' | jq -r .access_token)

# 2. List your projects
curl -s http://localhost:5172/api/v1/projects -H "Authorization: Bearer $TOKEN"
```

!!! note
    When the account has MFA enabled, login doesn't return the final token but `mfa_required` and an `mfa_token`, which are exchanged for the access token with `POST /mfa/verify`.
