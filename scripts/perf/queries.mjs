/**
 * Risk-selected repository queries for `pnpm perf:explain`.
 *
 * Selection rule (why these 9 of ~25 query sites):
 *   SELECTED — queries that scan user-scale tables (order/cart), are on hot
 *   request paths (order screens, checkout, dashboard), or whose plan shape
 *   silently degrades as data grows (expression filters, missing indexes).
 *   SKIPPED — PK/foreign-key lookups (covered by primary keys), INSERT/UPDATE
 *   writes (not plan-sensitive), `SELECT 1` health checks, and the itemCount /
 *   COUNT follow-ups that findByRestaurantId and getOrdersByCustomerId run:
 *   they are bounded by the page size (15 ids) and use the same index as the
 *   primary statement guarded below, so they are covered transitively.
 *
 * Each entry has:
 *   budgetMs   — median wall time allowed (2 warmup runs discarded, 5 measured)
 *   plan       — shape assertions on EXPLAIN (ANALYZE, BUFFERS):
 *                  { noSeqScan: [tables], requireIndex: name }  (strict)
 *                  { allowSeqScan: true }  (budget-only: a seq scan may be
 *                     legitimate, e.g. the unbounded report whose cost tracks
 *                     rows returned, not table size)
 *   sql        — captured verbatim from the repository via `pnpm perf:capture`
 *                (re-capture procedure: see README "Query performance tests")
 *   params     — literals pass through; `{ daysAgo: n }` / `{ now: true }` are
 *                resolved at run time so time windows always mean "last 30
 *                days" (matching how services compute DashboardPeriod)
 *
 * Budget tiers: 50ms indexed lookups/history · 100ms paged lists ·
 * 150ms aggregates and period reports · 1500ms for the unbounded transaction
 * report, whose cost tracks rows returned rather than table size (see its why).
 */

export const meta = {
  /** Refuse to run against an unfilled fixture (build it: pnpm perf:fixture). */
  minOrders: 50_000,
  warmupRuns: 2,
  measuredRuns: 5,
};

export const queries = [
  {
    id: 'order.findByRestaurantId',
    source: 'src/repositories/order.repository.ts:findByRestaurantId',
    risk: 'high',
    why:
      'Restaurant order screen (paged). Sorted by a COALESCE expression, so ' +
      'the sort must be index-served; IDX_order_placed_effective now serves ' +
      'it directly (was IDX_order_restaurant_created_at + top-N sort, ~5x ' +
      'slower). Guarded by no seq scan only — either index is a valid plan, ' +
      'a seq scan never is.',
    budgetMs: 100,
    plan: {
      noSeqScan: ['order'],
    },
    sql: `SELECT "order"."order_id" AS "order_order_id", "order"."restaurant_id" AS "order_restaurant_id", "order"."customer_id" AS "order_customer_id", "order"."address_id" AS "order_address_id", "order"."payment_method_id" AS "order_payment_method_id", "order"."status" AS "order_status", "order"."payment_status" AS "order_payment_status", "order"."delivery_address_snapshot" AS "order_delivery_address_snapshot", "order"."confirmed_at" AS "order_confirmed_at", "order"."cancelled_at" AS "order_cancelled_at", "order"."service_fees" AS "order_service_fees", "order"."total_amount" AS "order_total_amount", "order"."placed_at" AS "order_placed_at", "order"."cancellation_info" AS "order_cancellation_info", "order"."created_at" AS "order_created_at", "order"."updated_at" AS "order_updated_at" FROM "order" "order" WHERE "order"."restaurant_id" = $1 ORDER BY COALESCE("order"."placed_at", "order"."created_at") DESC, "order"."created_at" DESC LIMIT 15 OFFSET 0`,
    params: [184],
  },
  {
    id: 'order.getOrdersByCustomerId',
    source: 'src/repositories/order.repository.ts:getOrdersByCustomerId',
    risk: 'high',
    why:
      'Customer order history (paged, last 6 months). The (customer_id, ' +
      'created_at) index must serve both the filter and the DESC ordering.',
    budgetMs: 50,
    plan: {
      noSeqScan: ['order'],
      requireIndex: 'IDX_order_customer_created_at',
    },
    sql: `SELECT "order"."order_id" AS "order_order_id", "order"."restaurant_id" AS "order_restaurant_id", "order"."customer_id" AS "order_customer_id", "order"."address_id" AS "order_address_id", "order"."payment_method_id" AS "order_payment_method_id", "order"."status" AS "order_status", "order"."payment_status" AS "order_payment_status", "order"."delivery_address_snapshot" AS "order_delivery_address_snapshot", "order"."confirmed_at" AS "order_confirmed_at", "order"."cancelled_at" AS "order_cancelled_at", "order"."service_fees" AS "order_service_fees", "order"."total_amount" AS "order_total_amount", "order"."placed_at" AS "order_placed_at", "order"."cancellation_info" AS "order_cancellation_info", "order"."created_at" AS "order_created_at", "order"."updated_at" AS "order_updated_at" FROM "order" "order" WHERE "order"."customer_id" = $1 AND "order"."created_at" >= NOW() - INTERVAL '6 months' ORDER BY "order"."created_at" DESC LIMIT 15 OFFSET 0`,
    params: [3],
  },
  {
    id: 'dashboard.countOrdersPlacedInPeriod',
    source: 'src/repositories/dashboard.repository.ts:countOrdersPlacedInPeriod',
    risk: 'medium',
    why:
      'Dashboard order count over a date window. The filter is on ' +
      'COALESCE(placed_at, created_at), served by IDX_order_placed_effective ' +
      '(Index Only Scan — the INCLUDE of placed_at/created_at is what unlocks ' +
      'that; see diagnosis.md). A seq scan regression means the index vanished.',
    budgetMs: 150,
    plan: {
      noSeqScan: ['order'],
      requireIndex: 'IDX_order_placed_effective',
    },
    sql: `SELECT COUNT(1) AS "cnt" FROM "order" "order" WHERE COALESCE("order"."placed_at", "order"."created_at") >= $1 AND COALESCE("order"."placed_at", "order"."created_at") < $2`,
    params: [{ daysAgo: 30 }, { now: true }],
  },
  {
    id: 'dashboard.countCancelledOrdersInPeriod',
    source: 'src/repositories/dashboard.repository.ts:countCancelledOrdersInPeriod',
    risk: 'medium',
    why:
      'Cancelled-order count for a date window. Served by ' +
      'IDX_order_cancelled_effective (status leads the key so the parameter ' +
      'is an index-bound prefix; Index Only Scan). Before it existed the ' +
      'status index heap-read every canceled row ever to apply the date filter.',
    budgetMs: 150,
    plan: {
      noSeqScan: ['order'],
      requireIndex: 'IDX_order_cancelled_effective',
    },
    sql: `SELECT COUNT(1) AS "cnt" FROM "order" "order" WHERE "order"."status" = $1 AND COALESCE("order"."cancelled_at", COALESCE("order"."placed_at", "order"."created_at")) >= $2 AND COALESCE("order"."cancelled_at", COALESCE("order"."placed_at", "order"."created_at")) < $3`,
    params: ['canceled', { daysAgo: 30 }, { now: true }],
  },
  {
    id: 'dashboard.aggregateOrderTotalsInPeriod',
    source: 'src/repositories/dashboard.repository.ts:aggregateOrderTotalsInPeriod',
    risk: 'medium',
    why:
      'COUNT + SUM of order totals for a date window. Served by the same ' +
      'IDX_order_placed_effective Index Only Scan (total_amount is in the ' +
      'INCLUDE). Note: numeric SUM over the window makes this the heaviest ' +
      'aggregate — at 6.4M orders it sits on the 150ms line.',
    budgetMs: 150,
    plan: {
      noSeqScan: ['order'],
      requireIndex: 'IDX_order_placed_effective',
    },
    sql: `SELECT COUNT(*) AS "count", COALESCE(SUM("order"."total_amount"), 0) AS "amount" FROM "order" "order" WHERE COALESCE("order"."placed_at", "order"."created_at") >= $1 AND COALESCE("order"."placed_at", "order"."created_at") < $2`,
    params: [{ daysAgo: 30 }, { now: true }],
  },
  {
    id: 'dashboard.findOrdersForTransactionReport',
    source: 'src/repositories/dashboard.repository.ts:findOrdersForTransactionReport',
    risk: 'medium',
    why:
      'CSV transaction report: selects AND sorts every order in the window ' +
      '(no LIMIT). Budget is re-tiered from 150ms to 1500ms deliberately: ' +
      'cost is proportional to ROWS RETURNED (799k at 6.4M orders), not to ' +
      'table size; no index can help: forcing IDX_order_placed_effective ' +
      '(bitmap heap scan + sort) measured 16.5s vs 1.9s for the planner\'s ' +
      'parallel seq scan + sort (~8.5x slower; see diagnosis.md). ' +
      'Real fix is pagination/streaming (follow-up, see diagnosis.md).',
    budgetMs: 1500,
    plan: { allowSeqScan: true },
    sql: `SELECT "order"."order_id" AS "orderId", "order"."restaurant_id" AS "restaurantId", "order"."customer_id" AS "customerId", "order"."status" AS "status", "order"."total_amount" AS "totalAmount", "order"."service_fees" AS "serviceFees", "order"."placed_at" AS "placedAt", "order"."created_at" AS "createdAt", "order"."cancelled_at" AS "cancelledAt" FROM "order" "order" WHERE COALESCE("order"."placed_at", "order"."created_at") >= $1 AND COALESCE("order"."placed_at", "order"."created_at") < $2 ORDER BY COALESCE("order"."placed_at", "order"."created_at") ASC, "order"."order_id" ASC`,
    params: [{ daysAgo: 30 }, { now: true }],
  },
  {
    id: 'order.customerHasInProgressOrder',
    source: 'src/repositories/order.repository.ts:customerHasInProgressOrder',
    risk: 'high',
    why:
      'Checkout guard: runs on every order placement to block duplicate ' +
      'orders. Must stay an indexed point lookup on customer_id.',
    budgetMs: 50,
    plan: {
      noSeqScan: ['order'],
      requireIndex: 'IDX_order_customer_created_at',
    },
    sql: `SELECT COUNT(1) AS "cnt" FROM "order" "order" WHERE "order"."customer_id" = $1 AND "order"."status" IN ($2, $3, $4, $5)`,
    params: [2185, 'pending', 'confirmed', 'preparing', 'onTheWay'],
  },
  {
    id: 'dashboard.countNotDeliveredOrdersPlacedInPeriod',
    source: 'src/repositories/dashboard.repository.ts:countNotDeliveredOrdersPlacedInPeriod',
    risk: 'medium',
    why:
      'Restaurant dashboard: open orders in a date window. The restaurant_id ' +
      'row lookup is highly selective, so the index must serve it even ' +
      'though the window filter itself is a non-sargable expression.',
    budgetMs: 150,
    plan: {
      noSeqScan: ['order'],
      requireIndex: 'IDX_order_restaurant_created_at',
    },
    sql: `SELECT COUNT(1) AS "cnt" FROM "order" "order" WHERE "order"."restaurant_id" = $1 AND COALESCE("order"."placed_at", "order"."created_at") >= $2 AND COALESCE("order"."placed_at", "order"."created_at") < $3 AND "order"."status" IN ($4, $5, $6, $7)`,
    params: [184, { daysAgo: 30 }, { now: true }, 'pending', 'confirmed', 'preparing', 'onTheWay'],
  },
  {
    id: 'cart.getCartWithItemsByCustomerId',
    source: 'src/repositories/cart.repository.ts:getCartWithItemsByCustomerId',
    risk: 'high',
    why:
      'Checkout: loads the cart with its items on every cart view and every ' +
      'order placement. cart_item joins on cart_id, which historically had ' +
      'an FK but no index — the classic silent seq scan.',
    budgetMs: 50,
    plan: {
      noSeqScan: ['cart', 'cart_item', 'menu_item'],
      requireIndex: 'UQ_cart_item_cart_id_item_id',
    },
    sql: `SELECT "cart"."cart_id" AS "cart_cart_id", "cart"."guest-token" AS "cart_guest-token", "cart"."customer_id" AS "cart_customer_id", "cart"."created_at" AS "cart_created_at", "cart"."updated_at" AS "cart_updated_at", "cartItem"."cart_item_id" AS "cartItem_cart_item_id", "cartItem"."cart_id" AS "cartItem_cart_id", "cartItem"."restaurant_id" AS "cartItem_restaurant_id", "cartItem"."item_id" AS "cartItem_item_id", "cartItem"."quantity" AS "cartItem_quantity", "cartItem"."price" AS "cartItem_price", "cartItem"."total_price" AS "cartItem_total_price", "cartItem"."created_at" AS "cartItem_created_at", "cartItem"."updated_at" AS "cartItem_updated_at", "item"."item_id" AS "item_item_id", "item"."restaurant_id" AS "item_restaurant_id", "item"."menu_id" AS "item_menu_id", "item"."image_path" AS "item_image_path", "item"."name" AS "item_name", "item"."description" AS "item_description", "item"."price" AS "item_price", "item"."notes" AS "item_notes", "item"."is_available" AS "item_is_available", "item"."created_at" AS "item_created_at", "item"."updated_at" AS "item_updated_at", "item"."deleted_at" AS "item_deleted_at", "menu"."menu_id" AS "menu_menu_id", "menu"."restaurant_id" AS "menu_restaurant_id", "menu"."is_active" AS "menu_is_active", "menu"."created_at" AS "menu_created_at", "menu"."updated_at" AS "menu_updated_at", "category"."category_id" AS "category_category_id", "category"."menu_id" AS "category_menu_id", "category"."title" AS "category_title", "category"."is_active" AS "category_is_active", "category"."created_at" AS "category_created_at", "category"."updated_at" AS "category_updated_at" FROM "cart" "cart" LEFT JOIN ("cart_item" "cartItem" LEFT JOIN ("menu_item" "item" LEFT JOIN "menu" "menu" ON "menu"."menu_id"="item"."menu_id"  LEFT JOIN "category_items" "category_item" ON "category_item"."item_id"="item"."item_id" LEFT JOIN "category" "category" ON "category"."category_id"="category_item"."category_id") ON "item"."item_id"="cartItem"."item_id" AND ("item"."deleted_at" IS NULL)) ON "cartItem"."cart_id"="cart"."cart_id" WHERE "cart"."customer_id" = $1 ORDER BY "cartItem"."cart_item_id" ASC`,
    params: [1489],
  },
];
