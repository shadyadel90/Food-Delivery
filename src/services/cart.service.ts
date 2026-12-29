import type { EntityManager } from 'typeorm';
import { AppError, CART_ERRORS, RESTAURANT_ERRORS } from '../errors';
import { Cart, CartItem, MenuItem } from '../models';
import { cartRepository } from '../repositories/cart.repository';
import { isOrderable } from '../shared/menu-item';
import { toMoney } from '../shared/money';
import { CartItemResponse, CheckoutCartItem } from '../types/cart';

export class CartService {
  async createCartForCustomer(customerId: number): Promise<Cart> {
    const cart = await cartRepository.findByCustomerId(customerId);

    if (cart) {
      return cart;
    }

    return cartRepository.insertCustomerCart(customerId);
  }

  async addItem(
    customerId: number,
    itemId: number,
    quantity = 1,
  ): Promise<{ cart: Cart; items: CartItemResponse[] }> {
    const cart = await this.createCartForCustomer(customerId);
    await this.addItemToCart(cart.cartId, itemId, quantity);

    return this.getCartView(cart);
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
    const { cart, cartItem } = await this.getCartItem(customerId, itemId);
    await this.updateCartItemQuantity(cartItem.cartItemId, cartItem.price, quantity);

    return this.getCartView(cart);
  }

  async removeItem(
    customerId: number,
    itemId: number,
  ): Promise<{ cart: Cart; items: CartItemResponse[] }> {
    const { cart, cartItem } = await this.getCartItem(customerId, itemId);
    await this.updateCartItemQuantity(cartItem.cartItemId, cartItem.price, 0);

    return this.getCartView(cart);
  }

  async clearCart(customerId: number): Promise<{ items: never[]; subtotal: number }> {
    const cart = await cartRepository.findByCustomerId(customerId);

    if (cart) {
      await cartRepository.clearCart(cart.cartId);
    }

    return { items: [], subtotal: 0 };
  }

  async getCartWithItemsByCustomerId(
    customerId: number,
    manager?: EntityManager,
  ): Promise<{ cart: Cart; items: CheckoutCartItem[] } | null> {
    return cartRepository.getCartWithItemsByCustomerId(customerId, manager);
  }

  /** True when at least one line had an old price. The line then holds the current one. */
  async refreshChangedPrices(cartId: number, manager: EntityManager): Promise<boolean> {
    return (await cartRepository.refreshChangedPrices(cartId, manager)) > 0;
  }

  async clearCartLines(cartId: number, manager: EntityManager): Promise<number> {
    return cartRepository.clearCart(cartId, manager);
  }

  private async getCartView(cart: Cart): Promise<{ cart: Cart; items: CartItemResponse[] }> {
    const items = await cartRepository.getCartItems(cart.cartId);

    return { cart, items };
  }

  private async getCartItem(
    customerId: number,
    itemId: number,
  ): Promise<{ cart: Cart; cartItem: CartItem }> {
    const cart = await cartRepository.getCartByCustomerIdWithItem(customerId, itemId);

    if (!cart) {
      throw AppError.notFound(CART_ERRORS.CART_NOT_FOUND);
    }

    const cartItem = cart.cartItems[0];

    if (!cartItem) {
      throw AppError.notFound(CART_ERRORS.ITEM_NOT_IN_CART);
    }

    return { cart, cartItem };
  }

  private async addItemToCart(cartId: number, itemId: number, quantity: number): Promise<CartItem> {
    const targetItem = await this.getItem(itemId);
    const existingCartItems = await cartRepository.findItemsByCartId(cartId);
    this.checkItemsHaveSameRestaurant(existingCartItems, targetItem.restaurantId);

    return this.addOrIncrementItem(cartId, targetItem, existingCartItems, quantity);
  }

  private async getItem(itemId: number): Promise<MenuItem> {
    const item = await cartRepository.findItemById(itemId);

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

  private async addOrIncrementItem(
    cartId: number,
    targetItem: MenuItem,
    existingCartItems: CartItem[],
    quantity: number,
  ): Promise<CartItem> {
    const existingCartItem = existingCartItems.find(
      (cartItem) => Number(cartItem.itemId) === targetItem.itemId,
    );

    if (existingCartItem) {
      existingCartItem.quantity += quantity;
      existingCartItem.totalPrice = this.lineTotal(
        existingCartItem.price,
        existingCartItem.quantity,
      );
      return cartRepository.saveItem(existingCartItem);
    }

    return cartRepository.insertItem({
      cartId,
      restaurantId: targetItem.restaurantId,
      itemId: targetItem.itemId,
      quantity,
      price: targetItem.price,
      totalPrice: this.lineTotal(targetItem.price, quantity),
    });
  }

  private lineTotal(price: string, quantity: number): string {
    return toMoney(Number(price) * quantity);
  }

  private async updateCartItemQuantity(
    cartItemId: number,
    price: string,
    quantity: number,
  ): Promise<void> {
    if (quantity === 0) {
      await cartRepository.removeItem(cartItemId);
      return;
    }

    await cartRepository.updateItemQuantity(cartItemId, price, quantity);
  }
}

export const cartService = new CartService();
