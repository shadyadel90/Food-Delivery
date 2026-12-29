import assert from 'node:assert/strict';
import { before, beforeEach, describe, it, mock } from 'node:test';
import { RestaurantStatus } from '../../src/enums';
import { AppError, RESTAURANT_ERRORS } from '../../src/errors';
import type { RestaurantService } from '../../src/services/restaurant/restaurant.service';
import { mockFn } from '../helpers/mock-fn';

const getRestaurantMenu = mockFn();
const findById = mockFn();
const getActiveRestaurantById = mockFn();
const runInTransaction = mockFn();
const insertRestaurant = mockFn();
const updateRestaurant = mockFn();
const setActive = mockFn();
const setStatus = mockFn();
const findActiveRestaurantsWithEnabledMenu = mockFn();
const findActiveRestaurantWithEnabledMenu = mockFn();
const getTopRatedRestaurants = mockFn();

const checkPhoneAndEmailAreAvailable = mockFn();
const createUserWithTypeRestaurantAdmin = mockFn();
mock.module('../../src/repositories/restaurant.repository.ts', {
  namedExports: {
    restaurantRepository: {
      getRestaurantMenu,
      findById,
      getActiveRestaurantById,
      runInTransaction,
      insertRestaurant,
      updateRestaurant,
      setActive,
      setStatus,
      findActiveRestaurantsWithEnabledMenu,
      findActiveRestaurantWithEnabledMenu,
      getTopRatedRestaurants,
    },
  },
});

mock.module('../../src/services/user.service.ts', {
  namedExports: {
    userService: {
      checkPhoneAndEmailAreAvailable,
      createUserWithTypeRestaurantAdmin,
    },
  },
});

let service: RestaurantService;

const manager = { name: 'tx-manager' };

const registerInput = {
  owner: {
    fullName: 'Sara Owner',
    phoneNumber: '+970599111111',
    password: 'password',
    email: 'owner@restaurant.local',
  },
  restaurant: {
    name: 'Falafel King',
    email: 'hello@falafel.local',
    phone: '+970599111112',
    logoUrl: 'https://cdn.example.com/logo.png',
    bannerUrl: 'https://cdn.example.com/banner.png',
    latitude: 31.9539,
    longitude: 35.2347,
  },
};

const persistedRestaurant = {
  restaurantId: 7,
  userId: 42,
  name: 'Falafel King',
  email: 'hello@falafel.local',
  phone: '+970599111112',
  logoUrl: 'https://cdn.example.com/logo.png',
  bannerUrl: 'https://cdn.example.com/banner.png',
  geoLocation: { type: 'Point', coordinates: [35.2347, 31.9539] },
  status: RestaurantStatus.CLOSED,
  isActive: true,
  averageRating: null,
  createdAt: new Date('2026-10-27T10:00:00.000Z'),
};

before(async () => {
  const { RestaurantService } = await import('../../src/services/restaurant/restaurant.service.ts');
  service = new RestaurantService();
});

beforeEach(() => {
  getRestaurantMenu.mock.resetCalls();
  findById.mock.resetCalls();
  getActiveRestaurantById.mock.resetCalls();
  runInTransaction.mock.resetCalls();
  insertRestaurant.mock.resetCalls();
  updateRestaurant.mock.resetCalls();
  setActive.mock.resetCalls();
  setStatus.mock.resetCalls();
  findActiveRestaurantsWithEnabledMenu.mock.resetCalls();
  findActiveRestaurantWithEnabledMenu.mock.resetCalls();
  getTopRatedRestaurants.mock.resetCalls();
  checkPhoneAndEmailAreAvailable.mock.resetCalls();
  createUserWithTypeRestaurantAdmin.mock.resetCalls();
});

describe('RestaurantService registerRestaurant', () => {
  it('creates the owner and the restaurant in one transaction', async () => {
    checkPhoneAndEmailAreAvailable.mock.mockImplementation(async () => undefined);
    runInTransaction.mock.mockImplementation(async (work: (m: unknown) => Promise<unknown>) =>
      work(manager),
    );
    createUserWithTypeRestaurantAdmin.mock.mockImplementation(async () => ({ userId: 42 }));
    insertRestaurant.mock.mockImplementation(async () => persistedRestaurant);

    const result = await service.registerRestaurant(registerInput);

    assert.deepEqual(checkPhoneAndEmailAreAvailable.mock.calls[0].arguments, [
      registerInput.owner.phoneNumber,
      registerInput.owner.email,
    ]);
    assert.equal(runInTransaction.mock.calls.length, 1);
    assert.deepEqual(createUserWithTypeRestaurantAdmin.mock.calls[0].arguments, [
      registerInput.owner,
      manager,
    ]);

    const inserted = insertRestaurant.mock.calls[0].arguments[0] as Record<string, unknown>;
    assert.equal(inserted.userId, 42);
    assert.equal(inserted.status, RestaurantStatus.CLOSED);
    assert.equal(inserted.isActive, true);
    assert.deepEqual(inserted.coordinates, [35.2347, 31.9539]);
    assert.equal(insertRestaurant.mock.calls[0].arguments[1], manager);

    assert.equal(result, persistedRestaurant);
  });

  it('rejects registration when the owner phone is already taken', async () => {
    checkPhoneAndEmailAreAvailable.mock.mockImplementation(async () => {
      throw AppError.conflict('Phone number is already registered');
    });

    await assert.rejects(
      () => service.registerRestaurant(registerInput),
      (error: unknown) => {
        assert.ok(error instanceof AppError);
        assert.equal(error.statusCode, 409);
        return true;
      },
    );

    assert.equal(runInTransaction.mock.calls.length, 0);
    assert.equal(createUserWithTypeRestaurantAdmin.mock.calls.length, 0);
    assert.equal(insertRestaurant.mock.calls.length, 0);
  });
});

describe('RestaurantService getUserOwnedRestaurant', () => {
  it('returns the profile of a restaurant the admin owns', async () => {
    findById.mock.mockImplementation(async () => persistedRestaurant);
    const sut = service;

    const result = await sut.getUserOwnedRestaurant(7, 42);

    assert.equal(findById.mock.calls[0].arguments[0], 7);
    assert.equal(result, persistedRestaurant);
  });

  it('rejects a caller that does not own the restaurant', async () => {
    findById.mock.mockImplementation(async () => persistedRestaurant);
    const sut = service;

    await assert.rejects(
      () => sut.getUserOwnedRestaurant(7, 99),
      (error: unknown) => {
        assert.ok(error instanceof AppError);
        assert.equal(error.statusCode, 403);
        assert.equal(error.message, RESTAURANT_ERRORS.NOT_OWNER);
        return true;
      },
    );
  });

  it('returns not found when the restaurant does not exist', async () => {
    findById.mock.mockImplementation(async () => null);
    const sut = service;

    await assert.rejects(
      () => sut.getUserOwnedRestaurant(999, 42),
      (error: unknown) => {
        assert.ok(error instanceof AppError);
        assert.equal(error.statusCode, 404);
        assert.equal(error.message, RESTAURANT_ERRORS.NOT_FOUND);
        return true;
      },
    );
  });
});

describe('RestaurantService updateRestaurant', () => {
  it('writes only the name that was sent', async () => {
    findById.mock.mockImplementation(async () => persistedRestaurant);
    updateRestaurant.mock.mockImplementation(async () => ({
      ...persistedRestaurant,
      name: 'New Name',
    }));
    const sut = service;

    const result = await sut.updateRestaurant(7, 42, { name: 'New Name' });

    assert.equal(findById.mock.calls[0].arguments[0], 7);
    assert.equal(updateRestaurant.mock.calls[0].arguments[0], persistedRestaurant);
    assert.deepEqual(updateRestaurant.mock.calls[0].arguments[1], { name: 'New Name' });
    assert.equal(result.name, 'New Name');
    assert.equal(result.status, RestaurantStatus.CLOSED);
    assert.equal(result.isActive, true);
  });

  it('stores longitude before latitude when the location changes', async () => {
    findById.mock.mockImplementation(async () => persistedRestaurant);
    updateRestaurant.mock.mockImplementation(async () => persistedRestaurant);
    const sut = service;

    await sut.updateRestaurant(7, 42, { latitude: 32.1, longitude: 35.9 });

    assert.deepEqual(updateRestaurant.mock.calls[0].arguments[1], {
      coordinates: [35.9, 32.1],
    });
  });

  it('rejects an update that sends no fields', async () => {
    const sut = service;

    await assert.rejects(
      () => sut.updateRestaurant(7, 42, {}),
      (error: unknown) => {
        assert.ok(error instanceof AppError);
        assert.equal(error.statusCode, 400);
        assert.equal(error.message, RESTAURANT_ERRORS.EMPTY_UPDATE);
        return true;
      },
    );

    assert.equal(findById.mock.calls.length, 0);
    assert.equal(updateRestaurant.mock.calls.length, 0);
  });

  it('rejects a latitude sent without a longitude', async () => {
    const sut = service;

    await assert.rejects(
      () => sut.updateRestaurant(7, 42, { latitude: 31.9 }),
      (error: unknown) => {
        assert.ok(error instanceof AppError);
        assert.equal(error.statusCode, 400);
        assert.equal(error.message, RESTAURANT_ERRORS.INVALID_COORDINATES);
        return true;
      },
    );

    assert.equal(updateRestaurant.mock.calls.length, 0);
  });

  it('rejects a caller that does not own the restaurant', async () => {
    findById.mock.mockImplementation(async () => persistedRestaurant);
    const sut = service;

    await assert.rejects(
      () => sut.updateRestaurant(7, 99, { name: 'New Name' }),
      (error: unknown) => {
        assert.ok(error instanceof AppError);
        assert.equal(error.statusCode, 403);
        assert.equal(error.message, RESTAURANT_ERRORS.NOT_OWNER);
        return true;
      },
    );

    assert.equal(updateRestaurant.mock.calls.length, 0);
  });

  it('returns not found when the restaurant does not exist', async () => {
    findById.mock.mockImplementation(async () => null);
    const sut = service;

    await assert.rejects(
      () => sut.updateRestaurant(999, 42, { name: 'New Name' }),
      (error: unknown) => {
        assert.ok(error instanceof AppError);
        assert.equal(error.statusCode, 404);
        assert.equal(error.message, RESTAURANT_ERRORS.NOT_FOUND);
        return true;
      },
    );

    assert.equal(updateRestaurant.mock.calls.length, 0);
  });
});

describe('RestaurantService enableRestaurant', () => {
  it('turns an inactive restaurant on and leaves its status unchanged', async () => {
    const inactive = { ...persistedRestaurant, isActive: false };
    findById.mock.mockImplementation(async () => inactive);
    setActive.mock.mockImplementation(async () => ({ ...inactive, isActive: true }));
    const sut = service;

    const result = await sut.enableRestaurant(7, 42);

    assert.equal(setActive.mock.calls[0].arguments[0], inactive);
    assert.equal(setActive.mock.calls[0].arguments[1], true);
    assert.equal(result.isActive, true);
    assert.equal(result.status, RestaurantStatus.CLOSED);
  });

  it('leaves an already active restaurant unchanged', async () => {
    findById.mock.mockImplementation(async () => persistedRestaurant);
    const sut = service;

    const result = await sut.enableRestaurant(7, 42);

    assert.equal(result, persistedRestaurant);
    assert.equal(setActive.mock.calls.length, 0);
  });

  it('rejects a caller that does not own the restaurant', async () => {
    findById.mock.mockImplementation(async () => persistedRestaurant);
    const sut = service;

    await assert.rejects(
      () => sut.enableRestaurant(7, 99),
      (error: unknown) => {
        assert.ok(error instanceof AppError);
        assert.equal(error.statusCode, 403);
        assert.equal(error.message, RESTAURANT_ERRORS.NOT_OWNER);
        return true;
      },
    );

    assert.equal(setActive.mock.calls.length, 0);
  });

  it('returns not found when the restaurant does not exist', async () => {
    findById.mock.mockImplementation(async () => null);
    const sut = service;

    await assert.rejects(
      () => sut.enableRestaurant(999, 42),
      (error: unknown) => {
        assert.ok(error instanceof AppError);
        assert.equal(error.statusCode, 404);
        assert.equal(error.message, RESTAURANT_ERRORS.NOT_FOUND);
        return true;
      },
    );

    assert.equal(setActive.mock.calls.length, 0);
  });
});

describe('RestaurantService disableRestaurant', () => {
  it('turns an active restaurant off and leaves its status unchanged', async () => {
    findById.mock.mockImplementation(async () => persistedRestaurant);
    setActive.mock.mockImplementation(async () => ({ ...persistedRestaurant, isActive: false }));
    const sut = service;

    const result = await sut.disableRestaurant(7, 42);

    assert.equal(setActive.mock.calls[0].arguments[0], persistedRestaurant);
    assert.equal(setActive.mock.calls[0].arguments[1], false);
    assert.equal(result.isActive, false);
    assert.equal(result.status, RestaurantStatus.CLOSED);
  });

  it('leaves an already inactive restaurant unchanged', async () => {
    const inactive = { ...persistedRestaurant, isActive: false };
    findById.mock.mockImplementation(async () => inactive);
    const sut = service;

    const result = await sut.disableRestaurant(7, 42);

    assert.equal(result, inactive);
    assert.equal(setActive.mock.calls.length, 0);
  });

  it('rejects a caller that does not own the restaurant', async () => {
    findById.mock.mockImplementation(async () => persistedRestaurant);
    const sut = service;

    await assert.rejects(
      () => sut.disableRestaurant(7, 99),
      (error: unknown) => {
        assert.ok(error instanceof AppError);
        assert.equal(error.statusCode, 403);
        assert.equal(error.message, RESTAURANT_ERRORS.NOT_OWNER);
        return true;
      },
    );

    assert.equal(setActive.mock.calls.length, 0);
  });

  it('returns not found when the restaurant does not exist', async () => {
    findById.mock.mockImplementation(async () => null);
    const sut = service;

    await assert.rejects(
      () => sut.disableRestaurant(999, 42),
      (error: unknown) => {
        assert.ok(error instanceof AppError);
        assert.equal(error.statusCode, 404);
        assert.equal(error.message, RESTAURANT_ERRORS.NOT_FOUND);
        return true;
      },
    );

    assert.equal(setActive.mock.calls.length, 0);
  });
});

describe('RestaurantService updateRestaurantStatus', () => {
  it('opens a closed restaurant and leaves isActive unchanged', async () => {
    const inactive = { ...persistedRestaurant, isActive: false };
    findById.mock.mockImplementation(async () => inactive);
    setStatus.mock.mockImplementation(async () => ({ ...inactive, status: RestaurantStatus.OPEN }));

    const result = await service.updateRestaurantStatus(7, 42, RestaurantStatus.OPEN);

    assert.deepEqual(setStatus.mock.calls[0].arguments, [inactive, RestaurantStatus.OPEN]);
    assert.equal(result.status, RestaurantStatus.OPEN);
    assert.equal(result.isActive, false);
    assert.equal(setActive.mock.calls.length, 0);
  });

  it('does not write when the status is already set', async () => {
    findById.mock.mockImplementation(async () => persistedRestaurant);

    const result = await service.updateRestaurantStatus(7, 42, RestaurantStatus.CLOSED);

    assert.equal(result, persistedRestaurant);
    assert.equal(setStatus.mock.calls.length, 0);
  });

  it('rejects a caller that does not own the restaurant', async () => {
    findById.mock.mockImplementation(async () => persistedRestaurant);

    await assert.rejects(
      () => service.updateRestaurantStatus(7, 99, RestaurantStatus.OPEN),
      (error: unknown) => {
        assert.ok(error instanceof AppError);
        assert.equal(error.statusCode, 403);
        assert.equal(error.message, RESTAURANT_ERRORS.NOT_OWNER);
        return true;
      },
    );
    assert.equal(setStatus.mock.calls.length, 0);
  });

  it('returns not found when the restaurant does not exist', async () => {
    findById.mock.mockImplementation(async () => null);

    await assert.rejects(
      () => service.updateRestaurantStatus(999, 42, RestaurantStatus.OPEN),
      (error: unknown) => {
        assert.ok(error instanceof AppError);
        assert.equal(error.statusCode, 404);
        assert.equal(error.message, RESTAURANT_ERRORS.NOT_FOUND);
        return true;
      },
    );
    assert.equal(setStatus.mock.calls.length, 0);
  });
});

describe('RestaurantService findActiveRestaurantsWithEnabledMenu', () => {
  it('asks the restaurant repository for the matching page', async () => {
    const page = { rows: [{ restaurantId: 7, name: 'Falafel King' }], total: 1 };
    findActiveRestaurantsWithEnabledMenu.mock.mockImplementation(async () => page);
    const sut = service;

    const result = await sut.findActiveRestaurantsWithEnabledMenu({ name: 'fala', skip: 15, take: 15 });

    assert.deepEqual(findActiveRestaurantsWithEnabledMenu.mock.calls[0].arguments[0], {
      name: 'fala',
      skip: 15,
      take: 15,
    });
    assert.equal(result, page);
  });
});

describe('RestaurantService getTopRatedRestaurants', () => {
  it('asks the restaurant repository for the rated page', async () => {
    const page = { rows: [{ restaurantId: 7, averageRating: '4.50' }], total: 1 };
    getTopRatedRestaurants.mock.mockImplementation(async () => page);
    const sut = service;

    const result = await sut.getTopRatedRestaurants({ skip: 15, take: 15 });

    assert.deepEqual(getTopRatedRestaurants.mock.calls[0].arguments[0], { skip: 15, take: 15 });
    assert.equal(result, page);
  });
});

describe('RestaurantService getEnabledMenuOfActiveRestaurant', () => {
  it('returns the enabled menu loaded with the active restaurant', async () => {
    const menu = { menuId: 4, restaurantId: 7, isActive: true };
    findActiveRestaurantWithEnabledMenu.mock.mockImplementation(async () => ({
      restaurantId: 7,
      isActive: true,
      menus: [menu],
    }));
    const sut = service;

    const result = await sut.getEnabledMenuOfActiveRestaurant(7);

    assert.equal(findActiveRestaurantWithEnabledMenu.mock.calls[0].arguments[0], 7);
    assert.equal(result, menu);
  });

  it('returns not found when the restaurant is missing or inactive', async () => {
    findActiveRestaurantWithEnabledMenu.mock.mockImplementation(async () => null);
    const sut = service;

    await assert.rejects(
      () => sut.getEnabledMenuOfActiveRestaurant(7),
      (error: unknown) => {
        assert.ok(error instanceof AppError);
        assert.equal(error.statusCode, 404);
        assert.equal(error.message, RESTAURANT_ERRORS.NOT_FOUND);
        return true;
      },
    );
  });

  it('returns menu not found when the active restaurant has no enabled menu', async () => {
    findActiveRestaurantWithEnabledMenu.mock.mockImplementation(async () => ({
      restaurantId: 7,
      isActive: true,
      menus: [],
    }));
    const sut = service;

    await assert.rejects(
      () => sut.getEnabledMenuOfActiveRestaurant(7),
      (error: unknown) => {
        assert.ok(error instanceof AppError);
        assert.equal(error.statusCode, 404);
        assert.equal(error.message, RESTAURANT_ERRORS.MENU_NOT_FOUND);
        return true;
      },
    );
  });
});
