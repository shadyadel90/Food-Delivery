import '../../docs/extend-zod';
import { z } from 'zod';
import { RESTAURANT_ERRORS } from '../../errors';
import { MenuParamsDto } from './menu.params.dto';
import { MAX_ID } from '../../shared/id';

export const MenuItemParamsDto = MenuParamsDto.extend({
  itemId: z.coerce
    .number({ error: RESTAURANT_ERRORS.INVALID_ITEM_ID })
    .int(RESTAURANT_ERRORS.INVALID_ITEM_ID)
    .min(1, RESTAURANT_ERRORS.INVALID_ITEM_ID)
    .max(MAX_ID, RESTAURANT_ERRORS.INVALID_ITEM_ID)
    .openapi({
      description: 'Menu item id',
      example: 1,
      param: { name: 'itemId', in: 'path' },
    }),
});

export type MenuItemParamsDto = z.infer<typeof MenuItemParamsDto>;
