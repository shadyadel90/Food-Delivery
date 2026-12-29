# Implementation

What is built and where to find it. How the difficult parts work is in [implementation-design.md](implementation-design.md); why the main choices were made is in [adr/](adr/README.md).

The API is Express 5, TypeScript, TypeORM and PostgreSQL with PostGIS. The generated OpenAPI document lists 75 endpoints. Each route file registers its own endpoints, and [openapi.ts](../../src/docs/openapi.ts) builds the document.

## Layers

`routes -> controllers -> services -> repositories -> models`. The rules are in [AGENTS.md](../../AGENTS.md) and are checked by `pnpm lint:arch` ([ADR 1](adr/0001-layered-architecture.md)).

| Folder | Job |
|---|---|
| [src/routes](../../src/routes) | Paths, middleware and OpenAPI entries. Mounted in [index.ts](../../src/routes/index.ts) |
| [src/middlewares](../../src/middlewares) | Sign-in checks, validation, rate limits, device cookie, errors |
| [src/dtos](../../src/dtos) | zod schemas for requests and responses |
| [src/controllers](../../src/controllers) | Read the request, call a service, send the answer |
| [src/services](../../src/services) | Business rules |
| [src/handlers/place-order](../../src/handlers/place-order) | The checks made before an order is written |
| [src/repositories](../../src/repositories) | All database access while serving requests |
| [src/models](../../src/models) | TypeORM entities |
| [src/mappers](../../src/mappers) | Entity to response |
| [src/types](../../src/types) | Named types, one folder per module |
| [src/errors](../../src/errors), [src/shared](../../src/shared), [src/enums](../../src/enums) | Error class and messages, helpers, fixed values |

## Request path

[server.ts](../../src/server.ts) connects to the database, then listens. [app.ts](../../src/app.ts) sets the order of every request:

1. helmet, CORS, body parsing, signed cookies
2. outside production only: request log and API docs
3. device cookie, then the two general rate limits
4. the router: strict sign-in limits where used, sign-in check, validation, controller
5. 404 handler, then [error handler](../../src/middlewares/error-handler.middleware.ts), which answers 400, 413 or 415 to a request it cannot read, hides unexpected error messages in production, and never logs what was sent

Every id in a request may be at most 2147483647, the largest the database holds ([id.ts](../../src/shared/id.ts), commit `2ead128`). A larger one gets 400.

## Modules

All paths are under `API_PREFIX`, `/api/v1` by default.

| Path | Routes | Main service |
|---|---|---|
| `/health` | [health.routes.ts](../../src/routes/health.routes.ts) | [health.service.ts](../../src/services/health.service.ts) |
| `/customers` | [customer.routes.ts](../../src/routes/customer.routes.ts) | [customer-auth](../../src/services/customer/customer-auth.service.ts), [customer](../../src/services/customer/customer.service.ts) |
| `/addresses` | [address.routes.ts](../../src/routes/address.routes.ts) | [address.service.ts](../../src/services/address.service.ts) |
| `/payment-methods` | [payment-method.routes.ts](../../src/routes/payment-method.routes.ts) | [payment-method.service.ts](../../src/services/payment-method.service.ts) |
| `/cart` | [cart.routes.ts](../../src/routes/cart.routes.ts) | [cart.service.ts](../../src/services/cart.service.ts) |
| `/orders` | [order.routes.ts](../../src/routes/order.routes.ts) | [order.service.ts](../../src/services/order.service.ts) |
| `/restaurants`, browsing | [customer-restaurant.routes.ts](../../src/routes/customer/customer-restaurant.routes.ts) | [customer-restaurant.service.ts](../../src/services/customer/customer-restaurant.service.ts) |
| `/restaurants`, owner | [restaurant routes](../../src/routes/restaurant) | [restaurant services](../../src/services/restaurant), [restaurant-order](../../src/services/restaurant-order.service.ts) |
| `/admin` | [admin.routes.ts](../../src/routes/admin.routes.ts) | [admin-auth.service.ts](../../src/services/admin-auth.service.ts) |
| `/dashboard` | [dashboard.routes.ts](../../src/routes/dashboard.routes.ts) | [dashboard.service.ts](../../src/services/dashboard.service.ts) |

Flowcharts and sequence diagrams for most customer and restaurant endpoints are in the [use cases](../../src/docs/use-cases/README.md).

## Sign-in

- **Three roles.** Customers, restaurant admins and platform admins each have their own login, refresh and logout. Three middlewares check the role in the token and then load the account: [customer](../../src/middlewares/require-customer.middleware.ts), [restaurant admin](../../src/middlewares/require-restaurant-admin.middleware.ts), [admin](../../src/middlewares/require-admin.middleware.ts).
- **Tokens.** [jwt.ts](../../src/shared/jwt.ts) signs an access token (15 minutes by default) and a refresh token (7 days by default) with different secrets. Only a SHA-256 hash of the refresh token is stored ([entity](../../src/models/refresh-token.entity.ts)).
- **One-time codes.** [otp.service.ts](../../src/services/otp.service.ts) makes six-digit codes. They last 2 minutes, allow 5 tries and open one session ([values](../../src/types/otp/otp.ts)). Only a keyed hash is stored.
- **SMS is not built.** In development the code is written to the API log instead (`queueOtpSms` in [customer-auth.service.ts](../../src/services/customer/customer-auth.service.ts)).

## Cart and orders

- A customer has one cart, and a cart holds dishes from one restaurant. A dish from a second restaurant is refused with 409. A dish has one line, with at most 99 of it. Each line stores its price and line total ([cart.service.ts](../../src/services/cart.service.ts), commits `638f972`, `56e768c`). A line and an order can be worth at most 99,999,999.99; above that the answer is 400 ([money.ts](../../src/shared/money.ts), commit `3cf7077`).
- A dish customers cannot see, because it, its menu or all its categories are off, is refused with 409 when added and 400 at checkout ([menu-item.ts](../../src/shared/menu-item.ts)). Search leaves it out too (commit `85d002e`).
- Every change to a cart first locks it ([ADR 12](adr/0012-lock-the-cart.md)).
- `POST /orders` runs five checks in order: cart, restaurant, address, payment method, totals ([chain](../../src/handlers/place-order/index.ts)). It then locks the cart, compares its prices with the menu and its lines with the ones it checked, and writes the order, its lines, the first tracking entry and a pending payment in one transaction. The service fee is always 0 ([order-calculation.handler.ts](../../src/handlers/place-order/order-calculation.handler.ts)).
- The restaurant moves an order through `pending`, `confirmed`, `preparing`, `onTheWay`, `delivered`. A customer can cancel while it is pending; a restaurant can also cancel once it is confirmed.
- A changed price answers 409 and the cart takes the new price ([ADR 13](adr/0013-price-changed-at-checkout.md)).
- A customer can follow a delivery and rate it. Saving a rating also updates the restaurant's average ([rating.service.ts](../../src/services/rating.service.ts)).

## Restaurants

- Owners register, sign in, edit their restaurant, and manage menus, categories and dishes.
- `isActive` decides whether customers can find the restaurant. `status` (`open`, `busy`, `pause`, `closed`) decides whether it takes orders ([ADR 8](adr/0008-restaurant-status.md)).
- A new restaurant starts active and closed (`registerRestaurant` in [restaurant.service.ts](../../src/services/restaurant/restaurant.service.ts)).
- `PATCH /restaurants/{restaurantId}/status` lets the owner set the status. Someone else's restaurant answers 403, an unknown value 400 (commit `e8f60b5`, [diagrams](../../src/docs/use-cases/README.md#set-restaurant-status)).

## Dashboard

Platform admins see system figures; owners see their own restaurant. Both can download daily and monthly CSV reports. The endpoints, figures and UTC periods are described in [dashboard-reports/implementation.md](../dashboard-reports/implementation.md). Money leaves out cancelled orders; the CSV files still list them.

## Rate limits and device identity

[rate-limit.middleware.ts](../../src/middlewares/rate-limit.middleware.ts) holds five limits. Every window is 15 minutes by default.

| Limit | Default | Counted by | Applies to |
|---|---|---|---|
| General | 300 | signed-in user, else device | everything except health, and docs outside production |
| General network | 1500 | IP address | the same |
| Sign-in device | 20 | device | sign-in routes |
| Sign-in account | 8 | phone, customer id or refresh token, plus IP | sign-in routes that send one of these |
| Sign-in network | 200 | IP address | sign-in routes |

"Sign-in routes" are the `POST` routes for register, login, codes, activate, password reset, refresh and logout. A blocked request gets 429. The limits are off when `NODE_ENV=test`. The device is a signed cookie, `fd_did` ([device-identity.middleware.ts](../../src/middlewares/device-identity.middleware.ts)), or a [fingerprint](../../src/middlewares/device-fingerprint.ts) when there is no valid cookie.

## API docs hidden in production

[app.ts](../../src/app.ts) mounts Swagger UI and `docs.json` only when `NODE_ENV` is not `production`, so both answer 404 there (commit `25a3554`, [test](../../tests/integration/docs.integration.test.ts)).

## Database

- [data-source.ts](../../src/database/data-source.ts) is the only connection setup. Each migration runs in its own transaction.
- There are 23 [migrations](../../src/database/migrations). The PostGIS image in [docker-compose.yml](../../docker-compose.yml) is required.
- Two indexes serve the dashboard, and the unique constraint on cart and dish serves cart lines ([ADR 10](adr/0010-dashboard-expression-indexes.md)). Measurements are in the [query diagnosis](../../scripts/perf/diagnosis.md).
- `cart.total_items` still exists in the database but no code uses it. [This migration](../../src/database/migrations/1789510000000-AllowCartWithoutTotalItems.ts) made it optional.
- The [seed](../../src/database/seeds/restaurant.seed.ts) adds sample users and restaurants. It needs `SEED_PASSWORD`.

## Settings

[env.ts](../../src/config/env.ts) checks every setting with zod at startup and stops if one is invalid. Start from [.env.example](../../.env.example).

| Setting | Note |
|---|---|
| `NODE_ENV` | A missing value means `development` |
| `DATABASE_*` | Host, user, password and name are required |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Required, at least 32 characters. The examples in `.env.example` pass this check, so replace them before any deployment |
| `DEVICE_ID_SECRET` | Optional. Derived from the refresh secret if missing |
| `CORS_ORIGIN` | `*` by default |
| `TRUST_PROXY` | `false`, or 1 to 32 proxies |
| `RATE_LIMIT_*` | Window and maximum for each of the five limits |
| `SEED_PASSWORD` | Only the seed needs it, at least 8 characters |
| `OTP_TEST_CODE_ENABLED` | `false` by default, ignored in production |

## Not built

Online payment and sending SMS. Other known gaps are in [analysis-gap.md](analysis-gap.md).
