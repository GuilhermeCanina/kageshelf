# KageShelf web server: the desktop interface served in the browser, for home servers such as ZimaOS.

# The build output is plain JavaScript, so it is built once on the runner's own platform.
FROM --platform=$BUILDPLATFORM node:24-bookworm-slim AS build
WORKDIR /app
# Only the web build is needed; skip the Electron download.
ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY . .
RUN npm run build:server

FROM node:24-alpine
ENV NODE_ENV=production \
    PORT=8790 \
    KAGESHELF_DATA=/config \
    KAGESHELF_ROOTS=/media \
    PUID=1000 \
    PGID=1000
WORKDIR /app
COPY --from=build /app/out/server ./
EXPOSE 8790
VOLUME ["/config"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO- http://127.0.0.1:${PORT}/health || exit 1
CMD ["node", "/app/index.js"]
