#!/bin/sh
# Starts the database migration, then the worker and the web server side by side.
# If either process stops, the container exits so Railway restarts both.
set -e

mkdir -p "${LOCAL_UPLOAD_DIR:-/data/uploads}"
npm --workspace=@autopost/db run migrate:deploy
# Creates or updates the admin user from ADMIN_EMAIL / ADMIN_PASSWORD (safe to run on every start).
npm --workspace=@autopost/db run seed

node apps/worker/dist/index.js &
WORKER_PID=$!

./node_modules/.bin/next start apps/web -H 0.0.0.0 -p "${PORT:-3000}" &
WEB_PID=$!

trap 'kill $WORKER_PID $WEB_PID 2>/dev/null' TERM INT

while kill -0 "$WORKER_PID" 2>/dev/null && kill -0 "$WEB_PID" 2>/dev/null; do
  sleep 5
done

echo "A process exited; stopping the container so Railway restarts it."
kill "$WORKER_PID" "$WEB_PID" 2>/dev/null || true
exit 1
