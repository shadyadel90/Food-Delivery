import '../../docs/extend-zod';
import { z } from 'zod';

export const TransactionMetricsDto = z
  .object({
    transactionCount: z.number().int().openapi({
      description: 'Count of orders in the period, cancelled ones left out (treated as transactions)',
      example: 12,
    }),
    transactionAmount: z.string().openapi({
      description: 'Sum of order.totalAmount over the same orders',
      example: '450.00',
    }),
  })
  .openapi('TransactionMetrics');

export const SystemDashboardResponseDto = z
  .object({
    restaurantCount: z.number().int().openapi({ example: 2 }),
    customerCount: z.number().int().openapi({ example: 10 }),
    activeCustomerCount: z.number().int().openapi({
      description: 'Customers with isActive === true',
      example: 8,
    }),
    dailyOrdersCount: z.number().int().openapi({ example: 5 }),
    monthlyOrdersCount: z.number().int().openapi({ example: 40 }),
    dailyCancelledOrdersCount: z.number().int().openapi({ example: 1 }),
    monthlyCancelledOrdersCount: z.number().int().openapi({ example: 3 }),
    dailyTransactions: TransactionMetricsDto,
    monthlyTransactions: TransactionMetricsDto,
  })
  .openapi('SystemDashboardResponse');

export type SystemDashboardResponseDto = z.infer<typeof SystemDashboardResponseDto>;

export const RestaurantDashboardResponseDto = z
  .object({
    dailyOrdersCount: z.number().int().openapi({ example: 5 }),
    dailyOrdersNotDeliveredCount: z.number().int().openapi({
      description: 'Orders placed today that are still open (not delivered/canceled/failed)',
      example: 2,
    }),
    monthlyOrdersCount: z.number().int().openapi({ example: 40 }),
    dailyCancelledOrdersCount: z.number().int().openapi({ example: 1 }),
    monthlyCancelledOrdersCount: z.number().int().openapi({ example: 3 }),
    dailyTransactions: TransactionMetricsDto,
    monthlyTransactions: TransactionMetricsDto,
  })
  .openapi('RestaurantDashboardResponse');

export type RestaurantDashboardResponseDto = z.infer<typeof RestaurantDashboardResponseDto>;
