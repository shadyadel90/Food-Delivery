import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, describe, it, mock } from 'node:test';
import type { Application } from 'express';
import { env } from '../../src/config/env';
import { RestaurantStatus, RoleName } from '../../src/enums';
import { AppError, AUTH_ERRORS, RESTAURANT_ERRORS } from '../../src/errors';
import { signAccessToken } from '../../src/shared/jwt';
import { mockFn } from '../helpers/mock-fn';

const registerRestaurant = mockFn();
const createMenu = mockFn();
const getUserOwnedRestaurant = mockFn();
const updateRestaurant = mockFn();
const enableRestaurant = mockFn();
const disableRestaurant = mockFn();
const updateRestaurantStatus = mockFn();
const getRestaurantMenus = mockFn();
const enableRestaurantMenu = mockFn();
const disableRestaurantMenu = mockFn();
const getOwnedRestaurantMenu = mockFn();
const getMenuCategories = mockFn();
const updateMenuCategory = mockFn();
const deleteMenuCategory = mockFn();
const createMenuCategory = mockFn();
const addMenuItem = mockFn();
const editMenuItem = mockFn();
const removeMenuItem = mockFn();
const enableMenuItem = mockFn();
const disableMenuItem = mockFn();
const login = mockFn();
const refresh = mockFn();
const logout = mockFn();
const getRestaurantAdminByUserId = mockFn();

const restaurantAuthService = {
  login,
  refresh,
  logout,
  getRestaurantAdminByUserId,
};

mock.module('../../src/services/index.ts', {
  namedExports: {
    restaurantService: {
      registerRestaurant,
      getUserOwnedRestaurant,
      updateRestaurant,
      enableRestaurant,
      disableRestaurant,
      updateRestaurantStatus,
    },
    restaurantMenuService: {
      createRestaurantMenu: createMenu,
      getRestaurantMenus,
      enableOwnedMenu: enableRestaurantMenu,
      disableOwnedMenu: disableRestaurantMenu,
      getOwnedRestaurantMenu,
    },
    restaurantCategoryService: {
      getOwnedMenuCategories: getMenuCategories,
      updateMenuCategory,
      deleteMenuCategory,
      createMenuCategory,
    },
    restaurantMenuItemService: {
      addOwnedMenuItem: addMenuItem,
      editOwnedMenuItem: editMenuItem,
      removeOwnedMenuItem: removeMenuItem,
      enableOwnedMenuItem: enableMenuItem,
      disableOwnedMenuItem: disableMenuItem,
    },
    restaurantOrderService: {
      listOrders: mockFn(),
      cancelOrder: mockFn(),
      updateOrderStatus: mockFn(),
    },
    restaurantAuthService,
  },
});

mock.module('../../src/services/restaurant-auth.service.ts', {
  namedExports: {
    restaurantAuthService,
  },
});

let server: Server;
let baseUrl: string;

const OWNER_USER_ID = 9;
const ownerToken = () => signAccessToken({ userId: OWNER_USER_ID, role: RoleName.RESTAURANT_ADMIN });
const customerToken = () => signAccessToken({ userId: 4, role: RoleName.CUSTOMER });

const send = async (
  method: string,
  path: string,
  body?: unknown,
  accessToken?: string,
) => {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  return { statusCode: response.status, body: await response.json() };
};

const post = (path: string, body?: unknown, accessToken?: string) =>
  send('POST', path, body, accessToken);

const get = (path: string, accessToken?: string) => send('GET', path, undefined, accessToken);

const patch = (path: string, body?: unknown, accessToken?: string) =>
  send('PATCH', path, body, accessToken);

const remove = (path: string, accessToken?: string) => send('DELETE', path, undefined, accessToken);

const registerPayload = () => ({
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
});

const registeredRestaurant = () => ({
  restaurantId: 7,
  name: 'Falafel King',
  email: 'hello@falafel.local',
  phone: '+970599111112',
  logoUrl: 'https://cdn.example.com/logo.png',
  bannerUrl: 'https://cdn.example.com/banner.png',
  geoLocation: { type: 'Point' as const, coordinates: [35.2347, 31.9539] as [number, number] },
  status: RestaurantStatus.CLOSED,
  isActive: true,
  averageRating: null,
  createdAt: new Date('2026-10-27T10:00:00.000Z'),
});

const restaurantBody = () => ({
  restaurantId: 7,
  name: 'Falafel King',
  email: 'hello@falafel.local',
  phone: '+970599111112',
  logoUrl: 'https://cdn.example.com/logo.png',
  bannerUrl: 'https://cdn.example.com/banner.png',
  latitude: 31.9539,
  longitude: 35.2347,
  status: RestaurantStatus.CLOSED,
  isActive: true,
  averageRating: null,
  createdAt: '2026-10-27T10:00:00.000Z',
});

const createdMenu = (isActive: boolean) => ({
  menuId: 3,
  restaurantId: 7,
  isActive,
  createdAt: new Date('2026-10-27T10:00:00.000Z'),
});

const authSession = () => ({
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
  tokenType: 'Bearer',
  expiresIn: 900,
  restaurantId: 7,
});

const resetAllMocks = () => {
  for (const fn of [
    registerRestaurant,
    createMenu,
    getUserOwnedRestaurant,
    updateRestaurant,
    enableRestaurant,
    disableRestaurant,
    updateRestaurantStatus,
    getRestaurantMenus,
    enableRestaurantMenu,
    disableRestaurantMenu,
    getOwnedRestaurantMenu,
    getMenuCategories,
    updateMenuCategory,
    deleteMenuCategory,
    createMenuCategory,
    addMenuItem,
    editMenuItem,
    removeMenuItem,
    enableMenuItem,
    disableMenuItem,
    login,
    refresh,
    logout,
    getRestaurantAdminByUserId,
  ]) {
    fn.mock.resetCalls();
  }

  getRestaurantAdminByUserId.mock.mockImplementation(async () => ({
    userId: OWNER_USER_ID,
    userType: { name: 'restaurant_user' },
  }));
};

before(async () => {
  const { createApp } = await import('../../src/app.ts');
  const app: Application = createApp();

  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => resolve());
  });

  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}${env.apiPrefix}`;
});

after(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

describe('POST /restaurants (integration)', () => {
  beforeEach(resetAllMocks);

  it('registers a restaurant and forwards trimmed input to the service', async () => {
    registerRestaurant.mock.mockImplementation(async () => registeredRestaurant());

    const response = await post('/restaurants', {
      owner: { ...registerPayload().owner, fullName: '  Sara Owner  ' },
      restaurant: { ...registerPayload().restaurant, name: '  Falafel King  ' },
    });

    assert.equal(response.statusCode, 201);
    assert.deepEqual(response.body, {
      success: true,
      message: 'Restaurant registered',
      data: restaurantBody(),
    });

    const received = registerRestaurant.mock.calls[0].arguments[0] as {
      owner: { fullName: string };
      restaurant: { name: string };
    };
    assert.equal(received.owner.fullName, 'Sara Owner');
    assert.equal(received.restaurant.name, 'Falafel King');
  });

  it('rejects an invalid payload with 400 before reaching the service', async () => {
    const payload = registerPayload();
    const { email: _email, ...ownerWithoutEmail } = payload.owner;

    const response = await post('/restaurants', {
      ...payload,
      owner: { ...ownerWithoutEmail, email: 'not-an-email' },
    });

    assert.equal(response.statusCode, 400);
    assert.deepEqual(response.body, {
      success: false,
      message: AUTH_ERRORS.INVALID_EMAIL,
      details: [AUTH_ERRORS.INVALID_EMAIL],
    });
    assert.equal(registerRestaurant.mock.calls.length, 0);
  });

  it('forwards a phone-taken conflict as 409', async () => {
    registerRestaurant.mock.mockImplementation(async () => {
      throw AppError.conflict(AUTH_ERRORS.PHONE_ALREADY_REGISTERED);
    });

    const response = await post('/restaurants', registerPayload());

    assert.equal(response.statusCode, 409);
    assert.deepEqual(response.body, {
      success: false,
      message: AUTH_ERRORS.PHONE_ALREADY_REGISTERED,
    });
  });
});

describe('POST /restaurants/login (integration)', () => {
  beforeEach(resetAllMocks);

  it('returns 200 with the mapped restaurant admin session', async () => {
    login.mock.mockImplementation(async () => authSession());

    const response = await post('/restaurants/login', {
      phoneNumber: '+970599111111',
      password: 'password',
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(login.mock.calls[0].arguments, [
      { phoneNumber: '+970599111111', password: 'password' },
    ]);
    assert.deepEqual(response.body, {
      success: true,
      message: 'Success',
      data: authSession(),
    });
  });

  it('returns 401 for invalid credentials', async () => {
    login.mock.mockImplementation(async () => {
      throw AppError.unauthorized(AUTH_ERRORS.INVALID_CREDENTIALS);
    });

    const response = await post('/restaurants/login', {
      phoneNumber: '+970599111111',
      password: 'wrong',
    });

    assert.equal(response.statusCode, 401);
    assert.deepEqual(response.body, {
      success: false,
      message: AUTH_ERRORS.INVALID_CREDENTIALS,
    });
  });

  it('rejects an invalid payload with 400 before reaching the service', async () => {
    const response = await post('/restaurants/login', { phoneNumber: '+970599111111' });

    assert.equal(response.statusCode, 400);
    assert.equal(login.mock.calls.length, 0);
  });

  it('returns 200 with a new session from refresh', async () => {
    refresh.mock.mockImplementation(async () => authSession());

    const response = await post('/restaurants/refresh', { refreshToken: 'presented-refresh' });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(refresh.mock.calls[0].arguments, [{ refreshToken: 'presented-refresh' }]);
    assert.equal(response.body.data.restaurantId, 7);
  });

  it('returns 200 when logging out', async () => {
    logout.mock.mockImplementation(async () => undefined);

    const response = await post('/restaurants/logout', { refreshToken: 'presented-refresh' });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.body, {
      success: true,
      message: 'Logged out',
      data: {},
    });
  });
});

describe('GET /restaurants/:restaurantId (integration)', () => {
  beforeEach(resetAllMocks);

  it('returns the restaurant owned by the admin', async () => {
    getUserOwnedRestaurant.mock.mockImplementation(async () => registeredRestaurant());

    const response = await get('/restaurants/7', ownerToken());

    assert.equal(response.statusCode, 200);
    assert.deepEqual(getUserOwnedRestaurant.mock.calls[0].arguments, [7, OWNER_USER_ID]);
    assert.deepEqual(response.body, {
      success: true,
      message: 'Success',
      data: restaurantBody(),
    });
  });

  it('returns 401 without a token', async () => {
    const response = await get('/restaurants/7');

    assert.equal(response.statusCode, 401);
    assert.equal(getUserOwnedRestaurant.mock.calls.length, 0);
  });

  it('returns 400 for a non-numeric restaurant id', async () => {
    const response = await get('/restaurants/abc', ownerToken());

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.message, RESTAURANT_ERRORS.INVALID_ID);
    assert.equal(getUserOwnedRestaurant.mock.calls.length, 0);
  });
});

describe('PATCH /restaurants/:restaurantId (integration)', () => {
  beforeEach(resetAllMocks);

  it('updates only the name sent by the owning admin', async () => {
    updateRestaurant.mock.mockImplementation(async () => ({
      ...registeredRestaurant(),
      name: 'New Name',
    }));

    const response = await patch('/restaurants/7', { name: 'New Name' }, ownerToken());

    assert.equal(response.statusCode, 200);
    assert.deepEqual(updateRestaurant.mock.calls[0].arguments, [7, OWNER_USER_ID, { name: 'New Name' }]);
    assert.deepEqual(response.body, {
      success: true,
      message: 'Restaurant updated',
      data: { ...restaurantBody(), name: 'New Name' },
    });
  });

  it('returns 400 for an empty body', async () => {
    const response = await patch('/restaurants/7', {}, ownerToken());

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.message, RESTAURANT_ERRORS.EMPTY_UPDATE);
    assert.equal(updateRestaurant.mock.calls.length, 0);
  });

  it('returns 400 when latitude is sent without longitude', async () => {
    const response = await patch('/restaurants/7', { latitude: 31.9 }, ownerToken());

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.message, RESTAURANT_ERRORS.INVALID_COORDINATES);
    assert.equal(updateRestaurant.mock.calls.length, 0);
  });

  it('returns 401 without a token', async () => {
    const response = await patch('/restaurants/7', { name: 'New Name' });

    assert.equal(response.statusCode, 401);
    assert.equal(updateRestaurant.mock.calls.length, 0);
  });
});

describe('POST /restaurants/:restaurantId/enable (integration)', () => {
  beforeEach(resetAllMocks);

  it('turns the owned restaurant on', async () => {
    enableRestaurant.mock.mockImplementation(async () => registeredRestaurant());

    const response = await post('/restaurants/7/enable', undefined, ownerToken());

    assert.equal(response.statusCode, 200);
    assert.deepEqual(enableRestaurant.mock.calls[0].arguments, [7, OWNER_USER_ID]);
    assert.deepEqual(response.body, {
      success: true,
      message: 'Restaurant enabled',
      data: restaurantBody(),
    });
  });

  it('returns 401 without a token', async () => {
    const response = await post('/restaurants/7/enable');

    assert.equal(response.statusCode, 401);
    assert.equal(enableRestaurant.mock.calls.length, 0);
  });

  it('returns 400 for a non-numeric restaurant id', async () => {
    const response = await post('/restaurants/abc/enable', undefined, ownerToken());

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.message, RESTAURANT_ERRORS.INVALID_ID);
    assert.equal(enableRestaurant.mock.calls.length, 0);
  });
});

describe('POST /restaurants/:restaurantId/disable (integration)', () => {
  beforeEach(resetAllMocks);

  it('turns the owned restaurant off', async () => {
    disableRestaurant.mock.mockImplementation(async () => ({
      ...registeredRestaurant(),
      isActive: false,
    }));

    const response = await post('/restaurants/7/disable', undefined, ownerToken());

    assert.equal(response.statusCode, 200);
    assert.deepEqual(disableRestaurant.mock.calls[0].arguments, [7, OWNER_USER_ID]);
    assert.equal(response.body.message, 'Restaurant disabled');
    assert.equal(response.body.data.isActive, false);
    assert.equal(response.body.data.status, RestaurantStatus.CLOSED);
  });

  it('returns 401 without a token', async () => {
    const response = await post('/restaurants/7/disable');

    assert.equal(response.statusCode, 401);
    assert.equal(disableRestaurant.mock.calls.length, 0);
  });

  it('returns 403 when the caller does not own the restaurant', async () => {
    disableRestaurant.mock.mockImplementation(async () => {
      throw AppError.forbidden(RESTAURANT_ERRORS.NOT_OWNER);
    });

    const response = await post('/restaurants/7/disable', undefined, ownerToken());

    assert.equal(response.statusCode, 403);
    assert.equal(response.body.message, RESTAURANT_ERRORS.NOT_OWNER);
  });
});

describe('PATCH /restaurants/:restaurantId/status (integration)', () => {
  beforeEach(resetAllMocks);

  it('sets the status of the owned restaurant', async () => {
    updateRestaurantStatus.mock.mockImplementation(async () => ({
      ...registeredRestaurant(),
      status: RestaurantStatus.OPEN,
    }));

    const response = await patch('/restaurants/7/status', { status: 'open' }, ownerToken());

    assert.equal(response.statusCode, 200);
    assert.deepEqual(updateRestaurantStatus.mock.calls[0].arguments, [
      7,
      OWNER_USER_ID,
      RestaurantStatus.OPEN,
    ]);
    assert.deepEqual(response.body, {
      success: true,
      message: 'Restaurant status updated',
      data: { ...restaurantBody(), status: RestaurantStatus.OPEN },
    });
  });

  it('returns 400 for an unknown status', async () => {
    const response = await patch('/restaurants/7/status', { status: 'opened' }, ownerToken());

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.message, RESTAURANT_ERRORS.INVALID_STATUS);
    assert.equal(updateRestaurantStatus.mock.calls.length, 0);
  });

  it('returns 400 for a non-numeric restaurant id', async () => {
    const response = await patch('/restaurants/abc/status', { status: 'open' }, ownerToken());

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.message, RESTAURANT_ERRORS.INVALID_ID);
    assert.equal(updateRestaurantStatus.mock.calls.length, 0);
  });

  it('returns 401 without a token', async () => {
    const response = await patch('/restaurants/7/status', { status: 'open' });

    assert.equal(response.statusCode, 401);
    assert.equal(updateRestaurantStatus.mock.calls.length, 0);
  });

  it('returns 401 for a customer token', async () => {
    const response = await patch('/restaurants/7/status', { status: 'open' }, customerToken());

    assert.equal(response.statusCode, 401);
    assert.equal(updateRestaurantStatus.mock.calls.length, 0);
  });

  it('returns 403 when the caller does not own the restaurant', async () => {
    updateRestaurantStatus.mock.mockImplementation(async () => {
      throw AppError.forbidden(RESTAURANT_ERRORS.NOT_OWNER);
    });

    const response = await patch('/restaurants/7/status', { status: 'open' }, ownerToken());

    assert.equal(response.statusCode, 403);
    assert.equal(response.body.message, RESTAURANT_ERRORS.NOT_OWNER);
  });
});

describe('GET /restaurants/:restaurantId/menus (integration)', () => {
  beforeEach(resetAllMocks);

  it('returns the menus owned by the admin', async () => {
    getRestaurantMenus.mock.mockImplementation(async () => [
      {
        menuId: 3,
        restaurantId: 7,
        isActive: false,
        createdAt: new Date('2026-10-27T10:00:00.000Z'),
      },
    ]);

    const response = await get('/restaurants/7/menus', ownerToken());

    assert.equal(response.statusCode, 200);
    assert.deepEqual(getRestaurantMenus.mock.calls[0].arguments, [7, OWNER_USER_ID]);
    assert.deepEqual(response.body.data, [
      {
        menuId: 3,
        restaurantId: 7,
        isActive: false,
        createdAt: '2026-10-27T10:00:00.000Z',
      },
    ]);
  });

  it('returns 401 without a token', async () => {
    const response = await get('/restaurants/7/menus');

    assert.equal(response.statusCode, 401);
    assert.equal(getRestaurantMenus.mock.calls.length, 0);
  });

  it('returns 400 for a non-numeric restaurant id', async () => {
    const response = await get('/restaurants/abc/menus', ownerToken());

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.message, RESTAURANT_ERRORS.INVALID_ID);
    assert.equal(getRestaurantMenus.mock.calls.length, 0);
  });
});

describe('POST /restaurants/:restaurantId/menus/:menuId/enable (integration)', () => {
  beforeEach(resetAllMocks);

  it('turns the owned menu on', async () => {
    enableRestaurantMenu.mock.mockImplementation(async () => ({
      menuId: 4,
      restaurantId: 7,
      isActive: true,
      createdAt: new Date('2026-10-27T10:00:00.000Z'),
    }));

    const response = await post('/restaurants/7/menus/4/enable', undefined, ownerToken());

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.message, 'Menu enabled');
    assert.deepEqual(enableRestaurantMenu.mock.calls[0].arguments, [7, 4, OWNER_USER_ID]);
    assert.equal(response.body.data.isActive, true);
  });

  it('returns 401 without a token', async () => {
    const response = await post('/restaurants/7/menus/4/enable');

    assert.equal(response.statusCode, 401);
    assert.equal(enableRestaurantMenu.mock.calls.length, 0);
  });

  it('returns 400 for a non-numeric menu id', async () => {
    const response = await post('/restaurants/7/menus/abc/enable', undefined, ownerToken());

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.message, RESTAURANT_ERRORS.INVALID_MENU_ID);
    assert.equal(enableRestaurantMenu.mock.calls.length, 0);
  });
});

describe('POST /restaurants/:restaurantId/menus/:menuId/disable (integration)', () => {
  beforeEach(resetAllMocks);

  it('turns the owned menu off', async () => {
    disableRestaurantMenu.mock.mockImplementation(async () => ({
      menuId: 4,
      restaurantId: 7,
      isActive: false,
      createdAt: new Date('2026-10-27T10:00:00.000Z'),
    }));

    const response = await post('/restaurants/7/menus/4/disable', undefined, ownerToken());

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.message, 'Menu disabled');
    assert.deepEqual(disableRestaurantMenu.mock.calls[0].arguments, [7, 4, OWNER_USER_ID]);
    assert.equal(response.body.data.isActive, false);
  });

  it('returns 401 without a token', async () => {
    const response = await post('/restaurants/7/menus/4/disable');

    assert.equal(response.statusCode, 401);
    assert.equal(disableRestaurantMenu.mock.calls.length, 0);
  });

  it('returns 400 for a non-numeric menu id', async () => {
    const response = await post('/restaurants/7/menus/abc/disable', undefined, ownerToken());

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.message, RESTAURANT_ERRORS.INVALID_MENU_ID);
    assert.equal(disableRestaurantMenu.mock.calls.length, 0);
  });
});

describe('GET /restaurants/:restaurantId/menus/:menuId (integration)', () => {
  beforeEach(resetAllMocks);

  it('returns the owned menu with an unavailable item still listed', async () => {
    getOwnedRestaurantMenu.mock.mockImplementation(async () => ({
      menuId: 4,
      restaurantId: 7,
      isActive: true,
      createdAt: new Date('2026-10-27T09:00:00.000Z'),
      categories: [
        {
          categoryId: 2,
          title: 'Drinks',
          isActive: false,
          createdAt: new Date('2026-10-27T12:00:00.000Z'),
          items: [
            {
              itemId: 10,
              name: 'Falafel',
              description: null,
              price: '12.50',
              imagePath: 'https://cdn.example.com/falafel.png',
              notes: null,
              isAvailable: false,
              createdAt: new Date('2026-10-27T11:00:00.000Z'),
            },
          ],
        },
        {
          categoryId: 1,
          title: 'Sandwiches',
          isActive: true,
          createdAt: new Date('2026-10-27T10:00:00.000Z'),
          items: [
            {
              itemId: 10,
              name: 'Falafel',
              description: null,
              price: '12.50',
              imagePath: 'https://cdn.example.com/falafel.png',
              notes: null,
              isAvailable: false,
              createdAt: new Date('2026-10-27T11:00:00.000Z'),
            },
          ],
        },
      ],
    }));

    const response = await get('/restaurants/7/menus/4', ownerToken());

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.message, 'Success');
    assert.deepEqual(getOwnedRestaurantMenu.mock.calls[0].arguments, [7, 4, OWNER_USER_ID]);
    assert.deepEqual(
      response.body.data.categories.map((category: { title: string }) => category.title),
      ['Sandwiches', 'Drinks'],
    );
    assert.equal(response.body.data.categories[0].items[0].isAvailable, false);
    assert.equal(response.body.data.categories[1].items[0].itemId, 10);
  });

  it('returns 401 without a token', async () => {
    const response = await get('/restaurants/7/menus/4');

    assert.equal(response.statusCode, 401);
    assert.equal(getOwnedRestaurantMenu.mock.calls.length, 0);
  });

  it('returns 400 for a non-numeric menu id', async () => {
    const response = await get('/restaurants/7/menus/abc', ownerToken());

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.message, RESTAURANT_ERRORS.INVALID_MENU_ID);
    assert.equal(getOwnedRestaurantMenu.mock.calls.length, 0);
  });
});

describe('GET /restaurants/:restaurantId/menus/:menuId/categories (integration)', () => {
  beforeEach(resetAllMocks);

  it('returns every category on the owned menu, including an inactive one', async () => {
    getMenuCategories.mock.mockImplementation(async () => [
      {
        categoryId: 1,
        menuId: 4,
        title: 'Sandwiches',
        isActive: true,
        createdAt: new Date('2026-10-27T10:00:00.000Z'),
      },
      {
        categoryId: 2,
        menuId: 4,
        title: 'Drinks',
        isActive: false,
        createdAt: new Date('2026-10-27T11:00:00.000Z'),
      },
    ]);

    const response = await get('/restaurants/7/menus/4/categories', ownerToken());

    assert.equal(response.statusCode, 200);
    assert.deepEqual(getMenuCategories.mock.calls[0].arguments, [7, 4, OWNER_USER_ID]);
    assert.deepEqual(
      response.body.data.map((category: { title: string; isActive: boolean }) => ({
        title: category.title,
        isActive: category.isActive,
      })),
      [
        { title: 'Sandwiches', isActive: true },
        { title: 'Drinks', isActive: false },
      ],
    );
  });

  it('returns 401 without a token', async () => {
    const response = await get('/restaurants/7/menus/4/categories');

    assert.equal(response.statusCode, 401);
    assert.equal(getMenuCategories.mock.calls.length, 0);
  });

  it('returns 400 for a non-numeric menu id', async () => {
    const response = await get('/restaurants/7/menus/abc/categories', ownerToken());

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.message, RESTAURANT_ERRORS.INVALID_MENU_ID);
    assert.equal(getMenuCategories.mock.calls.length, 0);
  });
});

describe('POST /restaurants/:restaurantId/menus/:menuId/categories (integration)', () => {
  beforeEach(resetAllMocks);

  it('creates an active category for the owning admin', async () => {
    createMenuCategory.mock.mockImplementation(async () => ({
      categoryId: 1,
      menuId: 4,
      title: 'Sandwiches',
      isActive: true,
      createdAt: new Date('2026-10-27T10:00:00.000Z'),
    }));

    const response = await post(
      '/restaurants/7/menus/4/categories',
      { title: '  Sandwiches  ', isActive: false },
      ownerToken(),
    );

    assert.equal(response.statusCode, 201);
    assert.equal(response.body.message, 'Category created');
    assert.equal(response.body.data.isActive, true);
    assert.deepEqual(createMenuCategory.mock.calls[0].arguments[0], {
      restaurantId: 7,
      menuId: 4,
      userId: OWNER_USER_ID,
      title: 'Sandwiches',
    });
  });

  it('returns 409 when the title already exists', async () => {
    createMenuCategory.mock.mockImplementation(async () => {
      throw AppError.conflict(RESTAURANT_ERRORS.CATEGORY_TITLE_TAKEN);
    });

    const response = await post(
      '/restaurants/7/menus/4/categories',
      { title: 'Sandwiches' },
      ownerToken(),
    );

    assert.equal(response.statusCode, 409);
    assert.equal(response.body.message, RESTAURANT_ERRORS.CATEGORY_TITLE_TAKEN);
  });

  it('returns 401 without a token', async () => {
    const response = await post('/restaurants/7/menus/4/categories', { title: 'Sandwiches' });

    assert.equal(response.statusCode, 401);
    assert.equal(createMenuCategory.mock.calls.length, 0);
  });

  it('returns 400 for a blank title', async () => {
    const response = await post(
      '/restaurants/7/menus/4/categories',
      { title: '   ' },
      ownerToken(),
    );

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.message, RESTAURANT_ERRORS.INVALID_CATEGORY_TITLE);
    assert.equal(createMenuCategory.mock.calls.length, 0);
  });
});

describe('DELETE /restaurants/:restaurantId/menus/:menuId/categories/:categoryId (integration)', () => {
  beforeEach(resetAllMocks);

  it('deletes a category that has no items', async () => {
    deleteMenuCategory.mock.mockImplementation(async () => ({
      categoryId: 1,
      menuId: 4,
      title: 'Drinks',
      isActive: true,
      createdAt: new Date('2026-10-27T10:00:00.000Z'),
    }));

    const response = await remove('/restaurants/7/menus/4/categories/1', ownerToken());

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.message, 'Category deleted');
    assert.equal(response.body.data.title, 'Drinks');
    assert.deepEqual(deleteMenuCategory.mock.calls[0].arguments[0], {
      restaurantId: 7,
      menuId: 4,
      categoryId: 1,
      userId: OWNER_USER_ID,
    });
  });

  it('returns 409 when the category still has items', async () => {
    deleteMenuCategory.mock.mockImplementation(async () => {
      throw AppError.conflict(RESTAURANT_ERRORS.CATEGORY_HAS_ITEMS);
    });

    const response = await remove('/restaurants/7/menus/4/categories/1', ownerToken());

    assert.equal(response.statusCode, 409);
    assert.equal(response.body.message, RESTAURANT_ERRORS.CATEGORY_HAS_ITEMS);
  });

  it('returns 401 without a token', async () => {
    const response = await remove('/restaurants/7/menus/4/categories/1');

    assert.equal(response.statusCode, 401);
    assert.equal(deleteMenuCategory.mock.calls.length, 0);
  });

  it('returns 400 for a non-numeric category id', async () => {
    const response = await remove('/restaurants/7/menus/4/categories/abc', ownerToken());

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.message, RESTAURANT_ERRORS.INVALID_CATEGORY_ID);
    assert.equal(deleteMenuCategory.mock.calls.length, 0);
  });
});

describe('POST /restaurants/:restaurantId/menus/:menuId/items (integration)', () => {
  beforeEach(resetAllMocks);

  const itemBody = {
    name: 'Falafel',
    price: '12.50',
    imagePath: 'https://cdn.example.com/falafel.png',
    categoryIds: [1],
  };

  it('adds an available item for the owning admin', async () => {
    addMenuItem.mock.mockImplementation(async () => ({
      itemId: 10,
      restaurantId: 7,
      name: 'Falafel',
      description: null,
      price: '12.50',
      imagePath: 'https://cdn.example.com/falafel.png',
      notes: null,
      isAvailable: true,
      createdAt: new Date('2026-10-27T10:00:00.000Z'),
      categories: [{ categoryId: 1, title: 'Sandwiches', isActive: true }],
    }));

    const response = await post('/restaurants/7/menus/4/items', itemBody, ownerToken());

    assert.equal(response.statusCode, 201);
    assert.equal(response.body.message, 'Item added');
    assert.equal(response.body.data.isAvailable, true);
    assert.deepEqual(addMenuItem.mock.calls[0].arguments[0].categoryIds, [1]);
  });

  it('returns 400 when no category is sent', async () => {
    const response = await post(
      '/restaurants/7/menus/4/items',
      { ...itemBody, categoryIds: [] },
      ownerToken(),
    );

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.message, RESTAURANT_ERRORS.EMPTY_ITEM_CATEGORIES);
    assert.equal(addMenuItem.mock.calls.length, 0);
  });

  it('returns 401 without a token', async () => {
    const response = await post('/restaurants/7/menus/4/items', itemBody);

    assert.equal(response.statusCode, 401);
    assert.equal(addMenuItem.mock.calls.length, 0);
  });
});

describe('PATCH /restaurants/:restaurantId/menus/:menuId/items/:itemId (integration)', () => {
  beforeEach(resetAllMocks);

  it('updates the item for the owning admin', async () => {
    editMenuItem.mock.mockImplementation(async () => ({
      itemId: 10,
      restaurantId: 7,
      name: 'Falafel plate',
      description: null,
      price: '12.50',
      imagePath: 'https://cdn.example.com/falafel.png',
      notes: null,
      isAvailable: true,
      createdAt: new Date('2026-10-27T10:00:00.000Z'),
      categories: [{ categoryId: 2, title: 'Plates', isActive: true }],
    }));

    const response = await patch(
      '/restaurants/7/menus/4/items/10',
      { name: 'Falafel plate', categoryIds: [2] },
      ownerToken(),
    );

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.message, 'Item updated');
    assert.equal(editMenuItem.mock.calls[0].arguments[0].itemId, 10);
    assert.deepEqual(editMenuItem.mock.calls[0].arguments[0].categoryIds, [2]);
  });

  it('returns 400 for an empty body', async () => {
    const response = await patch('/restaurants/7/menus/4/items/10', {}, ownerToken());

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.message, RESTAURANT_ERRORS.EMPTY_ITEM_UPDATE);
    assert.equal(editMenuItem.mock.calls.length, 0);
  });

  it('returns 401 without a token', async () => {
    const response = await patch('/restaurants/7/menus/4/items/10', { name: 'Falafel plate' });

    assert.equal(response.statusCode, 401);
    assert.equal(editMenuItem.mock.calls.length, 0);
  });

  it('returns 400 for a non-numeric item id', async () => {
    const response = await patch('/restaurants/7/menus/4/items/abc', { name: 'Falafel plate' }, ownerToken());

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.message, RESTAURANT_ERRORS.INVALID_ITEM_ID);
    assert.equal(editMenuItem.mock.calls.length, 0);
  });
});

describe('DELETE /restaurants/:restaurantId/menus/:menuId/items/:itemId (integration)', () => {
  beforeEach(resetAllMocks);

  it('soft-deletes the item for the owning admin', async () => {
    removeMenuItem.mock.mockImplementation(async () => undefined);

    const response = await remove('/restaurants/7/menus/4/items/10', ownerToken());

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.message, 'Item removed');
    assert.deepEqual(response.body.data, {});
    assert.deepEqual(removeMenuItem.mock.calls[0].arguments[0], {
      restaurantId: 7,
      menuId: 4,
      itemId: 10,
      userId: OWNER_USER_ID,
    });
  });

  it('returns 401 without a token', async () => {
    const response = await remove('/restaurants/7/menus/4/items/10');

    assert.equal(response.statusCode, 401);
    assert.equal(removeMenuItem.mock.calls.length, 0);
  });

  it('returns 400 for a non-numeric item id', async () => {
    const response = await remove('/restaurants/7/menus/4/items/abc', ownerToken());

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.message, RESTAURANT_ERRORS.INVALID_ITEM_ID);
    assert.equal(removeMenuItem.mock.calls.length, 0);
  });
});

describe('POST /restaurants/:restaurantId/menus/:menuId/items/:itemId/enable (integration)', () => {
  beforeEach(resetAllMocks);

  it('enables the item for the owning admin', async () => {
    enableMenuItem.mock.mockImplementation(async () => ({
      itemId: 10,
      restaurantId: 7,
      name: 'Falafel',
      description: null,
      price: '12.50',
      imagePath: 'https://cdn.example.com/falafel.png',
      notes: null,
      isAvailable: true,
      createdAt: new Date('2026-10-27T10:00:00.000Z'),
      categories: [{ categoryId: 1, title: 'Sandwiches', isActive: true }],
    }));

    const response = await post('/restaurants/7/menus/4/items/10/enable', undefined, ownerToken());

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.message, 'Item enabled');
    assert.equal(response.body.data.isAvailable, true);
    assert.deepEqual(enableMenuItem.mock.calls[0].arguments[0], {
      restaurantId: 7,
      menuId: 4,
      itemId: 10,
      userId: OWNER_USER_ID,
    });
  });

  it('returns 401 without a token', async () => {
    const response = await post('/restaurants/7/menus/4/items/10/enable');

    assert.equal(response.statusCode, 401);
    assert.equal(enableMenuItem.mock.calls.length, 0);
  });

  it('returns 400 for a non-numeric item id', async () => {
    const response = await post('/restaurants/7/menus/4/items/abc/enable', undefined, ownerToken());

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.message, RESTAURANT_ERRORS.INVALID_ITEM_ID);
    assert.equal(enableMenuItem.mock.calls.length, 0);
  });
});

describe('POST /restaurants/:restaurantId/menus/:menuId/items/:itemId/disable (integration)', () => {
  beforeEach(resetAllMocks);

  it('disables the item for the owning admin', async () => {
    disableMenuItem.mock.mockImplementation(async () => ({
      itemId: 10,
      restaurantId: 7,
      name: 'Falafel',
      description: null,
      price: '12.50',
      imagePath: 'https://cdn.example.com/falafel.png',
      notes: null,
      isAvailable: false,
      createdAt: new Date('2026-10-27T10:00:00.000Z'),
      categories: [{ categoryId: 1, title: 'Sandwiches', isActive: true }],
    }));

    const response = await post('/restaurants/7/menus/4/items/10/disable', undefined, ownerToken());

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.message, 'Item disabled');
    assert.equal(response.body.data.isAvailable, false);
    assert.deepEqual(disableMenuItem.mock.calls[0].arguments[0], {
      restaurantId: 7,
      menuId: 4,
      itemId: 10,
      userId: OWNER_USER_ID,
    });
  });

  it('returns 401 without a token', async () => {
    const response = await post('/restaurants/7/menus/4/items/10/disable');

    assert.equal(response.statusCode, 401);
    assert.equal(disableMenuItem.mock.calls.length, 0);
  });

  it('returns 400 for a non-numeric item id', async () => {
    const response = await post('/restaurants/7/menus/4/items/abc/disable', undefined, ownerToken());

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.message, RESTAURANT_ERRORS.INVALID_ITEM_ID);
    assert.equal(disableMenuItem.mock.calls.length, 0);
  });
});

describe('POST /restaurants/:restaurantId/menu (integration)', () => {
  beforeEach(resetAllMocks);

  it('creates an inactive menu for the owning restaurant admin', async () => {
    createMenu.mock.mockImplementation(async () => createdMenu(false));

    const response = await post('/restaurants/7/menu', undefined, ownerToken());

    assert.equal(response.statusCode, 201);
    assert.deepEqual(response.body, {
      success: true,
      message: 'Menu created',
      data: {
        menuId: 3,
        restaurantId: 7,
        isActive: false,
        createdAt: '2026-10-27T10:00:00.000Z',
      },
    });
    assert.deepEqual(createMenu.mock.calls[0].arguments, [
      { restaurantId: 7, userId: OWNER_USER_ID },
    ]);
  });

  it('ignores an isActive field in the body', async () => {
    createMenu.mock.mockImplementation(async () => createdMenu(false));

    const response = await post('/restaurants/7/menu', { isActive: true }, ownerToken());

    assert.equal(response.statusCode, 201);
    assert.equal(response.body.data.isActive, false);
    assert.deepEqual(createMenu.mock.calls[0].arguments, [
      { restaurantId: 7, userId: OWNER_USER_ID },
    ]);
  });

  it('returns 401 without a token', async () => {
    const response = await post('/restaurants/7/menu', {});

    assert.equal(response.statusCode, 401);
    assert.deepEqual(response.body, {
      success: false,
      message: AUTH_ERRORS.UNAUTHENTICATED,
    });
    assert.equal(getRestaurantAdminByUserId.mock.calls.length, 0);
    assert.equal(createMenu.mock.calls.length, 0);
  });

  it('returns 401 for a customer token', async () => {
    const response = await post('/restaurants/7/menu', {}, customerToken());

    assert.equal(response.statusCode, 401);
    assert.deepEqual(response.body, {
      success: false,
      message: AUTH_ERRORS.UNAUTHENTICATED,
    });
    assert.equal(getRestaurantAdminByUserId.mock.calls.length, 0);
    assert.equal(createMenu.mock.calls.length, 0);
  });

  it('returns 403 when the caller does not own the restaurant', async () => {
    createMenu.mock.mockImplementation(async () => {
      throw AppError.forbidden(RESTAURANT_ERRORS.NOT_OWNER);
    });

    const response = await post('/restaurants/7/menu', {}, ownerToken());

    assert.equal(response.statusCode, 403);
    assert.deepEqual(response.body, {
      success: false,
      message: RESTAURANT_ERRORS.NOT_OWNER,
    });
    assert.equal(createMenu.mock.calls.length, 1);
  });

  it('rejects a non-numeric restaurant id with 400', async () => {
    const response = await post('/restaurants/abc/menu', {}, ownerToken());

    assert.equal(response.statusCode, 400);
    assert.deepEqual(response.body, {
      success: false,
      message: RESTAURANT_ERRORS.INVALID_ID,
      details: [RESTAURANT_ERRORS.INVALID_ID],
    });
    assert.equal(createMenu.mock.calls.length, 0);
  });

  it('returns 404 for an unknown restaurant', async () => {
    createMenu.mock.mockImplementation(async () => {
      throw AppError.notFound(RESTAURANT_ERRORS.NOT_FOUND);
    });

    const response = await post('/restaurants/999/menu', {}, ownerToken());

    assert.equal(response.statusCode, 404);
    assert.deepEqual(response.body, {
      success: false,
      message: RESTAURANT_ERRORS.NOT_FOUND,
    });
  });

  it('returns 201 when the restaurant creates another menu', async () => {
    createMenu.mock.mockImplementation(async () => createdMenu(false));

    const response = await post('/restaurants/7/menu', undefined, ownerToken());

    assert.equal(response.statusCode, 201);
    assert.equal(response.body.message, 'Menu created');
    assert.equal(response.body.data.isActive, false);
  });
});
