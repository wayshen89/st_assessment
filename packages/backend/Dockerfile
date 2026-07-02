# Build from the repo root so the pnpm workspace (lockfile + shared package)
# is available: docker build -f packages/backend/Dockerfile .
FROM node:24-alpine AS build
RUN corepack enable
WORKDIR /repo

# Dependency layer: manifests plus the prisma schema, which the backend's
# postinstall (prisma generate) needs.
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/backend/package.json packages/backend/
COPY packages/backend/prisma packages/backend/prisma
RUN pnpm install --frozen-lockfile --filter @app/backend...

COPY packages/shared packages/shared
COPY packages/backend packages/backend

# Explicit generate: the client (with the musl engines from binaryTargets)
# must exist before the bundle step, and we never want to rely on install-time
# side effects for it.
RUN pnpm --filter @app/backend exec prisma generate \
 && pnpm --filter @app/backend run build

WORKDIR /repo/packages/backend
ENV NODE_ENV=production
EXPOSE 3000

# Apply migrations, then serve. The bundle keeps @prisma/client external, so
# the generated client and its engines are loaded from node_modules.
CMD ["sh", "-c", "pnpm exec prisma migrate deploy && node dist/server.cjs"]
