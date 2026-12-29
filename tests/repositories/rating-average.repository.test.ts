import assert from 'node:assert/strict';
import { afterEach, before, beforeEach, describe, it, mock } from 'node:test';
import { type EntityManager, SelectQueryBuilder, UpdateQueryBuilder } from 'typeorm';
import { AppDataSource } from '../../src/database/data-source';
import { Rating } from '../../src/models';
import { RatingRepository } from '../../src/repositories/rating.repository';
import { RestaurantRepository } from '../../src/repositories/restaurant.repository';

describe('Restaurant average rating SQL', () => {
  let manager: EntityManager;
  let statements: Array<[string, unknown[]]>;
  let average: string | null;

  before(async () => {
    // Loads the entities so the real SQL can be built. No database connection is opened.
    await (AppDataSource as unknown as { buildMetadatas(): Promise<void> }).buildMetadatas();
  });

  beforeEach(() => {
    statements = [];
    average = '4.67';
    // A transaction's manager. Falling back to the shared one would work outside the transaction.
    manager = AppDataSource.createEntityManager();
    mock.method(AppDataSource.manager, 'getRepository', () => {
      throw new Error('used the shared manager instead of the transaction');
    });
    mock.method(
      SelectQueryBuilder.prototype,
      'getRawOne',
      async function (this: SelectQueryBuilder<object>) {
        statements.push(this.getQueryAndParameters() as [string, unknown[]]);
        return { average };
      },
    );
    mock.method(
      UpdateQueryBuilder.prototype,
      'execute',
      async function (this: UpdateQueryBuilder<object>) {
        statements.push(this.getQueryAndParameters() as [string, unknown[]]);
        return { affected: 1, raw: [], generatedMaps: [] };
      },
    );
  });

  afterEach(() => mock.restoreAll());

  it('locks only the restaurant row being rated', async () => {
    await new RestaurantRepository().lockById(7, manager);

    assert.equal(statements.length, 1);
    const [sql, parameters] = statements[0];
    assert.match(sql, /FROM "restaurant" .*WHERE "restaurant"\."restaurant_id" = \$1 FOR NO KEY UPDATE$/);
    assert.deepEqual(parameters, [7]);
  });

  it('averages every rating of the restaurant, rounded to two decimals', async () => {
    const result = await new RatingRepository().getAverageForRestaurant(7, manager);

    assert.equal(result, '4.67');
    const [sql, parameters] = statements[0];
    assert.match(sql, /^SELECT ROUND\(AVG\("rating"\."rating"\), 2\) AS "average" FROM "rating" /);
    assert.match(sql, /WHERE "rating"\."restaurant_id" = \$1$/);
    assert.deepEqual(parameters, [7]);
  });

  it('changes only the average of that restaurant', async () => {
    await new RestaurantRepository().setAverageRating(7, '4.67', manager);

    assert.equal(statements.length, 1);
    const [sql, parameters] = statements[0];
    assert.match(sql, /^UPDATE "restaurant" SET "averageRating" = \$1, "updated_at" = "updated_at" WHERE /);
    assert.deepEqual(parameters, ['4.67', 7]);
  });

  it('inserts the rating through the transaction', async () => {
    const save = mock.method(manager.getRepository(Rating), 'save', async (rating: Rating) => rating);

    await new RatingRepository().create(
      { userId: 9, restaurantId: 7, orderId: 5, rating: 5, comment: null },
      manager,
    );

    assert.equal(save.mock.callCount(), 1);
  });
});
