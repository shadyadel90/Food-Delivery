import { Router } from 'express';
import { orderController } from '../controllers';
import { CUSTOMER_BEARER_SECURITY, registry } from '../docs/registry';
import {
  ErrorResponseDto,
  OrderDetailsParamsDto,
  OrderDetailsResponseDto,
  OrderSummaryResponseDto,
  PlaceOrderDto,
  successResponse,
} from '../dtos';
import { requireCustomerAuth, validateRequest } from '../middlewares';

const orderRoutes = Router();

registry.registerPath({
  method: 'get',
  path: '/orders/summary',
  tags: ['Orders'],
  summary: 'Order summary',
  description:
    'Returns a checkout quote for the authenticated customer cart. An empty cart returns 422. Does not create an order.',
  security: CUSTOMER_BEARER_SECURITY,
  responses: {
    200: {
      description: 'Order summary',
      content: { 'application/json': { schema: successResponse(OrderSummaryResponseDto) } },
    },
    401: {
      description: 'Authentication required',
      content: { 'application/json': { schema: ErrorResponseDto } },
    },
    403: {
      description: 'Account is deactivated or phone is not verified',
      content: { 'application/json': { schema: ErrorResponseDto } },
    },
    404: {
      description: 'Cart not found',
      content: { 'application/json': { schema: ErrorResponseDto } },
    },
    422: {
      description: 'Cart is empty',
      content: { 'application/json': { schema: ErrorResponseDto } },
    },
  },
});

orderRoutes.get('/summary', requireCustomerAuth, orderController.getSummary);

registry.registerPath({
  method: 'post',
  path: '/orders',
  tags: ['Order'],
  summary: 'Place order',
  description:
    'Places an order from the authenticated customer cart. The restaurant must be open; a busy, paused, or closed restaurant returns 409 and nothing is written. If the restaurant changed the price of a dish in the cart, the answer is 409, no order is made, and the cart is updated to the current price. Requires a customer Bearer access token.',
  security: CUSTOMER_BEARER_SECURITY,
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: PlaceOrderDto } },
    },
  },
  responses: {
    201: {
      description: 'Order placed',
      content: { 'application/json': { schema: successResponse(OrderDetailsResponseDto) } },
    },
    400: {
      description:
        'Empty cart, invalid request body, a dish that is unavailable or whose menu or all categories are disabled, or a total over 99999999.99 for one dish or for the order. The cart stays as it was',
      content: { 'application/json': { schema: ErrorResponseDto } },
    },
    401: {
      description: 'Authentication required',
      content: { 'application/json': { schema: ErrorResponseDto } },
    },
    403: {
      description: 'Account is deactivated',
      content: { 'application/json': { schema: ErrorResponseDto } },
    },
    404: {
      description: 'Address, payment method, or active restaurant not found',
      content: { 'application/json': { schema: ErrorResponseDto } },
    },
    409: {
      description: 
        'Restaurant is not open, a price changed since the dish was added, or the cart changed or was already ordered. After a price change the cart holds the current prices, so the order can be sent again',
      content: { 'application/json': { schema: ErrorResponseDto } },
    },
  },
});

orderRoutes.post(
  '/',
  requireCustomerAuth,
  validateRequest({ body: PlaceOrderDto }),
  orderController.placeOrder,
);

registry.registerPath({
  method: 'get',
  path: '/orders/{orderId}',
  tags: ['Order'],
  summary: 'Get order details',
  description:
    'Returns one order that belongs to the authenticated customer. Requires a customer Bearer access token.',
  security: CUSTOMER_BEARER_SECURITY,
  request: {
    params: OrderDetailsParamsDto,
  },
  responses: {
    200: {
      description: 'Order details',
      content: { 'application/json': { schema: successResponse(OrderDetailsResponseDto) } },
    },
    400: {
      description: 'Invalid order id',
      content: { 'application/json': { schema: ErrorResponseDto } },
    },
    401: {
      description: 'Authentication required',
      content: { 'application/json': { schema: ErrorResponseDto } },
    },
    403: {
      description: 'Account is deactivated',
      content: { 'application/json': { schema: ErrorResponseDto } },
    },
    404: {
      description: 'Order not found',
      content: { 'application/json': { schema: ErrorResponseDto } },
    },
  },
});

orderRoutes.get(
  '/:orderId',
  requireCustomerAuth,
  validateRequest({ params: OrderDetailsParamsDto }),
  orderController.getOrderDetails,
);

export { orderRoutes };
