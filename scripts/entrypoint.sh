#!/bin/sh
# Container entrypoint: apply database migrations (idempotent), then start API.
set -e

cd "$(dirname "$0")/.."

echo "Running database migrations..."
alembic upgrade head

echo "Starting uvicorn on port ${PORT:-8000}..."
exec uvicorn main:app --host 0.0.0.0 --port "${PORT:-8000}"
