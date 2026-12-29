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
