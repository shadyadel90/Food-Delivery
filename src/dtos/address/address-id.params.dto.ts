import '../../docs/extend-zod';
import { z } from 'zod';
import { ADDRESS_ERRORS } from '../../errors';
import { MAX_ID } from '../../shared/id';

export const AddressIdParamsDto = z.object({
  addressId: z.coerce
    .number({ error: ADDRESS_ERRORS.INVALID_ADDRESS_ID })
    .int(ADDRESS_ERRORS.INVALID_ADDRESS_ID)
    .min(1, ADDRESS_ERRORS.INVALID_ADDRESS_ID)
    .max(MAX_ID, ADDRESS_ERRORS.INVALID_ADDRESS_ID)
    .openapi({
      description: 'Delivery address id',
      example: 1,
      param: { name: 'addressId', in: 'path' },
    }),
});

export type AddressIdParamsDto = z.infer<typeof AddressIdParamsDto>;
