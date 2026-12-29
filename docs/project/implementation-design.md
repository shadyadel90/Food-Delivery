# Implementation design

How the difficult parts work, why they are safe, and where that safety ends. For the map of the code, see [implementation.md](implementation.md).

## One order for repeated taps

Code: `placeOrder` and `claimCartLines` in [order.service.ts](../../src/services/order.service.ts), `clearCart` in [cart.repository.ts](../../src/repositories/cart.repository.ts). Commit `638f972`.

The cart is read and priced first. Then one transaction starts by deleting the cart lines and counting how many it deleted. If the count differs from the number of lines that were priced, the answer is 409 and nothing is written.

```mermaid
sequenceDiagram
    participant A as Tap 1
    participant B as Tap 2
    participant DB as PostgreSQL
    A->>DB: read cart (2 lines)
    B->>DB: read cart (2 lines)
    A->>DB: delete cart lines
    DB-->>A: 2 deleted
    B->>DB: delete cart lines
    Note over B,DB: waits for tap 1
    A->>DB: write order, lines, tracking, payment, commit
    DB-->>B: 0 deleted
    Note over B: rollback, 409
```

**Why it is safe:** PostgreSQL makes the second delete wait on the same rows. When the first transaction commits, those rows are gone, so the second deletes none. If the first fails, its rollback puts the lines back.

**Limit:** only the number of lines is compared. If a quantity changes between the read and the delete, the count still matches, so the order keeps the old quantity. No test covers this case.

Tests: "writes no second order when the cart was already ordered" in [order-actions.service.test.ts](../../tests/services/order-actions.service.test.ts). It uses mocks. In the real run on PostgreSQL, three taps at once gave 201, 409, 409.

## Cancel against confirm

Code: `updateStatusById` and `markCanceledById` in [order.repository.ts](../../src/repositories/order.repository.ts). Commit `638f972`.

The service reads the order and checks that the move is allowed. The write then says "change this order only if it still has the status I read". If no row changes, someone else moved it first and the answer is 409.

**Why it is safe:** both writers need the same old status and only one can find it. The tracking entry, and the cancelling of pending payments, are in the same transaction, so a lost race leaves nothing behind.

Tests: "leaves the order alone when the restaurant confirms it before the cancel lands" and "does not confirm an order the customer has just canceled" in [order-actions.service.test.ts](../../tests/services/order-actions.service.test.ts).

## A refresh token works once

Code: `revokeValidRefreshToken` in [refresh-token.repository.ts](../../src/repositories/refresh-token.repository.ts), `consumeRefreshToken` in [refresh-token.service.ts](../../src/services/refresh-token.service.ts). Commit `160c714`.

Before, the code read the token and then revoked it by id. Two requests could both pass the read. Now one `UPDATE` sets `revoked_at` only where the hash matches, the token is not revoked and it has not expired. If no row changes, the answer is 401 and no new session is made.

**Why it is safe:** the hash is unique, so at most one row matches. Two updates of that row run one after the other, and the second no longer finds it unrevoked. On real PostgreSQL, 8 uses at once opened one session in each of 5 rounds; the old code opened up to 8.

Logout uses the same update, limited to the token's owner, and still succeeds when there is nothing to revoke.

**Limits:**

- Using the old token and storing the new one are separate steps. A password reset that lands between them does not revoke the new token.
- The token is used up before the account's role is checked. A token sent to the wrong role's refresh route is refused and is also spent.

Tests: [repository](../../tests/repositories/refresh-token.repository.test.ts) and [service](../../tests/services/refresh-token.service.test.ts), including "lets exactly one of two simultaneous uses of the same token succeed".

## The test code 123456

Code: `otpTestCodeEnabled` in [env.ts](../../src/config/env.ts), `verifyOtp` in [otp.service.ts](../../src/services/otp.service.ts). Commit `c35053b`.

The code works only when `OTP_TEST_CODE_ENABLED=true` and `NODE_ENV` is not `production`. The setting is off by default. Before, it worked whenever `NODE_ENV` was `development`, which is also the value used when it is missing.

**Limits:** when the setting is on, 123456 signs in any customer account that can use codes, so it is for local use only. A missing `NODE_ENV` still means development, and development writes real codes with phone numbers to the log.

Tests: [env-otp-test-code.test.ts](../../tests/config/env-otp-test-code.test.ts), [otp.service.test.ts](../../tests/services/otp.service.test.ts).

## Closed restaurants

Code: [restaurant.handler.ts](../../src/handlers/place-order/restaurant.handler.ts) calls `getRestaurantAcceptingOrders` in [restaurant.service.ts](../../src/services/restaurant/restaurant.service.ts). Commit `e8f60b5`.

An inactive or unknown restaurant answers 404. Any status other than `open` answers 409. This runs before the transaction, so nothing is written and the cart stays as it was. Customers can still browse and fill a cart while the restaurant is closed.

**Limit:** the status is read just before the order is written, not inside the transaction. An order can still land in the moment a restaurant closes.

Owner changes save the whole restaurant record that was read, so two edits at the same moment can overwrite each other (`setStatus` and `updateRestaurant` in [restaurant.repository.ts](../../src/repositories/restaurant.repository.ts)).

Tests: [place-order-restaurant-status.test.ts](../../tests/services/place-order-restaurant-status.test.ts).

## Cancelled orders stay out of the money

Code: `aggregateOrderTotalsInPeriod` in [dashboard.repository.ts](../../src/repositories/dashboard.repository.ts). Commit `56e768c`.

One query counts and sums the orders placed in the period and skips `canceled` ones. The count and the amount therefore always describe the same orders. The number of orders placed still includes cancelled ones, and the CSV reports still list them with their status.

**Effect to know:** cancelling an order later lowers the figure for the day it was placed. The money is the value of orders, not payments received.

Test: [dashboard.repository.test.ts](../../tests/repositories/dashboard.repository.test.ts).

## Seed password

Code: `requireSeedPassword` in [restaurant.seed.ts](../../src/database/seeds/restaurant.seed.ts). Commit `4248d27`.

The seed reads `SEED_PASSWORD` and stops before touching the seed data if it is missing or shorter than 8 characters. The value is not logged. Running the seed again does not change a password that is already hashed, so a new `SEED_PASSWORD` does not reach existing sample users.

Test: [seed-password.test.ts](../../tests/database/seed-password.test.ts).

## Who a rate limit counts

Code: [rate-limit-key.ts](../../src/middlewares/rate-limit-key.ts), [client-ip.ts](../../src/middlewares/client-ip.ts). Commits `564b2e8`, `be4113a`.

- **Signed in:** the user id, taken only from a valid access token.
- **Guest with a cookie:** the device id, taken only from a correctly signed cookie. A new or altered cookie is not trusted on that request.
- **Guest without a cookie:** a fingerprint made from the IP address and browser headers.
- **Sign-in:** also the account together with the IP address. Refresh tokens are hashed before they are used as a key.
- **Everyone:** a higher limit per IP address. This is what stops a client that drops cookies and changes its browser name.

The Cloudflare address header is used only when `TRUST_PROXY` is set. Otherwise anyone could send it to look like someone else. Setting `TRUST_PROXY` is only safe when clients cannot reach the API except through the proxy.

**Limit:** no shared store is configured, so each API process counts in its own memory. Counts reset on restart, and several copies of the API do not share them.

Tests: [rate-limit.middleware.test.ts](../../tests/middlewares/rate-limit.middleware.test.ts), [device-identity.middleware.test.ts](../../tests/middlewares/device-identity.middleware.test.ts), [rate-limit.integration.test.ts](../../tests/integration/rate-limit.integration.test.ts).

## What was tested on a real database

The unit tests replace the database with mocks, so they cannot prove how PostgreSQL handles two requests at once. The results on real PostgreSQL came from a one-time script that is not in the repo. See [tests.md](tests.md).
