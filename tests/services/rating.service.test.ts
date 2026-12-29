import assert from 'node:assert/strict';
import { before, beforeEach, describe, it, mock } from 'node:test';
import { OrderStatus } from '../../src/enums';
import { AppError, RATING_ERRORS } from '../../src/errors';
import type { RatingService } from '../../src/services/rating.service';
import { mockFn } from '../helpers/mock-fn';

const getOrderDetails = mockFn();
const findByOrderAndCustomer = mockFn();
const create = mockFn();
const getAverageForRestaurant = mockFn();
const runInTransaction = mockFn();
const lockRestaurant = mockFn();
const setAverageRating = mockFn();

const manager = { name: 'tx-manager' };

mock.module('../../src/services/order.service.ts', {
  namedExports: {
    orderService: {
      getOrderDetails,
    },
  },
});

mock.module('../../src/repositories/rating.repository.ts', {
  namedExports: {
    ratingRepository: {
      findByOrderAndCustomer,
      create,
      getAverageForRestaurant,
      runInTransaction,
    },
  },
});

mock.module('../../src/services/restaurant/restaurant.service.ts', {
  namedExports: {
    restaurantService: {
      lockRestaurant,
      setAverageRating,
    },
  },
});

let service: RatingService;

before(async () => {
  const { RatingService } = await import('../../src/services/rating.service.ts');
  service = new RatingService();
});

describe('RatingService rateDeliveredOrder', () => {
  let steps: string[];

  const step = (name: string, result?: unknown) => async () => {
    steps.push(name);
    return result;
  };

  beforeEach(() => {
    steps = [];
    for (const fn of [
      getOrderDetails,
      findByOrderAndCustomer,
      create,
      getAverageForRestaurant,
      runInTransaction,
      lockRestaurant,
      setAverageRating,
    ]) {
      fn.mock.resetCalls();
    }
    getOrderDetails.mock.mockImplementation(async () => ({
      orderId: 5,
      restaurantId: 7,
      status: OrderStatus.DELIVERED,
    }));
    runInTransaction.mock.mockImplementation(async (work: (tx: unknown) => Promise<unknown>) => {
      steps.push('begin');
      const result = await work(manager);
      steps.push('commit');
      return result;
    });
    lockRestaurant.mock.mockImplementation(step('lock restaurant'));
    findByOrderAndCustomer.mock.mockImplementation(step('look for a rating', null));
    create.mock.mockImplementation(
      step('insert rating', {
        ratingId: 1,
        orderId: 5,
        restaurantId: 7,
        rating: 5,
        comment: 'Nice',
        createdAt: new Date('2026-10-07T12:00:00.000Z'),
      }),
    );
    getAverageForRestaurant.mock.mockImplementation(step('average', '4.67'));
    setAverageRating.mock.mockImplementation(step('update restaurant'));
  });

  it('locks the restaurant, saves the rating, then stores the new average, all in one transaction', async () => {
    await service.rateDeliveredOrder(4, 9, { orderId: 5, rating: 5, comment: 'Nice' });

    assert.deepEqual(steps, [
      'begin',
      'lock restaurant',
      'look for a rating',
      'insert rating',
      'average',
      'update restaurant',
      'commit',
    ]);
    assert.deepEqual(lockRestaurant.mock.calls[0].arguments, [7, manager]);
    assert.equal(create.mock.calls[0].arguments[1], manager);
    assert.deepEqual(getAverageForRestaurant.mock.calls[0].arguments, [7, manager]);
    assert.deepEqual(setAverageRating.mock.calls[0].arguments, [7, '4.67', manager]);
  });

  it('does not commit the rating when the average cannot be saved', async () => {
    setAverageRating.mock.mockImplementation(async () => {
      throw new Error('update failed');
    });

    await assert.rejects(
      () => service.rateDeliveredOrder(4, 9, { orderId: 5, rating: 5 }),
      /update failed/,
    );
    assert.equal(create.mock.calls[0].arguments[1], manager);
    assert.ok(!steps.includes('commit'));
  });

  it('creates one rating for the customer after delivery', async () => {
    const result = await service.rateDeliveredOrder(4, 9, {
      orderId: 5,
      rating: 5,
      comment: 'Nice',
    });

    assert.equal(result.customerId, 4);
    assert.deepEqual(findByOrderAndCustomer.mock.calls[0].arguments, [5, 9, manager]);
    assert.equal(create.mock.calls.length, 1);
  });

  it('rejects a rating before the order is delivered', async () => {
    getOrderDetails.mock.mockImplementation(async () => ({
      orderId: 5,
      status: OrderStatus.PREPARING,
    }));

    await assert.rejects(
      () => service.rateDeliveredOrder(4, 9, { orderId: 5, rating: 5 }),
      (error: unknown) => {
        assert.ok(error instanceof AppError);
        assert.equal(error.statusCode, 409);
        assert.equal(error.message, RATING_ERRORS.ORDER_NOT_DELIVERED);
        return true;
      },
    );
    assert.deepEqual(steps, []);
  });

  it('rejects a second rating from the same customer', async () => {
    findByOrderAndCustomer.mock.mockImplementation(async () => ({ ratingId: 1 }));

    await assert.rejects(
      () => service.rateDeliveredOrder(4, 9, { orderId: 5, rating: 4 }),
      (error: unknown) => {
        assert.ok(error instanceof AppError);
        assert.equal(error.message, RATING_ERRORS.ALREADY_RATED);
        return true;
      },
    );
    assert.equal(create.mock.calls.length, 0);
    assert.equal(setAverageRating.mock.calls.length, 0);
  });
});
