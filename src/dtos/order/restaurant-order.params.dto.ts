import '../../docs/extend-zod';
import { z } from 'zod';
import { ORDER_ERRORS, RESTAURANT_ERRORS } from '../../errors';
import { MAX_ID } from '../../shared/id';

export const RestaurantOrderParamsDto = z.object({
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
  orderId: z.coerce
    .number({ error: ORDER_ERRORS.INVALID_ORDER_ID })
    .int(ORDER_ERRORS.INVALID_ORDER_ID)
    .min(1, ORDER_ERRORS.INVALID_ORDER_ID)
    .max(MAX_ID, ORDER_ERRORS.INVALID_ORDER_ID)
    .openapi({
      description: 'Order id',
      example: 1,
      param: { name: 'orderId', in: 'path' },
    }),
});

export type RestaurantOrderParamsDto = z.infer<typeof RestaurantOrderParamsDto>;
