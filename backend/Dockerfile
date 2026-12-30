# ---- deps: 带编译工具链，保证 better-sqlite3 在无预编译包时也能从源码构建 ----
FROM node:22-slim AS deps

# 可选镜像源：国内服务器构建时由 compose 传入 APT_MIRROR=auto（优先阿里云内网源，
# 不通再回退公网 mirrors.aliyun.com）；不传则保持官方源（海外 CI 更快）。
# 同时强制 IPv4、关闭翻译索引：阿里云机器 IPv6 不通时每个 apt 连接都会先卡数秒超时。
ARG APT_MIRROR
ARG NPM_REGISTRY

RUN set -eux; \
    if [ -n "${APT_MIRROR:-}" ]; then \
      mirror="$APT_MIRROR"; \
      if [ "$APT_MIRROR" = "auto" ]; then \
        if node -e "fetch('http://mirrors.cloud.aliyuncs.com/debian/dists/bookworm/InRelease',{signal:AbortSignal.timeout(5000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"; then \
          mirror=mirrors.cloud.aliyuncs.com; \
        else \
          mirror=mirrors.aliyun.com; \
        fi; \
      fi; \
      echo "apt mirror: $mirror"; \
      find /etc/apt -maxdepth 2 -type f \( -name '*.list' -o -name '*.sources' \) \
        -exec sed -i "s|//deb.debian.org/|//${mirror}/|g" {} + ; \
    fi; \
    apt-get -o Acquire::ForceIPv4=true -o Acquire::Languages=none -o Acquire::http::Timeout=20 -o Acquire::Retries=2 update; \
    apt-get -o Acquire::ForceIPv4=true -o Acquire::http::Timeout=20 -o Acquire::Retries=2 install -y --no-install-recommends python3 make g++ ; \
    rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
# prebuild 优先（快），缺失时自动 node-gyp 从源码构建（上有工具链则必成）
RUN if [ -n "${NPM_REGISTRY:-}" ]; then npm config set registry "$NPM_REGISTRY"; fi \
 && npm config set fetch-retries 2 fetch-timeout 60000 \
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
