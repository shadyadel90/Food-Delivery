# Implementation design

How the difficult parts work, why they are safe, and where that safety ends. For the map of the code, see [implementation.md](implementation.md).

## One cart, one change at a time

Code: `lockByCustomerId` in [cart.repository.ts](../../src/repositories/cart.repository.ts), `addItem`, `editItem` and `clearCart` in [cart.service.ts](../../src/services/cart.service.ts), `persistPlacedOrder` in [order.service.ts](../../src/services/order.service.ts). Commits `638f972`, `f55dbc5`, `eebb3c5`.

Every change to a cart runs in a transaction that first locks the customer's cart row. The next request for the same cart waits, then reads what the first one left. Checkout does this inside the lock:

1. Move every line with an old price to the menu's price. If a line changed, save that and answer 409.
2. Read the lines again. If they differ from the ones that were checked and priced, answer 409 and write nothing.
3. Empty the cart and write the order.

```mermaid
sequenceDiagram
    participant A as Tap 1
    participant B as Tap 2
    participant DB as PostgreSQL
    A->>DB: read and check cart (2 lines)
    B->>DB: read and check cart (2 lines)
    A->>DB: lock cart
    B->>DB: lock cart
    Note over B,DB: waits for tap 1
    A->>DB: prices equal, lines equal
    A->>DB: empty cart, write order, commit
    DB-->>B: locked
    B->>DB: read lines again (0 lines)
    Note over B: rollback, 409
```

**Why it is safe:** PostgreSQL gives the row lock to one transaction at a time, and each statement after the lock sees what the previous holder committed. The first cart of a customer is made with "insert, or do nothing if it exists", so two first adds also meet at the same lock. A unique constraint on cart and dish stops a duplicate even if new code forgets the lock.

**The price case commits on purpose.** An error would roll the new prices back, so the transaction ends normally without an order, and the 409 is sent after it.

**Limits:**

- The checks for restaurant, address and payment method run before the lock.
- A price changed after step 1 applies to the next order.

Tests: "keeps one line with the full quantity when five requests add the same dish" in [cart.service.test.ts](../../tests/services/cart.service.test.ts), and the `placeOrder` tests in [order-actions.service.test.ts](../../tests/services/order-actions.service.test.ts). The real run is in [tests.md](tests.md#the-eight-fixes-on-a-real-database).

## Which dishes can be ordered

Code: `isOrderable` in [menu-item.ts](../../src/shared/menu-item.ts). Commit `8af9840`.

Adding and checkout share one rule: the dish is available, its menu is enabled and at least one of its categories is active. This is what the customer menu shows. A dish in two categories stays orderable while one of them is active. An unavailable dish already in the cart stays there and blocks checkout until it is removed or enabled again.

Search has the same rule written in SQL, in `searchAvailableItems` ([menu-item.repository.ts](../../src/repositories/menu-item.repository.ts), commit `85d002e`), so its pages and totals stay right. Change both together.

## Quantity limit

Code: [cart-limits.ts](../../src/types/cart/cart-limits.ts), [the migration](../../src/database/migrations/1798502500000-LimitCartItemQuantity.ts). Commit `fa36c2f`.

The request check refuses more than 99, and adding to a line checks the sum inside the lock. The migration cuts older lines to 99 and adds a database check, because a cart filled before the limit could still be ordered.

## Largest amount

Code: `checkLineTotal` in [cart.service.ts](../../src/services/cart.service.ts), `refreshChangedPrices` in [cart.repository.ts](../../src/repositories/cart.repository.ts), `checkOrderTotal` in [order.service.ts](../../src/services/order.service.ts). Commit `3cf7077`.

The money columns hold at most 99,999,999.99. The cart checks a line before writing it. At checkout a raised price can also take a line past the limit. There PostgreSQL refuses the update, and that one error is turned into a 400. Checking first would leave a gap in which the price could change again. The order total is checked after the prices are known to be current. In every case the transaction rolls back and the cart stays as it was.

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

## A sign-in code works once

Code: `claimOtpAttempt` and `markOtpAsUsed` in [otp.repository.ts](../../src/repositories/otp.repository.ts), `verifyOtp` in [otp.service.ts](../../src/services/otp.service.ts). Commit `6819ef9`. Reasons in [ADR 14](adr/0014-count-guesses-first.md).

A guess is counted first, in one `UPDATE` that works at most five times per code, and only then compared. A right code is marked as used in a second `UPDATE` that only one request can win.

**Limits:** two "send code" requests at the same moment can leave two working codes. With `OTP_TEST_CODE_ENABLED=true`, 123456 can still open several sessions at once.

Tests: [service](../../tests/services/otp.service.test.ts) and [repository](../../tests/repositories/otp.repository.test.ts).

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

## The average rating

Code: `saveRatingAndAverage` in [rating.service.ts](../../src/services/rating.service.ts). Commit `d23b7f0`.

One transaction locks the restaurant row, checks that the order has no rating yet, saves the rating, calculates the average of all the restaurant's ratings and stores it with two decimals. The lock comes first, so two ratings at once cannot each miss the other. It does not block orders.

**Effect to know:** the seed's 4.60 has no ratings behind it, so the first real rating replaces it completely.

**Limit:** an owner edit saves the whole restaurant as it was read, so one that overlaps a rating can bring back the old average until the next rating.

Tests: [rating.service.test.ts](../../tests/services/rating.service.test.ts), [rating-average.repository.test.ts](../../tests/repositories/rating-average.repository.test.ts).

## Requests that cannot be read

Code: [error-handler.middleware.ts](../../src/middlewares/error-handler.middleware.ts). Commit `0c4088d`.

Errors from Express and its body parsers keep their own 4xx status and get a fixed message of ours. Their own message is never used, because Node's JSON message quotes part of the text. They are not logged. An unexpected error is logged with its name, message, stack and code only, because a failed query also carries its values.

**Limit:** outside production a 500 still answers with the error's own message, and a database message can quote a value.

Tests: [request-errors.integration.test.ts](../../tests/integration/request-errors.integration.test.ts), [error-handler.middleware.test.ts](../../tests/middlewares/error-handler.middleware.test.ts).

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

The unit tests replace the database with mocks, so they cannot prove how PostgreSQL handles two requests at once. The results on real PostgreSQL came from one-time scripts that are not in the repo. See [tests.md](tests.md).
