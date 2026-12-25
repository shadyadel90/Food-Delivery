import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * `cart.total_items` is left over from the first schema. The Cart entity never writes it,
 * so on a database built from migrations every new cart failed the NOT NULL check.
 */
export class AllowCartWithoutTotalItems1789510000000 implements MigrationInterface {
  name = 'AllowCartWithoutTotalItems1789510000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "cart" ALTER COLUMN "total_items" DROP NOT NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`UPDATE "cart" SET "total_items" = 0 WHERE "total_items" IS NULL`);
    await queryRunner.query(`ALTER TABLE "cart" ALTER COLUMN "total_items" SET NOT NULL`);
  }
}
