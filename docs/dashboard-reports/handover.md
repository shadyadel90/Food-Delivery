# Dashboard & Reports — Handover

For the next engineer picking up this feature. Planning pack: [sprints.md](./sprints.md) · [implementation.md](./implementation.md) · [test.md](./test.md).

**Issue:** [#112](https://github.com/abdullahashraf-dev/Food-Delivery/issues/112) · **Branch:** `feat/112-dashboard-reports`

Earlier split tickets [#107](https://github.com/abdullahashraf-dev/Food-Delivery/issues/107)–[#111](https://github.com/abdullahashraf-dev/Food-Delivery/issues/111) are superseded by #112.

## What’s done

Sprints **1–4** are on `feat/112-dashboard-reports`: admin auth, system/restaurant metrics, CSV reports, OpenAPI, seed platform admin, unit tests, and this docs pack. Manual API smoke against a live stack is still worth doing once (see [test.md](./test.md)).

| Capability | Status |
|---|---|
| Planning docs (`docs/dashboard-reports/*`) | Done |
| Admin login/refresh/logout + `requireAdminAuth` | Implemented |
| `GET /dashboard/system` | Implemented |
| Seed admin `+970599000000` / `SEED_PASSWORD` | Implemented |
| `GET /dashboard/restaurants/:id` + ownership | Implemented |
| System + restaurant daily/monthly CSV | Implemented |
| Unit tests (admin auth, middleware, dashboard service) | Implemented |

Locked defaults match code comments/types in `src/types/dashboard` and `DashboardRepository` (active customers, canceled status, UTC windows, order-based transactions, `IN_PROGRESS_ORDER_STATUSES` for not-delivered).

## What’s left

1. Open a PR from `feat/112-dashboard-reports` into **`develop`** (team practice) with `Closes #112`.
2. Manual curl checklist in [test.md](./test.md) against Docker/seed once before merge if not already run.
3. Optional: use-case flowchart/sequence under `src/docs/use-cases/` (other features have them; dashboard does not yet).
4. Optional: seed sample orders on “today” if you want non-empty CSV demos without placing orders manually.

## How to run locally

### Docker (preferred)

```bash
cp .env.example .env
docker compose up --build
```

- API: `http://localhost:3000`
- Postgres on **host** port **5433** (container internal 5432)
- Apply migrations/seed per Compose setup / README (`pnpm migration:run`, `pnpm seed` if not auto-run)

### Host API against Compose Postgres

`.env.example` ships `DATABASE_PORT=5432`. For host-run API use **`DATABASE_PORT=5433`**.

```bash
pnpm install
pnpm migration:run
pnpm seed
pnpm dev
```

Do not mix Compose hostnames: inside Compose use `DATABASE_HOST=postgres` + port `5432`; from the host use `localhost:5433`.

Verify before committing:

```bash
pnpm lint && pnpm lint:arch && pnpm typecheck && pnpm test
```

## How to authenticate

### Platform admin (system dashboard + system CSVs)

```http
POST /api/v1/admin/login
Content-Type: application/json

{ "phoneNumber": "+970599000000", "password": "<SEED_PASSWORD>" }
```

Use `accessToken` as `Authorization: Bearer …` on `/api/v1/dashboard/system` and system report routes.

### Restaurant admin (restaurant dashboard + restaurant CSVs)

```http
POST /api/v1/restaurants/login
Content-Type: application/json

{ "phoneNumber": "+970599000010", "password": "<SEED_PASSWORD>" }
```

(`+970599000020` for Napoli.) Session includes `restaurantId`. Call `/api/v1/dashboard/restaurants/{restaurantId}/…` with that token only for owned restaurants.

### Customer (for placing orders to generate report rows)

```http
POST /api/v1/customers/login
{ "phoneNumber": "+970599000001", "password": "<SEED_PASSWORD>" }
```

Seed log line after `pnpm seed` also prints a place-order hint (addressId / paymentMethodId / cart).

## Key files

- Routes: `src/routes/admin.routes.ts`, `src/routes/dashboard.routes.ts`
- Service/repo: `src/services/dashboard.service.ts`, `src/repositories/dashboard.repository.ts`
- Admin auth: `src/services/admin-auth.service.ts`, `src/middlewares/require-admin.middleware.ts`
- Types/DTOs: `src/types/dashboard/`, `src/dtos/dashboard/`
- Seed: `src/database/seeds/restaurant.seed.ts` (`ADMIN` constant)

## Known gaps

| Gap | Detail |
|---|---|
| No `PAID` payment transactions | Product decision: metrics/reports use **orders** + `totalAmount`, not `payment_transaction` |
| No platform admin UI | API + Swagger only |
| Manual live API smoke | Unit tests exist; still run seed curl checklist before merge |
| CONTRIBUTING vs practice | CONTRIBUTING says branch from `main`; recent PRs target **`develop`** (prefer `develop` until the team rebases Flow onto `main`) |
| `.superpowers/` | Gitignored brainstorm/mockup throwaways — do not commit |

## Issue link

- [#112](https://github.com/abdullahashraf-dev/Food-Delivery/issues/112) — Dashboard & Reports (admin auth, metrics, CSV, docs, tests)
