import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCartItemCartIdIndex1789600000000 implements MigrationInterface {
  name = 'AddCartItemCartIdIndex1789600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // cart_item.cart_id only had an FK (no index), so joining a cart's items
    // seq-scanned cart_item — caught by scripts/perf/explain-check.mjs.
    await queryRunner.query(
      `CREATE INDEX "IDX_cart_item_cart_id" ON "cart_item" ("cart_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_cart_item_cart_id"`);
  }
}
