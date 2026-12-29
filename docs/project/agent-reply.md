# Agent reply

The answer to [agent-handover.md](agent-handover.md), written on 2026-12-29. The reply before it, about the eight fixes, is in git: `git show 3629a3e:docs/project/agent-reply.md`.

---

The three small bugs are fixed on `claude/optimistic-dirac-h9io3a`. The last code commit is `85d002e`, and one commit with these documents follows it. Nothing was merged, no pull request was opened, and nothing went to `main`.

## What changed

| # | Commit | Now |
|---|---|---|
| 1 | `2ead128` | An id above 2147483647, the largest the database holds, gets 400. This covers every id a request can carry, in the path or the body. |
| 2 | `3cf7077` | A cart line above 99,999,999.99 gets 400 with a clear message when adding, adding more or editing, and the cart stays as it was. |
| 3 | `85d002e` | Search lists a dish only if the cart would accept it: available, menu enabled, at least one active category. The total follows the same rule. |

Fix 2 also covers two cases at checkout that answered 500: a raised price that takes a line past the limit, and several lines that pass it together. Both now get 400, no order is made, and the cart stays as it was.

The API docs and the diagrams match.

## Check results

- `lint`, `lint:arch`, `typecheck` and `build` are clean. All 565 tests pass (556 before). Each fix has tests that failed on the old code.
- `pnpm audit` finds nothing.
- On real PostGIS, one script ran on the old and the new code. 13 checks failed on the old code, and all passed on the new.
- The script for the eight earlier fixes passed twice more on the new code.

## What was not checked

- `docker compose up --build`. This machine cannot build the image, because it blocks a site the Dockerfile downloads from.
- The query speed checks were not run again. The search query changed, and it is not one of the 9 they cover.
- A Mac, Node 20, GitHub's checks, a deployment and the load test.
- The two cart migrations from the eight fixes on real data. These three fixes add no migration.

## Good to know

- The three fixes were small, so one agent made them in turn instead of several at once.
- A dish can still be priced up to 99,999,999.99. Only the cart and the order are limited.
