# 14. Count a sign-in guess before checking it

- **Status:** Accepted, in use
- **Date:** 2026-12-29, commit `6819ef9`

## Context

One sign-in code sent several times at once opened several sessions. The limit of five guesses was checked before the count went up, so up to 28 of 30 simultaneous guesses were compared.

## Decision

Two conditional updates, like [refresh tokens](0006-single-use-refresh-tokens.md):

1. Count the guess, only if the code is unused, not expired and has fewer than five guesses. Without a counted guess, the code is not compared.
2. If the code is right, mark it as used, only if it is still unused. Only the request that changed the row signs in.

## Consequences

- A right code counts as one of the five guesses too.
- A locked code keeps answering 429 until it expires. Before, the first request got 429 and later ones 400. It is not marked as used, because the fifth guess may be the right one and still on its way.
- Counting after the comparison would be simpler, but a right guess hidden among many would still get through.

## Evidence

- [otp.service.ts](../../../src/services/otp.service.ts), [otp.repository.ts](../../../src/repositories/otp.repository.ts)
- [otp.service.test.ts](../../../tests/services/otp.service.test.ts), [otp.repository.test.ts](../../../tests/repositories/otp.repository.test.ts)
