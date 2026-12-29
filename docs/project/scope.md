# Scope

What this project is, who it serves, what it covers and what it leaves out.
Facts were checked against the code at commit `e8f60b5`, and the limits again after the eight fixes at `37e93ed`.

## What it is

A backend API for a food delivery app: accounts, menus, a cart, orders, and figures for restaurants and admins.
It is built with Express, TypeScript and PostgreSQL with PostGIS. The [README](../../README.md) shows how to run it.

It is a **team project**. Two repositories hold it:

- **The team's original**: [abdullahashraf-dev/Food-Delivery](https://github.com/abdullahashraf-dev/Food-Delivery). The team's work happens there.
- **This copy**: Shady Adel's own copy. It holds the team's history up to `881f8fb`, plus fixes and documentation made only here.

Who wrote what is in [sprints.md](sprints.md). When this copy was made is not recorded; the last commit it shared with the team, before this branch, is `69524d3` (2026-11-17).

There is no browser or phone app. The screens in the README are a design preview, as the README says.

## Who it serves

| Person | What they do with it |
|---|---|
| Customer | Finds a restaurant, fills a cart, orders, follows and rates the order |
| Restaurant owner | Registers a restaurant, runs its menus, sets its status, moves orders along |
| Platform admin | Reads figures for the whole system and downloads reports |

There is no driver role. The restaurant moves an order to "on the way" and "delivered" ([restaurant.routes.ts](../../src/routes/restaurant/restaurant.routes.ts)).

## What is in

The API has **75 endpoints**, counted from the OpenAPI document that [openapi.ts](../../src/docs/openapi.ts) builds. All sit under `/api/v1` by default.

| Role | Area | Endpoints | Routes |
|---|---|---:|---|
| Customer | Account access: register, verify, sign in, refresh, sign out, reset password, reactivate | 11 | [customer.routes.ts](../../src/routes/customer.routes.ts) |
| Customer | Profile, preferred payment method, deactivation, and own orders: history, track, cancel, rate | 8 | [customer.routes.ts](../../src/routes/customer.routes.ts) |
| Customer | Saved addresses | 5 | [address.routes.ts](../../src/routes/address.routes.ts) |
| Customer | Cart | 5 | [cart.routes.ts](../../src/routes/cart.routes.ts) |
| Customer | Order summary, place order, order details | 3 | [order.routes.ts](../../src/routes/order.routes.ts) |
| Customer | List of payment methods | 1 | [payment-method.routes.ts](../../src/routes/payment-method.routes.ts) |
| Anyone, no sign-in | Search restaurants and dishes, top rated, recommended, view a menu | 5 | [customer-restaurant.routes.ts](../../src/routes/customer/customer-restaurant.routes.ts) |
| Restaurant owner | Sign in, refresh, sign out | 3 | [restaurant.routes.ts](../../src/routes/restaurant/restaurant.routes.ts) |
| Restaurant owner | Restaurant (6), menus (5), categories (4) and dishes (5) | 20 | [routes/restaurant/](../../src/routes/restaurant/) |
| Restaurant owner | The restaurant's orders: list, cancel, change status | 3 | [restaurant.routes.ts](../../src/routes/restaurant/restaurant.routes.ts) |
| Restaurant owner | Dashboard and two CSV reports for the owner's restaurant | 3 | [dashboard.routes.ts](../../src/routes/dashboard.routes.ts) |
| Platform admin | Sign in, refresh, sign out | 3 | [admin.routes.ts](../../src/routes/admin.routes.ts) |
| Platform admin | System dashboard and two CSV reports | 3 | [dashboard.routes.ts](../../src/routes/dashboard.routes.ts) |
| Operations | Health checks | 2 | [health.routes.ts](../../src/routes/health.routes.ts) |
| | **Total** | **75** | |

By role: customers 33, public browsing 5, restaurant owners 29, admins 6, health 2.

The eight fixes added no endpoint. The endpoint added earlier on this branch is `PATCH /restaurants/{restaurantId}/status` (`e8f60b5`).

Also in scope:

- Rate limits and device identity, from the team (`564b2e8`, `be4113a`).
- API docs that are hidden in production, from the team (`25a3554`).
- Opt-in query performance checks, from the team (`e588040`, `121b759`), in [scripts/perf/](../../scripts/perf/).

Step-by-step flows with diagrams are in the [use-cases guide](../../src/docs/use-cases/README.md). Dashboard rules are in the [dashboard plan](../dashboard-reports/sprints.md).

## What is out

Two features are not built. Each needs an outside service:

- **Online payment.** An order is saved with its payment as `pending` ([order.service.ts](../../src/services/order.service.ts)), and nothing takes the money. The seed creates one method, `Cash` ([restaurant.seed.ts](../../src/database/seeds/restaurant.seed.ts)).
- **Sending SMS.** The code is created but not sent. In development it is written to the API log; the sending step is a `TODO` in [customer-auth.service.ts](../../src/services/customer/customer-auth.service.ts). In production, no one receives a code.

## Limits

- A cart holds dishes from one restaurant. A dish from a second one is refused with 409 (`56e768c`).
- A cart holds at most 99 of one dish (`fa36c2f`).
- A dish can be added and ordered only while customers can see it: the dish is available, its menu is enabled and at least one of its categories is active (`8af9840`).
- If a price changed since the dish was added, checkout answers 409 once and the cart shows the new price (`f55dbc5`).
- An order is accepted only while the restaurant's status is `open` (`e8f60b5`). There are no opening hours, so an owner sets the status by hand.
- No admin approves a new restaurant. Its owner can open it directly.
- The service fee is always 0 ([order-calculation.handler.ts](../../src/handlers/place-order/order-calculation.handler.ts)).
- Dashboard days and months follow UTC ([dashboard plan](../dashboard-reports/sprints.md)).
- PostgreSQL must have PostGIS, because a restaurant's location is a `geography` column ([restaurant.entity.ts](../../src/models/restaurant.entity.ts)).

Open problems, with their effect, are in [analysis-gap.md](analysis-gap.md).
