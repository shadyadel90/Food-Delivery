import type { EntityManager } from 'typeorm';
import { AppError, CART_ERRORS, RESTAURANT_ERRORS } from '../errors';
import { Cart, CartItem, MenuItem } from '../models';
import { cartRepository } from '../repositories/cart.repository';
import { isOrderable } from '../shared/menu-item';
import { MAX_MONEY, toMoney } from '../shared/money';
import { CART_MAX_QUANTITY, CartItemResponse, CheckoutCartItem } from '../types/cart';

export class CartService {
  async createCartForCustomer(customerId: number): Promise<void> {
    await cartRepository.insertCustomerCart(customerId);
  }

  async addItem(
    customerId: number,
    itemId: number,
    quantity = 1,
  ): Promise<{ cart: Cart; items: CartItemResponse[] }> {
    return cartRepository.runInTransaction(async (manager) => {
      const cart = await this.lockOrCreateCart(customerId, manager);
      await this.addItemToCart(cart.cartId, itemId, quantity, manager);

      return this.getCartView(cart, manager);
    });
  }

  async viewCart(customerId: number): Promise<{ cart: Cart; items: CartItemResponse[] } | null> {
    const cart = await cartRepository.findByCustomerId(customerId);

    if (!cart) {
      return null;
    }

    return this.getCartView(cart);
  }

  async editItem(
    customerId: number,
    itemId: number,
    quantity: number,
  ): Promise<{ cart: Cart; items: CartItemResponse[] }> {
    return cartRepository.runInTransaction(async (manager) => {
      const cart = await this.lockCart(customerId, manager);
      const cartItem = await this.getCartItem(cart.cartId, itemId, manager);

      if (quantity === 0) {
        await cartRepository.removeItem(cartItem.cartItemId, manager);
      } else {
        this.checkLineTotal(cartItem.price, quantity);
        await cartRepository.updateItemQuantity(
          cartItem.cartItemId,
          cartItem.price,
          quantity,
          manager,
        );
      }

      return this.getCartView(cart, manager);
    });
  }

  async removeItem(
    customerId: number,
    itemId: number,
  ): Promise<{ cart: Cart; items: CartItemResponse[] }> {
    return this.editItem(customerId, itemId, 0);
  }

  async clearCart(customerId: number): Promise<{ items: never[]; subtotal: number }> {
    await cartRepository.runInTransaction(async (manager) => {
      const cart = await cartRepository.lockByCustomerId(customerId, manager);

      if (cart) {
        await cartRepository.clearCart(cart.cartId, manager);
      }
    });

    return { items: [], subtotal: 0 };
  }

  /** Checkout calls this first, so the cart cannot change until its transaction ends. */
  async lockCart(customerId: number, manager: EntityManager): Promise<Cart> {
    const cart = await cartRepository.lockByCustomerId(customerId, manager);

    if (!cart) {
      throw AppError.notFound(CART_ERRORS.CART_NOT_FOUND);
    }

    return cart;
  }

  async getCartWithItemsByCustomerId(
    customerId: number,
    manager?: EntityManager,
  ): Promise<{ cart: Cart; items: CheckoutCartItem[] } | null> {
    return cartRepository.getCartWithItemsByCustomerId(customerId, manager);
  }

  /** True when at least one line had an old price. The line then holds the current one. */
  async refreshChangedPrices(cartId: number, manager: EntityManager): Promise<boolean> {
    const changed = await cartRepository.refreshChangedPrices(cartId, manager);

    if (changed === null) {
      throw AppError.badRequest(CART_ERRORS.LINE_TOTAL_TOO_LARGE);
    }

    return changed > 0;
  }

  async clearCartLines(cartId: number, manager: EntityManager): Promise<void> {
    await cartRepository.clearCart(cartId, manager);
  }

  private async lockOrCreateCart(customerId: number, manager: EntityManager): Promise<Cart> {
    const cart = await cartRepository.lockByCustomerId(customerId, manager);

    if (cart) {
      return cart;
    }

    await cartRepository.insertCustomerCart(customerId, manager);

    return this.lockCart(customerId, manager);
  }

  private async getCartView(
    cart: Cart,
    manager?: EntityManager,
  ): Promise<{ cart: Cart; items: CartItemResponse[] }> {
    const items = await cartRepository.getCartItems(cart.cartId, manager);

    return { cart, items };
  }

  private async getCartItem(
    cartId: number,
    itemId: number,
    manager: EntityManager,
  ): Promise<CartItem> {
    const cartItem = await cartRepository.findCartItem(cartId, itemId, manager);

    if (!cartItem) {
      throw AppError.notFound(CART_ERRORS.ITEM_NOT_IN_CART);
    }

    return cartItem;
  }

  private async addItemToCart(
    cartId: number,
    itemId: number,
    quantity: number,
    manager: EntityManager,
  ): Promise<void> {
    const targetItem = await this.getItem(itemId, manager);
    const existingCartItems = await cartRepository.findItemsByCartId(cartId, manager);
    this.checkItemsHaveSameRestaurant(existingCartItems, targetItem.restaurantId);

    await this.addOrIncrementItem(cartId, targetItem, existingCartItems, quantity, manager);
  }

  private async getItem(itemId: number, manager: EntityManager): Promise<MenuItem> {
    const item = await cartRepository.findItemById(itemId, manager);

    if (!item) {
      throw AppError.notFound(RESTAURANT_ERRORS.ITEM_NOT_FOUND);
    }

    if (!isOrderable(item)) {
      throw AppError.conflict(CART_ERRORS.ITEM_UNAVAILABLE);
    }

    return item;
  }

  private checkItemsHaveSameRestaurant(existingCartItems: CartItem[], restaurantId: number): void {
    if (existingCartItems.length === 0) {
      return;
    }

    if (existingCartItems[0].restaurantId !== restaurantId) {
      throw AppError.conflict(CART_ERRORS.DIFFERENT_RESTAURANT);
    }
  }

  private checkLineTotal(price: string, quantity: number): void {
    if (Number(toMoney(Number(price) * quantity)) > MAX_MONEY) {
      throw AppError.badRequest(CART_ERRORS.LINE_TOTAL_TOO_LARGE);
    }
  }

  private async addOrIncrementItem(
    cartId: number,
    targetItem: MenuItem,
    existingCartItems: CartItem[],
    quantity: number,
    manager: EntityManager,
  ): Promise<void> {
    const existingCartItem = existingCartItems.find(
      (cartItem) => cartItem.itemId === targetItem.itemId,
    );

    if (existingCartItem) {
      const total = existingCartItem.quantity + quantity;

      if (total > CART_MAX_QUANTITY) {
        throw AppError.badRequest(CART_ERRORS.QUANTITY_TOO_LARGE);
      }

      this.checkLineTotal(existingCartItem.price, total);
      await cartRepository.updateItemQuantity(
        existingCartItem.cartItemId,
        existingCartItem.price,
        total,
        manager,
      );
      return;
    }

    this.checkLineTotal(targetItem.price, quantity);
    await cartRepository.insertItem(
      {
        cartId,
        restaurantId: targetItem.restaurantId,
        itemId: targetItem.itemId,
        quantity,
        price: targetItem.price,
        totalPrice: toMoney(Number(targetItem.price) * quantity),
      },
      manager,
    );
  }
}

export const cartService = new CartService();
