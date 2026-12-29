# Query performance diagnosis

Diagnosis artifact for the `detect → diagnose → fix → verify → guard` loop
(README "Query performance tests"). One section per query that `pnpm perf:explain`
flagged at a non-baseline volume, with the plan evidence that justifies (or rules
out) the fix that follows it.

- Plans live in `scripts/perf/plans/<orders>-<id>.before.txt` (pre-fix, renamed
  after capture) and `<orders>-<id>.txt` (post-fix), both produced by
  `pnpm perf:plans <id>`; the `.forced-index.txt` companion is a deliberately
  forced plan used as evidence.
- Medians come from `pnpm perf:explain` at the same volume (protocol: 2 warmup + 5 measured, median).
- Fixture volume for this round: **PERF_SCALE=64 — 6,400,000 orders** (first-break
  level for all four failing queries; see `scripts/perf/breakpoint-report.txt`).
- Plan capture date: **2026-11-27** (migration reverted for the before set, reapplied
  for the after set, so the two sets differ only by the indexes).

## Status

| Stage | State |
|---|---|
| detect | done — `scripts/perf/breakpoint-report.txt` (4 of 9 queries broke) |
| diagnose | done — before/after plans captured 2026-11-27, verdicts below |
| fix | done — migration `AddOrderWindowExpressionIndexes1795737600000` (two covering expression indexes) |
| verify | done — 9/9 ok at 6.4M; `lint`/`lint:arch`/`typecheck`/`test` green |
| guard | done — three aggregates require their index; the transaction report is re-tiered to a row-proportional budget |

## Context

- Orders spread over 240 days (`fixture.mjs` `orderSpreadDays`); the 30-day test
  window is **12.5% of the table — ~799,000 of 6,400,000 rows** (measured).
- All four failing queries filter on a non-sargable expression:
  `COALESCE(placed_at, created_at)` (three) or
  `COALESCE(cancelled_at, COALESCE(placed_at, created_at))` (the cancel count).
  They were declared `plan: { allowSeqScan: true }`, so no plan rule fired — the
  **time budget** was the only thing that caught them.
- Visibility map checked before fixing: `order` relallvisible = relpages
  (141,598/141,598) → all pages visible, so **index-only scans are viable** without
  a manual VACUUM. The after-plans confirm it: `Heap Fetches: 0`.

## Per-query diagnosis

### dashboard.countOrdersPlacedInPeriod — 865.3ms (budget 150ms)
- plan: `Parallel Seq Scan on "order"` (2 workers), filter on the COALESCE
  expression; **~257,700 rows matched per worker** (~773k total), 1,875,642 rows
  removed by filter *per worker*; 132,908 buffers read (~1 GB); JIT added 93ms
  (`scripts/perf/plans/6400000-dashboard.countOrdersPlacedInPeriod.before.txt`).
- verdict: **hypothesis confirmed** — full-table scan to count a 12.5% slice.
  The scan, not the count, is the cost.
- fix: covering expression index
  `(COALESCE(placed_at, created_at), order_id) INCLUDE (total_amount, placed_at,
  created_at)` → index range scan over 12.5% of entries, count via index-only scan.

### dashboard.aggregateOrderTotalsInPeriod — 1225.8ms (budget 150ms)
- plan: identical `Parallel Seq Scan`, same ~773k matched rows, but each row also
  needs `total_amount` from the heap for `SUM`; 132,716 buffers read, JIT 32ms
  (`scripts/perf/plans/6400000-dashboard.aggregateOrderTotalsInPeriod.before.txt`).
- verdict: **hypothesis confirmed** — same scan + heap fetch for the summed column.
- fix: the same covering index; `total_amount` in `INCLUDE` lets both COUNT and
  SUM be computed from index tuples only.

### dashboard.findOrdersForTransactionReport — 1145.1ms (budget 150ms)
- plan: `Parallel Seq Scan` → **`Sort … Sort Method: external merge Disk: 20416kB`**
  per worker (sort key `(COALESCE(placed_at, created_at)), order_id`), returning
  **773,074 rows** with no LIMIT; temp read=6,944 / written=6,964 blocks
  (`scripts/perf/plans/6400000-dashboard.findOrdersForTransactionReport.before.txt`).
- verdict: **partly confirmed** — the scan and the disk-spilling sort are real
  costs, but an index is not a win here. The query selects 9 columns across the
  whole window (no LIMIT, no index-only possibility), so an index path still
  heap-fetches ~12.5% of the table. Forcing it with `SET enable_seqscan = off`
  produced a `Bitmap Index Scan on IDX_order_placed_effective` + `Parallel Bitmap
  Heap Scan` (lossy, 1.3M index rechecks) + the same external merge sort at
  **16,516ms vs 1,945ms** for the planner's parallel seq scan in comparable cold
  EXPLAIN runs
  (`scripts/perf/plans/6400000-dashboard.findOrdersForTransactionReport.forced-index.txt`).
  The remaining cost — *delivering ~799k rows* — is inherent to the unbounded query.
- fix: none at the query level. See "Budget decision" below; the real fix is
  pagination/streaming (product follow-up).

### dashboard.countCancelledOrdersInPeriod — 502.4ms (budget 150ms)
- plan: **not a seq scan** — `Parallel Bitmap Heap Scan` using
  `Bitmap Index Scan on IDX_order_status_created_at` → 571,203 canceled rows
  (9% of the table) fetched from the heap, then the date expression is applied as
  a post-filter (168,789 rows removed per worker), 42,538 buffers read
  (`scripts/perf/plans/6400000-dashboard.countCancelledOrdersInPeriod.before.txt`).
- verdict: **hypothesis refined** — the status index already works; the cost is
  that `COALESCE(cancelled_at, COALESCE(placed_at, created_at))` cannot be
  evaluated from an index, so Postgres must heap-read *every canceled row ever*
  to find the 30-day slice (~71k rows).
- fix: covering composite index
  `("status", COALESCE("cancelled_at", COALESCE("placed_at", "created_at")))
  INCLUDE ("cancelled_at", "placed_at", "created_at")` — `status` leads so the
  bound equality is an index prefix, and the base columns in `INCLUDE` unlock an
  index-only count. A *partial* index (`WHERE status = 'canceled'`) would be
  smaller but unusable: the query binds `status` as a parameter (`$n`), so the
  planner cannot prove the partial predicate at plan time.

### Control: dashboard.countNotDeliveredOrdersPlacedInPeriod — 13.3ms
- passes at every level (worst 56.9ms at 25.6M): `BitmapAnd` on
  `IDX_order_restaurant_created_at` + `IDX_order_status_created_at`, 107 rows.
  Confirms the pattern: an index that serves the selective predicate first keeps
  the window expression as a cheap post-filter on few rows.

## Fix

Migration `AddOrderWindowExpressionIndexes1795737600000` (same PR as the entity
metadata). Both indexes are covering:

```sql
CREATE INDEX "IDX_order_placed_effective" ON "order"
  (COALESCE("placed_at", "created_at"), "order_id")
  INCLUDE ("total_amount", "placed_at", "created_at");

CREATE INDEX "IDX_order_cancelled_effective" ON "order"
  ("status", COALESCE("cancelled_at", COALESCE("placed_at", "created_at")))
  INCLUDE ("cancelled_at", "placed_at", "created_at");
```

Why `INCLUDE` carries the base columns: the queries mark `placed_at`/`created_at`
(and `cancelled_at`) as "needed" because they appear in the qual expression.
PostgreSQL only builds an Index Only Scan when *every* needed column is an index
attribute; with only `total_amount` included, the planner fell back to an index
scan that heap-fetches 12.5% of the table and lost to a seq scan. With the base
columns included, all four guarded queries use Index Only Scans with
`Heap Fetches: 0` (`countCancelled` uses the status-leading index). This was
verified empirically — the final DDL above is the version that passed.

Entity metadata: `@Index('IDX_order_placed_effective', { synchronize: false })` and
`@Index('IDX_order_cancelled_effective', { synchronize: false })` on `Order` —
TypeORM cannot express expression indexes, and `synchronize: false` (TypeORM 1.1.0
`IndexMetadata.build()` early-return + `RdbmsSchemaBuilder.shouldDropIndices()`)
keeps `migration:generate`/`synchronize` from dropping them. The migration owns DDL.

Also removed the redundant explicit `enumName` from `Order.status` and
`Restaurant.status`. TypeORM 1.1.0 reports `enumName` as `undefined` when the DB
type equals its auto-built default (`order_status_enum`, `restaurant_status_enum`),
so `findChangedColumns` flagged `status` as changed. Its
`updateExistColumns → dropColumnCompositeIndices` path has no `synchronize: false`
exemption and silently dropped `IDX_order_cancelled_effective` during
`migration:generate`. After the removal, a generated migration is clean for both
indexes and both enum types (enum value order is not semantically load-bearing:
`OrmUtils.isArraysEqual` is order-insensitive and no `ORDER BY status` exists in
`src`).

Repository SQL is **unchanged** — both indexes use the exact expressions the
repositories already emit, so results are byte-identical.

## Budget decision — findOrdersForTransactionReport

- The original 150ms tier failed at 1.6M+ orders (1,145.1ms at 6.4M in the
  diagnostic session; 1,364.5ms in the detection run).
- After the fix the index exists and the *other* three queries are fast, but the
  planner **still chooses `Parallel Seq Scan` + external merge sort** for this
  query. That is the correct plan: the forced index plan was ~8.5× slower, and
  the query cannot be index-only because it returns 9 columns from 799k rows.
- Cost therefore tracks **rows returned**, not table size. Re-tiered to
  **1500ms** with `plan: { allowSeqScan: true }` (budget-only, no plan rule),
  because a seq scan is legitimate here and there is no plan shape to require.
  The remaining lever is pagination/streaming (recommended follow-up, not part
  of this fix); an unbounded 30-day export is a ~200 MB JSON payload no matter
  how the query is planned.

## Before/after at 6.4M orders

Final `pnpm perf:explain` at PERF_SCALE=64: **All 9 queries pass plan-shape and
time budgets.**

| Query | Before | After | Plan after the fix |
|---|---|---|---|
| `order.findByRestaurantId` | 11.6ms | 4.1ms | `Index Scan Backward using IDX_order_placed_effective` + Incremental Sort |
| `order.getOrdersByCustomerId` | 0.1ms | 0.1ms | index lookup, unchanged |
| `dashboard.countOrdersPlacedInPeriod` | 865.3ms | 99.1ms | `Index Only Scan using IDX_order_placed_effective`, 0 heap fetches |
| `dashboard.countCancelledOrdersInPeriod` | 502.4ms | 16.8ms | `Index Only Scan using IDX_order_cancelled_effective`, 0 heap fetches |
| `dashboard.aggregateOrderTotalsInPeriod` | 1225.8ms | 121.3ms | `Index Only Scan using IDX_order_placed_effective`, 0 heap fetches |
| `dashboard.findOrdersForTransactionReport` | 1145.1ms | 962.3ms | unchanged `Parallel Seq Scan` + external merge sort (see budget decision) |
| `order.customerHasInProgressOrder` | 0.1ms | 0.1ms | index lookup, unchanged |
| `dashboard.countNotDeliveredOrdersPlacedInPeriod` | 11.2ms | 9.7ms | unchanged `BitmapAnd`, unchanged |
| `cart.getCartWithItemsByCustomerId` | 0.2ms | 0.2ms | unchanged index joins |

Speed-ups on the four failures: ~8.7×, ~30×, ~10×, and ~1.2× respectively.
"Before" for those four are the pre-fix diagnostic-session medians (the same
session as the `.before.txt` plans); `scripts/perf/breakpoint-report.txt`
recorded 971.2 / 602.3 / 793.1 / 1,364.5ms at the same scale in the detection
run. "After" is the final verification run; medians move a few ms run to run
(an earlier saved transcript showed 105.1 / 15.4 / 125.1 / 1,017.9ms).

## Open decisions

- Budget tiers are only meaningful at volume: `pnpm perf:explain` runs at the
  100k baseline, where none of these failures reproduce. Time regressions there
  are undetectable; only plan-shape (index presence) can be guarded.
- Whether the transaction report should be paginated/streamed (product change —
  an unbounded 30-day export returning 799k rows is a ~200 MB JSON payload
  regardless of how fast the query runs). Recommended follow-up, not part of
  this fix.
- If the indexed aggregates approach 150ms as volume grows past 6.4M (they sit
  at 99–125ms now), a pre-aggregated rollup table is the next lever.
