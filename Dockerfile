# ---------- 1) Build du frontend ----------
FROM node:20-alpine AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
# même domaine que l'API : le frontend appelle /api
ENV VITE_API_URL=/api
RUN npm run build

# ---------- 2) Image finale : backend Bun + frontend statique ----------
FROM oven/bun:1-alpine
WORKDIR /app/backend
ENV NODE_ENV=production

COPY backend/package.json ./
RUN bun install --production

COPY backend/ ./
COPY --from=frontend /app/frontend/dist /app/frontend/dist

EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${PORT:-5000}/api/health || exit 1

CMD ["bun", "run", "index.ts"]
