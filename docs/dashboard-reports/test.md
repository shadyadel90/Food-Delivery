# Dashboard & Reports — Test plan

**Issue:** [#112](https://github.com/abdullahashraf-dev/Food-Delivery/issues/112) · **Branch:** `feat/112-dashboard-reports`

## Gate commands (required before commit / PR)

From [AGENTS.md](../../AGENTS.md) / Husky / CI:

```bash
pnpm lint        # oxlint
pnpm lint:arch   # scripts/check-arch-types.cjs + dependency-cruiser
pnpm typecheck   # tsc --noEmit
pnpm test        # node tests/run.mjs
```

Single-file pattern:

```bash
node --import ./tests/setup.mjs --import tsx --experimental-test-module-mocks \
  --disable-warning=ExperimentalWarning --test --test-reporter=spec \
  tests/services/dashboard.service.test.ts
```

## Current automation status

| Area | Status |
|---|---|
| Admin auth + dashboard + CSV under `src/` | On `feat/112-dashboard-reports` ([#112](https://github.com/abdullahashraf-dev/Food-Delivery/issues/112)) |
| `tests/services/dashboard.service.test.ts` | On feature branch |
| `tests/services/admin-auth.service.test.ts` | On feature branch |
| `tests/middlewares/require-admin.middleware.test.ts` | On feature branch |
| Seeded platform admin | `+970599000000` / `SEED_PASSWORD` in seed |

## Unit tests

### `tests/services/dashboard.service.test.ts`

Mock `../repositories/dashboard.repository` and `./restaurant/restaurant.service` via `node:test` module mocks (same pattern as other service tests).

| Case | Expect |
|---|---|
| Default day/month when query empty | Repository called with today’s UTC day bounds and current month bounds |
| `date=2026-11-15` | Period `[2026-11-15T00:00:00.000Z, 2026-11-16T00:00:00.000Z)` |
| `month=2026-11` | Period `[2026-11-01T00:00:00.000Z, 2026-12-01T00:00:00.000Z)` |
| Invalid `date` / `month` | `AppError` 400 with dashboard messages |
| `getSystemMetrics` maps aggregates | `activeCustomerCount`, cancel counts, `transactionAmount` string |
| `getRestaurantMetrics` when `userId` matches owner | Returns metrics; not-delivered count from repo |
| Ownership mismatch | `403` (`RESTAURANT_ERRORS.NOT_OWNER`) |
| Restaurant missing | Propagate 404 from `restaurantService.getById` |
| Empty report rows | CSV is header-only (newline after header OK) |
| System CSV columns | Includes `restaurantId` |
| Restaurant CSV columns | Omits `restaurantId` |
| CSV escaping | Values with comma/quote wrapped and quotes doubled |

### `tests/services/admin-auth.service.test.ts`

| Case | Expect |
|---|---|
| Login success for admin user type | Session with `role` `admin` or `super_admin` |
| Login as customer phone | `401` invalid credentials |
| Wrong password | `401` |
| Refresh rotates token | Consumes old refresh, issues new pair |
| `getAdminByUserId` non-admin | `401` |

### `tests/middlewares/require-admin.middleware.test.ts`

Mirror `require-restaurant-admin.middleware.test.ts`:

| Case | Expect |
|---|---|
| Missing Authorization | 401 |
| Customer/restaurant JWT role | 401 |
| Valid admin JWT + service OK | Sets `req.userId`, calls `next` |

### Optional DTO tests

- `DashboardPeriodQueryDto` / `DailyReportQueryDto` / `MonthlyReportQueryDto` reject bad shapes.

## Manual API checks

### Environment

**Preferred (Compose):**

```bash
cp .env.example .env   # if needed
docker compose up --build
# API http://localhost:3000
# Postgres published on host :5433
```

Inside Compose the API uses `DATABASE_HOST=postgres`, `DATABASE_PORT=5432`.

**Host API + Compose DB:** set `.env` `DATABASE_PORT=5433`, then:

```bash
pnpm migration:run
pnpm seed
pnpm dev
```

Swagger: `http://localhost:3000/api/docs` (or `/docs` if remounted — OpenAPI comes from the registry).

### Seed credentials

| Actor | Phone | Password | Notes |
|---|---|---|---|
| Platform admin | `+970599000000` | `SEED_PASSWORD` | `admin@food.local` |
| Customer | `+970599000001` | `SEED_PASSWORD` | `customer@food.local` |
| Smash owner | `+970599000010` | `SEED_PASSWORD` | restaurant admin |
| Napoli owner | `+970599000020` | `SEED_PASSWORD` | restaurant admin |

Resolve `restaurantId` from seed/DB or from restaurant login session payload (`restaurantId` on restaurant auth response).

### Checklist

```bash
BASE=http://localhost:3000/api/v1

# 1) Admin login
curl -sS -X POST "$BASE/admin/login" \
  -H 'Content-Type: application/json' \
  -d '{"phoneNumber":"+970599000000","password":"<SEED_PASSWORD>"}'
# → save accessToken as ADMIN_TOKEN

# 2) System metrics
curl -sS "$BASE/dashboard/system" -H "Authorization: Bearer $ADMIN_TOKEN"
curl -sS "$BASE/dashboard/system?date=2026-11-15&month=2026-11" \
  -H "Authorization: Bearer $ADMIN_TOKEN"

# 3) System CSV
curl -sS -D - "$BASE/dashboard/system/reports/transactions/daily" \
  -H "Authorization: Bearer $ADMIN_TOKEN" -o /tmp/sys-daily.csv
curl -sS "$BASE/dashboard/system/reports/transactions/monthly?month=2026-11" \
  -H "Authorization: Bearer $ADMIN_TOKEN" -o /tmp/sys-monthly.csv

# 4) Restaurant login
curl -sS -X POST "$BASE/restaurants/login" \
  -H 'Content-Type: application/json' \
  -d '{"phoneNumber":"+970599000010","password":"<SEED_PASSWORD>"}'
# → RESTAURANT_TOKEN + restaurantId (e.g. RID)

# 5) Restaurant metrics + CSV
curl -sS "$BASE/dashboard/restaurants/$RID" -H "Authorization: Bearer $RESTAURANT_TOKEN"
curl -sS "$BASE/dashboard/restaurants/$RID/reports/transactions/daily" \
  -H "Authorization: Bearer $RESTAURANT_TOKEN" -o /tmp/rest-daily.csv
```

### Edge cases to hit manually

| Scenario | How | Expect |
|---|---|---|
| Empty day | `?date=` far past with no orders | Metrics zeros; CSV header only |
| Admin-only | Call `/dashboard/system` with restaurant or customer token | `401` |
| No token | Omit Authorization | `401` |
| Ownership 403 | Smash token + Napoli `restaurantId` | `403` |
| Unknown restaurant | `restaurantId=999999` with valid restaurant token | `404` |
| Invalid date | `?date=2026-13-40` or `2026-11-31` | `400` |
| Invalid month | `?month=2026-13` or `11-2026` | `400` |
| Customer cannot use admin login | Customer phone on `/admin/login` | `401` |

## Definition of done

- [x] Unit tests committed and listed in `pnpm test` discovery
- [x] All four gate commands green locally (on `feat/112-dashboard-reports`)
- [ ] Manual checklist run once against seed data
- [x] OpenAPI registered with routes on the same feature branch
