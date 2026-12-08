# songqingtian.top 部署保姆级步骤

> 域名 **songqingtian.top** ｜ 服务器：阿里云华北1（青岛）Ubuntu 22.04
>
> **一次只做一步。** 每步做完，屏幕上看到的内容和「应该看到」对得上，再往下。
> 对不上就停下来，把整段输出复制给我。

## 关于这份文档的真实性

`docker compose up -d --build` 起三容器、Caddy 反代、后端连 PG、前端静态文件、全套 API 冒烟 —— **这些每次提交都会在 CI 里跑一遍**（`.github/workflows/ci.yml` 的 `deploy-test` job）。
但「真实域名 + 真实阿里云机器」这条完整链路，**没有实跑过**。风险最高的是第 9 步的证书签发，那一步的报错我会带你排查。

---

# 第 1 步 · 买服务器

**在哪**：浏览器，`ecs.console.aliyun.com`
**多久**：10 分钟
**要输入命令吗**：不用，全程点鼠标

### 操作顺序

1. 打开 `ecs.console.aliyun.com`，登录 → 左侧「实例」→ 右上角「**创建实例**」
2. 按下面这张表逐项选择

| 页面上叫什么 | 选什么 | 为什么 |
|---|---|---|
| 付费模式 | **按量付费** | 不想用了随时释放。⚠️ 要账户余额 ≥ 100 元；**不用了一定要「释放实例」，否则一直计费** |
| 地域 | **华北 1（青岛）** | 你在烟台，最近 |
| 可用区 | 随便，默认 | 无所谓 |
| 实例规格 | 搜索 `2核4G`，选**经济型 e**（`ecs.e-c1m2.large`）| 认准「2 vCPU / 4 GiB」这行字 |
| 镜像 | 公共镜像 → **Ubuntu** → **22.04 64位** | 不要 Alibaba Cloud Linux，不要 Windows |
| 系统盘 | ESSD，**60 GiB** | 默认 40 也够，60 更保险 |
| 带宽计费 | **固定带宽** → **5 Mbps** | 不能填 0，否则服务器上不了外网 |
| 安全组 | **新建安全组**，勾 **22 / 80 / 443** | 有「Web 服务」模板就直接选它 |
| 登录凭证 | **密钥对** → 没有就点「创建密钥对」 | 名字填 `huabobo` 即可 |

### ⚠️ 密钥文件

点确定后，**浏览器会自动下载一个 `huabobo.pem` 文件**，落在「下载」文件夹。

- 这个文件**只给一次机会**，页面一关不能重新下载
- **别删、别改名、别用文本编辑器打开**

### ✅ 成功标志

实例列表里状态是「**运行中**」，并且「IP 地址」列下面 `公网` 那行有一个形如 `47.104.x.x` 的地址。

### 现在告诉我

```
公网 IP：47.104.xxx.xxx
密钥文件名：huabobo.pem
```

---

# 第 2 步 · 连上服务器

**在哪**：Mac 的「终端」（启动台搜 `Terminal`，或按 `Command + 空格` 搜「终端」）
**多久**：5 分钟

### 2.1 确认密钥在「下载」文件夹

```bash
cd ~/Downloads
ls *.pem
```

**应该看到**：`huabobo.pem`（你实际的文件名）。看不到就说明文件不在这儿，先把文件挪过来。

### 2.2 给密钥改权限

```bash
chmod 400 ~/Downloads/huabobo.pem
```

这条只是把文件设成「只有你能读」。**执行后没有任何输出，这是正常的**（没消息就是好消息）。

### 2.3 连上去

```bash
ssh -i ~/Downloads/huabobo.pem root@你的公网IP
```

例：`ssh -i ~/Downloads/huabobo.pem root@47.104.123.456`

**第一次连接会看到**：

```
The authenticity of host '47.104.123.456' can't be established.
ED25519 key fingerprint is SHA256:xxxxxxxxxxxxxxxxxxxxxxxxx.
Are you sure you want to continue connecting (yes/no/[fingerprint])?
```

输入 `yes` 回车（打全三个字母，不是 `y`）。

**然后应该看到**：

```
Warning: Permanently added '47.104.123.456' (ED25519) to the list of known hosts.
Welcome to Ubuntu 22.04.4 LTS (GNU/Linux 5.15.0-xxx-generic x86_64)
...
root@iZ8vbxxxxxxxxxxxxx:~#
```

### ✅ 成功标志

提示符变成 `root@iZ8vb...:~#`。

**这个窗口从现在起叫「服务器终端」，后面所有代码块都在这里执行。**

### ❌ 常见错误

| 报错 | 原因 | 处理 |
|---|---|---|
| `Permission denied (publickey)` | 密钥不对，或买机器时没绑密钥对 | 回阿里云确认实例绑的哪个密钥 |
| `WARNING: UNPROTECTED PRIVATE KEY FILE` | 漏了 2.2 的 chmod | 执行 `chmod 400` 再试 |
| `Connection timed out` | 安全组没开 22 端口 | 控制台 → 安全组 → 入方向加 22 |
| `Are you sure...` 那行卡住 | 没打 yes | 输入 `yes` 回车 |

---

# 第 3 步 · 装 Docker

**在哪**：服务器终端
**多久**：5 分钟

### 3.1 装

```bash
curl -fsSL https://get.docker.com | bash -s docker --mirror Aliyun
```

会滚动输出几十行日志，正常。**最后几行应该是**：

```
Client: Docker Engine - Community
 Version:           27.x.x
...
```

### 3.2 设为开机自启并立刻启动

```bash
systemctl enable --now docker
```

**应该看到**：`Created symlink /etc/systemd/system/multi-user.target.wants/docker.service ...`（或什么都不打印）

### 3.3 验证

```bash
docker version && docker compose version
```

**应该看到**两段：第一段有 `Client: Docker Engine` 和 `Server: Docker Engine`，第二段是

```
Docker Compose version v2.x.x
```

### ✅ 成功标志

出现 `Docker Compose version v2.x.x`（**v2 开头**）。如果只有 `docker-compose version 1.29`，说明装成旧版了，告诉我。

### ❌ 常见错误

| 报错 | 处理 |
|---|---|
| `curl: (7) Failed to connect` | 服务器外网不通，检查买机器时带宽是不是 0 |
| `docker: command not found` | 3.1 没装成，把完整输出发我 |
| `docker: 'compose' is not a docker command` | 缺插件，执行 `apt-get install -y docker-compose-plugin` |

---

# 第 4 步 · 配镜像加速

**在哪**：先在浏览器拿地址，再回服务器终端
**多久**：3 分钟

不配这一步，第 7 步会卡在 `Pulling` 十几分钟。

### 4.1 拿地址（浏览器）

1. 打开 `cr.console.aliyun.com`
2. 左侧菜单「**镜像工具**」→「**镜像加速器**」
3. 会看到一个专属地址，形如 `https://abcdef12.mirror.aliyuncs.com`
4. **复制它**

> 找不到这个菜单就截图发我，别乱点。

### 4.2 写配置（服务器终端）

把代码里的 `你的专属地址` 换成上一步复制的（**保留 https:// 前缀**）：

```bash
mkdir -p /etc/docker
cat > /etc/docker/daemon.json <<'EOF'
{
  "registry-mirrors": ["https://你的专属地址.mirror.aliyuncs.com"]
}
EOF
```

**执行后没有输出，正常。** 检查写对没有：

```bash
cat /etc/docker/daemon.json
```

**应该看到**：

```json
{
  "registry-mirrors": ["https://abcdef12.mirror.aliyuncs.com"]
}
```

### 4.3 重启并测试

```bash
systemctl restart docker
docker pull caddy:2-alpine
```

**应该看到**：

```
2-alpine: Pulling from library/caddy
...
Status: Downloaded newer image for caddy:2-alpine
```

### ✅ 成功标志

出现 `Status: Downloaded`（或 `Image is up to date`）。

### ❌ 卡住怎么办

`Pulling` 超过 3 分钟没动静，`Ctrl + C` 打断，把地址再核对一遍（最常见是少复制了字符）。还不行告诉我，换公共镜像源。

---

# 第 5 步 · 把代码拉下来

**在哪**：服务器终端
**多久**：5 分钟

### 5.1 装 git

```bash
apt-get update && apt-get install -y git
```

滚动输出，最后不应有 `E: ` 开头的红字。

### 5.2 拉代码

```bash
git clone https://github.com/wadouludi-cc/huabobo-v2.git /opt/huabobo-v2
```

**应该看到**：

```
Cloning into '/opt/huabobo-v2'...
remote: Enumerating objects: xxx, done.
Receiving objects: 100% (xxxx/xxxx), xx MiB | ...
Resolving deltas: 100% ...
```

⚠️ **不要从 GitHub 网页下载 zip**。zip 没有 `.git`，而发布脚本要执行 `git fetch` / `git reset --hard`，缺了它第一次自动发布会失败回滚。

**卡住超过 2 分钟**，`Ctrl + C` 打断，换加速地址：

```bash
rm -rf /opt/huabobo-v2
git clone https://ghfast.top/https://github.com/wadouludi-cc/huabobo-v2.git /opt/huabobo-v2
cd /opt/huabobo-v2
git remote set-url origin https://github.com/wadouludi-cc/huabobo-v2.git
```

### 5.3 确认拉对了

```bash
cd /opt/huabobo-v2 && ls && git log --oneline -1
```

**应该看到**：`README.md`、`backend`、`frontend`、`scripts`、`docker-compose.yml` 等，然后一行提交记录。

### ✅ 成功标志

`ls` 能看到 `docker-compose.yml`，`git log` 打印出一行（形如 `241ef60 模型`）。

---

# 第 6 步 · 写配置文件

**在哪**：服务器终端（6.1 需要旧服务器）
**多久**：10 分钟

### 6.1 先从旧站拿到两个值

要搬旧数据的话，这两项必须和旧站一致；不搬可以跳过，用随机值。

**另开一个终端窗口**，连**旧服务器**执行：

```bash
cat /opt/huabobo-v2/.env | grep -E "POSTGRES_PASSWORD|JWT_SECRET"
```

**应该看到**两行，形如：

```
POSTGRES_PASSWORD=AbCd1234xyz
JWT_SECRET=8f7a6b5c4d3e2f1a
```

抄到记事本。

> **为什么必须一致**：PostgreSQL 密码在初始化数据卷那一刻就写死在库里了。`.env` 改了密码，后面导入旧数据会报 `password authentication failed`，只能删卷重来。
> 不搬数据的，用 `openssl rand -base64 24` 随机生成即可。

### 6.2 打开配置文件

```bash
cd /opt/huabobo-v2
cp .env.example .env
nano .env
```

**屏幕会变成编辑界面**，底部两行提示：

```
^G Get Help    ^O Write Out    ^W Where Is    ^K Cut Text    ^X Exit
```

> `^O` 就是 `Ctrl + O`，`^X` 就是 `Ctrl + X`。**nano 里不能按 `Command + S` 保存。**

### 6.3 改这 4 行

用**方向键**移动光标，找到对应行（行首有 `#` 的要删掉）：

```ini
DOMAIN=songqingtian.top
POSTGRES_PASSWORD=第 6.1 步抄来的密码
JWT_SECRET=第 6.1 步抄来的密钥
SKIP_SEED_OVERWRITE=1
```

**三个注意**

1. `DOMAIN` 只写 `songqingtian.top`，**不要 `https://`，不要 `www`**
2. 密码里有 `#`、`$`、空格的话用英文引号包起来，如 `POSTGRES_PASSWORD="ab#cd"`
3. 改完 `Ctrl + O` → 底部问 `File Name to Write: .env` → **直接回车** → 再 `Ctrl + X` 退出

### 6.4 自查

```bash
grep -E "^DOMAIN|^POSTGRES_PASSWORD|^JWT_SECRET|^SKIP_SEED" .env
```

**应该看到** 4 行，第一行是 `DOMAIN=songqingtian.top`。

### ✅ 成功标志

4 行都出现，`DOMAIN` 后面没有 `https://`。

### ❌ 最常见的情况

`grep` 什么都没输出 → 改了但**没保存**，或行首 `#` 没删。重新 `nano .env` 检查。

---

# 第 7 步 · 启动

**在哪**：服务器终端
**多久**：10–15 分钟（第一次拉镜像 + 编译后端）

### 7.1 启动

```bash
cd /opt/huabobo-v2
docker compose up -d --build
```

**会滚动输出几分钟**，最后大致是：

```
[+] Building 45.2s (18/18) FINISHED
[+] Running 4/4
 ✔ Network huabobo-v2_default       Created
 ✔ Container huabobo-v2-postgres-1  Healthy
 ✔ Container huabobo-v2-backend-1   Healthy
 ✔ Container huabobo-v2-web-1       Started
```

**卡住超过 20 分钟**：`Ctrl + C` 打断，执行 `docker compose logs --tail=50` 看哪个环节卡住。

### 7.2 看容器状态

```bash
docker compose ps
```

**应该看到**三行，STATUS 列是 `Up (healthy)` / `Up (healthy)` / `Up`：

```
NAME                     IMAGE                SERVICE    STATUS
huabobo-v2-postgres-1    postgres:16          postgres   Up 2 minutes (healthy)
huabobo-v2-backend-1     huabobo-v2-backend   backend    Up 2 minutes (healthy)
huabobo-v2-web-1         caddy:2-alpine       web        Up 2 minutes
```

### 7.3 看后端日志

```bash
docker compose logs -f backend
```

**应该看到**类似：

```
backend-1  | 数据库已连接
backend-1  | 服务已启动 http://localhost:3000
```

按 `Ctrl + C` 退出日志（**只退日志，不停服务**）。

### ✅ 成功标志

三个容器都 `Up`，postgres 和 backend 带 `healthy`。

### ⚠️ 此时 web 报错是正常的

`docker compose logs web` 里可能有证书申请失败、`no such host` —— **正常**，域名还没指过来。第 8 步做完它自己会好。

---

# 第 8 步 · 把域名解析过来

**在哪**：浏览器，阿里云域名控制台
**多久**：5 分钟 + 等 10 分钟生效

### 8.1 加两条解析

阿里云 → 域名 → `songqingtian.top` → 「**解析设置**」→ 「**添加记录**」

**第一条**

| 字段 | 填什么 |
|---|---|
| 记录类型 | `A` |
| 主机记录 | `@` |
| 解析线路 | 默认 |
| 记录值 | 你的公网 IP |
| TTL | 10 分钟 |

**第二条**：同样操作，只把「主机记录」改成 `www`。

### 8.2 等生效

在 Mac 终端执行：

```bash
ping songqingtian.top
```

**应该看到**：

```
PING songqingtian.top (47.104.123.456): 56 data bytes
64 bytes from 47.104.123.456: ...
```

括号里的 IP 必须是**新服务器 IP**。还是旧 IP 或查不到就再等 5 分钟。

> `ping` 不会自己停，按 `Ctrl + C` 结束。

### ✅ 成功标志

`ping` 返回的 IP = 新服务器 IP。

---

# 第 9 步 · 验证 HTTPS（唯一有风险的环节）

**在哪**：Mac 终端 + 浏览器
**多久**：5 分钟（证书可能要等 1–2 分钟）

### 9.1 命令行验证

```bash
curl https://songqingtian.top/api/health
```

**最理想的结果**：

```json
{"ok":true,"db":"connected","uptime":123,...}
```

### ✅ 成功标志

返回里有 `"ok":true` 和 `"db":"connected"`。

### ❌ 如果没成功

**情况 A：`SSL certificate problem` 或 `Could not resolve host`**

等 1 分钟再试，同时看证书日志：

```bash
docker compose logs --tail=50 web
```

- `certificate obtained successfully` → 立刻重试 9.1
- `challenge failed` / `timeout` → 检查安全组 80/443 是否真开了
- `no such host` → DNS 还没生效，回第 8 步

**情况 B：`Connection refused`**

```bash
docker compose ps
```

看 `web` 是不是 `Restarting`。是的话把 `docker compose logs --tail=80 web` 的输出发我。

### 9.2 浏览器验证

- [ ] `https://songqingtian.top` 能打开，地址栏有**小锁**
- [ ] 首页图片正常显示（不是一排裂图）
- [ ] `https://songqingtian.top/admin/` 能打开登录页
- [ ] 手机用流量也能打开

---

# 第 10 步 · 登录后台改密码

**在哪**：浏览器
**多久**：2 分钟

打开 `https://songqingtian.top/admin/`

| 账号 | 密码 |
|---|---|
| `admin` | `zhijiansu@admin` |

登录后立刻改密码（后台左侧「用户」）。

> 搬了旧数据的话，密码是旧站改过的那个。

### ✅ 成功标志

用新密码重新登录成功，左侧菜单都能点开。

**到这里，新站已经完整上线。**

---

# 第 11 步 · 备案复查

**在哪**：浏览器
**多久**：5 分钟

1. 打开 `beian.aliyun.com`
2. 找「**接入准确性核查**」
3. 选 `songqingtian.top` → 「**申请复查**」

### ✅ 成功标志

状态变成「已申请」或「核查中」。

> 提示「未关联云服务实例」的话，在「变更备案」里把新买的 ECS 加进去再提交。

### 旧域名怎么处理

那封整改通知针对的是 `zhijiansu.top`。新站稳定后如果不再用，去「变更备案」**删除该域名**。

> ⚠️ **不要点「注销备案」**。注销会把该网站下所有域名一起注销且不可恢复。

---

# 第 12 步 · 配 GitHub 自动发布（可选）

不做也能用，更新代码时手动跑 `bash scripts/deploy-server.sh`。

### 12.1 服务器上生成密钥

```bash
ssh-keygen -t ed25519 -f ~/.ssh/huabobo-deploy -N "" -C "github-deploy"
cat ~/.ssh/huabobo-deploy.pub >> ~/.ssh/authorized_keys
chmod 600 ~/.ssh/authorized_keys
cat ~/.ssh/huabobo-deploy
```

最后一条打印很长一段，**从 `-----BEGIN` 到 `-----END` 一行都不能少**，全部复制。

### 12.2 填到 GitHub

仓库 → Settings → Environments → `production` → Environment secrets：

| Secret | 值 |
|---|---|
| `SSH_HOST` | 新服务器公网 IP |
| `SSH_USER` | `root` |
| `SSH_KEY` | 上一步的私钥全文 |
| `DEPLOY_DIR` | `/opt/huabobo-v2` |
| `SSH_PORT` | `22` |

### ✅ 成功标志

push 一个提交，Actions 里 `CI` 变绿后 `Deploy` 自动跑并成功。

---

# 支线 · 从旧站搬数据（第 10 步之后做）

> 只影响新域名，旧站照常服务。

### A. 旧服务器导出

**连到旧服务器**：

```bash
cd /opt/huabobo-v2
mkdir -p migrate

docker compose exec -T postgres pg_dump -U mydb --no-owner --no-acl mydb | gzip > migrate/db.sql.gz

CID=$(docker compose ps -aq backend | head -1)
VOL=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/data/uploads"}}{{.Name}}{{end}}{{end}}' "$CID")
docker run --rm -v "$VOL":/data -v "$PWD/migrate":/backup alpine tar czf /backup/uploads.tar.gz -C /data uploads

ls -lh migrate/
```

**应该看到**两个文件，都不为 0 字节。

### B. 传到新服务器

**Mac 终端**：

```bash
scp -i ~/Downloads/huabobo.pem root@旧服务器IP:/opt/huabobo-v2/migrate/db.sql.gz /tmp/
scp -i ~/Downloads/huabobo.pem root@旧服务器IP:/opt/huabobo-v2/migrate/uploads.tar.gz /tmp/
scp -i ~/Downloads/huabobo.pem /tmp/db.sql.gz /tmp/uploads.tar.gz root@新服务器IP:/opt/huabobo-v2/
```

### C. 新服务器导入

**连到新服务器**：

```bash
cd /opt/huabobo-v2
docker compose stop backend web

docker compose exec -T postgres psql -U mydb -d mydb -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"

gunzip -c db.sql.gz | docker compose exec -T postgres psql -U mydb -d mydb

CID=$(docker compose ps -aq backend | head -1)
VOL=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/data/uploads"}}{{.Name}}{{end}}{{end}}' "$CID")
docker run --rm -v "$VOL":/data -v "$PWD":/backup alpine sh -c 'rm -rf /data/uploads && tar xzf /backup/uploads.tar.gz -C /data'

docker compose up -d
```

### ✅ 成功标志

```bash
curl https://songqingtian.top/api/health
```

返回 `"db":"connected"`，且后台能看到旧站的新闻、艺人、作品。

> 报 `password authentication failed` 就是第 6 步密码没抄对。改完 `.env` 后要 `docker compose down -v` 重建卷（此时只有示例数据，删了不可惜），再重新导入。

### D. 旧站留着观察

```bash
# 旧服务器上，先停但不删
cd /opt/huabobo-v2 && docker compose stop
```

观察 3–7 天无问题，再 `docker compose down`（**不加 `-v`**），最后才释放机器。

---

# 日常维护（4 条）

```bash
cd /opt/huabobo-v2 && bash scripts/deploy-server.sh   # 更新代码（自动备份+回滚）
docker compose ps                                      # 三个都 Up 才正常
docker compose logs -f backend                         # 出问题看这个
docker compose restart backend                          # 重启后端
```

# 报错对照

| 现象 | 原因 | 怎么办 |
|---|---|---|
| `up` 卡在 `Pulling` | 没配镜像加速 | 回第 4 步 |
| `web` 一直 `Restarting` | 证书签不下来 | 域名没解析过来，或 80/443 没开 |
| 后台 `Failed to fetch` | `DOMAIN` 和访问域名不一致 | 改 `.env` 后 `docker compose up -d --build` |
| 图片全裂 | 同上，白名单只认 `DOMAIN` | 同上 |
| `"db":"disconnected"` | 数据库密码和卷里的不一致 | 见支线 C 备注 |
| 摄像头打不开 | 非 HTTPS | 必须走 `https://songqingtian.top` |
| `git clone` 超时 | 国内拉 GitHub 慢 | 第 5 步的加速地址 |
| 图片丢了 | 误用 `down -v` | 卷已删，只能从 `backups/` 和旧机恢复 |
