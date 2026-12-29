# Agent handover

The request this branch was made from, as Shady sent it. The answer is in [agent-reply.md](agent-reply.md).

---

This repo is Shady's own copy of a team project. The team's original, https://github.com/abdullahashraf-dev/Food-Delivery, is public now and has moved on. Bring this copy up to date with it, finish the fixes and write the documentation. Work on a new branch. Do not merge, do not change the repo's visibility, and push nothing to the team's repo: Shady tries it first.

Use more than one agent at the same time for parts 2 and 4, then read everything together.

1. Update from the team
- Fetch main from the original and merge it into the branch. Keep the full history and every author's commits.
- Keep this copy's own fixes where they meet the team's changes: price and total on cart items, one order for repeated taps, cancel against confirm, the 409 for a dish from a second restaurant, cancelled orders out of the dashboard money, no cart.total_items, SEED_PASSWORD from .env, this README with its pictures and film.
- Keep the team's new work whole: rate limits, device identity, docs hidden in production, performance scripts, new indexes. Add its README parts on rate limiting and performance to ours.

2. Fixes, each in its own commit with tests
- Refresh token: the same token used twice at once must open one session, not two. src/services/refresh-token.service.ts reads the token and then revokes it. Make the revoke one conditional update and refuse when it changes no row.
- Test code 123456: it works whenever NODE_ENV is missing, because env.ts defaults to development. Make it work only when an env setting turns it on, off by default, and never in production.
- Closed restaurants: placing an order must be refused with 409 unless the restaurant's status is open. Owners have no way to open a restaurant today and new ones start closed, so also let an owner set the status of their own restaurant, or no new restaurant could ever sell.
- Not in this job: online payment and sending SMS. Both need an outside service. Keep them in the README under "Not built yet".

3. Checks
- Install the locked packages. Run lint, lint:arch, typecheck and test on the final state.
- If Docker runs, start it with real PostGIS, then migrate, seed, and go from sign-in to cart to order to delivered over HTTP. If it doesn't run, say so.
- Look for real keys or real customer data before this goes public, and list anything found without copying the value.

4. Documentation in docs/project/, one file each: scope, sprints, implementation, implementation-design, implementation-plan, tests, handoff, analysis-gap, and adr/ with an index
- Take every fact from the code, tests or git history and name the file or commit. Where a reason or a date isn't recorded, say so. Link to docs already in the repo instead of repeating them.
- Say at the top of the README that it is a team project, link the team's original, and name what Shady did from their own commits only. Correct any endpoint or test count that changed.
- Save this message as docs/project/agent-handover.md and your answer as docs/project/agent-reply.md.

Push the branch. Reply with its name, what changed, the check results, what you couldn't check, and the exact steps for Shady to try it on a Mac.
