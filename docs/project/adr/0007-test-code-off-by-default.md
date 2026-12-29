# 7. Test code 123456 off by default

- **Status:** Accepted, in use
- **Date:** 2026-12-29, commit `c35053b`

## Context

The code 123456 worked in development, and a missing `NODE_ENV` counts as development. A server started without it let anyone sign in with 123456. The commit message records this reason.

## Decision

Accept the code only when `OTP_TEST_CODE_ENABLED=true`, and never in production.

## Consequences

- Forgetting a setting now leaves the code off.
- Local testing still works without it, because development writes the real code to the API log.
- With the setting on and `NODE_ENV` missing, the code works. The setting must stay off on any shared server.

## Evidence

- [env.ts](../../../src/config/env.ts)
- [otp.service.ts](../../../src/services/otp.service.ts)
- [env-otp-test-code.test.ts](../../../tests/config/env-otp-test-code.test.ts)
- [otp.service.test.ts](../../../tests/services/otp.service.test.ts)
