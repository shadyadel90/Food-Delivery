import '../../docs/extend-zod';
import { z } from 'zod';
import { PAYMENT_METHOD_ERRORS } from '../../errors';
import { MAX_ID } from '../../shared/id';

export const SetPreferredPaymentMethodDto = z
  .object({
    paymentMethodId: z.coerce
      .number({ error: PAYMENT_METHOD_ERRORS.INVALID_PAYMENT_METHOD_ID })
      .int(PAYMENT_METHOD_ERRORS.INVALID_PAYMENT_METHOD_ID)
      .min(1, PAYMENT_METHOD_ERRORS.INVALID_PAYMENT_METHOD_ID)
      .max(MAX_ID, PAYMENT_METHOD_ERRORS.INVALID_PAYMENT_METHOD_ID)
      .openapi({ example: 1 }),
  })
  .openapi('SetPreferredPaymentMethod');

export type SetPreferredPaymentMethodDto = z.infer<typeof SetPreferredPaymentMethodDto>;
