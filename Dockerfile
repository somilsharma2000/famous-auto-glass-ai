# API host image (any Docker host: VPS/Render/Fly/Railway).
# Zero npm deps. SQLite demo data lives on /data volume — mount persistent
# disk there or leads are lost on redeploy. Postgres wiring not done yet.
FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY apps/api ./apps/api
RUN mkdir -p /data && chown node:node /data
USER node
ENV PORT=8787 DB_PATH=/data/famous-auto-glass.db APP_MODE=hosted-demo
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:8787/health || exit 1
CMD ["node", "apps/api/server.js"]
