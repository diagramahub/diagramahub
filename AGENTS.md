# CLAUDE.md

Diagramahub project guidance — single source of truth for AI coding assistants (Claude Code, DeepSeek TUI, Open Code, etc.).

## Companion Documents (load into initial context)

Always read these alongside this file at the start of every task:

- **[DESIGN.md](./DESIGN.md)** — UI/UX design guide. Mandatory reference for any frontend work (components, pages, styling, TailwindCSS conventions, dark mode, i18n, accessibility, and the freehand canvas patterns). Follow it before writing or modifying any UI.

---

## Project Overview

Diagramahub is an open-source, self-hostable platform for creating, organizing, and exporting diagrams using plain text markup (Mermaid, PlantUML, DBML). Targets developers and teams who prefer text-based diagramming. Server-side rendering via [Kroki](https://kroki.io/).

- **License**: Apache 2.0
- **Status**: Beta (v0.x) — APIs and data structures may change between versions
- **Current version**: 0.10.0
- **Repo**: https://github.com/diagramahub/diagramahub

## Tech Stack

| Layer | Technology |
|-------|-----------|
| **Frontend** | React 19 + TypeScript 6 + Vite 8 + TailwindCSS v4 |
| **Backend** | Python 3.12+ (image: 3.13) + FastAPI + Beanie ODM (MongoDB) + Poetry |
| **Database** | MongoDB 9 via PyMongo's async API (Beanie 2) |
| **Diagram rendering** | Mermaid (client-side), PlantUML/DBML/D2 (server-side via Kroki) |
| **Payments** | Stripe SDK |
| **AI Clients** | google-genai, httpx (OpenAI/Claude/DeepSeek/MiniMax) |
| **Email** | Resend (async) |
| **Auth** | JWT (PyJWT) + BCrypt |
| **Validation** | Pydantic v2 + pydantic-settings |
| **Testing** | pytest + pytest-asyncio + pytest-cov + Hypothesis (property-based) |
| **Lint/Format** | Ruff (line-length 100) + Black + mypy |
| **i18n** | i18next + react-i18next (Spanish default, English) |
| **Monitoring** | Sentry (conditional, backend + frontend) |
| **Infrastructure** | Docker Compose (4 services) |

## Common Commands

Everything runs via Docker Compose — no direct Poetry/pnpm on the host (the frontend uses pnpm; `pnpm-lock.yaml` is the lockfile).

```bash
# Start all services
docker-compose up --build
docker-compose up -d                    # background

# Stop
docker-compose down

# Logs
docker-compose logs -f backend
docker-compose logs -f frontend

# Rebuild a specific service
docker-compose build backend --no-cache
docker-compose build frontend --no-cache

# Shell access
docker exec -it diagramahub-backend bash
docker exec -it diagramahub-mongodb mongosh
```

### Backend (inside container)

```bash
docker exec diagramahub-backend poetry run pytest --cov-fail-under=60  # full suite + coverage gate (floor 60%)
docker exec diagramahub-backend ./run-tests.sh              # same full-suite gate via the backend helper script
docker exec diagramahub-backend poetry run pytest --no-cov  # fast, no coverage
docker exec diagramahub-backend poetry run pytest -m unit
docker exec diagramahub-backend poetry run pytest -m integration
docker exec diagramahub-backend poetry run pytest -m property
docker exec diagramahub-backend poetry run pytest -x        # stop on first failure
docker exec diagramahub-backend poetry run black app/
docker exec diagramahub-backend poetry run ruff check app/
docker exec diagramahub-backend poetry run mypy app/
```

### Frontend

```bash
cd frontend && pnpm install
pnpm dev            # hot reload on 5173
pnpm build          # production build
pnpm lint           # ESLint
pnpm test           # Vitest (pure utilities)
pnpm preview        # preview production build
```

### Shell test scripts

```bash
bash test-api.sh
bash test-onboarding.sh
bash test-onboarding-wizard.sh
bash verify-installation.sh
```

## Services & Ports

| Service | Container | Port | Notes |
|---------|-----------|------|-------|
| Frontend | diagramahub-frontend | 5173 | Dev image: Vite dev server + HMR · Prod image: static Nginx build (multi-stage Dockerfile, non-root) |
| Backend | diagramahub-backend | 5172 | FastAPI + hot reload |
| Kroki | diagramahub-kroki | internal | Diagram rendering (PlantUML, DBML, D2) |
| MongoDB | diagramahub-mongodb | 27017 | Persistent volume |

All services on `diagramahub-network` bridge.

---

## Architecture

### Directory Map

```
diagramahub/
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI app, lifespan, router registration, Sentry
│   │   ├── core/
│   │   │   ├── config.py        # Pydantic Settings (env vars)
│   │   │   └── security.py      # JWT + BCrypt utilities
│   │   └── api/v1/              # All feature modules (17 modules, see below)
│   ├── tests/
│   │   ├── conftest.py          # Shared fixtures (async client, test DB, Faker)
│   │   └── api/v1/              # Tests mirror module structure
│   ├── pyproject.toml           # Poetry deps + tool config
│   └── Dockerfile
├── frontend/src/
│   ├── App.tsx                  # Root + React Router v7 config
│   ├── main.tsx                 # Entry point + Sentry init
│   ├── index.css                # Tailwind 4 setup (@import, @plugin, dark variant) + @layer components
│   ├── components/              # Reusable UI (flat + feature subfolders)
│   │   ├── admin/               # Admin panel components
│   │   ├── mfa/                 # MFA-related components
│   │   └── subscription/        # Billing components
│   ├── pages/                   # Route-level page components
│   │   └── admin/               # Admin pages
│   ├── contexts/                # AuthContext, ThemeContext
│   ├── services/api.ts          # Axios instance + ApiService class
│   ├── hooks/                   # Custom React hooks
│   ├── types/                   # TypeScript types by domain
│   ├── i18n/
│   │   ├── config.ts            # i18next setup
│   │   └── locales/             # es.json (default), en.json
│   └── utils/                   # Utility functions
├── deploy/
│   ├── local-full/              # MongoDB 9 + Kroki + Backend + Frontend
│   └── external-mongodb/        # Kroki + Backend + Frontend (external DB)
├── docs/                        # MkDocs Material (ES/EN): {es,en}/ guide, self-host, development, security, release-notes
├── overrides/                   # MkDocs theme overrides (per-page UI language)
├── .github/workflows/docs.yml   # Builds and publishes the docs site on GitHub Pages
├── docker-compose.yml           # Symlinked to chosen deploy mode
```

### Backend Module Registry (All 17 Modules)

Every domain entity lives in its own isolated folder under `backend/app/api/v1/`. Complex modules extend the base 5-file pattern with additional files.

| Module | Path | Purpose | Extra files beyond base pattern |
|--------|------|---------|----------------------------------|
| **users** | `users/` | Auth, registration, password mgmt, account deletion | `audit_log.py` |
| **projects** | `projects/` | Project CRUD | — |
| **diagrams** | `diagrams/` | Diagram CRUD, AI fix, syntax validation, Kroki proxy | `fix_service.py`, `syntax_validator.py`, `mermaid_types.py` (Mermaid headers the server accepts: keep in sync with the bundled `mermaid` version), `config_utils.py`, `fix_prompts.py`, `kroki_client.py` |
| **folders** | `folders/` | Folder CRUD | — |
| **ai_providers** | `ai_providers/` | AI provider config + LLM clients (5 providers) | `clients/` subfolder (with `factory.py`), `prompts.py`, `model_catalog.json` + `model_catalog.py` |
| **chat_sessions** | `chat_sessions/` | AI chat session management | — |
| **subscriptions** | `subscriptions/` | Stripe billing, plans, webhooks | `billing_service.py`, `webhook_handler.py`, `webhook_routes.py`, `usage_limiter.py`, `limiter_factory.py`, `payment_providers/`, `constants.py`, `exceptions.py`, `logger.py`, `plan_service.py`, `stripe_catalog_service.py`, `subscription_service.py`, `migration_service.py` |
| **shared_links** | `shared_links/` | Public diagram sharing, rate limiting | `public_routes.py`, `rate_limiter.py` |
| **prompt_history** | `prompt_history/` | AI prompt history tracking (API only: no UI reads or writes it yet) | — |
| **integrations** | `integrations/` | Admin email/payment/OAuth vendor config | `email_service.py`, `email_vendors/`, `vendor_factory.py` |
| **mfa** | `mfa/` | Multi-factor auth (TOTP + email codes) | `totp_service.py` |
| **oauth** | `oauth/` | OAuth 2.0 / OpenID Connect (Google + extensible) | `providers/` subfolder |
| **community** | `community/` | Community portal: published diagram snapshots, stars, forks (via DiagramService + UsageLimiter), comments (one reply level), reports (3 hide until an admin reviews), featuring | — |
| **activity** | `activity/` | Dashboard heatmap: one document per (user, diagram, hour) the diagram was created, edited or duplicated (`diagram_activity`, TTL 120 days; written by `DiagramService` through `record_activity`, never failing the save), summed per day in the user's time zone (`GET /activity/heatmap?days=&tz=`) | — |
| **about** | `about/` | About page facts: the repository's GitHub stars and forks (`GET /about/repository`, public), asked by the server and cached for an hour (`GITHUB_STATS_ENABLED`, `GITHUB_REPOSITORY`) | `client.py` |
| **diagram_files** | `diagram_files/` | Images of freehand diagrams, stored apart from the scene JSON (`diagram_files`: bytes + `scope` diagram/publication + `scope_id` + `owner_id`; `file_id` = SHA-256 of the bytes, unique per scope). Type from magic bytes (PNG/JPEG/WebP/GIF, never SVG), `DIAGRAM_FILE_MAX_BYTES` (3 MiB), `DIAGRAM_FILES_MAX_PER_DIAGRAM` (100, unused files older than an hour collected first). Copied on duplicate/fork/publish, deleted with the diagram, project, folder, publication and account (`copy_referenced_files` / `delete_diagram_files` take an optional `IDiagramFileRepository`) | — |
| **api_tokens** | `api_tokens/` | API keys (`dh_pat_…`, SHA-256 hash stored; per-area permissions projects/diagrams/sharing/community/ai; `permissions.RULES` maps each path to the level it needs per area — a new route reachable with keys must be added there; one that exposes a stored diagram's code also needs `diagrams` read) | — |

### Backend Module Pattern (SOLID — Required for Every CRUD Entity)

```
backend/app/api/v1/<entity>/
├── __init__.py          # Module marker
├── interfaces.py        # Abstract base classes (ABC) — repository contracts
├── repository.py        # Concrete MongoDB implementation via Beanie ODM
├── services.py          # Business logic — depends on interfaces, never on concrete repos
├── schemas.py           # Pydantic v2: Base, Create, Update, InDB (Beanie Document), Response
└── routes.py            # FastAPI APIRouter — HTTP parsing only, delegates to services
```

**Key rule**: Services depend on abstract interfaces, not concrete implementations (Dependency Inversion). Routes handle HTTP only — all logic delegates to services.

### Module Registration Checklist

When creating a new module, you MUST:

1. Register the Beanie `Document` model in `main.py` → `init_beanie(document_models=[...])`
2. Register the router in `main.py` → `app.include_router(router, prefix=settings.API_V1_PREFIX)`
3. If the module has webhook or public routes, register them as additional routers in `main.py`

### Frontend Architecture

**State & Auth**:
- Auth: `AuthContext` (React Context) with JWT in `localStorage`, auto-logout on 401
- Theme: `ThemeContext` — light/dark persisted in `localStorage` under key `theme`

**Routing** (React Router v7):
- Protected routes via `PrivateRoute` component
- Initial setup enforced by `InstallationGuard`
- Public routes (e.g., `/shared/:token`) placed outside `AuthProvider` in `App.tsx`

**API Layer** (`services/api.ts`):
- Axios instance with auth interceptor (auto-attaches `Authorization: Bearer`)
- Response interceptor handles 401 → auto-logout
- All API calls centralized in `ApiService` class

### Frontend Design System

> Full reference: **[DESIGN.md](./DESIGN.md)**. The summary below is a quick reference — DESIGN.md is authoritative for all UI/UX decisions.

**Brand**: flat purple (`bg-purple-600`, hover `700`), no gradients or glows; compact controls (36px), Inter font (bundled), `rounded-md` controls / `rounded-xl` surfaces. Dark mode: page `gray-950`, surfaces `gray-900`, borders `gray-800`.

| Purpose | Class |
|---------|-------|
| Buttons | `btn` + `btn-primary` / `btn-secondary` / `btn-ghost` / `btn-danger` / `btn-destructive` (+ `btn-sm`) |
| Fields | `input` |
| Surfaces / tags / page h1 | `card` / `badge` / `page-title` |
| Logo | `<BrandLogo />` component |
| Danger / success | `red-600` / `green-600` |
| Neutral text | `text-gray-900`, `text-gray-700`, `text-gray-500` |
| Borders | `border-gray-200` (dark: `border-gray-800`) |

**Rules**:
- All UI text uses i18n keys via `t('key')` — never hardcode strings
- Icons are inline SVGs (Heroicons-style), not icon libraries
- No external UI libraries (no Ant Design, Material UI, Chakra UI)
- TailwindCSS utility classes for all styling — no inline `style` for colors
- Custom CSS in `index.css` under `@layer components` only when Tailwind is insufficient
- Dark mode via the class-based `dark` variant (`@custom-variant dark` in `index.css`) with `dark:` variants on all components

**Key custom classes** (`index.css`):
- `.btn` + variants, `.input`, `.card`, `.badge`, `.page-title` — design system 0.9 components (see DESIGN.md §3)
- `.chat-markdown` — compact markdown for AI chat bubbles
- `.animate-slide-in-right` — slide-in animation for chat panel
- `.markdown-wysiwyg` — EasyMDE WYSIWYG overrides

---

## Domain Model

| Entity | Key Fields | Relationships |
|--------|-----------|---------------|
| **Diagram** | `content`, `diagram_type`, `config`, `user_preferences`, `is_favorite` (star; listed on the dashboard, not an edit) | belongs to Project, optionally to Folder |
| **Project** | name, owner | has many Diagrams, has many Folders |
| **Folder** | name, project_id | belongs to Project, has many Diagrams |
| **Shared Link** | token, access_type, expiration, `allow_copy_code` | references one Diagram |
| **Subscription** | plan, user_id | belongs to User, references Plan |
| **Plan** | `code` (e.g. `FREE`, `PRO`), limits, `prices` dict | has many Subscriptions |
| **AI Provider** | provider type, encrypted API key | belongs to User |
| **Chat Session** | messages, rolling summary | belongs to User + Diagram |
| **Prompt History** | prompt text, provider, model, generation_time | belongs to User |

## Features & Product Rules

### Diagram Engine
- Supported: **Mermaid** (client-side), **PlantUML**, **D2**, **DBML** (server-side via Kroki)
- Monaco Editor with Dark theme and syntax highlighting (a custom language only for D2; no autocomplete)
- Export: PNG, PDF, Markdown
- Mermaid: themes (default/dark/forest/neutral/base), layout engines (dagre/elk), visual styles (classic/handDrawn), curve types
- PlantUML: themes + skinparam. D2: themes. DBML: background only.
- Shared `DiagramConfig`: background color + pattern (plain/dots/grid)
- Viewport state (zoom, x, y) persisted per diagram — **never overwrite on load**
- Presentation mode with full-screen viewing

### AI Integration (BYOL)
- 5 providers: Google Gemini, OpenAI GPT, Anthropic Claude, DeepSeek, **MiniMax**
- Pattern: abstract `BaseAIClient` → concrete clients in `ai_providers/clients/` → registered in `clients/factory.py`
- Capabilities: generation, improvement, auto-fix, description generation, chat refinement
- API keys stored Fernet-encrypted, returned masked in responses
- `max_tokens`: 4096 for descriptions; **8192 for generate/improve and every chat reply** (reasoning models spend part of the budget thinking). A reply cut at the limit is never returned as code: the API answers 422 `response_truncated` (empty reply: 502 `empty_response`)
- Generate/improve live once in `BaseAIClient` (same prompt for every provider): English instructions, labels in the user's language, syntax reference + rules verified against the renderers in the system prompt, output as one Markdown code block, temperature 0.2. Measure prompt changes with `scripts/ai-benchmark/`
- Newer Mermaid types (mindmap, timeline, Venn, Wardley, Kanban, Ishikawa, …): `ai_providers/mermaid_reference.json` (use, rules, example per type, plus flowchart `features`: animated edges, step animation, BPMN shapes) feeds generate/improve and the chat (everything) and the fix prompt (the diagram's own type, or the features for a flowchart), via `mermaid_reference.py`. `frontend/src/utils/__tests__/mermaidReference.test.ts` parses every example and checks every `invalid` sample fails with the bundled mermaid: update the JSON when upgrading mermaid, and measure with `scripts/ai-benchmark/mermaid_types.py`
- The editor's **Fix with AI** checks a Mermaid fix with the real parser (the server can't) and asks once more with the new error before showing it
- Model catalog: `ai_providers/model_catalog.json` is the single source of truth (offered models, context windows used for chat compaction, default model per provider, whether `temperature` is accepted — Claude 5.x rejects it — and `images`: accepts image input, which enables **From image** and the image icon in the pickers). Verify new models against the provider's docs and a live call
- Auto-fix retry disabled for PlantUML and DBML (false positives). The chat retries Mermaid/D2 when the code doesn't validate (D2 with Kroki on the server; Mermaid with the real parser in the browser, which asks the model once to fix it). Both obey the per-user `auto_fix_generated` setting (default on)
- The AI chat is the only UI entry point for generating/modifying diagrams; streaming and non-streaming use the same unified system prompt, every reply gets the 8192-token budget, and a reply cut at the limit is never applied (the user gets a notice). The keyword-based `response_mode` is only a first guess: a reply with `<<<DIAGRAM>>>` markers is always handled as code, even for Explain (a block tagged with the diagram type holding a whole diagram also counts, except for Explain, whose answers quote the current diagram), so the diagram never ends up as raw text in the chat
- AI content respects `language` parameter (`es`/`en`)
- Chat code markers: `<<<DIAGRAM>>>`/`<<<END_DIAGRAM>>>` (English), `<<<DIAGRAMA>>>`/`<<<END_DIAGRAMA>>>` (Spanish); `extract_diagram_code` also tolerates malformed markers and code fences
- Strip `<think>` tags from AI responses

### Auth & Security
- JWT + BCrypt. Tokens in `localStorage`.
- Two roles: `admin`, `user` (default)
- Password policy: **min 12 chars, max 128 chars and 72 bytes** (bcrypt only uses 72 bytes; `verify` still cuts longer input so pre-0.9 passwords keep working), uppercase + lowercase + digit + special character
- Rate limiting: 10 login attempts/IP/minute. Lockout: 15 min after 5 failures.
- Session invalidation on password change (`pca` claim in JWT)
- MFA: email codes + TOTP (both active simultaneously, configurable default). 8 recovery codes. Once MFA is on, every change to it (add/disable a method, regenerate codes) goes through `MfaService` password confirmation.
- `JWT_SECRET`: the backend refuses to start with a template value (`config.py`); a new placeholder in a template or doc must match `_PUBLISHED_JWT_SECRET`.
- Session duration: 2 days without MFA, 5 days with MFA. OAuth: 5 days (MFA bypass).
- OAuth: provider-agnostic (`IOAuthProvider` interface). Google implemented. Auto-link by email: if the email was not verified yet (`UserInDB.email_ownership_proven`), linking revokes the previous password, sessions, MFA and API keys. A new flow that reads a code or link from the inbox must call `mark_email_verified`. A new provider also needs its authorize host in `OAUTH_AUTHORIZE_DOMAINS` (`frontend/src/utils/externalUrl.ts`): the browser only follows authorize, Stripe and invoice URLs from the API when they are https on an allowed host.
- Security headers: X-Content-Type-Options, X-Frame-Options, HSTS, Referrer-Policy, Permissions-Policy, Cache-Control
- Swagger/OpenAPI + stack traces disabled in production
- Sentry: conditional initialization, `before_send` sanitization (filters `Authorization`, `Cookie`, `api_key`, `password`, `token`, `secret`, `jwt`)

### Subscriptions & Billing
- Every user gets FREE plan on registration (including OAuth)
- Resource limits (`max_projects`, `max_diagrams`): `-1` or `None` = unlimited
- `max_diagrams` counts only **private** diagrams: one published and visible in the Community doesn't use a slot (a hidden one does), unless the plan sets `public_diagrams_count`. `max_public_diagrams` optionally caps publications. Unpublishing needs room for one more private diagram (403 `resource_type: "private_diagrams"`); an admin removing someone else's publication may leave them over the limit (no new private diagrams until back under). `UsageLimiter` gets the publications through `publication_source` (`subscriptions/limiter_factory.build_usage_limiter`)
- Publishing needs code that draws something (Mermaid structure, Kroki for the rest), at most `MAX_DIAGRAM_CODE_LENGTH` (100,000 characters, also enforced on every save of a text diagram and on import) and `COMMUNITY_MAX_PUBLICATIONS_PER_DAY` (20; admins exempt)
- Stripe: checkout sessions, idempotent webhooks (keyed by `event_id`), billing portal
- Multi-currency pricing via `prices` dict on plans
- Provider-agnostic payment gateway (`payment_providers/interfaces.py`; Stripe is the only implementation)

### Sharing
- Access types: `public` (open) or `protected` (access code 4–20 chars)
- Expiration: 5, 10, 30 days, or unlimited
- `allow_copy_code` controls source visibility
- Rate limiting + IP-hashed access logging

### Admin Panel
- User management: pagination, search, MFA status, plan display, Excel export
- Integrations (3 categories): Email (Resend), Payment (Stripe), OAuth (Google)
- Connection testing required before activation. One active vendor per type per category.

### Security Audit Log
- MongoDB collection with 90-day TTL auto-cleanup
- Events: login success/failure, lockout, MFA verified, password changed/reset, MFA enabled/disabled, recovery code used, admin MFA reset, admin user blocked/unblocked/deleted, account deleted, OAuth login success/failure, OAuth account linked; AI provider added/updated/removed, shared link created/updated/revoked, integration created/updated/deleted/set default, plan created/updated/deleted/price added, API token created/revoked, community published/unpublished/moderated (`audit_log.log_event_for_user_id` from the route)

## Key Invariants (Must Preserve)

1. Every new user gets the FREE plan automatically
2. Resource limits enforced server-side (never trust client)
3. API keys never appear unmasked in any API response
4. Stripe webhook processing must be idempotent (check `event_id`)
5. Viewport state must not be overwritten when loading a diagram
6. Shared link tokens must be cryptographically random and unique
7. All security-sensitive actions must emit an audit log entry
8. AI auto-fix retry is disabled for PlantUML and DBML

---

## API Endpoints

All prefixed with `/api/v1`. See Swagger UI at `/docs` for full interactive docs.

**Auth (public)**:
- `POST /users/register`, `POST /users/login`
- `POST /users/reset-password-request`, `POST /users/reset-password-confirm`

**OAuth (public)**:
- `GET /oauth/providers` — list active providers
- `GET /oauth/authorize/{provider}` — initiate flow
- `POST /oauth/callback` — handle callback

**Protected** (JWT required):
- `GET /users/me`, `PUT /users/change-password`
- `CRUD /projects`, `CRUD /diagrams`, `CRUD /folders`
- `CRUD /ai/providers`, `POST /ai/providers/{type}/test`
- `CRUD /chat-sessions`, `POST /chat-sessions/{id}/messages`
- `POST /diagrams/{id}/files` (multipart `file`; 201 new / 200 already stored), `GET /diagrams/{id}/files/{file_id}` (owner; raw image)
- `CRUD /shared-links`; public: `GET /shared/{token}/info`, `GET /shared/{token}/diagram`, `POST /shared/{token}/verify` (protected links: returns `file_token`), `GET /shared/{token}/files/{file_id}` (`?file_token=` for protected links)
- Community images: `GET /community/{publication_id}/files/{file_id}` (same visibility as the publication)
- `GET /subscriptions/me`, `POST /subscriptions/checkout`, `GET /subscriptions/billing-history`
- `GET /prompt-history`
- `CRUD /mfa` (TOTP setup, verify, recovery codes)
- Admin: `GET /mfa/admin/users` (`status=active|blocked`), `PUT /users/admin/{id}/status`, `DELETE /users/admin/{id}`, `GET /users/admin/{id}/billing`, `CRUD /admin/integrations/vendors`
- Webhooks: `POST /webhooks/stripe`

**Health**:
- `GET /` — version info + status
- `GET /health` — health check

---

## Environment Configuration

**Backend** (`backend/.env`):
```bash
JWT_SECRET=<generated-32-char-min>
MONGO_URI=mongodb://mongodb:27017
DATABASE_NAME=diagramahub
AI_ENCRYPTION_KEY=<fernet-key>   # encrypts AI keys, integration secrets and TOTP secrets

# Optional
SENTRY_DSN=
SENTRY_TRACES_SAMPLE_RATE=0.1
SENTRY_ENABLE_LOGS=True
```

**Frontend** (via docker-compose or `.env`):
```bash
VITE_API_URL=http://localhost:5172
VITE_SENTRY_DSN=
VITE_APP_ENV=development
VITE_APP_VERSION=0.10.0
```

---

## Internationalization (i18n)

- **Framework**: i18next + react-i18next
- **Languages**: Spanish (default), English
- **Files**: `frontend/src/i18n/locales/es.json`, `en.json`
- **Rule**: ALL UI text uses `t('key')` — never hardcode strings
- **New text**: add keys to BOTH `es.json` and `en.json`
- Language preference persisted in `localStorage` under key `language`
- AI-generated content accepts `language` parameter (`es`/`en`)

Key sections in translation files: `common`, `nav`, `auth`, `validation`, `dashboard`, `project`, `diagram`, `profile`, `settings`, `editor`, `errors`.

---

## Testing Architecture

### Backend Tests (`backend/tests/`)

- **Framework**: pytest + pytest-asyncio (mode: `auto` — no `@pytest.mark.asyncio` needed) + pytest-cov + Hypothesis
- **Test DB**: Isolated `diagramahub_test` database, dropped after each test (function scope)
- **Fixtures** (`conftest.py`): `test_db`, `client` (async httpx.AsyncClient), `authenticated_client`, `user_data` (Faker)
- **Markers**: `@pytest.mark.unit`, `@pytest.mark.integration`, `@pytest.mark.slow`, `@pytest.mark.property`
- **Coverage**: enabled by default (`--cov=app`), skip with `--no-cov`. The full suite enforces a **60% floor** (`--cov-fail-under=60`; measured 74.05% on 2026-11-26). Subset runs (`-m unit`, `-k ...`) are deliberately exempt: a partial suite cannot reach a whole-project floor, so keep the floor in the full-run command instead of `addopts`. Raise it as new tests land.
- Tests mirror module structure under `tests/api/v1/`

### Frontend Tests

- **Vitest** (`pnpm test` / `vitest run`, config in `vitest.config.ts`) for **pure utilities only**: tests live in `src/**/__tests__/*.test.ts` (e.g. `sketchToMermaid`). Node environment, no DOM rendering.
- UI behaviour is verified with example-based checks or manual/Playwright runs against the dev stack

---

## Data Flow

```
React (Frontend) → Axios (api.ts) → FastAPI Routes → Services (business logic) → Repository (Beanie) → MongoDB
```

---

## Adding New Features

### Creating a Backend Module

1. Create `backend/app/api/v1/<entity_name>/` with 5 files: `__init__.py`, `interfaces.py`, `repository.py`, `services.py`, `schemas.py`, `routes.py`
2. Define Beanie Document in `schemas.py` (extends `Document`)
3. Define abstract interface in `interfaces.py` (extends `ABC`)
4. Implement repository in `repository.py` (implements interface)
5. Implement service in `services.py` (depends on interface, not repository)
6. Define routes in `routes.py` (FastAPI APIRouter, delegates to service)
7. Register Document in `main.py` → `init_beanie(document_models=[...])`
8. Register router in `main.py` → `app.include_router(router, prefix=...)`
9. Write tests in `tests/api/v1/<entity_name>/`

### Adding an AI Provider

1. Create client class extending `BaseAIClient` in `ai_providers/clients/`
2. Register in `clients/factory.py` → `_clients_map`
3. Add frontend UI in provider configuration
4. Add provider type to `AIProviderType` enum (backend + frontend)
5. Add its models to `backend/app/api/v1/ai_providers/model_catalog.json` (context window, `listed`, one `recommended`, `supports_temperature`, `images`) and the same `listed` models (with `images`) to `AI_PROVIDER_MODELS` in `frontend/src/types/ai.ts` — a Vitest test fails if they differ
6. Add translations in `es.json` + `en.json`

### Adding a Frontend Page

1. Create page component in `pages/`
2. Add route in `App.tsx`
3. Add API methods to `services/api.ts`
4. Add types in `types/`
5. All text via i18n keys, added to both `es.json` and `en.json`

---

## Versioning

SemVer 2.0.0: `MAJOR.MINOR.PATCH`. Current: **0.10.0**.

| Bump | When |
|------|------|
| PATCH | Fixes, polish, internal refactors, prompt tweaks — no new capability |
| MINOR | New backwards-compatible feature or capability |
| MAJOR | Breaking changes to API, data structures, contracts |

Release notes in `docs/{es,en}/release-notes/{VERSION}.md`. CHANGELOG in English (Keep a Changelog format). Git tags without `v` prefix (e.g., `0.5.0`).

**Before merging any release, run `bash scripts/check-version.sh <VERSION>`.** It fails closed against every file that carries the version (code, config, docs, release notes, mkdocs nav, CHANGELOG). A `FAIL` means a version file was missed — fix it before the merge. The complete release checklist lives in `VERSIONING.md`; if a new file starts carrying the version, add it to both the checklist and the script.

---

## Code Quality Standards

- **Type hints**: All Python functions must have type hints
- **Validation**: Pydantic models for all API inputs/outputs
- **Async/await**: Consistent throughout backend
- **Error handling**: FastAPI HTTPException for API errors
- **Naming**: snake_case (Python), camelCase (TypeScript)
- **Testing**: Write tests for all new endpoints
- **Test credentials**: Never hardcode passwords or secret-looking credentials in tests/scripts. Reuse `backend/tests/utils/security.py` helpers such as `generate_test_password()` and the shell helpers in `scripts/test-helpers.sh`.
- **Documentation**: Docstrings on all functions and classes
- **One entity = one module folder** — never mix entities

---

## Troubleshooting

| Issue | Check |
|-------|-------|
| Port conflicts | Backend 5172, Frontend 5173, MongoDB 27017 |
| TailwindCSS | v4, configured in `src/index.css` (no `tailwind.config.js`, no PostCSS); built by `@tailwindcss/vite` |
| Test failures | `docker-compose ps` to confirm MongoDB is running. Tests use `diagramahub_test` DB |
| Hot reload not working | Verify volume mounts in `docker-compose.yml`, restart containers |
| Sentry not reporting | Ensure `SENTRY_DSN` / `VITE_SENTRY_DSN` is set; Sentry is conditional |
| i18n key showing as raw text | Key missing from `es.json` or `en.json`, or path incorrect |

---

## Documentation Links

- **Swagger UI**: http://localhost:5172/docs
- **ReDoc**: http://localhost:5172/redoc
- **Documentation site**: https://diagramahub.github.io/diagramahub/ (MkDocs Material, ES/EN; built and published by `.github/workflows/docs.yml`, preview it locally with `mkdocs serve`)
- **README.md**: Public project overview
- **INSTALL.md**: Installation + production deployment
- **STRIPE_QUICKSTART.md**: Stripe setup
- **CHANGELOG.md**: Version history (English)
- **backend/README.md**, **frontend/README.md**: Layer-specific docs

---

License: Apache 2.0 — see LICENSE file.
