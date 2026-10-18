# syntax=docker/dockerfile:1.7
# Build context: this repository's root.  docker build -t stayledger-api .
FROM node:24.22.0-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable pnpm
WORKDIR /repo
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY contracts/package.json contracts/

FROM base AS build
# Test-only binaries (mongodb-memory-server) are not needed in the image.
ENV MONGOMS_DISABLE_POSTINSTALL=1
RUN pnpm install --frozen-lockfile
COPY contracts contracts
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src src
RUN pnpm build

FROM base AS prod-deps
RUN pnpm install --frozen-lockfile --prod

FROM node:24.22.0-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=prod-deps --chown=node:node /repo/node_modules ./node_modules
COPY --from=prod-deps --chown=node:node /repo/package.json ./
# node_modules/@stayledger/contracts links to ./contracts, which runs from its build output.
COPY --from=build --chown=node:node /repo/contracts/package.json ./contracts/
COPY --from=build --chown=node:node /repo/contracts/dist ./contracts/dist
COPY --from=build --chown=node:node /repo/dist ./dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js"]
