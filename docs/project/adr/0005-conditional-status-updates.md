# 5. Change an order only from the status that was checked

- **Status:** Accepted, in use
- **Date:** 2026-12-25, commit `638f972`

## Context

A customer can cancel at the moment a restaurant confirms. The earlier code checked the status and then wrote without checking again. Other options considered are not recorded.

## Decision

Put the expected old status in the `UPDATE`. If no row changes, answer 409 and roll back.

## Consequences

- Exactly one of two competing changes wins.
- No lock is held between reading and writing.
- The one that loses gets 409 and has to read the order again.
- The same idea is used for refresh tokens in [ADR 6](0006-single-use-refresh-tokens.md).

## Evidence

- [order.repository.ts](../../../src/repositories/order.repository.ts)
- [order.service.ts](../../../src/services/order.service.ts)
- [order-actions.service.test.ts](../../../tests/services/order-actions.service.test.ts)
