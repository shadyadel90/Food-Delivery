<picture>
  <source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="docs/readme/open-phone-dark.svg">
  <source media="(max-width: 600px)" srcset="docs/readme/open-phone-light.svg">
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/open-wide-dark.svg">
  <img src="docs/readme/open-wide-light.svg" width="100%" alt="Three taps land on Place order at the same moment. Two come back with 409, and one becomes a pizza on a plate. The words say: Three taps. One order.">
</picture>

<h1 align="center">Food Delivery API</h1>

<p align="center">
  The part of a food app you never see:<br>the cart, the order, the rider on the way, and the numbers at the end of the day.
</p>

<p align="center">
  <a href="docs/full-tour.mp4"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/film-dark.svg"><img src="docs/readme/film-light.svg" height="56" alt="Watch the tour, two and a half minutes with sound"></picture></a>
  <a href="#quick-start"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/try-dark.svg"><img src="docs/readme/try-light.svg" height="56" alt="Run it"></picture></a>
</p>

<p align="center">
  <sub>A team project in Node.js and TypeScript. 74 endpoints for customers, restaurants and admins.</sub>
</p>

<br>

### Dinner, from the sofa.

<p align="center">
  <img src="docs/images/order.gif" width="300" alt="Picking a dish, ordering and following the delivery">
</p>

<br>

### The same dinner, from the kitchen and the office.

<img src="docs/images/dashboards.gif" width="100%" alt="A new order is accepted and the admin totals go up">

<sub>These screens are a design preview made on top of the API, not a built app. The dashboard figures match the fields that `/dashboard` returns. All names and numbers are sample data.</sub>

## Your turn

**You're hungry and the wifi is slow. You tap "Place order" three times at once. How many dinners arrive?**

<details>
<summary>Say it out loud, then open this</summary>
<br>

**One.** This is a real run of the API: two taps get `409`, one gets `201`.<br><br>

<img src="docs/images/one-order.gif" width="100%" alt="Terminal recording: two requests get 409, one gets 201">

</details>

## My part

I worked on the customer and admin side:

- Cart: viewing it and removing items
- Saved addresses
- Orders: checkout summary, restaurant order history, status, tracking, cancelling and rating, with tests
- Accounts: profile, deactivate and reactivate, password reset, logout and sign-in by code
- Admin sign-in, dashboard and CSV reports

## Quick start

```bash
cp .env.example .env          # then set SEED_PASSWORD
docker compose up --build
docker compose exec api pnpm migrate
docker compose exec api pnpm seed
```

The API docs open at `localhost:3000/api/v1/docs`. The seed is sample data for local use only.

## Not built yet

- Online payment
- Sending sign-in codes by SMS

## Look inside

<details>
<summary><b>What it does, and what it is built with</b></summary>
<br>

74 endpoints under `/api/v1`, for three kinds of people:

- **Customers:** accounts, saved addresses, cart, orders, tracking and ratings
- **Restaurant owners:** their restaurants and menus
- **Admins:** sign-in, a dashboard and CSV reports

**Built with.** Node.js 20+, TypeScript, Express 5, PostgreSQL with PostGIS, TypeORM, Zod, JWT, Docker, GitHub Actions

PostGIS is required because `restaurant.geoLocation` is a `geography` column. Environment variables are checked with zod, and the app stops at startup if one is missing.

</details>

<details>
<summary><b>Every screen of the design</b></summary>
<br>

The project is a backend. The phone screens and dashboards are a design preview made on top of it, not a built app. The dashboard figures match the fields that `/dashboard` returns, and all names and numbers are sample data.

![Admin and restaurant dashboards, on desktop and phone](docs/images/dashboards.webp)

![Ten customer screens for iPhone and Android](docs/images/screens.webp)

How we work: open an issue, branch from `main`, open a pull request. Details in [CONTRIBUTING.md](CONTRIBUTING.md).

</details>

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
    seeds/            Dev seed (restaurants, items, cart customer)
  docs/
    openapi.ts        OpenAPI spec
    swagger.ts        Swagger UI setup
    use-cases/        Cart and order flowcharts + sequence diagrams (Mermaid)
  dtos/
  enums/
  errors/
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
- Swagger UI: [http://localhost:3000/api/v1/docs](http://localhost:3000/api/v1/docs)
- OpenAPI JSON: [http://localhost:3000/api/v1/docs.json](http://localhost:3000/api/v1/docs.json)
- Postgres/PostGIS: `localhost:5433` (host `5432` is often already taken)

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
```

Pre-commit (Husky) runs `pnpm lint`, `pnpm lint:arch`, and `pnpm typecheck`. After `pnpm install` on a clone, the hook is installed automatically.

`pnpm lint:arch` fails if a service talks to TypeORM/`AppDataSource`, imports another module’s repository, a controller/route skips down to the database, or a named type/interface is declared in a repository or service.

Seed is idempotent. It creates:

| What | Value |
|---|---|
| Customer | `customer@food.local` / the password in `SEED_PASSWORD` |
| Cart | empty cart for that user |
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
<summary><b>Use cases, with diagrams</b></summary>
<br>

Guest cart, order, checkout quote, and restaurant order history flows. Diagrams are Mermaid and render on GitHub.

- [Use cases](src/docs/use-cases/README.md)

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
