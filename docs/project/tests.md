# Tests

What is checked automatically, what was checked by hand against a real database, and what nobody has checked.

## How the tests run

`pnpm test` starts [tests/run.mjs](../../tests/run.mjs). It runs every `*.test.ts` file in its own Node process and fails if any file fails. [tests/setup.mjs](../../tests/setup.mjs) fills in safe settings, so no `.env` and no database are needed: most tests replace the repositories with stand-ins. The command for a single file is in [AGENTS.md](../../AGENTS.md#tests).

The same four checks run before every commit ([.husky/pre-commit](../../.husky/pre-commit)) and on GitHub for pull requests and pushes to `main` or `develop` ([ci-cd.yml](../../.github/workflows/ci-cd.yml)). GitHub also builds the Docker image.

## Results

Run on 2026-12-29 on the code at commit `e8f60b5`, with Node 22.24.0, pnpm 10.30.2 and the locked packages.

- `pnpm lint`: no errors
- `pnpm lint:arch`: no errors, 336 modules and 894 dependencies
- `pnpm typecheck`: no errors
- Tests: 486 passed, 0 failed, in 55 files. Right after the team merge (`7e8fc61`) there were 451 in 51 files. `pnpm test` was then run on the finished branch, on Node 22.24.0 and on Node 20.20.2: 486 passed both times.

| Folder | Files | Tests |
|---|---|---|
| [config](../../tests/config) | 1 | 5 |
| [controllers](../../tests/controllers) | 4 | 58 |
| [database](../../tests/database) | 1 | 1 |
| [dtos](../../tests/dtos) | 13 | 47 |
| [integration](../../tests/integration) | 4 | 96 |
| [mappers](../../tests/mappers) | 3 | 10 |
| [middlewares](../../tests/middlewares) | 5 | 52 |
| [repositories](../../tests/repositories) | 2 | 5 |
| [services](../../tests/services) | 21 | 210 |
| [shared](../../tests/shared) | 1 | 2 |
| Total | 55 | 486 |

The "integration" tests send real HTTP requests to the app, but not to a real database.

## What the important ones prove

**Cart and orders**

- A cart line stores its price and total, a dish from a second restaurant gets 409, and an unknown dish gets 404: [cart.service.test.ts](../../tests/services/cart.service.test.ts).
- A cart that was already ordered does not produce a second order. A cancel and a confirm on the same order cannot both win: [order-actions.service.test.ts](../../tests/services/order-actions.service.test.ts).
- An order is refused with 409, and nothing is written, when the restaurant is busy, paused or closed. An inactive or unknown restaurant gets 404: [place-order-restaurant-status.test.ts](../../tests/services/place-order-restaurant-status.test.ts).
- An owner can set the status of their own restaurant only: [restaurant.service.test.ts](../../tests/services/restaurant.service.test.ts) and [restaurant-management.integration.test.ts](../../tests/integration/restaurant-management.integration.test.ts).

**Sign-in**

- Of two simultaneous uses of one refresh token, one succeeds and one gets 401: [refresh-token.service.test.ts](../../tests/services/refresh-token.service.test.ts). The check and the change are one SQL `UPDATE`: [refresh-token.repository.test.ts](../../tests/repositories/refresh-token.repository.test.ts).
- The test code 123456 is off by default, on only when the setting is on, and never on in production: [env-otp-test-code.test.ts](../../tests/config/env-otp-test-code.test.ts) and [otp.service.test.ts](../../tests/services/otp.service.test.ts).

**Limits, docs and money**

- Too many requests get 429, counted per user, device, account and network: [rate-limit.middleware.test.ts](../../tests/middlewares/rate-limit.middleware.test.ts) and [rate-limit.integration.test.ts](../../tests/integration/rate-limit.integration.test.ts).
- The API docs answer 404 in production: [docs.integration.test.ts](../../tests/integration/docs.integration.test.ts).
- Cancelled orders are left out of the dashboard money: [dashboard.repository.test.ts](../../tests/repositories/dashboard.repository.test.ts).
- The seed stops when `SEED_PASSWORD` is missing: [seed-password.test.ts](../../tests/database/seed-password.test.ts).

## The run against a real database

Run on 2026-12-29 over HTTP, with the `postgis/postgis:16-3.5-alpine` image in Docker and the API started from source in `node:20-slim` containers. The script was a throwaway and is not in the repo.

The API image could not be built as written, because the test machine blocks the Alpine package site that [Dockerfile](../../Dockerfile#L3) line 3 downloads from. With only that line replaced, both images built. `docker compose up` with the development image and the final source then worked: 21 migrations, the seed, an owner's sign-in, a sign-in code in the log and the docs page. The production image, built one commit before `e8f60b5`, also started, and its docs answered 404.

All 21 migrations ran on an empty database, and the seed ran twice without an error. Every check passed:

- **Sign-in:** register, then sign in with the real code from the API log. 123456 was refused by default, refused with `NODE_ENV` missing, refused in production even with the setting on, and accepted in development with it on.
- **Refresh token:** 8 simultaneous uses, 10 rounds, one new session each round. For comparison, five rounds with the old code opened 1, 8, 8, 8 and 8 sessions.
- **Cart:** the line price and total were right, and a dish from a second restaurant got 409.
- **Order:** three taps at once gave one 201 and two 409. The order then went through confirmed, preparing, on the way and delivered, and the customer rated it.
- **Cancel against confirm:** in 5 rounds, one request won and the other got 409.
- **Dashboard:** one order added 84.00 to the day. Cancelled orders added nothing.
- **Restaurant status:** a new restaurant started closed. Orders got 409 while it was closed, busy or paused, the cart was kept, and an order went through once the owner opened it. Another owner got 403, a customer and a guest got 401, and a wrong value got 400.
- **Limits:** ten wrong passwords gave eight 401 and then two 429 with a `Retry-After` header.
- **Docs:** 200 in development, 404 in production.

## Not covered

**By the automated tests**

- No automated test uses a real database. Migrations, database constraints and real simultaneous requests were only checked in the run above.
- These have no test file of their own: saved addresses ([address.service.ts](../../src/services/address.service.ts)), payment methods ([payment-method.service.ts](../../src/services/payment-method.service.ts)), and changing or removing a cart line (`editItem` and `removeItem` in [cart.service.ts](../../src/services/cart.service.ts#L40-L59)).
- The speed checks in [scripts/perf](../../scripts/perf/diagnosis.md) need a real database and are not part of `pnpm test` or GitHub. Run by hand on 2026-12-29 with 100,000 orders, all 9 queries passed; the slowest took 12.9 ms.

**By this job**

- `docker compose up --build` exactly as written
- A Mac
- GitHub Actions on this branch
- A deployment
- The load test, [load-place-order.mjs](../../scripts/load-place-order.mjs), and the speed checks at their full size

Problems found while reading the code are in [analysis-gap.md](analysis-gap.md).
