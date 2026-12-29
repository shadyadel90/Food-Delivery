import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Cart } from './cart.entity';
import { MenuItem } from '../menu-item.entity';
import { Restaurant } from '../restaurant.entity';

@Entity({ name: 'cart_item' })
// Explicit name so the migration and TypeORM's schema comparison (by name)
// agree — the default naming strategy would emit a hashed IDX_ name.
@Index('IDX_cart_item_cart_id', ['cartId'])
export class CartItem {
  @PrimaryGeneratedColumn({ name: 'cart_item_id', type: 'int' })
  cartItemId: number;

  @Column({ name: 'cart_id', type: 'int' })
  cartId: number;

  @ManyToOne(() => Cart, (cart) => cart.cartItems, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'cart_id' })
  cart: Cart;

  @Column({ name: 'restaurant_id', type: 'int' })
  restaurantId: number;

  @ManyToOne(() => Restaurant, (restaurant) => restaurant.cartItems, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'restaurant_id' })
  restaurant: Restaurant;

  @Column({ name: 'item_id', type: 'int' })
  itemId: number;

  @ManyToOne(() => MenuItem, (menuItem) => menuItem.cartItems, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'item_id' })
  item: MenuItem;

  @Column({ type: 'int' })
  quantity: number;

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  price: string;

  @Column({ name: 'total_price', type: 'decimal', precision: 10, scale: 2 })
  totalPrice: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp', nullable: true })
  updatedAt: Date | null;
}
