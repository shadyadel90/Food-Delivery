import { restaurantService } from '../../services/restaurant/restaurant.service';
import { BaseOrderHandler } from './base-order.handler';
import { PlaceOrderContext } from './place-order-context';

export class RestaurantHandler extends BaseOrderHandler {
  protected async process(ctx: PlaceOrderContext): Promise<void> {
    await restaurantService.getRestaurantAcceptingOrders(ctx.restaurantId!);
  }
}
