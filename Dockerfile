# syntax=docker/dockerfile:1
# ---------------------------------------------------------------------------
# Weblance production image
#
# Stages:
#   deps    - installs the exact dependency tree from package-lock.json
#   builder - generates the Prisma client and builds the Next.js app; this
#             stage also carries the Prisma CLI, migrations, seed and worker
#             sources, so docker-compose uses it for one-off migrations and the
#             background worker
#   runner  - minimal runtime image that serves the standalone Next.js server
# ---------------------------------------------------------------------------
FROM node:22-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
# Prisma needs OpenSSL at runtime; ca-certificates is required for outbound HTTPS.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# --- dependencies ----------------------------------------------------------
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# --- build -----------------------------------------------------------------
FROM base AS builder
# Build-time placeholders only. Next.js reads server configuration at runtime,
# so these values are never baked into a deployed image and no real secret
# should be passed as a build argument.
ENV DATABASE_URL="postgresql://build:build@127.0.0.1:5432/build?schema=public" \
    AUTH_SECRET="build-time-placeholder-not-used-at-runtime-000" \
    APP_ENCRYPTION_KEY="0000000000000000000000000000000000000000000000000000000000000000" \
    APP_URL="http://localhost:3000" \
    MAIL_TRANSPORT="local" \
    STORAGE_DRIVER="local" \
    JOB_QUEUE_DRIVER="database"
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# --- runtime ---------------------------------------------------------------
FROM base AS runner
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    STORAGE_LOCAL_DIR=/app/storage
RUN groupadd --system --gid 1001 nodejs \
  && useradd --system --uid 1001 --gid nodejs nextjs \
  && mkdir -p /app/storage \
  && chown -R nextjs:nodejs /app/storage

# The standalone server bundles only the traced application files.
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
# Prisma's schema engine and generated client live outside the traced bundle.
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/@prisma/client ./node_modules/@prisma/client

USER nextjs
EXPOSE 3000

# Readiness probe: process is up AND PostgreSQL is reachable.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
