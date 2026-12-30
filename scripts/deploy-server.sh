#!/usr/bin/env bash
# 生产直发脚本（SSH 现场构建）：在服务器仓库根目录执行。
# 用法（服务器上）：
#   bash scripts/deploy-server.sh            # 拉取 origin/main 并发布
#   bash scripts/deploy-server.sh <sha>      # 发布指定提交（CI 自动发布用）
#   BUILD_ID=custom-id bash scripts/deploy-server.sh
#
# 前置：服务器已有仓库 checkout、.env（含 DOMAIN/POSTGRES_PASSWORD/JWT_SECRET，
# 建议再加 SKIP_SEED_OVERWRITE=1），已装 git/docker（含 compose 插件）。
# 两种发布方式：
#   - 手动（不带 SKIP_FETCH）：`git fetch` + `git reset --hard <sha>` 更新代码；
#   - CI 自动（SKIP_FETCH=1）：工作树已由 Actions 用 rsync 同步好，不做 git fetch/reset，
#     改在 `.deploy-state/` 记录已发布提交与 backend 内容指纹，用于变更判断和回滚。
# 注意：不会动 pgdata/uploads-data/caddy 数据卷，也不会 `down -v`。
set -euo pipefail
cd "$(dirname "$0")/.."

TARGET_SHA="${1:-origin/main}"
BUILD="${BUILD_ID:-}" # 允许外部指定，否则更新代码后按 新HEAD 生成
MODE="${SKIP_FETCH:-0}"
STATE_DIR="$PWD/.deploy-state"
PREV_DIR="$STATE_DIR/prev"
PREV_SHA_FILE="$STATE_DIR/sha"
BACKEND_HASH_FILE="$STATE_DIR/backend-hash"
mkdir -p "$STATE_DIR"

log() { printf '[%s] %s\n' "$(date '+%H:%M:%S')" "$*"; }

# 给可能卡住的命令套超时（优先 GNU timeout），避免把整个 Actions job 拖到 20 分钟上限
run_limited() {
  local secs="$1"
  shift
  if command -v timeout >/dev/null 2>&1; then
    timeout -k 10 "$secs" "$@"
  else
    "$@"
  fi
}

sha256_stdin() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum | awk '{print $1}'
  else
    shasum -a 256 | awk '{print $1}'
  fi
}

# backend 代码内容指纹（不含 uploads / node_modules / 本地 sqlite 文件）
backend_hash() {
  local acc="" f
  while IFS= read -r f; do
    acc="${acc}${f}:$(sha256_stdin < "$f" 2>/dev/null)"$'\n'
  done < <(find backend -type f \
    -not -path 'backend/uploads/*' \
    -not -path 'backend/node_modules/*' \
    -not -name '*.db' -not -name '*.db-wal' -not -name '*.db-shm' \
    -not -name '*.log' | LC_ALL=C sort)
  printf '%s' "$acc" | sha256_stdin
}

# 记录当前工作树源码快照：每次发布成功后更新为「最近一次成功版本」，发布失败时用它回滚。
# 大体积静态资源与运行数据不在发布改动范围内，跳过以节省时间与磁盘。
snapshot_code() {
  local tmp="${PREV_DIR}.tmp"
  rm -rf "$tmp"
  mkdir -p "$tmp"
  tar cf - \
    --exclude='./.git' \
    --exclude='./.env' \
    --exclude='./backups' \
    --exclude='./.deploy-state' \
    --exclude='./node_modules' \
    --exclude='./backend/uploads' \
    --exclude='./frontend/models' \
    --exclude='./frontend/images' \
    --exclude='./e2e' \
    --exclude='./scripts/deploy-server.sh' \
    . 2>/dev/null | tar xf - -C "$tmp"
  rm -rf "$PREV_DIR"
  mv "$tmp" "$PREV_DIR"
}

if [ ! -f .env ]; then
  echo "缺少 .env（需含 DOMAIN/POSTGRES_PASSWORD/JWT_SECRET），停止发布" >&2
  exit 1
fi
set -a
# shellcheck disable=SC1091
source .env
set +a
if [ -z "${DOMAIN:-}" ] || [ -z "${POSTGRES_PASSWORD:-}" ] || [ -z "${JWT_SECRET:-}" ]; then
  echo "DOMAIN/POSTGRES_PASSWORD/JWT_SECRET 必须在 .env 中设置，停止发布" >&2
  exit 1
fi
if [ "${SKIP_SEED_OVERWRITE:-}" != "1" ]; then
  echo "提醒：生产建议在 .env 加 SKIP_SEED_OVERWRITE=1，避免发布覆盖管理员改过的新闻/艺人"
fi

PREV_SHA="$(cat "$PREV_SHA_FILE" 2>/dev/null || git rev-parse HEAD 2>/dev/null || echo unknown)"
PREV_BACKEND_HASH="$(cat "$BACKEND_HASH_FILE" 2>/dev/null || true)"
echo "== deploy ${PREV_SHA} -> ${TARGET_SHA} (mode: $([ "$MODE" = "1" ] && echo rsync || echo git)) =="

ROLLED_BACK=0
BUILD_COMPLETED=0

rollback() {
  [ "$ROLLED_BACK" = "1" ] && return 0
  ROLLED_BACK=1
  log "!! 发布失败，回滚到 ${PREV_SHA}" >&2
  if [ -d "$PREV_DIR" ] && [ -n "$(ls -A "$PREV_DIR" 2>/dev/null)" ]; then
    # 用最近一次成功发布的快照覆盖回旧源码（不动 .env / backups / uploads / models / images）
    tar cf - -C "$PREV_DIR" . 2>/dev/null | tar xf - -C "$PWD" 2>/dev/null || true
  elif [ "$MODE" != "1" ] && [ "$PREV_SHA" != "unknown" ] && git cat-file -e "${PREV_SHA}^{commit}" 2>/dev/null; then
    git reset --hard "$PREV_SHA" >/dev/null 2>&1 || true
  fi
  if [ "$BUILD_COMPLETED" = "1" ]; then
    # 新镜像已构建过，用恢复后的旧源码重新构建
    run_limited 360 docker compose up -d --build >/dev/null 2>&1 || true
  else
    # 构建未完成时旧镜像仍在，先直接拉起旧镜像；失败再尝试重建
    run_limited 120 docker compose up -d --no-build >/dev/null 2>&1 || run_limited 360 docker compose up -d --build >/dev/null 2>&1 || true
  fi
  docker compose ps 2>/dev/null || true
  docker compose logs --tail=200 backend web 2>/dev/null || true
}
fail() {
  log "$*" >&2
  rollback
  exit 1
}
trap 'rollback' ERR

# 首次使用新流程（还没有成功快照）时，先把当前旧代码存一份，供本次失败回滚
if [ ! -d "$PREV_DIR" ] || [ -z "$(ls -A "$PREV_DIR" 2>/dev/null)" ]; then
  snapshot_code
fi

# 备份（尽力而为：失败只告警，不阻断发布；90 秒超时，避免数据库异常时卡死）
mkdir -p backups
BACKUP_FILE="backups/pg-$(date +%Y%m%d-%H%M%S).sql.gz"
log "备份数据库..."
if run_limited 90 docker compose exec -T postgres pg_dump -U "${POSTGRES_USER:-mydb}" "${POSTGRES_DB:-mydb}" 2>/dev/null | gzip > "$BACKUP_FILE"; then
  echo "db backup ok: $BACKUP_FILE"
else
  echo "warn: 数据库备份失败（服务可能正在重启），继续发布" >&2
  rm -f "$BACKUP_FILE"
fi
# 不用 xargs：服务器环境变量较大时 xargs 会报 "environment is too large for exec"
ls -t backups/pg-*.sql.gz 2>/dev/null | tail -n +8 | while IFS= read -r old_backup; do
  rm -f "$old_backup"
done

# 更新代码（reset 会清掉上次自动 bump 的 ?v，保证下次 pull 不冲突）
# SKIP_FETCH=1：CI 已用 rsync 同步工作树，不再访问 GitHub，也不要求服务器 git 含新提交对象
if [ "$MODE" != "1" ]; then
  git fetch origin main
  git cat-file -e "${TARGET_SHA}^{commit}" || {
    echo "服务器上找不到提交 ${TARGET_SHA}，请先同步代码" >&2
    exit 1
  }
  git reset --hard "$TARGET_SHA"
else
  echo "工作树已由 CI 同步，跳过 git fetch/reset"
fi

if [ -z "$BUILD" ]; then
  if [ "$MODE" = "1" ]; then
    SHORT_SHA="$(printf '%s' "$TARGET_SHA" | cut -c1-7)"
  else
    SHORT_SHA="$(git rev-parse --short HEAD)"
  fi
  BUILD="$(date +%Y%m%d-%H%M)-${SHORT_SHA}"
fi
echo "BUILD=${BUILD}"

# 刷新前端缓存键（只改已有 ?v，保证用户拿到新前端）
# 新服务器可能没装 Node，优先用原脚本，缺失时用 shell 实现同样的替换规则
if command -v node >/dev/null 2>&1 && [ "${FORCE_SHELL_BUMP:-}" != "1" ]; then
  node frontend/scripts/bump-cache.js "$BUILD"
else
  echo "node 不可用，使用 shell 后备方案刷新缓存键"
  changed=0
  while IFS= read -r -d '' f; do
    if grep -q '?v=' "$f"; then
      sed -i -E "s/\?v=[A-Za-z0-9._-]+/?v=${BUILD}/g" "$f"
      echo "bump ${f#frontend/}"
      changed=$((changed + 1))
    fi
  done < <(find frontend -type f -name '*.html' -print0)
  if [ -f frontend/js/studio.js ] && grep -q '?v=' frontend/js/studio.js; then
    sed -i -E "s/\?v=[A-Za-z0-9._-]+/?v=${BUILD}/g" frontend/js/studio.js
    echo "bump js/studio.js"
    changed=$((changed + 1))
  fi
  if [ -f frontend/js/api-config.js ] && grep -q "var BUILD = '" frontend/js/api-config.js; then
    sed -i -E "s/var BUILD = '[^']*';/var BUILD = '${BUILD}';/" frontend/js/api-config.js
    echo "bump js/api-config.js BUILD"
    changed=$((changed + 1))
  fi
  echo "BUILD_ID=${BUILD} files changed: ${changed}"
fi

# 先停 web，避免旧容器还没释放 80/443 时新容器 bind 失败
log "停止 web 容器..."
run_limited 60 docker compose stop web >/dev/null 2>&1 || true

# 后端代码没变就不重建镜像（国内 apt 源很慢），只重启容器让 bind mount 的前端生效
CUR_BACKEND_HASH="$(backend_hash)"
backend_changed=1
if [ -n "$PREV_BACKEND_HASH" ]; then
  if [ "$PREV_BACKEND_HASH" = "$CUR_BACKEND_HASH" ]; then
    backend_changed=0
  fi
elif [ "$MODE" != "1" ] && [ "$PREV_SHA" != "unknown" ]; then
  changed_files="$(git diff --name-only "$PREV_SHA" "$TARGET_SHA" 2>/dev/null || true)"
  case "$changed_files" in
    backend/*|*$'\n'backend/*) backend_changed=1 ;;
    *) backend_changed=0 ;;
  esac
fi
if [ "$backend_changed" = "1" ]; then
  log "backend changed, building image (timeout 600s) ..."
  if ! run_limited 600 docker compose build backend; then
    fail "后端镜像构建失败或超时（600s）"
  fi
  BUILD_COMPLETED=1
  log "image built, starting containers (timeout 240s) ..."
  if ! run_limited 240 docker compose up -d --no-build; then
    docker compose ps || true
    docker compose logs --tail=80 backend web || true
    fail "容器启动失败或超时（240s）"
  fi
else
  log "backend unchanged, reuse existing image"
  if ! run_limited 120 docker compose up -d; then
    docker compose ps || true
    docker compose logs --tail=80 backend web || true
    fail "容器启动失败或超时（120s）"
  fi
fi
docker compose ps

# 健康门禁：后端 db:connected + 前端 200
log "waiting for https://${DOMAIN}/api/health ..."
ok=0
for _ in $(seq 1 36); do
  if curl -m 10 -fsS "https://${DOMAIN}/api/health" 2>/dev/null | grep -q '"db":"connected"'; then ok=1; break; fi
  sleep 5
done
if [ "$ok" != "1" ]; then
  curl -m 10 -sk "https://${DOMAIN}/api/health" || true
  docker compose ps || true
  docker compose logs --tail=80 backend web || true
  fail "健康检查失败"
fi
curl -m 15 -fsS -o /dev/null "https://${DOMAIN}/"
echo "FRONTEND 200 ok"
curl -m 15 -fsS "https://${DOMAIN}/api/health"

# 刷新「最近成功版本」快照供失败回滚，再记录本次提交与后端指纹供下次增量判断
snapshot_code
printf '%s\n' "$TARGET_SHA" > "$PREV_SHA_FILE"
printf '%s\n' "$CUR_BACKEND_HASH" > "$BACKEND_HASH_FILE"

trap - ERR
docker image prune -f >/dev/null 2>&1 || true
echo "DEPLOY PASS (${BUILD})"
