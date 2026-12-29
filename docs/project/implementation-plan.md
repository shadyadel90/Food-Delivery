# Implementation plan

The plan of the branch `claude/beautiful-brahmagupta-yrsw3s`, and of the eight fixes that continue it: what was done, in order, how each step was checked, and what comes next.
The latest request is in [agent-handover.md](agent-handover.md). No deadline is recorded.

The branch starts from this copy's `main` at `4671135`. Each fix is one commit with its own tests, so each can be reviewed alone.

## Steps

### 1. Bring in the team's work: `7e8fc61`

Merge the team's `main` (`881f8fb`). The two histories last met at `69524d3`. It is a merge commit, so every author's commits stay.

- **Conflicts** were in `.env.example`, `src/config/env.ts` and `README.md`. Settings from both sides were kept. The README kept this copy's layout and gained the team's parts on rate limiting and query performance.
- **Checked by**: 451 tests in 51 files passed on the merge alone. The merge changed no file in `src/services`, `src/repositories` or `src/handlers`, where this copy's cart, order and dashboard fixes live.

### 2. Correct one sentence in the API docs: `d004a86`

The API docs point the sample admin's sign-in at `SEED_PASSWORD`.

- **Checked by**: the final checks in step 6. It changes description text only and has no test of its own.

### 3. One session per refresh token: `160c714`

Using a refresh token is one conditional update. If it changes no row, the answer is 401.

- **Checked by**: [refresh-token.service.test.ts](../../tests/services/refresh-token.service.test.ts) and [refresh-token.repository.test.ts](../../tests/repositories/refresh-token.repository.test.ts). On a real PostgreSQL, one token used 8 times at once opened one session in each of 10 rounds.

### 4. Test code 123456 off by default: `c35053b`

The code works only with `OTP_TEST_CODE_ENABLED=true`, and never in production.

- **Checked by**: [env-otp-test-code.test.ts](../../tests/config/env-otp-test-code.test.ts), [otp.service.test.ts](../../tests/services/otp.service.test.ts) and [customer-auth.service.test.ts](../../tests/services/customer-auth.service.test.ts). Over HTTP it was refused by default, with `NODE_ENV` missing, and in production with the setting on. It was accepted in development with the setting on.

### 5. Orders only while the restaurant is open: `e8f60b5`

Placing an order answers 409 unless the status is `open`. Owners can set the status of their own restaurant. New restaurants start closed, so without the second part none could ever sell.

- **Checked by**: [place-order-restaurant-status.test.ts](../../tests/services/place-order-restaurant-status.test.ts), [restaurant.service.test.ts](../../tests/services/restaurant.service.test.ts), [update-restaurant-status.dto.test.ts](../../tests/dtos/update-restaurant-status.dto.test.ts) and [restaurant-management.integration.test.ts](../../tests/integration/restaurant-management.integration.test.ts). Over HTTP, orders were refused while closed, busy and paused, and accepted once the owner opened.

### 6. Check the final code

No commit: this step changes nothing.

- `pnpm lint`, `pnpm lint:arch` and `pnpm typecheck` passed. All 486 tests in 55 files passed.
- The API ran against a real PostGIS database, from sign-in to a delivered order. The Docker image could not be built unchanged there; [tests.md](tests.md) says why and lists what was not checked.
- The files and the history were searched for real keys and customer data. The result is in [handoff.md](handoff.md#before-this-goes-public).

### 7. Write the documents

The files in this folder, the README corrections, and a correction to the place-order diagrams (`aa95cc7`), which still showed the cart being cleared last. A file cannot name the commit that adds it, so list them with:

```bash
git log --oneline -- docs/project README.md
```

- **Checked by**: a script that tests every link and commit hash in this file, [scope.md](scope.md) and [sprints.md](sprints.md).

### 8. Let Macs with an Apple chip start the database: `e14f44a`

The PostGIS image is published for `amd64` only, so [docker-compose.yml](../../docker-compose.yml) now asks for that version. Docker Desktop emulates it on an Apple chip, which is slower.

- **Checked by**: the image's published list, and starting it on Linux. Not tried on a Mac.

### 9. Push the branch

Only the branch, and only to this copy. Nothing is merged, nothing goes to the team's repository, and the visibility stays as it is.

## The eight fixes before the merge

Shady asked for these after step 9. They are on the branch `claude/optimistic-dirac-h9io3a`, which continues from `50be739`. Each fix is one commit, and each has tests that failed on the old code.

1. **Split the work.** Three agents worked at the same time on files that do not overlap. The four cart fixes share files, so one agent made them in order.
2. **Cart, in order**: `8af9840` (hidden dishes), `f55dbc5` (changed price), `eebb3c5` (lock and unique constraint), `fa36c2f` (limit of 99).
3. **Sign-in codes and ratings**: `6819ef9`, `d23b7f0`.
4. **Errors and packages**: `0c4088d`, `b3b9970`.
5. **Bring them together, run everything on a real database** and compare with the old code. This found one thing the tests could not: the new constraint made the old index on cart lines unused. The migration in `eebb3c5` now drops it.
6. **Diagrams** (`37e93ed`) and these documents.

Results are in [tests.md](tests.md#the-eight-fixes-on-a-real-database).

## What comes next

1. **Shady tries it** on a Mac. The steps are in [handoff.md](handoff.md).
2. **Shady decides on the merge** into this copy's `main`. Use a merge commit: a squash would drop the team's separate commits, which step 1 kept on purpose. This differs from the squash rule in [CONTRIBUTING.md](../../CONTRIBUTING.md).
3. **Shady decides on visibility**, that is, whether this copy becomes public.
4. **The open gaps** come after that. They are listed in [analysis-gap.md](analysis-gap.md). No order or date is recorded for them.

Offering these fixes to the team is a separate choice, and none has been recorded.

## Related documents

- [implementation.md](implementation.md): what the code does
- [implementation-design.md](implementation-design.md): how it is put together
- [adr/README.md](adr/README.md): decisions and their recorded reasons
