# Build from the repo root so the pnpm workspace (lockfile + shared package)
# is available: docker build -f packages/frontend/Dockerfile .
FROM node:24-alpine AS build
RUN corepack enable
WORKDIR /repo

COPY pnpm-workspace.yaml package.json pnpm-lock.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/frontend/package.json packages/frontend/
RUN pnpm install --frozen-lockfile --filter @app/frontend...

COPY packages/shared packages/shared
COPY packages/frontend packages/frontend
RUN pnpm --filter @app/frontend run build

FROM nginx:alpine
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /repo/packages/frontend/dist /usr/share/nginx/html
