ARG NODE_IMAGE=node:22-alpine
FROM ${NODE_IMAGE}
WORKDIR /app/Backstage
COPY Backstage/package.json Backstage/package-lock.json ./
RUN npm ci --ignore-scripts --omit=dev --no-audit --no-fund && mkdir -p public/uploads && chown node:node public/uploads
COPY Backstage/server.js Backstage/db.js Backstage/accessControl.js ./
COPY Backstage/repositories/ ./repositories/
COPY Backstage/public/app.js Backstage/public/index.html Backstage/public/styles.css ./public/
COPY Backstage/scripts/checkMiniRelease.js ./scripts/
COPY frontend/config/network.js /app/frontend/config/
COPY frontend/project.config.json /app/frontend/
USER node
CMD ["node", "server.js"]
