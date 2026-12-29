import { Router } from 'express';
import { restaurantAuthController, restaurantController } from '../../controllers';
import { PUBLIC_ROUTE_SECURITY, RESTAURANT_BEARER_SECURITY, registry } from '../../docs/registry';
import {
  CancelOrderDto,
  ErrorResponseDto,
  LoginDto,
  LogoutResponseDto,
  OrderDetailsResponseDto,
  RefreshTokenDto,
  RegisterRestaurantDto,
  UpdateRestaurantDto,
  UpdateRestaurantStatusDto,
  RestaurantAuthSessionResponseDto,
  RestaurantIdParamsDto,
  RestaurantOrderHistoryQueryDto,
  RestaurantOrderHistoryResponseDto,
  RestaurantOrderParamsDto,
  RestaurantResponseDto,
  UpdateOrderStatusDto,
  successResponse,
} from '../../dtos';
import { requireRestaurantAdminAuth, strictAuthLimiters, validateRequest } from '../../middlewares';

const restaurantRoutes = Router();

const errorContent = { 'application/json': { schema: ErrorResponseDto } };

registry.registerPath({
  method: 'get',
  path: '/restaurants/{restaurantId}/orders',
  tags: ['Restaurants'],
  summary: 'Restaurant order history',
  description:
    'Returns a paginated list of orders for a restaurant, newest first, for the owning restaurant admin. An unknown restaurant returns 404. An empty history returns 200 with an empty list. Requires a restaurant admin Bearer token; another restaurant token returns 403.',
  security: RESTAURANT_BEARER_SECURITY,
  request: {
    params: RestaurantIdParamsDto,
    query: RestaurantOrderHistoryQueryDto,
  },
  responses: {
    200: {
      description: 'Paginated restaurant order history',
      content: { 'application/json': { schema: successResponse(RestaurantOrderHistoryResponseDto) } },
    },
    400: {
      description: 'Invalid restaurant id or query',
      content: errorContent,
    },
    401: { description: 'Authentication required', content: errorContent },
    403: { description: 'Caller does not own this restaurant', content: errorContent },
    404: {
      description: 'Restaurant not found',
      content: errorContent,
    },
  },
});

restaurantRoutes.get(
  '/:restaurantId/orders',
  requireRestaurantAdminAuth,
  validateRequest({
    params: RestaurantIdParamsDto,
    query: RestaurantOrderHistoryQueryDto,
  }),
  restaurantController.listOrders,
);

registry.registerPath({
  method: 'patch',
  path: '/restaurants/{restaurantId}/orders/{orderId}/cancel',
  tags: ['Restaurants'],
  summary: 'Cancel restaurant order',
  description:
    'Cancels a pending or confirmed order that belongs to the restaurant. An unknown restaurant or order returns 404. Requires the owning restaurant admin Bearer token; another restaurant token returns 403.',
  security: RESTAURANT_BEARER_SECURITY,
  request: {
    params: RestaurantOrderParamsDto,
    body: {
      required: false,
      content: { 'application/json': { schema: CancelOrderDto } },
    },
  },
  responses: {
    200: {
      description: 'Order canceled',
      content: { 'application/json': { schema: successResponse(OrderDetailsResponseDto) } },
    },
    400: { description: 'Invalid order id or body', content: errorContent },
    401: { description: 'Authentication required', content: errorContent },
    403: { description: 'Caller does not own this restaurant', content: errorContent },
    404: { description: 'Restaurant or order not found', content: errorContent },
    409: {
      description: 'Order cannot be canceled in its current status',
      content: errorContent,
    },
  },
});

restaurantRoutes.patch(
  '/:restaurantId/orders/:orderId/cancel',
  requireRestaurantAdminAuth,
  validateRequest({ params: RestaurantOrderParamsDto, body: CancelOrderDto }),
  restaurantController.cancelOrder,
);

registry.registerPath({
  method: 'patch',
  path: '/restaurants/{restaurantId}/orders/{orderId}/status',
  tags: ['Restaurants'],
  summary: 'Update restaurant order status',
  description:
    'Moves an order owned by the restaurant through pending, confirmed, preparing, on the way, and delivered. There is no driver actor. An unknown restaurant or order returns 404. Requires the owning restaurant admin Bearer token; another restaurant token returns 403.',
  security: RESTAURANT_BEARER_SECURITY,
  request: {
    params: RestaurantOrderParamsDto,
    body: {
      required: true,
      content: { 'application/json': { schema: UpdateOrderStatusDto } },
    },
  },
  responses: {
    200: {
      description: 'Order status updated',
      content: { 'application/json': { schema: successResponse(OrderDetailsResponseDto) } },
    },
    400: { description: 'Invalid order id or status', content: errorContent },
    401: { description: 'Authentication required', content: errorContent },
    403: { description: 'Caller does not own this restaurant', content: errorContent },
    404: { description: 'Restaurant or order not found', content: errorContent },
    409: {
      description: 'Invalid status transition',
      content: errorContent,
    },
  },
});

restaurantRoutes.patch(
  '/:restaurantId/orders/:orderId/status',
  requireRestaurantAdminAuth,
  validateRequest({ params: RestaurantOrderParamsDto, body: UpdateOrderStatusDto }),
  restaurantController.updateOrderStatus,
);

registry.registerPath({
  method: 'post',
  path: '/restaurants',
  tags: ['Restaurant & Menu Management'],
  summary: 'Register a restaurant',
  description:
    'Creates the owner account with the restaurant admin role and the restaurant itself in one transaction. The owner phone or email must be available. The restaurant starts closed and active, without an approval date. It takes no orders until the owner logs in and opens it with PATCH /restaurants/{restaurantId}/status. Returns 409 when the owner phone or email is already registered.',
  security: PUBLIC_ROUTE_SECURITY,
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: RegisterRestaurantDto } },
    },
  },
  responses: {
    201: {
      description: 'Restaurant registered',
      content: { 'application/json': { schema: successResponse(RestaurantResponseDto) } },
    },
    400: {
      description: 'Invalid request body',
      content: errorContent,
    },
    409: {
      description: 'Owner phone or email already registered',
      content: errorContent,
    },
    429: { description: 'Too many requests', content: errorContent },
  },
});

restaurantRoutes.post(
  '/',
  ...strictAuthLimiters,
  validateRequest({ body: RegisterRestaurantDto }),
  restaurantController.registerRestaurant,
);

registry.registerPath({
  method: 'post',
  path: '/restaurants/login',
  tags: ['Restaurant Auth'],
  summary: 'Restaurant admin login',
  description:
    'Authenticates a restaurant admin with phone number and password. Returns an access and refresh token pair scoped to the restaurant they own. Phone verification is not required.',
  security: PUBLIC_ROUTE_SECURITY,
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: LoginDto } },
    },
  },
  responses: {
    200: {
      description: 'Session created',
      content: { 'application/json': { schema: successResponse(RestaurantAuthSessionResponseDto) } },
    },
    400: { description: 'Invalid request body', content: errorContent },
    401: { description: 'Invalid credentials or not a restaurant admin', content: errorContent },
    429: { description: 'Too many requests', content: errorContent },
  },
});

restaurantRoutes.post(
  '/login',
  ...strictAuthLimiters,
  validateRequest({ body: LoginDto }),
  restaurantAuthController.login,
);

registry.registerPath({
  method: 'post',
  path: '/restaurants/refresh',
  tags: ['Restaurant Auth'],
  summary: 'Refresh restaurant admin session',
  description: 'Revokes the current refresh token and issues a new access and refresh pair.',
  security: PUBLIC_ROUTE_SECURITY,
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: RefreshTokenDto } },
    },
  },
  responses: {
    200: {
      description: 'New session created',
      content: { 'application/json': { schema: successResponse(RestaurantAuthSessionResponseDto) } },
    },
    400: { description: 'Invalid request body', content: errorContent },
    401: { description: 'Refresh token is invalid, expired, or not a restaurant admin', content: errorContent },
    429: { description: 'Too many requests', content: errorContent },
  },
});

restaurantRoutes.post(
  '/refresh',
  ...strictAuthLimiters,
  validateRequest({ body: RefreshTokenDto }),
  restaurantAuthController.refresh,
);

registry.registerPath({
  method: 'post',
  path: '/restaurants/logout',
  tags: ['Restaurant Auth'],
  summary: 'Log out the current restaurant admin session',
  description:
    'Revokes the presented refresh token. An already revoked or expired token still returns 200. The access token stays valid until it expires.',
  security: PUBLIC_ROUTE_SECURITY,
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: RefreshTokenDto } },
    },
  },
  responses: {
    200: {
      description: 'Session ended',
      content: { 'application/json': { schema: LogoutResponseDto } },
    },
    400: { description: 'Invalid request body', content: errorContent },
    401: { description: 'Refresh token is invalid or expired', content: errorContent },
    429: { description: 'Too many requests', content: errorContent },
  },
});

restaurantRoutes.post(
  '/logout',
  ...strictAuthLimiters,
  validateRequest({ body: RefreshTokenDto }),
  restaurantAuthController.logout,
);

registry.registerPath({
  method: 'get',
  path: '/restaurants/{restaurantId}',
  tags: ['Restaurant & Menu Management'],
  summary: 'View a restaurant',
  description:
    'Returns the restaurant owned by the authenticated restaurant admin, including latitude and longitude. An unknown restaurant returns 404. Requires the owning restaurant admin Bearer token; another restaurant token returns 403. Does not change status or isActive.',
  security: RESTAURANT_BEARER_SECURITY,
  request: {
    params: RestaurantIdParamsDto,
  },
  responses: {
    200: {
      description: 'Restaurant profile',
      content: { 'application/json': { schema: successResponse(RestaurantResponseDto) } },
    },
    400: { description: 'Invalid restaurant id', content: errorContent },
    401: { description: 'Authentication required', content: errorContent },
    403: { description: 'Caller does not own this restaurant', content: errorContent },
    404: { description: 'Restaurant not found', content: errorContent },
  },
});

restaurantRoutes.get(
  '/:restaurantId',
  requireRestaurantAdminAuth,
  validateRequest({ params: RestaurantIdParamsDto }),
  restaurantController.viewRestaurant,
);

registry.registerPath({
  method: 'patch',
  path: '/restaurants/{restaurantId}',
  tags: ['Restaurant & Menu Management'],
  summary: 'Update a restaurant',
  description:
    'Updates only the fields sent for the restaurant owned by the authenticated restaurant admin. Name, logo, banner, and location can change. Email and phone cannot change here because they require verification. Latitude and longitude must be sent together. An empty body returns 400. Status and isActive are ignored; change status with PATCH /restaurants/{restaurantId}/status. An unknown restaurant returns 404. Another restaurant token returns 403.',
  security: RESTAURANT_BEARER_SECURITY,
  request: {
    params: RestaurantIdParamsDto,
    body: {
      required: true,
      content: { 'application/json': { schema: UpdateRestaurantDto } },
    },
  },
  responses: {
    200: {
      description: 'Restaurant updated',
      content: { 'application/json': { schema: successResponse(RestaurantResponseDto) } },
    },
    400: { description: 'Invalid restaurant id or body', content: errorContent },
    401: { description: 'Authentication required', content: errorContent },
    403: { description: 'Caller does not own this restaurant', content: errorContent },
    404: { description: 'Restaurant not found', content: errorContent },
  },
});

restaurantRoutes.patch(
  '/:restaurantId',
  requireRestaurantAdminAuth,
  validateRequest({ params: RestaurantIdParamsDto, body: UpdateRestaurantDto }),
  restaurantController.updateRestaurant,
);

registry.registerPath({
  method: 'post',
  path: '/restaurants/{restaurantId}/enable',
  tags: ['Restaurant & Menu Management'],
  summary: 'Enable a restaurant',
  description:
    'Sets isActive to true for the restaurant owned by the authenticated restaurant admin. Status is not changed. Enabling an already active restaurant returns 200 and does not write. An unknown restaurant returns 404. Another restaurant token returns 403.',
  security: RESTAURANT_BEARER_SECURITY,
  request: {
    params: RestaurantIdParamsDto,
  },
  responses: {
    200: {
      description: 'Restaurant enabled',
      content: { 'application/json': { schema: successResponse(RestaurantResponseDto) } },
    },
    400: { description: 'Invalid restaurant id', content: errorContent },
    401: { description: 'Authentication required', content: errorContent },
    403: { description: 'Caller does not own this restaurant', content: errorContent },
    404: { description: 'Restaurant not found', content: errorContent },
  },
});

restaurantRoutes.post(
  '/:restaurantId/enable',
  requireRestaurantAdminAuth,
  validateRequest({ params: RestaurantIdParamsDto }),
  restaurantController.enableRestaurant,
);

registry.registerPath({
  method: 'post',
  path: '/restaurants/{restaurantId}/disable',
  tags: ['Restaurant & Menu Management'],
  summary: 'Disable a restaurant',
  description:
    'Sets isActive to false for the restaurant owned by the authenticated restaurant admin. Status is not changed. In-progress orders do not block this. Disabling an already inactive restaurant returns 200 and does not write. An unknown restaurant returns 404. Another restaurant token returns 403.',
  security: RESTAURANT_BEARER_SECURITY,
  request: {
    params: RestaurantIdParamsDto,
  },
  responses: {
    200: {
      description: 'Restaurant disabled',
      content: { 'application/json': { schema: successResponse(RestaurantResponseDto) } },
    },
    400: { description: 'Invalid restaurant id', content: errorContent },
    401: { description: 'Authentication required', content: errorContent },
    403: { description: 'Caller does not own this restaurant', content: errorContent },
    404: { description: 'Restaurant not found', content: errorContent },
  },
});

restaurantRoutes.post(
  '/:restaurantId/disable',
  requireRestaurantAdminAuth,
  validateRequest({ params: RestaurantIdParamsDto }),
  restaurantController.disableRestaurant,
);

registry.registerPath({
  method: 'patch',
  path: '/restaurants/{restaurantId}/status',
  tags: ['Restaurant & Menu Management'],
  summary: 'Set the restaurant status',
  description:
    'Sets the status of the restaurant owned by the authenticated restaurant admin to open, busy, pause, or closed. Customers can place orders only while the status is open. isActive is not changed, and an inactive restaurant takes no orders whatever its status. Orders already placed are not affected. Sending the current status returns 200 and does not write. An unknown restaurant returns 404. Another restaurant token returns 403.',
  security: RESTAURANT_BEARER_SECURITY,
  request: {
    params: RestaurantIdParamsDto,
    body: {
      required: true,
      content: { 'application/json': { schema: UpdateRestaurantStatusDto } },
    },
  },
  responses: {
    200: {
      description: 'Restaurant status updated',
      content: { 'application/json': { schema: successResponse(RestaurantResponseDto) } },
    },
    400: { description: 'Invalid restaurant id or status', content: errorContent },
    401: { description: 'Authentication required', content: errorContent },
    403: { description: 'Caller does not own this restaurant', content: errorContent },
    404: { description: 'Restaurant not found', content: errorContent },
  },
});

restaurantRoutes.patch(
  '/:restaurantId/status',
  requireRestaurantAdminAuth,
  validateRequest({ params: RestaurantIdParamsDto, body: UpdateRestaurantStatusDto }),
  restaurantController.updateRestaurantStatus,
);

export { restaurantRoutes };
