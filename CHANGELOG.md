# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/)
and this project adheres to [Semantic Versioning](https://semver.org/).

## [0.10.1] - 2026-12-30

Smaller improvements: a redesigned shared view, templates in the new diagram dialog, copy as image and an API key expiry warning, plus minor dependency updates. Rebuild the images; no migrations. See `docs/en/release-notes/0.10.1.md`.

### Added
- **Shared view:** one header (title, type tag, author, Description and Code toggles, copy link, full screen); a canvas that fits on open and refits when the space changes, with wheel, trackpad and touch pinch, floating zoom buttons and keys; a resizable tabbed side panel beside the diagram (bottom sheet on phones) whose width is remembered.
- **Shared view:** the description gets a reading width, reading time, copy and an "On this page" list from three headings; the code is a static colored view with line numbers, wrap, text size, copy and download instead of a read-only Monaco editor.
- **Editor:** "Start with" templates in the new diagram dialog (Mermaid flowchart, sequence, classes, ER, states, Gantt; PlantUML use cases, components, activity; D2 architecture; DBML online store), "Basic" selected by default.
- **Editor:** "Copy image to clipboard" for the PNG export (same options and resolution as the download; hidden where the browser cannot copy images).
- **API keys:** "Expires in N days" / "Expired" tags and a notice above the list for keys with 7 days or less left.
- **Dashboard:** the diagrams-by-type donut uses the type tag colors, a fixed order, gaps, hover details and a legend.

### Fixed
- The shared view labelled DBML code `diagram.mmd` with Mermaid colors, cut off large diagrams on open and had no zoom on phones.
- A failed PNG export left a hidden html2canvas container in the page.
- Render errors used the ⚠️ emoji and a different markup per screen; one `renderErrorHtml` block (SVG icon, dark mode, `role="alert"`) now serves all of them. The Community card dropped 💬.

### Security
- es-toolkit pinned to 1.54.0 through a pnpm override (GHSA-mc5p-3gj7-h877, via Mermaid 12.4.1).
- pip-audit ignores CVE-2026-137940 (Pillow `ImageMath`, no fix released; Pillow only comes in through `qrcode` for the MFA QR code).
- Mermaid `%%` comments are stripped with `split` instead of a regex (CodeQL alert 68).

### Changed
- Backend: FastAPI 0.168.4, Uvicorn 0.58.0, PyMongo 4.20.3, python-multipart 0.0.37, google-genai 3.12.0, Stripe 17.2.0, Resend 2.61.0, pyotp 2.12.5, qrcode 8.3.1, Sentry SDK 3.1.0, and dev tools.
- Frontend: @sentry/react 11.29.0, axios 1.23.0, DOMPurify 3.5.2, i18next 27.2.16, react-i18next 18.0.4, react-router-dom 7.18.8, Vite 8.4.5, ESLint 10.17.0, typescript-eslint 8.77.0, and other dev tools.
- The documentation workflow builds with Python 3.13.
- `codeFileExtension` (utils/diagramTypes) replaces four copies of the per-type source extension.

## [0.10.0] - 2026-12-18

Redesigned AI chat, presentation mode with folders and drawing tools, honest editor save status, API key rename and rotation, and the pending major upgrades. See the upgrade notes in `docs/en/release-notes/0.10.0.md` (MongoDB 9.0 and `featureCompatibilityVersion`).

### Added
- **AI chat:** proposal cards (change summary, line diff, larger preview, Apply / Discard, Undo after applying, "apply again"), three-step progress (thinking, generating, done) with elapsed time and Stop, an empty state with suggestions, quick-action chips with their full labels, typing while a reply streams, "jump to latest".
- **AI chat:** the history tells the model which proposals were applied or discarded; corrective retries also cover PlantUML and DBML (checked with Kroki) and quote the renderer's error with the lines around it; SSE phase events carry a stable step id and the retry attempt.
- **Presentation:** a deck selector (whole project or any folder, `?folder=`), "Present from here", a cover slide and a title slide per folder, the current slide in the URL (`?slide=`), overview grid, shortcuts help, blackout, timer, zoom and pan, swipe on touch.
- **Presentation:** a single floating toolbar; pen (7 colors, 3 sizes), highlighter, laser pointer and eraser anchored to the diagram, with undo and "clear this slide"; description beside or below the diagram with a text size, toggled with D.
- **Editor:** save status (unsaved, saving, saved, couldn't save with retry) in the status bar and the description panel; Ctrl/Cmd+S; error markers on the offending line with "Error on line N"; text size and line wrap in the code panel; Mermaid and DBML highlighting; description word count and a warning near the 50,000-character limit.
- **API keys:** `PATCH /api-tokens/{id}` renames a key (name only); `POST /api-tokens/{id}/rotate` revokes it and issues a replacement in one atomic update matched on the current hash (409 on a concurrent rotation), keeping the id, name, permissions and lifetime. Audited as `api_token_renamed` / `api_token_rotated`.
- **UI:** every modal closes on Escape and keeps focus inside (`useDialogA11y`); per-page browser tab titles; the New diagram dialog uses the explorer's type tags (`DiagramTypeBadge`).
- `scripts/ai-benchmark/chat_v2.py`: the real chat on 60 conversations.

### Fixed
- The chat stream timeout discarded the first token after a long reasoning phase; one idle timeout now fails only after 120 s without data (180 s for non-streamed corrective calls).
- A failed save and an edit waiting for the debounce both showed "No changes".
- Applying a chat proposal or an AI description raced the autosave (the proposal could be stored without the theme config); both go through the autosave queue now.
- The preview rendered on every keystroke (one Kroki request per key for PlantUML, D2 and DBML).
- The hand-drawn seed changed on every recompute, so unrelated changes saved the diagram again.
- Description text past 50,000 characters was dropped silently.

### Changed
- **Database:** MongoDB 9.0 in `local-full` and the CI (8.2 reached end of life on 2026-07-31).
- **Backend:** stripe 17.1 (API version `2026-11-18.endive`, webhooks read both shapes), sentry-sdk 3.0.2 (explicit `LoggingIntegration`, restrictive `data_collection` and a frame-variable denylist), cryptography 51.0, uvicorn 0.56, httpx 0.29, FastAPI 0.166.
- **Frontend:** Tailwind CSS 4.3 configured in CSS with `@tailwindcss/vite` (no `tailwind.config.js` or PostCSS); Node 26 in the image and the CI, with pnpm installed through npm at the `packageManager` version; `@types/node` 26.
- Mermaid prompt: a one-line index of the newer types plus only the syntax the request needs (~41 % fewer tokens per turn).
- The chat's progress shows "validating" as part of "generating"; a corrective retry shows "fixing a syntax error".
- Docs: Tailwind CSS 4, MongoDB 9 and PyMongo across the development, installation and self-host pages.

### Removed
- `frontend/tailwind.config.js` and `frontend/postcss.config.js`.

## [0.9.3] - 2026-12-16

Release focused on security improvements, recommended for every installation. See the upgrade notes in `docs/en/release-notes/0.9.3.md`.

### Security
- Stricter validation of account registration and session tokens.
- Once MFA is on, adding a method and regenerating the recovery codes also need the password.
- Linking Google to an account with an unverified email renews its access: previous password, sessions, MFA and API keys are revoked (`UserInDB.email_verified`). Administrators and accounts that are already linked are not affected.
- Kroki 0.38.0, with its latest security updates, on an internal network (`kroki-network`).
- The backend asks for its own `JWT_SECRET` instead of a template value and warns under 32 characters; `install.sh` no longer prints it.
- `local-full` publishes MongoDB on `127.0.0.1` only.
- Better handling of user text in the Excel export of users and the prompt history search.

### Fixed
- The authenticator app setup can be cancelled when it fails at the start.

### Changed
- `POST /diagrams/render` only accepts `plantuml`, `d2` and `dbml`.
- D2 icons are embedded by the backend (`diagrams/d2_icons.py`), because Kroki 0.38.0 leaves them as links: only from `icons.terrastruct.com`, with limits on size, number and time.
- **Backend**: FastAPI 0.165.2, Starlette 1.10, pymongo 4.20.2, google-genai 3.8, bcrypt 5.1, websockets 17.4, uvloop 0.24, sentry-sdk 2.78, resend 2.57, stripe 11.6.1, pyotp 2.12.4, and the rest of the lockfile within its ranges.
- **Frontend**: mermaid 12.4.1, dompurify 3.5.1, axios 1.22, @sentry/react 11.25, i18next 27.2.11, react-router-dom 7.18.7. Dev: vite 8.4.2, vitest 5.1.2, eslint 10.16, typescript-eslint 8.75.
- Automatic dependency updates wait 7 days after a version is published.

### Removed
- `react-color` and its types (unused).

## [0.9.2] - 2026-11-26

### Added
- **Freehand whiteboard: smoother, touch and pen.**
  - One paint per animation frame, elements outside the view skipped, coalesced pointer samples for strokes, and undo steps that share unchanged elements.
  - Whiteboards no longer mount the code editor, which re-parsed the whole scene on every change.
  - Measured with 3000 elements and 4× CPU slowdown: freezes went from 4–8 s to under 0.5 s, memory from 650 to 95 MB, and median paint time from ~20 to ~2 ms.
  - Pointer events with capture: one finger draws, two fingers pan and pinch to zoom, a double tap edits, and a stroke or drag that leaves the canvas continues.
  - Pan and zoom are saved as viewport state, apart from the scene, and the view after fitting (F) survives a reload.
- **Sticky notes** (tool N):
  - a click drops a 200×200 note, a drag sizes it, and it opens for typing;
  - six colours, and the text shrinks to fit;
  - arrows bind to them;
  - the exact conversion makes them a flag-shaped Mermaid node.
- **Labels wrap inside shapes** (rectangles, diamonds, ellipses, notes), also while typing. Enter edits the selected shape.
- **Images on the whiteboard**:
  - paste, drop, or the toolbar's **Image** button; PNG, JPEG, WebP and GIF, never SVG;
  - the browser shrinks them to 2048 px and re-encodes them (metadata dropped);
  - they keep their proportions and accept bound arrows;
  - they are shown in PNG export, shared views (public and protected), embed, presentations and the Community.
- **Image storage**: the new `diagram_files` module. Each image is identified by the SHA-256 of its bytes, and its type is read from the bytes.
  - Owner routes: `POST /diagrams/{id}/files` and `GET /diagrams/{id}/files/{file_id}`.
  - Shared links: `GET /shared/{token}/files/{file_id}`; protected links get a 12-hour `file_token` from `/verify`.
  - Community: `GET /community/{publication_id}/files/{file_id}`.
  - Images are copied on duplicate, fork and publish, and deleted with their diagram, folder, project, publication and account.
  - Settings: `DIAGRAM_FILE_MAX_BYTES` (3 MiB) and `DIAGRAM_FILES_MAX_PER_DIAGRAM` (100; unused files are collected first).
- **Copy and paste through the system clipboard**:
  - elements travel between diagrams, tabs and windows, images with their bytes;
  - groups and arrow bindings survive among the copies;
  - plain text from another app is pasted as a text element.
- **Miro-style connectors**: a selected shape, note or image shows a dot outside each side; dragging one pulls out an arrow bound to both elements.
- **Convert a section of the sketch**: **Convert to diagram** (selection panel and context menu) and **Convert sketch…** open a dialog with:
  - a picture of the scope: the selection, with the arrows between its elements and whole groups, or the whole whiteboard;
  - the target: Mermaid, PlantUML or D2;
  - the method:
    - exact: no AI, Mermaid only, and it reports nodes, links and what is left out;
    - AI from a picture of the section, plus its texts and links read from the canvas (new optional `sketch_context` on `POST /ai/diagram-from-image`, treated as data in the prompt).

  The result is previewed before the new diagram is created.
- **Project and folder ZIPs carry sketch images** once each, under `.files/<sha256>.<ext>`. On import they are checked: the hash must match, and the type, size and per-sketch limit must pass, otherwise the image is skipped with an `image_skipped` warning. Older ZIPs still import.

### Security
- **URLs from the API:** URLs that the browser follows (Stripe Checkout, billing portal, invoices, OAuth authorize) must be https on an allowed host (`utils/externalUrl.ts`). Invoices open with `noopener`. `?next=` also rejects control characters and whitespace.
- **SVG sinks** sanitize where they write: project PDF, Community thumbnails and viewer, shared view.
- **Kroki:** the client refuses diagram types outside the supported list before building the request path.
- **Access codes** for protected links use `crypto.getRandomValues`.
- **AI chat errors:** the chat no longer shows the raw text of internal errors to the user; they get a generic message and the traceback stays in the server log.
- **Log forging:** request data is neutralized before logging (`app.core.log_safety.log_safe`), so line breaks can't forge log entries.
- **Test secrets:** tests use the security helpers instead of literal keys, tokens and passwords. `.env.example` Mongo URIs use placeholders.

### Fixed
- Finishing a text edit with Enter reopened the editor.
- A note's colour or an image's transparent stroke carried over to the next shape.
- Choosing a tool kept the selection; the style panel covered the gesture and clipped its options.
- The reasons for skipped elements in the exact conversion read correctly in the singular.
- Dev environment: the frontend container mounts its whole folder. Single-file mounts served stale files after a checkout, and lint and two Vitest files failed in the container.

### Changed
- **Backend**: FastAPI 0.165, pymongo 4.20.1, pydantic 2.14.4, python-multipart 0.0.34, google-genai 3.6.1, resend 2.55, pyotp 2.12.1. Dev: ruff 0.17.6, faker, hypothesis.
- **Frontend**: @sentry/react 11.16, i18next 27.2.3, i18next-browser-languagedetector 8.3.1, react-i18next 18.0.3, react-router-dom 7.18.6. Dev: autoprefixer 10.7, typescript-eslint 8.73, vitest 5.1.1.
- **Docs site**: certifi 2026.11.20, urllib3 2.8.0.
- **CodeQL maintenance alerts cleared**:
  - best-effort lookups log a warning;
  - dead code removed;
  - awaits moved out of asserts;
  - the obsolete `backend/test_config_embedding_manual.py` removed.
- Routes can set their own `Cache-Control`: images are cacheable and the rest stays `no-store`.

## [0.9.1] - 2026-11-22

### Security
- Frontend base image moved to `nginxinc/nginx-unprivileged:1.31-alpine` (nginx 1.31.7): fixes CVE-2026-113425, CVE-2026-121810, CVE-2026-123007, CVE-2026-123633, CVE-2026-118899 and CVE-2026-123634, the known issue of 0.9.0 (1.30.7 is still not published). The CI Trivy scan passes again.

### Changed
- pyotp 2.12.0 (requires TOTP secrets of at least 112 bits and intervals of at most 120 s; DiagramaHub generates 160-bit secrets with 30 s intervals, so existing MFA setups keep working).

## [0.9.0] - 2026-11-20

### Added
- **Community portal** (`community` module, sidebar → Community): publish one of your text diagrams from a two-pane dialog (the diagram's description in a Markdown editor; category, up to 5 tags as chips, comments switch; a publication always stays in sync with its diagram's title, code and description; everything published is public under CC BY 4.0 and can be forked), a **Public** marker on published diagrams in the folder explorer, next to the editor's title and in the dashboard's recent diagrams (`GET /community/my-published`), browse (explore, featured, my stars, my publications; search, type, category; trending, stars, forks, newest), star, fork into your project (plan limit applies; attribution in the fork's description; every fork is recorded, and a published fork links back to its original), public comments with one level of replies, reports (3 hide the content until an admin reviews it) and admin moderation (feature, hide, restore, delete). Browsing, publication pages and comments are public (no sign-in needed; `COMMUNITY_PUBLIC=False` closes them): actions that save open a sign-up / sign-in prompt and bring the visitor back afterwards (also through MFA, OAuth and onboarding). Replaces the "coming soon" dialog.
- **Diagram from an image**: "From image" in the AI chat turns a whiteboard photo, a screenshot or a sketch (PNG/JPEG/WebP, up to 4 MB) into code of the current diagram's type, with optional instructions and a preview before applying. `POST /ai/diagram-from-image`; Gemini, OpenAI and Claude (others answer 422 `images_not_supported`). The image type is read from its bytes.
- **Search in the content**: the explorer also lists diagrams whose code or description contains the text (highlighted snippet; sketch texts for freehand) and filters by type (MMD/PUML/D2/DBML/DRAW). `GET /diagrams/search` (literal, case-insensitive).
- **Embed and QR for shared links**: opt-in `allow_embed` per link and a minimal public `/embed/<token>` view (protected links ask for the code inside the frame); the share dialog shows the `<iframe>` snippet and a downloadable QR code.
- **Present a folder or the whole project**: full-screen slides in the explorer's order (arrows/space/page keys, Home/End, N for notes, F for full screen, Esc back to the editor).
- **PDF of a project or a folder**: cover with contents, one A4 landscape page per diagram (with descriptions when asked), built in the browser (sketches not included).
- **API Keys** (`api_tokens` module, sidebar → API Keys): `dh_pat_…` keys shown once (SHA-256 stored), 30/90/365 days or no expiry, last use, and per-area permissions: projects, diagrams, sharing, community (none/read/write) and AI (none/use). `api_tokens/permissions.RULES` maps each path to the area and level it needs (fork: community + diagrams; import: projects + diagrams; reading a project or a folder, exporting, AI fix, publishing and creating a shared link also need diagrams read, since they expose the diagrams' code; `/community/admin…` and everything outside the rules never); a missing permission answers 403 with `needs`. The page has two tabs: the keys, and the documentation with cURL/JavaScript/Python examples (list, read, update code and description, make public/private, share/stop sharing), an endpoint reference and **Copy for AI** / **Download .md**: the whole API context as Markdown for an agent (Claude, Codex…), without any key. Keys with the old global `read`/`write` scope keep working.
- **The AI knows the newer Mermaid types** (mindmap, timeline, quadrant, journey, requirement, C4, sankey, xychart, block, packet, kanban, architecture, radar, treemap, Venn, use case, swimlanes, agentflow, Ishikawa, Cynefin, Wardley, tree view, event modeling, railroad): `ai_providers/mermaid_reference.json` gives each one its use, the rules that prevent the usual mistakes and one example, and the flowchart extras the models never used: animated edges (`e1@{ animate: true }`), the step-by-step animation of 12.3 (`e1@{ step: 1 }`, `stepNumbers`) and BPMN shapes. Generate, improve and the chat get every type; the fix prompt, the diagram's own. A Vitest test parses every example (and checks every invalid sample fails) with the bundled mermaid. Measured with the new `scripts/ai-benchmark/mermaid_types.py` (DeepSeek / Gemini): a requested newer type is used and renders 23/24 times each (before: 0 and 3, nearly everything came back as a flowchart); fixes of those types 14/14 (before 10/14); classic Mermaid unchanged (10/10). Asked for moving arrows, a step-by-step animation or BPMN, both models now use them 12/12 (before 0/12); classic requests get no animation they didn't ask for.
- **Prompt history in the chat**: prompts that produce a diagram are saved (deduplicated) and the chat's History button searches, reuses and removes them.
- **Encryption key rotation**: `AI_ENCRYPTION_KEY_PREVIOUS` (MultiFernet) and `scripts/rotate_encryption_key.py` (dry run by default) re-encrypt AI keys, integration credentials and TOTP secrets.
- **CI** (GitHub Actions): backend ruff/black/pytest with the coverage floor against MongoDB and Kroki, pip-audit; frontend lint/Vitest/build/`pnpm audit --prod`; Trivy scans of both images; CodeQL; Dependabot.

- **Model catalog updated (verified 2026-11-18)**: Gemini lists `gemini-3.8-flash` (recommended), `gemini-4-carbon`, `gemini-4-hydrogen`, `gemini-3.6-flash` and `gemini-3.5-flash-lite` (the new ones tried live with this app's client); `gemini-3.7-flash` and `gemini-3.5-flash` (Google now routes them to 3.8 and 3.6) and `gemini-3.1-pro-preview` are no longer listed. OpenAI lists `gpt-6-luna` (recommended), `gpt-6.2-sol`, `gpt-6.2-astra` and `gpt-6.1-terra`; Claude lists `claude-sonnet-5-5` (recommended), `claude-opus-5-5`, `claude-fable-5-2` and `claude-haiku-5-5`. Models no longer listed stay in the catalog, so saved configurations keep working (shown as retired); corrected context windows of `gpt-5.5` and `gpt-5.4-mini`.
- **Diagram from image follows the model**: the catalog marks which models read images (`images`); the chat's model picker shows an image icon next to them and the provider dialogs say "reads images"; **From image** is enabled only with such a model (otherwise disabled, with the reason) and now uses the model picked in the chat (it used the provider's configured model); the server refuses a model without image input with `images_not_supported` and the model.
- **From image shows its progress**: three steps (upload with real progress, the AI reading the image and writing the code, the preview), a line sweeping the picture, elapsed seconds, hints that follow the wait (with a notice that reasoning models can take up to 2 minutes), **Cancel conversion** (aborts the request) and "Done in N s"; static when the system asks for reduced motion.

- **Admin plans page redesigned**: one card per plan (price, other currencies, limits with "unlimited" spelled out, active subscribers, payment-gateway status), a summary (active plans, subscribers, active paid plans), a warning listing paid plans nobody can pay for yet with a link to Integrations, an accessible **Available** switch, currencies on the card, loading skeletons and an empty state. The plan and currency forms are accessible dialogs (Escape, focus) and every text is in Spanish and English (they mixed hardcoded Spanish and English).

- **Dashboard: activity, Community impact and favorites.** An activity map of the last 12 weeks (different diagrams worked on per day in the user's time zone, active days, current and longest streak; hover detail and a screen-reader table): the new `activity` module notes each diagram created, edited or duplicated per hour (`diagram_activity`, kept 120 days; viewport saves don't count) and fills older days from the diagrams' own dates (`GET /activity/heatmap`). **Community impact** sums the stars, forks, views and comments of the user's publications, the stars of the last 30 days and the top publication (`GET /community/me/impact`). **Favorites**: star a diagram next to its title in the editor or from its file-browser menu (`PUT`/`DELETE /diagrams/{id}/favorite`, doesn't touch `updated_at`); the dashboard lists them in a table, most recently edited first, with unstar and undo (`GET /diagrams/favorites`). The Community page opens a tab from `?tab=`.
- **About page focused on GitHub stars**: a star card in the hero (the repository's live count, or "be one of the first" while it's small) with a **Star it on GitHub** button, why a star matters and how to give it. The numbers come from the new public `GET /api/v1/about/repository` (`about` module), which asks GitHub from the server and caches them for an hour, so the CSP stays closed and an offline instance only hides them (`GITHUB_STATS_ENABLED`, `GITHUB_REPOSITORY`).
- **Dashboard cards lead somewhere**: Projects opens the projects list, Last activity opens the most recently edited diagram and Plan opens the subscription; with a limited plan the counters say "of N".
- **Public diagrams don't count toward the plan's diagram limit** (configurable per plan). `max_diagrams` counts only private diagrams; one published and visible in the Community frees its slot, while a publication hidden by moderation counts as private. Plans get `public_diagrams_count` (off by default: on, every diagram counts) and an optional `max_public_diagrams`, both in the admin plan form and card. Unpublishing needs room for one more private diagram (403 `private_diagrams`; the publish dialog and the publication page disable **Remove from the Community** and say why). Over the limit (downgrade, expired subscription, a removal by an admin or moderation, a lower plan limit) nothing is deleted or locked: the user can edit, delete and publish, but not add private diagrams or unpublish. Anti-abuse: publishing needs code that draws something (Mermaid structure, the Kroki renderer for PlantUML, D2 and DBML), at most 100,000 characters (`diagram_too_large`, also enforced when saving any text diagram and skipped on import), and `COMMUNITY_MAX_PUBLICATIONS_PER_DAY` (20 by default; admins exempt). `GET /subscriptions/usage` returns `public`, `public_counts` and `public_limit`; the subscription usage, plan features, plan picker, dashboard card and limit dialog show private and public diagrams apart, and the limit dialog says publishing frees a slot. Guides: Self-host → Plans and limits (Public diagrams), Community, Configuration.
- **User administration**: Administration → Users is a compact table (user, plan with a **Paid** mark, usage, MFA, last sign-in, status) with search, an **All / Active / Blocked** filter and a detail side panel: summary (account, usage by type, connected AI models, MFA with disable), payments (current plan, next charge, total paid per currency, the payment provider's invoices, subscription history) and a danger zone. **Block** (optional reason, seen only by admins) stops sign-in with a password or Google and ends open sessions and API keys on their next request (401 `Account disabled`; the app returns to sign-in with "Your account is blocked"); the subscription is kept. **Delete** (retype the email) removes the account and all its data, cancelling an active paid subscription with the payment provider first; if that fails, or there's no provider, nothing is deleted. An admin can't block or delete their own account. `PUT /users/admin/{id}/status`, `DELETE /users/admin/{id}`, `GET /users/admin/{id}/billing`, `GET /mfa/admin/users?status=`; audited as `admin_user_blocked`, `admin_user_unblocked`, `admin_user_deleted`. Guide: Self-host → Users.

### Fixed
- Settings showed each AI key masked from its encrypted value (always `gAAA...`), so keys couldn't be told apart: the mask now comes from the key itself (`AIza...xyz`), and a key that can't be decrypted shows `***`. The AI integrations are compact cards in a grid instead of full-width rows.
- Mermaid 12.3 diagrams were rejected by the server's structural check (used by the chat's auto-fix retry, AI conversion and AI fix), which only knew the Mermaid 10 headers, didn't skip YAML front matter and counted every `end` as closing a `subgraph` (so sequence diagrams with `loop`/`alt` failed). One list of headers (`diagrams/mermaid_types.py`, every detector of Mermaid 12.3: `venn-beta`, `usecase-beta`, `swimlane-beta`, `architecture-beta`, `ishikawa-beta`, `wardley-beta`, `cynefin-beta`, `treeView-beta`, `railroad-*`, `eventmodeling`, `agentflow-beta`, `treemap`, `radar-beta`, `kanban`, `block`, `packet`, C4…) now serves the validator, project import, the chat's code extraction and the fix prompt; subgraph balance is checked only in flowchart/graph/swimlane. The editor's check no longer keeps its own list: Mermaid's parser decides.
- A diagram with its own YAML front matter (`config:` such as `flowchart.stepNumbers` or `mindmap.colorBy`) failed in the editor, which put its own front matter (to render) or its init block (on save) in front of it. The editor's settings now go after the diagram's front matter as an init block, without the keys the front matter sets.
- Every mindmap failed in the editor ("Cannot read properties of null"): the editor wrote `layout: elk`, which forces ELK on mindmaps. The default layout is no longer written (Mermaid 12 already uses ELK where it applies); `migrate_mermaid12` no longer adds it and removes it from blocks that name it.
- Fixing and converting with AI failed with reasoning models (e.g. `deepseek-flash`): they used the provider's general output limit (2048 by default), the model spent it all thinking and answered nothing ("could not extract JSON"). They now get the same budget as generating (`CODE_MAX_TOKENS`, 8192), a reply cut at the limit says so, and the fix prompt lets code without errors come back unchanged (a valid diagram made the model search until the limit).
- Turning off a plan's switch ("stop offering") deleted it permanently, and archived it in the payment gateway, when it had no subscribers: it called the delete endpoint. It now only marks the plan unavailable; **Delete** is the separate trash button.
- The plan form showed the other currencies' prices when editing but never saved changes to them; they're now managed on the plan's card, which saves them.
- Admin pages (plans, users, integrations): on mobile the menu button covered the page title.
- Dashboard: "Last activity" ignored diagram edits (it used the projects' dates), the plan card said "Free" when the user had no subscription loaded (it now reads the real plan, e.g. Administrator), and PlantUML and Mermaid shared the same green in the diagram chart.
- **From image** never reached the server with its image: the request went out as JSON (the API client's default `Content-Type`), which drops the file, so it always failed with 422. It's now sent as `multipart/form-data`, like project import.
- **Fix with AI** in the editor showed (and let you apply) a Mermaid fix that still didn't render: the server can only check Mermaid structurally. The editor now parses the fix with mermaid, asks once more with the new error, and says so if it still fails. It also sends the interface language instead of always Spanish.
- The chat applied the explanation as code (or kept a stray ```` ``` ```` and the text after it in the code) when a reply closed a code block it hadn't opened or omitted `<<<END_DIAGRAM>>>`; the code now ends at its closing fence.
- `scripts/ai-benchmark/` failed since the move to PyMongo (it imported Motor) and the chat benchmark's session no longer passed the ownership check.
- The Markdown description editor's toolbar showed blank buttons: its icons came from Font Awesome on a CDN, which the Content Security Policy blocks. It now uses inline icons, with translated tooltips, and the editor's texts are translated.
- Wheel zoom in the editor, the preview and the shared view called `preventDefault()` from React's passive `onWheel` ("Unable to preventDefault inside passive event listener") and the page could scroll while zooming; it now uses a native non-passive listener (`useNonPassiveWheel`).
- A route chunk that failed to load (network, a deploy that replaced it) broke that route until a manual reload, because the failed import was cached, and the error blanked the whole app. The import is retried, and a route error boundary shows a translated message with a reload button (after a deploy it reloads once by itself).
- The language menu opens downwards when there's no room above it (top headers) and stays inside the screen near the right edge.
- The subscription page's usage card and plan picker had hardcoded English and Spanish texts (and English prices); they are translated and localized now.
- Diagram descriptions looked raw: inline code kept its backticks (the typography plugin adds them), Community cards showed the Markdown source, and the editor's description preview didn't render tables. One `MarkdownPreview` (GFM, inline code as a chip, a compact one-paragraph form for cards) now renders them in the shared view, folder presentations, the Community page and cards, and the editor.

### Security
- Audit log for sensitive actions outside authentication: AI providers, shared links, integrations, plans and API tokens (invariant #7).
- The production frontend sends a Content-Security-Policy by default, built at start from `VITE_API_URL` and the Sentry DSN (`CSP_CONNECT_SRC_EXTRA`, `CSP_EMBED_FRAME_ANCESTORS`, `CSP_ENABLED=false`); only `/embed/` can be framed. `csp.conf.example` was removed.
- Passwords are limited to 72 bytes (bcrypt's real limit; bcrypt 5 rejects longer input). Existing longer passwords keep working.
- Sentry 11 is configured to keep sending no personal data (it collects everything that isn't configured).
- The production backend image installs with pip 26.3 and then removes pip: nothing installs packages at runtime, and pip vendors msgpack, urllib3 and setuptools (`pkg_resources`) versions with advisories (Trivy).
- A profile picture is shown only when it is a raster image data URL (PNG, JPEG, GIF, WebP, AVIF, BMP) or an https URL, and uploads accept only those types (SVG can carry scripts).
- Logs no longer include user-provided values when an audit entry or a diagram's activity can't be written (log injection).
- Known issue: the frontend base image (`nginxinc/nginx-unprivileged:1.30-alpine`) ships nginx 1.30.6, affected by CVE-2026-113425, CVE-2026-121810, CVE-2026-123007, CVE-2026-123633, CVE-2026-118899 and CVE-2026-123634 (fixed in 1.30.7, image not yet published), so the CI Trivy scan fails. Not reachable with the shipped `nginx.conf` (plain HTTP on 5173; no TLS, HTTP/2, HTTP/3, mail or `resolver`); rebuild once 1.30.7 is out.

### Changed
- Backend majors: Beanie 2 on PyMongo's async API (Motor, end of life 2026-05-14, removed), FastAPI 0.163, uvicorn 0.54 with `uvicorn-worker`, gunicorn 27, httpx 0.28, qrcode 8, google-genai 3 (pinned to the `v1beta` API), bcrypt 5; pytest 9 + pytest-asyncio 1.5, mypy 2, ruff 0.17 (previous rule set pinned). The backend is formatted with Black.
- Frontend majors: Vite 8 + @vitejs/plugin-react 6, Vitest 5, TypeScript 6, ESLint 10 (React Compiler lint rules off for now), i18next 27 + react-i18next 18, react-markdown 10, Sentry 11.
- **Mermaid 12, adopted with its defaults**: ELK layout (now bundled), the `redux-color` theme and the `neo` look for new diagrams; the Appearance panel offers the new themes (Redux, Redux color, Neo and their dark variants) and an explicit default line type. The init block now writes `layout` and `look` (before, the chosen layout and the hand-drawn look never reached Mermaid). Blocks written before 0.9.0 get Mermaid 12's layout and look; `scripts/migrate_mermaid12.py` (dry run by default) also moves their old default theme. The appearance labels were hardcoded in Spanish; they are translated now.
- Infrastructure: nginx-unprivileged 1.30 (1.27 is out of support); compose files pin `yuzutech/kroki:0.36.0` and `mongo:8.0`.
- **Refreshed design system**: flat and compact. Buttons are 36px (32px in rows) in solid purple without the glass gradient, glow or blur (`.btn-glass` removed); fields, cards, badges and page titles use shared component classes (`.btn` + variants, `.input`, `.card`, `.badge`, `.page-title` in `index.css`) instead of copied class strings. Inter is the UI font (bundled, SIL OFL 1.1). Two radii (6px controls, 12px surfaces), lighter modal shadows, keyboard-only focus rings, brand-colored checkboxes and radios. New `BrandLogo` (flat mark + wordmark) replaces the gradient text logo; avatars, the MFA banner and the authentication screens are flat. Compact sidebar. Dark mode is one step darker (page `gray-950`, surfaces `gray-900`, borders `gray-800`) and the code editor follows it. The Settings subtitle no longer says "coming soon". `DESIGN.md` documents the new rules.

## [0.8.6] - 2026-11-15

### Security
- JWT library: `python-jose` replaced by PyJWT 2.15. `python-jose` carries a critical algorithm-confusion advisory with no fixed release, and its `ecdsa` dependency a Minerva timing advisory with no fix either. Neither was exploitable here (our tokens are HS256 with the server secret; Google id_tokens were restricted to RS256), but both packages leave the image. Google id_tokens are verified with the JWKS key matching the token's `kid`, with 60 s of clock-skew leeway (PyJWT also rejects an `iat` in the future).
- Backend dependencies with advisories: certifi 2026.10.23 (critical: emSign roots with compromised intermediates), pillow 13.0 (used only to draw the MFA QR code), pymongo 4.20, urllib3 2.8, dnspython 2.9.2, pyasn1 0.6.5; black 26.10.1 (dev).
- Frontend dependencies with advisories: axios 1.21.1 with `follow-redirects` 1.16.3 (high, production), vite 7.3.8 (dev server), vitest 4.1.12, and `source-map-js` 1.2.2 / `postcss-selector-parser` 6.1.6 as pnpm overrides (pulled in by Tailwind 3). `pnpm audit --prod` reports no known vulnerabilities; the remaining full-audit entry is `minimatch` inside `typescript-eslint` (lint only, the fix needs minimatch 11).

### Changed
- Dependencies within their current major: react / react-dom 19.3.1, react-router-dom 7.18.5, dompurify 3.4.18, i18next-browser-languagedetector 8.3, postcss 8.5.33, autoprefixer 10.6, typescript-eslint 8.72; pydantic 2.14.3, pydantic-settings 2.16.3, python-multipart 0.0.33, email-validator 2.4, pyotp 2.11.2, sentry-sdk 2.75, resend 2.53.2, hypothesis 6.170.
- `brain-storm.md` marks each idea as implemented, partial or pending against the code (AI auto-fix, live syntax errors with a fix suggestion and protected share links are done).

### Removed
- `frontend/src/components/FixDiagramButton.tsx`: unused; the "Fix with AI" button lives in `DiagramCodePanel`.

## [0.8.5] - 2026-10-21

### Security
- Frontend dependencies: `follow-redirects` 1.16.1 (two high advisories, via axios) and `katex` 0.18 (prototype pollution, via mermaid, whose 11.x line still pins katex 0.16), both as pnpm overrides. `pnpm audit --prod` reports no known vulnerabilities.

### Fixed
- Sign-in: a wrong password (or MFA code) showed no error. The API answers 401 and the response interceptor treated every 401 as an expired session, reloading `/login` before the message rendered; it now ends the session only when a token was stored.
- Error messages: a 422 validation error (a list of objects in `detail`) was handed to React as the message to render. Errors are read through `utils/apiError.ts`, which only returns string details, so the translated fallback is shown instead.
- Settings: the sole-admin check that blocks account deletion read the user's role only on mount; it now follows the role.
- Dark mode: 21 components and pages had no `dark:` variants and rendered as white panels (confirm, delete-folder, upgrade, AI-provider, account, MFA and subscription modals, the AI chat previews, the shared diagram view, access code form, reset password, MFA verify, setup wizard and onboarding). Diagram canvases stay light, as in the editor.
- i18n: the public shared diagram page, the access code form, the delete-folder dialog, `ConfirmModal` defaults, the show/hide password labels and the "Loading editor" placeholder were hardcoded in Spanish.

### Changed
- Frontend lint passes with no errors or warnings (was 94 errors, 25 warnings): API errors are typed (`unknown` + helpers) instead of `any`, the remaining `any` are typed, and hook dependency lists are complete or carry a comment explaining why they are partial.
- Backend coverage floor raised from 45% to 60% (`run-tests.sh`, docs); measured 65.26%.
- Dependencies: dompurify 3.4.17, cryptography 50.0.2, python-multipart 0.0.32, sentry-sdk 2.72.0. `poetry.lock` uses the Poetry 2 format of the backend image.

## [0.8.4] - 2026-10-19

### Security
- Chat sessions: `GET`/`PUT`/`DELETE /chat-sessions/{id}`, `PUT /chat-sessions/{id}/model`, `DELETE /chat-sessions/{id}/messages/{mid}` and `PUT …/messages/{mid}/status` required no authentication and checked no ownership (and message deletion ignored the session); sending or streaming a message did not check that the session belonged to the caller. Every chat route now requires a session and answers 404 for another user's session or a message outside the session.
- `POST /ai/test-provider` requires an authenticated user.
- Stripe webhooks are idempotent for real (invariant #4): the handler keyed on the object id instead of the event id and never recorded events. Events are now claimed by `event.id` (unique index), a duplicate answers `duplicate` without being re-applied, a failure releases the claim and answers 500 so Stripe retries, and a claim abandoned for 10 minutes can be taken over; each claim carries its own lease, so a delivery that lost its claim can't complete or release the new owner's.
- MFA sign-in: the 5-attempts-per-temporary-token limit never triggered (the counter was never incremented). Attempts are now reserved atomically before the code is checked (also under concurrent requests), the token is unique per login (`jti`) and single-use after a successful sign-in, and hitting the limit is audited as `login_failed` (`mfa_max_attempts`). New collection `mfa_token_attempts` with a TTL index.
- Mermaid renders with `securityLevel: 'strict'` (was `loose`): labels are sanitized while Mermaid renders them, before the SVG reaches the page, including on shared links.
- Real client IP behind a reverse proxy: new `FORWARDED_ALLOW_IPS` (default `127.0.0.1,::1`) passed to uvicorn/gunicorn; `X-Forwarded-For` is honoured only from those addresses. Rate limits, lockout, shared-link throttling and the audit log no longer see every user as the proxy. Client IP resolution is centralized in `app/core/client_ip.py`.
- Shared-link throttling uses the core sliding-window limiter (it kept every IP forever) and returns `Retry-After`.

### Fixed
- `BACKEND_CORS_ORIGINS`: the templates used a JSON list that the comma parser turned into invalid origins; both formats are accepted now and the templates use commas.
- `deploy/external-mongodb`: the backend listened on 8000 while the compose file published 5172.
- `install.sh` generates `AI_ENCRYPTION_KEY` (needed for AI keys, integration secrets and TOTP) and keeps an existing one, also when reinstalling over the existing directory (the database survives, so a new key would make its secrets undecryptable).
- Templates: removed `VERSION=1.0.0` (overrode the real version), empty `SENTRY_DSN` (a placeholder enabled Sentry), `FRONTEND_URL` on 5173; `ACCESS_TOKEN_EXPIRE_MINUTES` is documented as having no effect (session lengths are fixed).
- Setup wizard: password rule said 8 characters without a special character; it now enforces the real policy (12 + upper + lower + digit + special). The frontend no longer accepts a backtick as the special character, which the server rejected.
- `STRIPE_QUICKSTART.md` (plan query, admin routes, script command) and the deploy READMEs (Kroki).

### Changed
- Documentation site: from installation + release notes only to a full ES/EN site organized by reader — User guide (10 pages), Self-host (7: environment variable reference, production, integrations, operator-defined plans, maintenance, troubleshooting), Development (9: architecture diagrams, backend modules, frontend, REST API map, testing, extending, versioning, contributing), Security (4) and an FAQ; release notes grouped by minor version in the nav; more Material extensions (content tabs, keys, task lists, breadcrumbs, edit button).
- Documentation home listed only Mermaid/PlantUML and four AI providers, and advertised features that don't exist (presentation annotations, editor autocomplete, prompt history as a user feature).
- `SECURITY.md` matches the code (webhook idempotency, `X-XSS-Protection`, production API CSP). `AGENTS.md`: 12 backend modules, Python 3.12+, pnpm, real endpoint paths.

## [0.8.3] - 2026-10-11

### Fixed
- Documentation site: GitHub Pages built `docs/` with Jekyll, so it served the raw Markdown with the default theme (no navigation, no search, no theme, no language switcher) and the site root returned 404. It is now built with MkDocs Material and deployed by `.github/workflows/docs.yml`, with `site_url`, a root landing page, working language links and per-page UI language (English pages render the theme in English); `mkdocs build --strict` fails the build on broken links.
- Frontend i18n: ~40 hardcoded UI strings (tooltips, placeholders, `aria-label`, `alt`) moved to translation keys, so the English UI no longer shows Spanish labels (and vice versa); icon-only zoom, text-size, fullscreen and close controls now expose `aria-label`.
- Document metadata: `<html lang>`, `<title>` and the meta description now follow the active language (the page declared English while the default UI is Spanish), and `index.html` gained `meta description` and `theme-color`.

## [0.8.2] - 2026-10-04

### Fixed
- AI chat: replies that carried the diagram were saved as text when the keyword-based mode guess took the request for a question ("¿Me puedes…?", "Necesito que…", "Agrégale…", "resuélvelo", "Diagrama de…"), so the code showed up as broken Markdown in the chat with no preview. The reply now decides: `<<<DIAGRAM>>>` markers, or a block tagged with the diagram type holding a whole diagram, are handled as code (split, validation, truncation notice; the stream emits `mode: code`). Real-model check (Gemini): 7/7 such requests leaked code before, 0/7 after.
- Every chat reply gets the 8192-token cap; text-mode replies had a smaller budget and no truncation check.
- Mode guess: accent-insensitive, Spanish enclitic imperatives, more verbs and noun-led requests.
- The chat panel always shows the message the server saved after a reply.
- The chat, the editor line count and the AI fix diff view were hardcoded in Spanish; they now follow the UI language (plurals included). Chat errors and AI provider errors are sent in the request language.

### Removed
- `ChatModeSelector` (unused).

## [0.8.1] - 2026-10-03

### Security
- Diagrams can only be filed under folders of their own project (create/update returned no error for another user's folder id, and the diagram showed up in that folder's tree and export). Folder queries are scoped by project; `scripts/fix_misfiled_diagrams.py` repairs existing data (dry run by default).
- Duplicating a diagram enforces the plan diagram limit.
- axios 1.20 (12 production advisories); patched build tooling; `pnpm audit --prod` clean.
- Import limits (file count, uncompressed size) apply per request, not per ZIP; the import preview is rate limited.
- The read-only shared view no longer opens the canvas editing context menu.
- Rate limiters drop idle keys (no unbounded growth under rotating IPs).

### Fixed
- AI chat: streaming used a minimal system prompt (no markers, no rules); code replies used the saved 2048/4096-token budget and were cut or empty; truncated replies were applied; "Create … (¿…?)" requests were classified as questions; code extraction missed fence tags and bare code. Valid diagrams on the first try: 88% → 99% (scripts/ai-benchmark). `/ai/generate-diagram`: 72% → 98%.
- Provider errors are classified (no credits, rate limited, invalid key, model unavailable) instead of "rate limit" for everything; "Test connection" makes a real call with the selected model.
- Claude 5.x models reject `temperature`; it is only sent to models that accept it.
- Freehand canvas: wheel pans were never saved and the saved pan was ignored on open; rotated elements were hit-tested unrotated; clicking an arrow endpoint unbound it; moving strokes dropped pen pressure; paste kept group/lock; deleting a shape deleted locked arrows; no-op undo steps; resize stuck after leaving the canvas; Caveat metrics before the font loaded; editor font/line height mismatch; one-tap strokes; Space-to-pan with a focused button; sketch → Mermaid keywords, lines, self-loops.
- Import: malformed Excalidraw, corrupt ZIP entries, nested JSON and NaN no longer return 500; 100-character duplicate titles; case-insensitive folder matching; rollback on cancellation and honest `rolled_back`; UTF-16 files; orphan diagrams listed and exported.
- Frontend: `Accept-Language` always sent `es`; export dialog state, stuck import preview, object error details crashing the editor, deferred download URL revocation, plurals (`_plural` keys ignored by i18next 21+), missing English subscription strings, files dropped outside drop zones opened by the browser.

### Changed
- AI model catalog (`ai_providers/model_catalog.json`) is the single source of truth for offered models, context windows, defaults and temperature support; current models of the five providers, verified live.
- Optional automatic fix of generated diagrams (per-user setting, default on): server-side retry for D2 with Kroki validation, one browser-side fix request for Mermaid; never for PlantUML/DBML.
- Generate/improve and the chat share one English prompt template with verified syntax rules and 8192-token code budget.
- Export summary is rate limited and measures ZIPs uncompressed; export builders run off the event loop; diagram counts use database aggregation.
- Faster hand-drawn rendering (cached Path2D in local coordinates).
- Export/import dialogs: Escape, focus trap and focus restore.

### Removed
- Unused "Create/Improve with AI" dialogs and prompt-history panel (backend endpoints remain).
- `datetime.utcnow()` and Pydantic v1 `class Config` usages.

## [0.8.0] - 2026-10-02

### Added
- Export a whole project or a single folder: `GET /projects/{id}/export?format=zip|markdown&variant=ai|standard&descriptions&folder_id` plus `/export/summary`. ZIP with one subfolder per folder, one source file per diagram (`.mmd/.puml/.d2/.dbml/.freehand.json`), `.md` description siblings, `README.md` index and `manifest.json`; single-file Markdown in an AI-context variant (preamble, path index, per-diagram metadata, token estimate) or a standard variant. Export dialog in the explorer (header and folder menu) and the projects list, with a live summary.
- Import into a project or folder: `POST /projects/{id}/import` (multipart, `dry_run`) accepting diagram files, Markdown with a code block, `.freehand.json`, `.excalidraw` (converted to a sketch: shapes, labels, bound arrows, strokes, text; images/frames skipped and reported), Diagramahub export archives (restore folders and colours) and arbitrary ZIPs. Preview before creating, plan-quota check up front (whole import rejected when over quota), all-or-nothing with rollback, "(2)" suffixes for duplicate titles, folder reuse by name, zip-bomb limits (`MAX_IMPORT_UPLOAD_BYTES` 20 MB, `MAX_IMPORT_FILES`, `MAX_IMPORT_UNCOMPRESSED_BYTES`). Import dialog with drop zone, file picker and OS drag & drop onto the explorer.
- Freehand canvas: hand-drawn rendering with roughjs (stroke style Clean/Architect/Artist/Cartoonist, fill Solid/Hachure/Cross-hatch, stable per-element seed, cached drawables), smooth pressure-aware strokes with perfect-freehand, bundled Caveat handwriting font (SIL OFL 1.1) with a font selector, element locking (panel, context menu, Ctrl/Cmd+Shift+L; guards drag, endpoints, rotation, resize, arrow-key nudges, align/distribute, style controls, cut and delete), PNG export with 1x/2x/3x and transparent background (bounds from rotated geometry, scale capped to 8192 px per side / 16.7 MP), `.freehand.json` source download, and a deterministic "Sketch → Mermaid" conversion that creates a flowchart diagram next to the sketch.
- `THIRD_PARTY_NOTICES.md` for bundled third-party components.
- Vitest for pure frontend utilities (`npm test`): `sketchToMermaid` and `freehandExport` (15 tests).
- Backend: `BodySizeLimitMiddleware` path overrides; `(project_id, …)` import/export services and pure builders/parsers with 70 tests.

### Changed
- Existing drawings keep their clean rendering; only new elements use the hand-drawn style (switchable per element).
- CORS exposes `Content-Disposition` and `Retry-After` so browser downloads keep the server file name.
- The export summary has its own per-user rate limit (60/min) and measures ZIPs without compressing them (the dialog shows "up to" that size).
- Export dialog offers PNG only for sketches (no SVG/PDF/Markdown pipeline for canvas drawings).

### Fixed
- Canvas text tool: the inline editor lost focus right after creation (default mousedown action) and the new element vanished.
- The export button was hidden for freehand diagrams, so sketches could not be exported.
- DBML source downloads used the `.mmd` extension.
- Canvas live preview ignored fill colour changes.
- Opening the export dialog on a sketch after choosing SVG/PDF/Markdown for another diagram kept the hidden format, so the export button failed; sketches always export PNG.

## [0.7.1] - 2026-09-30

### Security
- Frontend production dependencies: 25 advisories (1 high) -> 0. dompurify ^3.4.16, mermaid ^11.17.2, react-router-dom ^7.18.4.
- The frontend security overrides lived under npm's top-level `overrides` key, which pnpm ignores (since the 0.6.0 pnpm migration none of the six applied); moved to `pnpm.overrides`.
- Backend image: Poetry 1.8.3 -> 2.5.1 (Poetry and its `dulwich` dependency had advisories); the container runs as the unprivileged `app` user (uid/gid 1000).
- Global request body size limit: 413 above `MAX_REQUEST_BODY_BYTES` (default 5 MB), checked on the declared `Content-Length` and while chunked bodies stream in; 400 on a malformed `Content-Length`.

### Changed
- Route-level code splitting with a preloading lazy wrapper (`lazyWithPreload`) so preloaded routes render without Suspense; the current route's chunk is fetched in parallel with the auth checks and the main routes are warmed after load for signed-in users. Initial JS for login/dashboard 668 KB -> 193 KB gzip; time to content: login ~163 -> ~106 ms, dashboard ~191 -> ~131 ms, editor diagram painted ~299 -> ~181 ms.
- html2canvas is loaded on demand in the export paths.
- `GET /diagrams/recent` uses a single `$in` query sorted by `updated_at`, limited and projected to summary fields, backed by a new `(project_id, updated_at)` index.
- `updated_at` only moves when a non-presentation field actually changes; viewport (`viewport_zoom`, `viewport_x`, `viewport_y`) and `user_preferences` updates keep it.
- Viewport saves are silent in the editor (no "Saved" badge).

### Fixed
- Opening a diagram wrote to it (content autosave and viewport save fired on load), bumping `updated_at` and reshuffling the dashboard's Recent list.
- Edits made within the 1.5 s autosave debounce were lost when switching diagrams or leaving the editor; pending saves are now flushed on switch, unmount and tab hide, with a keepalive request and a `beforeunload` warning on close. A save stays pending until the server confirms it (an in-flight PUT is resent on unload; the keepalive body budget is measured in UTF-8 bytes and only a confirmed response clears the save, which is retried if the page returns from the back/forward cache), and autosave PUTs are serialized so a slow earlier request can't overwrite a newer one.
- The toolbar title showed the previous diagram while switching.
- Native `alert()` calls in AI generation and AI provider settings replaced by a shared dismissible `ErrorToast`.
- Hardcoded Spanish strings in the new-diagram modal, preview messages, resize tooltips and three error messages; `es-ES`-only date formatting in exports, billing, subscription, profile, admin and editor (shared `dateLocale()` helper).

## [0.7.0] - 2026-09-29

### Added
- File explorer row menu (`⋯` / right-click): rename (F2 / double-click), duplicate, move to folder without dragging, move to another project and delete; folder menu (new diagram here, rename, delete) and a "new diagram here" shortcut in empty folders.
- Pinnable explorer (same pushpin as the description panel), persisted; `Ctrl/Cmd+B` toggle (ignored inside the markdown description editor).
- Resizable explorer (200–480 px; drag, arrow keys, Home/End, double-click reset), persisted width; expanded folders persisted per project.
- Keyboard-accessible explorer tree (WAI-ARIA `tree`/`treeitem`/`group`, arrows, Home/End, roving tabindex, `Shift+F10` row menu).
- Diagram type badges (MMD/PUML/D2/DBML/DRAW), folders-first ordering, title tooltips, filtered result count and `Esc` to clear the search; visible root drop zone while dragging.
- Diagram switch cover: the workspace (code, preview, footer, description, chat) is covered with a centered "Loading diagram…" until the next diagram is loaded and painted, then revealed at once.
- Language selector in the collapsed sidebar (flag + tooltip, menu portaled to `<body>`).
- Frontend production image: multi-stage Dockerfile with a static Nginx target (`nginx-unprivileged`, non-root, security headers, gzip, immutable asset caching, healthcheck; 68 MB vs 951 MB) and runtime configuration via `/config.js` generated from `VITE_*` env vars at container start. `csp.conf.example` ships disabled by default.
- Regression tests for the deleted-account 401 and the active shared-link / active-plan queries.

### Changed
- `deploy/external-mongodb` runs the frontend production target with runtime env vars (no source bind mounts; rebuild the image to upgrade). `deploy/local-full` keeps the development target with HMR.
- The explorer is a layout column that pushes the code panel, preview and status footer instead of overlaying them.
- Explorer operations (create/move/rename/delete) update the project tree locally with optimistic updates and rollback instead of reloading the whole project; switching diagrams no longer shows the full-editor skeleton.
- The preview keeps the previous SVG until the new render is ready; stale renders and stale project loads are ignored.
- `Tooltip` renders through a portal on `<body>`; shared `PinIcon` for pinnable panels; status footer is `nowrap` with a non-shrinking clock.
- Backend aligned to the SOLID/DIP module contract across all 14 modules: services depend on repository interfaces, no raw Beanie or Stripe SDK access in services/handlers (`IPaymentProvider`), business logic moved out of routes, `BaseAIClient.complete()` shared by all providers, bulk deletes replace N+1 loops.
- Current-user auth dependencies consolidated in `app/api/deps.py` (no route-to-route imports).

### Fixed
- Dropping a diagram on a folder also fired the root drop (event bubbling), sending two racing PUTs; the folder drop highlight never showed.
- Explorer search hid matches inside collapsed folders and emptied folders matched by name.
- A 1 s clock re-rendered the whole editor page (now an isolated `LiveClock` that follows the UI language).
- Blank preview frames on every render (the container was cleared before the async render).
- Nav tooltips hidden under the pinned explorer when the sidebar was collapsed (z-index stacking context).
- Status footer wrapping onto two lines with both side panels open.
- Protected routes returned 500 for a valid token whose account no longer exists; they now return 401.
- Editor error toast could not be dismissed, had no dark variant and never auto-hid.
- Hardcoded Spanish strings in the editor (new-folder modal, "saved … ago", pin labels, explorer errors, language selector title) and `es-ES`-only date formatting.

### Security
- The AI diagram fix flow verifies diagram ownership (403 for non-owners).
- Non-root frontend production container with security headers.

## [0.6.2] - 2026-09-26

### Security
- `PUT /users/change-password` now requires and verifies `current_password`: a bearer token alone could previously set a password and take over the account. Accounts that only sign in through OAuth return 403 and are pointed at the reset flow.
- CORS restricted to explicit methods and headers (`Authorization`, `Content-Type`, `Accept`, `Accept-Language`, `sentry-trace`, `baggage`) instead of wildcards.
- Deny-all `Content-Security-Policy` on API responses in production, so the payload can never be framed or loaded as a document.
- Per-IP rate limiting on registration (20/hour), password reset requests (10/hour), MFA verification (10 per 5 minutes) and the public diagram render endpoint (60/minute); all answer 429 with `Retry-After`.
- `POST /diagrams/render` source capped at 100,000 characters (the endpoint is public and drives server-side rendering).
- Account deletion no longer echoes internal error details; the exception is logged server-side.
- Completed the audit trail: `password_reset_requested`, `mfa_enabled`, `mfa_disabled` and `account_deleted` were defined but never emitted.

### Added
- `scripts/check-version.sh`: fail-closed verification of every file carrying the version (code, config, docs, release notes, mkdocs nav, CHANGELOG), wired into the release checklist and AGENTS.md.
- 29 tests: shared sliding-window limiter, HTTP throttling for registration/reset/MFA/render, payload cap at and above the limit, and one test per audit event.

### Changed
- `GET /users/me` returns `oauth_providers` and `can_change_password`. The profile page shows the current-password field for accounts that have one, and points OAuth-only accounts at the reset flow. This also fixes the "Linked Accounts" section, which read a field the response never included.
- Coverage is enforced at 45% on the full test run; the `pyproject.toml` pytest options (coverage reports, `--strict-markers`) apply again after `pytest.ini` was removed.
- Deployment documentation covers what to change before publishing on a domain (`BACKEND_CORS_ORIGINS`, `FRONTEND_URL`, `VITE_API_URL`), because the shipped defaults point at localhost, and what differs on a managed platform such as DigitalOcean App Platform (variables in the platform settings, separate apps, reachable `KROKI_URL`, no bind mounts).

### Fixed
- The API reported version 0.6.0 while 0.6.1 was already released (`config.py` feeds `GET /`, Swagger and the Sentry release tag).
- `CHANGELOG.md` was missing its `## [0.6.0]` section — its entries had been merged under 0.6.1 — and the 0.6.1 release notes were absent from the mkdocs navigation.
- `backend/run-tests.sh` failed with `--unit`/`--integration` (the flag was passed twice, producing `pytest -m unit --unit`) and could not run inside the container because it started with `#!/bin/bash` while the image ships no bash.
- A chat streaming property test failed on inputs containing a Spanish end marker: its assumptions only excluded the English markers, while the extractor normalizes both languages. The assumptions now cover all five marker variants.
- The external-MongoDB compose forced `uvicorn --reload`, bypassing `start.sh`: the scenario meant for production ran the development server with a single worker and ignored `WORKERS`. It now starts gunicorn through the image's CMD.
- The installer's summary advertised `/docs` on production-mode installations, where Swagger and ReDoc are disabled by design.
- Dark mode in the admin plans view: the per-plan price table (currency and amount) and the create/edit plan modals used light colours with no dark variant, leaving them nearly invisible on the dark card.

## [0.6.1] - 2026-08-30

### Added
- Move a diagram to another project directly from the editor toolbar (`POST /api/v1/diagrams/{id}/move`), with ownership checks and folder clearing.
- Duplicate (clone) a diagram from the editor toolbar; the confirmation modal suggests a localized name (`-copia` / `-copy`) that can be edited, and the clone opens automatically re-centered (fit to screen).
- PNG export resolution selector (Screen 1x / Standard 2x / High 3x).
- Two-step export modal: select format → format-specific options → single Export action (e.g. PNG resolution only appears when PNG is selected).
- Canonical primary/secondary button pattern documented in DESIGN.md and applied to all buttons across the app.

### Changed
- PDF export now embeds JPEG (quality 0.98) instead of lossless PNG — 5-15x smaller files with visually identical output on diagrams.
- PNG export capped at 8192px max dimension and downloaded via Blob URLs (no base64 +33% overhead).
- Dependencies: FastAPI ^0.141.1, cryptography ^50.0.0, black ^26.5.1.
- pytest.ini: `asyncio_mode = auto` and registered markers (unit / integration / slow / property).

### Fixed
- Export options no longer show irrelevant controls (e.g. PNG resolution while exporting PDF).
- Cloned diagrams opened with a stale viewport; they now fit to screen on open.

## [0.6.0] - 2026-08-15

### Added
- AI-powered diagram type conversion between Mermaid, PlantUML, D2, and DBML formats with side-by-side preview modal and incompatibility warnings.
- New "Freehand" diagram type with an Excalidraw-like whiteboard canvas supporting rectangles, diamonds, circles, arrows, lines, text, and freehand paths.
- Full toolbar for the freehand canvas with color pickers, stroke width controls, eraser, and keyboard shortcuts (Delete, Escape).
- Freehand canvas usability overhaul inspired by Miro and Excalidraw:
  - Undo/redo (Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y) with toolbar buttons and a 100-step history.
  - Inline text editing (no browser prompt) with multi-line support, auto-growing text elements, and shape text always centered.
  - Complete tool shortcuts (V/H/R/D/O/A/L/T/P/E), duplicate (Ctrl+D), arrow-key nudging, and fit-to-content (F).
  - Hand tool and Space+drag panning.
  - Hover highlight and move cursor in select mode.
  - Alignment and distribution tools for multi-selection.
  - Grouping/ungrouping (Ctrl+G / Ctrl+Shift+G) with group-aware click selection.
  - Shape and text rotation with Shift snapping to 15°; connected arrows follow rotated anchors.
  - Miro-style red alignment guides with snapping while dragging or drawing.
  - Contextual style panel positioned beside the selection.
  - Drag-to-erase eraser, dashed lines, start/end arrowheads, rounded rectangle corners, and text font size controls.

### Changed
- Migrated frontend package manager from npm to pnpm for faster installs and better disk efficiency.
- Updated frontend Dockerfile to use corepack with pnpm@9.
- Updated all docker-compose files to mount `pnpm-lock.yaml` instead of `package-lock.json`.

### Fixed
- Diagram editor now opens with the folders/files sidebar closed; it only appears when clicking the folder icon next to the diagram title.
- Converted diagrams are automatically re-centered (fit to screen) after accepting an AI type conversion.
- Freehand canvas no longer shows stale content when switching between freehand diagrams.

## [0.5.11] - 2026-07-19

### Added
- Admin user management now shows each user's diagram totals grouped by diagram engine (Mermaid, PlantUML, D2, and DBML).
- The About page now displays the running application version and links directly to the GitHub releases page.
- Added the committed backend `poetry.lock` file for reproducible dependency installation and security scanning.

### Changed
- Backend container now uses Python 3.13 on Alpine 3.23 and installs locked dependencies during image builds.
- Documentation dependencies are pinned to reproducible, updated versions.

### Security
- Updated backend runtime dependencies: `cryptography` to 46.0.7, `gunicorn` to 23.0.0, and `python-multipart` to 0.0.31.

## [0.5.10] - 2026-07-18

### Added
- Persistent, VS Code-inspired project explorer in the diagram editor. It supports creating diagrams directly in a folder, renaming folders, and moving diagrams between the project root and the single available folder level.
- New **About** page with product information, GitHub repository, X account, and contact email.

### Fixed
- Explorer interactions no longer dismiss the panel as outside clicks.
- The fit-to-screen action now calculates against the rendered SVG and correctly centers D2 diagrams.
- Added the missing Monaco language item type in the D2 language registration, keeping the refreshed frontend toolchain type-safe.

### Changed
- Replaced the ambiguous map-pin fit-to-screen icon with a clear framing icon.
- `CLAUDE.md` now delegates project guidance to `AGENTS.md`.

### Security
- Refreshed compatible frontend dependency patches, including `axios 1.18.1`, `dompurify 3.4.12`, `mermaid 11.16.0`, `react-router-dom 7.18.1`, `vite 7.3.6`, `eslint 9.39.5`, `postcss 8.5.19`, and `typescript-eslint 8.64.0`.
- Updated the dependency lockfile to resolve vulnerable transitive packages; `npm audit` reports zero vulnerabilities for production and development dependencies.

## [0.5.9] - 2026-06-19

### Security
- **dompurify** `3.4.2 → 3.4.11` — fixes Snyk-reported Prototype Pollution, XSS, Trust Boundary Violation and Protection Mechanism Failure. Also pinned via `overrides` so the transitive copy bundled by `monaco-editor` (`3.1.7`) resolves to `3.4.11`.
- **react-router-dom** `7.15.0 → 7.18.0` — fixes Snyk-reported CSRF.
- **form-data** `4.0.5 → 4.0.6` (via `overrides`, transitive through axios) — fixes Snyk-reported CRLF Injection.
- Removed hardcoded credentials from the Python test suite (Snyk CWE-798). Sensitive sample values (passwords, tokens, secrets, API keys) are now generated dynamically via `tests/utils/security.py` helpers (`generate_test_password`, `generate_test_token`, `generate_test_secret`, `generate_test_api_key`).

### Changed
- Frontend Docker base image `node:20-alpine → node:24-alpine` (Node 20 reached end-of-life; 24 is Active LTS and aligns with `@types/node` 24).
- Dependency refresh (within current majors, no breaking changes): `axios 1.18.0`, `react`/`react-dom 19.2.7`, `vite 7.3.5`, `@vitejs/plugin-react 5.2.0`, `tailwindcss 3.4.19`, `@tailwindcss/typography 0.5.20`, `postcss 8.5.15`, `autoprefixer 10.5.0`, `i18next 25.10.10`, `react-i18next 16.6.6`, `react-markdown 9.1.0`, `@sentry/react 9.47.1`, `eslint 9.39.4`, `typescript-eslint 8.61.1`, `@types/*` and others.

### Documentation
- Slimmed down the README (~245 → ~130 lines): extracted the detailed architecture into [ARCHITECTURE.md](ARCHITECTURE.md) and the security controls into [SECURITY.md](SECURITY.md), condensed the feature list, and fixed broken header emojis.
- Added a Star History chart to the README.

### Notes
- TailwindCSS intentionally kept on v3 (PostCSS compatibility).
- `codemirror 5.65.21` (ReDoS, transitive via `easymde`) has no fix on the 5.x line; resolving it requires migrating the Markdown editor to CodeMirror 6 — tracked as a separate follow-up.
- Major upgrades deferred for a dedicated effort: `@sentry/react 10`, `i18next 26`/`react-i18next 17`, `react-markdown 10`, `vite 8`, `typescript 6`, `eslint 10`.

## [0.5.8] - 2026-06-18

### Added
- SVG export: download diagrams as clean, standalone scalable vectors (Mermaid, PlantUML, D2, DBML). Ideal for embedding in docs/READMEs or further editing.

### Changed
- Redesigned the export modal: format options laid out as a 2×2 card grid (PNG, SVG, PDF, Markdown), content options grouped into a compact secondary section, and source-code download moved to a subtle footer button — reducing visual clutter.
- Extracted the export modal into a dedicated `ExportDiagramModal` component.

### Security
- **DOM-based XSS (Snyk, Medium)**: sanitize rendered SVG with DOMPurify (`sanitizeSvg`) before injecting it via `innerHTML` in the diagram preview, editor, and shared diagram views. Mermaid output (rendered with `securityLevel: 'loose'`) is now sanitized like server-rendered SVG.
- Sanitize rendered Markdown description HTML (`sanitizeRichHtml`) before `innerHTML` assignment in PDF/PNG description export.
- Frontend Docker image now runs `apk upgrade` to pick up the latest Alpine OpenSSL security patches (CVE-2026-* reported by Snyk Container), matching the backend image.

## [0.5.7] - 2026-06-16

### Added
- Exportación PDF optimizada: tamaño reducido de 150–200 MB a ~1–5 MB con rasterización PNG 2x de alta calidad.
- Exportación Markdown ahora incluye descripción del diagrama y metadatos del proyecto cuando se seleccionan.
- Encabezado corporativo en exportaciones PDF/PNG: título del diagrama (siempre), proyecto/carpeta/autor (opcional), pie de página con fecha y branding.
- Descripciones en PDF renderizan Markdown como HTML formateado en lugar de sintaxis cruda.
- Spinners de carga individuales por formato de exportación.
- Carga bajo demanda (lazy-load) de jsPDF para exportaciones más fluidas.

### Changed
- Lógica de exportación refactorizada de DiagramEditorPage.tsx a módulos utilitarios dedicados.

## [0.5.6] - 2026-05-25

### Security
- **Critical**: fixed bug in `change_password` and `confirm_password_reset` that reverted the new hash because a stale in-memory user copy was saved afterwards. Passwords were not actually changing. `update_password` now updates `hashed_password` and `password_changed_at` atomically.
- Backend Docker base image migrated to `python:3.13-alpine3.22`, removing most Debian packages (`util-linux`, `systemd`, `perl`, `shadow`, `tar`) with CVEs reported by Snyk.

### Changed
- Alpine build uses `apk` with virtual `.build-deps` (gcc, musl-dev, libffi-dev, openssl-dev, cargo) to compile native wheels and purge them at the end.
- `tests/conftest.py` registers all 17 Beanie documents (previously only 6) and resets the `login_rate_limiter` and `account_lockout` state between tests.

### Fixed
- `test_streaming_integration.py` tests: assertions updated from `403` to `401` (current `HTTPBearer` behavior in FastAPI 0.128+).
- `tests/test_openai_models.py`: renamed function `test_model` to `run_model_check` to prevent erroneous pytest discovery.

## [0.5.5] - 2026-05-17

### Security
- Replaced hardcoded test passwords with dynamic generation (`generate_test_password()`).
- Removed `passlib` dependency (uses `crypt`, removed in Python 3.13) in favor of direct `bcrypt`.
- Sanitized examples with hardcoded credentials in documentation.
- Character limit on diagram descriptions (50,000).
- Test API keys changed to non-secret-looking strings.

### Changed
- Python 3.13 support: constraint updated to `>=3.12,<3.14`.
- Backend Docker base image updated to `python:3.13-slim-trixie`.
- `bcrypt` bumped from `4.0.1` to `^4.1`.
- `test-api.sh` script: health check fixed.
- `test-onboarding.sh` script: aligned with wizard flow.
- Tooling (black, ruff, mypy) configured for `py313`.

### Fixed
- `EmailService` mock path in password management tests.
- Resend adapter mocks (were using the wrong method).

### Docs
- Password examples replaced with placeholders.
- Password policy updated in `backend/README.md`.
- Quality standard in `CLAUDE.md`: never hardcode credentials.

## [0.5.4] - 2026-05-14

### Added
- Predefined quick actions in the AI chat: Explain, Improve UI, Improve Process, and Repair.
- Resizable chat panel with per-diagram width persistence (localStorage + user_preferences).
- Admin panel: new columns "License usage", "Connected AI models", and "Last login".
- `last_login_at` tracking on users (normal login and post-MFA).
- Block explanation requests in the improve modal, redirecting to the AI chat.
- Admin Excel export shows "License usage" in human-readable format.
- New i18n keys for chat quick actions and admin panel columns.

### Changed
- Chat panel resize logic moved from `AIChatPanel` to `DiagramEditorPage`.
- Response mode detection (`text` vs `code`) refactored to support preset actions.
- AI response parsing now conditioned by response mode.
- Backend Docker base image updated from `python:3.12-slim-bookworm` to `python:3.12-slim-trixie`.
- Internationalized hardcoded ChatInput strings.

## [0.5.3] - 2026-05-12

### Added
- Real-time AI response streaming via Server-Sent Events (SSE).
- Progressive phase indicators: "Thinking…", "Analyzing your diagram…", "Generating code…", "Validating syntax…".
- Automatic response-mode detection (text vs code) to hide internal content during diagram generation.
- Real-time filtering of `<think>` tags from reasoning models during streaming.
- Automatic stream cancellation when closing the panel or switching diagrams.
- Retry button (max 3 attempts) on streaming errors.
- Automatic fallback to non-streaming flow when the provider doesn't support it.
- `sanitize.ts` module for SVG XSS sanitization (DOMPurify).
- 45 new tests (unit, property-based with Hypothesis, integration).

### Changed
- Python upgraded from 3.11 to 3.12 (Dockerfile, pyproject.toml, tooling).
- FastAPI pin updated to `>=0.115.0,<0.129.0`.
- `python-multipart` updated from `^0.0.12` to `^0.0.18`.
- Backend Docker base image updated to `python:3.12-slim-bookworm` with `dist-upgrade`.
- Structure icon moved to the left of the diagram name.
- Chat `language` parameter uses the user's active language (i18n).
- SVG sanitization applied only to server-rendered diagrams, not local Mermaid.

### Fixed
- Mermaid node text invisible due to incorrect `foreignObject` sanitization.
- `test_change_password_without_auth` updated for HTTP 401.

## [0.5.2] - 2026-05-10

### Changed
- axios updated from 1.12.2 to 1.16.0 (fixes 2 critical, 5 high, and 5 medium vulnerabilities reported by Snyk).
- jspdf updated from 2.5.2 to 4.2.1 (fixes 1 critical, 7 high, and 2 medium vulnerabilities).
- react-router-dom updated from 7.9.4 to 7.15.0 (fixes 2 high and 2 medium vulnerabilities).
- mermaid updated from 11.4.1 to 11.14.0 (fixes vulnerabilities in transitive dependencies: dompurify, lodash-es, dagre-d3-es, uuid).
- easymde updated from 2.18.0 to 2.21.0 (fixes transitive codemirror ReDoS vulnerability).
- Version corrected in `backend/app/core/config.py` (1.0.0 → 0.5.2).

### Added
- Snyk badge in README.md showing known-vulnerability status.
- Integration with the Snyk Secure Developer Program for Open Source.

### Security
- Frontend dependencies updated to resolve 4 critical, 14 high, and 10+ medium vulnerabilities reported by Snyk.

## [0.5.1] - 2026-05-09

### Added
- Reusable `Skeleton` component with variants (`text`, `card`, `chart`, `table`) for loading states.
- Skeleton loading states in Dashboard, ProjectsPage, DiagramEditorPage, and ProfilePage.
- `EmptyState` component with icon, title, description, and suggested action (CTA).
- Guided empty states in Dashboard (no projects), Editor (no diagrams), and Chat (no sessions).
- `MobileEditorLayout`: adaptive layout for the editor on mobile devices (<768px).
- Slide-up bottom sheets for code and description panels on mobile.
- Fixed bottom toolbar on mobile with contextual icons.
- `useTouchZoomPan` hook: pinch zoom and two-finger pan in diagram preview.
- Sidebar auto-hides when entering presentation mode and is restored on exit.

### Changed
- Confirmation dialogs unified under the `ConfirmModal` component (delete project, logout, delete chat message).
- Desktop editor layout untouched; mobile view is a separate wrapper.

### Fixed
- Mobile virtual keyboard no longer hides the chat input (uses `visualViewport` API).
- Tooltips no longer appear on touch devices (prevents accidental activation).
- Export modal is scrollable in small viewports.

## [0.5.0] - 2026-05-05

### Added
- Collapsible sidebar: responsive, with theme toggle, language selector, and navigation.
- Full dark mode across the application (all modals, pages, and components).
- Support for DBML (Database Markup Language) diagrams via Kroki/dbml-renderer.
- Minimax AI provider (BYOL) with MiniMax-M2.7 and MiniMax-M2.5 models.
- Standalone Projects page (`/projects-list`) with table view.
- Redesigned Dashboard: donut chart by diagram type, AI usage widget, recent diagrams.
- AI chat: persistent rolling summary per session, code-first format, extraction fallbacks.
- Editor: project breadcrumb with selector, resizable code panel, Kiro Dark theme for Monaco.
- "Fix with AI" button in the code panel (works on render errors).
- "Community" section in the sidebar (coming soon).
- `/diagrams/recent` endpoint for the user's recent diagrams.
- `/chat-sessions/stats/provider-usage` endpoint for AI usage statistics.
- `SENTRY_ENABLE_LOGS` configurable via `.env`.
- `getEffectiveModel()` for automatic fallback of retired models.
- Kroki rendering context in AI prompts for PlantUML, D2, and DBML.

### Changed
- Updated models: DeepSeek v4-flash/v4-pro, Gemini 3.1-pro-preview, MiniMax M2.7/M2.5.
- `max_tokens` increased from 2048 to 4096 across all AI providers.
- Chat prompt: code first, brief explanation after.
- Auto-retry disabled for PlantUML and DBML (validator false positives).
- Sidebar reduced to 160px when expanded.
- Logout moved from the sidebar to the Profile page.
- "AI" renamed to "Settings" in the sidebar with a gear icon.
- Language selector: full width, dropdown opens upward, chevron on the right.
- Tooltip: uses `position: fixed` to avoid overflow clipping.
- Kroki error messages: parsed into a user-friendly format.

### Fixed
- Monaco Editor didn't render code (ResizeObserver + layout forcing).
- Code toggle closed the description panel (independent click-outside handlers).
- Persisted zoom was overwritten by fit-to-screen on load.
- DBML SVG with `pt` units wasn't displayed (converted to responsive).
- Creating a new diagram didn't reset the previous editor state.
- `last_provider`/`last_model` weren't being saved on the chat session.
- DeepSeek/MiniMax `<think>` tags were leaking into the chat.
- `<<<DIAGRAMA>>>` (Spanish) wasn't being detected as a code marker.

## [0.4.1] - 2026-04-30

### Fixed
- AI JSON response parser for diagram fixes: replaced greedy regex with a brace-balancing parser (`extract_fix_json`), resolving failures on D2/PlantUML code that contains nested braces.
- OpenAI uses `response_format: json_object` to force valid JSON responses in fixes.
- "Fix with AI" button contrast improved in the dark editor.

### Added
- Animated background with floating pink/purple blobs on the login page (`AnimatedBackground` component).
- Glassmorphism effect on the login card.
- User email visible on the MFA verification screen.
- Share-diagram modal fully internationalized (38 i18n keys in `es.json` and `en.json`).

## [0.4.0] - 2026-04-29

### Added
- Kroki integration as a self-hosted server-side rendering engine (Docker `yuzutech/kroki`).
- Support for D2 diagrams: rendering, syntax highlighting, 19 themes, validation, AI fixes, AI chat.
- Public endpoint `POST /api/v1/diagrams/render` for diagram rendering via Kroki.
- PlantUML migrated from client-side (plantuml.com) to server-side rendering via Kroki.
- `KrokiClient` with `IKrokiClient` interface (SOLID), supporting 26 diagram types.
- `KROKI_URL` configurable via environment variable.
- Centralized `diagramRenderer.ts` utility for render routing.
- `d2ConfigManager.ts` for D2 theme management.
- `validate_d2` validator with brace balancing.
- AI prompts with full D2 context.
- Dashboard with personalized greeting and stats cards.
- Redesigned new-diagram modal with horizontal layout.
- Resizable description panel with persisted width.
- Project selector in the editor with search.
- Redesigned diagram panel with search box and quick actions.
- IDE-style code editor with dark theme and status bar.
- Full responsiveness across all views.
- New i18n keys for D2, dashboard, and editor.

### Removed
- `plantuml-encoder` dependency removed from the frontend.

### Changed
- Hardcoded strings replaced with `t()` keys.
- Floating panels become full-screen on mobile.
- `CodeEditor` component extended with D2 support.

## [0.3.1] - 2026-04-23

### Fixed
- TypeScript compilation error `TS2305`: `ChatMode` type wasn't exported from `types/chat.ts`, causing production build failure (Digital Ocean).

## [0.3.0] - 2026-04-23

### Added
- OAuth / Google social login: provider-agnostic architecture (IOAuthProvider + OAuthProviderFactory).
- Automatic linking of OAuth accounts to existing accounts by email.
- Automatic account creation with FREE subscription for new OAuth users.
- MFA bypass for OAuth logins with 5-day JWT.
- CSRF protection with server-side state tokens (10-min TTL, MongoDB auto-cleanup).
- ID token validation (signature, issuer, audience, expiration) for OpenID Connect.
- Rate limiting on the OAuth callback endpoint.
- Audit logging for OAuth events (successful/failed login, account linking).
- Profile page shows linked OAuth providers with date.
- Language selector on the login and registration pages.
- Application version visible on the login page.
- MFA banner hidden for OAuth sessions.
- Free AI description generation in structured Markdown with refinement capability.
- Unified chat with automatic intent detection (talk, generate, improve).

### Fixed
- Description prompts improved for consistent structured Markdown.
- Description generation respects the diagram's preferred provider.
- DeepSeek support added to `_call_with_prompt` for refinement operations.
- Chat session provider correctly propagates to diagram preferences.
- Missing `except` block in `send_message` of the chat service.

### Changed
- Removed dead code from legacy conversation/improvement chat modes.
- Removed the `mode` field from chat messages (data-model simplification).

## [0.2.1] - 2026-04-18

### Added
- Security event audit log with automatic 90-day retention (MongoDB TTL index).
- Session invalidation on password change (`pca` claim in JWT).
- Diagram count per user in the admin panel and Excel export.
- Security headers middleware (X-Content-Type-Options, X-Frame-Options, HSTS, etc.).
- Rate limiting on login (10 attempts/IP/minute).
- Account lockout (15 minutes after 5 failed attempts).
- Swagger/OpenAPI disabled in production.
- Stack traces hidden in production.

### Fixed
- MFA banner appeared after enabling MFA (state wasn't restored on reload).
- "Try another method" automatically sent the email instead of showing selection.
- Recovery codes were regenerated unnecessarily when enabling a second MFA method.
- TypeScript compilation errors for Digital Ocean deploy.

## [0.2.0] - 2026-04-16

### Added
- Multi-Factor Authentication (MFA) with email and TOTP (Google Authenticator, Authy).
- Support for both MFA methods simultaneously with a configurable default method.
- Single-use recovery codes (8 codes, XXXXX-XXXXX format).
- MFA verification screen during login with the option to switch method.
- Full MFA management from profile: enable, disable, regenerate codes.
- Banner recommending MFA activation for users without active MFA.
- Differentiated session duration: 2 days without MFA, 5 days with MFA.
- Strengthened password policy: minimum 12 characters + special character.
- Real-time password strength indicator.
- Admin user-management panel with pagination, search, MFA status, and plan.
- Admin MFA disable for account recovery.
- User export to Excel (.xlsx).
- Multi-language MFA emails (Spanish/English).
- Security headers middleware (X-Content-Type-Options, X-Frame-Options, HSTS, etc.).
- Rate limiting on login (10 attempts/IP/minute).
- Account lockout (15 minutes after 5 failed attempts).

## [0.1.0] - 2026-04-16

### Added
- Initial DiagramaHub release.
- Mermaid and PlantUML diagram creation and editing.
- Project and folder management.
- Multi-provider AI integration (Gemini, OpenAI, Claude, DeepSeek).
- AI chat for iterative diagram refinement.
- Diagram sharing with public/protected links.
- Stripe-based subscription system.
- Spanish/English internationalization.
