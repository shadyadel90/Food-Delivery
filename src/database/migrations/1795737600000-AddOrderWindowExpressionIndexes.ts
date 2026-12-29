import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Expression indexes for the dashboard window queries (detect → diagnose →
 * fix loop; evidence: scripts/perf/diagnosis.md).
 *
 * All four queries filter COALESCE(placed_at, created_at) (or the nested
 * cancel variant) over a 30-day window — 12.5% of the table — which no plain
 * column index can serve, so Postgres read the whole table (or every canceled
 * row's heap) to answer. The indexes use the exact expressions the
 * repositories emit, so query SQL is unchanged and results are identical.
 *
 * TypeORM cannot express COALESCE(...) indexes in entity metadata: the DDL is
 * owned by this migration, and `@Index(name, { synchronize: false })` on Order
 * keeps schema compare from dropping them.
 */
export class AddOrderWindowExpressionIndexes1795737600000
  implements MigrationInterface
{
  name = 'AddOrderWindowExpressionIndexes1795737600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // countOrdersPlacedInPeriod + aggregateOrderTotalsInPeriod (COUNT/SUM come
    // off the index via INCLUDE) + findOrdersForTransactionReport, whose
    // ORDER BY (expr, order_id) matches the key exactly — the restaurant order
    // screen now serves its sort from this index too. Caught at 1.6M orders by
    // scripts/perf.
    //
    // INCLUDE carries the qual's BASE columns (placed_at/created_at) on
    // purpose: a quals-on-expression query marks those columns "needed", and
    // PostgreSQL only builds an Index Only Scan when every needed column is an
    // index attribute — without them the planner falls back to an index scan
    // that heap-fetches 12.5% of the table and loses to a seq scan.
    // (Verified empirically; see scripts/perf/diagnosis.md.)
    await queryRunner.query(
      `CREATE INDEX "IDX_order_placed_effective" ON "order" ` +
        `(COALESCE("placed_at", "created_at"), "order_id") ` +
        `INCLUDE ("total_amount", "placed_at", "created_at")`,
    );

    // countCancelledOrdersInPeriod: the status index alone narrowed to canceled
    // rows, but the cancel-window COALESCE then had to be heap-checked for
    // every one of them. status leads the key so the parameter equality is an
    // index-bound prefix (71k entries in-window vs 800k for expression-first);
    // base columns in INCLUDE unlock the same Index Only Scan as above.
    // Composite rather than partial: the query binds status as a parameter, so
    // a partial predicate would not prove at plan time.
    await queryRunner.query(
      `CREATE INDEX "IDX_order_cancelled_effective" ON "order" ` +
        `("status", COALESCE("cancelled_at", COALESCE("placed_at", "created_at"))) ` +
        `INCLUDE ("cancelled_at", "placed_at", "created_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_order_cancelled_effective"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_order_placed_effective"`);
  }
}
