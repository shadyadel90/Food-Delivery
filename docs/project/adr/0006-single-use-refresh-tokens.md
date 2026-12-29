# 6. A refresh token opens one session

- **Status:** Accepted, in use
- **Date:** 2026-10-09, commit `30e1466`; made safe for simultaneous use on 2026-12-29, commit `160c714`

## Context

Customer sign-in came with refresh tokens that are replaced on each use. The reason is not recorded. The first version read the token and then revoked it, so two requests at once could both get a session, as `160c714` explains.

## Decision

Store only a hash of each token. Use it up with one conditional `UPDATE`, and answer 401 when no row changes.

## Consequences

- The same token cannot open two sessions.
- If the answer to a refresh is lost on the way, the client has to sign in again.
- The old token is used up before the new one is stored. These are two steps, not one transaction.

## Evidence

- [refresh-token.repository.ts](../../../src/repositories/refresh-token.repository.ts)
- [refresh-token.service.ts](../../../src/services/refresh-token.service.ts)
- [jwt.ts](../../../src/shared/jwt.ts)
- [refresh-token.repository.test.ts](../../../tests/repositories/refresh-token.repository.test.ts)
- [refresh-token.service.test.ts](../../../tests/services/refresh-token.service.test.ts)
