# 8. Restaurant status is separate from being active

- **Status:** Accepted, in use
- **Date:** 2026-08-22, commit `45e02c0` (both columns); order check and owner route on 2026-12-29, commit `e8f60b5`

## Context

A restaurant has had `status` and `is_active` since the first schema. Why there are two is not recorded. New restaurants have started closed since `d92e0f0` (2026-11-06), but orders checked only `is_active` and owners could not change the status.

## Decision

`is_active` decides whether customers can find a restaurant. `status` decides whether it takes orders: anything but `open` is refused with 409. Owners set the status with `PATCH /restaurants/{restaurantId}/status`.

## Consequences

- Customers can still read the menu of a closed restaurant.
- A new owner must open the restaurant before the first sale.
- Nothing opens or closes a restaurant by the clock, and no approval is needed to open.
- `busy` and `pause` have the same effect on orders as `closed`.

## Evidence

- [restaurant.service.ts](../../../src/services/restaurant/restaurant.service.ts)
- [restaurant.handler.ts](../../../src/handlers/place-order/restaurant.handler.ts)
- [restaurant-status.enum.ts](../../../src/enums/restaurant-status.enum.ts)
- [place-order-restaurant-status.test.ts](../../../tests/services/place-order-restaurant-status.test.ts)
