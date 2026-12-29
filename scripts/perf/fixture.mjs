#!/usr/bin/env node
/**
 * perf:fixture — rebuild the performance test database with realistic volume.
 *
 * Target database: food_delivery_perf (override with PERF_DATABASE_NAME).
 * The dev database (food_delivery) is NEVER touched — this script only talks
 * to the perf database and refuses to run if migrations are missing.
 *
 * Volume (matches scripts/perf/queries.mjs `meta`):
 *   5,000 customers · 500 restaurants · 10,000 menu items
 *   100,000 orders spread over 8 months · 300,000 order items
 *   5,000 carts · 15,000 cart items
 *
 * Usage: pnpm perf:fixture   (Docker Postgres must be up, migrations applied)
 */
import 'dotenv/config';
import pg from 'pg';
const { Client } = pg;

const TARGET_DB = process.env.PERF_DATABASE_NAME ?? 'food_delivery_perf';

const VOLUMES = {
  customers: 5000,
  restaurantUsers: 500,
  addressesPerCustomer: 2,
  categoriesPerMenu: 4,
  itemsPerRestaurant: 20, // 500 * 20 = 10,000 menu_item
  cartItemsPerCart: 3, // 5,000 * 3 = 15,000 cart_item
  orders: 100_000,
  orderItemsPerOrder: 3, // 100,000 * 3 = 300,000 order_item
  orderSpreadDays: 240, // ~8 months
};

async function main() {
  const client = new Client({
    host: process.env.DATABASE_HOST ?? 'localhost',
    port: Number(process.env.DATABASE_PORT ?? 5433),
    user: process.env.DATABASE_USER ?? 'food_delivery',
    password: process.env.DATABASE_PASSWORD ?? 'food_delivery',
    database: TARGET_DB,
  });

  try {
    await client.connect();
    await client.query('SELECT 1');
  } catch (error) {
    console.error(
      `Cannot connect to database "${TARGET_DB}".\n` +
        'Is Docker Postgres up? Apply migrations first:\n' +
        '  docker compose up -d postgres\n' +
        `  $env:DATABASE_NAME='${TARGET_DB}'; pnpm migration:run`,
    );
    console.error(error.message);
    process.exit(1);
  }

  const schemaProbe = await client.query(
    `SELECT to_regclass('public."order"') IS NOT NULL AS ok`,
  );
  if (!schemaProbe.rows[0].ok) {
    console.error(
      `Database "${TARGET_DB}" has no schema. Apply migrations first:\n` +
        `  $env:DATABASE_NAME='${TARGET_DB}'; pnpm migration:run`,
    );
    process.exit(1);
  }

  console.log(`Rebuilding fixture in "${TARGET_DB}" ...`);
  const startedAt = Date.now();

  try {
    await client.query('BEGIN');

    // Wipe all populated tables (CASCADE catches empty dependents such as
    // order_tracking / rating / otp). user_type and role keep their migration
    // seed rows because nothing in the list references them.
    await client.query(`
      TRUNCATE
        "order", "order_item", "cart_item", "cart",
        "menu_item", "category", "menu",
        "address", "restaurant", "customer", "user", "payment_method"
      RESTART IDENTITY CASCADE
    `);

    // 1. Users: 5,000 customer owners + 500 restaurant owners.
    //    user_type ids come from migration AddAuthIdentityAndTokens:
    //    1 = admin, 2 = customer, 3 = restaurant_user.
    await client.query(
      `INSERT INTO "user" (user_type_id, name, email, phone, is_active, phone_verified)
       SELECT 2, 'Perf Customer ' || g, 'perf.customer.' || g || '@food.local',
              '+20100' || lpad(g::text, 7, '0'), true, true
       FROM generate_series(1, ${VOLUMES.customers}) g`,
    );
    await client.query(
      `INSERT INTO "user" (user_type_id, name, email, phone, is_active, phone_verified)
       SELECT 3, 'Perf RestOwner ' || g, 'perf.owner.' || g || '@food.local',
              '+20110' || lpad(g::text, 7, '0'), true, true
       FROM generate_series(1, ${VOLUMES.restaurantUsers}) g`,
    );

    // 2. Customers (one per customer user).
    await client.query(
      `INSERT INTO customer (user_id, is_active)
       SELECT u.user_id, true FROM "user" u
       WHERE u.user_type_id = 2 ORDER BY u.user_id`,
    );

    // 3. Restaurants (one per restaurant owner) with PostGIS points around Cairo.
    await client.query(
      `WITH owners AS (
         SELECT user_id, row_number() OVER (ORDER BY user_id) AS g
         FROM "user" WHERE user_type_id = 3
       )
       INSERT INTO restaurant
         (user_id, name, logo_url, banner_url, "geoLocation", status, is_active, email, phone, "averageRating")
       SELECT o.user_id,
              'Perf Restaurant ' || o.g,
              'https://cdn.example.com/logo' || o.g || '.png',
              'https://cdn.example.com/banner' || o.g || '.png',
              ST_SetSRID(ST_MakePoint(31.2 + (o.g % 100) * 0.002, 30.0 + (o.g % 100) * 0.002), 4326)::geography,
              'open', true,
              'perf.restaurant.' || o.g || '@food.local',
              '+20120' || lpad(o.g::text, 7, '0'),
              3.5 + (o.g % 15) * 0.1
       FROM owners o`,
    );
    // 4. Addresses: home + work per customer.
    await client.query(
      `INSERT INTO address (customer_id, label, city, area, street, building, floor, is_default)
       SELECT c.customer_id,
              CASE WHEN s = 1 THEN 'Home' ELSE 'Work' END,
              'Cairo',
              'Area ' || ((c.customer_id + s) % 47),
              'Street ' || ((c.customer_id * 7 + s) % 300),
              'B' || ((c.customer_id + s) % 90),
              ((c.customer_id + s) % 25)::text,
              s = 1
       FROM customer c
       CROSS JOIN generate_series(1, ${VOLUMES.addressesPerCustomer}) s`,
    );

    // 5. Payment methods (orders reference ids 1..3).
    await client.query(
      `INSERT INTO payment_method (method_name, description, icon_url, "order", is_active, config)
       VALUES ('cash',  'Pay on delivery',   '/icons/cash.png',  1, true, '{}'::jsonb),
              ('card',   'Credit / debit card', '/icons/card.png', 2, true, '{}'::jsonb),
              ('wallet', 'Mobile wallet',     '/icons/wallet.png', 3, true, '{}'::jsonb)`,
    );

    // 6. One active menu per restaurant (partial unique index allows only one).
    await client.query(
      `INSERT INTO menu (restaurant_id, is_active)
       SELECT r.restaurant_id, true FROM restaurant r`,
    );

    // 7. Categories per menu.
    await client.query(
      `INSERT INTO category (menu_id, title, is_active)
       SELECT m.menu_id, 'Category ' || s, true
       FROM menu m CROSS JOIN generate_series(1, ${VOLUMES.categoriesPerMenu}) s`,
    );

    // 8. Menu items: 20 per restaurant. ORDER BY pins item ids so that items of
    //    restaurant r are exactly r, r+500, r+1000, ... (r + 500*k) — the order
    //    item insert below relies on that mapping.
    await client.query(
      `INSERT INTO menu_item (restaurant_id, menu_id, image_path, name, price, is_available)
       SELECT r.restaurant_id, m.menu_id,
              '/img/menu-' || r.restaurant_id || '-' || g || '.png',
              'Item ' || g,
              (3 + (g % 40))::numeric + 0.99,
              true
       FROM generate_series(1, ${VOLUMES.itemsPerRestaurant}) g
       JOIN restaurant r ON true
       JOIN menu m ON m.restaurant_id = r.restaurant_id
       ORDER BY g, r.restaurant_id`,
    );

    // 9. One cart per customer. total_items is NOT NULL in the migrated schema
    //    (the entity does not map it, so we must satisfy it explicitly).
    await client.query(
      `INSERT INTO cart (customer_id, total_items)
       SELECT c.customer_id, ${VOLUMES.cartItemsPerCart} FROM customer c`,
    );

    // 10. Cart items: 3 per cart.
    await client.query(
      `INSERT INTO cart_item (cart_id, restaurant_id, item_id, quantity, price, total_price)
       SELECT c.cart_id, mi.restaurant_id, mi.item_id,
              1 + ((c.cart_id + s) % 3),
              mi.price,
              mi.price * (1 + ((c.cart_id + s) % 3))
       FROM cart c
       CROSS JOIN generate_series(1, ${VOLUMES.cartItemsPerCart}) s
       JOIN menu_item mi ON mi.item_id = 1 + (((c.cart_id + s) * 7) % 10000)`,
    );

    // 11. Orders: 100k over 8 months.
    //     - deterministic spread: each customer gets exactly 20 orders,
    //       each restaurant exactly 200
    //     - last 2 days hold the in-progress orders (pending/confirmed/
    //       preparing/onTheWay) so customerHasInProgressOrder finds matches
    //     - 10% of rows have placed_at IS NULL so COALESCE(placed_at,
    //       created_at) exercises both branches
    //     - canceled/failed rows get cancelled_at
    await client.query(
      `WITH cust AS (
         SELECT customer_id, row_number() OVER (ORDER BY customer_id) AS rn FROM customer
       ),
       rest AS (
         SELECT restaurant_id, row_number() OVER (ORDER BY restaurant_id) AS rn FROM restaurant
       ),
       addr AS (
         SELECT customer_id, address_id FROM address WHERE is_default = true
       ),
       base AS (
         SELECT g,
                1 + ((g * 17) % 500)  AS rest_rn,
                1 + ((g * 13) % 5000) AS cust_rn,
                now()
                  - ((g * ${VOLUMES.orderSpreadDays} / ${VOLUMES.orders}) || ' days')::interval
                  - (((g * 7919) % 1440) || ' minutes')::interval AS created_at
         FROM generate_series(1, ${VOLUMES.orders}) g
       ),
       typed AS (
         SELECT b.*,
           CASE
             WHEN (b.g * ${VOLUMES.orderSpreadDays} / ${VOLUMES.orders}) < 2
               THEN (ARRAY['pending','confirmed','preparing','onTheWay'])[1 + (b.g % 4)]
             WHEN (b.g % 100) < 86 THEN 'delivered'
             WHEN (b.g % 100) < 95 THEN 'canceled'
             ELSE 'failed'
           END AS status
         FROM base b
       )
       INSERT INTO "order" (
         restaurant_id, customer_id, address_id, payment_method_id,
         status, total_amount, placed_at, created_at, cancelled_at,
         confirmed_at, payment_status, delivery_address_snapshot, service_fees
       )
       SELECT r.restaurant_id,
              c.customer_id,
              a.address_id,
              1 + (t.g % 3),
              t.status::order_status_enum,
              (25 + (t.g % 75))::numeric + 0.99,
              CASE WHEN t.g % 10 = 0 THEN NULL ELSE t.created_at END,
              t.created_at,
              CASE WHEN t.status IN ('canceled', 'failed')
                   THEN t.created_at + ((5 + (t.g % 40)) || ' minutes')::interval END,
              CASE WHEN t.status IN ('confirmed', 'preparing', 'onTheWay', 'delivered')
                   THEN t.created_at + ((2 + (t.g % 10)) || ' minutes')::interval END,
              CASE t.status
                WHEN 'delivered' THEN 'paid'
                WHEN 'canceled'  THEN 'refunded'
                WHEN 'failed'    THEN 'failed'
                ELSE 'pending'
              END::payment_status_enum,
              '{"city": "Cairo", "area": "Downtown", "street": "Main Street"}'::jsonb,
              0.00
       FROM typed t
       JOIN rest r ON r.rn = t.rest_rn
       JOIN cust c ON c.rn = t.cust_rn
       JOIN addr a ON a.customer_id = c.customer_id`,
    );

    // 12. Order items: 3 per order, always from the order's own restaurant
    //     (items of restaurant r are ids r + 500*k — see menu item insert).
    await client.query(
      `INSERT INTO order_item (order_id, item_id, quantity, unit_price, total_price, item_name)
       SELECT o.order_id,
              o.restaurant_id + 500 * ((o.order_id + s) % ${VOLUMES.itemsPerRestaurant}),
              1 + ((o.order_id + s) % 3),
              mi.price,
              mi.price * (1 + ((o.order_id + s) % 3)),
              mi.name
       FROM "order" o
       CROSS JOIN generate_series(1, ${VOLUMES.orderItemsPerOrder}) s
       JOIN menu_item mi
         ON mi.item_id = o.restaurant_id + 500 * ((o.order_id + s) % ${VOLUMES.itemsPerRestaurant})`,
    );

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Fixture failed — transaction rolled back.');
    console.error(error.message);
    await client.end();
    process.exit(1);
  }

  // Fresh statistics so the planner sees the fixture volume (same as production
  // autovacuum/analyze would produce).
  await client.query('ANALYZE');

  const counts = await client.query(`
    SELECT 'user' AS tbl, count(*) FROM "user"
    UNION ALL SELECT 'customer', count(*) FROM customer
    UNION ALL SELECT 'restaurant', count(*) FROM restaurant
    UNION ALL SELECT 'address', count(*) FROM address
    UNION ALL SELECT 'menu_item', count(*) FROM menu_item
    UNION ALL SELECT 'cart', count(*) FROM cart
    UNION ALL SELECT 'cart_item', count(*) FROM cart_item
    UNION ALL SELECT 'order', count(*) FROM "order"
    UNION ALL SELECT 'order_item', count(*) FROM order_item
    ORDER BY 1
  `);

  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
  console.log(`Fixture ready in ${elapsedSec}s:`);
  for (const row of counts.rows) {
    console.log(`  ${row.tbl.padEnd(12)} ${Number(row.count).toLocaleString('en-US')}`);
  }

  await client.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
