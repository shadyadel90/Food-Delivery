import '../../docs/extend-zod';
import { z } from 'zod';
import { CART_ERRORS } from '../../errors';
import { MAX_ID } from '../../shared/id';

export const EditCartItemParamsDto = z.object({
  itemId: z.coerce
    .number({ error: CART_ERRORS.INVALID_ITEM_ID })
    .int(CART_ERRORS.INVALID_ITEM_ID)
    .min(1, CART_ERRORS.INVALID_ITEM_ID)
    .max(MAX_ID, CART_ERRORS.INVALID_ITEM_ID)
    .openapi({
      description: 'Menu item id',
      example: 1,
      param: { name: 'itemId', in: 'path' },
    }),
});

export type EditCartItemParamsDto = z.infer<typeof EditCartItemParamsDto>;
