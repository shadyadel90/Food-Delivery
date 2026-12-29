# Agent handover

The request for the eight fixes, as it was sent. The answer is in [agent-reply.md](agent-reply.md). The request before it, which started this branch, is in git: `git show 50be739:docs/project/agent-handover.md`.

---

Fix 8 bugs in shadyadel90/Food-Delivery. Shady asked to fix them before the branch is merged.

START: fetch and work from the branch claude/beautiful-brahmagupta-yrsw3s (50be739), not from main. Main is older. Read AGENTS.md and docs/project/analysis-gap.md first.

DO NOT merge, push to main, open a pull request, or touch the team's repo (abdullahashraf-dev). Push only to your own work branch. Shady tries it before any merge.

HOW: run several agents at the same time where the files don't overlap (for example sign-in code, cart and menu, errors and packages). Items 2, 3, 5 and 7 share the cart files, so one agent does them in order. Every fix gets a test that fails before it and passes after it. One commit per fix. Keep the layers and types rules in AGENTS.md.

BUGS (all seen in a real run on 29 December 2026, except where noted):
1. Sign-in code: 6 requests at once with the same code opened up to 5 sessions. Mark the code as used in one conditional UPDATE, like revokeValidRefreshToken. The limit on wrong guesses must also hold for simultaneous guesses. Files: otp.service.ts, otp.repository.ts.
2. A dish in a disabled menu can be added to the cart (200) and ordered (201). Refuse both, also for a disabled category.
3. The owner changed a price from 28 to 40 and the order was still charged 28. At checkout, compare with the current price. If it changed, answer 409 with a clear message, charge nothing and keep the cart, and make the cart show the current price so that the next try works.
4. A 5-star rating was saved but restaurant.averageRating stayed at 4.60. Recalculate the average when a rating is saved, in the same transaction.
5. Five fast "add" requests for one dish made several lines and lost a quantity. Lock the cart row while adding and at checkout. If you add a unique constraint, the migration must merge duplicate lines first.
6. Broken JSON answers 500, and the whole text, password included, goes to the log. Answer 400 (413 when too large) and never log the body.
7. quantity has no maximum: 1e12 answers 500 and 100000 is accepted. Set a maximum of 99 per line, also when adding to an existing line and when editing. Answer 400.
8. pnpm audit --prod lists 9 alerts: proxy-addr, zod, body-parser, morgan, qs, semver. Update to the patched versions and keep the lock file in step.

CHECK: pnpm lint, lint:arch, typecheck, test and build. Then run the API on a real PostGIS database: all migrations, the seed, one full order, and each bug again with simultaneous requests for 1 and 5. If something can't be run, say so. Don't call it passed.

DOCUMENT in docs/project/: update scope, sprints, implementation, implementation-design, implementation-plan, tests, handoff and analysis-gap, and add an ADR for each real decision (cart locking, price changed at checkout). Save this message in agent-handover.md and your reply in agent-reply.md. Update the API docs where answers changed.

REPLY with: the branch name and last commit, what changed for each of the 8, the check results, and what you did not check.
