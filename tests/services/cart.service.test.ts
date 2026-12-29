import assert from 'node:assert/strict';
import { before, beforeEach, describe, it, mock } from 'node:test';
import { CART_ERRORS, RESTAURANT_ERRORS } from '../../src/errors';
import type { CartService } from '../../src/services/cart.service';
import { mockFn } from '../helpers/mock-fn';

const findByCustomerId = mockFn(async () => ({ cartId: 1, customerId: 4 }));
const findItemById = mockFn();
const findItemsByCartId = mockFn();
const insertItem = mockFn();
const saveItem = mockFn();
const getCartItems = mockFn(async () => []);

mock.module('../../src/repositories/cart.repository.ts', {
  namedExports: {
    cartRepository: {
      findByCustomerId,
      findItemById,
      findItemsByCartId,
      insertItem,
      saveItem,
      getCartItems,
    },
  },
});

let service: CartService;

before(async () => {
  const { CartService } = await import('../../src/services/cart.service.ts');
  service = new CartService();
});

describe('CartService addItem', () => {
  beforeEach(() => {
    insertItem.mock.resetCalls();
    saveItem.mock.resetCalls();
    findItemById.mock.mockImplementation(async () => ({
      itemId: 10,
      restaurantId: 7,
      price: '8.50',
      isAvailable: true,
      menu: { isActive: true },
      categories: [{ isActive: true }],
    }));
  });

  it('stores the price and the line total of a new item', async () => {
    findItemsByCartId.mock.mockImplementation(async () => []);

    await service.addItem(4, 10, 3);

    assert.deepEqual(insertItem.mock.calls[0].arguments[0], {
      cartId: 1,
      restaurantId: 7,
      itemId: 10,
      quantity: 3,
      price: '8.50',
      totalPrice: '25.50',
    });
  });

  it('updates the line total when more of the same item is added', async () => {
    findItemsByCartId.mock.mockImplementation(async () => [
      { cartItemId: 1, itemId: 10, restaurantId: 7, quantity: 1, price: '8.50', totalPrice: '8.50' },
    ]);

    await service.addItem(4, 10, 2);

    const saved = saveItem.mock.calls[0].arguments[0];
    assert.equal(saved.quantity, 3);
    assert.equal(saved.totalPrice, '25.50');
    assert.equal(insertItem.mock.calls.length, 0);
  });

  it('answers 409 when the cart already holds another restaurant', async () => {
    findItemsByCartId.mock.mockImplementation(async () => [
      { cartItemId: 1, itemId: 3, restaurantId: 2, quantity: 1, price: '5.00', totalPrice: '5.00' },
    ]);

    await assert.rejects(service.addItem(4, 10, 1), {
      statusCode: 409,
      message: CART_ERRORS.DIFFERENT_RESTAURANT,
    });
    assert.equal(insertItem.mock.calls.length, 0);
  });

  const hidden = [
    ['the dish is unavailable', { isAvailable: false }],
    ['its menu is disabled', { menu: { isActive: false } }],
    ['its only category is disabled', { categories: [{ isActive: false }] }],
    ['it has no category', { categories: [] }],
  ] as const;

  for (const [reason, overrides] of hidden) {
    it(`answers 409 and adds nothing when ${reason}`, async () => {
      findItemsByCartId.mock.mockImplementation(async () => []);
      findItemById.mock.mockImplementation(async () => ({
        itemId: 10,
        restaurantId: 7,
        price: '8.50',
        isAvailable: true,
        menu: { isActive: true },
        categories: [{ isActive: true }],
        ...overrides,
      }));

      await assert.rejects(service.addItem(4, 10, 1), {
        statusCode: 409,
        message: CART_ERRORS.ITEM_UNAVAILABLE,
      });
      assert.equal(insertItem.mock.calls.length, 0);
    });
  }

  it('adds a dish that still has one active category', async () => {
    findItemsByCartId.mock.mockImplementation(async () => []);
    findItemById.mock.mockImplementation(async () => ({
      itemId: 10,
      restaurantId: 7,
      price: '8.50',
      isAvailable: true,
      menu: { isActive: true },
      categories: [{ isActive: false }, { isActive: true }],
    }));

    await service.addItem(4, 10, 1);

    assert.equal(insertItem.mock.calls.length, 1);
  });

  it('answers 404 when the item does not exist', async () => {
    findItemById.mock.mockImplementation(async () => null);

    await assert.rejects(service.addItem(4, 99, 1), {
      statusCode: 404,
      message: RESTAURANT_ERRORS.ITEM_NOT_FOUND,
    });
  });
});
