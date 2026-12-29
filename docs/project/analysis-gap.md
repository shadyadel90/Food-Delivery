# Gaps

What is missing or wrong, most important first. Every item was read in the code on 2026-12-29 at commit `e8f60b5`. Unless an item says it was run, it comes from reading and was not reproduced.

Size of the fix: **small** is a few lines and a test, **medium** touches several files, **large** needs a design decision first.

## Not built

These are missing on purpose, because both need an outside service:

- **Online payment.** Orders are recorded with a pending payment and no provider is called ([order.service.ts:296](../../src/services/order.service.ts#L296)).
- **Sending sign-in codes by SMS.** The code is written to the log in development only, and marked as a TODO ([customer-auth.service.ts:174](../../src/services/customer/customer-auth.service.ts#L174)). In production nobody receives a code, so new customers cannot verify their phone.

There is also no app for customers, owners or admins. The screens in the README are a design preview.

## Fix before any deployment

**1. A missing `NODE_ENV` means development.** The app then logs sign-in codes next to phone numbers, serves the API docs, shows raw error messages and sends the device cookie without `secure`. The default is at [env.ts:29](../../src/config/env.ts#L29), and the effects are at [customer-auth.service.ts:176](../../src/services/customer/customer-auth.service.ts#L176), [app.ts:46](../../src/app.ts#L46), [error-handler.middleware.ts:25](../../src/middlewares/error-handler.middleware.ts#L25) and [device-identity.middleware.ts:23](../../src/middlewares/device-identity.middleware.ts#L23). Small: make production the default, or refuse to start without it.

**2. The example secrets pass the startup check.** They are longer than 32 characters, so a server started with a copied `.env.example` runs with signing secrets anyone can read, and anyone could make a valid admin token ([.env.example:15](../../.env.example#L15), [env.ts:42](../../src/config/env.ts#L42)). Small: refuse values that start with `change_this_` in production.

**3. A production server cannot set up its own database.** The migrate and seed scripts need `tsx`, a development package that the production image removes, and the app does not run migrations at startup ([Dockerfile:26](../../Dockerfile#L26), [package.json:13](../../package.json#L13), [database/index.ts](../../src/database/index.ts)). The first admin and the only payment method come from the seed, which also creates sample accounts ([restaurant.seed.ts:514](../../src/database/seeds/restaurant.seed.ts#L514)). Medium: add a migrate command for the built code, and a separate setup that creates one admin and the cash method.

## Bugs on the main paths

**4. A dish keeps its old price in the cart.** The price is copied when the dish is first added and used at checkout. If the owner changes the price later, the order still uses the old one, however old the cart is ([cart.service.ts:163](../../src/services/cart.service.ts#L163), [cart.repository.ts:136](../../src/repositories/cart.repository.ts#L136)). Medium: compare with the current price at checkout and tell the customer when it changed.

**5. Dishes from a hidden menu can still be ordered.** Adding to the cart and checkout look only at the dish's own `isAvailable`. They do not check that its menu or category is active, so a customer who has the dish number can order from a disabled menu ([cart.service.ts:115](../../src/services/cart.service.ts#L115), [cart.handler.ts:14](../../src/handlers/place-order/cart.handler.ts#L14)). Small to medium.

**6. One sign-in code can open two sessions.** The code is read, checked and then marked as used in separate steps, so two requests at the same moment can both pass. This is the same mistake that was fixed for refresh tokens. The limit of five wrong guesses is also checked before the count goes up, so simultaneous guesses can slip past it; the rate limits still apply ([otp.service.ts:31](../../src/services/otp.service.ts#L31), [otp.repository.ts:28](../../src/repositories/otp.repository.ts#L28)). Small: mark the code as used in one conditional update.

**7. Ratings change nothing.** A rating is saved, but no code updates the restaurant's average. "Top rated" and "recommended" sort by that average, which only the seed sets ([rating.service.ts:25](../../src/services/rating.service.ts#L25), [restaurant.repository.ts:79](../../src/repositories/restaurant.repository.ts#L79)). Small: recalculate the average when a rating is saved.

**8. A cart changed at the same moment can go wrong.**

- Checkout notices when lines were added or removed, but only counts them. A quantity changed in that instant is ignored, and the order has the old quantity ([order.service.ts:315](../../src/services/order.service.ts#L315)).
- Two "add" requests at once can lose one of them or create two lines for the same dish. Nothing in the database prevents it ([cart.service.ts:107](../../src/services/cart.service.ts#L107)).

Medium: lock the cart row while adding and while checking out.

**9. A delivered cash order still says "payment pending".** Nothing ever marks an order or its payment as paid ([order.service.ts:111](../../src/services/order.service.ts#L111)). The dashboard counts orders, not payments, which [the dashboard handover](../dashboard-reports/handover.md#known-gaps) records as a product decision. Small once someone decides who confirms the cash.

**10. Broken or oversized JSON gets 500 instead of 400 or 413.** Run on 2026-12-29 by sending both to the app. For broken JSON, the log line also holds the full text that was sent, which can include a password ([error-handler.middleware.ts:14](../../src/middlewares/error-handler.middleware.ts#L14)). Small: answer with the status the parser gives, and log only the message.

**11. Some simultaneous requests get 500 instead of 409.** Two registrations with one phone, two ratings of one order, or two first-time carts are stopped by the database, so no duplicate is saved, but nothing turns that into a clear answer ([user.service.ts:14](../../src/services/user.service.ts#L14), [rating.service.ts:19](../../src/services/rating.service.ts#L19), [cart.service.ts:9](../../src/services/cart.service.ts#L9)). Small: translate the database's "already exists" error to 409 in one place.

**12. A deleted dish leaves a hidden cart line.** The customer no longer sees it, but it still counts when they add a dish from another restaurant, so a cart that looks empty can answer 409. Clearing the cart fixes it ([cart.repository.ts:31](../../src/repositories/cart.repository.ts#L31), [cart.repository.ts:62](../../src/repositories/cart.repository.ts#L62)). Small.

## Accounts and access

**13. Nobody approves a restaurant.** Anyone can register one, and its owner can now open it. `approvedAt` and `rejectedAt` exist, but only the seed sets the first and nothing reads either ([restaurant.service.ts:116](../../src/services/restaurant/restaurant.service.ts#L116), [restaurant.entity.ts:85](../../src/models/restaurant.entity.ts#L85)). The owner's phone is not verified either. Large: someone must decide whether approval is wanted.

**14. Owners and admins cannot reset a password.** Only customers have those endpoints ([customer.routes.ts:357](../../src/routes/customer.routes.ts#L357), [admin.routes.ts](../../src/routes/admin.routes.ts), [restaurant.routes.ts](../../src/routes/restaurant/restaurant.routes.ts)). Medium, and it needs SMS or email.

**15. Accounts cannot be blocked.** `user.isActive` is stored, but no sign-in or access check reads it. Customers have their own active flag, which is checked ([user.entity.ts:48](../../src/models/user.entity.ts#L48), [admin-auth.service.ts:77](../../src/services/admin-auth.service.ts#L77), [restaurant-auth.service.ts:62](../../src/services/restaurant-auth.service.ts#L62)). Small for the check; there is no endpoint to set it.

**16. Smaller sign-in gaps.**

- Refresh uses up the old token and saves the new one in two steps. A password reset or deactivation in between misses the new token ([customer-auth.service.ts:144](../../src/services/customer/customer-auth.service.ts#L144)).
- After a password reset, an access token already handed out works until it expires, 15 minutes by default ([env.ts:45](../../src/config/env.ts#L45)).
- A refresh token sent to the wrong role's endpoint is used up and then refused ([admin-auth.service.ts:27](../../src/services/admin-auth.service.ts#L27)).
- An admin user with no admin role is treated as an admin ([admin-auth.service.ts:74](../../src/services/admin-auth.service.ts#L74)).

Small to medium together.

## Limits under load

**17. Request limits are counted inside each running copy of the app.** A restart clears them, and two copies allow twice as much, because no shared store is set ([rate-limit.middleware.ts:77](../../src/middlewares/rate-limit.middleware.ts#L77)). Medium: needs a shared store such as Redis.

**18. The visitor's address can be faked behind a proxy other than Cloudflare.** Once `TRUST_PROXY` is a number, the `cf-connecting-ip` header is believed. A proxy that does not remove or replace it lets a caller pick a new address each time and avoid the limits ([client-ip.ts:18](../../src/middlewares/client-ip.ts#L18)). Small: put it behind its own setting.

**19. An order can land in the instant a restaurant closes.** The status is read before the order is written ([restaurant.handler.ts:7](../../src/handlers/place-order/restaurant.handler.ts#L7), [order.service.ts:49](../../src/services/order.service.ts#L49)). The owner can still cancel it. Small: check again inside the order's transaction.

**20. Two owner edits at once can undo each other.** Name, status and active changes each save the whole restaurant as it was read, so an edit to the name can bring back an old status ([restaurant.repository.ts:113](../../src/repositories/restaurant.repository.ts#L113)). Small: update only the changed columns.

## Tidying

- **No opening hours.** Owners open and close by hand. Medium.
- **No automated test uses a real database.** See [tests.md](tests.md#not-covered). Medium: add PostGIS to the GitHub checks.
- **The column `cart.total_items` is unused.** It was made optional in [this migration](../../src/database/migrations/1789510000000-AllowCartWithoutTotalItems.ts). Small: drop it in a new migration.
- **The film is older than this branch.** [full-tour.mp4](../full-tour.mp4) was last changed in `983c977`, when there were 74 endpoints. There are now 75, and more tests.
- **Two older docs are out of date.** [CONTRIBUTING.md](../../CONTRIBUTING.md#3-commits) leaves the tests out of the checks before a commit, and [the dashboard test plan](../dashboard-reports/test.md#environment) gives an old address for the API docs. The right one is `/api/v1/docs`. Small.

## Fixed on this branch

- One refresh token used twice at once opened several sessions: `160c714`
- The test code 123456 worked whenever `NODE_ENV` was missing: `c35053b`
- Closed, busy and paused restaurants took orders, and owners could not open a restaurant: `e8f60b5`

Fixed earlier in this copy, on 25 December 2026, and kept through the team merge:

- Wrong cart totals, double orders, and cancel racing with confirm: `638f972`
- No cart could be created on a fresh database: `79e42c1`
- A fixed seed password in the code: `4248d27`
- A dish from a second restaurant answered 500, and cancelled orders counted as money: `56e768c`
