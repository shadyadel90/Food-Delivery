# 11. Dashboard money comes from orders

- **Status:** Accepted, in use
- **Date:** 2026-11-15, commit `2ce0c30`; cancelled orders left out on 2026-12-25, commit `56e768c`

## Context

Online payment is not built, so payment records never reach `PAID`. The [dashboard handover](../../../docs/dashboard-reports/handover.md) records using orders as a product decision.

## Decision

Add up `total_amount` of the orders placed in the period and leave out cancelled ones. Do not read `payment_transaction`.

## Consequences

- The dashboard works without a payment service.
- The figures show the value of orders, not money received.
- Orders not yet delivered are counted. A later cancellation lowers an earlier day.
- If online payment is added, this decision needs another look.

## Evidence

- [dashboard.repository.ts](../../../src/repositories/dashboard.repository.ts)
- [implementation.md](../../../docs/dashboard-reports/implementation.md)
- [dashboard.repository.test.ts](../../../tests/repositories/dashboard.repository.test.ts)
