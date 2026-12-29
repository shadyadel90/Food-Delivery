# 3. Settings checked with zod at startup

- **Status:** Accepted, in use
- **Date:** 2026-09-02, commit `0e18d20`

## Context

The first version (`84b553b`) used Joi. Commit `0e18d20` changed validation to zod. The reason is not recorded.

## Decision

Describe every setting in one zod schema. Print what is wrong and stop if a value is missing or invalid. The rest of the code reads the checked `env` object.

## Consequences

- A wrong setting is found at startup, not during a request.
- zod also describes requests and the API docs.
- Defaults can hide a missing value: without `NODE_ENV` the app runs as development. [ADR 7](0007-test-code-off-by-default.md) deals with one result of that.

## Evidence

- [env.ts](../../../src/config/env.ts)
- [.env.example](../../../.env.example)
- [env-otp-test-code.test.ts](../../../tests/config/env-otp-test-code.test.ts)
