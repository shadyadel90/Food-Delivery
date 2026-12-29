# Handoff

For whoever picks this up next: where the work stands, how to run it, and what to do before a deployment.

## Where the work stands

Everything is on `main`. The branch `claude/optimistic-dirac-h9io3a` was merged on 2026-12-29 with the merge commit `2b52aac`, which keeps every author's commits. `main` was at `4671135` before. The merge added:

- `7e8fc61`: the team's `main` as of `881f8fb`, with every author's commits kept
- `d004a86`: API docs that point the admin sign-in at `SEED_PASSWORD`
- `160c714`: a refresh token opens only one session
- `c35053b`: the test code 123456 is off unless a setting turns it on
- `e8f60b5`: orders are refused unless the restaurant is open, and owners can set the status
- `aa95cc7`: place-order diagrams that show the cart being cleared first
- `e14f44a`: PostGIS runs as `linux/amd64`, because its image has no Apple-chip version

Eight fixes, asked for before the merge:

- `6819ef9`: a sign-in code opens only one session
- `8af9840`: dishes from a disabled menu or category are refused
- `f55dbc5`: checkout answers 409 when a price changed
- `d23b7f0`: a rating updates the restaurant's average
- `eebb3c5`: the cart is locked while it changes, one line per dish
- `0c4088d`: broken JSON answers 400, and nothing sent reaches the log
- `fa36c2f`: at most 99 of one dish
- `b3b9970`: packages without known security alerts

Three smaller ones found on the way:

- `2ead128`: an id too large for the database answers 400
- `3cf7077`: a cart line or an order above 99,999,999.99 answers 400
- `85d002e`: search lists only dishes that can be ordered

**For anyone building an app on this:** after a 409 from `POST /orders`, show the message and load the cart again, because its prices may be new.

The checks passed. Results, and what was not checked, are in [tests.md](tests.md). Known problems are in [analysis-gap.md](analysis-gap.md). The reasons behind the decisions are in [adr/README.md](adr/README.md).

## Run it with Docker

These steps worked on Linux with one Dockerfile line replaced, but have not been tried exactly as written, or on a Mac. See [tests.md](tests.md#not-covered).

```bash
git clone https://github.com/shadyadel90/Food-Delivery.git
cd Food-Delivery
cp .env.example .env          # skip this if you already have a .env
```

If you already have a copy, run `git checkout main` and `git pull` instead of cloning. Open `.env` and set `SEED_PASSWORD` to a password of at least 8 characters. Then:

```bash
docker compose up --build
```

Leave that running, and in a second terminal:

```bash
docker compose exec api pnpm migrate
docker compose exec api pnpm seed
```

Open <http://localhost:3000/api/v1/docs>. You can call every endpoint from that page.

## Run the API without Docker

The database still runs in Docker. In `.env`, change `DATABASE_PORT` to `5433`: that is the port Docker opens on your computer, and `.env.example` ships `5432`. Set `SEED_PASSWORD` too. You need Node 20 or newer and pnpm 10.

```bash
docker compose up -d postgres
pnpm install
pnpm migrate
pnpm seed
pnpm dev
```

Stop the Docker API first if it is running, because both use port 3000.

## Sign in

The [seed](../../src/database/seeds/restaurant.seed.ts) creates these sample accounts. The password for all of them is your `SEED_PASSWORD`.

| Who | Phone | Sign in at |
|---|---|---|
| Admin | `+970599000000` | `POST /admin/login` |
| Customer, with a filled cart | `+970599000001` | `POST /customers/login` |
| Second customer | `+970599000002` | `POST /customers/login` |
| Owner of Smash Burger | `+970599000010` | `POST /restaurants/login` |
| Owner of Napoli Pizza | `+970599000020` | `POST /restaurants/login` |

No SMS is sent. When you register a new customer or ask for a sign-in code, the code is in the API log and lasts two minutes:

```bash
docker compose logs api | grep "OTP for"
```

To use 123456 instead, set `OTP_TEST_CODE_ENABLED=true` in `.env` and run `docker compose up -d` again. It never works with `NODE_ENV=production`.

## A database you already have

- Run `pnpm migrate`. Compared with `main` before the merge (`4671135`), there are four new migrations. Two only add indexes: [cart items](../../src/database/migrations/1789600000000-AddCartItemCartIdIndex.ts) and [dashboard dates](../../src/database/migrations/1795737600000-AddOrderWindowExpressionIndexes.ts).
- **Two migrations change data in carts, and undoing them does not bring it back.** [One](../../src/database/migrations/1798502400000-UniqueCartItemPerCart.ts) merges several lines of one dish into one, at most 99, and [the other](../../src/database/migrations/1798502500000-LimitCartItemQuantity.ts) cuts larger quantities to 99. Orders are not touched. Back up first if the carts matter.
- Run `pnpm install` and rebuild the Docker image, because packages changed.
- The seed does not change the password of an account that already has one ([`upsertUser`](../../src/database/seeds/restaurant.seed.ts#L244-L289)). If your database was seeded earlier, the old password still works and a new `SEED_PASSWORD` does nothing.
- The seed also leaves the status of existing restaurants alone. Any restaurant that is not `open` now refuses orders until its owner calls `PATCH /restaurants/{restaurantId}/status` with `{"status":"open"}`.
- An older `.env` still works, because every new setting has a default. The new settings are listed in [.env.example](../../.env.example).

For a clean start, `docker compose down -v` deletes the local database and everything in it. Then repeat the Docker steps.

<a id="before-this-goes-public"></a>

## This repo is public

Anyone can read the files and the full history. A search on 2026-12-29, before the merge, went through all files and the full history by pattern, with the package lock file left out. It found no real keys and no customer data. Pictures and film frames were only sampled by eye. What it did find:

- Placeholder signing secrets in [.env.example](../../.env.example#L15-L17).
- A local-only database password in [docker-compose.yml](../../docker-compose.yml) and [.env.example](../../.env.example).
- Sample phone numbers and `.local` addresses in the seed and the tests.
- An old fixed seed password in the git history. It was moved to `.env` in `4248d27` and belonged to sample users only. Do not reuse it.
- The commit email addresses of all contributors in the git history. Anyone can see them now, so tell the team if they do not know.

## Before a deployment

The compose file is for development only: it builds the `development` image. For a real server:

- Set `NODE_ENV=production`. If it is missing, the app runs as development and logs sign-in codes. The production [Dockerfile](../../Dockerfile) stage sets it.
- Replace all three secrets, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` and `DEVICE_ID_SECRET`, with different random values. The placeholders are long enough to pass the startup check, so the app will not warn you. `openssl rand -hex 32` makes one.
- Use a new database password, and keep `DATABASE_SYNC=false`.
- Set `CORS_ORIGIN` to your own site, and `TRUST_PROXY` to the number of proxies in front of the app.
- Plan how migrations will run. The production image does not include the tool that `pnpm migrate` uses.
- Read the first section of [analysis-gap.md](analysis-gap.md#fix-before-any-deployment).

**A push to `main` can publish an image.** The merge on 2026-12-29 started no GitHub Actions run, so it published nothing and GitHub has not checked the code. Actions may be turned off in the repo's settings. Once it is on, every push to `main` makes [ci-cd.yml](../../.github/workflows/ci-cd.yml) push a Docker image to Docker Hub, under the account in the repo's `DOCKER_USERNAME` secret and tagged `latest`. Whether this copy has those secrets is not recorded here. Check the repo's Actions secrets before turning Actions on: without them the job fails, and with them it publishes.

## Get the team's changes again later

Once, add the team's repo for reading and block pushes to it:

```bash
git remote add team https://github.com/abdullahashraf-dev/Food-Delivery.git
git remote set-url --push team DISABLED
```

Then, each time:

```bash
git checkout main
git pull
git checkout -b chore/team-update
git fetch team main
git merge team/main
pnpm install --frozen-lockfile
pnpm lint && pnpm lint:arch && pnpm typecheck && pnpm test
git push -u origin chore/team-update
```

Use a merge, not a rebase or a squash, so every author's commits stay as they are. If files conflict, keep this copy's own fixes: commits `638f972`, `79e42c1`, `4248d27`, `9e90230` and `56e768c`, plus the ones at the top of this page. [implementation.md](implementation.md) says what they do. Never push to `team`.
