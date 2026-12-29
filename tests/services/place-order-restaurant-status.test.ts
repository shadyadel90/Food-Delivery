import assert from 'node:assert/strict';
import { before, beforeEach, describe, it, mock } from 'node:test';
import { RestaurantStatus } from '../../src/enums';
import { AppError, RESTAURANT_ERRORS } from '../../src/errors';
import type { OrderService } from '../../src/services/order.service';
import { mockFn } from '../helpers/mock-fn';

const getActiveRestaurantById = mockFn();
const clearCartLines = mockFn();
const insertOrder = mockFn(async () => ({ orderId: 5 }));
const insertOrderItems = mockFn();
const insertTrackingOrder = mockFn();
const insertPayment = mockFn();
const runInTransaction = mockFn(async (work: (manager: unknown) => Promise<unknown>) => work({}));

// The place-order chain and the restaurant service are real here; only the edges are mocked.
mock.module('../../src/repositories/restaurant.repository.ts', {
  namedExports: { restaurantRepository: { getActiveRestaurantById } },
});

mock.module('../../src/repositories/order.repository.ts', {
  namedExports: {
    orderRepository: { insertOrder, insertOrderItems, insertTrackingOrder, runInTransaction },
  },
});

mock.module('../../src/services/user.service.ts', { namedExports: { userService: {} } });

mock.module('../../src/services/cart.service.ts', {
  namedExports: {
    cartService: {
      getCartWithItemsByCustomerId: async () => ({
        cart: { cartId: 1 },
        items: [
          {
            itemId: 10,
            restaurantId: 7,
            name: 'Burger',
            unitPrice: 8.5,
            quantity: 2,
            totalPrice: 17,
            isAvailable: true,
          },
        ],
      }),
      clearCartLines,
      lockCart: async () => ({ cartId: 1 }),
      refreshChangedPrices: async () => false,
    },
  },
});

mock.module('../../src/services/address.service.ts', {
  namedExports: { addressService: { getCustomerAddressById: async () => ({ addressId: 3 }) } },
});

mock.module('../../src/services/payment-method.service.ts', {
  namedExports: { paymentMethodService: { getActivePaymentMethodById: async () => ({}) } },
});

mock.module('../../src/services/transaction.service.ts', {
  namedExports: { transactionService: { insertPayment } },
});

let service: OrderService;

const input = { addressId: 3, paymentMethodId: 1 };
const writes = [
  runInTransaction,
  clearCartLines,
  insertOrder,
  insertOrderItems,
  insertTrackingOrder,
  insertPayment,
];

const assertRefused = async (statusCode: number, message: string) => {
  await assert.rejects(
    () => service.placeOrder(4, input),
    (error: unknown) => {
      assert.ok(error instanceof AppError);
      assert.equal(error.statusCode, statusCode);
      assert.equal(error.message, message);
      return true;
    },
  );

  for (const write of writes) {
    assert.equal(write.mock.calls.length, 0);
  }
};

before(async () => {
  const { OrderService } = await import('../../src/services/order.service.ts');
  service = new OrderService();
});

describe('OrderService placeOrder against the restaurant status', () => {
  beforeEach(() => {
    for (const write of writes) {
      write.mock.resetCalls();
    }
  });

  for (const status of [RestaurantStatus.BUSY, RestaurantStatus.PAUSE, RestaurantStatus.CLOSED]) {
    it(`refuses with 409 and writes nothing when the restaurant is ${status}`, async () => {
      getActiveRestaurantById.mock.mockImplementation(async () => ({ restaurantId: 7, status }));

      await assertRefused(409, RESTAURANT_ERRORS.NOT_ACCEPTING_ORDERS);
    });
  }

  it('places the order when the restaurant is open', async () => {
    getActiveRestaurantById.mock.mockImplementation(async () => ({
      restaurantId: 7,
      status: RestaurantStatus.OPEN,
    }));

    const result = await service.placeOrder(4, input);

    assert.equal(result.order.orderId, 5);
    assert.equal(insertOrder.mock.calls.length, 1);
    assert.equal(insertPayment.mock.calls.length, 1);
  });

  it('returns 404 and writes nothing when the restaurant is inactive or unknown', async () => {
    getActiveRestaurantById.mock.mockImplementation(async () => null);

    await assertRefused(404, RESTAURANT_ERRORS.NOT_FOUND);
  });
});
