# Architecture decisions

Each file records one decision that is visible in this repo. Numbers 1 to 11 were written on 2026-12-29 from the code, tests and git history, after the decisions were made. Numbers 12 to 14 were written with the change. The date is the date of the commit. Where a reason is not in the history, the file says "not recorded" or "inferred".

| # | Decision | First commit date | Status |
|---|---|---|---|
| 1 | [Layers checked by a tool](0001-layered-architecture.md) | 2026-09-18 | Accepted |
| 2 | [Restaurant location as a PostGIS geography](0002-postgis-geography.md) | 2026-08-22 | Accepted |
| 3 | [Settings checked with zod at startup](0003-zod-env-validation.md) | 2026-09-02 | Accepted |
| 4 | [Claim the cart lines to get one order](0004-claim-cart-lines.md) | 2026-12-25 | Line count replaced by 12 |
| 5 | [Change an order only from the status that was checked](0005-conditional-status-updates.md) | 2026-12-25 | Accepted |
| 6 | [A refresh token opens one session](0006-single-use-refresh-tokens.md) | 2026-10-09 | Accepted |
| 7 | [Test code 123456 off by default](0007-test-code-off-by-default.md) | 2026-12-29 | Accepted |
| 8 | [Restaurant status is separate from being active](0008-restaurant-status.md) | 2026-08-22 | Accepted |
| 9 | [Rate limits by user, device, account and network](0009-rate-limits-by-device.md) | 2026-11-18 | Accepted |
| 10 | [Expression indexes for the dashboard](0010-dashboard-expression-indexes.md) | 2026-11-29 | Accepted |
| 11 | [Dashboard money comes from orders](0011-orders-as-money-source.md) | 2026-11-15 | Accepted |
| 12 | [Lock the cart row for every change](0012-lock-the-cart.md) | 2026-12-29 | Accepted |
| 13 | [Refuse checkout when a price changed](0013-price-changed-at-checkout.md) | 2026-12-29 | Accepted |
| 14 | [Count a sign-in guess before checking it](0014-count-guesses-first.md) | 2026-12-29 | Accepted |

How these work in detail: [implementation-design.md](../implementation-design.md). To add one, copy the headings of an existing file and use the next number.
