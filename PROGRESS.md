# MESA: progress record

Last updated 2026-12-08.

## Milestones

| Milestone | Status | Verified by |
| --- | --- | --- |
| M1 Foundation: schema, migrations, auth, roles, API skeleton | Done | pytest; Alembic upgrade and downgrade round trip |
| M2 Customer site: home, menu, product page, bag | Done | Vitest and RTL, Playwright customer spec, responsive spec |
| M3 Ordering: server pricing, checkout, idempotency, tracking | Done | pytest (pricing, invalid and sold-out options, duplicate and concurrent submissions), Playwright checkout |
| M4 Admin: analytics, orders, menu editor, settings | Done | pytest admin tests, Playwright admin spec |
| M5 Kitchen display | Done | Vitest kitchen board, Playwright kitchen and sync specs |
| M6 Quality: accessibility, responsive, performance, error states | Done | axe WCAG 2.1 AA audits on 12 pages, overflow checks at 3 viewports, lazy-loaded routes |
| M7 Delivery: docs, demo data, local setup, production build, deployment | Done, with one caveat | README; production-mode smoke test on the host; **Docker image not built** (no Docker in the dev environment) |

## Guest site redesign (2026-12-08)

The guest pages are bold and colourful, with cut-out food, in the spirit of this year's award-winning food sites (TÒPAS, Délice, Thunderbuns on Awwwards). Tomato `#D42A1A` is the brand colour on a flour `#FFF6E9` base, with crust `#2A1410` for text. Each category takes a colour from its food (`src/lib/visual.ts`): pizza tomato, pasta saffron, grill crust, bowls basil, desserts rose, drinks lemon, small plates tile blue. Headings are Bricolage Grotesque, condensed and heavy (the `display` utility). The theme is the `.theme-site` class, which `SiteLayout` puts on `<html>`; staff pages keep their own theme.

- **Cut-outs.** 21 dish photos have their backgrounds removed (rembg, u2netp model) and are stored in `public/images/cutouts/`. `<Plate>` shows a dish's cut-out, or its photo cropped round when there isn't a clean cut-out (hanger steak, meatballs, roast chicken, quattro formaggi, spiedini, panna cotta, salami). Photos uploaded later in the admin use the round crop.
- **Hero.** A giant MESA wordmark with dishes scattered in front of and behind it. They land one after another on load, shift in depth with the pointer, fly apart on scroll, and show a name-and-price sticker on hover. Phones get their own composition.
- **Pizza section.** Pinned while scrolling: the pizza turns while three steps change (48 hours, 450°, the pickup time).
- **House favourites.** Full-width colour panels slide sideways as the page scrolls down.
- **Menu bands.** One colour band per category; plates fan out on hover.
- **Menu page.** A tomato header, pills in each category's colour, category colour bands, and dishes as plates that turn on hover.
- **Dish page.** The plate sits on its category's colour. Adding to the bag sends the cut-out flying into the bag button.

## Latest check run

All green:

- Backend: `pytest` 57 passed; `ruff check`, `ruff format --check` and `mypy app` clean.
- Frontend: `vitest` 30 passed; `tsc -b` clean; `oxlint` with 0 errors (3 warnings, see below); `vite build` succeeds.
- End to end: `playwright test` 20 passed against the production build served by FastAPI.

## Problems the tests found and that were fixed

- The giant "MESA" wordmark on the home hero covered the "Start an order" button and swallowed clicks. It no longer takes pointer events.
- Two simultaneous first requests could both try to create the default opening hours (unique violation). This now uses `INSERT … ON CONFLICT DO NOTHING`.
- The brass accent failed AA contrast for small text (3.8:1). It is darkened to `#835F24` (5.1:1 on linen).
- Menu rows had an `aria-label` that didn't match their visible text. They now use their visible text as their accessible name.
- Checkout errors appeared only in a toast. They are now also shown inline in an alert next to the button.
- Backend tests picked up `MESA_SHOW_DEMO_LOGINS` from a developer's `.env`. Tests now pin their own environment.

## Known limitations and possible next steps

- **Docker image unverified.** The `Dockerfile`, `docker-compose.yml` and `render.yaml` run the same steps the e2e server runs (migrate, idempotent seed, uvicorn serving the built SPA), and those steps were smoke-tested on the host. The image build itself has not been run.
- **Polling, not push.** Live updates poll every 5–30 s. Server-sent events would cut the delay but complicate free-tier hosting.
- **In-process login rate limiter.** This is correct for a single instance. Use Redis or the database for several instances.
- **No guest notifications.** There is no email or SMS service, so the tracking link appears only on the confirmation page and in that browser's history. A guest who loses it has to call the restaurant.
- **No staff management UI.** Staff accounts come from the seed. Password changes and adding staff need a small admin screen; `token_version` already supports revoking sessions.
- **Delivery hand-off.** The kitchen can send an order out for delivery, but only a manager can mark a delivery order completed, since there is no driver role.
- **Uploads on ephemeral hosts.** Photos uploaded through the admin live on local disk. Use a persistent disk or object storage in production.
- **Demo data ages.** The seeded live kitchen tickets are timestamped at seed time, so they look stale on a long-running demo until real orders arrive.
- **Browser coverage.** Playwright runs Chromium only. Firefox and WebKit projects can be enabled in `playwright.config.ts`.
- **Lint warnings.** Three `only-export-components` warnings come from generated shadcn files (`button`, `badge`, `tabs`) that export variant helpers next to components. They affect fast refresh only.
- **Bundle.** The main chunk is 161 KB gzipped (React, React Router, TanStack Query). The checkout, tracking, sign-in and all staff pages load on demand.
