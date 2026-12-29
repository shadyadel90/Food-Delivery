import { register } from 'node:module';

register(new URL('./loader.mjs', import.meta.url));
import 'reflect-metadata';

process.env.NODE_ENV ??= 'test';
process.env.DATABASE_HOST ??= 'localhost';
process.env.DATABASE_PORT ??= '5432';
process.env.DATABASE_USER ??= 'food_delivery';
process.env.DATABASE_PASSWORD ??= 'food_delivery';
process.env.DATABASE_NAME ??= 'food_delivery';
process.env.JWT_ACCESS_SECRET ??= 'test_access_secret_must_be_32_chars';
process.env.JWT_REFRESH_SECRET ??= 'test_refresh_secret_must_be_32_chars';
process.env.DEVICE_ID_SECRET ??= 'test_device_id_secret_must_be_32_chars';
