# ─── Stage 1: Dependencies ───────────────────
FROM node:20-alpine AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production

# ─── Stage 2: Runtime ────────────────────────
FROM node:20-alpine AS runtime
WORKDIR /app
RUN addgroup -S cdss && adduser -S cdss -G cdss
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN chown -R cdss:cdss /app
USER cdss
EXPOSE 5000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s \
  CMD wget -qO- http://localhost:5000/api/health || exit 1
CMD ["node", "src/server.js"]
