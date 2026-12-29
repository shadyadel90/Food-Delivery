# 4. Claim the cart lines to get one order

- **Status:** Accepted, in use
- **Date:** 2026-12-25, commit `638f972`

## Context

Several taps on "Place order" could each make an order from the same cart. The commit message records the aim: "a second tap gets 409 instead of a second order". Other options considered are not recorded.

## Decision

Make deleting the cart lines the first step of the order transaction. If fewer or more lines are deleted than were priced, answer 409 and write nothing.

## Consequences

- No new table, column or client-sent key is needed.
- A repeated tap gets 409, not a copy of the first order. The client has to look the order up.
- A quantity changed at that moment is not noticed, because only the number of lines is compared. See [the design notes](../implementation-design.md#one-order-for-repeated-taps).

## Evidence

- [order.service.ts](../../../src/services/order.service.ts)
- [cart.repository.ts](../../../src/repositories/cart.repository.ts)
- [order-actions.service.test.ts](../../../tests/services/order-actions.service.test.ts)
