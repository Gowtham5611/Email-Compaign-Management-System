# Email Campaign Management System

A full-stack email campaign platform built with **React 18**, **Vite**, **Tailwind CSS**, **FastAPI**, and **SQLAlchemy**, supporting reusable dynamic templates, smart CSV recipient validation, Fernet-encrypted per-user SMTP settings, campaign delivery audit logs, and serverless Vercel deployment alongside optional Celery + Redis background workers.

---

## Live Demo

- **Production URL:** [email-compaign-management-system.vercel.app/login](https://email-compaign-management-system.vercel.app/login)
- **Demo Mode (`DEMO_MODE=true`):** When Demo Mode is enabled, campaign sends and SMTP connection checks are simulated safely without opening outbound SMTP connections or sending real emails, and a clear Demo Mode banner is shown across the UI.

---

## Key Features

- **Authentication & Access Controls:** JWT (`HS256`) registration/login, sliding-window rate limiting on `/api/auth/login` and `/api/auth/register` (`429 Retry-After`), configurable `REGISTRATION_ENABLED` toggle, and split sign-in/sign-up UI with show-password toggle and cold-start indicator.
- **Dynamic Email Templates:** Create, edit, duplicate, and delete templates with `{name}`, `{subject}`, `{email}`, and custom CSV column placeholder interpolation plus server-rendered live preview (`POST /api/templates/preview`).
- **CSV Validation & Recipient Management:** Upload `.csv` contact lists (`POST /api/recipients/upload`) to inspect total, valid, invalid (with per-row reasons), and duplicate counts before importing into saved contacts or named recipient groups.
- **Campaign Orchestration & Recovery:** Launch campaigns from saved contacts, recipient groups, or direct CSV uploads with optional file attachments (`<= 10 MB` default), confirmation dialogs, cancellation support (`POST /api/campaigns/{id}/cancel`), and automatic reconciliation of campaigns interrupted by server restarts.
- **Encrypted SMTP Settings:** Per-user SMTP credentials are encrypted at rest using Fernet (`SMTP_ENCRYPTION_KEY`) and never returned in plaintext from the API (`is_password_set` boolean only). Automatic STARTTLS/SSL port fallback (`465` <-> `587`) is supported for Gmail SMTP.
- **Responsive Accessible UI:** Mobile slide-out navigation drawer, responsive card views for mobile and tables for desktop, light and dark themes, lazy-loaded routes, loading skeletons, toast notifications, `>= 44px` touch targets, `focus-visible` keyboard outlines, and `prefers-reduced-motion` support.

---

## Architecture

```mermaid
flowchart LR
    Browser["React 18 + Vite SPA<br/>(frontend/)"] -->|"/login, /dashboard, ..."| VercelSPA["Vercel Static + SPA Rewrites"]
    Browser -->|"/api/* (same-origin / VITE_API_URL)"| FastAPI["FastAPI Backend<br/>(backend/app/main.py)"]

    FastAPI --> DB["PostgreSQL / Neon (Prod)<br/>SQLite (Local Dev / Preview)"]
    FastAPI --> Dispatch{"dispatch_campaign_task()"}

    Dispatch -->|"Redis reachable"| Celery["Celery Worker + Redis"]
    Dispatch -->|"Vercel serverless (no Redis)"| InReq["In-Request Synchronous Worker"]
    Dispatch -->|"Local dev (no Redis)"| BgTask["FastAPI BackgroundTasks"]

    Celery --> SendMode{"DEMO_MODE?"}
    InReq --> SendMode
    BgTask --> SendMode

    SendMode -->|"true"| Sim["Simulated SENT status<br/>(zero SMTP sockets)"]
    SendMode -->|"false"| SMTP["SMTP / SSL 465 or STARTTLS 587<br/>(Fernet-decrypted password)"]
```

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, React Router 6, Vite 5, Tailwind CSS 3, Axios, Recharts 2, Lucide React |
| **Backend** | Python 3.12+, FastAPI, Uvicorn, SQLAlchemy 2, Pydantic v2 (`pydantic-settings`), PyJWT, bcrypt, Cryptography (Fernet) |
| **Async / Queue** | Celery 5, Redis 5 (with serverless in-request & FastAPI `BackgroundTasks` fallbacks) |
| **Database** | PostgreSQL (recommended via Neon in production), SQLite (local development) |
| **Testing & Build** | Pytest 8 (`fastapi.testclient` / `httpx`), Vite production bundler |
| **Deployment** | Vercel Services (`vercel.json`, `frontend/vercel.json`) |

---

## Screenshots

| Desktop Sign-In | Mobile Sign-In (`390px`) |
| :---: | :---: |
| ![Login Desktop](docs/screenshots/login-desktop-1440.png) | ![Login Mobile](docs/screenshots/login-mobile-390.png) |

| Dashboard (Dark Mode) | Campaigns Monitor |
| :---: | :---: |
| ![Dashboard Dark](docs/screenshots/dashboard-dark-1440.png) | ![Campaigns Desktop](docs/screenshots/campaigns-desktop-1440.png) |

| Recipients (Mobile `390px`) | History Details (`834px` Tablet) |
| :---: | :---: |
| ![Recipients Mobile](docs/screenshots/recipients-mobile-390.png) | ![History Tablet](docs/screenshots/history-tablet-834.png) |

| SMTP & Demo Mode Settings | Mobile Slide-Out Drawer |
| :---: | :---: |
| ![Settings Desktop](docs/screenshots/settings-desktop-1440.png) | ![Mobile Drawer](docs/screenshots/mobile-drawer-390.png) |

---

## Quick Start

### 1. Docker Compose (PostgreSQL + Redis + Celery Worker + API + Frontend)

```bash
cp .env.example .env
# Edit .env and set a strong SECRET_KEY (>= 32 chars) and SMTP_ENCRYPTION_KEY
docker compose up --build
```

- Frontend: `http://localhost` (port `80`)
- Backend API & Swagger Docs: `http://localhost:8000/docs`

### 2. Manual Local Setup

#### Backend (`backend/`)

```bash
cd backend
python -m venv .venv
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

#### Frontend (`frontend/`)

```bash
cd frontend
npm install
npm run dev
```

- Open `http://localhost:5173`. Vite proxies `/api` requests to `http://127.0.0.1:8000` (configurable via `VITE_API_PROXY_TARGET`).

---

## Deployment (Vercel + Neon PostgreSQL)

This repository deploys both the Vite frontend and FastAPI backend under a single **Vercel Services** configuration (`vercel.json` + `frontend/vercel.json`):

1. **Provision Managed PostgreSQL (e.g., Neon):** Create a free PostgreSQL database and copy the pooled SSL connection string (`postgresql://...?sslmode=require`).
2. **Generate Security Keys:**
   ```bash
   python -c "import secrets; print(secrets.token_urlsafe(48))"
   python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
   ```
3. **Configure Vercel Project Environment Variables** (Settings -> Environment Variables):
   - `ENVIRONMENT=production`
   - `DATABASE_URL=<your Neon PostgreSQL connection string>`
   - `SECRET_KEY=<32+ character random secret>`
   - `SMTP_ENCRYPTION_KEY=<Fernet key from above>`
   - `CORS_ORIGINS=https://your-app.vercel.app`
   - `DEMO_MODE=true` and `VITE_DEMO_MODE=true` (recommended for public showcase)
4. **Deploy:** Pushing to `main` (or running `vercel deploy --prod`) builds both services. `frontend/vercel.json` and `vercel.json` ensure client-side routes like `/dashboard` and `/settings` survive page refreshes.

> [!IMPORTANT]
> Production (`ENVIRONMENT=production` or `VERCEL_ENV=production`) intentionally **refuses to start** if `SECRET_KEY` is weak/default, `SMTP_ENCRYPTION_KEY` is missing or invalid, or `DATABASE_URL` uses SQLite.

---

## Environment Variables

| Variable | Scope | Default | Description |
| :--- | :--- | :--- | :--- |
| `ENVIRONMENT` | Backend | `development` | Enables strict production startup checks when `production`. |
| `DATABASE_URL` | Backend | `sqlite:///./email_sender.db` | Database connection URL. Non-SQLite URL required in production. |
| `REDIS_URL` | Backend | `redis://localhost:6379/0` | Optional Redis broker/backend URL for Celery workers. |
| `SECRET_KEY` | Backend | Dev default | JWT signing secret (`>= 32` chars, non-default required in production). |
| `SMTP_ENCRYPTION_KEY` | Backend | Derived in dev | URL-safe base64 32-byte Fernet key for SMTP password encryption (required in production). |
| `REGISTRATION_ENABLED` | Backend | `true` | Allow (`true`) or block (`false`) new `/api/auth/register` signups. |
| `AUTH_RATE_LIMIT_MAX_ATTEMPTS` | Backend | `10` | Max login/register requests per IP inside window. |
| `AUTH_RATE_LIMIT_WINDOW_SECONDS` | Backend | `60` | Sliding rate-limit window duration in seconds. |
| `DEMO_MODE` | Backend | `false` | Simulates email delivery & SMTP tests without opening SMTP sockets. |
| `CORS_ORIGINS` | Backend | Localhost origins | Comma-separated allowed frontend origins. |
| `VITE_API_URL` | Frontend | `/api` | Override API base URL when hosting frontend/backend separately (ending in `/api`). |
| `VITE_DEMO_MODE` | Frontend | `false` | Build-time fallback flag to display the Demo Mode notice banner. |

---

## Testing

Run the backend test suite (`14` unit/integration tests covering auth, registration controls, rate limiting, CSV validation/import, Fernet encryption/migration, SMTP port fallback, Demo Mode, restart recovery, and template rendering):

```bash
cd backend
python -m pytest -v
```

Run the frontend production build:

```bash
cd frontend
npm run build
```

---

## Security

- Passwords hashed with `bcrypt` (72-byte safe truncation).
- Stored user SMTP passwords are encrypted at rest with `cryptography.fernet.Fernet` (`fernet:` prefix), auto-migrated on startup via `migrate_plaintext_smtp_passwords()`, and masked behind `is_password_set` in API responses.
- Sliding-window rate limiting protects `/api/auth/login` and `/api/auth/register`.
- Startup validation blocks insecure `SECRET_KEY`, missing `SMTP_ENCRYPTION_KEY`, and ephemeral SQLite databases in production.
- Hardcoded credentials were removed from `legacy/config.py`; legacy scripts now read from environment variables.

---

## Limitations

- **Serverless Outbound SMTP & Demo Mode:** Many cloud/serverless providers restrict outbound SMTP ports (`25`, `465`, `587`). Enabling `DEMO_MODE=true` lets you showcase every workflow safely without SMTP sockets. For real production email delivery from Vercel, integrate an HTTPS transactional email API (**Resend**, **SendGrid**, **Postmark**, or **Mailgun**) or run the FastAPI + Celery worker on a host allowing outbound SMTP.
- **Ephemeral Filesystem on Serverless Hosts:** Uploaded attachments (`UPLOAD_DIR`) and file logs (`LOG_DIR`) written to `/tmp` on Vercel or free containers are lost on cold starts/restarts.
- **Serverless Background Execution:** Without Redis on Vercel (`VERCEL` / `VERCEL_ENV`), `dispatch_campaign_task()` runs campaign loops synchronously within the request lifecycle so serverless freezes do not terminate daemon threads mid-send; very large recipient lists should use Celery + managed Redis or a queue/workflow service.
- **In-Memory Rate Limiter:** `SlidingWindowRateLimiter` tracks request timestamps in process memory, which resets across serverless cold starts or multiple instances.

---

## Roadmap

- [ ] HTTPS transactional email API provider adapter (Resend / SendGrid / Postmark / Mailgun)
- [ ] External object storage (S3 / Vercel Blob) for persistent campaign attachments
- [ ] Redis-backed distributed rate limiting across multiple worker instances
- [ ] Scheduled campaign send windows and HTML rich-text template editor

---

## Contact

Built by **Gowtham R**

- **GitHub:** [github.com/Gowtham5611](https://github.com/Gowtham5611)
- **LinkedIn:** [linkedin.com/in/gowtham-r-837a762a8](https://www.linkedin.com/in/gowtham-r-837a762a8/)
- **Portfolio:** [portfolio-beige-psi-e8yfm0scgi.vercel.app](https://portfolio-beige-psi-e8yfm0scgi.vercel.app/)
- **Email:** [gowthammysonrgr@gmail.com](mailto:gowthammysonrgr@gmail.com)

---

## License

Licensed under the [MIT License](LICENSE).
