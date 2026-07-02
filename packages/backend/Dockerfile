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
# must exist before the bundle step; we never rely on install-time side
# effects for it.
RUN pnpm --filter @app/backend exec prisma generate \
 && pnpm --filter @app/backend run build

# Runtime stage: production dependencies only (prisma CLI is a runtime
# dependency because migrations are applied on boot), the generated client,
# the bundled server, and nothing else -- no sources, no tests, no toolchain.
FROM node:24-alpine AS runner
RUN corepack enable
WORKDIR /repo
ENV NODE_ENV=production

COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY packages/shared/package.json packages/shared/
COPY packages/backend/package.json packages/backend/
COPY packages/backend/prisma packages/backend/prisma
RUN pnpm install --frozen-lockfile --filter @app/backend... --prod --ignore-scripts \
 && pnpm --filter @app/backend exec prisma generate \
 && pnpm store prune

COPY --from=build /repo/packages/backend/dist packages/backend/dist
COPY packages/backend/docker-entrypoint.sh packages/backend/

WORKDIR /repo/packages/backend
USER node
EXPOSE 3000
ENTRYPOINT ["./docker-entrypoint.sh"]
