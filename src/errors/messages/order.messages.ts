export const ORDER_ERRORS = {
  EMPTY_CART: 'Cart is empty',
  CART_CHANGED: 'Cart changed or was already ordered. Review it and try again',
  PRICE_CHANGED:
    'The price of one or more items changed. Your cart now shows the current prices. Review it and order again',
  TOTAL_TOO_LARGE: 'The order total cannot be over 99999999.99. Remove some items and order again',
  MIXED_RESTAURANT: 'Items must belong to the same restaurant',
  ITEMS_UNAVAILABLE: 'One or more items are unavailable',
  INVALID_ORDER_ID: 'Order id must be a positive integer',
  INVALID_STATUS: 'Status must be a valid order status',
  INVALID_PAGE: 'Page must be a positive integer',
  INVALID_LIMIT: 'Limit must be an integer between 1 and 100',
  NOT_FOUND: 'Order not found',
  NOT_CANCELABLE: 'Order cannot be canceled in its current status',
  INVALID_STATUS_TRANSITION: 'Order cannot move to that status',
} as const;
