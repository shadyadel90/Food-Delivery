export type TransactionMetrics = {
  /** Orders in the period, cancelled ones left out (payment_transaction is not used — never reaches PAID). */
  transactionCount: number;
  /** Sum of order.totalAmount over the same orders. */
  transactionAmount: string;
};

export type SystemDashboardMetrics = {
  restaurantCount: number;
  customerCount: number;
  /** Customers with Customer.isActive === true (account flag). */
  activeCustomerCount: number;
  dailyOrdersCount: number;
  monthlyOrdersCount: number;
  dailyCancelledOrdersCount: number;
  monthlyCancelledOrdersCount: number;
  dailyTransactions: TransactionMetrics;
  monthlyTransactions: TransactionMetrics;
};

export type RestaurantDashboardMetrics = {
  dailyOrdersCount: number;
  /** Placed today and still open: status NOT IN (delivered, canceled, failed). */
  dailyOrdersNotDeliveredCount: number;
  monthlyOrdersCount: number;
  dailyCancelledOrdersCount: number;
  monthlyCancelledOrdersCount: number;
  dailyTransactions: TransactionMetrics;
  monthlyTransactions: TransactionMetrics;
};

export type DashboardPeriod = {
  start: Date;
  end: Date;
};

export type DashboardMetricsQuery = {
  /** UTC calendar day YYYY-MM-DD; defaults to today UTC. */
  date?: string;
  /** UTC calendar month YYYY-MM; defaults to current month UTC. */
  month?: string;
};
