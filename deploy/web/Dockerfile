# syntax=docker/dockerfile:1.7
#
# Production image for the Next.js web app (apps/web).
# Build from the repository root:
#   docker build -f deploy/web/Dockerfile \
#     --build-arg NEXT_PUBLIC_SITE_URL=https://<your-domain> \
#     -t blueprint-authority-web .
#
# The build downloads Google Fonts (next/font/google), so the build machine
# needs internet access. The running container does not.
#
# Before go-live, pin the base image to its digest (node@sha256:...).

ARG NODE_IMAGE=node:22-bookworm-slim

# ---------------------------------------------------------------------------
# Dependencies from the locked file. Install scripts are skipped, as in CI
# (the only one is the husky git hook, which is not wanted in an image).
# ---------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY apps/web/package.json apps/web/package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund

# ---------------------------------------------------------------------------
# Build
# ---------------------------------------------------------------------------
FROM deps AS build
COPY apps/web/ ./

# Public address of the web app; it is written into the built pages.
ARG NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL} \
    NEXT_TELEMETRY_DISABLED=1 \
    NEXT_OUTPUT_STANDALONE=1 \
    NODE_OPTIONS=--max-old-space-size=4096 \
    NODE_ENV=production

# Owner request 16 Dec 2026 (faster deploys): keep Next.js's build cache between
# releases, so a small change does not recompile every page from scratch.
# The cache only ever grows, and the build loads its index into memory: on 30 Dec 2026 it had reached 5.7 GB and a build
# used up the server's memory and took the site down. So start again from an empty cache once it is over the limit.
RUN --mount=type=cache,id=blueprint-next-cache,target=/app/.next/cache \
    set -eux; \
    test -n "${NEXT_PUBLIC_SITE_URL}" || { echo "Set --build-arg NEXT_PUBLIC_SITE_URL" >&2; exit 1; }; \
    if [ "$(du -sm .next/cache | cut -f1)" -gt 2000 ]; then rm -rf .next/cache/webpack; fi; \
    npm run build; \
    test -f .next/standalone/server.js; \
    mkdir -p public

# ---------------------------------------------------------------------------
# Runtime: only the standalone server, static files and public folder.
# ---------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS runtime
WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends tini \
    && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000

COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:3000/').then(r=>process.exit(r.status<500?0:1)).catch(()=>process.exit(1))"]

ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "server.js"]
