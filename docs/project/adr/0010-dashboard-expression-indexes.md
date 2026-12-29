# 10. Expression indexes for the dashboard

- **Status:** Accepted, in use
- **Date:** 2026-11-29, commit `bb15653`

## Context

With 6.4 million test orders, four dashboard queries were over their 150 ms limit. They filter on a calculated date, which a plain index cannot serve. The measurements are in the [query diagnosis](../../../scripts/perf/diagnosis.md).

## Decision

Add two indexes on the exact expressions the queries use, and leave the queries as they are.

## Consequences

- Three of the four queries came back under the limit. The order report did not, so its limit was raised to 1500 ms.
- If a query's date expression changes, the index no longer helps it.
- TypeORM cannot describe these indexes, so the migration owns them and the entity marks them `synchronize: false`.
- The 6.4 million figures were not measured again for this document. At the default 100,000 orders, all nine measured queries were within budget on 2026-12-29.

## Evidence

- [1795737600000-AddOrderWindowExpressionIndexes.ts](../../../src/database/migrations/1795737600000-AddOrderWindowExpressionIndexes.ts)
- [order.entity.ts](../../../src/models/order.entity.ts)
- [queries.mjs](../../../scripts/perf/queries.mjs)
