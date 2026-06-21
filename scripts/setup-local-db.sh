#!/usr/bin/env bash
set -euo pipefail

DB_NAME="${DB_NAME:-insurance_chatbot}"
DB_USER="${DB_USER:-$(whoami)}"
POSTGRES_URL="${POSTGRES_URL:-postgres://${DB_USER}@127.0.0.1:5432/${DB_NAME}}"

if ! psql -d postgres -Atc "SELECT 1 FROM pg_database WHERE datname='${DB_NAME}'" | grep -q 1; then
  createdb "${DB_NAME}"
  echo "Created database ${DB_NAME}"
else
  echo "Database ${DB_NAME} already exists"
fi

psql "${POSTGRES_URL}" -f backend/schema.sql
echo "Database schema ready at ${POSTGRES_URL}"
