import { Repository } from 'typeorm';
import { AppDataSource } from '../database/data-source';
import { IN_PROGRESS_ORDER_STATUSES, OrderStatus } from '../enums';
import { Customer, Order, Restaurant } from '../models';
import {
  DashboardPeriod,
  OrderTotalsAggregateRaw,
  TransactionReportRow,
} from '../types/dashboard';

/** Placed-at used for order day/month windows (matches restaurant order history). */
const PLACED_AT_SQL = 'COALESCE("order"."placed_at", "order"."created_at")';

/** Cancel window: prefer cancelled_at, else placed/created. */
const CANCELLED_AT_SQL =
  'COALESCE("order"."cancelled_at", COALESCE("order"."placed_at", "order"."created_at"))';

export class DashboardRepository {
  private get orders(): Repository<Order> {
    return AppDataSource.getRepository(Order);
  }

  private get restaurants(): Repository<Restaurant> {
    return AppDataSource.getRepository(Restaurant);
  }

  private get customers(): Repository<Customer> {
    return AppDataSource.getRepository(Customer);
  }

  async countRestaurants(): Promise<number> {
    return this.restaurants.count();
  }

  async countCustomers(): Promise<number> {
    return this.customers.count();
  }

  async countActiveCustomers(): Promise<number> {
    return this.customers.count({ where: { isActive: true } });
  }

  async countOrdersPlacedInPeriod(
    period: DashboardPeriod,
    restaurantId?: number,
  ): Promise<number> {
    const qb = this.orders
      .createQueryBuilder('order')
      .where(`${PLACED_AT_SQL} >= :start`, { start: period.start })
      .andWhere(`${PLACED_AT_SQL} < :end`, { end: period.end });

    if (restaurantId !== undefined) {
      qb.andWhere('order.restaurantId = :restaurantId', { restaurantId });
    }

    return qb.getCount();
  }

  async countCancelledOrdersInPeriod(
    period: DashboardPeriod,
    restaurantId?: number,
  ): Promise<number> {
    const qb = this.orders
      .createQueryBuilder('order')
      .where('order.status = :status', { status: OrderStatus.CANCELED })
      .andWhere(`${CANCELLED_AT_SQL} >= :start`, { start: period.start })
      .andWhere(`${CANCELLED_AT_SQL} < :end`, { end: period.end });

    if (restaurantId !== undefined) {
      qb.andWhere('order.restaurantId = :restaurantId', { restaurantId });
    }

    return qb.getCount();
  }

  async countNotDeliveredOrdersPlacedInPeriod(
    period: DashboardPeriod,
    restaurantId: number,
  ): Promise<number> {
    return this.orders
      .createQueryBuilder('order')
      .where('order.restaurantId = :restaurantId', { restaurantId })
      .andWhere(`${PLACED_AT_SQL} >= :start`, { start: period.start })
      .andWhere(`${PLACED_AT_SQL} < :end`, { end: period.end })
      .andWhere('order.status IN (:...statuses)', {
        statuses: [...IN_PROGRESS_ORDER_STATUSES],
      })
      .getCount();
  }

  async aggregateOrderTotalsInPeriod(
    period: DashboardPeriod,
    restaurantId?: number,
  ): Promise<{ count: number; amount: string }> {
    const qb = this.orders
      .createQueryBuilder('order')
      .select('COUNT(*)', 'count')
      .addSelect('COALESCE(SUM("order"."total_amount"), 0)', 'amount')
      .where(`${PLACED_AT_SQL} >= :start`, { start: period.start })
      .andWhere(`${PLACED_AT_SQL} < :end`, { end: period.end })
      .andWhere('order.status != :canceled', { canceled: OrderStatus.CANCELED });

    if (restaurantId !== undefined) {
      qb.andWhere('order.restaurantId = :restaurantId', { restaurantId });
    }

    const raw = await qb.getRawOne<OrderTotalsAggregateRaw>();

    return {
      count: Number(raw?.count ?? 0),
      amount: this.formatAmount(raw?.amount ?? '0'),
    };
  }

  async findOrdersForTransactionReport(
    period: DashboardPeriod,
    restaurantId?: number,
  ): Promise<TransactionReportRow[]> {
    const qb = this.orders
      .createQueryBuilder('order')
      .select('order.orderId', 'orderId')
      .addSelect('order.restaurantId', 'restaurantId')
      .addSelect('order.customerId', 'customerId')
      .addSelect('order.status', 'status')
      .addSelect('order.totalAmount', 'totalAmount')
      .addSelect('order.serviceFees', 'serviceFees')
      .addSelect('order.placedAt', 'placedAt')
      .addSelect('order.createdAt', 'createdAt')
      .addSelect('order.cancelledAt', 'cancelledAt')
      .where(`${PLACED_AT_SQL} >= :start`, { start: period.start })
      .andWhere(`${PLACED_AT_SQL} < :end`, { end: period.end })
      .orderBy(PLACED_AT_SQL, 'ASC')
      .addOrderBy('order.orderId', 'ASC');

    if (restaurantId !== undefined) {
      qb.andWhere('order.restaurantId = :restaurantId', { restaurantId });
    }

    const rows = await qb.getRawMany<{
      orderId: string | number;
      restaurantId: string | number;
      customerId: string | number;
      status: string | null;
      totalAmount: string | null;
      serviceFees: string;
      placedAt: Date | string | null;
      createdAt: Date | string;
      cancelledAt: Date | string | null;
    }>();

    return rows.map((row) => ({
      orderId: Number(row.orderId),
      restaurantId: Number(row.restaurantId),
      customerId: Number(row.customerId),
      status: row.status,
      totalAmount: row.totalAmount,
      serviceFees: row.serviceFees ?? '0.00',
      placedAt: row.placedAt ? new Date(row.placedAt) : null,
      createdAt: new Date(row.createdAt),
      cancelledAt: row.cancelledAt ? new Date(row.cancelledAt) : null,
    }));
  }

  private formatAmount(value: string | number): string {
    const amount = Number(value);

    if (!Number.isFinite(amount)) {
      return '0.00';
    }

    return amount.toFixed(2);
  }
}

export const dashboardRepository = new DashboardRepository();
