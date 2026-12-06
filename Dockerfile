# syntax=docker/dockerfile:1

# --- Build stage -------------------------------------------------------------
# better-sqlite3 is a native module. Prebuilt binaries usually cover this
# platform, but the toolchain is here so a source build works if they don't.
FROM node:22-bookworm-slim AS builder

RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# Drop dev dependencies here, where the compiled native binding already exists,
# so the runtime stage needs no compiler at all.
RUN npm prune --omit=dev


# --- Runtime stage -----------------------------------------------------------
FROM node:22-bookworm-slim AS runtime

ENV NODE_ENV=production \
    DATABASE_PATH=/app/data/applications.sqlite

# The consent-record image is rasterised at runtime, and the base image ships no
# fonts at all — without these, every glyph renders blank.
RUN apt-get update \
    && apt-get install -y --no-install-recommends fonts-dejavu-core fontconfig \
    && fc-cache -f \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY package.json ./

# Owned by the unprivileged `node` user so a fresh named volume mounted here
# inherits writable ownership.
RUN mkdir -p /app/data && chown -R node:node /app

USER node

VOLUME ["/app/data"]

# The staff dashboard, when WEB_ENABLED is set. Documentation only: compose
# decides what is actually published, and binds this to host loopback.
EXPOSE 8080

CMD ["node", "dist/index.js"]
