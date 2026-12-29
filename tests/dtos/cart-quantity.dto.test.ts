import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AddCartItemDto } from '../../src/dtos/cart/add-cart-item.dto';
import { EditCartItemDto } from '../../src/dtos/cart/edit-cart-item.dto';
import { CART_ERRORS } from '../../src/errors';

describe('cart quantity limit', () => {
  it('accepts 99 when adding and editing', () => {
    assert.equal(AddCartItemDto.parse({ itemId: 1, quantity: 99 }).quantity, 99);
    assert.equal(EditCartItemDto.parse({ quantity: 99 }).quantity, 99);
  });

  for (const quantity of [100, 100_000, 1e12]) {
    it(`refuses ${quantity} when adding and editing`, () => {
      for (const result of [
        AddCartItemDto.safeParse({ itemId: 1, quantity }),
        EditCartItemDto.safeParse({ quantity }),
      ]) {
        assert.equal(result.success, false);
        assert.equal(result.error?.issues[0].message, CART_ERRORS.QUANTITY_TOO_LARGE);
      }
    });
  }
});
