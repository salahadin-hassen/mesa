# MESA

A restaurant website with online ordering, a manager dashboard and a kitchen display, all running on one FastAPI + PostgreSQL backend.

- **Guests** browse the menu, customise dishes (sizes, bases, extras, notes), choose pickup or delivery, check out without an account and follow their order on a private tracking link.
- **Managers** see revenue and order analytics computed from real orders, find and process orders, edit the menu (photos, modifier groups, availability, featured dishes) and change restaurant settings and opening hours.
- **Kitchen staff** work a live ticket board (New → Preparing → Ready), and every change shows up on the guest's tracking page and in the dashboard.

MESA is a portfolio project. It takes no real payments and never asks for card details. Guests choose cash on pickup, cash on delivery, or a clearly labelled **simulated** card payment.

## Contents

- [Run it locally](#run-it-locally)
- [Demo accounts](#demo-accounts)
- [Tests and checks](#tests-and-checks)
- [Architecture](#architecture)
- [Security model](#security-model)
- [Configuration](#configuration)
- [Deploying](#deploying)
- [Assets and third-party dependencies](#assets-and-third-party-dependencies)
- [Project status](PROGRESS.md)

## Run it locally

Requirements: Python 3.12, Node 24, PostgreSQL 16. Everything else is pinned in `backend/requirements*.txt` and `frontend/package-lock.json`.

### Option A: Docker (closest to production)

```bash
export MESA_SECRET_KEY=$(python3 -c "import secrets; print(secrets.token_urlsafe(48))")
docker compose up --build
# open http://localhost:8000
```

This starts Postgres and the app container, runs migrations, seeds the restaurant and about 75 days of demo orders, then serves the site, API and media from one origin.

### Option B: dev servers (hot reload)

```bash
# 1. Database: a private cluster on port 5544 (data in .pgdata/, git-ignored).
#    Or point MESA_DATABASE_URL at any Postgres 16 you already run.
PGBIN=/usr/lib/postgresql/16/bin scripts/db.sh start

# 2. Backend
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env
alembic upgrade head
python -m app.seed --demo-orders     # idempotent; --reset wipes first
uvicorn app.main:app --reload        # http://127.0.0.1:8000, API docs at /api/docs

# 3. Frontend (new terminal)
cd frontend
npm ci
npm run dev                          # http://127.0.0.1:5173, proxies /api and /media to :8000
```

The app also runs on an **empty database**. Without the seed, the site shows empty states ("The menu is being written") and a default restaurant record is created on first request. Without staff accounts, nobody can sign in, so create one with `python -m app.seed` (staff and menu only) or insert a user yourself.

## Demo accounts

The seed creates two staff accounts:

| Role | Email | Default password | Can access |
| --- | --- | --- | --- |
| Manager | `admin@mesa.demo` | `mesa-admin-demo` | `/admin` (everything) and `/kitchen` |
| Kitchen | `kitchen@mesa.demo` | `mesa-kitchen-demo` | `/kitchen` only |

These defaults are public on purpose, so a portfolio visitor can try both roles. Guardrails:

- **Choose your own passwords** with `MESA_ADMIN_PASSWORD` and `MESA_KITCHEN_PASSWORD` when you seed. Passwords are stored only as argon2 hashes.
- **Production refuses the default passwords** unless you also set `MESA_ALLOW_DEMO_PASSWORDS=1`. Only set it for a public demo with no real data.
- The sign-in page lists the demo accounts only when `MESA_SHOW_DEMO_LOGINS=true`. It defaults to `false`.
- For a real deployment, leave both flags off, seed with your own passwords, and change them at any time by re-hashing in the `users` table.

## Tests and checks

| Suite | Command | Covers |
| --- | --- | --- |
| Backend (pytest, 57 tests) | `cd backend && pytest` | auth, rate limiting, CSRF header, role checks, server-side pricing, invalid and unavailable modifiers, sold-out dishes, delivery minimum, tax rounding, idempotent and concurrent duplicate submissions, the order state machine, kitchen restrictions, tracking-token privacy, analytics, menu CRUD, image upload validation, settings and opening hours, migration round trip |
| Frontend unit and component (Vitest + Testing Library, 30 tests) | `cd frontend && npx vitest run` | money formatting, cart store and line merging, modifier rules, checkout validation and error states, menu loading, empty and error states, kitchen board |
| End to end (Playwright, 20 tests) | `cd frontend && npm run build && npx playwright test` | the customer, admin and kitchen workflows, live sync between the kitchen board, tracking page and dashboard, access control, responsive layouts at phone, tablet and desktop sizes, and automated WCAG 2.1 AA checks (axe) on public and staff pages |
| Static checks | `ruff check . && ruff format --check . && mypy app` (backend); `npx tsc -b && npm run lint` (frontend) | lint, formatting, types |

The backend tests use the `mesa_test` database. Playwright starts its own production-mode server on port 8001 against `mesa_e2e` (see `scripts/e2e-server.sh`), so it never touches your dev data.

## Architecture

```
mesa/
├── backend/            FastAPI modular monolith
│   ├── app/
│   │   ├── core/       settings, database, password hashing and JWT, error format
│   │   ├── auth/       sign-in, sign-out, session, rate limiter
│   │   ├── restaurant/ settings, opening hours, "can we take orders now?"
│   │   ├── menu/       public menu, admin CRUD, image processing
│   │   ├── orders/     pricing, checkout, tracking, state machine, admin order views
│   │   ├── kitchen/    live ticket list and status changes for the KDS
│   │   ├── analytics/  dashboard figures computed from orders
│   │   ├── models.py   SQLAlchemy 2 models
│   │   └── seed.py     demo restaurant, menu, staff and order history
│   ├── alembic/        migrations
│   ├── media/          seed photos (committed) and admin uploads (ignored)
│   └── tests/
├── frontend/           React + TypeScript + Vite + Tailwind v4 + shadcn/ui
│   ├── src/features/   site, cart, auth, admin, kitchen
│   ├── src/lib/        API client, money, formatting, queries
│   └── e2e/            Playwright specs
├── scripts/            local Postgres helper, e2e server
├── deploy/             container entrypoint
├── Dockerfile          single image: built SPA + API
├── docker-compose.yml  app + Postgres for local production-like runs
└── render.yaml         free-tier Render blueprint
```

**One origin in production.** FastAPI serves `/api/*`, `/media/*` and the built React app, with a fallback to `index.html` for client routes. In development, Vite proxies `/api` and `/media` to uvicorn, so cookies behave the same in both.

**Ordering flow.** The browser keeps the bag in `localStorage` (shared across tabs) but never decides a price. The server prices every request (`POST /api/cart/quote`) in `Decimal` with half-up rounding. On `POST /api/orders` it prices again and checks the result:

1. Every dish exists and is available, every option belongs to that dish and is available, and each group's minimum and maximum choices are met.
2. Ordering is open: the manager can pause it, and opening hours are enforced when that setting is on.
3. Delivery has an address and meets the minimum.
4. The total the guest saw (`expected_total`) still matches. If not, the request fails with `409 price_changed` and the UI shows the new total.
5. An `Idempotency-Key` header makes retries safe. Replaying the same request returns the same order, reusing the key with a different body is refused, and a unique index settles races between concurrent submissions.

Orders store snapshots of names, prices and options, so editing the menu never changes past orders.

**Order states.** `new → preparing → ready → completed`, with `out_for_delivery` between ready and completed for delivery orders, and `cancelled` (reason required) from any open state. Each change locks the row, checks the state the client expected (`409 status_changed` if someone got there first) and writes a history event naming the staff member. Kitchen accounts can only move orders forward and cannot cancel. Cash orders are marked paid when completed. Simulated card payments are marked paid at checkout and voided if the order is cancelled.

**Live updates** use polling through TanStack Query: kitchen board every 5 s, tracking page every 8 s, dashboard every 10–30 s. That is reliable on free hosting, needs no extra infrastructure, and Playwright verifies it.

**Analytics** come from SQL over real orders in the restaurant's time zone: revenue, order count, average order value, completed and cancelled counts, pickup and delivery split, today's figures, open orders, best-selling dishes and a daily revenue chart. Headline figures are compared with the previous period of the same length. Cancelled orders are excluded from revenue. With no orders, the dashboard says so instead of showing zeros dressed up as data.

## Security model

- **Sessions:** a JWT in an `httpOnly`, `SameSite=Lax` cookie (`Secure` in production), valid for 12 hours by default. Signing out clears the cookie. Each JWT also carries the user's `token_version`, and incrementing that column revokes every outstanding session for the user, for example after a password change. Signing out deliberately does not do this, because on a public demo several visitors share one account.
- **CSRF:** every authenticated non-GET request must carry `X-MESA-Client: web`. A cross-site form cannot set a custom header, and CORS is off in production.
- **Brute force:** sign-in is limited to 10 attempts per 5 minutes per IP and email. The limiter is in-process, which suits one instance; use Redis if you scale out. Unknown emails still run a dummy hash check, so response timing doesn't reveal which accounts exist.
- **Authorization** is checked on the server per route (`AdminUser`, `StaffUser`). The frontend's role gates are only for convenience.
- **Guest privacy:** there are no customer accounts and no order lookup by email or number. A tracking link holds an HMAC token; the database stores only its SHA-256, and the tracking endpoint sends `Cache-Control: no-store`. A guessed link reveals nothing.
- **Uploads** are decoded with Pillow, re-encoded to WebP (max 1600 px, 5 MB input), given random names and served from `/media`. Anything that isn't a valid image is rejected.
- **Headers:** `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`.
- **Secrets:** production refuses to start with the development `MESA_SECRET_KEY`.

## Configuration

All settings are environment variables with the `MESA_` prefix (or `backend/.env`).

| Variable | Default | Notes |
| --- | --- | --- |
| `MESA_ENVIRONMENT` | `development` | `production` turns on the secret check and the demo-password guard, and turns off CORS |
| `MESA_DATABASE_URL` | local `:5544/mesa` | `postgres://` and `postgresql://` URLs from hosting providers are accepted as-is |
| `MESA_SECRET_KEY` | dev value | **required** in production; signs sessions and tracking tokens |
| `MESA_COOKIE_SECURE` | `false` | `true` behind HTTPS (the Docker image defaults to `true`) |
| `MESA_ACCESS_TOKEN_MINUTES` | `720` | staff session length |
| `MESA_FRONTEND_DIST` | unset | path to `frontend/dist`, which lets FastAPI serve the SPA |
| `MESA_MEDIA_DIR` | `backend/media` | photos and uploads |
| `MESA_SHOW_DEMO_LOGINS` | `false` | list the demo accounts on the sign-in page |
| `MESA_ALLOW_DEMO_PASSWORDS` | unset | `1` lets the seed use the public demo passwords in production |
| `MESA_ADMIN_PASSWORD`, `MESA_KITCHEN_PASSWORD` | unset | passwords used by the seed |
| `MESA_SEED`, `MESA_SEED_DEMO_ORDERS` | `1`, `0` | container start-up seeding (the entrypoint only) |

Restaurant details (name, address, phone, time zone, currency, tax rate, delivery fee and minimum, prep times, opening hours, pausing orders) live in the database and are edited at **Admin → Settings**, not in code.

## Deploying

No paid service is required. The image is a standard container, so any host that runs Docker and offers Postgres will work.

**Render (blueprint included).** Push the repo, then in Render choose *New → Blueprint* and pick it. `render.yaml` creates a free web service built from the `Dockerfile` and a free Postgres database, generates `MESA_SECRET_KEY`, and runs migrations and the seed on each start.

Things to know about free tiers (check current terms with your provider, as they change):

- Free web services usually **sleep when idle** and take a while to wake on the next visit.
- Free Postgres plans have storage caps, and some **expire after a fixed period** (Render's free database has had a time limit). For a longer-lived demo, use a free Postgres from another provider (Neon, Supabase and others offer one) and set `MESA_DATABASE_URL` to it.
- Container disks are often **ephemeral**, so photos uploaded in the admin disappear on redeploy unless you attach a persistent disk. The seed photos ship inside the image and are unaffected.

**Anywhere else:** build the image, then set `MESA_DATABASE_URL` and `MESA_SECRET_KEY`. Leave `MESA_COOKIE_SECURE=true` (the default) behind HTTPS. The container listens on `$PORT` (default 8000) and has a health check at `/api/health`.

The Docker build and compose files follow the same steps the end-to-end suite runs (migrate, seed, serve the built SPA in production mode), but **I could not build the image in the development environment**, which had no Docker. Treat the first `docker compose up` as part of your verification.

## Assets and third-party dependencies

- **Photos:** all 32 photographs (28 dishes and 4 site images) come from [Unsplash](https://unsplash.com) under the [Unsplash License](https://unsplash.com/license): free to use, no attribution required. They are credited anyway. They are stored **locally** as WebP files (`backend/media/menu/`, `frontend/public/images/`), so the app makes no runtime requests to Unsplash. `backend/media/credits.json` maps each file to its Unsplash photo ID (`https://unsplash.com/photos/<id>`).
- **Fonts:** Young Serif and Instrument Sans, both under the SIL Open Font License. They are bundled through `@fontsource`, so no Google Fonts requests are made at runtime.
- **Icons:** Lucide (ISC). **UI primitives:** Radix UI through shadcn/ui (MIT). **Charts:** Recharts (MIT).
- **Runtime external calls: none.** The page loads no CDNs, analytics or trackers.
- The restaurant and its staff are fictional. The phone number is in the 555-01xx range, which is reserved for fiction. The `.example` and `.demo` domains are reserved for documentation.
