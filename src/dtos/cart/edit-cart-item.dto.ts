import '../../docs/extend-zod';
import { z } from 'zod';
import { CART_ERRORS } from '../../errors';
import { CART_MAX_QUANTITY } from '../../types/cart';

export const EditCartItemDto = z
  .object({
    quantity: z.coerce
      .number({ error: CART_ERRORS.INVALID_QUANTITY })
      .int(CART_ERRORS.INVALID_QUANTITY)
      .min(0, CART_ERRORS.INVALID_QUANTITY)
      .max(CART_MAX_QUANTITY, CART_ERRORS.QUANTITY_TOO_LARGE)
      .openapi({ example: 2 }),
  })
  .openapi('EditCartItem');

export type EditCartItemDto = z.infer<typeof EditCartItemDto>;
