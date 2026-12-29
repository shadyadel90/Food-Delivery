import assert from 'node:assert/strict';
import { afterEach, before, beforeEach, describe, it, mock } from 'node:test';
import { InsertQueryBuilder, QueryFailedError, SelectQueryBuilder } from 'typeorm';
import { AppDataSource } from '../../src/database/data-source';
import { UniqueCartItemPerCart1798502400000 } from '../../src/database/migrations/1798502400000-UniqueCartItemPerCart';
import { CartItem } from '../../src/models';
import { CartRepository } from '../../src/repositories/cart.repository';

const repository = new CartRepository();

before(async () => {
  // Loads the entities so the real SQL can be built. No database connection is opened.
  await (AppDataSource as unknown as { buildMetadatas(): Promise<void> }).buildMetadatas();
});

afterEach(() => mock.restoreAll());

describe('CartRepository.getCartWithItemsByCustomerId', () => {
  let sql: string;
  let item: Record<string, unknown>;

  beforeEach(() => {
    item = {
      name: 'Burger',
      isAvailable: true,
      menu: { isActive: true },
      categories: [{ isActive: true }],
    };
    mock.method(
      SelectQueryBuilder.prototype,
      'getOne',
      async function (this: SelectQueryBuilder<object>) {
        sql = this.getQuery();
        return {
          cartId: 1,
          cartItems: [
            { itemId: 10, restaurantId: 7, price: '8.50', totalPrice: '8.50', quantity: 1, item },
          ],
        };
      },
    );
  });

  const isAvailable = async () =>
    (await repository.getCartWithItemsByCustomerId(4))!.items[0].isAvailable;

  it('loads the menu and the categories of each dish', async () => {
    await isAvailable();

    assert.match(sql, /JOIN "menu"/);
    assert.match(sql, /JOIN "category"/);
  });

  it('reports a dish as available only while its menu and a category are active', async () => {
    assert.equal(await isAvailable(), true);

    item.menu = { isActive: false };
    assert.equal(await isAvailable(), false);

    item.menu = { isActive: true };
    item.categories = [{ isActive: false }];
    assert.equal(await isAvailable(), false);
  });
});

describe('CartRepository.refreshChangedPrices', () => {
  it('compares and updates price and total in one UPDATE and returns the number of lines', async () => {
    const query = mock.fn(async (_sql: string, _parameters: unknown[]) => [[], 2]);

    const changed = await repository.refreshChangedPrices(1, { query } as never);

    assert.equal(changed, 2);
    assert.equal(query.mock.calls.length, 1);
    const [sql, parameters] = query.mock.calls[0].arguments;
    assert.match(sql, /^UPDATE "cart_item"/);
    assert.match(sql, /"price" = "item"."price"/);
    assert.match(sql, /"total_price" = "item"."price" \* "line"."quantity"/);
    assert.match(sql, /"line"."price" <> "item"."price"/);
    assert.deepEqual(parameters, [1]);
  });

  it('returns null only when a new line total does not fit its column', async () => {
    const failWith = (code: string) => ({
      query: async () => {
        throw new QueryFailedError('UPDATE', [], Object.assign(new Error('failed'), { code }));
      },
    });

    assert.equal(await repository.refreshChangedPrices(1, failWith('22003') as never), null);
    await assert.rejects(repository.refreshChangedPrices(1, failWith('40001') as never));
  });
});

describe('CartRepository locking', () => {
  it('locks the cart row of the customer', async () => {
    let sql = '';
    mock.method(
      SelectQueryBuilder.prototype,
      'getOne',
      async function (this: SelectQueryBuilder<object>) {
        sql = `${this.getQuery()} lock=${this.expressionMap.lockMode}`;
        return null;
      },
    );

    await repository.lockByCustomerId(4, AppDataSource.manager);

    assert.match(sql, /FROM "cart"/);
    assert.match(sql, /"customer_id" = /);
    assert.match(sql, /lock=pessimistic_write$/);
  });

  it('creates a cart without failing when another request already did', async () => {
    let sql = '';
    mock.method(
      InsertQueryBuilder.prototype,
      'execute',
      async function (this: InsertQueryBuilder<object>) {
        sql = this.getQuery();
        return { identifiers: [], generatedMaps: [], raw: [] };
      },
    );

    await repository.insertCustomerCart(4);

    assert.match(sql, /INSERT INTO "cart".*ON CONFLICT DO NOTHING/);
  });
});

describe('one line per dish in a cart', () => {
  it('is declared on the entity', () => {
    const unique = AppDataSource.getMetadata(CartItem).uniques.find(
      (candidate) => candidate.name === 'UQ_cart_item_cart_id_item_id',
    );

    assert.deepEqual(
      unique?.columns.map((column) => column.databaseName),
      ['cart_id', 'item_id'],
    );
  });

  it('merges existing duplicates before the constraint is added', async () => {
    const statements: string[] = [];
    const query = async (sql: string) => {
      statements.push(sql.trim());
    };

    await new UniqueCartItemPerCart1798502400000().up({ query } as never);

    assert.deepEqual(
      statements.map((sql) => sql.split(/\s+/)[0]),
      ['LOCK', 'UPDATE', 'DELETE', 'ALTER', 'DROP'],
    );
  });
});
