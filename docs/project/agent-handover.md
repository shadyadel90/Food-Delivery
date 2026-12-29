# Agent handover

The request for the three small fixes, as it was sent. The answer is in [agent-reply.md](agent-reply.md). The request before it, for the eight fixes, is in git: `git show 3629a3e:docs/project/agent-handover.md`.

---

Shady, in another Claude session: "صلح الاخطاء" ("fix the errors"). That session passed it on with this note:

Shady asks to fix the errors. I read that as the three small bugs you found and left alone. Your 8 fixes were retested on a real database and all hold.

Continue on claude/optimistic-dirac-h9io3a from 3629a3e:

1. An item id like 1e12 answers 500. Answer 400, and use the same limit for the other ids a request can carry.
2. A cart line worth over 99,999,999.99 answers 500. Answer 400 with a clear message and leave the cart as it was.
3. Search still lists dishes from a disabled category. List only dishes that can be ordered, by the same rule as the cart.

As before: agents in parallel where the files don't overlap, a test for each fix that fails before it, one commit per fix, all the checks, and a run on a real PostGIS database. Update docs/project/ (analysis-gap, tests, handoff, sprints, implementation, and the handover and reply files).

Still don't merge, push to main or open a pull request: Shady hasn't approved the merge. Reply with the last commit, what changed for each, the check results and what you didn't check.
