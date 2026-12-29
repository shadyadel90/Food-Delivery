# 13. Refuse checkout when a price changed

- **Status:** Accepted, in use
- **Date:** 2026-12-29, commit `f55dbc5`

## Context

The cart copies a dish's price when it is added. Checkout charged that copy, so an order was charged 28 after the owner had set 40. Shady asked for a 409 that charges nothing, keeps the cart and shows the current price.

## Decision

The order transaction first moves every line with an old price to the menu's price, in one `UPDATE`. If any line changed, the transaction saves those prices, writes no order, and the answer is 409. The next try finds equal prices and goes through.

## Other options

- **Charge the new price without asking.** The customer would pay a price they never saw.
- **Keep the old price for a while.** It needs a rule for how long, and the owner loses money meanwhile.
- **Update the price whenever the cart is viewed.** The total would change without a word. The customer should be told once, clearly.

## Consequences

- A lower price also answers 409. The customer always confirms the amount they pay.
- Until checkout the cart shows the price from when the dish was added, also after adding more of the same dish.
- A client must show the message and load the cart again after this 409. The answer does not list which dishes changed.
- A price changed after the comparison applies to the next order.

## Evidence

- `refreshChangedPrices` in [cart.repository.ts](../../../src/repositories/cart.repository.ts), `persistPlacedOrder` in [order.service.ts](../../../src/services/order.service.ts)
- [order-actions.service.test.ts](../../../tests/services/order-actions.service.test.ts), [cart.repository.test.ts](../../../tests/repositories/cart.repository.test.ts)
