# 12. Lock the cart row for every change

- **Status:** Accepted, in use. Replaces the line count of [decision 4](0004-claim-cart-lines.md)
- **Date:** 2026-12-29, commit `eebb3c5`

## Context

Five "add" requests at once for one dish read the cart before the others had written. On a real database they stored up to five lines, and sometimes lost a quantity. Checkout only counted the lines, so it could not see a changed quantity.

## Decision

Adding, editing, removing, clearing and checking out each run in one transaction that first locks the customer's cart row (`SELECT ... FOR UPDATE`). Checkout reads the lines again after the lock and answers 409 if they differ from the ones it checked.

A unique constraint on cart and dish is the safety net. Its migration merges duplicate lines first.

## Other options

- **Only the unique constraint, with "insert or add to the quantity".** It would fix the duplicates. It would not stop an edit from landing in the middle of a checkout, or keep two restaurants out of one cart.
- **Retry on conflict.** More code, and every caller has to do it right.

## Consequences

- Changes to one cart wait for each other. Different customers never wait for each other.
- Code that changes cart lines must take the lock first. Nothing enforces this except review.
- The merge cannot be undone: reverting the migration removes the constraint, not the merge.
- The old index on `cart_id` alone is gone, because the constraint's index does the same job.

## Evidence

- [cart.service.ts](../../../src/services/cart.service.ts), [cart.repository.ts](../../../src/repositories/cart.repository.ts), [order.service.ts](../../../src/services/order.service.ts)
- [the migration](../../../src/database/migrations/1798502400000-UniqueCartItemPerCart.ts)
- [cart.service.test.ts](../../../tests/services/cart.service.test.ts), [order-actions.service.test.ts](../../../tests/services/order-actions.service.test.ts)
