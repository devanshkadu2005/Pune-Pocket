#!/bin/sh
# Spins up a throwaway PostGIS, applies the migration and runs the RLS assertions.
set -e
D=$(cd "$(dirname "$0")/.." && pwd -W 2>/dev/null || pwd)
docker rm -f pp-test >/dev/null 2>&1 || true
docker run -d --name pp-test -e POSTGRES_PASSWORD=x -v "$D:/s:ro" postgis/postgis:16-3.4 >/dev/null
trap 'docker rm -f pp-test >/dev/null 2>&1' EXIT
until docker exec pp-test pg_isready -U postgres >/dev/null 2>&1; do sleep 1; done; sleep 3
docker exec pp-test psql -U postgres -v ON_ERROR_STOP=1 -q -f /s/tests/rls_test.sql
