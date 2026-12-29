import '../../docs/extend-zod';
import { z } from 'zod';
import { AUTH_ERRORS } from '../../errors';
import { OTP_DIGIT_COUNT } from '../../types/otp';
import { MAX_ID } from '../../shared/id';

export const VerifyPhoneDto = z
  .object({
    customerId: z.coerce
      .number({ error: AUTH_ERRORS.INVALID_CUSTOMER_ID })
      .int(AUTH_ERRORS.INVALID_CUSTOMER_ID)
      .min(1, AUTH_ERRORS.INVALID_CUSTOMER_ID)
      .max(MAX_ID, AUTH_ERRORS.INVALID_CUSTOMER_ID)
      .openapi({ example: 1 }),
    otp: z
      .string({ error: AUTH_ERRORS.INVALID_OTP })
      .regex(new RegExp(`^\\d{${OTP_DIGIT_COUNT}}$`), AUTH_ERRORS.INVALID_OTP)
      .openapi({ example: '123456' }),
  })
  .openapi('VerifyPhone');

export type VerifyPhoneDto = z.infer<typeof VerifyPhoneDto>;
