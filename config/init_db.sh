#!/bin/sh
set -e
# Create least-privilege roles with passwords taken from the container environment.
psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  -v viewer_pw="$FDP_DB_VIEWER_PASSWORD" -v operator_pw="$FDP_DB_OPERATOR_PASSWORD" -v admin_pw="$FDP_DB_ADMIN_PASSWORD" \
  -f /sql/init_db.sql
