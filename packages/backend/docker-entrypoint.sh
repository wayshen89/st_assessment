#!/bin/sh
# Apply pending migrations, then hand PID 1 to node so SIGTERM reaches it
# directly and `docker compose down` stops the container immediately.
set -e

./node_modules/.bin/prisma migrate deploy
exec node dist/server.cjs
