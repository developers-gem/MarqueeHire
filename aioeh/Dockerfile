# syntax=docker/dockerfile:1.7
# All in One Event Hire — one Next.js application (website + CMS + API) in one image.
#   docker build -t aioeh .
#   docker run -p 3000:3000 --env-file deploy/env/app.env aioeh
# Runs as the unprivileged `node` user; configuration comes only from the environment; logs go to stdout.

ARG NODE_IMAGE=node:22.23-bookworm-slim

# ---------------------------------------------------------------- dependencies (incl. dev, for the build)
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# Optional build secret `extra_ca` (a PEM bundle) for builds behind a TLS-inspecting proxy; HTTPS_PROXY is a predefined build arg.
RUN --mount=type=cache,target=/root/.npm --mount=type=secret,id=extra_ca,required=false \
    if [ -f /run/secrets/extra_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/extra_ca npm_config_cafile=/run/secrets/extra_ca; fi; \
    npm ci --no-audit --no-fund

# ---------------------------------------------------------------- Next.js production build
FROM deps AS build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npx next build

# ---------------------------------------------------------------- runtime (Next.js standalone output: only traced files)
FROM ${NODE_IMAGE} AS app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
# server.js, the server bundle, the node_modules it actually uses, src/server + scripts + data (for seed/integrity)
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --chown=node:node public ./public
# media lives on a volume (or Cloudinary), never in the image; brand assets ship here and seed a fresh volume
RUN rm -rf storage && mkdir -p storage/media storage/cache storage/runtime
COPY --chown=node:node storage/media/brand ./storage/media/brand
RUN chown -R node:node storage
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
