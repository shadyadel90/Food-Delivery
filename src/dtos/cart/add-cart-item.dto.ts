import '../../docs/extend-zod';
import { z } from 'zod';
import { CART_ERRORS } from '../../errors';
import { CART_MAX_QUANTITY } from '../../types/cart';
import { MAX_ID } from '../../shared/id';

export const AddCartItemDto = z
  .object({
    itemId: z.coerce
      .number({ error: CART_ERRORS.INVALID_ITEM_ID })
      .int(CART_ERRORS.INVALID_ITEM_ID)
      .min(1, CART_ERRORS.INVALID_ITEM_ID)
      .max(MAX_ID, CART_ERRORS.INVALID_ITEM_ID)
      .openapi({ example: 1 }),
    quantity: z.coerce
      .number({ error: CART_ERRORS.INVALID_ADD_QUANTITY })
      .int(CART_ERRORS.INVALID_ADD_QUANTITY)
      .min(1, CART_ERRORS.INVALID_ADD_QUANTITY)
      .max(CART_MAX_QUANTITY, CART_ERRORS.QUANTITY_TOO_LARGE)
      .openapi({ example: 1 }),
  })
  .openapi('AddCartItem');

export type AddCartItemDto = z.infer<typeof AddCartItemDto>;
