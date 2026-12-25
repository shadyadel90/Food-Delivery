# Dashboard & Reports — Technical design

Companion docs: [sprints.md](./sprints.md) · [test.md](./test.md) · [handover.md](./handover.md)

**Issue:** [#112](https://github.com/abdullahashraf-dev/Food-Delivery/issues/112) · **Branch:** `feat/112-dashboard-reports`

## Goals

Expose **aggregated JSON dashboards** and **separate CSV report downloads** for:

1. **System** (platform admin / super_admin)
2. **Restaurant** (owning restaurant admin)

No new payment schema. “Transactions” are **orders in a UTC period**.

## Architecture constraints ([AGENTS.md](../../AGENTS.md))

| Rule | How this feature complies |
|---|---|
| `routes → controllers → services → repositories → models` | Thin controllers; routes only wire middleware + validation + OpenAPI registry |
| Only repositories touch TypeORM / `AppDataSource` | `DashboardRepository` owns all order/customer/restaurant counts |
| Services import **own** `*.repository.ts` only | `dashboard.service.ts` → `dashboard.repository.ts`; restaurant ownership via `restaurantService.getById` |
| Middleware must not import repositories / DB | `requireAdminAuth` uses `adminAuthService` (same pattern as `requireRestaurantAdminAuth`) |
| Named types in `src/types/<module>/` | `src/types/dashboard/*`, `AdminSession` in `src/types/auth` |
| OpenAPI with endpoint | Paths registered in `dashboard.routes.ts` / `admin.routes.ts`; tags in `openapi.ts` |

## Auth

### Platform admin

| Method | Path | Body |
|---|---|---|
| `POST` | `/api/v1/admin/login` | `{ phoneNumber, password }` (`LoginDto`) |
| `POST` | `/api/v1/admin/refresh` | `{ refreshToken }` |
| `POST` | `/api/v1/admin/logout` | `{ refreshToken }` |

- Allowed when `user.userType.name === admin` and JWT role is `admin` or `super_admin`.
- Access middleware: `requireAdminAuth` → verify Bearer access JWT → `adminAuthService.getAdminByUserId`.
- Seeded user: `+970599000000` / `SEED_PASSWORD` (`admin@food.local`, role `admin`).

### Restaurant admin

- Existing `POST /api/v1/restaurants/login` (seed owners e.g. `+970599000010` Smash, `+970599000020` Napoli / `SEED_PASSWORD`).
- Dashboard restaurant routes: `requireRestaurantAdminAuth` then service ownership check (`restaurant.userId === userId` → else `403`; missing restaurant → `404` from restaurant service).

## HTTP surface

Base prefix: `/api/v1` (app router).

### System (admin)

| Method | Path | Auth | Query |
|---|---|---|---|
| `GET` | `/dashboard/system` | admin | `date?`, `month?` |
| `GET` | `/dashboard/system/reports/transactions/daily` | admin | `date?` |
| `GET` | `/dashboard/system/reports/transactions/monthly` | admin | `month?` |

### Restaurant

| Method | Path | Auth | Query / params |
|---|---|---|---|
| `GET` | `/dashboard/restaurants/:restaurantId` | restaurant admin + owner | `date?`, `month?` |
| `GET` | `/dashboard/restaurants/:restaurantId/reports/transactions/daily` | restaurant admin + owner | `date?` |
| `GET` | `/dashboard/restaurants/:restaurantId/reports/transactions/monthly` | restaurant admin + owner | `month?` |

## Metrics contracts

### System dashboard JSON

```ts
{
  restaurantCount: number;
  customerCount: number;
  activeCustomerCount: number; // Customer.isActive === true
  dailyOrdersCount: number;
  monthlyOrdersCount: number;
  dailyCancelledOrdersCount: number;
  monthlyCancelledOrdersCount: number;
  dailyTransactions: { transactionCount: number; transactionAmount: string };
  monthlyTransactions: { transactionCount: number; transactionAmount: string };
}
```

### Restaurant dashboard JSON

```ts
{
  dailyOrdersCount: number;
  dailyOrdersNotDeliveredCount: number; // placed in day, status in IN_PROGRESS_ORDER_STATUSES
  monthlyOrdersCount: number;
  dailyCancelledOrdersCount: number;
  monthlyCancelledOrdersCount: number;
  dailyTransactions: { transactionCount: number; transactionAmount: string };
  monthlyTransactions: { transactionCount: number; transactionAmount: string };
}
```

`transactionAmount` is a fixed 2-decimal string from SQL `SUM(total_amount)`. Cancelled orders are left out of both `transactionCount` and `transactionAmount`. The CSV reports still list them, with their status.

## Period windows (UTC)

| Input | Meaning | Default |
|---|---|---|
| `date=YYYY-MM-DD` | `[startOfDay, startOfNextDay)` UTC | Today UTC |
| `month=YYYY-MM` | `[firstOfMonth, firstOfNextMonth)` UTC | Current month UTC |

Invalid calendar values → `400` with `DASHBOARD_ERRORS.INVALID_DATE` / `INVALID_MONTH`.

### SQL time columns

| Metric | Time expression |
|---|---|
| Placed / transactions / not-delivered | `COALESCE(order.placed_at, order.created_at)` |
| Cancelled window | `COALESCE(order.cancelled_at, COALESCE(order.placed_at, order.created_at))` |

Cancelled filter also requires `status = 'canceled'`.

Not-delivered uses `IN_PROGRESS_ORDER_STATUSES`: `pending`, `confirmed`, `preparing`, `on_the_way` (excludes `delivered`, `canceled`, `failed`).

## Aggregations (repository)

`DashboardRepository` responsibilities:

- `countRestaurants`, `countCustomers`, `countActiveCustomers`
- `countOrdersPlacedInPeriod(period, restaurantId?)`
- `countCancelledOrdersInPeriod(period, restaurantId?)`
- `countNotDeliveredOrdersPlacedInPeriod(period, restaurantId)` (restaurant only)
- `aggregateOrderTotalsInPeriod` → `{ count, amount }`
- `findOrdersForTransactionReport` → ordered rows for CSV

**Explicit non-goal:** querying `payment_transaction` / PAID status.

## CSV reports

| Scope | Filename pattern | Header |
|---|---|---|
| System daily | `system-transactions-daily-{YYYY-MM-DD}.csv` | `orderId,restaurantId,customerId,status,totalAmount,serviceFees,placedAt,createdAt,cancelledAt` |
| System monthly | `system-transactions-monthly-{YYYY-MM}.csv` | same |
| Restaurant daily | `restaurant-{id}-transactions-daily-{YYYY-MM-DD}.csv` | `orderId,customerId,status,totalAmount,serviceFees,placedAt,createdAt,cancelledAt` |
| Restaurant monthly | `restaurant-{id}-transactions-monthly-{YYYY-MM}.csv` | same |

- Response headers: `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="..."`.
- Cells escape quotes/commas/newlines; timestamps ISO-8601; null dates empty string.
- Empty period → header-only CSV (no data lines).

## Module / file map

```text
src/
  routes/
    admin.routes.ts              # login/refresh/logout + OpenAPI
    dashboard.routes.ts          # metrics + report routes + OpenAPI
    index.ts                     # mounts /admin, /dashboard
  controllers/
    admin-auth.controller.ts
    dashboard.controller.ts      # JSON ok() vs sendCsv()
  services/
    admin-auth.service.ts
    dashboard.service.ts         # periods, ownership, CSV build
  repositories/
    dashboard.repository.ts
    user.repository.ts           # loads roles for admin checks
  middlewares/
    require-admin.middleware.ts
  types/
    dashboard/metrics.ts
    dashboard/reports.ts
    auth/session.ts              # AdminSession
  dtos/
    dashboard/dashboard-period.query.dto.ts
    dashboard/system-dashboard.response.dto.ts  # also RestaurantDashboardResponseDto
    auth/admin-auth-session.response.dto.ts
  errors/messages/dashboard.messages.ts
  mappers/auth.mapper.ts         # toAdminAuthSession
  docs/openapi.ts                # Admin Auth + Dashboard tags
  docs/registry.ts               # ADMIN_BEARER_SECURITY
  database/seeds/restaurant.seed.ts  # ADMIN upsert
```

## Cross-module calls

- `DashboardService.requireOwnedRestaurant` → `restaurantService.getById` (ownership; no restaurant repository import from dashboard service).
- `AdminAuthService` → `userService`, `refreshTokenService` (same pattern as customer/restaurant auth).

## Out of scope / known product gaps

- No platform **admin UI** (API + Swagger only).
- Payment ledger never reaches `PAID`; reports intentionally use orders.
- No migration required (reads existing order/customer/restaurant columns).
- Use-case flowchart/sequence diagrams under `src/docs/use-cases/` not yet added for dashboard (optional follow-up).
