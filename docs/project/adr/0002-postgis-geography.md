# 2. Restaurant location as a PostGIS geography

- **Status:** Accepted, in use
- **Date:** 2026-08-22, commit `45e02c0`

## Context

A restaurant has a latitude and a longitude. The reason for choosing PostGIS is not recorded. Distance search is a likely reason (inferred from the spatial index), but no query in `src` uses distance today.

## Decision

Store the location in one required `geography(Point,4326)` column with a spatial index.

## Consequences

- Plain PostgreSQL is not enough: the database needs PostGIS, so Docker uses `postgis/postgis:16-3.5-alpine`.
- Coordinates are stored longitude first.
- The index costs some work on every write and nothing reads it yet.

## Evidence

- [1755861420000-InitialSchema.ts](../../../src/database/migrations/1755861420000-InitialSchema.ts)
- [restaurant.entity.ts](../../../src/models/restaurant.entity.ts)
- [docker-compose.yml](../../../docker-compose.yml)
