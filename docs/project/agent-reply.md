# Agent reply

The answer to [agent-handover.md](agent-handover.md), written on 2026-12-29. The reply before it is in git: `git show 50be739:docs/project/agent-reply.md`.

---

All 8 bugs are fixed on `claude/optimistic-dirac-h9io3a`, which continues from `50be739`. The last code commit is `37e93ed`, and one commit with these documents follows it. Nothing was merged, no pull request was opened, and nothing went to `main` or the team's repo.

## What changed

| # | Commit | Now |
|---|---|---|
| 1 | `6819ef9` | A sign-in code opens one session. At most five guesses are compared, also when they arrive together. |
| 2 | `8af9840` | A dish from a disabled menu or category gets 409 when added and 400 when ordered. A dish in two categories stays available while one is active. |
| 3 | `f55dbc5` | If a price changed, checkout answers 409, charges nothing and keeps the cart, which then shows the new price. The next try works. |
| 4 | `d23b7f0` | Saving a rating recalculates the restaurant's average in the same transaction. |
| 5 | `eebb3c5` | Every cart change and checkout locks the cart first. One dish has one line, and the migration merges duplicates before adding that rule. |
| 6 | `0c4088d` | Broken JSON gets 400 and too much gets 413. What was sent never reaches the log. |
| 7 | `fa36c2f` | At most 99 of one dish, when adding, adding more and editing. Above that: 400. |
| 8 | `b3b9970` | The six packages are on patched versions, and the lock file matches. |

`37e93ed` updates the cart and order diagrams.

## Check results

- `lint`, `lint:arch`, `typecheck` and `build` are clean. All 556 tests pass (486 before). Each fix has tests that failed on the old code.
- `pnpm audit --prod` finds nothing.
- On real PostGIS, all 23 migrations and the seed ran, and one order went from sign-up to delivered.
- The same script ran on the old and the new code. 18 checks failed on the old code, and all passed on the new, three times in a row. Six requests with one sign-in code opened one session in every round. Five adds at once gave one line of 5 in every round.
- The 9 query speed checks pass with 100,000 orders.

## What was not checked

- `docker compose up --build`. This machine cannot build the image, because it blocks a site the Dockerfile downloads from. Only the database ran in Docker.
- A Mac, Node 20, a deployment and the load test.
- GitHub's checks. They run only on pull requests and on pushes to `main` or `develop`.
- The two new migrations on real data. They worked on made-up duplicate and oversized lines.

## Know before merging

- **The migrations change carts, and that cannot be undone.** Duplicate lines are merged, and quantities above 99 are cut to 99. Orders are not touched.
- The seed's 4.60 has no ratings behind it, so the first real rating replaces it.
- A lower price also gives the 409, so the customer always confirms what they pay.
- An owner editing the restaurant at the same moment as a rating can bring back the old average until the next rating.
- Three small problems turned up and were left alone. An item id like 1e12 answers 500, a cart line worth over 99,999,999.99 answers 500, and search still lists dishes from a disabled category. They are in [analysis-gap.md](analysis-gap.md).
