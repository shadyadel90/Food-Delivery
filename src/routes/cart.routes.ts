import { Router } from 'express';
import { cartController } from '../controllers';
import { CUSTOMER_BEARER_SECURITY, registry } from '../docs/registry';
import {
  AddCartItemDto,
  CartResponseDto,
  ClearCartResponseDto,
  EditCartItemDto,
  EditCartItemParamsDto,
  ErrorResponseDto,
  successResponse,
} from '../dtos';
import { requireCustomerAuth, validateRequest } from '../middlewares';

const cartRoutes = Router();
const errorContent = {
  content: { 'application/json': { schema: ErrorResponseDto } },
};

registry.registerPath({
  method: 'get',
  path: '/cart',
  tags: ['Cart'],
  summary: 'View cart',
  description: 'Returns the authenticated customer cart. Requires a customer Bearer access token.',
  security: CUSTOMER_BEARER_SECURITY,
  responses: {
    200: {
      description: 'Cart contents',
      content: { 'application/json': { schema: successResponse(CartResponseDto) } },
    },
    401: { description: 'Authentication required', ...errorContent },
    403: { description: 'Account is deactivated or phone is not verified', ...errorContent },
    404: { description: 'Cart not found', ...errorContent },
  },
});

cartRoutes.get('/', requireCustomerAuth, cartController.viewCart);

registry.registerPath({
  method: 'post',
  path: '/cart/items',
  tags: ['Cart'],
  summary: 'Add item to cart',
  description: 'Adds an item to the authenticated customer cart. Requires a customer Bearer access token.',
  security: CUSTOMER_BEARER_SECURITY,
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: AddCartItemDto } },
    },
  },
  responses: {
    200: {
      description: 'Item added',
      content: { 'application/json': { schema: successResponse(CartResponseDto) } },
    },
    400: {
      description:
        'Invalid request, or the cart would hold more than 99 of the item or more than 99999999.99 for it. The cart stays as it was',
      ...errorContent,
    },
    401: { description: 'Authentication required', ...errorContent },
    403: { description: 'Account is deactivated or phone is not verified', ...errorContent },
    404: { description: 'Item not found', ...errorContent },
    409: {
      description:
        'Item is unavailable, its menu or all its categories are disabled, or the cart holds another restaurant',
      ...errorContent,
    },
  },
});

cartRoutes.post(
  '/items',
  requireCustomerAuth,
  validateRequest({ body: AddCartItemDto }),
  cartController.addItem,
);

registry.registerPath({
  method: 'patch',
  path: '/cart/items/{itemId}',
  tags: ['Cart'],
  summary: 'Edit cart item',
  security: CUSTOMER_BEARER_SECURITY,
  request: {
    params: EditCartItemParamsDto,
    body: {
      required: true,
      content: { 'application/json': { schema: EditCartItemDto } },
    },
  },
  responses: {
    200: {
      description: 'Cart item updated',
      content: { 'application/json': { schema: successResponse(CartResponseDto) } },
    },
    400: {
      description:
        'Invalid request, a quantity over 99, or a total over 99999999.99 for the item. The cart stays as it was',
      ...errorContent,
    },
    401: { description: 'Authentication required', ...errorContent },
    403: { description: 'Account is deactivated or phone is not verified', ...errorContent },
    404: { description: 'Cart or item not found', ...errorContent },
  },
});

cartRoutes.patch(
  '/items/:itemId',
  requireCustomerAuth,
  validateRequest({ params: EditCartItemParamsDto, body: EditCartItemDto }),
  cartController.editItem,
);

registry.registerPath({
  method: 'delete',
  path: '/cart/items/{itemId}',
  tags: ['Cart'],
  summary: 'Remove cart item',
  security: CUSTOMER_BEARER_SECURITY,
  request: {
    params: EditCartItemParamsDto,
  },
  responses: {
    200: {
      description: 'Cart item removed',
      content: { 'application/json': { schema: successResponse(CartResponseDto) } },
    },
    400: { description: 'Invalid request', ...errorContent },
    401: { description: 'Authentication required', ...errorContent },
    403: { description: 'Account is deactivated or phone is not verified', ...errorContent },
    404: { description: 'Cart or item not found', ...errorContent },
  },
});

cartRoutes.delete(
  '/items/:itemId',
  requireCustomerAuth,
  validateRequest({ params: EditCartItemParamsDto }),
  cartController.removeItem,
);

registry.registerPath({
  method: 'delete',
  path: '/cart',
  tags: ['Cart'],
  summary: 'Clear cart',
  security: CUSTOMER_BEARER_SECURITY,
  responses: {
    200: {
      description: 'Cart cleared',
      content: { 'application/json': { schema: successResponse(ClearCartResponseDto) } },
    },
    401: { description: 'Authentication required', ...errorContent },
    403: { description: 'Account is deactivated or phone is not verified', ...errorContent },
  },
});

cartRoutes.delete('/', requireCustomerAuth, cartController.clearCart);

export { cartRoutes };
