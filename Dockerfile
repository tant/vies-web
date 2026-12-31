# Multi-stage Dockerfile for Next.js + PayloadCMS production deployment
# Requires `output: 'standalone'` in next.config.mjs

# Ghim phiên bản Node để các stage dùng cùng bản và tránh cache của tag trôi.
FROM node:26.15.1-alpine AS base

# ---------------------------------------------------------------------------
# Stage 1: Install dependencies
# ---------------------------------------------------------------------------
FROM base AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install -g pnpm@12.29.0 && pnpm i --frozen-lockfile

# ---------------------------------------------------------------------------
# Stage 2: Build the application
# ---------------------------------------------------------------------------
FROM base AS builder
WORKDIR /app

# Build-time env vars
# DATABASE_URL uses a dummy value at build time — the real one is injected at runtime.
# PayloadCMS needs a valid connection string format during `next build`.
# prodMigrations applies pending migrations when the container starts (see HEALTHCHECK).
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_UMAMI_HOST
ARG NEXT_PUBLIC_UMAMI_WEBSITE_ID
ARG PAYLOAD_SECRET=build-time-secret-placeholder

ENV DATABASE_URL=postgresql://placeholder:placeholder@localhost:5432/placeholder
ENV PAYLOAD_SECRET=${PAYLOAD_SECRET}
ENV NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL}
ENV NEXT_PUBLIC_UMAMI_HOST=${NEXT_PUBLIC_UMAMI_HOST}
ENV NEXT_PUBLIC_UMAMI_WEBSITE_ID=${NEXT_PUBLIC_UMAMI_WEBSITE_ID}
ENV NEXT_TELEMETRY_DISABLED=1

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Vân tay nội dung (SDO-300) — CI đợi vies.com.vn/version.txt trả đúng giá trị
# này sau khi triển khai. Xem scripts/van-tay.sh.
RUN sh scripts/van-tay.sh > public/version.txt

RUN npm install -g pnpm@12.29.0 && pnpm run build

# ---------------------------------------------------------------------------
# Stage 3: Production runner
# ---------------------------------------------------------------------------
FROM base AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public

# Prerender cache directory
RUN mkdir .next
RUN chown nextjs:nodejs .next

# Media upload directory — mount a persistent volume here
RUN mkdir -p /app/media
RUN chown nextjs:nodejs /app/media

# Standalone output + static files
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static


USER nextjs

EXPOSE 3000

ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

# Trang /products buộc Payload khởi tạo (chạy prodMigrations) và đọc bảng sản phẩm.
# Docker Swarm cập nhật kiểu start-first: container cũ tiếp tục phục vụ tới khi
# container mới healthy, nên migration hoặc truy vấn hỏng không lên được site.
HEALTHCHECK --interval=30s --timeout=20s --start-period=180s --start-interval=3s --retries=5 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/products').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]

CMD ["node", "server.js"]
