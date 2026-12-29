import '../../docs/extend-zod';
import { z } from 'zod';
import { RestaurantStatus } from '../../enums';
import { RESTAURANT_ERRORS } from '../../errors';

export const UpdateRestaurantStatusDto = z
  .object({
    status: z
      .enum(
        [
          RestaurantStatus.OPEN,
          RestaurantStatus.BUSY,
          RestaurantStatus.PAUSE,
          RestaurantStatus.CLOSED,
        ],
        { error: RESTAURANT_ERRORS.INVALID_STATUS },
      )
      .openapi({ example: RestaurantStatus.OPEN }),
  })
  .openapi('UpdateRestaurantStatus');

export type UpdateRestaurantStatusDto = z.infer<typeof UpdateRestaurantStatusDto>;
