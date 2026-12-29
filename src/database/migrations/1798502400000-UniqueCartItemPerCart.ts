import { MigrationInterface, QueryRunner } from 'typeorm';

export class UniqueCartItemPerCart1798502400000 implements MigrationInterface {
  name = 'UniqueCartItemPerCart1798502400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Keeps a running API from adding a duplicate between the merge and the constraint.
    await queryRunner.query(`LOCK TABLE "cart_item" IN SHARE ROW EXCLUSIVE MODE`);

    // Simultaneous "add" requests could store one dish on several lines. The oldest line
    // keeps the sum, at most 99, and the price of the newest line. Checkout compares that
    // price with the menu. Quantities over 99 could overflow total_price, so they are cut.
    await queryRunner.query(`
      UPDATE "cart_item" "line"
      SET "quantity" = "merged"."quantity",
          "price" = "merged"."price",
          "total_price" = "merged"."price" * "merged"."quantity",
          "updated_at" = CURRENT_TIMESTAMP
      FROM (
        SELECT MIN("cart_item_id") AS "cart_item_id",
               LEAST(SUM("quantity"), 99)::int AS "quantity",
               (ARRAY_AGG("price" ORDER BY "cart_item_id" DESC))[1] AS "price"
        FROM "cart_item"
        GROUP BY "cart_id", "item_id"
        HAVING COUNT(*) > 1
      ) "merged"
      WHERE "line"."cart_item_id" = "merged"."cart_item_id"
    `);
    await queryRunner.query(`
      DELETE FROM "cart_item" "line"
      USING "cart_item" "older"
      WHERE "older"."cart_id" = "line"."cart_id"
        AND "older"."item_id" = "line"."item_id"
        AND "older"."cart_item_id" < "line"."cart_item_id"
    `);
    await queryRunner.query(
      `ALTER TABLE "cart_item" ADD CONSTRAINT "UQ_cart_item_cart_id_item_id" UNIQUE ("cart_id", "item_id")`,
    );
    // The constraint's index starts with cart_id, so it serves the same lookups.
    await queryRunner.query(`DROP INDEX "public"."IDX_cart_item_cart_id"`);
  }

  // The merged lines stay merged: which quantity came from which line is not kept.
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE INDEX "IDX_cart_item_cart_id" ON "cart_item" ("cart_id")`);
    await queryRunner.query(
      `ALTER TABLE "cart_item" DROP CONSTRAINT "UQ_cart_item_cart_id_item_id"`,
    );
  }
}
