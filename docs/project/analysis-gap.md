# Gaps

What is missing or wrong, most important first. Every item was read in the code on 2026-12-29. Unless an item says it was run, it comes from reading and was not reproduced. The items fixed on this branch are listed [at the end](#fixed-on-this-branch).

Size of the fix: **small** is a few lines and a test, **medium** touches several files, **large** needs a design decision first.

## Not built

These are missing on purpose, because both need an outside service:

- **Online payment.** Orders are recorded with a pending payment and no provider is called ([order.service.ts:296](../../src/services/order.service.ts#L319)).
- **Sending sign-in codes by SMS.** The code is written to the log in development only, and marked as a TODO ([customer-auth.service.ts:174](../../src/services/customer/customer-auth.service.ts#L174)). In production nobody receives a code, so new customers cannot verify their phone.

There is also no app for customers, owners or admins. The screens in the README are a design preview.

## Fix before any deployment

**1. A missing `NODE_ENV` means development.** The app then logs sign-in codes next to phone numbers, serves the API docs, shows raw error messages and sends the device cookie without `secure`. The default is at [env.ts:29](../../src/config/env.ts#L29), and the effects are at [customer-auth.service.ts:176](../../src/services/customer/customer-auth.service.ts#L176), [app.ts:46](../../src/app.ts#L46), [error-handler.middleware.ts:32](../../src/middlewares/error-handler.middleware.ts#L32) and [device-identity.middleware.ts:23](../../src/middlewares/device-identity.middleware.ts#L23). Small: make production the default, or refuse to start without it.

**2. The example secrets pass the startup check.** They are longer than 32 characters, so a server started with a copied `.env.example` runs with signing secrets anyone can read, and anyone could make a valid admin token ([.env.example:15](../../.env.example#L15), [env.ts:42](../../src/config/env.ts#L42)). Small: refuse values that start with `change_this_` in production.

**3. A production server cannot set up its own database.** The migrate and seed scripts need `tsx`, a development package that the production image removes, and the app does not run migrations at startup ([Dockerfile:26](../../Dockerfile#L26), [package.json:13](../../package.json#L13), [database/index.ts](../../src/database/index.ts)). The first admin and the only payment method come from the seed, which also creates sample accounts ([restaurant.seed.ts:514](../../src/database/seeds/restaurant.seed.ts#L514)). Medium: add a migrate command for the built code, and a separate setup that creates one admin and the cash method.

## Bugs on the main paths

**4. A delivered cash order still says "payment pending".** Nothing ever marks an order or its payment as paid ([order.service.ts:111](../../src/services/order.service.ts#L111)). The dashboard counts orders, not payments, which [the dashboard handover](../dashboard-reports/handover.md#known-gaps) records as a product decision. Small once someone decides who confirms the cash.

**5. Two registrations at once with one phone get 500 instead of 409.** The database stops the second, so no duplicate is saved, but nothing turns that into a clear answer ([user.service.ts:14](../../src/services/user.service.ts#L14)). Ratings and first carts had the same problem and are fixed. Small: translate the database's "already exists" error to 409.

**6. A deleted dish leaves a hidden cart line.** The customer no longer sees it, but it still counts when they add a dish from another restaurant, so a cart that looks empty can answer 409. Clearing the cart fixes it (`findItemsByCartId` and `getCartItems` in [cart.repository.ts](../../src/repositories/cart.repository.ts)). Small.

**7. A very large item id answers 500.** Run on 2026-12-29: adding item `1000000000000` to the cart answers 500, because the number does not fit the column. Quantity had the same problem and is fixed; ids in other requests have no maximum either ([add-cart-item.dto.ts](../../src/dtos/cart/add-cart-item.dto.ts)). Small: one shared rule for ids.

**8. A line worth more than 99,999,999.99 answers 500.** Run on 2026-12-29 with a price of 2,000,000 and a quantity of 99. The total does not fit the column ([cart-item.entity.ts](../../src/models/cart/cart-item.entity.ts)). Nothing is saved. Small: a sensible maximum price for a dish.

**9. Search still finds dishes from a disabled category.** Run on 2026-12-29. The menu hides them and the cart refuses them, but search looks only at the menu and the dish ([menu-item.repository.ts](../../src/repositories/menu-item.repository.ts#L67)). Small.

## Accounts and access

**10. Nobody approves a restaurant.** Anyone can register one, and its owner can now open it. `approvedAt` and `rejectedAt` exist, but only the seed sets the first and nothing reads either ([restaurant.service.ts:143](../../src/services/restaurant/restaurant.service.ts#L143), [restaurant.entity.ts:85](../../src/models/restaurant.entity.ts#L85)). The owner's phone is not verified either. Large: someone must decide whether approval is wanted.

**11. Owners and admins cannot reset a password.** Only customers have those endpoints ([customer.routes.ts:357](../../src/routes/customer.routes.ts#L357), [admin.routes.ts](../../src/routes/admin.routes.ts), [restaurant.routes.ts](../../src/routes/restaurant/restaurant.routes.ts)). Medium, and it needs SMS or email.

**12. Accounts cannot be blocked.** `user.isActive` is stored, but no sign-in or access check reads it. Customers have their own active flag, which is checked ([user.entity.ts:48](../../src/models/user.entity.ts#L48), [admin-auth.service.ts:77](../../src/services/admin-auth.service.ts#L77), [restaurant-auth.service.ts:62](../../src/services/restaurant-auth.service.ts#L62)). Small for the check; there is no endpoint to set it.

**13. Smaller sign-in gaps.**

- Refresh uses up the old token and saves the new one in two steps. A password reset or deactivation in between misses the new token ([customer-auth.service.ts:144](../../src/services/customer/customer-auth.service.ts#L144)).
- After a password reset, an access token already handed out works until it expires, 15 minutes by default ([env.ts:45](../../src/config/env.ts#L45)).
- A refresh token sent to the wrong role's endpoint is used up and then refused ([admin-auth.service.ts:27](../../src/services/admin-auth.service.ts#L27)).
- An admin user with no admin role is treated as an admin ([admin-auth.service.ts:74](../../src/services/admin-auth.service.ts#L74)).
- Two "send code" requests at once can leave two codes that both work, because the old codes are cancelled and the new one saved without a lock ([otp.service.ts:16](../../src/services/otp.service.ts#L16)).

Small to medium together.

## Limits under load

**14. Request limits are counted inside each running copy of the app.** A restart clears them, and two copies allow twice as much, because no shared store is set ([rate-limit.middleware.ts:77](../../src/middlewares/rate-limit.middleware.ts#L77)). Medium: needs a shared store such as Redis.

**15. The visitor's address can be faked behind a proxy other than Cloudflare.** Once `TRUST_PROXY` is a number, the `cf-connecting-ip` header is believed. A proxy that does not remove or replace it lets a caller pick a new address each time and avoid the limits ([client-ip.ts:18](../../src/middlewares/client-ip.ts#L18)). Small: put it behind its own setting.

**16. An order can land in the instant a restaurant closes.** The status is read before the order is written ([restaurant.handler.ts:7](../../src/handlers/place-order/restaurant.handler.ts#L7), [order.service.ts:49](../../src/services/order.service.ts#L49)). The owner can still cancel it. Small: check again inside the order's transaction.

**17. Two owner edits at once can undo each other.** Name, status and active changes each save the whole restaurant as it was read, so an edit to the name can bring back an old status. It can also bring back an old average rating, until the next rating is saved ([restaurant.repository.ts:119](../../src/repositories/restaurant.repository.ts#L119)). Small: update only the changed columns.

## Tidying

- **No opening hours.** Owners open and close by hand. Medium.
- **No automated test uses a real database.** See [tests.md](tests.md#not-covered). Medium: add PostGIS to the GitHub checks.
- **The column `cart.total_items` is unused.** It was made optional in [this migration](../../src/database/migrations/1789510000000-AllowCartWithoutTotalItems.ts). Small: drop it in a new migration.
- **The film is older than this branch.** [full-tour.mp4](../full-tour.mp4) was last changed in `983c977`, when there were 74 endpoints. There are now 75, and more tests.
- **Two older docs are out of date.** [CONTRIBUTING.md](../../CONTRIBUTING.md#3-commits) leaves the tests out of the checks before a commit, and [the dashboard test plan](../dashboard-reports/test.md#environment) gives an old address for the API docs. The right one is `/api/v1/docs`. Small.

## Fixed on this branch

The eight problems Shady asked to fix before the merge:

- One sign-in code opened several sessions, and simultaneous guesses passed the limit of five: `6819ef9`
- Dishes from a disabled menu or category could be ordered: `8af9840`
- An order used the old price after the owner changed it: `f55dbc5`
- Ratings never changed a restaurant's average: `d23b7f0`
- Simultaneous changes to a cart made duplicate lines or lost a quantity: `eebb3c5`
- Broken or oversized JSON answered 500 and put the text, passwords included, in the log: `0c4088d`
- Quantity had no maximum: `fa36c2f`
- Nine known security alerts in packages: `b3b9970`

Earlier on this branch:

- One refresh token used twice at once opened several sessions: `160c714`
- The test code 123456 worked whenever `NODE_ENV` was missing: `c35053b`
- Closed, busy and paused restaurants took orders, and owners could not open a restaurant: `e8f60b5`

Fixed earlier in this copy, on 25 December 2026, and kept through the team merge:

- Wrong cart totals, double orders, and cancel racing with confirm: `638f972`
- No cart could be created on a fresh database: `79e42c1`
- A fixed seed password in the code: `4248d27`
- A dish from a second restaurant answered 500, and cancelled orders counted as money: `56e768c`
