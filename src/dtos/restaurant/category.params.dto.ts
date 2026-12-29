import '../../docs/extend-zod';
import { z } from 'zod';
import { RESTAURANT_ERRORS } from '../../errors';
import { MenuParamsDto } from './menu.params.dto';
import { MAX_ID } from '../../shared/id';

export const CategoryParamsDto = MenuParamsDto.extend({
  categoryId: z.coerce
    .number({ error: RESTAURANT_ERRORS.INVALID_CATEGORY_ID })
    .int(RESTAURANT_ERRORS.INVALID_CATEGORY_ID)
    .min(1, RESTAURANT_ERRORS.INVALID_CATEGORY_ID)
    .max(MAX_ID, RESTAURANT_ERRORS.INVALID_CATEGORY_ID)
    .openapi({
      description: 'Category id',
      example: 1,
      param: { name: 'categoryId', in: 'path' },
    }),
});

export type CategoryParamsDto = z.infer<typeof CategoryParamsDto>;
