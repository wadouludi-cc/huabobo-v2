# ---- deps: 带编译工具链，保证 better-sqlite3 在无预编译包时也能从源码构建 ----
FROM node:22-slim AS deps

# 可选镜像源：国内服务器构建时由 compose 传入阿里云 apt / npmmirror，
# 不传则保持官方源（海外 CI 更快）。生产首次构建必须换源，否则 apt 会一直重试 deb.debian.org。
ARG APT_MIRROR
ARG NPM_REGISTRY

RUN if [ -n "$APT_MIRROR" ]; then \
      find /etc/apt -maxdepth 2 -type f \( -name '*.list' -o -name '*.sources' \) \
        -exec sed -i "s|//deb.debian.org/|//${APT_MIRROR}/|g" {} + ; \
    fi \
 && apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
# prebuild 优先（快），缺失时自动 node-gyp 从源码构建（上有工具链则必成）
RUN if [ -n "$NPM_REGISTRY" ]; then npm config set registry "$NPM_REGISTRY"; fi \
 && npm ci --omit=dev && npm cache clean --force

# ---- runtime: 干净 slim 镜像，只带编译产物 ----
FROM node:22-slim

WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json ./
COPY src ./src
COPY public ./public
COPY scripts ./scripts
COPY drizzle ./drizzle

RUN mkdir -p /data/uploads && chown -R node:node /app /data/uploads
USER node

EXPOSE 3000

# 启动时自动执行 drizzle 迁移 + 种子兜底（见 src/index.js）
CMD ["node", "src/index.js"]
