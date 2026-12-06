FROM node:24-slim AS build
WORKDIR /app
RUN npm i -g pnpm@11
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml .npmrc tsconfig.base.json ./
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/
RUN pnpm install --filter @rag/web... --frozen-lockfile
COPY apps/web apps/web
RUN pnpm --filter @rag/web build

FROM nginx:1.29-alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
