# 新服务器部署清单

> 目标：在阿里云中国大陆节点新开一台服务器，部署本项目，绑定一个新域名。
>
> 用法：从上往下做，每完成一步勾掉。带 `⚠️` 的是会卡住后面所有步骤的门槛，先确认再往下走。

---

## 阶段 0 · 先确认两件事（10 分钟，不做完别买机器）

### 0.1 新域名备案了吗 ⚠️

中国大陆服务器**必须**满足：域名已备案 + 接入服务商是阿里云 + 服务器在阿里云大陆节点。三者缺一个，80/443 都会被拦。

打开 [阿里云 ICP 代备案管理系统](https://beian.aliyun.com) → 备案信息查询，确认新域名在列表里、主体是你的烟台个体户。

- [ ] 在列表里 → 继续往下
- [ ] 不在列表里 → **停下**，先走备案（7–20 个工作日）。不想等就买**中国香港**节点，但那样绕不过你收到的那封整改通知
- [ ] 在别家服务商备案 → 需要先在阿里云做「接入备案」，3–5 天

> 判断口诀：备案跟的是「域名 + 主体 + 服务商」，不是「机器」。换机器不用重新备案，换服务商才要。

### 0.2 旧站的数据要不要搬过来

旧服务器上的 `pgdata`（用户/作品/订单/留言）和 `uploads-data`（图片/模型）只有一份，**GitHub 上没有**。

- [ ] 要搬 → 做完本清单第 1–7 步后，再执行第 8 步
- [ ] 不搬，新站从空白开始 → 跳过第 8 步
- [ ] 旧站继续保留，新站是另一个独立的站 → 跳过第 8 步，且第 5 步的 `POSTGRES_PASSWORD` 可以随便设

---

## 阶段 1 · 买服务器（10 分钟）

登录阿里云 → 云服务器 ECS → 创建实例：

| 项目 | 选什么 | 为什么 |
|---|---|---|
| 地域 | **华北1（青岛）** 或 华北2（北京） | 你在烟台，青岛最近 |
| 规格 | 2 核 4G（如 `ecs.e-c1m2.large`） | 2G 内存跑三个容器容易 OOM |
| 镜像 | **Ubuntu 22.04 LTS 64 位** | 别选 CentOS 7（已停维护），别选 Alibaba Cloud Linux（教程少）|
| 系统盘 | ESSD 60G | 40G 也能用，但模型和图片会长 |
| 带宽 | 5M 按固定带宽，或「按使用流量」 | GLB 是重资产，3M 以下加载很难受 |
| 登录凭证 | **密钥对** → 新建 → 下载 `.pem` 到本地 | 别用密码，22 端口开在公网等于挂靶子 |
| 安全组 | 勾选 22 / 80 / 443 | 默认只开 22，这是第一大坑。漏了 80/443，网站永远打不开 |

- [ ] 实例状态变为「运行中」，记下**公网 IP**

---

## 阶段 2 · 连上服务器（5 分钟）

在 **Mac 终端**执行（不是在这个对话框里）：

```bash
chmod 400 ~/Downloads/你下载的密钥.pem
ssh -i ~/Downloads/你下载的密钥.pem root@你的公网IP
```

第一次会问 `Are you sure you want to continue connecting?` → 输入 `yes` 回车。

> 连不上就用阿里云控制台的「远程连接」网页终端，效果一样。

- [ ] 提示符变成 `root@iZxxxx:~#`，说明进去了

---

## 阶段 3 · 装 Docker（5 分钟）

```bash
curl -fsSL https://get.docker.com | bash -s docker --mirror Aliyun
systemctl enable --now docker
docker version && docker compose version
```

看到 `Docker Compose version v2.x` 才算成功。**必须是 `docker compose`（空格），不是 `docker-compose`（横线）。**

- [ ] 两条版本号都打印出来了

### 3.1 配镜像加速（不能省）

不配的话 `docker compose up` 会卡在 `Pulling` 几十分钟。

去 [阿里云容器镜像服务](https://cr.console.aliyun.com) → 镜像工具 → 镜像加速器，复制你的专属地址（形如 `https://xxxxxx.mirror.aliyuncs.com`），然后：

```bash
mkdir -p /etc/docker
cat > /etc/docker/daemon.json <<'EOF'
{
  "registry-mirrors": ["https://把这里换成你的专属地址.mirror.aliyuncs.com"]
}
EOF
systemctl restart docker
docker pull caddy:2-alpine
```

- [ ] `caddy:2-alpine` 几秒内开始下载

---

## 阶段 4 · 把代码放到服务器上（5 分钟）

```bash
apt-get update && apt-get install -y git
git clone https://github.com/wadouludi-cc/huabobo-v2.git /opt/huabobo-v2
cd /opt/huabobo-v2 && ls
```

- [ ] 能看到 `docker-compose.yml`、`backend`、`frontend`、`scripts`
- [ ] `git log --oneline -1` 有输出（说明 `.git` 在）

> ⚠️ **不要从 GitHub 网页下载 zip**。zip 里没有 `.git`，而 `scripts/deploy-server.sh` 里的 `git fetch` / `git reset --hard` 依赖它，第一次自动发布就会失败回滚。
>
> 如果 `git clone` 卡住或超时（国内拉 GitHub 常见），改用加速地址：
> ```bash
> git clone https://ghfast.top/https://github.com/wadouludi-cc/huabobo-v2.git /opt/huabobo-v2
> cd /opt/huabobo-v2 && git remote set-url origin https://github.com/wadouludi-cc/huabobo-v2.git
> ```

---

## 阶段 5 · 写配置文件（10 分钟）

```bash
cd /opt/huabobo-v2
cp .env.example .env
nano .env
```

需要改/新增这几行（其余保持注释状态即可）：

```ini
DOMAIN=你的新域名.com
POSTGRES_PASSWORD=生成的随机密码
JWT_SECRET=生成的随机长串
SKIP_SEED_OVERWRITE=1
```

生成随机密码（回到服务器终端，另开一个窗口执行，或先记下来）：

```bash
openssl rand -base64 24
```

**逐项说明**

| 配置 | 填什么 | 注意 |
|---|---|---|
| `DOMAIN` | 新域名，**不带 `https://`**，不带 `www` | 决定 HTTPS 证书和 CORS 白名单，写错后台登录会报 `Failed to fetch` |
| `POSTGRES_PASSWORD` | 随机强密码 | **要搬数据的话，必须和旧服务器 `.env` 里的一字不差**，否则导进去的库连不上 |
| `JWT_SECRET` | 随机长字符串 | 换了所有用户要重新登录。全新站随便设；搬数据想保住登录态就沿用旧值 |
| `SKIP_SEED_OVERWRITE` | `1` | 防止发布时覆盖你在后台改过的新闻/艺人 |
| `OPENAI_API_KEY` 等 | 旧站 `.env` 里有就照抄 | 不填也能跑，数字人语音会降级成浏览器发音 |

保存退出：`Ctrl+O` → 回车 → `Ctrl+X`。

- [ ] `.env` 里 4 项都填了，`DOMAIN` 没有带 `https://`

---

## 阶段 6 · 启动（10–15 分钟，第一次要拉镜像）

```bash
cd /opt/huabobo-v2
docker compose up -d --build
```

第一次会拉 3 个镜像并构建后端，5–15 分钟正常。

```bash
docker compose ps
```

- [ ] 三个容器（postgres / backend / web）都是 `Up` 或 `Up (healthy)`

```bash
docker compose logs -f backend
```

- [ ] 日志里没有红色报错，出现监听 3000 的字样。按 `Ctrl+C` 退出日志（不会停服务）

> 此时 Caddy 会尝试申请证书但失败，因为域名还没解析过来 —— **这是正常的，它会自动重试**，等第 7 步做完就自己好了。

---

## 阶段 7 · 把域名指过来（5 分钟 + 等待生效）

阿里云 → 域名控制台 → 找到新域名 → 解析设置 → 添加记录：

| 记录类型 | 主机记录 | 记录值 | TTL |
|---|---|---|---|
| A | `@` | 你的公网 IP | 600 |
| A | `www` | 你的公网 IP | 600 |

> 域名如果不在阿里云注册，去对应注册商改，逻辑一样。

- [ ] 两条记录都添加了
- [ ] 等 10 分钟，本地 Mac 上执行 `ping 你的新域名`，返回的 IP 是新服务器

---

## 阶段 8 · 搬数据（仅当旧站要搬，15–30 分钟停机）

⚠️ 做完这步之前，**不要**在旧服务器上执行 `docker compose down -v`。`-v` 会删卷，数据就真没了。

### 8.1 旧服务器上导出

```bash
cd /opt/huabobo-v2          # 旧机器的项目目录，按实际路径改
docker compose stop backend web

mkdir -p migrate
TS=$(date +%Y%m%d-%H%M%S)

# 数据库
docker compose exec -T postgres pg_dump -U mydb --no-owner --no-acl mydb | gzip > migrate/db.sql.gz

# 上传文件（从容器挂载的卷里打包，不依赖容器运行）
CID=$(docker compose ps -aq backend | head -1)
VOL=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/data/uploads"}}{{.Name}}{{end}}{{end}}' "$CID")
docker run --rm -v "$VOL":/data -v "$PWD/migrate":/backup alpine tar czf /backup/uploads.tar.gz -C /data uploads

ls -lh migrate/
```

- [ ] `db.sql.gz` 和 `uploads.tar.gz` 都不为 0 字节

### 8.2 传到新服务器

在**本地 Mac** 上执行（把 IP 换成新的）：

```bash
scp -i ~/Downloads/你的密钥.pem \
  root@旧服务器IP:/opt/huabobo-v2/migrate/db.sql.gz \
  root@旧服务器IP:/opt/huabobo-v2/migrate/uploads.tar.gz \
  /tmp/
```

再从本地传到新服务器：

```bash
scp -i ~/Downloads/你的密钥.pem /tmp/db.sql.gz /tmp/uploads.tar.gz root@新服务器IP:/opt/huabobo-v2/
```

> 旧机器已经没有密钥的话，反向操作：先 `scp` 到本地再传。文件大时耐心等。

### 8.3 新服务器上导入

```bash
cd /opt/huabobo-v2
docker compose stop backend web

# 清空可能已存在的表（新机如果之前启动过，库里已有种子表）
docker compose exec -T postgres psql -U mydb -d mydb -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"

# 导入数据库
gunzip -c db.sql.gz | docker compose exec -T postgres psql -U mydb -d mydb

# 覆盖上传文件
CID=$(docker compose ps -aq backend | head -1)
VOL=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/data/uploads"}}{{.Name}}{{end}}{{end}}' "$CID")
docker run --rm -v "$VOL":/data -v "$PWD":/backup alpine sh -c 'rm -rf /data/uploads && tar xzf /backup/uploads.tar.gz -C /data'

docker compose up -d
```

- [ ] `docker compose ps` 三个容器 Up

### 8.4 旧服务器保持停机

```bash
# 旧服务器上执行，先停掉，别删
cd /opt/huabobo-v2 && docker compose stop
```

等新站观察 3–7 天没问题，再 `docker compose down`（**不加 `-v`**），最后才释放机器。

---

## 阶段 9 · 验证（5 分钟）

本地 Mac 上执行：

```bash
curl https://你的新域名/api/health
```

- [ ] 返回 `{"ok":true,"db":"connected",...}`

浏览器逐项过一遍：

- [ ] 首页能打开，图片正常显示，地址栏是小锁（HTTPS 有效）
- [ ] 打开 `https://你的新域名/admin/`，用 `admin` / `zhijiansu@admin` 能登录（**第一件事是改密码**）
- [ ] 后台里新闻、艺人、作品的数据在（搬过数据的话）
- [ ] 前台注册一个测试账号，能发一条留言
- [ ] 进 DIY 工作台，摄像头能打开（打不开说明 HTTPS 没生效）

---

## 阶段 10 · 配 GitHub 自动发布（可选，10 分钟）

不做也能用，每次更新代码在服务器上手动 `bash scripts/deploy-server.sh` 即可。

### 10.1 服务器上生成部署密钥

```bash
ssh-keygen -t ed25519 -f ~/.ssh/huabobo-deploy -N "" -C "github-deploy"
cat ~/.ssh/huabobo-deploy.pub >> ~/.ssh/authorized_keys
chmod 600 ~/.ssh/authorized_keys
cat ~/.ssh/huabobo-deploy
```

最后一条会打印私钥全文，**从 `-----BEGIN` 到 `-----END` 一行不落全部复制**。

### 10.2 填 GitHub Secrets

GitHub 仓库 → Settings → Environments → `production` → Environment secrets：

| Secret | 值 |
|---|---|
| `SSH_HOST` | 新服务器公网 IP |
| `SSH_USER` | `root` |
| `SSH_KEY` | 上一步打印的私钥全文 |
| `DEPLOY_DIR` | `/opt/huabobo-v2` |
| `SSH_PORT` | `22`（可选）|

- [ ] 5 个 secret 都填了（`SSH_PORT` 可省）
- [ ] push 一个提交，Actions 里 `CI` 绿了之后 `Deploy` 自动跑一遍并且成功

---

## 阶段 11 · 收尾（10 分钟）

### 11.1 备案复查

回到 [阿里云 ICP 代备案管理系统](https://beian.aliyun.com) → 接入准确性核查 → **申请复查**。

新域名如果也在阿里云备案且已指向新服务器，复查会通过。原来那封整改通知针对的 `zhijiansu.top`，如果它不再使用，去「变更备案」删除该域名，或走「取消接入」。

> ⚠️ 别点「注销备案」。注销会把该网站下所有域名一起注销，且不可恢复。取消接入还能补，注销要重新走全套流程。

### 11.2 旧服务器上的备份先留一份

```bash
cd /opt/huabobo-v2
ls -lh backups/ | tail -5
```

- [ ] 至少有一份最近的 `pg-*.sql.gz`，下载到本地存一份

---

## 卡住了先看这里

| 现象 | 原因 | 怎么办 |
|---|---|---|
| `docker compose up` 卡在 `Pulling` | 没配镜像加速 | 回阶段 3.1 |
| `docker compose ps` 里 web 一直 `Restarting` | 证书签不下来 | 域名还没解析过来，或安全组没开 80/443 |
| 后台登录报 `Failed to fetch` | `DOMAIN` 和实际访问域名不一致 | 改 `.env` 后 `docker compose up -d --build` |
| 图片不显示 | 同上，CORS 白名单只认 `DOMAIN` | 同上 |
| `db":"disconnected"` | 数据库密码和卷里的不一致 | 搬数据时 `POSTGRES_PASSWORD` 必须和旧站一致 |
| 摄像头打不开 | 非 HTTPS 或非 `127.0.0.1` | 浏览器只在这两种情况下给摄像头权限 |
| `git clone` 超时 | 国内拉 GitHub 慢 | 用阶段 4 里的加速地址 |
| 更新后上传的图片没了 | 误用了 `down -v` | 卷已删，只能从 `backups/` 和旧机恢复 |

---

## 一条命令记住日常维护

```bash
cd /opt/huabobo-v2 && bash scripts/deploy-server.sh   # 更新代码：备份库→刷缓存→重建→健康检查→失败回滚
docker compose ps                                     # 三个都是 Up 才正常
docker compose logs -f backend                        # 出问题先看这个
```
