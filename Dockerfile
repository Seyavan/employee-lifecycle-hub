FROM node:24-bookworm-slim AS build
WORKDIR /hub
COPY package.json package-lock.json tsconfig.json ./
RUN npm ci --no-audit --no-fund
COPY src/ ./src/
COPY ui/ ./ui/
COPY scripts/ ./scripts/
COPY test/ ./test/
RUN npm run check && npm test && npm run build && npm prune --omit=dev --no-audit --no-fund
FROM node:24-bookworm-slim
WORKDIR /hub
ENV NODE_ENV=production
COPY --from=build /hub/node_modules ./node_modules
COPY --from=build /hub/src ./src
COPY --from=build /hub/package.json ./
COPY --from=build /hub/dist/release ./dist/release
USER node
EXPOSE 3000
CMD ["node","src/server.ts"]
