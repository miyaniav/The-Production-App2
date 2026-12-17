# ==========================================
# Stage 1: Build the Frontend & Production Assets
# ==========================================
FROM node:22-alpine AS builder

WORKDIR /app

# Install build dependencies
COPY package.json ./
RUN npm install

# Copy application source code and configuration files
COPY tsconfig.json vite.config.ts index.html metadata.json ./
COPY firebase-applet-config.json* firebase-blueprint.json* ./
COPY public ./public
COPY backend ./backend
COPY src ./src

# Build the frontend single-page application into /app/dist
RUN npm run build

# ==========================================
# Stage 2: Production Runtime
# ==========================================
FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

# Install curl for container health check
RUN apk add --no-cache curl

# Install runtime dependencies
COPY package.json ./
RUN npm install --omit=dev && npm cache clean --force

# Copy compiled frontend distribution from builder stage
COPY --from=builder /app/dist ./dist

# Copy backend server code, shared domain configs/types/utils, and Firebase configs
COPY server.ts tsconfig.json ./
COPY backend ./backend
COPY src/config ./src/config
COPY src/types ./src/types
COPY src/utils ./src/utils
COPY firebase-applet-config.json* firebase-blueprint.json* ./

# Expose production port (AI Studio & Cloud Run --port=3000)
EXPOSE 3000

# Container Health Check
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -f http://localhost:3000/api/health || exit 1

RUN chown -R 1000:1000 /app
USER 1000

# Start the full-stack Express & static server
CMD ["npm", "start"]
