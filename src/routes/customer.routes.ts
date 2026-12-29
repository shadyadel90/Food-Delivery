import { Router } from 'express';
import { customerAuthController, customerController } from '../controllers';
import { CUSTOMER_BEARER_SECURITY, PUBLIC_ROUTE_SECURITY, registry } from '../docs/registry';
import {
  AuthSessionResponseDto,
  CancelOrderDto,
  CustomerOrderHistoryQueryDto,
  CustomerOrderHistoryResponseDto,
  CustomerProfileResponseDto,
  ActivateAccountResponseDto,
  DeactivateAccountResponseDto,
  UpdateCustomerProfileDto,
  OrderDetailsParamsDto,
  OrderDetailsResponseDto,
  OrderRatingResponseDto,
  RateDeliveredOrderDto,
  TrackOrderStatusResponseDto,
  ErrorResponseDto,
  ForgotPasswordDto,
  LoginDto,
  LoginOtpSentResponseDto,
  LoginWithOtpDto,
  LogoutResponseDto,
  PasswordResetResponseDto,
  RefreshTokenDto,
  ResetPasswordDto,
  RegisterCustomerDto,
  RegisterCustomerResponseDto,
  ResendOtpDto,
  SendLoginOtpDto,
  SetPreferredPaymentMethodDto,
  SetPreferredPaymentMethodResponseDto,
  VerifyPhoneDto,
  successResponse,
} from '../dtos';
import { requireCustomerAuth, strictAuthLimiters, validateRequest } from '../middlewares';

const customerRoutes = Router();

const errorContent = {
  content: { 'application/json': { schema: ErrorResponseDto } },
};

registry.registerPath({
  method: 'post',
  path: '/customers/register',
  tags: ['Auth'],
  summary: 'Register a customer',
  description:
    'Creates an unverified customer and stores a phone verification code. Email is optional. SMS sending is not implemented yet.',
  security: PUBLIC_ROUTE_SECURITY,
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: RegisterCustomerDto } },
    },
  },
  responses: {
    201: {
      description: 'Customer created and verification code stored',
      content: { 'application/json': { schema: successResponse(RegisterCustomerResponseDto) } },
    },
    400: { description: 'Invalid request body', ...errorContent },
    409: { description: 'Phone or email already registered', ...errorContent },
    429: { description: 'Too many requests', ...errorContent },
  },
});

customerRoutes.post(
  '/register',
  ...strictAuthLimiters,
  validateRequest({ body: RegisterCustomerDto }),
  customerAuthController.registerCustomer,
);

registry.registerPath({
  method: 'post',
  path: '/customers/verify-phone',
  tags: ['Auth'],
  summary: 'Verify customer phone',
  description:
    'Verifies the latest unused OTP for the customer, marks the phone as verified, and returns access and refresh tokens. A code works once and allows five guesses.',
  security: PUBLIC_ROUTE_SECURITY,
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: VerifyPhoneDto } },
    },
  },
  responses: {
    200: {
      description: 'Phone verified and session created',
      content: { 'application/json': { schema: successResponse(AuthSessionResponseDto) } },
    },
    400: { description: 'Invalid input, missing/expired/used OTP, or incorrect code', ...errorContent },
    404: { description: 'Customer not found', ...errorContent },
    409: { description: 'Phone already verified', ...errorContent },
    429: { description: 'Too many incorrect OTP attempts or too many requests', ...errorContent },
  },
});

customerRoutes.post(
  '/verify-phone',
  ...strictAuthLimiters,
  validateRequest({ body: VerifyPhoneDto }),
  customerAuthController.verifyPhone,
);

registry.registerPath({
  method: 'post',
  path: '/customers/resend-otp',
  tags: ['Auth'],
  summary: 'Resend verification code',
  description: 'Invalidates unused codes and stores a new OTP for an unverified customer.',
  security: PUBLIC_ROUTE_SECURITY,
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: ResendOtpDto } },
    },
  },
  responses: {
    200: {
      description: 'New verification code stored',
      content: { 'application/json': { schema: successResponse(RegisterCustomerResponseDto) } },
    },
    400: { description: 'Invalid request body', ...errorContent },
    404: { description: 'Customer not found', ...errorContent },
    409: { description: 'Phone already verified', ...errorContent },
    429: { description: 'Too many requests', ...errorContent },
  },
});

customerRoutes.post(
  '/resend-otp',
  ...strictAuthLimiters,
  validateRequest({ body: ResendOtpDto }),
  customerAuthController.resendOtp,
);

registry.registerPath({
  method: 'post',
  path: '/customers/login',
  tags: ['Auth'],
  summary: 'Customer login',
  description: 'Authenticates a verified customer with phone number and password.',
  security: PUBLIC_ROUTE_SECURITY,
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: LoginDto } },
    },
  },
  responses: {
    200: {
      description: 'Session created',
      content: { 'application/json': { schema: successResponse(AuthSessionResponseDto) } },
    },
    400: { description: 'Invalid request body', ...errorContent },
    401: { description: 'Invalid credentials', ...errorContent },
    403: { description: 'Phone not verified or account deactivated', ...errorContent },
    429: { description: 'Too many requests', ...errorContent },
  },
});

customerRoutes.post(
  '/login',
  ...strictAuthLimiters,
  validateRequest({ body: LoginDto }),
  customerAuthController.login,
);

registry.registerPath({
  method: 'post',
  path: '/customers/login/send-otp',
  tags: ['Auth'],
  summary: 'Send a login code',
  description:
    'Stores a login code for an active, verified customer. The response is the same when the phone is unknown, unverified, or deactivated. SMS sending is not implemented yet.',
  security: PUBLIC_ROUTE_SECURITY,
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: SendLoginOtpDto } },
    },
  },
  responses: {
    200: {
      description: 'Login code stored when the account can log in',
      content: { 'application/json': { schema: successResponse(LoginOtpSentResponseDto) } },
    },
    400: { description: 'Invalid request body', ...errorContent },
    429: { description: 'Too many requests', ...errorContent },
  },
});

customerRoutes.post(
  '/login/send-otp',
  ...strictAuthLimiters,
  validateRequest({ body: SendLoginOtpDto }),
  customerAuthController.sendLoginOtp,
);

registry.registerPath({
  method: 'post',
  path: '/customers/login/verify-otp',
  tags: ['Auth'],
  summary: 'Log in with a login code',
  description:
    'Checks the latest unused login code for the phone and returns access and refresh tokens. A code works once and allows five guesses. The same incorrect-code error is returned when the phone is unknown, unverified, or deactivated.',
  security: PUBLIC_ROUTE_SECURITY,
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: LoginWithOtpDto } },
    },
  },
  responses: {
    200: {
      description: 'Session created',
      content: { 'application/json': { schema: successResponse(AuthSessionResponseDto) } },
    },
    400: { description: 'Invalid input, missing/expired/used code, or incorrect code', ...errorContent },
    429: { description: 'Too many incorrect code attempts or too many requests', ...errorContent },
  },
});

customerRoutes.post(
  '/login/verify-otp',
  ...strictAuthLimiters,
  validateRequest({ body: LoginWithOtpDto }),
  customerAuthController.loginWithOtp,
);

registry.registerPath({
  method: 'post',
  path: '/customers/refresh',
  tags: ['Auth'],
  summary: 'Refresh customer session',
  description: 'Revokes the current refresh token and issues a new access and refresh pair.',
  security: PUBLIC_ROUTE_SECURITY,
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: RefreshTokenDto } },
    },
  },
  responses: {
    200: {
      description: 'New session created',
      content: { 'application/json': { schema: successResponse(AuthSessionResponseDto) } },
    },
    400: { description: 'Invalid request body', ...errorContent },
    401: { description: 'Refresh token is invalid or expired', ...errorContent },
    403: { description: 'Account is deactivated or phone is not verified', ...errorContent },
    429: { description: 'Too many requests', ...errorContent },
  },
});

customerRoutes.post(
  '/refresh',
  ...strictAuthLimiters,
  validateRequest({ body: RefreshTokenDto }),
  customerAuthController.refresh,
);

registry.registerPath({
  method: 'post',
  path: '/customers/logout',
  tags: ['Auth'],
  summary: 'Log out the current customer session',
  description:
    'Revokes the presented refresh token. An already revoked or expired token still returns 200. The access token stays valid until it expires.',
  security: PUBLIC_ROUTE_SECURITY,
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: RefreshTokenDto } },
    },
  },
  responses: {
    200: {
      description: 'Session ended',
      content: { 'application/json': { schema: successResponse(LogoutResponseDto) } },
    },
    400: { description: 'Invalid request body', ...errorContent },
    401: { description: 'Refresh token JWT is invalid', ...errorContent },
    429: { description: 'Too many requests', ...errorContent },
  },
});

customerRoutes.post(
  '/logout',
  ...strictAuthLimiters,
  validateRequest({ body: RefreshTokenDto }),
  customerAuthController.logout,
);

registry.registerPath({
  method: 'post',
  path: '/customers/activate',
  tags: ['Auth'],
  summary: 'Activate a customer account',
  description:
    'Turns a deactivated, verified customer back on after the phone and password match. An already active account returns the same success response. Does not issue a session.',
  security: PUBLIC_ROUTE_SECURITY,
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: LoginDto } },
    },
  },
  responses: {
    200: {
      description: 'Account is active',
      content: { 'application/json': { schema: successResponse(ActivateAccountResponseDto) } },
    },
    400: { description: 'Invalid request body', ...errorContent },
    401: { description: 'Invalid phone number or password', ...errorContent },
    403: { description: 'Phone is not verified', ...errorContent },
    429: { description: 'Too many requests', ...errorContent },
  },
});

customerRoutes.post(
  '/activate',
  ...strictAuthLimiters,
  validateRequest({ body: LoginDto }),
  customerAuthController.activateAccount,
);

registry.registerPath({
  method: 'post',
  path: '/customers/forgot-password',
  tags: ['Auth'],
  summary: 'Request a password reset code',
  description:
    'Stores a reset code for an active, verified customer. The response is the same when the phone is unknown, unverified, or deactivated. SMS sending is not implemented yet.',
  security: PUBLIC_ROUTE_SECURITY,
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: ForgotPasswordDto } },
    },
  },
  responses: {
    200: {
      description: 'Reset code stored when the account can reset its password',
      content: { 'application/json': { schema: successResponse(PasswordResetResponseDto) } },
    },
    400: { description: 'Invalid request body', ...errorContent },
    429: { description: 'Too many requests', ...errorContent },
  },
});

customerRoutes.post(
  '/forgot-password',
  ...strictAuthLimiters,
  validateRequest({ body: ForgotPasswordDto }),
  customerAuthController.forgotPassword,
);

registry.registerPath({
  method: 'post',
  path: '/customers/reset-password',
  tags: ['Auth'],
  summary: 'Reset customer password',
  description:
    'Checks the latest unused code, replaces the password, and revokes every refresh token. Does not issue a session. A code works once and allows five guesses.',
  security: PUBLIC_ROUTE_SECURITY,
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: ResetPasswordDto } },
    },
  },
  responses: {
    200: {
      description: 'Password updated and existing sessions revoked',
      content: { 'application/json': { schema: successResponse(PasswordResetResponseDto) } },
    },
    400: { description: 'Invalid input, missing/expired/used code, or incorrect code', ...errorContent },
    429: { description: 'Too many incorrect code attempts or too many requests', ...errorContent },
  },
});

customerRoutes.post(
  '/reset-password',
  ...strictAuthLimiters,
  validateRequest({ body: ResetPasswordDto }),
  customerAuthController.resetPassword,
);

registry.registerPath({
  method: 'get',
  path: '/customers/profile',
  tags: ['Customer'],
  summary: 'View customer profile',
  description:
    'Returns the authenticated customer name, phone, email, and account flags. Phone is read-only. Requires a customer Bearer access token.',
  security: CUSTOMER_BEARER_SECURITY,
  responses: {
    200: {
      description: 'Customer profile',
      content: { 'application/json': { schema: successResponse(CustomerProfileResponseDto) } },
    },
    401: { description: 'Authentication required', ...errorContent },
    403: { description: 'Account is deactivated or phone is not verified', ...errorContent },
    404: { description: 'Customer not found', ...errorContent },
  },
});

customerRoutes.get('/profile', requireCustomerAuth, customerController.getProfile);

registry.registerPath({
  method: 'patch',
  path: '/customers/profile',
  tags: ['Customer'],
  summary: 'Update customer profile',
  description:
    'Updates the authenticated customer full name and email. Only sent fields change. An empty body is rejected. An email owned by another user is rejected. Sending email null clears it. Phone is not updated. Requires a customer Bearer access token.',
  security: CUSTOMER_BEARER_SECURITY,
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: UpdateCustomerProfileDto } },
    },
  },
  responses: {
    200: {
      description: 'Updated customer profile',
      content: { 'application/json': { schema: successResponse(CustomerProfileResponseDto) } },
    },
    400: { description: 'Invalid body or no fields to update', ...errorContent },
    401: { description: 'Authentication required', ...errorContent },
    403: { description: 'Account is deactivated or phone is not verified', ...errorContent },
    404: { description: 'Customer not found', ...errorContent },
    409: { description: 'Email already registered', ...errorContent },
  },
});

customerRoutes.patch(
  '/profile',
  requireCustomerAuth,
  validateRequest({ body: UpdateCustomerProfileDto }),
  customerController.updateProfile,
);

registry.registerPath({
  method: 'get',
  path: '/customers/orders',
  tags: ['Customer'],
  summary: 'Customer order history',
  description:
    'Returns a paginated list of past orders for the authenticated customer, newest first. Requires a customer Bearer access token.',
  security: CUSTOMER_BEARER_SECURITY,
  request: {
    query: CustomerOrderHistoryQueryDto,
  },
  responses: {
    200: {
      description: 'Paginated customer order history',
      content: { 'application/json': { schema: successResponse(CustomerOrderHistoryResponseDto) } },
    },
    400: {
      description: 'Invalid query parameters',
      content: { 'application/json': { schema: ErrorResponseDto } },
    },
    401: {
      description: 'Authentication required',
      content: { 'application/json': { schema: ErrorResponseDto } },
    },
    403: {
      description: 'Account is deactivated',
      content: { 'application/json': { schema: ErrorResponseDto } },
    },
  },
});

customerRoutes.get(
  '/orders',
  requireCustomerAuth,
  validateRequest({ query: CustomerOrderHistoryQueryDto }),
  customerController.getCustomerOrders,
);

registry.registerPath({
  method: 'patch',
  path: '/customers/orders/{orderId}/cancel',
  tags: ['Customer'],
  summary: 'Cancel customer order',
  description:
    'Cancels a pending order that belongs to the authenticated customer. Requires a customer Bearer access token.',
  security: CUSTOMER_BEARER_SECURITY,
  request: {
    params: OrderDetailsParamsDto,
    body: {
      required: false,
      content: { 'application/json': { schema: CancelOrderDto } },
    },
  },
  responses: {
    200: {
      description: 'Order canceled',
      content: { 'application/json': { schema: successResponse(OrderDetailsResponseDto) } },
    },
    400: { description: 'Invalid order id or body', ...errorContent },
    401: { description: 'Authentication required', ...errorContent },
    403: { description: 'Account is deactivated or phone is not verified', ...errorContent },
    404: { description: 'Order not found', ...errorContent },
    409: { description: 'Order cannot be canceled in its current status', ...errorContent },
  },
});

customerRoutes.patch(
  '/orders/:orderId/cancel',
  requireCustomerAuth,
  validateRequest({ params: OrderDetailsParamsDto, body: CancelOrderDto }),
  customerController.cancelOrder,
);

registry.registerPath({
  method: 'get',
  path: '/customers/orders/{orderId}/track',
  tags: ['Customer'],
  summary: 'Track order status',
  description:
    'Returns the current status of one order that belongs to the authenticated customer. Requires a customer Bearer access token.',
  security: CUSTOMER_BEARER_SECURITY,
  request: {
    params: OrderDetailsParamsDto,
  },
  responses: {
    200: {
      description: 'Current order status',
      content: { 'application/json': { schema: successResponse(TrackOrderStatusResponseDto) } },
    },
    400: { description: 'Invalid order id', ...errorContent },
    401: { description: 'Authentication required', ...errorContent },
    403: { description: 'Account is deactivated or phone is not verified', ...errorContent },
    404: { description: 'Order not found', ...errorContent },
  },
});

customerRoutes.get(
  '/orders/:orderId/track',
  requireCustomerAuth,
  validateRequest({ params: OrderDetailsParamsDto }),
  customerController.trackOrder,
);

registry.registerPath({
  method: 'post',
  path: '/customers/orders/{orderId}/rating',
  tags: ['Customer'],
  summary: 'Rate a delivered order',
  description:
    "Creates one rating and optional comment for a delivered order owned by the authenticated customer. The restaurant's average rating is updated with it. A second rating for the same order is rejected. Requires a customer Bearer access token.",
  security: CUSTOMER_BEARER_SECURITY,
  request: {
    params: OrderDetailsParamsDto,
    body: {
      required: true,
      content: { 'application/json': { schema: RateDeliveredOrderDto } },
    },
  },
  responses: {
    201: {
      description: 'Rating created',
      content: { 'application/json': { schema: successResponse(OrderRatingResponseDto) } },
    },
    400: { description: 'Invalid order id or body', ...errorContent },
    401: { description: 'Authentication required', ...errorContent },
    403: { description: 'Account is deactivated or phone is not verified', ...errorContent },
    404: { description: 'Order not found', ...errorContent },
    409: { description: 'Order is not delivered or has already been rated', ...errorContent },
  },
});

customerRoutes.post(
  '/orders/:orderId/rating',
  requireCustomerAuth,
  validateRequest({ params: OrderDetailsParamsDto, body: RateDeliveredOrderDto }),
  customerController.rateDeliveredOrder,
);

registry.registerPath({
  method: 'put',
  path: '/customers/preferred-payment-method',
  tags: ['Customer'],
  summary: 'Set preferred payment method',
  description:
    'Sets the authenticated customer default payment method. Creates the preferred row if none exists, leaves it unchanged if it is already the same method, or replaces it if it is different. Requires a customer Bearer access token.',
  security: CUSTOMER_BEARER_SECURITY,
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: SetPreferredPaymentMethodDto } },
    },
  },
  responses: {
    200: {
      description: 'Preferred payment method set or already preferred',
      content: {
        'application/json': { schema: successResponse(SetPreferredPaymentMethodResponseDto) },
      },
    },
    400: {
      description: 'Invalid request body',
      content: { 'application/json': { schema: ErrorResponseDto } },
    },
    401: {
      description: 'Authentication required',
      content: { 'application/json': { schema: ErrorResponseDto } },
    },
    403: {
      description: 'Account is deactivated',
      content: { 'application/json': { schema: ErrorResponseDto } },
    },
    404: {
      description: 'Payment method not found or inactive',
      content: { 'application/json': { schema: ErrorResponseDto } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/customers/deactivate',
  tags: ['Customer'],
  summary: 'Deactivate customer account',
  description:
    'Sets the authenticated customer is_active to false and revokes every refresh token. Returns 409 when the customer has an order that is pending, confirmed, preparing, or on the way. Requires a customer Bearer access token.',
  security: CUSTOMER_BEARER_SECURITY,
  request: {},
  responses: {
    200: {
      description: 'Account deactivated',
      content: { 'application/json': { schema: successResponse(DeactivateAccountResponseDto) } },
    },
    401: {
      description: 'Authentication required',
      content: { 'application/json': { schema: ErrorResponseDto } },
    },
    409: {
      description: 'An order is in progress',
      content: { 'application/json': { schema: ErrorResponseDto } },
    },
  },
});

customerRoutes.post(
  '/deactivate',
  requireCustomerAuth,
  customerController.deactivateAccount,
);

customerRoutes.put(
  '/preferred-payment-method',
  requireCustomerAuth,
  validateRequest({ body: SetPreferredPaymentMethodDto }),
  customerController.setCustomerPreferredPaymentMethod,
);

export { customerRoutes };
