import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { OrderStatus, PaymentStatus } from '../enums';
import { Address } from './address.entity';
import { Customer } from './customer.entity';
import { OrderItem } from './order-item.entity';
import { OrderTracking } from './order-tracking.entity';
import { PaymentMethod } from './payment-method.entity';
import { Rating } from './rating.entity';
import { Restaurant } from './restaurant.entity';
import { Transaction } from './transaction.entity';

@Entity({ name: 'order' })
@Index(['orderId', 'createdAt'])
@Index(['customer', 'createdAt'])
@Index(['status', 'createdAt'])
@Index(['restaurantId', 'createdAt'])
// Expression indexes on COALESCE(...) — TypeORM cannot express these, so the
// DDL lives in migration AddOrderWindowExpressionIndexes and `synchronize: false`
// stops schema compare from dropping them. Guarded by pnpm perf:explain;
// rationale: scripts/perf/diagnosis.md.
@Index('IDX_order_placed_effective', { synchronize: false })
@Index('IDX_order_cancelled_effective', { synchronize: false })
export class Order {
  @PrimaryGeneratedColumn({ name: 'order_id', type: 'int' })
  orderId: number;

  @Column({ name: 'restaurant_id', type: 'int' })
  restaurantId: number;

  @ManyToOne(() => Restaurant, (restaurant) => restaurant.orders, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'restaurant_id' })
  restaurant: Restaurant;

  @Column({ name: 'customer_id', type: 'int' })
  customerId: number;

  @ManyToOne(() => Customer, (customer) => customer.orders, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'customer_id' })
  customer: Customer;

  @Column({ name: 'address_id', type: 'int' })
  addressId: number;

  @ManyToOne(() => Address, (address) => address.orders, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'address_id' })
  address: Address;

  @Column({ name: 'payment_method_id', type: 'int' })
  paymentMethodId: number;

  @ManyToOne(() => PaymentMethod, (method) => method.orders, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'payment_method_id' })
  paymentMethod: PaymentMethod;

  @Column({
    type: 'enum',
    enum: OrderStatus,
    // Deliberately no `enumName`, even though order-tracking shares the type.
    // TypeORM's column reader reports enumName as undefined when the DB type
    // equals its auto-built default (<table>_<column>_enum = order_status_enum
    // here), so declaring it explicitly made findChangedColumns flag `status`
    // as changed on every compare — and updateExistColumns →
    // dropColumnCompositeIndices then silently dropped
    // IDX_order_cancelled_effective from migration:generate output (no
    // synchronize:false exemption on that path). The type name is unchanged:
    // TypeORM builds "order_status_enum" by default. Rationale: scripts/perf/diagnosis.md.
    nullable: true,
  })
  status: OrderStatus;

  @Column({
    name: 'payment_status',
    type: 'enum',
    enum: PaymentStatus,
    enumName: 'payment_status_enum',
    nullable: true,
  })
  paymentStatus: PaymentStatus

  @Column({ name: 'delivery_address_snapshot', type: 'jsonb' })
  deliveryAddressSnapshot: Record<string, unknown>;

  @Column({ name: 'confirmed_at', type: 'timestamp', nullable: true })
  confirmedAt: Date | null;


  @Column({ name: 'cancelled_at', type: 'timestamp', nullable: true })
  cancelledAt: Date | null;

  @Column({
    name: 'service_fees',
    type: 'decimal',
    precision: 5,
    scale: 2,
    default: '0.00',
  })
  serviceFees: string

  @Column({
    name: 'total_amount',
    type: 'decimal',
    precision: 10,
    scale: 2,
    nullable: true,
  })
  totalAmount: string;

  @Column({ name: 'placed_at', type: 'timestamp', nullable: true })
  placedAt: Date;

  @Column({ name: 'cancellation_info', type: 'jsonb', nullable: true })
  cancellationInfo: Record<string, unknown> | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp', nullable: true })
  updatedAt: Date;

  @OneToMany(() => OrderTracking, (tracking) => tracking.order)
  trackings: OrderTracking[];

  @OneToMany(() => OrderItem, (orderItem) => orderItem.order)
  orderItems: OrderItem[];

  @OneToMany(() => Rating, (rating) => rating.order)
  ratings: Rating[];

  @OneToMany(() => Transaction, (transaction) => transaction.order)
  transactions: Transaction[];
}
