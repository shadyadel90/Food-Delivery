export const CART_ERRORS = {
  CART_NOT_FOUND: 'Cart not found',
  ITEM_NOT_IN_CART: 'Item not in cart',
  INVALID_QUANTITY: 'Quantity must be an integer greater than or equal to 0',
  INVALID_ADD_QUANTITY: 'Quantity must be a positive integer',
  QUANTITY_TOO_LARGE: 'A cart can hold at most 99 of one item',
  LINE_TOTAL_TOO_LARGE:
    'The total for one item in a cart cannot be over 99999999.99. Choose a smaller quantity',
  INVALID_ITEM_ID: 'Item id must be a positive integer',
  INVALID_RESTAURANT_ID: 'Restaurant id must be a positive integer',
  ITEM_UNAVAILABLE: 'Item is unavailable',
  DIFFERENT_RESTAURANT: 'Cart contains items from another restaurant',
  EMPTY_CART: 'Cart is empty',
} as const;
