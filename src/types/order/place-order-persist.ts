import { OrderAddressSnapshotDto } from '../../dtos';
import { CheckoutCartItem } from '../cart';
import { InsertOrderItemData } from './insert-order';

export interface PlaceOrderPersistInput {
  customerId: number;
  restaurantId: number;
  addressId: number;
  paymentMethodId: number;
  /** The cart lines as the checks saw them. */
  checkedItems: CheckoutCartItem[];
  addressSnapshot: OrderAddressSnapshotDto;
  orderItems: InsertOrderItemData[];
  serviceFees: string;
  totalAmount: string;
}
