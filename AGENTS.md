# AGENTS.md

Express 5 + TypeScript + TypeORM + PostgreSQL/PostGIS food-delivery API. Package manager: pnpm 10 (`packageManager` pinned). Docs workflow in CONTRIBUTING.md (GitHub Flow, squash merges).

## Verify before committing

Husky pre-commit runs all four; CI (`.github/workflows/ci-cd.yml`) runs the same:

```bash
pnpm lint        # oxlint
pnpm lint:arch   # scripts/check-arch-types.cjs + dependency-cruiser
pnpm typecheck   # tsc --noEmit
pnpm test        # node tests/run.mjs
```

## Architecture rules (enforced by `pnpm lint:arch` — will break commits)

- Layers: `routes -> controllers -> services -> repositories -> models`. Controllers stay thin; routes only wire middleware/controllers.
- Only repositories touch TypeORM/`AppDataSource`. Services may only import their own `*.repository.ts` (never the repositories barrel). Cross-module data goes through that module's service.
- Middleware and mappers must not import repositories, services, or the database.
- Named `type`/`interface` declarations live in `src/types/<module>/`, never inside `src/repositories` or `src/services`.
- No circular imports (except within `src/models`).

## Tests

- Custom runner: `pnpm test` runs `tests/run.mjs`, which spawns each `tests/**/*.test.ts` in its own `node --test` process with `tsx` and `--experimental-test-module-mocks`.
- Run a single test file directly:

```bash
node --import ./tests/setup.mjs --import tsx --experimental-test-module-mocks --disable-warning=ExperimentalWarning --test --test-reporter=spec tests/services/order.service.test.ts
```

- `tests/setup.mjs` sets safe env defaults (NODE_ENV=test, JWT secrets, localhost DB). Unit tests mock repositories via `node:test` module mocks; no database needed.

## Database / migrations

- Schema changes require a TypeORM migration in the same PR: `pnpm migration:generate -- src/database/migrations/Name` (the script already pins `-d src/database/data-source.ts`). Never rewrite a migration that landed on `main`.
- Apply with `pnpm migration:run` / `pnpm seed`. Seed is idempotent (creates customer `customer@food.local` with the password in `SEED_PASSWORD`, two seeded restaurants).
- PostGIS image (`postgis/postgis:16-3.5-alpine`) is required; `restaurant.geoLocation` is a `geography` column.

## Docker vs host

- Preferred stack run: `cp .env.example .env && docker compose up --build`. API on :3000, Postgres on **host port 5433**.
- Inside Compose, API uses `DATABASE_HOST=postgres`, `DATABASE_PORT=5432` (preset in compose). From the host, use `localhost:5433`. Do not mix these up.
- Rebuild the API image (`docker compose up --build`) after changing `package.json` scripts — the development target bakes in `package.json` (no volume mount), so `pnpm dev` inside the container won't see script edits. Only `./src` is volume-mounted; `tests/` and `scripts/` are not in the image.
- Host dev: `pnpm install` then `pnpm dev` (tsx watch). `.env.example` ships `DATABASE_PORT=5432` — change it to `5433` for host dev (the published Postgres port), or migrations/seed/API will fail to connect.

## Gotchas

- Env is validated with **zod** (`src/config/env.ts`) and the process exits on boot if invalid. README still claims Joi in two spots — that is stale; trust `src/config/env.ts`. Required vars are in `.env.example`.
- The test sign-in code `123456` works only with `OTP_TEST_CODE_ENABLED=true` (off by default, always off in production). In development the API log prints the real code.
- No formatter is configured (no prettier/biome) — match surrounding indentation/quotes by hand; `oxlint` is the only style gate.
- `migrate` is an alias for `migration:run`; `typeorm` script is the raw CLI (always pass `-d src/database/data-source.ts`, as the npm scripts do).
- OpenAPI docs use zod via `@asteasolutions/zod-to-openapi`; endpoint changes should update `src/docs/openapi.ts` in the same PR (per CONTRIBUTING).
- tsconfig: CommonJS modules, decorators + `emitDecoratorMetadata` (needed by TypeORM). Do not switch module system without checking entity loading.
