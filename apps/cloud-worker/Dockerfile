# Multi-stage Node 22 + Playwright Chromium Production Container for @oasis/cloud-worker
# Strictly isolated headless cloud runtime (never bundled into macOS Oasis.app)
FROM node:22-bookworm-slim AS builder
WORKDIR /app

COPY package.json package-lock.json* tsconfig.base.json tsconfig.json ./
COPY packages/shared/package.json ./packages/shared/package.json
COPY apps/cloud-worker/package.json ./apps/cloud-worker/package.json

RUN npm install --ignore-scripts --no-audit --no-fund

COPY packages/shared ./packages/shared
COPY apps/cloud-worker ./apps/cloud-worker

RUN npx esbuild apps/cloud-worker/src/cli.ts \
  --bundle \
  --platform=node \
  --format=esm \
  --target=node22 \
  --alias:@oasis/shared=./packages/shared/src/index.ts \
  --external:playwright \
  --external:bufferutil \
  --external:utf-8-validate \
  --banner:js="import { createRequire as __oasisCreateRequire } from 'node:module'; globalThis.require = __oasisCreateRequire(import.meta.url);" \
  --outfile=/app/dist-worker/cli.mjs

FROM mcr.microsoft.com/playwright:v1.52.0-noble AS runner
WORKDIR /app

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8788 \
    OASIS_CLOUD_PLAYWRIGHT=1 \
    SCOUT_TOKENS_PER_MIN=2400

COPY --from=builder --chown=pwuser:pwuser /app/dist-worker/cli.mjs ./cli.mjs

USER pwuser
EXPOSE 8788

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8788) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "/app/cli.mjs"]
