# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Architecture

PhishGuard is a multi-service phishing-simulation platform wired together by `docker-compose.yml`. Every service is built from its own subdirectory and communicates over the compose network.

**Service map:**
- `nginx` — gateway on :80. `/api/*` → backend:8000 (prefix stripped), `/` → frontend:3000. **Does NOT proxy phish-server.**
- `frontend` (`./frontend`) — React 18 + Vite + Ant Design SPA. API calls go through `VITE_API_BASE=/api`.
- `backend` (`./backend`) — FastAPI admin/control plane. Routers in `app/api/`: `auth`, `campaigns` (also hosts quick-launch routes), `content`, `harvest`, `routine_phishing`, `sending_profiles`, `settings`, `target_groups`, `chat`. SQLAlchemy async + asyncpg against Postgres, JWT via `python-jose`, sensitive fields encrypted with `cryptography.Fernet`.
- `phish-server` (`./phish-server`) — separate FastAPI app for the victim-facing surface: tracking pixel `/t`, report endpoint `/report`, landing pages, and form submission. **Exposed directly on host port `PHISH_SERVER_PORT` (default 8080), not via nginx** — isolated so DDoS on the phish port cannot affect the admin UI. Does **not** share code with `backend`; communicates only through Postgres rows.
- `worker` + `beat` — Celery worker and beat, built from the same image as `backend`. Broker/backend = Redis. Tasks in `app/worker/tasks.py`. The custom `DatabaseScheduler` (`app/worker/scheduler.py`) reads `harvest_schedules` and `routine_phishing_schedules` each minute to synthesize Celery beat entries dynamically — this is how both recurring harvests and Routine Phishing jobs fire.
- `harvester` — wraps vendored `theHarvester` source and exposes its REST mode on :5000. Backend reaches it via `HARVESTER_URL=http://harvester:5000`. API keys in `./harvester-config/` are bind-mounted into the container.
- `postgres` (15-alpine) and `redis` (7-alpine) with persistent named volumes.

### Campaign lifecycle (the core flow)

1. User defines `SendingProfile` (SMTP), `EmailTemplate`, `LandingPage`, `TargetGroup` + `Target`s, and a `Campaign` referencing them. Alternatively, `POST /campaigns/quick-launch` calls the configured LLM to generate an `EmailTemplate` + `LandingPage` and create + immediately enqueue a `Campaign` in one step (history logged to `QuickLaunchLog`).
2. `POST /campaigns/{cid}/send-now` enqueues `schedule_campaign` for a draft campaign (or `send_scheduled_now` to force-send an already-scheduled one). `schedule_campaign` walks targets, generates per-recipient send times via `app.services.scheduler.generate_send_schedule` (respects `send_window_start/end`, `send_weekdays`, `launch_date`, `send_by`), creates `Result` rows (random 8-char `rid`) and `MailLog` rows, then schedules one `send_campaign_email` task per recipient with `eta=scheduled_at`.
3. `send_campaign_email` renders subject/HTML/text via `app.services.template_renderer` (Jinja2), calls `app.services.email_sender.send_email`, retries up to 3× with exponential backoff (`60 × 2ⁿ` seconds).
4. Phishing emails link into `phish-server` at `${PHISH_BASE_URL}/{campaign_id}/{rid}`; the tracking pixel is at `${PHISH_BASE_URL}/t?rid=...`. `PHISH_BASE_URL` is the externally reachable URL of phish-server's own port, e.g. `http://1.2.3.4:8080` — **no path prefix**. The URL used when building email links is read from the `system_settings` DB row key `phish_base_url` (settable via `PUT /api/settings/phish-url`), falling back to the `PHISH_BASE_URL` env var. `phish-server` itself also reads its own env var as fallback for internal URL rewriting.
5. `phish-server` records lifecycle events (`Email Opened`, `Clicked Link`, `Submitted Data`, `Reported`) via `record_event` in `phish-server/app/handlers.py`, which also optionally fires an outbound webhook for each event (URL + token configurable at `GET/PUT /api/settings/webhook`; config is cached in-process for 60 s; failures are swallowed and never affect the phishing flow).

### Landing-page modes

`LandingPage.mode` is either `static` or `proxy` (see `phish-server/app/main.py`):
- **static** — server returns stored HTML; a hidden `_rid` input is injected into every `<form>`; submissions hit `POST /{campaign_id}/{rid}`, which records `Submitted Data` and 303-redirects to `redirect_url`.
- **proxy** — `_proxy_request` performs a streaming reverse proxy of `proxy_url`. HTML responses are rewritten by `_rewrite_html` (BeautifulSoup) so every `href`/`src`/`action`/protocol-relative URL is rerouted back through `${PHISH_BASE_URL}/{campaign_id}/{rid}/...`; forms are forced to `method=post`; `Set-Cookie` domains stripped and paths rewritten; `Location` headers remapped.
- **/preview/{lp_id}** renders either mode without a campaign/rid, never calls `record_event`, and injects a red "预览模式" banner. Use these for content QA — never as a tracked link.

### Why two FastAPI apps

Anything reachable by victims is isolated in `phish-server` so the auth-protected admin API never shares routes, dependencies, or DB sessions with the public surface. When adding admin functionality, put it in `backend`; when adding victim-facing tracking or rendering, put it in `phish-server`.

### Auth & credentials

- All admin routes depend on `app.services.auth.get_current_user` (JWT). Initial admin is created by `backend/create_admin.py` (supports `--username`, `--password`, `--reset`, or interactive prompt with auto-generated 20-char strong random password).
- `SendingProfile` SMTP password and similar fields are encrypted at rest with Fernet (`FERNET_KEY`); `SECRET_KEY` signs JWTs. Both must be set in `.env` — see `.env.example` for generation commands.
- `harvester-config/api-keys.yaml` is a clean template with `null` placeholders. Never commit real third-party API keys to the repository.

## Common commands

Bring up the full stack (build + run):
```bash
cp .env.example .env  # fill in SECRET_KEY, FERNET_KEY, POSTGRES_PASSWORD, PHISH_BASE_URL
docker-compose up -d --build
```

Create the initial admin user (one-time, after first start):
```bash
docker-compose exec backend python create_admin.py
```

Rebuild a single service after code change (code is COPY'd into images, not bind-mounted):
```bash
docker-compose up -d --build backend worker beat   # backend code change
docker-compose up -d --build frontend              # frontend code change
docker-compose up -d --build phish-server          # phish-server code change
```

`./theHarvester` and `./harvester-config` are bind-mounted; changes take effect on `docker-compose restart harvester`.

`.env` changes don't need a rebuild — only recreate:
```bash
docker-compose up -d backend worker beat
```

Docker COPY layer cache occasionally serves stale code. Force-bust with `--no-cache`:
```bash
docker-compose build --no-cache backend && docker-compose up -d backend
```

Frontend dev (against a running nginx gateway):
```bash
cd frontend && npm install && npm run dev
```

Backend ad-hoc Python:
```bash
docker-compose exec backend python -c "..."
docker-compose exec backend alembic ...   # alembic present but no migration history; tables come from Base.metadata.create_all()
```

There is no test suite in this repo. Don't claim "tests pass" — there are none to run.

## Conventions worth knowing

- Tables are created on backend startup via `Base.metadata.create_all` (see `app/main.py`). No Alembic migration history — model changes only take effect on a fresh DB. For schema changes against an existing volume, drop `postgres_data` (`docker-compose down -v`) or write/apply ALTER statements manually.
- Celery timezone is hardcoded to `Asia/Shanghai` in `app/worker/celery_app.py`; `generate_send_schedule` and `DatabaseScheduler` interpret all times in CST. Don't schedule raw `eta`s in other timezones.
- The phish proxy strips `noscript`, forces forms to POST, and rewrites cookies. If a target site breaks under proxy mode, look at `_rewrite_html` / `_proxy_request` in `phish-server/app/main.py`.
- Target dedup lives in `backend/app/services/dedup.py`: exact-email match plus cross-domain same-local-part dedup. The `dedup_canonical_id` FK on `Target` points to the surviving record.
- The chat assistant (`POST /api/chat`) streams Server-Sent Events and runs a multi-turn tool-calling loop with the configured LLM. Its 14 tools span campaign management, harvest control, and dashboard queries — see `app/services/chat_tools.py`.
- Frontend pages are in `frontend/src/pages/`: `Campaigns`, `QuickLaunch`, `RoutinePhishing`, `Templates`, `LandingPages`, `SendingProfiles`, `Targets`, `Harvest`, `Chat`, `Settings`, `Profile`. API client in `frontend/src/api/`.
- `theHarvester/` is a vendored copy of the upstream tool (committed as regular files, see `c18b1da`). Don't treat it as a submodule; avoid editing it casually.
