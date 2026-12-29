import { OpenApiGeneratorV3 } from '@asteasolutions/zod-to-openapi';
import { env } from '../config';
import { CUSTOMER_BEARER_SECURITY, registry } from './registry';

export const buildOpenApiDocument = () =>
  new OpenApiGeneratorV3(registry.definitions).generateDocument({
    openapi: '3.0.3',
    info: {
      title: 'Food Delivery API',
      version: '1.0.0',
      description:
        'Food delivery API. Customer endpoints require a Bearer access token from login or verify-phone. Restaurant management endpoints require a restaurant admin token from /restaurants/login. Platform dashboard endpoints require an admin token from /admin/login (seeded admin: +970599000000 with the SEED_PASSWORD from .env). Use Authorize in Swagger, then try those routes. Any endpoint answers a malformed request body or URL with 400, a body that is too large with 413, and an unsupported body charset or encoding with 415.',
    },
    servers: [{ url: env.apiPrefix, description: 'Current API prefix' }],
    security: CUSTOMER_BEARER_SECURITY,
    tags: [
      { name: 'Health', description: 'Process and database health' },
      { name: 'Auth', description: 'Customer registration, verification, and login' },
      { name: 'Admin Auth', description: 'Platform admin login, refresh, and logout' },
      { name: 'Restaurant Auth', description: 'Restaurant admin login, refresh, and logout' },
      { name: 'Addresses', description: 'Customer delivery addresses' },
      { name: 'Cart', description: 'Shopping cart' },
      { name: 'Order', description: 'Customer orders' },
      { name: 'Restaurant & Menu Management', description: 'Register restaurants and create their menus' },
      {
        name: 'Dashboard',
        description:
          'System metrics (admin) and restaurant metrics/reports (restaurant admin). Transactions = order count + sum(totalAmount).',
      },
    ],
  });

