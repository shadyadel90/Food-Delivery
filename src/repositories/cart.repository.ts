import { EntityManager, Repository } from 'typeorm';
import { AppDataSource } from '../database/data-source';
import { Cart, CartItem, MenuItem } from '../models';
import { isOrderable } from '../shared/menu-item';
import { CartItemResponse, CheckoutCartItem, InsertCartLineData } from '../types/cart';

export class CartRepository {
  private get carts(): Repository<Cart> {
    return AppDataSource.getRepository(Cart);
  }

  private get cartItems(): Repository<CartItem> {
    return AppDataSource.getRepository(CartItem);
  }

  private get items(): Repository<MenuItem> {
    return AppDataSource.getRepository(MenuItem);
  }

  async findByCustomerId(customerId: number): Promise<Cart | null> {
    return this.carts.findOne({ where: { customerId } });
  }

  async insertCustomerCart(customerId: number): Promise<Cart> {
    return this.carts.save(this.carts.create({ customerId }));
  }

  async findItemById(itemId: number): Promise<MenuItem | null> {
    return this.items.findOne({
      where: { itemId },
      relations: { menu: true, categories: true },
    });
  }

  async findItemsByCartId(cartId: number): Promise<CartItem[]> {
    return this.cartItems.find({ where: { cartId } });
  }

  async saveItem(cartItem: CartItem): Promise<CartItem> {
    return this.cartItems.save(cartItem);
  }

  async insertItem(data: InsertCartLineData): Promise<CartItem> {
    const [saved] = await this.cartItems.save([this.cartItems.create(data)]);
    return saved;
  }

  async getCartByCustomerIdWithItem(customerId: number, itemId: number): Promise<Cart | null> {
    return this.carts
      .createQueryBuilder('cart')
      .leftJoinAndSelect('cart.cartItems', 'cartItem', 'cartItem.itemId = :itemId', { itemId })
      .where('cart.customerId = :customerId', { customerId })
      .getOne();
  }

  async updateItemQuantity(cartItemId: number, price: string, quantity: number): Promise<void> {
    const totalPrice = (Number(price) * quantity).toFixed(2);

    await this.cartItems.update({ cartItemId }, { quantity, totalPrice });
  }

  async removeItem(cartItemId: number): Promise<void> {
    await this.cartItems.delete({ cartItemId });
  }

  async getCartItems(cartId: number): Promise<CartItemResponse[]> {
    const rows = await this.cartItems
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
    const carts = manager ? manager.getRepository(Cart) : this.carts;
    const cart = await carts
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
   */
  async refreshChangedPrices(cartId: number, manager: EntityManager): Promise<number> {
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

  /** Returns how many lines this call deleted, so a checkout can tell it lost a race. */
  async clearCart(cartId: number, manager?: EntityManager): Promise<number> {
    const cartItems = manager ? manager.getRepository(CartItem) : this.cartItems;

    const result = await cartItems.delete({ cartId });

    return result.affected ?? 0;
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
