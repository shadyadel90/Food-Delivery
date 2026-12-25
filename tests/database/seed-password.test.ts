import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';

let seedRestaurantCatalog: () => Promise<void>;

before(async () => {
  process.env.SEED_PASSWORD = '';
  ({ seedRestaurantCatalog } = await import('../../src/database/seeds/restaurant.seed.ts'));
});

describe('seedRestaurantCatalog', () => {
  it('stops before touching the database when SEED_PASSWORD is missing', async () => {
    await assert.rejects(() => seedRestaurantCatalog(), /Set SEED_PASSWORD/);
  });
});
