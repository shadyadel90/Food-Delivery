import { PlaceOrderDto } from '../../dtos';
import { Address } from '../../models';
import { CheckoutCartItem } from '../../types/cart';
import { InsertOrderItemData } from '../../types/order';

export interface PlaceOrderContext {
  customerId: number;
  input: PlaceOrderDto;

  items?: CheckoutCartItem[];
  restaurantId?: number;

  address?: Address;

  serviceFees?: string;
  totalAmount?: string;
  orderItems?: InsertOrderItemData[];
}
