import assert from 'node:assert/strict';
import { before, beforeEach, describe, it, mock } from 'node:test';
import { CART_ERRORS, RESTAURANT_ERRORS } from '../../src/errors';
import type { CartService } from '../../src/services/cart.service';
import { mockFn } from '../helpers/mock-fn';

const manager = { name: 'transaction' };
const runInTransaction = mockFn(async (work: (manager: unknown) => Promise<unknown>) =>
  work(manager),
);
const lockByCustomerId = mockFn();
const insertCustomerCart = mockFn();
const findItemById = mockFn();
const findItemsByCartId = mockFn();
const findCartItem = mockFn();
const insertItem = mockFn();
const updateItemQuantity = mockFn();
const removeItem = mockFn();
const clearCart = mockFn();
const getCartItems = mockFn(async () => []);
const refreshChangedPrices = mockFn();

mock.module('../../src/repositories/cart.repository.ts', {
  namedExports: {
    cartRepository: {
      runInTransaction,
      lockByCustomerId,
      insertCustomerCart,
      findItemById,
      findItemsByCartId,
      findCartItem,
      insertItem,
      updateItemQuantity,
      removeItem,
      clearCart,
      getCartItems,
      refreshChangedPrices,
    },
  },
});

let service: CartService;

before(async () => {
  const { CartService } = await import('../../src/services/cart.service.ts');
  service = new CartService();
});

describe('CartService line total limit', () => {
  const tooLarge = { statusCode: 400, message: CART_ERRORS.LINE_TOTAL_TOO_LARGE };
  const dishAt = (price: string) =>
    findItemById.mock.mockImplementation(async () => ({
      itemId: 10,
      restaurantId: 7,
      price,
      isAvailable: true,
      menu: { isActive: true },
      categories: [{ isActive: true }],
    }));

  beforeEach(() => {
    insertItem.mock.resetCalls();
    updateItemQuantity.mock.resetCalls();
    lockByCustomerId.mock.mockImplementation(async () => ({ cartId: 1, customerId: 4 }));
    findItemsByCartId.mock.mockImplementation(async () => []);
  });

  it('accepts a line of exactly 99,999,999.99', async () => {
    dishAt('99999999.99');
    await service.addItem(4, 10, 1);

    dishAt('2439024.39');
    await service.addItem(4, 10, 41);

    assert.deepEqual(
      insertItem.mock.calls.map((call) => (call.arguments[0] as { totalPrice: string }).totalPrice),
      ['99999999.99', '99999999.99'],
    );
  });

  it('answers 400 and writes nothing for a new line above it', async () => {
    dishAt('2000000.00');

    await assert.rejects(service.addItem(4, 10, 99), tooLarge);
    assert.equal(insertItem.mock.calls.length, 0);
  });

  it('answers 400 and writes nothing when more is added or the quantity is edited', async () => {
    const line = { cartItemId: 1, itemId: 10, restaurantId: 7, quantity: 49, price: '2000000.00' };
    dishAt('2000000.00');
    findItemsByCartId.mock.mockImplementation(async () => [line]);
    findCartItem.mock.mockImplementation(async () => line);

    await assert.rejects(service.addItem(4, 10, 1), tooLarge);
    await assert.rejects(service.editItem(4, 10, 50), tooLarge);
    assert.equal(updateItemQuantity.mock.calls.length, 0);
  });

  it('answers 400 when a new price takes a line above it at checkout', async () => {
    refreshChangedPrices.mock.mockImplementation(async () => null);

    await assert.rejects(service.refreshChangedPrices(1, manager as never), tooLarge);
  });
});

describe('CartService addItem', () => {
  beforeEach(() => {
    insertItem.mock.resetCalls();
    updateItemQuantity.mock.resetCalls();
    lockByCustomerId.mock.mockImplementation(async () => ({ cartId: 1, customerId: 4 }));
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

  it('raises the quantity of the line when more of the same item is added', async () => {
    findItemsByCartId.mock.mockImplementation(async () => [
      { cartItemId: 1, itemId: 10, restaurantId: 7, quantity: 1, price: '8.50', totalPrice: '8.50' },
    ]);

    await service.addItem(4, 10, 2);

    assert.deepEqual(updateItemQuantity.mock.calls[0].arguments, [1, '8.50', 3, manager]);
    assert.equal(insertItem.mock.calls.length, 0);
  });

  it('fills a line up to 99 and answers 400 above that', async () => {
    findItemsByCartId.mock.mockImplementation(async () => [
      { cartItemId: 1, itemId: 10, restaurantId: 7, quantity: 98, price: '8.50' },
    ]);

    await service.addItem(4, 10, 1);
    assert.equal(updateItemQuantity.mock.calls[0].arguments[2], 99);

    await assert.rejects(service.addItem(4, 10, 2), {
      statusCode: 400,
      message: CART_ERRORS.QUANTITY_TOO_LARGE,
    });
    assert.equal(updateItemQuantity.mock.calls.length, 1);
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

describe('CartService simultaneous changes', () => {
  type Line = { cartItemId: number; itemId: number; restaurantId: number; quantity: number; price: string };

  const pause = () => new Promise((resolve) => setTimeout(resolve, 1));
  let lines: Line[];
  let cart: { cartId: number; customerId: number } | null;
  let queue: Promise<void>;

  // Stands in for PostgreSQL: the row lock is held until the transaction ends, and every
  // read and write leaves room for another request.
  beforeEach(() => {
    lines = [];
    cart = { cartId: 1, customerId: 4 };
    queue = Promise.resolve();
    const releases = new Map<unknown, () => void>();

    runInTransaction.mock.mockImplementation(async (work: (tx: unknown) => Promise<unknown>) => {
      const tx = {};
      try {
        return await work(tx);
      } finally {
        releases.get(tx)?.();
      }
    });
    lockByCustomerId.mock.mockImplementation(async (_customerId: number, tx: unknown) => {
      if (!cart) {
        return null;
      }
      const before = queue;
      queue = new Promise((resolve) => releases.set(tx, resolve));
      await before;
      return cart;
    });
    insertCustomerCart.mock.mockImplementation(async (customerId: number) => {
      await pause();
      cart ??= { cartId: 1, customerId };
    });
    findItemById.mock.mockImplementation(async () => ({
      itemId: 10,
      restaurantId: 7,
      price: '8.50',
      isAvailable: true,
      menu: { isActive: true },
      categories: [{ isActive: true }],
    }));
    findItemsByCartId.mock.mockImplementation(async () => {
      const read = lines.map((line) => ({ ...line }));
      await pause();
      return read;
    });
    insertItem.mock.mockImplementation(async (line: Line) => {
      await pause();
      lines.push({ ...line, cartItemId: lines.length + 1 });
    });
    updateItemQuantity.mock.mockImplementation(
      async (cartItemId: number, _price: string, quantity: number) => {
        await pause();
        lines.find((line) => line.cartItemId === cartItemId)!.quantity = quantity;
      },
    );
  });

  const addFiveAtOnce = () => Promise.all([1, 2, 3, 4, 5].map(() => service.addItem(4, 10, 1)));

  it('keeps one line with the full quantity when five requests add the same dish', async () => {
    await addFiveAtOnce();

    assert.deepEqual(
      lines.map((line) => line.quantity),
      [5],
    );
  });

  it('does the same when the customer has no cart yet', async () => {
    cart = null;

    await addFiveAtOnce();

    assert.deepEqual(
      lines.map((line) => line.quantity),
      [5],
    );
  });
});

describe('CartService edit, remove and clear', () => {
  beforeEach(() => {
    for (const fn of [lockByCustomerId, findCartItem, updateItemQuantity, removeItem, clearCart]) {
      fn.mock.resetCalls();
    }
    runInTransaction.mock.mockImplementation(async (work: (tx: unknown) => Promise<unknown>) =>
      work(manager),
    );
    lockByCustomerId.mock.mockImplementation(async () => ({ cartId: 1, customerId: 4 }));
    updateItemQuantity.mock.mockImplementation(async () => undefined);
    findCartItem.mock.mockImplementation(async () => {
      assert.equal(lockByCustomerId.mock.calls.length, 1, 'the cart is locked before it is read');
      return { cartItemId: 3, itemId: 10, quantity: 1, price: '8.50' };
    });
  });

  it('locks the cart, then sets the quantity', async () => {
    await service.editItem(4, 10, 6);

    assert.deepEqual(updateItemQuantity.mock.calls[0].arguments, [3, '8.50', 6, manager]);
  });

  it('removes the line for quantity 0 and for a removal', async () => {
    await service.editItem(4, 10, 0);
    lockByCustomerId.mock.resetCalls();
    await service.removeItem(4, 10);

    assert.deepEqual(
      removeItem.mock.calls.map((call: { arguments: unknown[] }) => call.arguments),
      [
        [3, manager],
        [3, manager],
      ],
    );
  });

  it('locks the cart before clearing it, and accepts a customer without a cart', async () => {
    await service.clearCart(4);
    assert.deepEqual(clearCart.mock.calls[0].arguments, [1, manager]);

    lockByCustomerId.mock.mockImplementation(async () => null);
    assert.deepEqual(await service.clearCart(4), { items: [], subtotal: 0 });
    assert.equal(clearCart.mock.calls.length, 1);
  });

  it('answers 404 for a missing cart or line', async () => {
    findCartItem.mock.mockImplementation(async () => null);
    await assert.rejects(service.editItem(4, 10, 1), {
      statusCode: 404,
      message: CART_ERRORS.ITEM_NOT_IN_CART,
    });

    lockByCustomerId.mock.mockImplementation(async () => null);
    await assert.rejects(service.editItem(4, 10, 1), {
      statusCode: 404,
      message: CART_ERRORS.CART_NOT_FOUND,
    });
  });
});
