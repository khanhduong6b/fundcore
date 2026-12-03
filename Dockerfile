# syntax=docker/dockerfile:1
FROM node:24-alpine AS build
WORKDIR /app
RUN corepack enable
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY packages/kernel/package.json packages/kernel/
COPY packages/contracts/package.json packages/contracts/
COPY packages/core/package.json packages/core/
ENV MONGOMS_DISABLE_POSTINSTALL=1
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
# Chromium cho xuất PDF báo cáo (puppeteer-core); template Excel nằm trong packages/core/assets (đã COPY . .)
RUN apk add --no-cache chromium font-noto
ENV PDF_BROWSER_PATH=/usr/bin/chromium-browser
COPY --from=build /app /app
EXPOSE 3100
CMD ["node", "apps/api/dist/main.js"]
