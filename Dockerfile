ARG NODE_VERSION=24
ARG PNPM_VERSION=11.28.5

# ========================================
# 1. BASE: Enable Corepack & pnpm
# ========================================

FROM node:${NODE_VERSION}-bookworm-slim AS base
WORKDIR /app
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@${PNPM_VERSION} --activate

# ========================================
# 2. BUILD: Install everything & build JS files
# ========================================

FROM base AS builder
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml* ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

COPY . .
RUN pnpm run contract:emit
RUN pnpm run build
RUN pnpm prune --prod

# ========================================
# 3. PRODUCTION: Copy final files and run
# ========================================

FROM node:${NODE_VERSION}-bookworm-slim AS production
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

# Run container as non-root user
USER node

COPY --chown=node:node --from=builder /app/node_modules ./node_modules
COPY --chown=node:node --from=builder /app/dist ./dist
COPY --chown=node:node --from=builder /app/package.json ./package.json

EXPOSE 3000

CMD ["node", "dist/main.js"]