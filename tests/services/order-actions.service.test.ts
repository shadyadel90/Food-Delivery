import assert from 'node:assert/strict';
import { before, beforeEach, describe, it, mock } from 'node:test';
import { OrderStatus } from '../../src/enums';
import { AppError, ORDER_ERRORS } from '../../src/errors';
import type { OrderService } from '../../src/services/order.service';
import { mockFn } from '../helpers/mock-fn';

const getOrderByIdAndCustomerId = mockFn();
const findByIdAndRestaurantId = mockFn();
const markCanceledById = mockFn();
const updateStatusById = mockFn();
const insertOrder = mockFn();
const insertOrderItems = mockFn();
const insertTrackingOrder = mockFn();
const runInTransaction = mockFn(async (work: (manager: unknown) => Promise<unknown>) => work({}));
const cancelPendingPayments = mockFn();
const insertPayment = mockFn();
const clearCartLines = mockFn();
const lockCart = mockFn(async () => ({ cartId: 1 }));
const getCartWithItemsByCustomerId = mockFn();
const refreshChangedPrices = mockFn(async () => false);
const handle = mockFn();

mock.module('../../src/repositories/order.repository.ts', {
  namedExports: {
    orderRepository: {
      getOrderByIdAndCustomerId,
      findByIdAndRestaurantId,
      markCanceledById,
      updateStatusById,
      insertTrackingOrder,
      insertOrder,
      insertOrderItems,
      runInTransaction,
    },
  },
});

mock.module('../../src/services/cart.service.ts', {
  namedExports: {
    cartService: {
      clearCartLines,
      refreshChangedPrices,
      lockCart,
      getCartWithItemsByCustomerId,
    },
  },
});

mock.module('../../src/services/transaction.service.ts', {
  namedExports: {
    transactionService: {
      insertPayment,
      cancelPendingPayments,
    },
  },
});

mock.module('../../src/handlers/place-order/index.ts', {
  namedExports: {
    buildPlaceOrderChain: () => ({ handle }),
  },
});

let service: OrderService;

before(async () => {
  const { OrderService } = await import('../../src/services/order.service.ts');
  service = new OrderService();
});

const assertAppError = (statusCode: number, message: string) => (error: unknown) => {
  assert.ok(error instanceof AppError);
  assert.equal(error.statusCode, statusCode);
  assert.equal(error.message, message);
  return true;
};

const order = (overrides: Record<string, unknown> = {}) => ({
  orderId: 5,
  customerId: 4,
  restaurantId: 7,
  status: OrderStatus.PENDING,
  confirmedAt: null,
  orderItems: [],
  ...overrides,
});

describe('OrderService cancel and status', () => {
  beforeEach(() => {
    getOrderByIdAndCustomerId.mock.resetCalls();
    findByIdAndRestaurantId.mock.resetCalls();
    markCanceledById.mock.resetCalls();
    updateStatusById.mock.resetCalls();
    insertTrackingOrder.mock.resetCalls();
    insertOrder.mock.resetCalls();
    insertPayment.mock.resetCalls();
    markCanceledById.mock.mockImplementation(async () => true);
    updateStatusById.mock.mockImplementation(async () => true);
    cancelPendingPayments.mock.resetCalls();
    runInTransaction.mock.resetCalls();
    runInTransaction.mock.mockImplementation(async (work: (manager: unknown) => Promise<unknown>) =>
      work({}),
    );
  });

  it('lets a customer cancel a pending order and cancels pending payments once', async () => {
    getOrderByIdAndCustomerId.mock.mockImplementation(async () => order());

    const result = await service.cancelByCustomer(4, 5, 'changed mind');

    assert.equal(result.status, OrderStatus.CANCELED);
    assert.equal(markCanceledById.mock.calls[0].arguments[0], 5);
    assert.equal(markCanceledById.mock.calls[0].arguments[1], OrderStatus.PENDING);
    assert.equal(cancelPendingPayments.mock.calls.length, 1);
    assert.equal(insertTrackingOrder.mock.calls.length, 1);
  });

  it('blocks a customer from canceling a confirmed order', async () => {
    getOrderByIdAndCustomerId.mock.mockImplementation(async () =>
      order({ status: OrderStatus.CONFIRMED }),
    );

    await assert.rejects(
      () => service.cancelByCustomer(4, 5),
      assertAppError(409, ORDER_ERRORS.NOT_CANCELABLE),
    );
    assert.equal(markCanceledById.mock.calls.length, 0);
  });

  it('lets a restaurant cancel a confirmed order it owns', async () => {
    findByIdAndRestaurantId.mock.mockImplementation(async () =>
      order({ status: OrderStatus.CONFIRMED }),
    );

    const result = await service.cancelByRestaurant(7, 5);

    assert.equal(result.status, OrderStatus.CANCELED);
    assert.deepEqual(findByIdAndRestaurantId.mock.calls[0].arguments, [5, 7]);
  });

  it('returns 404 when the restaurant order does not exist', async () => {
    findByIdAndRestaurantId.mock.mockImplementation(async () => null);

    await assert.rejects(
      () => service.cancelByRestaurant(7, 5),
      assertAppError(404, ORDER_ERRORS.NOT_FOUND),
    );
  });

  it('moves a restaurant order from confirmed to preparing by order id', async () => {
    findByIdAndRestaurantId.mock.mockImplementation(async () =>
      order({ status: OrderStatus.CONFIRMED }),
    );

    const result = await service.updateRestaurantOrderStatus(7, 5, OrderStatus.PREPARING);

    assert.equal(result.status, OrderStatus.PREPARING);
    assert.deepEqual(updateStatusById.mock.calls[0].arguments[0], 5);
    assert.deepEqual(updateStatusById.mock.calls[0].arguments[1], OrderStatus.CONFIRMED);
    assert.deepEqual(updateStatusById.mock.calls[0].arguments[2], {
      status: OrderStatus.PREPARING,
      confirmedAt: undefined,
    });
  });

  it('rejects a status transition the restaurant cannot make', async () => {
    findByIdAndRestaurantId.mock.mockImplementation(async () => order());

    await assert.rejects(
      () => service.updateRestaurantOrderStatus(7, 5, OrderStatus.DELIVERED),
      assertAppError(409, ORDER_ERRORS.INVALID_STATUS_TRANSITION),
    );
  });

  it('leaves the order alone when the restaurant confirms it before the cancel lands', async () => {
    getOrderByIdAndCustomerId.mock.mockImplementation(async () => order());
    markCanceledById.mock.mockImplementation(async () => false);

    await assert.rejects(
      () => service.cancelByCustomer(4, 5),
      assertAppError(409, ORDER_ERRORS.NOT_CANCELABLE),
    );
    assert.equal(insertTrackingOrder.mock.calls.length, 0);
    assert.equal(cancelPendingPayments.mock.calls.length, 0);
  });

  it('does not confirm an order the customer has just canceled', async () => {
    findByIdAndRestaurantId.mock.mockImplementation(async () => order());
    updateStatusById.mock.mockImplementation(async () => false);

    await assert.rejects(
      () => service.updateRestaurantOrderStatus(7, 5, OrderStatus.CONFIRMED),
      assertAppError(409, ORDER_ERRORS.INVALID_STATUS_TRANSITION),
    );
    assert.equal(insertTrackingOrder.mock.calls.length, 0);
  });
});

describe('OrderService placeOrder', () => {
  const input = { addressId: 3, paymentMethodId: 1 };
  const line = {
    itemId: 10,
    restaurantId: 7,
    name: 'Burger',
    unitPrice: 10,
    quantity: 2,
    totalPrice: 20,
    isAvailable: true,
  };

  beforeEach(() => {
    lockCart.mock.resetCalls();
    refreshChangedPrices.mock.mockImplementation(async () => false);
    getCartWithItemsByCustomerId.mock.mockImplementation(async () => ({ items: [{ ...line }] }));
    clearCartLines.mock.resetCalls();
    insertOrder.mock.resetCalls();
    insertPayment.mock.resetCalls();
    insertOrder.mock.mockImplementation(async () => order());
    handle.mock.mockImplementation(async () => ({
      customerId: 4,
      input,
      restaurantId: 7,
      address: { addressId: 3 },
      items: [line],
      orderItems: [],
      serviceFees: '0.00',
      totalAmount: '20.00',
    }));
  });

  it('locks the cart, then empties it and places the order', async () => {
    const steps: string[] = [];
    lockCart.mock.mockImplementation(async () => {
      steps.push('lock');
      return { cartId: 1 };
    });
    refreshChangedPrices.mock.mockImplementation(async () => {
      steps.push('compare prices');
      return false;
    });
    clearCartLines.mock.mockImplementation(async () => {
      steps.push('clear');
    });

    const result = await service.placeOrder(4, input);

    assert.equal(result.order.orderId, 5);
    assert.deepEqual(steps, ['lock', 'compare prices', 'clear']);
    assert.equal(insertOrder.mock.calls.length, 1);
    assert.equal(insertPayment.mock.calls.length, 1);
  });

  it('answers 409, charges nothing and keeps the cart when a price changed', async () => {
    let committed = false;
    refreshChangedPrices.mock.mockImplementation(async () => true);
    runInTransaction.mock.mockImplementation(async (work: (manager: unknown) => Promise<unknown>) => {
      const result = await work({});
      committed = true;
      return result;
    });

    await assert.rejects(
      () => service.placeOrder(4, input),
      assertAppError(409, ORDER_ERRORS.PRICE_CHANGED),
    );
    assert.equal(committed, true, 'the new prices must be committed, not rolled back');
    assert.equal(clearCartLines.mock.calls.length, 0);
    assert.equal(insertOrder.mock.calls.length, 0);
    assert.equal(insertPayment.mock.calls.length, 0);
  });

  it('answers 400, writes nothing and keeps the cart when the total is over 99,999,999.99', async () => {
    const placeWithTotal = (totalAmount: string) => {
      handle.mock.mockImplementation(async () => ({
        customerId: 4,
        input,
        restaurantId: 7,
        address: { addressId: 3 },
        items: [line],
        orderItems: [],
        serviceFees: '0.00',
        totalAmount,
      }));
      return service.placeOrder(4, input);
    };

    await assert.rejects(
      () => placeWithTotal('100000000.00'),
      assertAppError(400, ORDER_ERRORS.TOTAL_TOO_LARGE),
    );
    assert.equal(clearCartLines.mock.calls.length, 0);
    assert.equal(insertOrder.mock.calls.length, 0);

    await placeWithTotal('99999999.99');
    assert.equal(insertOrder.mock.calls.length, 1);
  });

  it('writes no second order when the cart was already ordered', async () => {
    getCartWithItemsByCustomerId.mock.mockImplementation(async () => null);

    await assert.rejects(
      () => service.placeOrder(4, input),
      assertAppError(409, ORDER_ERRORS.CART_CHANGED),
    );
    assert.equal(insertOrder.mock.calls.length, 0);
    assert.equal(insertPayment.mock.calls.length, 0);
  });

  for (const [change, current] of [
    ['quantity', [{ ...line, quantity: 3 }]],
    ['price', [{ ...line, unitPrice: 12 }]],
    ['availability', [{ ...line, isAvailable: false }]],
    ['set of lines', [line, { ...line, itemId: 11 }]],
  ] as const) {
    it(`writes nothing when the ${change} changed after the cart was checked`, async () => {
      getCartWithItemsByCustomerId.mock.mockImplementation(async () => ({ items: current }));

      await assert.rejects(
        () => service.placeOrder(4, input),
        assertAppError(409, ORDER_ERRORS.CART_CHANGED),
      );
      assert.equal(clearCartLines.mock.calls.length, 0);
      assert.equal(insertOrder.mock.calls.length, 0);
    });
  }
});
