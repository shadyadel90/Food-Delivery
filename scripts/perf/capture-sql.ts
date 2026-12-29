/**
 * perf:capture — run the risk-selected repository methods against the fixture
 * database and record the exact SQL + parameters each one emits.
 *
 * The output (scripts/perf/captured-sql.json) is the raw material for
 * queries.mjs: copy the primary statement of each method into queries.mjs,
 * then attach the budget / plan rules by hand. Re-run after a repository
 * change to refresh the SQL:
 *
 *   pnpm perf:fixture && pnpm perf:capture
 *
 * Runs against food_delivery_perf only (DATABASE_NAME is forced below, before
 * src/config/env.ts is evaluated, so .env's database name is ignored).
 * Read-only: synchronize is forced off, the methods only SELECT.
 */
import 'reflect-metadata';
import fs from 'fs';
import path from 'path';

// --- env must be pinned before any src/ module is required -----------------
process.env.NODE_ENV ??= 'development';
process.env.DATABASE_NAME = process.env.PERF_DATABASE_NAME ?? 'food_delivery_perf';
process.env.DATABASE_LOGGING = 'false';
process.env.DATABASE_SYNC = 'false'; // never let initialize() touch the schema

// require() (not import) so these share the module cache with the repositories.
const { AppDataSource } = require('../../src/database/data-source');
const { orderRepository } = require('../../src/repositories/order.repository');
const { dashboardRepository } = require('../../src/repositories/dashboard.repository');
const { cartRepository } = require('../../src/repositories/cart.repository');

type CapturedStatement = {
  id: string;
  query: string;
  parameters: unknown[];
};

const captured: CapturedStatement[] = [];
let currentId = 'setup';

async function run(id: string, work: () => Promise<unknown>): Promise<void> {
  currentId = id;
  await work();
}

async function main(): Promise<void> {
  try {
    await AppDataSource.initialize();
  } catch (error) {
    console.error(
      `Cannot connect to database "${process.env.DATABASE_NAME}".\n` +
        'Is Docker Postgres up and the fixture built?\n' +
        '  docker compose up -d postgres\n' +
        '  pnpm perf:fixture',
    );
    console.error(error.message);
    process.exit(1);
  }

  // Swap in a capturing logger. TypeORM routes every statement through
  // dataSource.logger.logQuery(query, parameters) regardless of DATABASE_LOGGING.
  AppDataSource.logger = {
    logQuery(query: string, parameters?: unknown[]) {
      captured.push({ id: currentId, query, parameters: parameters ?? [] });
    },
    logQueryError() {},
    logQuerySlow() {},
    logSchemaBuild() {},
    logMigration() {},
    log() {},
  };

  // --- guard: refuse to capture against an unfilled database ----------------
  const [{ count }] = await AppDataSource.query(
    'SELECT count(*)::int AS count FROM "order"',
  );
  if (count < 50_000) {
    console.error(
      `Refusing to capture: only ${count} orders in "${process.env.DATABASE_NAME}".\n` +
        'Build the fixture first:  pnpm perf:fixture',
    );
    process.exit(1);
  }

  // --- representative parameters, resolved from the fixture -----------------
  const [{ restaurantId }] = await AppDataSource.query(
    'SELECT restaurant_id AS "restaurantId" FROM "order" GROUP BY 1 ORDER BY count(*) DESC LIMIT 1',
  );
  const [{ historyCustomerId }] = await AppDataSource.query(
    `SELECT customer_id AS "historyCustomerId" FROM "order"
     WHERE created_at >= NOW() - INTERVAL '6 months'
     GROUP BY 1 ORDER BY count(*) DESC LIMIT 1`,
  );
  const [{ inProgressCustomerId }] = await AppDataSource.query(
    `SELECT customer_id AS "inProgressCustomerId" FROM "order"
     WHERE status IN ('pending', 'confirmed', 'preparing', 'onTheWay')
     GROUP BY 1 ORDER BY count(*) DESC LIMIT 1`,
  );
  const [{ cartCustomerId }] = await AppDataSource.query(
    `SELECT c.customer_id AS "cartCustomerId" FROM cart c
     INNER JOIN cart_item ci ON ci.cart_id = c.cart_id
     GROUP BY 1 ORDER BY count(*) DESC LIMIT 1`,
  );
  const period = {
    start: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
    end: new Date(),
  };

  // Setup statements above must not pollute the capture.
  captured.length = 0;

  // --- the 9 risk-selected call sites ---------------------------------------
  await run('order.findByRestaurantId', () =>
    orderRepository.findByRestaurantId({ restaurantId, skip: 0, take: 15 }),
  );
  await run('order.getOrdersByCustomerId', () =>
    orderRepository.getOrdersByCustomerId({
      customerId: historyCustomerId,
      skip: 0,
      take: 15,
    }),
  );
  await run('dashboard.countOrdersPlacedInPeriod', () =>
    dashboardRepository.countOrdersPlacedInPeriod(period),
  );
  await run('dashboard.countCancelledOrdersInPeriod', () =>
    dashboardRepository.countCancelledOrdersInPeriod(period),
  );
  await run('dashboard.aggregateOrderTotalsInPeriod', () =>
    dashboardRepository.aggregateOrderTotalsInPeriod(period),
  );
  await run('dashboard.findOrdersForTransactionReport', () =>
    dashboardRepository.findOrdersForTransactionReport(period),
  );
  await run('order.customerHasInProgressOrder', () =>
    orderRepository.customerHasInProgressOrder(inProgressCustomerId),
  );
  await run('dashboard.countNotDeliveredOrdersPlacedInPeriod', () =>
    dashboardRepository.countNotDeliveredOrdersPlacedInPeriod(period, restaurantId),
  );
  await run('cart.getCartWithItemsByCustomerId', () =>
    cartRepository.getCartWithItemsByCustomerId(cartCustomerId),
  );

  const output = {
    capturedAt: new Date().toISOString(),
    database: process.env.DATABASE_NAME,
    orderCount: count,
    context: {
      restaurantId,
      historyCustomerId,
      inProgressCustomerId,
      cartCustomerId,
      periodStart: period.start.toISOString(),
      periodEnd: period.end.toISOString(),
    },
    statements: captured,
  };

  const outPath = path.join(__dirname, 'captured-sql.json');
  fs.writeFileSync(outPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8');

  const byId = new Map<string, number>();
  for (const statement of captured) {
    byId.set(statement.id, (byId.get(statement.id) ?? 0) + 1);
  }
  console.log(`Captured ${captured.length} statements -> ${path.relative(process.cwd(), outPath)}`);
  for (const [id, n] of byId) {
    console.log(`  ${id}${n > 1 ? ` (${n} statements)` : ''}`);
  }

  await AppDataSource.destroy();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
