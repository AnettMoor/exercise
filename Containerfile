# Builds the frontend and backend, then copies only what the server needs into a slim runtime.
# The same image runs the API and the one-shot migrate + ingest step (see compose.yaml).
# The findings dataset is not part of the image; compose mounts it.

FROM docker.io/library/node:26.8.1-trixie-slim AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc tsconfig.base.json ./
COPY types/package.json types/
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci
COPY types types
COPY backend backend
COPY frontend frontend
RUN npm run build

FROM docker.io/library/node:26.8.1-trixie-slim AS deps
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY types/package.json types/
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci --omit=dev --workspace backend --include-workspace-root=false && npm cache clean --force

FROM docker.io/library/node:26.8.1-trixie-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules node_modules
# Shared with the frontend and run as TypeScript source, which Node strips of its types.
COPY types/package.json types/
COPY types/src types/src
COPY backend/package.json backend/
COPY --from=build /app/backend/dist backend/dist
COPY --from=build /app/frontend/dist frontend/dist
COPY database/migrations database/migrations
COPY database/functions database/functions
COPY database/glossary.json database/
# The default paths in config are relative to backend/.
WORKDIR /app/backend
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
