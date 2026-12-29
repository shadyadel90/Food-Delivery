import { AppError, ORDER_ERRORS } from '../../errors';
import { cartService } from '../../services/cart.service';
import { BaseOrderHandler } from './base-order.handler';
import { PlaceOrderContext } from './place-order-context';

export class CartHandler extends BaseOrderHandler {
  protected async process(ctx: PlaceOrderContext): Promise<void> {
    const cartWithItems = await cartService.getCartWithItemsByCustomerId(ctx.customerId);

    if (!cartWithItems) {
      throw AppError.badRequest(ORDER_ERRORS.EMPTY_CART);
    }

    const hasUnavailableItems = cartWithItems.items.some((item) => !item.isAvailable);
    if (hasUnavailableItems) {
      throw AppError.badRequest(ORDER_ERRORS.ITEMS_UNAVAILABLE);
    }

    ctx.items = cartWithItems.items;
    ctx.restaurantId = cartWithItems.items[0].restaurantId;
  }
}
