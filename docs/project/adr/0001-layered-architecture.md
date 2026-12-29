# 1. Layers checked by a tool

- **Status:** Accepted, in use
- **Date:** 2026-09-18, commit `1c89f24`

## Context

The code is split into routes, controllers, services, repositories and models. The commit message says "force code architecture". Why it was needed then is not recorded. Comments in the rules file say what each rule protects, for example that circular imports "hide layer violations and make changes unsafe".

## Decision

Each layer may use only the ones below it. Only repositories reach the database, and a service may use only its own repository. dependency-cruiser and a small script check this in `pnpm lint:arch`, before each commit and in CI.

## Consequences

- A change that breaks a rule fails the check.
- To use another module's data, a service must call that module's service.
- Named types must live in `src/types`, not beside the service or repository.

## Evidence

- [.dependency-cruiser.cjs](../../../.dependency-cruiser.cjs)
- [check-arch-types.cjs](../../../scripts/check-arch-types.cjs)
- [CONTRIBUTING.md](../../../CONTRIBUTING.md)
- [ci-cd.yml](../../../.github/workflows/ci-cd.yml)
- later rule changes: `6a405e0`, `30e1466`, `51c11e3`
