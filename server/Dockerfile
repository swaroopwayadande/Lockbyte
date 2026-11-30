FROM node:20-alpine AS deps
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

FROM node:20-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
RUN apk add --no-cache tini p7zip tar
COPY --from=deps /app/server/node_modules ./server/node_modules
COPY server ./server
COPY scripts ./scripts
COPY package.json ./
RUN mkdir -p /data/storage/files /data/storage/quarantine /data/storage/temp /data/backups && chown -R node:node /data
USER node
EXPOSE 5000
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "server/server.js"]
