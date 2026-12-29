# 9. Rate limits by user, device, account and network

- **Status:** Accepted, in use
- **Date:** 2026-11-18, commit `564b2e8`; device identity on 2026-12-29, commit `be4113a`

## Context

The first version limited repeated requests. The second added device identity. The commits do not record a reason. The tests show the aim (inferred): devices on one network do not use up each other's limit, and dropping cookies does not avoid it.

## Decision

Count general requests by user or device, and sign-in requests by device and by account. Add a higher limit per IP address to both. Recognise a device by a signed cookie, or by a fingerprint when there is none.

## Consequences

- People who share a network keep separate limits, up to the network limit.
- The API sets a cookie that lasts one year.
- Counts are kept in each process's memory, so several copies of the API do not share them.
- Behind a proxy, `TRUST_PROXY` must be set, or visitors share the proxy's address.

## Evidence

- [rate-limit.middleware.ts](../../../src/middlewares/rate-limit.middleware.ts)
- [rate-limit-key.ts](../../../src/middlewares/rate-limit-key.ts)
- [device-identity.middleware.ts](../../../src/middlewares/device-identity.middleware.ts)
- [rate-limit.integration.test.ts](../../../tests/integration/rate-limit.integration.test.ts)
