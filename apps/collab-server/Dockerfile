FROM node:22-slim AS base
WORKDIR /workspace/apps/collab-server

FROM base AS dev
COPY apps/collab-server/package.json ./
RUN npm install
COPY apps/collab-server/ ./
RUN npx tsc
CMD ["node", "dist/index.js"]
