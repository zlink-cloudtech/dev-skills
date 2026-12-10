# Stage 1: Build
FROM node:20-alpine AS builder
RUN corepack enable
WORKDIR /workspace
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY backend/package.json backend/
COPY tsconfig.base.json ./
RUN pnpm install --frozen-lockfile
COPY backend/ backend/
RUN pnpm --filter backend build

# Stage 2: Production
FROM node:20-alpine
WORKDIR /app
COPY --from=builder /workspace/backend/dist ./dist
COPY --from=builder /workspace/backend/package.json ./
COPY --from=builder /workspace/backend/node_modules ./node_modules
RUN mkdir -p /data && chown node:node /data
ENV PORT=3000 STORAGE_DIR=/data NODE_ENV=production
USER node
VOLUME ["/data"]
EXPOSE 3000
CMD ["node", "dist/index.js"]
