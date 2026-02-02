FROM node:22-alpine

RUN apk add --no-cache tini

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY . .

RUN mkdir -p /data/queue/pending /data/queue/processed

USER node

HEALTHCHECK --interval=30s --timeout=10s --start-period=20s --retries=3 \
    CMD node healthcheck.js || exit 1

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "index.js"]
