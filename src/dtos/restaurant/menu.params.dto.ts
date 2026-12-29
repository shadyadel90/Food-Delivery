import '../../docs/extend-zod';
import { z } from 'zod';
import { RESTAURANT_ERRORS } from '../../errors';
import { MAX_ID } from '../../shared/id';

export const MenuParamsDto = z.object({
  restaurantId: z.coerce
    .number({ error: RESTAURANT_ERRORS.INVALID_ID })
    .int(RESTAURANT_ERRORS.INVALID_ID)
    .min(1, RESTAURANT_ERRORS.INVALID_ID)
    .max(MAX_ID, RESTAURANT_ERRORS.INVALID_ID)
    .openapi({
      description: 'Restaurant id',
      example: 1,
      param: { name: 'restaurantId', in: 'path' },
    }),
  menuId: z.coerce
    .number({ error: RESTAURANT_ERRORS.INVALID_MENU_ID })
    .int(RESTAURANT_ERRORS.INVALID_MENU_ID)
    .min(1, RESTAURANT_ERRORS.INVALID_MENU_ID)
    .max(MAX_ID, RESTAURANT_ERRORS.INVALID_MENU_ID)
    .openapi({
      description: 'Menu id',
      example: 1,
      param: { name: 'menuId', in: 'path' },
    }),
});

export type MenuParamsDto = z.infer<typeof MenuParamsDto>;
