import { MigrationInterface, QueryRunner } from 'typeorm';

export class LimitCartItemQuantity1798502500000 implements MigrationInterface {
  name = 'LimitCartItemQuantity1798502500000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Carts filled before the limit existed can hold more, and could still be ordered.
    await queryRunner.query(`LOCK TABLE "cart_item" IN SHARE ROW EXCLUSIVE MODE`);
    await queryRunner.query(
      `UPDATE "cart_item"
       SET "quantity" = 99, "total_price" = "price" * 99, "updated_at" = CURRENT_TIMESTAMP
       WHERE "quantity" > 99`,
    );
    await queryRunner.query(
      `ALTER TABLE "cart_item" ADD CONSTRAINT "CHK_cart_item_quantity_max" CHECK ("quantity" <= 99)`,
    );
  }

  // Quantities that were cut to 99 stay at 99.
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "cart_item" DROP CONSTRAINT "CHK_cart_item_quantity_max"`,
    );
  }
}
