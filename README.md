<picture>
  <source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="docs/readme/open-phone-dark.svg">
  <source media="(max-width: 600px)" srcset="docs/readme/open-phone-light.svg">
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/open-wide-dark.svg">
  <img src="docs/readme/open-wide-light.svg" width="100%" alt="Three taps land on Place order at the same moment. Two come back with 409, and one becomes a pizza on a plate. The words say: Three taps. One order.">
</picture>

<h1 align="center">Food Delivery API</h1>

<p align="center">
  <b>The backend of a food delivery app, built by a team.</b><br>
  Customers order, restaurants run their menus, and admins follow the numbers.
</p>

<p align="center">
  <a href="#my-part">My part</a> &nbsp;·&nbsp; <a href="#how-it-is-built">How it is built</a> &nbsp;·&nbsp; <a href="#quick-start">Run it</a>
</p>

<p align="center">
  <sub>I'm Shady Adel, and this is my own copy. The team's original is <a href="https://github.com/abdullahashraf-dev/Food-Delivery">abdullahashraf-dev/Food-Delivery</a>.</sub>
</p>

## Three taps, one order

You're hungry and the wifi is slow, so you tap "Place order" three times. One dinner arrives, not three.

<img src="docs/images/one-order.gif" width="100%" alt="Terminal recording: three orders sent at the same moment. Two get 409 and one gets 201">

This is a real run of the API. The first order takes the cart, and the other two get `409`.

## What it does

75 endpoints, for three kinds of people:

- **Customers:** accounts, saved addresses, a cart, orders, tracking and ratings
- **Restaurant owners:** their restaurant, its menus, opening and closing, and incoming orders
- **Admins:** a dashboard and CSV reports

And it takes care of the awkward moments:

- **The price changed.** Checkout stops, the cart shows the new price, and the customer decides.
- **The restaurant closed.** It takes no orders until its owner opens it again.
- **Cancel and confirm arrive together.** Only one of them wins.
- **A sign-in code is used twice at once.** It opens one session.

## My part

I built these, on the customer and admin side:

- **Cart:** viewing it and removing items
- **Orders:** checkout summary, order history for restaurants, status, tracking, cancelling and rating
- **Accounts:** profile, password reset, sign-in by code, logout, and turning an account off and on
- **Addresses:** saved delivery addresses
- **Admin:** sign-in, the dashboard and CSV reports

The rest is the team's work. The fixes made only in this copy, including the one-order rule and the four awkward moments above, were written with Claude. [Who did what, commit by commit](docs/project/sprints.md).

## How it is built

<picture>
  <source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="docs/readme/layers-phone-dark.svg">
  <source media="(max-width: 600px)" srcset="docs/readme/layers-phone-light.svg">
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/layers-wide-dark.svg">
  <img src="docs/readme/layers-wide-light.svg" width="100%" alt="A request goes through five steps: route, controller, service, repository, and PostgreSQL with PostGIS">
</picture>

Each layer talks only to the next one, and a check fails if the code skips a step.

**Built with** Node.js, TypeScript, Express 5, PostgreSQL with PostGIS, TypeORM, Zod, JWT and Docker.

**Checked with** 565 automated tests. Nine key database queries were also run with 100,000 orders on 29 December 2026, and all stayed within their time limits.

The reasons behind the main choices are in the [decision records](docs/project/adr/README.md).

## Quick start

You need Docker.

```bash
git clone https://github.com/shadyadel90/Food-Delivery.git
cd Food-Delivery
cp .env.example .env          # then set SEED_PASSWORD, 8 characters or more
docker compose up --build
```

In a second terminal:

```bash
docker compose exec api pnpm migrate
docker compose exec api pnpm seed
```

Open `localhost:3000/api/v1/docs` to try every endpoint. The seed adds sample data for local use only.

No text messages are sent, so sign-in codes appear in the API log: `docker compose logs api | grep OTP`.

## Not built yet

- Online payment
- Sending sign-in codes by SMS
- An app. This project is the backend only

[Known gaps](docs/project/analysis-gap.md) lists the rest.

## What an app on top could look like

**This is a design preview, not a built app.** It was made with Claude to show what the API is for. All names and numbers are sample data.

<p align="center">
  <img src="docs/images/order.gif" width="260" alt="Design preview: picking a dish, ordering and following the delivery">
</p>

<details>
<summary><b>More of the design, and a short film</b></summary>
<br>

![Design preview: admin and restaurant dashboards, on desktop and phone](docs/images/dashboards.webp)

![Design preview: ten customer screens for iPhone and Android](docs/images/screens.webp)

[Watch the film](docs/full-tour.mp4), two and a half minutes with sound. It was made on 25 December 2026, so its endpoint and test counts are older than this page.

</details>

## More detail

**Documents:** [Scope](docs/project/scope.md) · [Timeline](docs/project/sprints.md) · [Implementation](docs/project/implementation.md) · [Design](docs/project/implementation-design.md) · [Plan](docs/project/implementation-plan.md) · [Tests](docs/project/tests.md) · [Handoff](docs/project/handoff.md) · [Contributing](CONTRIBUTING.md)

<details>
<summary><b>Project structure</b></summary>
<br>

```
src/
  app.ts              Express app (middleware + routes)
  server.ts           Process entry: env → database → listen
  config/             zod-validated env
  controllers/
  database/
    data-source.ts    TypeORM DataSource
    migrations/       Schema migrations
    seeds/            Dev seed (roles, admin, customers, restaurants, items)
  docs/
    openapi.ts        OpenAPI spec
    swagger.ts        Swagger UI setup (non-production only)
    use-cases/        API flowcharts + sequence diagrams (Mermaid)
  dtos/
  enums/
  errors/
  handlers/
  mappers/
  middlewares/
  models/             TypeORM entities
  repositories/
  routes/
  services/
  shared/
  types/              Module types and interfaces (not in repositories or services)
```

</details>

<details>
<summary><b>Setup, step by step</b></summary>
<br>

Copy env, set `SEED_PASSWORD` in `.env`, then start the stack in Docker:

```bash
cp .env.example .env
docker compose up --build
```

Published on the host:

- API: [http://localhost:3000](http://localhost:3000)
- Swagger UI (non-production only): [http://localhost:3000/api/v1/docs](http://localhost:3000/api/v1/docs)
- OpenAPI JSON (non-production only): [http://localhost:3000/api/v1/docs.json](http://localhost:3000/api/v1/docs.json)
- Postgres/PostGIS: `localhost:5433` (host `5432` is often already taken)

Swagger UI and OpenAPI JSON are only mounted when `NODE_ENV` is not `production`. In `production`, `/api/v1/docs` and `/api/v1/docs.json` return `404`.

The API container talks to Postgres on the Compose network (`postgres:5432`). Your laptop is not on that network; use the published host port instead.

</details>

<details>
<summary><b>Database schema and seed</b></summary>
<br>

After Postgres is healthy, apply migrations and seed from the **API container** (Compose already sets `DATABASE_HOST=postgres` and `DATABASE_PORT=5432`):

```bash
docker compose exec api pnpm migrate
docker compose exec api pnpm seed
docker compose exec api pnpm exec tsx ./node_modules/typeorm/cli.js migration:generate -d src/database/data-source.ts src/database/migrations/AddSomething
```

Rebuild the API image after changing `package.json` scripts (`docker compose up --build`).

Useful scripts (run inside the container):

```bash
pnpm migration:run      # apply pending migrations
pnpm migration:revert   # revert last migration
pnpm migration:show     # list migration status
pnpm seed               # upsert roles, customer, restaurants, menu items
pnpm lint               # oxlint
pnpm lint:arch          # layer boundaries + types must live in src/types/<module>
pnpm typecheck          # tsc --noEmit
pnpm test               # unit and integration tests
```

Pre-commit (Husky) runs `pnpm lint`, `pnpm lint:arch`, `pnpm typecheck`, and `pnpm test`. After `pnpm install` on a clone, the hook is installed automatically.

`pnpm lint:arch` fails if a service talks to TypeORM/`AppDataSource`, imports another module’s repository, a controller/route skips down to the database, or a named type/interface is declared in a repository or service.

To accept the test code `123456` as well as the real sign-in codes, set `OTP_TEST_CODE_ENABLED=true` in `.env`. It is off by default and never works in production.

A new restaurant starts closed. Its owner opens it with `PATCH /restaurants/{restaurantId}/status`.

Seed is idempotent. It creates:

| What | Value |
|---|---|
| Platform admin | `admin@food.local` (`+970599000000`) / the password in `SEED_PASSWORD` |
| Customer | `customer@food.local` (`+970599000001`) / the password in `SEED_PASSWORD` |
| Cart | two Classic Smash burgers for that user |
| Smash Burger | burgers, sides, drinks |
| Napoli Pizza | pizzas, sides, drinks |

</details>

<details>
<summary><b>Browse the database, no terminal</b></summary>
<br>

Connect any GUI (SQLTools, DBeaver, pgAdmin, TablePlus) to the **published** port:

| Field | Value |
|---|---|
| Host | `localhost` |
| Port | `5433` |
| Database | `food_delivery` |
| User | `food_delivery` |
| Password | `food_delivery` |
| SSL | off |

Do not use hostname `postgres` from your machine; that name only resolves inside Docker.

</details>

<details>
<summary><b>Run the API on the host</b></summary>
<br>

Postgres still needs to be running (Docker is fine):

```bash
pnpm install
pnpm dev
```

Set `DATABASE_PORT` in `.env` to the published Postgres port (`5433` if you use Compose from the host).

Health checks:

- `GET /api/v1/health` — process is up
- `GET /api/v1/health/ready` — process + database

The process **exits on startup** if `.env` is missing or invalid. Customer routes authenticate with a Bearer access token.

</details>

<details>
<summary><b>Rate limiting</b></summary>
<br>

All routes under `API_PREFIX` use rate limiting (disabled when `NODE_ENV=test`), returning `429 Too Many Requests` with `{ "success": false, "message": "Too many requests" }` and standard `RateLimit-*` / `Retry-After` headers when exceeded:

- **General limits:** Scoped per authenticated user (`user:<id>`) or, for guests, per signed `fd_did` HttpOnly device cookie (falling back to a passive IP + device fingerprint), plus a per-IP network safety net. `/health` (and `/docs` / `/docs.json` in non-production) bypass the general limiter.
- **Credential limits:** Auth endpoints (customer, restaurant, and platform admin login, OTP, password reset, refresh, logout, and registration) add stricter per-device, per-account+IP, and per-IP limits.
- **Configuration:** Controlled via `TRUST_PROXY`, `DEVICE_ID_SECRET`, and `RATE_LIMIT_*` variables in `.env.example`.

</details>

<details>
<summary><b>Query performance tests</b></summary>
<br>

Opt-in checks that run the risky repository queries against a **real Postgres** with production-like data volume and assert two things per query: the **plan shape** (no seq scan on guarded tables, required index present) and a **time budget** (median of 5 measured runs, after 2 discarded warmups). Not part of `pnpm test`/CI — CI has no Postgres.

Prerequisites: Docker Postgres up, migrations applied to the perf database (a **separate** database, `food_delivery_perf`, so your dev data is never touched):

```bash
docker compose up -d postgres
$env:DATABASE_NAME='food_delivery_perf'; pnpm migration:run   # PowerShell; use DATABASE_NAME=... pnpm migration:run on bash
pnpm perf:fixture    # rebuild ~40s: 100k orders, 300k order items, 5k carts/15k cart items, ...
pnpm perf:explain    # run the checks; exit 0 = green, 1 = failure, 2 = cannot run
pnpm perf:plans <id> # diagnosis: print + save the full EXPLAIN (ANALYZE, BUFFERS)
                     # text plan for query id(s) to scripts/perf/plans/<orders>-<id>.txt
```

**Why these queries (not all of them).** `scripts/perf/queries.mjs` holds ~9 of the ~25 query sites, chosen by risk: queries that scan user-scale tables (`order`, `cart_item`), sit on hot paths (order screens, checkout, dashboard), or whose plan shape silently degrades as data grows. Skipped on purpose: PK/foreign-key lookups, writes, `SELECT 1`, and the COUNT/itemCount follow-ups of paged lists (same index as the primary statement). Each entry documents its `why`.

**Budget tiers:** 50 ms indexed lookups/history · 100 ms paged lists · 150 ms aggregates and period reports · 1500 ms for the unbounded transaction report. Date-range aggregates over `COALESCE(...)` expressions are served by matching covering expression indexes and guarded with `noSeqScan` + `requireIndex`; row lookups likewise forbid seq scan and name their index (full diagnosis: `scripts/perf/diagnosis.md`). The transaction report is deliberately budget-only (`allowSeqScan: true`): it returns ~799k rows at 6.4M orders, so its cost tracks rows returned rather than table size, and forcing the index measured ~8.5× slower.

**Failure loop:** `detect` (the script prints the violated plan rule and time) → `diagnose` (`pnpm perf:plans <id>` for the full plan, verdict recorded in `scripts/perf/diagnosis.md`) → `fix` (add the index: a TypeORM migration plus entity metadata in the same change — plain indexes as `@Index('IDX_...', [...])`, expression indexes as `@Index('IDX_...', { synchronize: false })` with the DDL owned by the migration) → `verify` (`pnpm perf:explain` again) → `guard` (the check now fails if the index disappears).

**Re-capturing SQL.** The statements in `queries.mjs` are copied verbatim from what the repositories actually emit. After changing a repository query:

```bash
pnpm perf:fixture && pnpm perf:capture   # writes scripts/perf/captured-sql.json
```

then copy the new statement(s) into `queries.mjs` by hand (keep the budget/plan rules) and re-run `pnpm perf:explain`.

</details>

<details>
<summary><b>Use cases, with diagrams</b></summary>
<br>

Customer authentication, profile, cart, checkout, order, payment method, address, restaurant management, and restaurant browsing flows. Diagrams are Mermaid and render on GitHub.

- [Full use-cases guide](src/docs/use-cases/README.md)

**Cart** (`Authorization: Bearer`)

- [Add item](src/docs/use-cases/cart/add-item/add_item-flowchart.md) · [sequence](src/docs/use-cases/cart/add-item/add_item-sequence-diagram.md)
- [View cart](src/docs/use-cases/cart/view-cart/view-cart-flowchart.md) · [sequence](src/docs/use-cases/cart/view-cart/view-cart-sequence-diagram.md)
- [Edit item](src/docs/use-cases/cart/edit-item/edit-item-flowchart.md) · [sequence](src/docs/use-cases/cart/edit-item/edit-item-sequence-diagram.md)
- [Delete item](src/docs/use-cases/cart/delete-item/delete-item-flowchart.md) · [sequence](src/docs/use-cases/cart/delete-item/delete-item-sequence-diagram.md)
- [Clear cart](src/docs/use-cases/cart/clear-cart/clear-cart-flowchart.md) · [sequence](src/docs/use-cases/cart/clear-cart/clear-cart-sequence-diagram.md)

**Auth**

- [Register](src/docs/use-cases/customer-authentication/customer-register/customer-register-flowchart.md) · [sequence](src/docs/use-cases/customer-authentication/customer-register/customer-register-sequence-diagram.md) — `POST /customers/register`
- [Verify phone](src/docs/use-cases/customer-authentication/customer-verify/customer-verify-flowchart.md) · [sequence](src/docs/use-cases/customer-authentication/customer-verify/customer-verify-sequence-diagram.md) — `POST /customers/verify-phone`
- [Resend OTP](src/docs/use-cases/customer-authentication/customer-resend-otp/customer-resend-otp-flowchart.md) · [sequence](src/docs/use-cases/customer-authentication/customer-resend-otp/customer-resend-otp-sequence-diagram.md) — `POST /customers/resend-otp`
- [Login](src/docs/use-cases/customer-authentication/customer-login/customer-login-flowchart.md) · [sequence](src/docs/use-cases/customer-authentication/customer-login/customer-login-sequence-diagram.md) — `POST /customers/login`
- [Send login code](src/docs/use-cases/customer-authentication/customer-login-send-otp/customer-login-send-otp-flowchart.md) · [sequence](src/docs/use-cases/customer-authentication/customer-login-send-otp/customer-login-send-otp-sequence-diagram.md) — `POST /customers/login/send-otp`
- [Login with code](src/docs/use-cases/customer-authentication/customer-login-verify-otp/customer-login-verify-otp-flowchart.md) · [sequence](src/docs/use-cases/customer-authentication/customer-login-verify-otp/customer-login-verify-otp-sequence-diagram.md) — `POST /customers/login/verify-otp`
- [Refresh](src/docs/use-cases/customer-authentication/customer-refresh/customer-refresh-flowchart.md) · [sequence](src/docs/use-cases/customer-authentication/customer-refresh/customer-refresh-sequence-diagram.md) — `POST /customers/refresh`

**Order**

- [Order summary](src/docs/use-cases/order/summary/order-summary-flowchart.md) · [sequence](src/docs/use-cases/order/summary/order-summary-sequence-diagram.md) — `GET /orders/summary` (`Authorization: Bearer`)
- [Place order](src/docs/use-cases/order/place-order/place-order-flowchart.md) · [sequence](src/docs/use-cases/order/place-order/place-order-sequence-diagram.md) — `POST /orders` (`Authorization: Bearer`)
- [Order details](src/docs/use-cases/order/order-details/order-details-flowchart.md) · [sequence](src/docs/use-cases/order/order-details/order-details-sequence-diagram.md) — `GET /orders/:orderId` (`Authorization: Bearer`)
- [Restaurant order history](src/docs/use-cases/order/restaurant-history/restaurant-order-history-flowchart.md) · [sequence](src/docs/use-cases/order/restaurant-history/restaurant-order-history-sequence-diagram.md) — `GET /restaurants/:restaurantId/orders`
- [Customer order history](src/docs/use-cases/order/customer-history/customer-order-history-flowchart.md) · [sequence](src/docs/use-cases/order/customer-history/customer-order-history-sequence-diagram.md) — `GET /customers/orders` (`Authorization: Bearer`)

</details>
