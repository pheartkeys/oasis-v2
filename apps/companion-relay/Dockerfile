# Multi-stage Node 22 Alpine Production Build for @oasis/companion-relay
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json* tsconfig.base.json tsconfig.json ./
COPY packages/shared/package.json ./packages/shared/package.json
COPY apps/companion-relay/package.json ./apps/companion-relay/package.json

RUN npm install --ignore-scripts --no-audit --no-fund

COPY packages/shared ./packages/shared
COPY apps/companion-relay ./apps/companion-relay

RUN npx esbuild apps/companion-relay/src/cli.ts \
  --bundle \
  --platform=node \
  --format=esm \
  --target=node22 \
  --alias:@oasis/shared=./packages/shared/src/index.ts \
  --external:bufferutil \
  --external:utf-8-validate \
  --banner:js="import { createRequire as __oasisCreateRequire } from 'node:module'; globalThis.require = __oasisCreateRequire(import.meta.url);" \
  --outfile=/app/dist-relay/cli.mjs

FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8787

COPY --from=builder /app/dist-relay/cli.mjs ./cli.mjs

USER node
EXPOSE 8787

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/health" >/dev/null || exit 1

CMD ["node", "/app/cli.mjs"]
