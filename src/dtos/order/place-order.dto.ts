import '../../docs/extend-zod';
import { z } from 'zod';
import { ADDRESS_ERRORS, PAYMENT_METHOD_ERRORS } from '../../errors';
import { MAX_ID } from '../../shared/id';

export const PlaceOrderDto = z
  .object({
    addressId: z.coerce
      .number({ error: ADDRESS_ERRORS.INVALID_ADDRESS_ID })
      .int(ADDRESS_ERRORS.INVALID_ADDRESS_ID)
      .min(1, ADDRESS_ERRORS.INVALID_ADDRESS_ID)
      .max(MAX_ID, ADDRESS_ERRORS.INVALID_ADDRESS_ID)
      .openapi({ example: 1 }),
    paymentMethodId: z.coerce
      .number({ error: PAYMENT_METHOD_ERRORS.INVALID_PAYMENT_METHOD_ID })
      .int(PAYMENT_METHOD_ERRORS.INVALID_PAYMENT_METHOD_ID)
      .min(1, PAYMENT_METHOD_ERRORS.INVALID_PAYMENT_METHOD_ID)
      .max(MAX_ID, PAYMENT_METHOD_ERRORS.INVALID_PAYMENT_METHOD_ID)
      .openapi({ example: 1 }),
  })
  .openapi('PlaceOrder');

export type PlaceOrderDto = z.infer<typeof PlaceOrderDto>;
