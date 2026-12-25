# Dashboard & Reports — Sprint plan

Feature: **System + restaurant metrics APIs** and **daily/monthly CSV transaction reports**.

**Tracking:** [#112](https://github.com/abdullahashraf-dev/Food-Delivery/issues/112) · branch `feat/112-dashboard-reports`

Repo workflow: [CONTRIBUTING.md](../../CONTRIBUTING.md) (GitHub Flow). Architecture gates: [AGENTS.md](../../AGENTS.md).

This pack supersedes the earlier split tickets [#107](https://github.com/abdullahashraf-dev/Food-Delivery/issues/107)–[#111](https://github.com/abdullahashraf-dev/Food-Delivery/issues/111).

## Locked product defaults

| Concern | Rule |
|---|---|
| Active customers | `Customer.isActive === true` |
| Cancelled | Order status `canceled`; window uses `cancelledAt` when set, else placed/created |
| Not delivered | Status **NOT IN** (`delivered`, `canceled`, `failed`) for orders **placed today** (UTC) |
| Transactions (count / money) | Orders in period, cancelled ones left out: **count** + **sum(`totalAmount`)** — do **not** use `payment_transaction` (never reaches `PAID`) |
| Daily / monthly | UTC calendar windows; optional `?date=YYYY-MM-DD` / `?month=YYYY-MM` |
| Reports | CSV downloads (`text/csv` + `Content-Disposition`) |
| Auth | System endpoints: platform `admin` / `super_admin`. Restaurant endpoints: `requireRestaurantAdminAuth` + ownership |
| Shape | Aggregated dashboard endpoints **plus** separate report endpoints |

## Workflow

| Item | Value |
|---|---|
| Issue | [#112](https://github.com/abdullahashraf-dev/Food-Delivery/issues/112) |
| Branch | `feat/112-dashboard-reports` (from `develop`) |
| Docs | This directory (`docs/dashboard-reports/`) on the same branch |

One issue → one branch → one PR. Implementation, docs, and tests land together.

---

## Sprint 1 — Admin auth + system metrics

**Goal:** Platform admins can authenticate and read system-wide dashboard aggregates.

**Scope**

- `POST /api/v1/admin/login`, `/admin/refresh`, `/admin/logout`
- `requireAdminAuth` (JWT role `admin` \| `super_admin` + user type admin)
- `GET /api/v1/dashboard/system?date=&month=`
- Seed platform admin: phone `+970599000000`, password from `SEED_PASSWORD`, email `admin@food.local`
- OpenAPI: Admin Auth + Dashboard tags

**Out of scope:** Restaurant-scoped metrics, CSV reports, admin UI.

**Acceptance criteria**

- [x] Non-admin / missing token → `401` on system dashboard
- [x] Valid admin token returns restaurant/customer/active/order/cancel/transaction aggregates
- [x] `activeCustomerCount` uses `Customer.isActive === true`
- [x] Cancelled counts use status `canceled` and cancel-at window
- [x] `dailyTransactions` / `monthlyTransactions` = order count + sum `totalAmount` for UTC day/month
- [x] Seeded admin can log in after `pnpm seed`
- [x] Layering and `pnpm lint:arch` pass

**Depends on:** Existing JWT / refresh-token / user / order / customer models (already on `develop`).

---

## Sprint 2 — Restaurant metrics

**Goal:** Restaurant admins see metrics for **their** restaurant only.

**Scope**

- `GET /api/v1/dashboard/restaurants/:restaurantId?date=&month=`
- Auth: `requireRestaurantAdminAuth` + ownership (`restaurant.userId === req.userId`)
- Metrics include `dailyOrdersNotDeliveredCount` (in-progress statuses for today’s placements)

**Acceptance criteria**

- [x] Owner → `200` with scoped aggregates
- [x] Other restaurant’s token → `403`
- [x] Unknown `restaurantId` → `404`
- [x] Not-delivered definition matches locked default (via `IN_PROGRESS_ORDER_STATUSES`)
- [x] Transactions still order-based (not payment rows)

**Depends on:** Sprint 1 patterns (period parsing, repository aggregates) and existing restaurant auth.

---

## Sprint 3 — CSV transaction reports

**Goal:** Downloadable daily/monthly transaction CSVs for system and restaurant scopes.

**Scope**

- System: `GET /dashboard/system/reports/transactions/daily|monthly`
- Restaurant: `GET /dashboard/restaurants/:restaurantId/reports/transactions/daily|monthly`
- Same auth rules as matching dashboard endpoints
- Filenames include period label (e.g. `system-transactions-daily-2026-11-15.csv`)

**CSV columns**

- System: `orderId,restaurantId,customerId,status,totalAmount,serviceFees,placedAt,createdAt,cancelledAt`
- Restaurant: `orderId,customerId,status,totalAmount,serviceFees,placedAt,createdAt,cancelledAt`

**Acceptance criteria**

- [x] Responses are CSV attachments (not JSON envelopes)
- [x] Empty period still returns header row
- [x] Ownership / admin rules enforced identically to metrics
- [x] OpenAPI documents CSV content type

**Depends on:** Sprints 1–2 (auth + period helpers + order query builders).

---

## Sprint 4 — Tests, docs polish, OpenAPI

**Goal:** Confidence for merge; next engineer can verify without rediscovering edge cases.

**Scope**

- Unit tests for dashboard service (periods, CSV, ownership)
- Admin auth / middleware tests as needed
- Manual curl checklist in [test.md](./test.md)
- Confirm OpenAPI descriptions match behavior
- Keep [implementation.md](./implementation.md) / [handover.md](./handover.md) accurate

**Acceptance criteria**

- [x] `pnpm lint && pnpm lint:arch && pnpm typecheck && pnpm test` green (on `feat/112-dashboard-reports`)
- [x] Edge cases covered in unit tests: empty day, invalid `date`/`month`, ownership `403`, admin-only `401`
- [ ] Manual API checklist still recommended once against seed/Docker
- [x] Handover lists remaining gaps (no PAID payments, no platform admin UI)

**Depends on:** Sprints 1–3 code on the same feature branch.

---

## Ordering

```text
Sprint 1 (admin + system) ──► Sprint 2 (restaurant) ──► Sprint 3 (CSV)
                                                              │
                                                              ▼
                                                         Sprint 4 (tests)
Docs live on the same branch as implementation (#112).
```

All sprints are implemented on `feat/112-dashboard-reports` under issue [#112](https://github.com/abdullahashraf-dev/Food-Delivery/issues/112).
