# syntax=docker/dockerfile:1

FROM node:22-slim AS builder
WORKDIR /app/game

COPY game/package*.json ./
RUN npm ci

COPY game/ ./
RUN npm run build

FROM node:22-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=7777

COPY --from=builder /app/game/dist ./game/dist
COPY --from=builder /app/game/server/mp-server.mjs ./game/server/mp-server.mjs

EXPOSE 7777

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 7777) + '/healthz').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "game/server/mp-server.mjs"]
