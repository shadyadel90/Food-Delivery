# Tests

What is checked automatically, what was checked by hand against a real database, and what nobody has checked.

## How the tests run

`pnpm test` starts [tests/run.mjs](../../tests/run.mjs). It runs every `*.test.ts` file in its own Node process and fails if any file fails. [tests/setup.mjs](../../tests/setup.mjs) fills in safe settings, so no `.env` and no database are needed: most tests replace the repositories with stand-ins. The command for a single file is in [AGENTS.md](../../AGENTS.md#tests).

The same four checks run before every commit ([.husky/pre-commit](../../.husky/pre-commit)) and on GitHub for pull requests and pushes to `main` or `develop` ([ci-cd.yml](../../.github/workflows/ci-cd.yml)). GitHub also builds the Docker image.

## Results

Run on 2026-12-29 on the code at commit `85d002e`, with Node 22.24.0, pnpm 10.30.2 and the locked packages.

- `pnpm lint`: no errors
- `pnpm lint:arch`: no errors, 342 modules and 920 dependencies
- `pnpm typecheck` and `pnpm build`: no errors
- Tests: 565 passed, 0 failed, in 64 files. There were 556 in 62 files after the eight fixes, and 486 in 55 before them.
- `pnpm audit --prod` and `pnpm audit`: no known vulnerabilities. Before, `--prod` listed 9.

| Folder | Files | Tests |
|---|---|---|
| [config](../../tests/config) | 2 | 12 |
| [controllers](../../tests/controllers) | 4 | 58 |
| [database](../../tests/database) | 1 | 1 |
| [dtos](../../tests/dtos) | 15 | 53 |
| [integration](../../tests/integration) | 5 | 107 |
| [mappers](../../tests/mappers) | 3 | 10 |
| [middlewares](../../tests/middlewares) | 6 | 60 |
| [repositories](../../tests/repositories) | 6 | 21 |
| [services](../../tests/services) | 21 | 241 |
| [shared](../../tests/shared) | 1 | 2 |
| Total | 64 | 565 |

The "integration" tests send real HTTP requests to the app, but not to a real database.

## What the important ones prove

**Cart and orders**

- A cart line stores its price and total, a dish from a second restaurant gets 409, and an unknown dish gets 404: [cart.service.test.ts](../../tests/services/cart.service.test.ts).
- A cart that was already ordered does not produce a second order. A cancel and a confirm on the same order cannot both win: [order-actions.service.test.ts](../../tests/services/order-actions.service.test.ts).
- A dish from a disabled menu or category is refused, five adds at once keep one line with the full quantity, and a line stops at 99: [cart.service.test.ts](../../tests/services/cart.service.test.ts), [cart.repository.test.ts](../../tests/repositories/cart.repository.test.ts), [cart-quantity.dto.test.ts](../../tests/dtos/cart-quantity.dto.test.ts).
- Every id in the API document has the largest value the database holds, so a new endpoint without the limit fails the test: [id-limit.dto.test.ts](../../tests/dtos/id-limit.dto.test.ts).
- A line or an order above 99,999,999.99 gets 400 and nothing is written: [cart.service.test.ts](../../tests/services/cart.service.test.ts), [order-actions.service.test.ts](../../tests/services/order-actions.service.test.ts).
- Search asks the database only for dishes that can be ordered: [menu-item.repository.test.ts](../../tests/repositories/menu-item.repository.test.ts).
- A changed price answers 409, writes no order and keeps the cart. A cart edited during checkout is not ordered: [order-actions.service.test.ts](../../tests/services/order-actions.service.test.ts).
- A rating and the new average are saved in one transaction: [rating.service.test.ts](../../tests/services/rating.service.test.ts).
- An order is refused with 409, and nothing is written, when the restaurant is busy, paused or closed. An inactive or unknown restaurant gets 404: [place-order-restaurant-status.test.ts](../../tests/services/place-order-restaurant-status.test.ts).
- An owner can set the status of their own restaurant only: [restaurant.service.test.ts](../../tests/services/restaurant.service.test.ts) and [restaurant-management.integration.test.ts](../../tests/integration/restaurant-management.integration.test.ts).

**Sign-in**

- Of two simultaneous uses of one refresh token, one succeeds and one gets 401: [refresh-token.service.test.ts](../../tests/services/refresh-token.service.test.ts). The check and the change are one SQL `UPDATE`: [refresh-token.repository.test.ts](../../tests/repositories/refresh-token.repository.test.ts).
- One code sent six times at once opens one session, and of 100 simultaneous guesses only five are compared: [otp.service.test.ts](../../tests/services/otp.service.test.ts).
- The test code 123456 is off by default, on only when the setting is on, and never on in production: [env-otp-test-code.test.ts](../../tests/config/env-otp-test-code.test.ts) and [otp.service.test.ts](../../tests/services/otp.service.test.ts).

**Limits, docs and money**

- Too many requests get 429, counted per user, device, account and network: [rate-limit.middleware.test.ts](../../tests/middlewares/rate-limit.middleware.test.ts) and [rate-limit.integration.test.ts](../../tests/integration/rate-limit.integration.test.ts).
- The API docs answer 404 in production: [docs.integration.test.ts](../../tests/integration/docs.integration.test.ts).
- Broken JSON gets 400, too much gets 413, and neither the answer nor the log holds the password that was sent: [request-errors.integration.test.ts](../../tests/integration/request-errors.integration.test.ts).
- The lock file holds no version of the six packages below its patched one: [patched-packages.test.ts](../../tests/config/patched-packages.test.ts).
- Cancelled orders are left out of the dashboard money: [dashboard.repository.test.ts](../../tests/repositories/dashboard.repository.test.ts).
- The seed stops when `SEED_PASSWORD` is missing: [seed-password.test.ts](../../tests/database/seed-password.test.ts).

## The three small fixes on a real database

Run on 2026-12-29, set up like the run below, on a new database with all 23 migrations and the seed. The same script ran on the old code (`3629a3e`), where 13 checks failed, and on `85d002e`, where all passed. The script for the eight fixes then passed twice more on `85d002e`.

| Check | Old code | New code |
|---|---|---|
| 1e12 for each of the 56 ids in paths | 500 for most | 400 for all |
| 1e12 for ids in a body: dish, address, payment method, customer, category | 500 | 400 |
| 2147483647, the largest id | 404 | 404 |
| 99 of a dish priced 2,000,000 | 500 | 400, cart empty |
| Adding to or editing a line past the limit | 500 | 400, cart as it was |
| Checkout after a new price takes a line past the limit | 500 | 400, no order, cart as it was |
| Checkout when the whole order is past the limit | 500 | 400, no order, cart as it was |
| An order of exactly 99,999,999.99 | 201 | 201 |
| Search for a dish whose only category is disabled | listed | not listed, and the cart refuses it |
| Search for a dish with one of its two categories active | listed | listed once |

A page number of 1e15 answers 200 with an empty page, so pages needed no change.

## The eight fixes on a real database

Run on 2026-12-29 over HTTP, against the `postgis/postgis:16-3.5-alpine` image in Docker. The API ran on the host from `pnpm build`, with the rate limits raised so they did not hide the results. All 23 migrations ran on an empty database, and the seed ran twice. The same script also ran on the old code (`50be739`), where 18 checks failed. On the new code every check passed, in three runs in a row. The script is not in the repo.

| # | Check | Old code | New code |
|---|---|---|---|
| 1 | One code, 6 requests at once, 8 rounds: sessions per round | up to 6 | always 1 |
| 1 | 30 wrong guesses at once, 4 rounds: guesses compared | 21 to 28 | 5, then the right code is refused |
| 2 | Add and order from a disabled menu, and from a disabled category | 200 and 201 | 409 and 400 |
| 3 | Price 28 to 40, two in the cart | charged 56 | 409, no order, cart shows 40, next try charges 80 |
| 4 | One 5-star rating | stays 4.60 | 5.00 |
| 4 | Six ratings at once | stays 4.60 | the exact average of all |
| 5 | Five adds at once, 8 rounds | up to 5 lines, quantities lost | one line of 5 |
| 5 | Five adds at once with no cart yet | four 500 | one line of 5 |
| 5 | Order while adding or editing, 10 rounds | added dishes lost | nothing lost |
| 5 | Four taps on "Place order" at once | one order | one order |
| 6 | Broken JSON, and 200 KB of JSON | 500, password in the log | 400 and 413, nothing in the log |
| 7 | Quantity 1e12, 100000, 99 + 1, edit to 100 | 500, 200, 200, 200 | 400 each |

One order also went from sign-up to delivered and was rated.

**Old data:** three lines of one dish (3, 4 and 2) became one line of 9 at the newest price. Lines of 100,000 and of two billion were cut to 99. Undoing both migrations and running them again worked.

**Speed:** all 9 query checks passed with 100,000 orders. The checkout query, which now also reads the menu and categories, took 0.2 ms.

## The run before the eight fixes

This run was on the code at `e8f60b5`.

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

- No automated test uses a real database. Migrations, database constraints and real simultaneous requests were only checked in the runs above.
- These have no test file of their own: saved addresses ([address.service.ts](../../src/services/address.service.ts)) and payment methods ([payment-method.service.ts](../../src/services/payment-method.service.ts)).
- The speed checks in [scripts/perf](../../scripts/perf/diagnosis.md) need a real database and are not part of `pnpm test` or GitHub. Run by hand on 2026-12-29 with 100,000 orders, all 9 queries passed; the slowest took 12.9 ms. That was before the three small fixes, which changed none of the 9. The menu search is not one of them, so its speed was not measured.

**By this job**

- `docker compose up --build`. The image cannot be built on the test machine, which blocks the Alpine package site. After the fixes only the database ran in Docker.
- Node 20 after the fixes. The 486 earlier tests passed on it.
- The two new migrations on a copy of real data
- A Mac
- GitHub Actions on this branch
- A deployment
- The load test, [load-place-order.mjs](../../scripts/load-place-order.mjs), and the speed checks at their full size

Problems found while reading the code are in [analysis-gap.md](analysis-gap.md).
