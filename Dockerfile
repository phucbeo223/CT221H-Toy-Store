FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --include=dev --include=optional
COPY . .
ENV TOYJOY_RUNTIME=node
RUN npm run build

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv \
    && rm -rf /var/lib/apt/lists/*
COPY ml/requirements.txt /tmp/ml-requirements.txt
RUN python3 -m venv /opt/ml && /opt/ml/bin/pip install --no-cache-dir -r /tmp/ml-requirements.txt
ENV PYTHON_BIN=/opt/ml/bin/python
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/scripts ./scripts
COPY --from=build --chown=node:node /app/server ./server
COPY --from=build --chown=node:node /app/db ./db
COPY --from=build --chown=node:node /app/lib ./lib
COPY --from=build --chown=node:node /app/data ./data
COPY --from=build --chown=node:node /app/ml ./ml
COPY --from=build --chown=node:node /app/package.json ./package.json
RUN mkdir -p /app/.local/ml && chown -R node:node /app/.local
USER node
EXPOSE 5173
CMD ["node", "scripts/start-docker.mjs"]
