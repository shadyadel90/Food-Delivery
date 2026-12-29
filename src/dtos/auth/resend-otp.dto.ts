import '../../docs/extend-zod';
import { z } from 'zod';
import { AUTH_ERRORS } from '../../errors';
import { MAX_ID } from '../../shared/id';

export const ResendOtpDto = z
  .object({
    customerId: z.coerce
      .number({ error: AUTH_ERRORS.INVALID_CUSTOMER_ID })
      .int(AUTH_ERRORS.INVALID_CUSTOMER_ID)
      .min(1, AUTH_ERRORS.INVALID_CUSTOMER_ID)
      .max(MAX_ID, AUTH_ERRORS.INVALID_CUSTOMER_ID)
      .openapi({ example: 1 }),
  })
  .openapi('ResendOtp');

export type ResendOtpDto = z.infer<typeof ResendOtpDto>;
