# UEMCraft 官方网站

> 应急管理大学 Minecraft 同好会官方网站 — [uemcraft.cn](https://uemcraft.cn)

HTML5 + CSS3 + Vanilla JS 前端，PHP + SQLite/MySQL 后端，零框架零依赖。所有内容通过 `/admin/` 管理后台管理。

## 项目结构

```
├── index / about / events / join / 404.html   页面
├── admin/            管理后台（仪表盘、新闻、活动、作品、服务器、留言墙）
├── api/              PHP API（common.php / news / events / works / servers / wall）
├── gallery/          作品展示 + 详情页
├── news/             新闻路由（index.php）
├── wall/             留言墙 + 管理端
├── css/              样式（tokens → base → layout → components → pages）
├── js/               脚本（components / main / content / gallery / server / admin …）
├── assets/           静态资源（图片、字体、文档）
└── scripts/          数据迁移脚本
```

## 环境要求

| 项目 | 要求 |
|------|------|
| PHP | 7.4+ |
| PHP 扩展 | PDO, SQLite3（默认）或 PDO, MySQL。后台上传 ZIP 另需 zip（ZipArchive） |
| Web 服务器 | Nginx / Apache / 宝塔 |
| 数据库 | SQLite（零配置，运行期自动生成）或 MySQL 5.7+ / MariaDB 10.3+ |

> 纯静态托管（GitHub Pages、Vercel 等）无法运行 PHP 后端。

## 本地开发

```bash
# PHP 内置服务器（推荐，API 正常工作）
php -S localhost:8080

# 或 Node.js（仅静态页面，API 不可用）
npx serve .
```

访问 `http://localhost:8080`。首次请求 API 时自动在 `api/` 目录生成 SQLite 数据库文件。

## 部署

### 1. 准备环境变量

创建 `.env` 或在服务器面板中设置：

| 变量 | 必填 | 说明 |
|------|------|------|
| `OAUTH_CLIENT_ID` | 是 | 皮肤站 OAuth 应用 ID（在皮肤站管理端登记） |
| `OAUTH_CLIENT_SECRET` | 是 | 皮肤站 OAuth 应用密钥 |
| `OAUTH_REDIRECT_URI` | 否 | 回调地址，默认 `https://www.uemcraft.cn/api/auth.php?action=callback`（须与皮肤站登记一致） |
| `OAUTH_SESSION_TTL` | 否 | 登录会话有效期（秒），默认 30 天滑动续期 |
| `SITE_DB_DRIVER` | 否 | `sqlite`（默认）或 `mysql` |
| `SITE_DB_HOST/PORT/NAME/USER/PASS` | 否 | MySQL 连接参数（driver=mysql 时必填） |
| `ZIP_MAX_MB` | 否 | 单个 ZIP 的大小上限，单位 MiB，默认 2048。大文件请使用 64 位 PHP |
| `ZIP_TEMP_DIR` | 否 | 已存在、PHP 可写且在网站根目录外的临时目录，默认使用 PHP 系统临时目录 |
| `WALL_DB_DRIVER` | 否 | `sqlite`（默认）或 `mysql` |
| `WALL_DB_HOST/PORT/NAME/USER/PASS` | 否 | 留言墙 MySQL 连接参数 |
| `MODERATION_API_KEY` | 否 | 硅基流动 API Key，启用留言 AI 审核 |
| `MODERATION_MODEL` | 否 | 审核模型，默认 `Qwen/Qwen3.5-4B` |

> 管理后台不再使用 `ADMIN_TOKEN` 静态令牌，改为皮肤站账号 OAuth 登录：
> 第一个登录的用户自动成为超级管理员，之后可在「用户与权限」中设置管理员并分配模块权限。

### 2. 上传文件

将整个项目目录上传到服务器 Web 根目录（或子目录）。

确保 `api/` 目录可写（SQLite 需要创建 `.db` 文件）：

```bash
chmod -R 755 api/
chown -R www-data:www-data api/   # Debian/Ubuntu
# chown -R nginx:nginx api/       # CentOS + Nginx
```

### 3. 配置 Web 服务器

#### Nginx

```nginx
server {
    listen 80;
    server_name uemcraft.cn;
    root /var/www/uemcraft;
    index index.html index.php;

    # 新闻路径式 URL 重写
    location /news/ {
        try_files $uri $uri/ /news/index.php?slug=$uri&$args;
    }

    # PHP 处理
    location ~ \.php$ {
        fastcgi_pass unix:/run/php/php8.2-fpm.sock;  # 按实际 PHP 版本调整
        fastcgi_param SCRIPT_FILENAME $document_root$fastcgi_script_name;
        include fastcgi_params;
    }

    # ZIP 下载仅开放静态 .zip 文件
    location ^~ /assets/downloads/ {
        autoindex off;
        if ($uri !~ "\.zip$") { return 404; }
        add_header X-Content-Type-Options nosniff;
        try_files $uri =404;
    }

    # 禁止访问数据库文件和内部文件
    location ~ /\.(db|env|htaccess) {
        deny all;
    }

    # 禁止直接访问 api/ 目录列表
    location /api/ {
        if (!-f $request_filename) { return 404; }
    }
}
```

#### Apache（.htaccess）

在网站根目录创建或编辑 `.htaccess`：

```apache
RewriteEngine On

# 新闻路径式 URL 重写
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteRule ^news/([a-zA-Z0-9_-]+)/?$ news/index.php?slug=$1 [L,QSA]

# 禁止访问数据库文件
<FilesMatch "\.(db|env)$">
    Require all denied
</FilesMatch>

# 禁止目录浏览
Options -Indexes
```

确保 `mod_rewrite` 已启用：

```bash
sudo a2enmod rewrite
sudo systemctl restart apache2
```

#### 宝塔面板

1. **添加站点**：宝塔面板 → 网站 → 添加站点 → 填写域名、根目录
2. **PHP 版本**：网站设置 → PHP 版本 → 选择 PHP 7.4+
3. **伪静态**：网站设置 → 伪静态 → 选择「自定义」，添加：

```nginx
location /news/ {
    if (!-e $request_filename) {
        rewrite ^/news/([a-zA-Z0-9_-]+)/?$ /news/index.php?slug=$1 last;
    }
}
```

4. **环境变量**：网站设置 → PHP 管理 → 配置文件 → 在 `php.ini` 末尾添加：

```ini
env[OAUTH_CLIENT_ID] = 你的应用ID
env[OAUTH_CLIENT_SECRET] = 你的应用密钥
```

或使用宝塔的「PHP 配置」→「环境变量」功能。

5. **目录权限**：确保 `api/` 目录归属为 `www:www`

### 4. 配置 HTTPS（推荐）

```bash
# 宝塔面板：网站设置 → SSL → Let's Encrypt 一键申请

# 或 certbot（Nginx）
sudo certbot --nginx -d uemcraft.cn

# 或 certbot（Apache）
sudo certbot --apache -d uemcraft.cn
```

### 5. 登录管理后台

访问 `/admin/login.html`，使用皮肤站账号登录即可开始管理内容。第一次登录的账号自动成为超级管理员，后续账号为普通用户，由超级管理员在「用户与权限」页面提升为管理员并分配各模块权限。

- 仪表盘按账号权限显示模块。点击「草稿」「进行中」等状态可查看对应列表，点击最近更新的标题可直接编辑。
- 按 `Ctrl + K`（macOS 上用 `⌘ + K`）搜索模块或新建操作。在内容编辑页和 PCL 卡片设计器中，按 `Ctrl + S` 或 `⌘ + S` 会按当前表单状态提交，包括发布。未提交的更改不会自动保存。
- 图片管理支持批量上传。部分文件失败时可直接重试剩余文件。删除或重命名图片时，如果系统检测到引用，会列出有权限查看的来源。
- 在「站点设置 → 首页数据」中预览、排序和保存 1 至 8 张首页轮播图。单张静态展示，多张每 5 秒切换。自定义轮播从第一张开始，恢复默认图后保存即可使用四张随机开场的内置校园图。
- 「上传并添加」与「图片管理 → 首页轮播」共用图片管理权限，支持 JPG、PNG、WebP 和 GIF，单张最大 10 MB。请允许 PHP 写入 `assets/img/hero/`，确认 PHP 和反向代理的上传限制足够，部署时保留该目录并与数据库一起备份。可用 `node scripts/test-hero.mjs` 在临时 SQLite 库中验证轮播接口。

首次访问 API 端点时，SQLite 数据库（`api/site.db`、`api/wall.db`）会自动创建并建表，无需手动初始化。

### 6. 托管 ZIP 文件

1. 在网站使用的 PHP 版本中启用 `zip` 扩展。创建 `assets/downloads/` 并允许 PHP 写入、Web 服务器读取。请关闭目录浏览，只公开最终的 `.zip` 文件。更新部署时保留此目录，并与站点数据库的 `archives` 表一起备份。
2. 上传用每片最多 1 MiB 的二进制 POST。代理和 PHP 的单次请求限制建议至少为 2 MiB（Nginx 的 `client_max_body_size` 和 PHP 的 `post_max_size`）。不需要把 `upload_max_filesize` 提高到整包大小。末尾的 ZIP 结构检查与 SHA-1 计算需要时间，大文件遇到网关超时时检查 PHP-FPM 和代理超时设置。
3. 建议把 `ZIP_TEMP_DIR` 设为与下载目录同一文件系统的私有目录，并确保 PHP 的 `open_basedir` 允许访问。跨盘或无法创建硬链接时发布需要额外容纳一份完整文件。多实例站点需要共享临时目录、下载目录和文件锁。开始新上传时会清理闲置超过 24 小时的任务。
4. 在「用户与权限」给管理员分配「ZIP 文件」，超级管理员已有权限。打开 [ZIP 文件管理](admin/archives.html)，一次选择一个 ZIP，确认后开始上传。中断时保持页面打开并点击「重试」，关闭或刷新页面后需要重新上传。每次上传都会生成独立的公开直链，同名包也不会覆盖旧文件。
5. Java 版服务器可用「复制资源包配置」填入 `server.properties` 的 `resource-pack` 和 `resource-pack-sha1`，请从客户端可访问的正式域名复制。资源包需要在 ZIP 根目录包含 `pack.mcmeta`，还要符合客户端版本和大小限制。图集或整合包可在作品编辑页「相册与下载」选择 ZIP，也可以复制直链用于其他页面。

**持有链接即可匿名下载**，包括从草稿或内部文档引用的文件。服务器不会解压或扫描包内内容，请只上传可公开分发的文件。删除前系统检查作品、新闻、活动、文档和 PCL 主页中的引用，站外链接和服务器配置请自行核对。

在本地运行 `node scripts/test-archives.mjs` 可用临时站点和 SQLite 数据库验证上传、下载和删除。需要 Node.js 20+ 及带有 pdo_sqlite、zip 扩展的 PHP CLI。

### Nginx + PHP-FPM 一键部署脚本（Debian/Ubuntu）

```bash
#!/bin/bash
# 安装 Nginx + PHP + SQLite
apt update && apt install -y nginx php-fpm php-sqlite3 php-mbstring php-zip certbot python3-certbot-nginx

# 设置项目目录
SITE_DIR=/var/www/uemcraft
mkdir -p $SITE_DIR
# cp -r /path/to/project/* $SITE_DIR/
chown -R www-data:www-data $SITE_DIR/api/
install -d -o www-data -g www-data -m 755 "$SITE_DIR/assets/downloads"

# 写入 Nginx 配置
cat > /etc/nginx/sites-available/uemcraft <<'EOF'
server {
    listen 80;
    server_name uemcraft.cn;
    root /var/www/uemcraft;
    index index.html index.php;
    location /news/ {
        try_files $uri $uri/ /news/index.php?slug=$uri&$args;
    }
    location ~ \.php$ {
        fastcgi_pass unix:/run/php/php*-fpm.sock;
        fastcgi_param SCRIPT_FILENAME $document_root$fastcgi_script_name;
        include fastcgi_params;
    }
    location ~ /\.(db|env) { deny all; }
    location ^~ /assets/downloads/ {
        autoindex off;
        if ($uri !~ "\.zip$") { return 404; }
        add_header X-Content-Type-Options nosniff;
        try_files $uri =404;
    }
}
EOF

ln -sf /etc/nginx/sites-available/uemcraft /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx

# 申请 HTTPS
certbot --nginx -d uemcraft.cn --non-interactive --agree-tos -m admin@uemcraft.cn

echo "部署完成！配置 OAUTH_CLIENT_ID / OAUTH_CLIENT_SECRET 后访问 /admin/login.html"
```

## 数据迁移

从旧版 Markdown + data.js 迁移到数据库：

```bash
# 导出 data.js 中的活动数据
node -e "
const fs = require('fs');
const content = fs.readFileSync('js/data.js', 'utf8');
const match = content.match(/events:\s*(\{[\s\S]*?\})\s*\n\};/);
if (match) {
  const fn = new Function('return ' + match[1]);
  fs.writeFileSync('scripts/events-data.json', JSON.stringify(fn(), null, 2));
}
"

# 运行迁移
php scripts/migrate-to-db.php

# MySQL
SITE_DB_DRIVER=mysql SITE_DB_NAME=uemcraft SITE_DB_USER=root SITE_DB_PASS=密码 php scripts/migrate-to-db.php
```

## 相关链接

| 名称 | 链接 |
|------|------|
| UEMCraft 官网 | https://uemcraft.cn |
| MUA 高校联盟 | https://www.mualliance.cn/ |
| 皮肤站 | https://skin.uemcraft.cn/ |
| 应急管理大学 | https://www.ncist.edu.cn/ |
| 燕理MC玩家创作协会 | https://www.yitmc.cn |
| QQ 群 | https://qm.qq.com/q/VYDnv3ZJwC |
| B 站 | https://space.bilibili.com/3546888496221012 |
| 抖音 | https://v.douyin.com/Q44xZngm3ls/ |

## 许可证

[MIT](LICENSE) &copy; GengarP
