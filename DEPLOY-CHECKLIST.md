# songqingtian.top 部署步骤

> 域名：**songqingtian.top**（已在阿里云备案）
> 目标服务器：阿里云 **华北1（青岛）** + Ubuntu 22.04
>
> **做法：一次只做一步。** 每步做完看到「✅ 成功标志」再往下，不要跳。
> 卡住了就把报错整段贴给我，别自己猜。

## 顺序为什么这样排

先把新站以**空白状态**跑通、HTTPS 验证通过，**最后**才从旧站搬数据。
好处：旧站 `zhijiansu.top` 全程正常服务，搬数据那一步只影响新域名（本来就没人访问），等于零风险。

---

# 第 1 步 · 买服务器

**在哪**：阿里云控制台 → 云服务器 ECS → 创建实例
**耗时**：10 分钟

| 项目 | 选什么 |
|---|---|
| 地域 | **华北 1（青岛）** |
| 可用区 | 随便，默认 |
| 实例规格 | **2 核 4G**（`ecs.e-c1m2.large` 或同类）|
| 镜像 | **Ubuntu 22.04 LTS 64 位** |
| 系统盘 | **ESSD 云盘 60 GiB** |
| 带宽计费 | 固定带宽 **5 Mbps**（或「按使用流量」，峰值 100M）|
| 登录凭证 | **密钥对** → 新建 → 下载 `.pem` 到「下载」文件夹 |
| 安全组 | 勾「新建安全组」→ 放行 **22、80、443** |

两个必须注意：

- **要分配公网 IPv4**，带宽不能填 0
- 密钥 `.pem` 文件**只给一次**，下载后别删

**✅ 成功标志**：实例列表里状态是「运行中」，记下**公网 IP**（形如 `47.104.x.x`）。

---

# 第 2 步 · 连上服务器

**在哪**：Mac 的「终端」（启动台搜 Terminal）
**耗时**：5 分钟

```bash
cd ~/Downloads
chmod 400 你下载的密钥文件名.pem
ssh -i ~/Downloads/你下载的密钥文件名.pem root@你的公网IP
```

第一次连接会问 `Are you sure you want to continue connecting (yes/no)?` → 输入 `yes` 回车。

**✅ 成功标志**：提示符变成 `root@iZ8vbxxxxx:~#`，说明你已经在服务器里了。

> 后面所有以 `#` 开头的块，都是**在这个终端里**执行的。
> 连不上就用阿里云控制台右上角的「远程连接」网页终端，效果一样。

---

# 第 3 步 · 装 Docker

**在哪**：服务器终端
**耗时**：5 分钟

```bash
curl -fsSL https://get.docker.com | bash -s docker --mirror Aliyun
systemctl enable --now docker
docker version && docker compose version
```

**✅ 成功标志**：最后一条会打印两段版本信息，其中必须有
`Docker Compose version v2.x.x`

必须是带空格的那个 `docker compose`，不是 `docker-compose`（横线的旧版）。

---

# 第 4 步 · 配镜像加速（不能省）

**在哪**：先取地址，再回服务器终端
**耗时**：3 分钟

不配这步，下一步 `up` 会卡在 `Pulling` 十几分钟甚至失败。

1. 浏览器打开 [阿里云容器镜像服务](https://cr.console.aliyun.com) → 左侧「镜像工具」→「镜像加速器」
2. 复制那个形如 `https://xxxxxx.mirror.aliyuncs.com` 的**专属地址**
3. 回服务器终端执行（把地址换成你的）：

```bash
mkdir -p /etc/docker
cat > /etc/docker/daemon.json <<'EOF'
{
  "registry-mirrors": ["https://这里换成你的专属地址.mirror.aliyuncs.com"]
}
EOF
systemctl restart docker
docker pull caddy:2-alpine
```

**✅ 成功标志**：`caddy:2-alpine` 几秒内开始下载并最终显示 `Status: Downloaded`。

---

# 第 5 步 · 把代码拉下来

**在哪**：服务器终端
**耗时**：5 分钟

```bash
apt-get update && apt-get install -y git
git clone https://github.com/wadouludi-cc/huabobo-v2.git /opt/huabobo-v2
cd /opt/huabobo-v2 && ls && git log --oneline -1
```

⚠️ **绝不要从 GitHub 网页下载 zip**。zip 里没有 `.git` 目录，而发布脚本 `scripts/deploy-server.sh` 要执行 `git fetch` / `git reset --hard`，少了它第一次发布就会失败回滚。

如果 `clone` 卡住超过 2 分钟（国内拉 GitHub 常见），改用加速地址：

```bash
git clone https://ghfast.top/https://github.com/wadouludi-cc/huabobo-v2.git /opt/huabobo-v2
cd /opt/huabobo-v2
git remote set-url origin https://github.com/wadouludi-cc/huabobo-v2.git
```

**✅ 成功标志**：`ls` 能看到 `docker-compose.yml`、`backend`、`frontend`、`scripts`，并且 `git log` 打印出一行提交记录。

---

# 第 6 步 · 写配置文件

**在哪**：服务器终端
**耗时**：10 分钟

### 6.1 先看旧站的密码（重要）

```bash
# 另开一个终端，连到【旧】服务器执行
cat /opt/huabobo-v2/.env | grep -E "POSTGRES_PASSWORD|JWT_SECRET"
```

把这两个值抄下来。**为什么必须照抄**：PostgreSQL 的密码是在初始化数据卷那一刻写死在库里的，`.env` 改了密码，后面导入旧数据就连不上；`JWT_SECRET` 沿用则老用户的登录态不会失效。

> 暂时没有旧站或不想搬数据：这两项用下面命令随机生成也行。
> `openssl rand -base64 24`

### 6.2 编辑配置

```bash
cd /opt/huabobo-v2
cp .env.example .env
nano .env
```

改这 4 行（`#` 开头的注释要去掉才能生效）：

```ini
DOMAIN=songqingtian.top
POSTGRES_PASSWORD=照抄旧站的值
JWT_SECRET=照抄旧站的值
SKIP_SEED_OVERWRITE=1
```

保存：`Ctrl+O` → 回车 → `Ctrl+X`

### 6.3 自查

```bash
grep -E "^DOMAIN|^POSTGRES_PASSWORD|^JWT_SECRET|^SKIP_SEED" .env
```

**✅ 成功标志**：输出 4 行，第一行是 `DOMAIN=songqingtian.top`（**不带 `https://`，不带 `www`**）。

> 这个值决定 HTTPS 证书和后台登录的 CORS 白名单，写错了后台会报 `Failed to fetch`。

---

# 第 7 步 · 启动

**在哪**：服务器终端
**耗时**：10–15 分钟（第一次要拉镜像 + 编译后端）

```bash
cd /opt/huabobo-v2
docker compose up -d --build
```

等它跑完，然后：

```bash
docker compose ps
```

**✅ 成功标志**：三个服务 `postgres`、`backend`、`web` 的 STATUS 都是 `Up` 或 `Up (healthy)`。

再看日志确认后端没报错：

```bash
docker compose logs -f backend
```

看到监听 3000 的信息后，按 `Ctrl+C` 退出（只退日志，不会停服务）。

> 此时 `web` 可能反复重启、日志里有证书申请失败的报错 —— **这是正常的**，因为域名还没指过来。下一步做完它自己就好了。

---

# 第 8 步 · 把域名解析过来

**在哪**：阿里云域名控制台
**耗时**：5 分钟 + 等 10 分钟生效

阿里云 → 域名 → 找到 `songqingtian.top` → **解析设置** → 添加记录：

| 记录类型 | 主机记录 | 记录值 | TTL |
|---|---|---|---|
| A | `@` | 第 1 步记下的公网 IP | 600 |
| A | `www` | 同一个 IP | 600 |

**✅ 成功标志**：等 10 分钟，在 Mac 终端执行

```bash
ping songqingtian.top
```

返回的 IP 是新服务器的 IP。

---

# 第 9 步 · 验证 HTTPS

**在哪**：Mac 终端 + 浏览器
**耗时**：5 分钟

```bash
curl https://songqingtian.top/api/health
```

**✅ 成功标志**：返回 `{"ok":true,"db":"connected",...}`

如果报 `SSL certificate problem` 或连接失败，回服务器执行：

```bash
docker compose logs --tail=50 web
```

看到 `certificate obtained successfully` 就说明只是还没到时间，再等 2 分钟重试。

浏览器逐项确认：

- [ ] `https://songqingtian.top` 能打开，地址栏有**小锁**
- [ ] 图片正常显示（不是一排裂图）
- [ ] `https://songqingtian.top/admin/` 能打开登录页

---

# 第 10 步 · 登录后台并改密码

**在哪**：浏览器
**耗时**：2 分钟

打开 `https://songqingtian.top/admin/`，用初始账号登录：

| 账号 | 密码 |
|---|---|
| `admin` | `zhijiansu@admin` |

**第一件事就是改密码**，在后台「用户」里改。

> 如果搬了旧数据，密码是旧站改过的那个，不是这个默认值。

**✅ 成功标志**：能用新密码重新登录，后台左侧菜单都能点开。

**到这里，新站已经完整上线了。** 后面的都是可选收尾。

---

# 第 11 步 · 备案复查

**在哪**：浏览器
**耗时**：5 分钟

打开 [阿里云 ICP 代备案管理系统](https://beian.aliyun.com) → 找到「接入准确性核查」→ 选 `songqingtian.top` → **申请复查**。

**✅ 成功标志**：提交成功，状态变成「已申请」或「核查中」。

> 如果提示「未关联云服务实例」，在「变更备案」里把新买的这台 ECS 加进去再提交。

**另外**：之前那封整改通知针对的是 `zhijiansu.top`。等新站稳定后，如果你不打算再用这个旧域名，去备案系统「变更备案」把该域名删掉 —— 这样整改也一并解决了。

> ⚠️ **不要点「注销备案」**。注销会把该网站下所有域名一起注销且不可恢复。删除单个域名或取消接入都还有退路，注销没有。

---

# 第 12 步 · 配 GitHub 自动发布（可选）

不做也能用，更新代码时手动跑 `bash scripts/deploy-server.sh` 就行。

**在哪**：服务器终端 + GitHub 网页
**耗时**：10 分钟

### 12.1 生成部署密钥

```bash
ssh-keygen -t ed25519 -f ~/.ssh/huabobo-deploy -N "" -C "github-deploy"
cat ~/.ssh/huabobo-deploy.pub >> ~/.ssh/authorized_keys
chmod 600 ~/.ssh/authorized_keys
cat ~/.ssh/huabobo-deploy
```

最后一条会打印私钥全文，**从 `-----BEGIN` 到 `-----END` 一行都不能少**，全部复制。

### 12.2 填到 GitHub

仓库 → Settings → Environments → `production` → Environment secrets：

| Secret | 值 |
|---|---|
| `SSH_HOST` | 新服务器公网 IP |
| `SSH_USER` | `root` |
| `SSH_KEY` | 上一步打印的私钥全文 |
| `DEPLOY_DIR` | `/opt/huabobo-v2` |
| `SSH_PORT` | `22` |

**✅ 成功标志**：随便 push 一个提交，GitHub Actions 里 `CI` 变绿之后 `Deploy` 自动跑一遍并成功。

---

# 支线 · 从旧站搬数据（第 10 步之后做）

> 这一步只影响新域名，旧站照常服务。选个人少的时候做。

### A. 旧服务器上导出

**连到旧服务器**执行：

```bash
cd /opt/huabobo-v2
mkdir -p migrate

docker compose exec -T postgres pg_dump -U mydb --no-owner --no-acl mydb | gzip > migrate/db.sql.gz

CID=$(docker compose ps -aq backend | head -1)
VOL=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/data/uploads"}}{{.Name}}{{end}}{{end}}' "$CID")
docker run --rm -v "$VOL":/data -v "$PWD/migrate":/backup alpine tar czf /backup/uploads.tar.gz -C /data uploads

ls -lh migrate/
```

- [ ] `db.sql.gz` 和 `uploads.tar.gz` 都大于 0

> 打包上传文件时不需要停服务，旧站继续对外服务。但导出之后的新数据（新注册、新作品）不会进包里，所以导出完尽快导入。

### B. 传到新服务器

在 **Mac 终端**执行（新站和旧站的 IP 都要）：

```bash
scp -i ~/Downloads/密钥.pem root@旧服务器IP:/opt/huabobo-v2/migrate/db.sql.gz /tmp/
scp -i ~/Downloads/密钥.pem root@旧服务器IP:/opt/huabobo-v2/migrate/uploads.tar.gz /tmp/
scp -i ~/Downloads/密钥.pem /tmp/db.sql.gz /tmp/uploads.tar.gz root@新服务器IP:/opt/huabobo-v2/
```

### C. 新服务器上导入

**连到新服务器**执行：

```bash
cd /opt/huabobo-v2
docker compose stop backend web

# 清掉启动时自动生成的示例数据（表结构会被重建）
docker compose exec -T postgres psql -U mydb -d mydb -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"

# 导入
gunzip -c db.sql.gz | docker compose exec -T postgres psql -U mydb -d mydb

# 覆盖上传文件
CID=$(docker compose ps -aq backend | head -1)
VOL=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/data/uploads"}}{{.Name}}{{end}}{{end}}' "$CID")
docker run --rm -v "$VOL":/data -v "$PWD":/backup alpine sh -c 'rm -rf /data/uploads && tar xzf /backup/uploads.tar.gz -C /data'

docker compose up -d
```

**✅ 成功标志**：

```bash
curl https://songqingtian.top/api/health
```

返回 `{"ok":true,"db":"connected",...}`，并且后台里能看到旧站的新闻、艺人、作品数据。

> 如果报 `password authentication failed`，说明第 6 步的 `POSTGRES_PASSWORD` 和旧站不一致。回旧站 `grep POSTGRES_PASSWORD .env` 抄准，改完 `.env` 后要 `docker compose down -v` 重建数据卷（此时库里只有示例数据，删了不可惜），再重新导入。

### D. 旧站留着观察

```bash
# 旧服务器上，先停但不删
cd /opt/huabobo-v2 && docker compose stop
```

观察 3–7 天没问题，再 `docker compose down`（**不加 `-v`**），最后才释放机器。

---

# 日常维护（记住 4 条）

```bash
cd /opt/huabobo-v2 && bash scripts/deploy-server.sh   # 更新代码：备份库→刷缓存→重建→健康检查→失败回滚
docker compose ps                                      # 三个都 Up 才正常
docker compose logs -f backend                         # 出问题先看这个
docker compose restart backend                          # 重启后端（不重建）
```

## 报错对照

| 现象 | 原因 | 怎么办 |
|---|---|---|
| `up` 卡在 `Pulling` | 没配镜像加速 | 回第 4 步 |
| `web` 一直 `Restarting` | 证书签不下来 | 域名没解析过来，或安全组没开 80/443 |
| 后台登录 `Failed to fetch` | `DOMAIN` 和访问域名不一致 | 改 `.env` 后 `docker compose up -d --build` |
| 图片全裂 | 同上，CORS 只认 `DOMAIN` | 同上 |
| `db":"disconnected"` | 数据库密码和卷里的不一致 | 见支线 C 的备注 |
| 摄像头打不开 | 非 HTTPS | 必须走 `https://songqingtian.top` |
| `git clone` 超时 | 国内拉 GitHub 慢 | 用第 5 步的加速地址 |
| 更新后上传的图片没了 | 误用了 `down -v` | 卷已删，只能从 `backups/` 和旧机恢复 |
