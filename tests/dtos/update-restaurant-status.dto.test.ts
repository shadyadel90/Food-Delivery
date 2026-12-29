import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { UpdateRestaurantStatusDto } from '../../src/dtos';
import { RestaurantStatus } from '../../src/enums';
import { RESTAURANT_ERRORS } from '../../src/errors';

describe('UpdateRestaurantStatusDto', () => {
  it('accepts every restaurant status', () => {
    for (const status of Object.values(RestaurantStatus)) {
      assert.deepEqual(UpdateRestaurantStatusDto.parse({ status }), { status });
    }
  });

  it('rejects an unknown or missing status', () => {
    for (const body of [{ status: 'opened' }, { status: null }, {}]) {
      const result = UpdateRestaurantStatusDto.safeParse(body);

      assert.equal(result.success, false);
      assert.equal(result.error?.issues[0].message, RESTAURANT_ERRORS.INVALID_STATUS);
    }
  });
});
