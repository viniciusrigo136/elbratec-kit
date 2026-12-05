# Worker da Central de Pós-Venda: filas (pgmq), IA, antivírus (cliente clamd), PDFs (Chromium).
# Build a partir da RAIZ do monorepo:  docker build -f deploy/worker.Dockerfile -t elbratec-worker .
# Segredos NUNCA entram na imagem: chegam por variáveis de ambiente do provedor (ver docs/IMPLANTACAO.md).
# Atrás de proxy com CA própria: --secret id=extra_ca,src=<ca.crt> (montado só durante o RUN, não fica na imagem).

FROM node:22-bookworm-slim AS build
WORKDIR /repo
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/worker/package.json apps/worker/
COPY packages/ai/package.json packages/ai/
COPY packages/messaging/package.json packages/messaging/
COPY packages/shared/package.json packages/shared/
RUN --mount=type=secret,id=extra_ca,required=false,mode=0444 \
    if [ -f /run/secrets/extra_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/extra_ca; fi; \
    pnpm install --frozen-lockfile --filter @elbratec/worker...
COPY apps/worker apps/worker
COPY packages/ai packages/ai
COPY packages/messaging packages/messaging
COPY packages/shared packages/shared
RUN pnpm --filter @elbratec/worker build

FROM node:22-bookworm-slim AS runtime
# Chromium do Debian para os relatórios em PDF; fontes para acentuação correta
RUN --mount=type=secret,id=extra_ca,required=false,mode=0444 \
    if [ -f /run/secrets/extra_ca ]; then echo "Acquire::https::CaInfo \"/run/secrets/extra_ca\";" > /etc/apt/apt.conf.d/99ca; fi; \
    sed -i 's|http://deb.debian.org|https://deb.debian.org|g' /etc/apt/sources.list.d/debian.sources; \
    apt-get update \
 && apt-get install -y --no-install-recommends chromium fonts-dejavu-core fonts-liberation ca-certificates tini \
 && rm -rf /var/lib/apt/lists/* /etc/apt/apt.conf.d/99ca
WORKDIR /app
RUN --mount=type=secret,id=extra_ca,required=false,mode=0444 \
    if [ -f /run/secrets/extra_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/extra_ca; fi; \
    npm init -y >/dev/null && npm pkg set type=module && npm install --omit=dev --no-audit --no-fund playwright-core@1.63.0 && npm cache clean --force
COPY --from=build /repo/apps/worker/dist ./dist
ENV NODE_ENV=production \
    CHROMIUM_PATH=/usr/bin/chromium
USER node
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "--enable-source-maps", "dist/index.js"]
