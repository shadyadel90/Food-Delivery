import { randomUUID } from 'crypto';
import type { EntityManager } from 'typeorm';
import { OrderAddressSnapshotDto, PlaceOrderDto } from '../dtos';
import { OrderStatus, PaymentStatus, TransactionStatus } from '../enums';
import { AppError, CART_ERRORS, ORDER_ERRORS } from '../errors';
import { Address, Order } from '../models';
import { buildPlaceOrderChain } from '../handlers/place-order';
import { orderRepository } from '../repositories/order.repository';
import { CartItemResponse, CheckoutCartItem } from '../types/cart';
import {
  InsertOrderItemData,
  ListCustomerOrdersQuery,
  ListCustomerOrdersResult,
  ListRestaurantOrdersQuery,
  ListRestaurantOrdersResult,
  PlaceOrderPersistInput,
} from '../types/order';
import { PAGINATION_DEFAULTS, toPaginationParams } from '../types/shared';
import { MAX_MONEY } from '../shared/money';
import { cartService } from './cart.service';
import { transactionService } from './transaction.service';

const RESTAURANT_STATUS_TRANSITIONS = new Set<string>([
  `${OrderStatus.PENDING}->${OrderStatus.CONFIRMED}`,
  `${OrderStatus.CONFIRMED}->${OrderStatus.PREPARING}`,
  `${OrderStatus.PREPARING}->${OrderStatus.ON_THE_WAY}`,
  `${OrderStatus.ON_THE_WAY}->${OrderStatus.DELIVERED}`,
]);

export class OrderService {
  async getSummary(customerId: number): Promise<CartItemResponse[]> {
    const result = await cartService.viewCart(customerId);

    if (!result) {
      throw AppError.notFound(CART_ERRORS.CART_NOT_FOUND);
    }

    if (result.items.length === 0) {
      throw AppError.unprocessable(CART_ERRORS.EMPTY_CART);
    }

    return result.items;
  }

  async placeOrder(
    customerId: number,
    input: PlaceOrderDto,
  ): Promise<{ order: Order; items: InsertOrderItemData[] }> {
    const chain = buildPlaceOrderChain();
    const ctx = await chain.handle({ customerId, input });

    const order = await this.persistPlacedOrder({
      customerId: ctx.customerId,
      restaurantId: ctx.restaurantId!,
      addressId: ctx.address!.addressId,
      paymentMethodId: ctx.input.paymentMethodId,
      checkedItems: ctx.items!,
      addressSnapshot: this.buildAddressSnapshot(ctx.address!),
      orderItems: ctx.orderItems!,
      serviceFees: ctx.serviceFees!,
      totalAmount: ctx.totalAmount!,
    });

    return { order, items: ctx.orderItems! };
  }

  async getOrderDetails(customerId: number, orderId: number): Promise<Order> {
    return this.getOrderByIdAndCustomerId(customerId, orderId);
  }

  async CustomerhasInProgressOrder(customerId: number): Promise<boolean> {
    return orderRepository.customerHasInProgressOrder(customerId);
  }

  async getCustomerOrders(
    customerId: number,
    query: ListCustomerOrdersQuery,
  ): Promise<ListCustomerOrdersResult> {
    const page = query.page ?? PAGINATION_DEFAULTS.PAGE;
    const limit = query.limit ?? PAGINATION_DEFAULTS.LIMIT;
    const pagination = toPaginationParams({ page, limit });

    const { rows, total } = await orderRepository.getOrdersByCustomerId({
      customerId,
      status: query.status,
      ...pagination,
    });

    return {
      customerId,
      orders: rows,
      page,
      limit,
      total,
    };
  }

  async cancelByCustomer(customerId: number, orderId: number, reason?: string): Promise<Order> {
    const order = await this.requireCustomerOrder(customerId, orderId);
    this.assertCustomerMayCancel(order);

    return this.persistCancellation(order, 'customer', reason);
  }

  async cancelByRestaurant(restaurantId: number, orderId: number, reason?: string): Promise<Order> {
    const order = await this.requireRestaurantOrder(restaurantId, orderId);
    this.assertRestaurantMayCancel(order);

    return this.persistCancellation(order, 'restaurant', reason);
  }

  async updateRestaurantOrderStatus(
    restaurantId: number,
    orderId: number,
    status: OrderStatus,
  ): Promise<Order> {
    const order = await this.requireRestaurantOrder(restaurantId, orderId);
    this.assertRestaurantStatusTransition(order.status, status);

    const confirmedAt =
      status === OrderStatus.CONFIRMED && !order.confirmedAt ? new Date() : undefined;

    return orderRepository.runInTransaction(async (manager) => {
      const moved = await orderRepository.updateStatusById(
        order.orderId,
        order.status,
        { status, confirmedAt },
        manager,
      );

      if (!moved) {
        throw AppError.conflict(ORDER_ERRORS.INVALID_STATUS_TRANSITION);
      }

      await orderRepository.insertTrackingOrder(order.orderId, status, new Date(), manager);

      order.status = status;

      if (confirmedAt) {
        order.confirmedAt = confirmedAt;
      }

      return order;
    });
  }

  async listForRestaurant(
    restaurantId: number,
    query: ListRestaurantOrdersQuery,
  ): Promise<ListRestaurantOrdersResult> {
    const { rows, total } = await orderRepository.findByRestaurantId({
      restaurantId,
      status: query.status,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    });

    return {
      restaurantId,
      orders: rows,
      page: query.page,
      limit: query.limit,
      total,
    };
  }

  private assertCustomerMayCancel(order: Order): void {
    if (order.status !== OrderStatus.PENDING) {
      throw AppError.conflict(ORDER_ERRORS.NOT_CANCELABLE);
    }
  }

  private assertRestaurantMayCancel(order: Order): void {
    if (order.status !== OrderStatus.PENDING && order.status !== OrderStatus.CONFIRMED) {
      throw AppError.conflict(ORDER_ERRORS.NOT_CANCELABLE);
    }
  }

  private assertRestaurantStatusTransition(current: OrderStatus, next: OrderStatus): void {
    if (!RESTAURANT_STATUS_TRANSITIONS.has(`${current}->${next}`)) {
      throw AppError.conflict(ORDER_ERRORS.INVALID_STATUS_TRANSITION);
    }
  }

  private async requireCustomerOrder(customerId: number, orderId: number): Promise<Order> {
    return this.getOrderByIdAndCustomerId(customerId, orderId);
  }

  private async requireRestaurantOrder(restaurantId: number, orderId: number): Promise<Order> {
    const order = await orderRepository.findByIdAndRestaurantId(orderId, restaurantId);

    if (!order) {
      throw AppError.notFound(ORDER_ERRORS.NOT_FOUND);
    }

    return order;
  }

  private async persistCancellation(
    order: Order,
    cancelledBy: 'customer' | 'restaurant',
    reason: string | undefined,
  ): Promise<Order> {
    const cancelledAt = new Date();
    const cancellationInfo = {
      cancelledBy,
      reason: reason ?? null,
    };

    await orderRepository.runInTransaction(async (manager) => {
      const canceled = await orderRepository.markCanceledById(
        order.orderId,
        order.status,
        { cancelledAt, cancellationInfo },
        manager,
      );

      if (!canceled) {
        throw AppError.conflict(ORDER_ERRORS.NOT_CANCELABLE);
      }

      await this.recordCancellationTracking(order.orderId, cancelledAt, manager);
      await transactionService.cancelPendingPayments(order.orderId, manager);
    });

    order.status = OrderStatus.CANCELED;
    order.cancelledAt = cancelledAt;
    order.cancellationInfo = cancellationInfo;

    return order;
  }

  private async recordCancellationTracking(
    orderId: number,
    cancelledAt: Date,
    manager: EntityManager,
  ): Promise<void> {
    await orderRepository.insertTrackingOrder(orderId, OrderStatus.CANCELED, cancelledAt, manager);
  }

  private async getOrderByIdAndCustomerId(customerId: number, orderId: number): Promise<Order> {
    const order = await orderRepository.getOrderByIdAndCustomerId(orderId, customerId);

    if (!order) {
      throw AppError.notFound(ORDER_ERRORS.NOT_FOUND);
    }

    return order;
  }

  private buildAddressSnapshot(address: Address): OrderAddressSnapshotDto {
    return {
      addressId: address.addressId,
      label: address.label,
      city: address.city,
      area: address.area,
      street: address.street,
      building: address.building,
      floor: address.floor,
    };
  }

  private async persistPlacedOrder(input: PlaceOrderPersistInput): Promise<Order> {
    const order = await orderRepository.runInTransaction(async (manager) => {
      const cart = await cartService.lockCart(input.customerId, manager);

      if (await cartService.refreshChangedPrices(cart.cartId, manager)) {
        // Returning instead of throwing commits the new prices, so the cart shows them.
        return null;
      }

      await this.checkCartIsUnchanged(input, manager);
      this.checkOrderTotal(input.totalAmount);
      await cartService.clearCartLines(cart.cartId, manager);

      return this.writePlacedOrder(manager, input);
    });

    if (!order) {
      throw AppError.conflict(ORDER_ERRORS.PRICE_CHANGED);
    }

    return order;
  }

  private async writePlacedOrder(
    manager: EntityManager,
    input: PlaceOrderPersistInput,
  ): Promise<Order> {
    const placedAt = new Date();
    const order = await orderRepository.insertOrder(
      {
        customerId: input.customerId,
        restaurantId: input.restaurantId,
        addressId: input.addressId,
        paymentMethodId: input.paymentMethodId,
        status: OrderStatus.PENDING,
        paymentStatus: PaymentStatus.PENDING,
        deliveryAddressSnapshot: { ...input.addressSnapshot },
        serviceFees: input.serviceFees,
        totalAmount: input.totalAmount,
        placedAt,
      },
      manager,
    );

    await orderRepository.insertOrderItems(order.orderId, input.orderItems, manager);
    await orderRepository.insertTrackingOrder(
      order.orderId,
      OrderStatus.PENDING,
      placedAt,
      manager,
    );
    await transactionService.insertPayment(
      {
        customerId: input.customerId,
        paymentMethodId: input.paymentMethodId,
        orderId: order.orderId,
        amount: input.totalAmount,
        idempotencyKey: randomUUID(),
        status: TransactionStatus.PENDING,
      },
      manager,
    );

    return order;
  }

  /**
   * The checks ran before the cart was locked. A second tap finds the cart empty here, and an
   * edit in between shows as different lines. Either way nothing is written.
   */
  private checkOrderTotal(totalAmount: string): void {
    if (Number(totalAmount) > MAX_MONEY) {
      throw AppError.badRequest(ORDER_ERRORS.TOTAL_TOO_LARGE);
    }
  }

  private async checkCartIsUnchanged(
    input: PlaceOrderPersistInput,
    manager: EntityManager,
  ): Promise<void> {
    const current = await cartService.getCartWithItemsByCustomerId(input.customerId, manager);

    if (!this.haveSameLines(input.checkedItems, current?.items ?? [])) {
      throw AppError.conflict(ORDER_ERRORS.CART_CHANGED);
    }
  }

  private haveSameLines(checked: CheckoutCartItem[], current: CheckoutCartItem[]): boolean {
    return (
      checked.length === current.length &&
      checked.every(
        (line, index) =>
          line.itemId === current[index].itemId &&
          line.quantity === current[index].quantity &&
          line.unitPrice === current[index].unitPrice &&
          line.isAvailable === current[index].isAvailable,
      )
    );
  }
}

export const orderService = new OrderService();
