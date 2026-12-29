import { Router } from 'express';
import { adminAuthController } from '../controllers/admin-auth.controller';
import { PUBLIC_ROUTE_SECURITY, registry } from '../docs/registry';
import {
  AdminAuthSessionResponseDto,
  ErrorResponseDto,
  LoginDto,
  LogoutResponseDto,
  RefreshTokenDto,
  successResponse,
} from '../dtos';
import { strictAuthLimiters, validateRequest } from '../middlewares';

const adminRoutes = Router();

const errorContent = { 'application/json': { schema: ErrorResponseDto } };

registry.registerPath({
  method: 'post',
  path: '/admin/login',
  tags: ['Admin Auth'],
  summary: 'Platform admin login',
  description:
    'Authenticates a platform admin (or super_admin) with phone number and password. Seeded admin: +970599000000 with the SEED_PASSWORD from .env.',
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
      content: { 'application/json': { schema: successResponse(AdminAuthSessionResponseDto) } },
    },
    400: { description: 'Invalid request body', content: errorContent },
    401: { description: 'Invalid credentials or not an admin', content: errorContent },
    429: { description: 'Too many requests', content: errorContent },
  },
});

adminRoutes.post('/login', ...strictAuthLimiters, validateRequest({ body: LoginDto }), adminAuthController.login);

registry.registerPath({
  method: 'post',
  path: '/admin/refresh',
  tags: ['Admin Auth'],
  summary: 'Refresh platform admin session',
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
      content: { 'application/json': { schema: successResponse(AdminAuthSessionResponseDto) } },
    },
    400: { description: 'Invalid request body', content: errorContent },
    401: { description: 'Refresh token is invalid, expired, or not an admin', content: errorContent },
    429: { description: 'Too many requests', content: errorContent },
  },
});

adminRoutes.post('/refresh', ...strictAuthLimiters, validateRequest({ body: RefreshTokenDto }), adminAuthController.refresh);

registry.registerPath({
  method: 'post',
  path: '/admin/logout',
  tags: ['Admin Auth'],
  summary: 'Log out the current platform admin session',
  description:
    'Revokes the presented refresh token. An already revoked or expired token still returns 200.',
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
      content: { 'application/json': { schema: LogoutResponseDto } },
    },
    400: { description: 'Invalid request body', content: errorContent },
    401: { description: 'Refresh token is invalid or expired', content: errorContent },
    429: { description: 'Too many requests', content: errorContent },
  },
});

adminRoutes.post('/logout', ...strictAuthLimiters, validateRequest({ body: RefreshTokenDto }), adminAuthController.logout);

export { adminRoutes };
