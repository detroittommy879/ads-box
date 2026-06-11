# ads-box — single-container ad network.
#
# Build:   docker build -t ads-box .
# Run:     docker run -p 3000:3000 -v $(pwd)/ads:/app/ads -v $(pwd)/data:/app/data ads-box
# Compose: docker compose up -d

FROM node:20-alpine AS deps

WORKDIR /app
COPY package.json package-lock.json* ./
# Use ci when a lockfile is present, fall back to install otherwise.
RUN if [ -f package-lock.json ]; then npm ci --omit=dev --no-audit --no-fund; \
    else npm install --omit=dev --no-audit --no-fund; fi

FROM node:20-alpine

# Run as a non-root user. Alpine's `node` user is uid 1000.
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    ADS_DIR=/app/ads \
    DATA_DIR=/app/data

# Production deps from the previous stage.
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
# Application source. We don't copy ./ads or ./data here — those are
# expected to be mounted as volumes at runtime.
COPY --chown=node:node package.json ./
COPY --chown=node:node server.mjs ./
COPY --chown=node:node scripts ./scripts
COPY --chown=node:node src ./src

# Create the writable directories. The host mount points will replace
# these at runtime, but having them in the image means the container
# also works standalone (e.g. for `docker run` without mounts, during
# development).
RUN mkdir -p /app/ads /app/data \
    && chown -R node:node /app/ads /app/data
USER node

EXPOSE 3000

# A simple healthcheck — the embed widget only needs /api/ads to be
# healthy, so we hit that and look for a 2xx.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O - http://127.0.0.1:3000/api/ads > /dev/null || exit 1

CMD ["node", "server.mjs"]
