FROM node:24-slim AS build
WORKDIR /app
RUN npm i -g pnpm@11
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml .npmrc tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN pnpm install --filter @rag/api... --frozen-lockfile
COPY apps/api apps/api
RUN pnpm --filter @rag/api build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/api/package.json apps/api/
COPY db db
USER node
EXPOSE 8080
CMD ["node", "apps/api/dist/server.js"]
