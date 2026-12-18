FROM node:22-alpine
WORKDIR /app
COPY Backstage/package*.json ./
RUN npm ci --omit=dev && mkdir -p public/uploads && chown -R node:node /app
COPY --chown=node:node Backstage/ ./
USER node
ENV HOST=0.0.0.0 PORT=8080 NODE_ENV=production
EXPOSE 8080
CMD ["node","server.js"]
