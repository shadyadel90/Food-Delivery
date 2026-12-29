import assert from 'node:assert/strict';
import { afterEach, before, beforeEach, describe, it, mock } from 'node:test';
import { SelectQueryBuilder } from 'typeorm';
import { AppDataSource } from '../../src/database/data-source';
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
});
