import { EntityManager, QueryFailedError, Repository } from 'typeorm';
import { AppDataSource } from '../database/data-source';
import { Cart, CartItem, MenuItem } from '../models';
import { isOrderable } from '../shared/menu-item';
import { toMoney } from '../shared/money';
import { CartItemResponse, CheckoutCartItem, InsertCartLineData } from '../types/cart';

/** PostgreSQL's code for a number that does not fit its column. */
const NUMERIC_VALUE_OUT_OF_RANGE = '22003';

export class CartRepository {
  private carts(manager?: EntityManager): Repository<Cart> {
    return (manager ?? AppDataSource.manager).getRepository(Cart);
  }

  private cartItems(manager?: EntityManager): Repository<CartItem> {
    return (manager ?? AppDataSource.manager).getRepository(CartItem);
  }

  async runInTransaction<T>(work: (manager: EntityManager) => Promise<T>): Promise<T> {
    return AppDataSource.manager.transaction(work);
  }

  async findByCustomerId(customerId: number): Promise<Cart | null> {
    return this.carts().findOne({ where: { customerId } });
  }

  /**
   * Holds the customer's cart row until the transaction ends. Everything that changes cart
   * lines takes this lock first, so changes to one cart run one after another.
   */
  async lockByCustomerId(customerId: number, manager: EntityManager): Promise<Cart | null> {
    return this.carts(manager).findOne({
      where: { customerId },
      lock: { mode: 'pessimistic_write' },
    });
  }

  /** Does nothing when the customer already has a cart, also when another request just made it. */
  async insertCustomerCart(customerId: number, manager?: EntityManager): Promise<void> {
    await this.carts(manager)
      .createQueryBuilder()
      .insert()
      .values({ customerId })
      .orIgnore()
      .execute();
  }

  async findItemById(itemId: number, manager: EntityManager): Promise<MenuItem | null> {
    return manager.getRepository(MenuItem).findOne({
      where: { itemId },
      relations: { menu: true, categories: true },
    });
  }

  async findItemsByCartId(cartId: number, manager: EntityManager): Promise<CartItem[]> {
    return this.cartItems(manager).find({ where: { cartId } });
  }

  async findCartItem(
    cartId: number,
    itemId: number,
    manager: EntityManager,
  ): Promise<CartItem | null> {
    return this.cartItems(manager).findOne({ where: { cartId, itemId } });
  }

  async insertItem(data: InsertCartLineData, manager: EntityManager): Promise<void> {
    const cartItems = this.cartItems(manager);

    await cartItems.save(cartItems.create(data));
  }

  async updateItemQuantity(
    cartItemId: number,
    price: string,
    quantity: number,
    manager: EntityManager,
  ): Promise<void> {
    const totalPrice = toMoney(Number(price) * quantity);

    await this.cartItems(manager).update({ cartItemId }, { quantity, totalPrice });
  }

  async removeItem(cartItemId: number, manager: EntityManager): Promise<void> {
    await this.cartItems(manager).delete({ cartItemId });
  }

  async getCartItems(cartId: number, manager?: EntityManager): Promise<CartItemResponse[]> {
    const rows = await this.cartItems(manager)
      .createQueryBuilder('cartItem')
      .innerJoin('cartItem.item', 'item')
      .select([
        'cartItem.cartItemId AS "cartItemId"',
        'cartItem.itemId AS "itemId"',
        'cartItem.restaurantId AS "restaurantId"',
        'cartItem.quantity AS "quantity"',
        'cartItem.price AS "price"',
        'cartItem.totalPrice AS "totalPrice"',
        'item.name AS "name"',
      ])
      .where('cartItem.cartId = :cartId', { cartId })
      .orderBy('cartItem.cartItemId', 'ASC')
      .getRawMany<Record<string, string | number>>();

    return rows.map((row) => ({
      cartItemId: Number(row.cartItemId),
      itemId: Number(row.itemId),
      restaurantId: Number(row.restaurantId),
      name: String(row.name),
      price: Number(row.price),
      quantity: Number(row.quantity),
      totalPrice: Number(row.totalPrice),
    }));
  }

  async getCartWithItemsByCustomerId(
    customerId: number,
    manager?: EntityManager,
  ): Promise<{ cart: Cart; items: CheckoutCartItem[] } | null> {
    const cart = await this.carts(manager)
      .createQueryBuilder('cart')
      .leftJoinAndSelect('cart.cartItems', 'cartItem')
      .leftJoinAndSelect('cartItem.item', 'item')
      .leftJoinAndSelect('item.menu', 'menu')
      .leftJoinAndSelect('item.categories', 'category')
      .where('cart.customerId = :customerId', { customerId })
      .orderBy('cartItem.cartItemId', 'ASC')
      .getOne();

    if (!cart) {
      return null;
    }

    const items = this.toCheckoutItems(cart.cartItems ?? []);

    if (items.length === 0) {
      return null;
    }

    return { cart, items };
  }

  /**
   * Moves every line whose dish has a new price to that price, and returns how many moved.
   * One UPDATE, so the comparison and the write see the same menu price.
   * Returns null when a new line total does not fit its column. PostgreSQL has then aborted
   * the transaction, so the caller must roll it back.
   */
  async refreshChangedPrices(cartId: number, manager: EntityManager): Promise<number | null> {
    try {
      return await this.moveLinesToCurrentPrices(cartId, manager);
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === NUMERIC_VALUE_OUT_OF_RANGE
      ) {
        return null;
      }

      throw error;
    }
  }

  private async moveLinesToCurrentPrices(cartId: number, manager: EntityManager): Promise<number> {
    const [, changed] = (await manager.query(
      `UPDATE "cart_item" "line"
       SET "price" = "item"."price",
           "total_price" = "item"."price" * "line"."quantity",
           "updated_at" = CURRENT_TIMESTAMP
       FROM "menu_item" "item"
       WHERE "item"."item_id" = "line"."item_id"
         AND "item"."deleted_at" IS NULL
         AND "line"."cart_id" = $1
         AND "line"."price" <> "item"."price"`,
      [cartId],
    )) as [unknown[], number];

    return changed;
  }

  async clearCart(cartId: number, manager: EntityManager): Promise<void> {
    await this.cartItems(manager).delete({ cartId });
  }

  private toCheckoutItems(cartItems: CartItem[]): CheckoutCartItem[] {
    return cartItems.flatMap((cartItem) => {
      if (!cartItem.item) {
        return [];
      }

      return [
        {
          itemId: cartItem.itemId,
          restaurantId: cartItem.restaurantId,
          name: cartItem.item.name,
          unitPrice: Number(cartItem.price),
          quantity: cartItem.quantity,
          totalPrice: Number(cartItem.totalPrice),
          isAvailable: isOrderable(cartItem.item),
        },
      ];
    });
  }
}

export const cartRepository = new CartRepository();
