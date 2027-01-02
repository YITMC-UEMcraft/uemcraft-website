<?php
/**
 * common.php — UEMCraft 公共 API 函数库
 * --------------------------------------
 * 供 wall.php / news.php / events.php / works.php 复用。
 * 包含：PDO 连接、管理员鉴权、JSON 响应、输入读取、通用工具函数。
 */

// ---- CORS 头 ----
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

// ---- 通用工具 ----

function json_response($data, $code = 200) {
    header('Content-Type: application/json; charset=utf-8');
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

function readInput() {
    $input = json_decode(file_get_contents('php://input'), true);
    if (!$input) {
        $input = $_POST;
    }
    return $input ?: [];
}

function charCount($str) {
    if (function_exists('mb_strlen')) {
        return mb_strlen($str, 'UTF-8');
    }
    return preg_match_all('/./us', $str);
}

function getClientIp() {
    if (!empty($_SERVER['HTTP_X_FORWARDED_FOR'])) {
        $ips = explode(',', $_SERVER['HTTP_X_FORWARDED_FOR']);
        return substr(trim($ips[0]), 0, 45);
    }
    return substr($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0', 0, 45);
}

function requireId($input) {
    $id = intval($input['id'] ?? 0);
    if ($id <= 0) {
        json_response(['success' => false, 'error' => '缺少合法的 id'], 400);
    }
    return $id;
}

function now() {
    return time();
}

/**
 * 对外展示时掩码地址（隐藏真实 IP / 域名）
 * play.uemcraft.cn → play.***.cn
 * 192.168.1.100   → 192.***.***.100
 * servers.php 公开接口与 homepage/index.php（PCL2）共用，掩码规则保持一致。
 */
function mask_address($addr) {
    if (strpos($addr, '.') === false) return '***';
    $parts = explode('.', $addr);
    if (count($parts) <= 2) return $parts[0] . '.***';
    // 保留首尾段，中间用 *** 替代
    return $parts[0] . '.***.' . end($parts);
}

// ---- 管理员权限（OAuth 用户角色 + 模块级权限节点） ----

/**
 * 后台权限节点（单一数据源）。
 * 超级管理员拥有全部节点；管理员按 users.perms_json 分配；普通用户无后台权限。
 */
const ADMIN_PERMISSION_NODES = [
    'news'      => '新闻管理',
    'events'    => '活动管理',
    'works'     => '作品管理',
    'docs'      => '文档管理',
    'donations' => '捐赠管理',
    'servers'   => '服务器管理',
    'pcl'       => 'PCL 主页',
    'images'    => '图片管理',
    'archives'  => 'ZIP 文件',
    'parkour'   => '跑酷排行',
    'wall'      => '留言墙管理',
    'stats'     => '首页数据',
    'timeline'  => '发展历程',
];

/**
 * 解析用户实际拥有的节点：超管 → 全部节点；管理员 → 已分配且合法的节点；其他 → 空。
 */
function userPermissions($user) {
    if (!$user) {
        return [];
    }
    if (($user['role'] ?? 'user') === 'super_admin') {
        return array_keys(ADMIN_PERMISSION_NODES);
    }
    $perms = json_decode($user['perms_json'] ?? '[]', true);
    if (!is_array($perms)) {
        return [];
    }
    return array_values(array_intersect($perms, array_keys(ADMIN_PERMISSION_NODES)));
}

/**
 * 首登引导：全站还没有超管时，把该用户提升为超级管理员。
 * 覆盖全新库与"已有历史用户但尚无超管"的存量库——部署后第一个登录的人完成初始化。
 */
function ensureSuperAdmin($db, $user, $now) {
    $check = $db->prepare("SELECT COUNT(*) FROM users WHERE role = 'super_admin'");
    $check->execute();
    if ((int) $check->fetchColumn() === 0) {
        $up = $db->prepare("UPDATE users SET role = 'super_admin', updated_at = ? WHERE id = ?");
        $up->execute([$now, (int) $user['id']]);
        $user['role'] = 'super_admin';
    }
    return $user;
}

/**
 * 要求登录且拥有指定模块节点的操作权。
 * 未登录返回 401（前端跳登录页）；非管理员或缺少节点返回 403（前端提示无权限）。
 */
function requireAdminNode($db, $node) {
    $user = currentUser($db);
    if (!$user) {
        json_response(['success' => false, 'error' => '请先登录'], 401);
    }
    $role = $user['role'] ?? 'user';
    if ($role === 'super_admin') {
        return $user;
    }
    if ($role !== 'admin') {
        json_response(['success' => false, 'error' => '需要管理员权限'], 403);
    }
    if (!in_array($node, userPermissions($user), true)) {
        json_response(['success' => false, 'error' => '没有该模块的操作权限'], 403);
    }
    return $user;
}

/** 要求超级管理员（用户与权限管理专用） */
function requireSuperAdmin($db) {
    $user = currentUser($db);
    if (!$user) {
        json_response(['success' => false, 'error' => '请先登录'], 401);
    }
    if (($user['role'] ?? 'user') !== 'super_admin') {
        json_response(['success' => false, 'error' => '需要超级管理员权限'], 403);
    }
    return $user;
}

// ---- 用户会话（皮肤站 OAuth 登录） ----

/** 会话 cookie 名。HttpOnly，cookie 里存原始 token，库里只存哈希 */
define('AUTH_COOKIE_NAME', 'uemcraft_sid');

/** 会话有效期（秒），默认 30 天，可由 OAUTH_SESSION_TTL 覆盖；活动时滑动续期 */
function authSessionTtl() {
    $ttl = intval(getenv('OAUTH_SESSION_TTL') ?: 0);
    return $ttl > 0 ? $ttl : 2592000;
}

/**
 * 会话 token 哈希：cookie 存原值、库存 sha256，
 * 库泄露也无法直接冒用会话。
 */
function hashToken($token) {
    return hash('sha256', $token);
}

function cookieSecure() {
    // HTTPS 判定需兼容反向代理的 X-Forwarded-Proto；本地 php -S 走 HTTP 时为 false
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
}

/**
 * 写会话 cookie。SameSite=Lax 挡住跨站 POST 携带 cookie，
 * 配合档案接口强制 JSON Content-Type 防 CSRF。
 */
function setSessionCookie($token, $expiresAt) {
    setcookie(AUTH_COOKIE_NAME, $token, [
        'expires'  => $expiresAt,
        'path'     => '/',
        'secure'   => cookieSecure(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
}

function clearSessionCookie() {
    setcookie(AUTH_COOKIE_NAME, '', [
        'expires'  => time() - 3600,
        'path'     => '/',
        'secure'   => cookieSecure(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
}

/**
 * 创建会话行并返回原始 token（仅此处返回原值给调用方写 cookie）。
 */
function createUserSession($db, $userId) {
    $token = bin2hex(random_bytes(32));
    $now = now();
    $stmt = $db->prepare("INSERT INTO user_sessions (user_id, token_hash, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?)");
    $stmt->execute([(int) $userId, hashToken($token), $now, $now + authSessionTtl(), $now]);
    return $token;
}

/** 销毁当前 cookie 对应的会话行并清 cookie */
function destroyUserSession($db) {
    $raw = $_COOKIE[AUTH_COOKIE_NAME] ?? '';
    if ($raw !== '') {
        $stmt = $db->prepare("DELETE FROM user_sessions WHERE token_hash = ?");
        $stmt->execute([hashToken($raw)]);
    }
    clearSessionCookie();
}

/**
 * 取当前登录用户行（含会话校验）；未登录 / 过期返回 null。
 * 滑动续期：距上次活跃超 1 小时才写库，避免每个请求都写一次。
 */
function currentUser($db) {
    $raw = $_COOKIE[AUTH_COOKIE_NAME] ?? '';
    if ($raw === '' || !preg_match('/^[0-9a-f]{64}$/', $raw)) {
        return null;
    }
    $now = now();
    $stmt = $db->prepare("SELECT s.id AS session_id, s.expires_at, s.last_seen_at, u.*
                          FROM user_sessions s
                          JOIN users u ON u.id = s.user_id
                          WHERE s.token_hash = ?");
    $stmt->execute([hashToken($raw)]);
    $row = $stmt->fetch();
    if (!$row) {
        clearSessionCookie();
        return null;
    }
    if ((int) $row['expires_at'] <= $now) {
        // 过期会话即刻清理，不再视为登录
        $del = $db->prepare("DELETE FROM user_sessions WHERE id = ?");
        $del->execute([(int) $row['session_id']]);
        clearSessionCookie();
        return null;
    }
    if ($now - (int) $row['last_seen_at'] > 3600) {
        $upd = $db->prepare("UPDATE user_sessions SET last_seen_at = ?, expires_at = ? WHERE id = ?");
        $upd->execute([$now, $now + authSessionTtl(), (int) $row['session_id']]);
    }
    // 会话列不随用户行返回
    unset($row['session_id'], $row['expires_at'], $row['last_seen_at']);
    return $row;
}

/**
 * 未登录直接 401。管理端 requireAdminNode()/requireSuperAdmin() 也沿用
 * 「未登录 401、无权限 403」的约定，前端据此区分跳登录页与提示无权限。
 */
function requireUser($db) {
    $user = currentUser($db);
    if (!$user) {
        json_response(['success' => false, 'error' => '请先登录'], 401);
    }
    return $user;
}

/**
 * 对外输出的用户视图（含私有字段，仅 me / profile 等本人接口使用）。
 * 公开接口的字段白名单在 user.php 里另行收紧。
 */
function userView($user) {
    $players = json_decode($user['players_json'] ?: '[]', true);
    $social = json_decode($user['social_links'] ?: '[]', true);
    $tags = json_decode($user['tags_json'] ?? '[]', true);
    return [
        'id'            => (int) $user['id'],
        'nickname'      => (string) $user['nickname'],
        'avatar'        => userDisplayAvatar($user),
        'avatar_url'    => (string) $user['avatar_url'],
        'email'         => (string) $user['email'],
        'players'       => is_array($players) ? $players : [],
        'player_uuid'   => (string) $user['player_uuid'],
        'player_name'   => (string) $user['player_name'],
        'bio'           => (string) $user['bio'],
        'contact'       => (string) $user['contact'],
        'social_links'  => is_array($social) ? $social : [],
        'is_public'     => (int) $user['is_public'],
        'show_contact'  => (int) $user['show_contact'],
        // 角色与权限只在本人接口返回；公开主页接口不暴露
        'role'          => (string) ($user['role'] ?? 'user'),
        'perms'         => userPermissions($user),
        'tags'          => is_array($tags) ? array_values($tags) : [],
        'created_at'    => (int) $user['created_at'],
        'last_login_at' => (int) $user['last_login_at'],
    ];
}

/**
 * 展示头像：优先展示角色的皮肤头像（与跑酷玩家页同源同格式），
 * 未选角色时回退皮肤站账号头像。
 */
function userDisplayAvatar($user) {
    if (!empty($user['player_name'])) {
        return 'https://skin.uemcraft.cn/avatar/player/' . rawurlencode($user['player_name']) . '?size=128&png=true';
    }
    return (string) ($user['avatar_url'] ?? '');
}

/** 成员的标签集合（未登录返回空数组） */
function docUserTags($user) {
    if (!$user) return [];
    $tags = json_decode($user['tags_json'] ?? '[]', true);
    return is_array($tags) ? array_values($tags) : [];
}

/**
 * 文档对用户是否可见（docs 表 required_tags_json）：
 *   - required_tags_json 为空数组 → 公开文档，人人可见
 *   - 管理员角色（admin/super_admin）→ 豁免可读
 *   - 登录成员的标签与所需标签有交集 → 可读
 *   - 其余（含未登录）→ 不可见（list/detail 中完全隐藏，不泄露存在性）
 */
function docVisibleTo($doc, $user) {
    $required = json_decode($doc['required_tags_json'] ?? '[]', true);
    if (!is_array($required) || count($required) === 0) return true;   // 公开文档
    if (!$user) return false;
    $role = $user['role'] ?? 'user';
    if ($role === 'admin' || $role === 'super_admin') return true;
    $userTags = docUserTags($user);
    foreach ($required as $tag) {
        if (in_array($tag, $userTags, true)) return true;
    }
    return false;
}

/** 文档所需标签校验：数组、≤10 个、每个 ≤16 字、去重；非法直接 400 */
function validateDocTags($raw) {
    if (!is_array($raw)) {
        json_response(['success' => false, 'error' => '所需标签应为字符串数组'], 400);
    }
    $tags = [];
    foreach ($raw as $tag) {
        if (!is_string($tag)) {
            json_response(['success' => false, 'error' => '所需标签必须是字符串'], 400);
        }
        $tag = trim($tag);
        if ($tag === '') continue;
        if (mb_strlen($tag, 'UTF-8') > 16) {
            json_response(['success' => false, 'error' => '单个标签长度应为 1–16 字'], 400);
        }
        $tags[] = $tag;
    }
    $tags = array_values(array_unique($tags));
    if (count($tags) > 10) {
        json_response(['success' => false, 'error' => '所需标签最多 10 个'], 400);
    }
    return $tags;
}

// ---- 数据库连接 ----

/**
 * 通用 PDO 连接。
 * $driver: 'sqlite' | 'mysql'
 * $dbPath: SQLite 文件路径（如 __DIR__ . '/site.db'）
 * $createTableFn: 建表回调，签名为 function($db)，仅 SQLite 新库时调用
 * $migrateFn: 迁移回调，签名为 function($db)
 * $envPrefix: 环境变量前缀（如 'SITE' → SITE_DB_HOST 等）
 */
function connectDb($driver, $dbPath, $createTableFn, $migrateFn, $envPrefix = 'SITE') {
    if ($driver === 'mysql') {
        $host = getenv("{$envPrefix}_DB_HOST") ?: '127.0.0.1';
        $port = getenv("{$envPrefix}_DB_PORT") ?: '3306';
        $name = getenv("{$envPrefix}_DB_NAME");
        $user = getenv("{$envPrefix}_DB_USER");
        $pass = getenv("{$envPrefix}_DB_PASS") ?: '';

        if (!$name || !$user) {
            throw new Exception("MySQL 配置缺失：请设置 {$envPrefix}_DB_NAME 与 {$envPrefix}_DB_USER 环境变量");
        }

        $db = new PDO("mysql:host={$host};port={$port};dbname={$name};charset=utf8mb4", $user, $pass);
        $db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        $db->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
        $createTableFn($db, 'mysql');
        $migrateFn($db, 'mysql');
        return $db;
    }

    // 默认 SQLite
    $isNew = !file_exists($dbPath);
    $db = new PDO('sqlite:' . $dbPath);
    $db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $db->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
    if ($isNew) {
        $createTableFn($db, 'sqlite');
    }
    $migrateFn($db, 'sqlite');
    return $db;
}

/**
 * 获取 site.db 连接（news + events 共用）
 */
function getSiteDb() {
    $driver = getenv('SITE_DB_DRIVER') ?: 'sqlite';
    $dbPath = __DIR__ . '/site.db';

    return connectDb($driver, $dbPath, 'createSiteTables', 'migrateSiteTables', 'SITE');
}

/**
 * 获取 wall.db 连接（保持兼容）
 */
function getWallDb() {
    $driver = getenv('WALL_DB_DRIVER') ?: 'sqlite';
    $dbPath = __DIR__ . '/wall.db';

    return connectDb($driver, $dbPath, 'createWallTables', 'migrateWallTables', 'WALL');
}

// ---- site.db 建表 ----

/**
 * 用户账号相关表（users / user_sessions / oauth_states）。
 * 建表与迁移共用这一份 DDL——两处调用都幂等（IF NOT EXISTS），
 * 保证新库与既有库拿到的结构一致。
 */
function createUserTables($db, $driver) {
    if ($driver === 'mysql') {
        $db->exec("CREATE TABLE IF NOT EXISTS users (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            sub VARCHAR(255) NOT NULL,
            nickname VARCHAR(100) NOT NULL DEFAULT '',
            avatar_url VARCHAR(500) NOT NULL DEFAULT '',
            email VARCHAR(255) NOT NULL DEFAULT '',
            players_json TEXT NOT NULL,
            player_uuid CHAR(36) NOT NULL DEFAULT '',
            player_name VARCHAR(100) NOT NULL DEFAULT '',
            bio VARCHAR(500) NOT NULL DEFAULT '',
            contact VARCHAR(200) NOT NULL DEFAULT '',
            social_links TEXT NOT NULL,
            is_public TINYINT NOT NULL DEFAULT 1,
            show_contact TINYINT NOT NULL DEFAULT 0,
            role VARCHAR(16) NOT NULL DEFAULT 'user',
            perms_json VARCHAR(500) NOT NULL DEFAULT '[]',
            tags_json VARCHAR(500) NOT NULL DEFAULT '[]',
            created_at INT NOT NULL,
            updated_at INT NOT NULL,
            last_login_at INT NOT NULL DEFAULT 0,
            PRIMARY KEY (id),
            UNIQUE KEY idx_users_sub (sub)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        $db->exec("CREATE TABLE IF NOT EXISTS user_sessions (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            user_id INT UNSIGNED NOT NULL,
            token_hash CHAR(64) NOT NULL,
            created_at INT NOT NULL,
            expires_at INT NOT NULL,
            last_seen_at INT NOT NULL,
            PRIMARY KEY (id),
            UNIQUE KEY idx_user_sessions_token (token_hash),
            KEY idx_user_sessions_user (user_id),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        $db->exec("CREATE TABLE IF NOT EXISTS oauth_states (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            state CHAR(64) NOT NULL,
            code_verifier VARCHAR(128) NOT NULL,
            return_to VARCHAR(500) NOT NULL DEFAULT '',
            created_at INT NOT NULL,
            expires_at INT NOT NULL,
            PRIMARY KEY (id),
            UNIQUE KEY idx_oauth_states_state (state)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        return;
    }

    $db->exec("CREATE TABLE IF NOT EXISTS users (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        sub            TEXT NOT NULL UNIQUE,
        nickname       TEXT NOT NULL DEFAULT '',
        avatar_url     TEXT NOT NULL DEFAULT '',
        email          TEXT NOT NULL DEFAULT '',
        players_json   TEXT NOT NULL DEFAULT '[]',
        player_uuid    TEXT NOT NULL DEFAULT '',
        player_name    TEXT NOT NULL DEFAULT '',
        bio            TEXT NOT NULL DEFAULT '',
        contact        TEXT NOT NULL DEFAULT '',
        social_links   TEXT NOT NULL DEFAULT '[]',
        is_public      INTEGER NOT NULL DEFAULT 1,
        show_contact   INTEGER NOT NULL DEFAULT 0,
        role           TEXT NOT NULL DEFAULT 'user',
        perms_json     TEXT NOT NULL DEFAULT '[]',
        tags_json      TEXT NOT NULL DEFAULT '[]',
        created_at     INTEGER NOT NULL,
        updated_at     INTEGER NOT NULL,
        last_login_at  INTEGER NOT NULL DEFAULT 0
    )");
    $db->exec("CREATE TABLE IF NOT EXISTS user_sessions (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id       INTEGER NOT NULL,
        token_hash    TEXT NOT NULL UNIQUE,
        created_at    INTEGER NOT NULL,
        expires_at    INTEGER NOT NULL,
        last_seen_at  INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )");
    $db->exec("CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id)");
    $db->exec("CREATE TABLE IF NOT EXISTS oauth_states (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        state          TEXT NOT NULL UNIQUE,
        code_verifier  TEXT NOT NULL,
        return_to      TEXT NOT NULL DEFAULT '',
        created_at     INTEGER NOT NULL,
        expires_at     INTEGER NOT NULL
    )");
}

/**
 * 首页/关于页可管理内容：轮播图、社团数据与发展历程时间轴。
 * 与 createUserTables 一样，建表与迁移共用这一份幂等 DDL。
 */
function createHomepageTables($db, $driver) {
    $db->exec("CREATE TABLE IF NOT EXISTS site_hero_images (
        sort_order INTEGER PRIMARY KEY,
        image VARCHAR(500) NOT NULL
    )" . ($driver === 'mysql' ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4' : ''));
    if ($driver === 'mysql') {
        $db->exec("CREATE TABLE IF NOT EXISTS site_stats (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            label VARCHAR(100) NOT NULL,
            value VARCHAR(50) NOT NULL DEFAULT '',
            sort_order INT NOT NULL DEFAULT 0,
            created_at INT NOT NULL,
            updated_at INT NOT NULL,
            PRIMARY KEY (id),
            KEY idx_stats_sort (sort_order)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        $db->exec("CREATE TABLE IF NOT EXISTS timeline_events (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            date_label VARCHAR(50) NOT NULL DEFAULT '',
            title VARCHAR(200) NOT NULL,
            description TEXT NOT NULL,
            sort_order INT NOT NULL DEFAULT 0,
            created_at INT NOT NULL,
            updated_at INT NOT NULL,
            PRIMARY KEY (id),
            KEY idx_timeline_sort (sort_order)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        return;
    }
    $db->exec("CREATE TABLE IF NOT EXISTS site_stats (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        label      TEXT NOT NULL,
        value      TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
    )");
    $db->exec("CREATE INDEX IF NOT EXISTS idx_stats_sort ON site_stats(sort_order)");
    $db->exec("CREATE TABLE IF NOT EXISTS timeline_events (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        date_label  TEXT NOT NULL DEFAULT '',
        title       TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        sort_order  INTEGER NOT NULL DEFAULT 0,
        created_at  INTEGER NOT NULL,
        updated_at  INTEGER NOT NULL
    )");
    $db->exec("CREATE INDEX IF NOT EXISTS idx_timeline_sort ON timeline_events(sort_order)");
}

function createSiteTables($db, $driver) {
    createHomepageTables($db, $driver);
    createUserTables($db, $driver);

    if ($driver === 'mysql') {
        $db->exec("CREATE TABLE IF NOT EXISTS news (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            title VARCHAR(255) NOT NULL,
            slug VARCHAR(255) NOT NULL,
            excerpt TEXT NOT NULL,
            content MEDIUMTEXT NOT NULL,
            cover VARCHAR(500) NOT NULL DEFAULT '',
            cover_caption VARCHAR(500) NOT NULL DEFAULT '',
            author VARCHAR(100) NOT NULL DEFAULT '',
            tags TEXT NOT NULL,
            date VARCHAR(10) NOT NULL,
            status VARCHAR(16) NOT NULL DEFAULT 'draft',
            is_pinned TINYINT NOT NULL DEFAULT 0,
            view_count INT UNSIGNED NOT NULL DEFAULT 0,
            created_at INT NOT NULL,
            updated_at INT NOT NULL,
            PRIMARY KEY (id),
            UNIQUE KEY idx_news_slug (slug),
            KEY idx_news_date (date),
            KEY idx_news_status (status)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        $db->exec("CREATE TABLE IF NOT EXISTS docs (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            category VARCHAR(100) NOT NULL DEFAULT '',
            title VARCHAR(255) NOT NULL,
            slug VARCHAR(255) NOT NULL,
            content MEDIUMTEXT NOT NULL,
            sort_order INT NOT NULL DEFAULT 0,
            status VARCHAR(16) NOT NULL DEFAULT 'published',
            required_tags_json VARCHAR(500) NOT NULL DEFAULT '[]',
            created_at INT NOT NULL,
            updated_at INT NOT NULL,
            PRIMARY KEY (id),
            UNIQUE KEY idx_docs_slug (slug),
            KEY idx_docs_cat (category),
            KEY idx_docs_status (status),
            KEY idx_docs_sort (sort_order)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        $db->exec("CREATE TABLE IF NOT EXISTS events (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            title VARCHAR(255) NOT NULL,
            slug VARCHAR(255) NOT NULL,
            excerpt TEXT NOT NULL,
            content MEDIUMTEXT NOT NULL,
            cover VARCHAR(500) NOT NULL DEFAULT '',
            date_label VARCHAR(100) NOT NULL DEFAULT '',
            date_start VARCHAR(10) NOT NULL DEFAULT '',
            date_end VARCHAR(10) NOT NULL DEFAULT '',
            status VARCHAR(16) NOT NULL DEFAULT 'upcoming',
            link VARCHAR(500) NOT NULL DEFAULT '',
            is_featured TINYINT NOT NULL DEFAULT 0,
            sort_order INT NOT NULL DEFAULT 0,
            created_at INT NOT NULL,
            updated_at INT NOT NULL,
            PRIMARY KEY (id),
            UNIQUE KEY idx_events_slug (slug),
            KEY idx_events_date (date_start),
            KEY idx_events_status (status)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        $db->exec("CREATE TABLE IF NOT EXISTS works (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            title VARCHAR(255) NOT NULL,
            slug VARCHAR(255) NOT NULL,
            description TEXT NOT NULL,
            markdown TEXT NOT NULL,
            cover VARCHAR(500) NOT NULL DEFAULT '',
            image VARCHAR(500) NOT NULL DEFAULT '',
            category VARCHAR(100) NOT NULL DEFAULT '',
            author VARCHAR(100) NOT NULL DEFAULT '',
            gallery_images TEXT NOT NULL,
            download_links TEXT NOT NULL,
            is_featured TINYINT NOT NULL DEFAULT 0,
            sort_order INT NOT NULL DEFAULT 0,
            status VARCHAR(16) NOT NULL DEFAULT 'published',
            created_at INT NOT NULL,
            updated_at INT NOT NULL,
            PRIMARY KEY (id),
            UNIQUE KEY idx_works_slug (slug),
            KEY idx_works_status (status),
            KEY idx_works_sort (sort_order)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        $db->exec("CREATE TABLE IF NOT EXISTS donations (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            donor_name VARCHAR(100) NOT NULL,
            amount_fen INT NOT NULL DEFAULT 0,
            month VARCHAR(7) NOT NULL,
            created_at INT NOT NULL,
            updated_at INT NOT NULL,
            PRIMARY KEY (id),
            KEY idx_donations_month (month)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        $db->exec("CREATE TABLE IF NOT EXISTS parkour_maps (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            source_file VARCHAR(255) NOT NULL,
            source_course_id INT NOT NULL,
            source_name VARCHAR(15) NOT NULL,
            display_name VARCHAR(100) NOT NULL,
            close_at INT NULL,
            status VARCHAR(16) NOT NULL DEFAULT 'published',
            created_at INT NOT NULL,
            updated_at INT NOT NULL,
            PRIMARY KEY (id),
            UNIQUE KEY idx_parkour_maps_source (source_file, source_course_id),
            KEY idx_parkour_maps_status (status)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        $db->exec("CREATE TABLE IF NOT EXISTS parkour_records (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            map_id INT UNSIGNED NOT NULL,
            player_uuid CHAR(36) NOT NULL,
            time_ms BIGINT NOT NULL,
            deaths INT NOT NULL,
            achieved_at INT NOT NULL,
            source_time_id INT NULL,
            created_at INT NOT NULL,
            PRIMARY KEY (id),
            KEY idx_parkour_records_map (map_id),
            KEY idx_parkour_records_player (player_uuid),
            KEY idx_parkour_records_time (time_ms),
            FOREIGN KEY (map_id) REFERENCES parkour_maps(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        $db->exec("CREATE TABLE IF NOT EXISTS parkour_player_cache (
            uuid CHAR(36) NOT NULL,
            player_name VARCHAR(100) NOT NULL,
            avatar_url VARCHAR(500) NOT NULL DEFAULT '',
            fetched_at INT NOT NULL,
            expires_at INT NOT NULL,
            PRIMARY KEY (uuid)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        $db->exec("CREATE TABLE IF NOT EXISTS parkour_import_uploads (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            token CHAR(32) NOT NULL,
            original_name VARCHAR(255) NOT NULL,
            file_path VARCHAR(500) NOT NULL,
            created_at INT NOT NULL,
            PRIMARY KEY (id),
            UNIQUE KEY idx_parkour_imports_token (token)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        return;

    }

    // SQLite
    $db->exec("CREATE TABLE news (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        title         TEXT NOT NULL,
        slug          TEXT NOT NULL UNIQUE,
        excerpt       TEXT NOT NULL DEFAULT '',
        content       TEXT NOT NULL DEFAULT '',
        cover         TEXT NOT NULL DEFAULT '',
        cover_caption TEXT NOT NULL DEFAULT '',
        author        TEXT NOT NULL DEFAULT '',
        tags          TEXT NOT NULL DEFAULT '[]',
        date          TEXT NOT NULL,
        status        TEXT NOT NULL DEFAULT 'draft',
        is_pinned     INTEGER NOT NULL DEFAULT 0,
        view_count    INTEGER NOT NULL DEFAULT 0,
        created_at    INTEGER NOT NULL,
        updated_at    INTEGER NOT NULL
    )");
    $db->exec("CREATE INDEX idx_news_date    ON news(date DESC)");
    $db->exec("CREATE INDEX idx_news_slug    ON news(slug)");
    $db->exec("CREATE INDEX idx_news_status  ON news(status)");
    $db->exec("CREATE INDEX idx_news_pinned  ON news(is_pinned DESC)");

    $db->exec("CREATE TABLE events (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        title       TEXT NOT NULL,
        slug        TEXT NOT NULL UNIQUE,
        excerpt     TEXT NOT NULL DEFAULT '',
        content     TEXT NOT NULL DEFAULT '',
        cover       TEXT NOT NULL DEFAULT '',
        date_label  TEXT NOT NULL DEFAULT '',
        date_start  TEXT NOT NULL DEFAULT '',
        date_end    TEXT NOT NULL DEFAULT '',
        status      TEXT NOT NULL DEFAULT 'upcoming',
        link        TEXT NOT NULL DEFAULT '',
        is_featured INTEGER NOT NULL DEFAULT 0,
        sort_order  INTEGER NOT NULL DEFAULT 0,
        created_at  INTEGER NOT NULL,
        updated_at  INTEGER NOT NULL
    )");
    $db->exec("CREATE INDEX idx_events_date   ON events(date_start DESC)");
    $db->exec("CREATE INDEX idx_events_slug   ON events(slug)");
    $db->exec("CREATE INDEX idx_events_status ON events(status)");

    $db->exec("CREATE TABLE works (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        title           TEXT NOT NULL,
        slug            TEXT NOT NULL UNIQUE,
        description     TEXT NOT NULL DEFAULT '',
        markdown        TEXT NOT NULL DEFAULT '',
        cover           TEXT NOT NULL DEFAULT '',
        image           TEXT NOT NULL DEFAULT '',
        category        TEXT NOT NULL DEFAULT '',
        author          TEXT NOT NULL DEFAULT '',
        gallery_images  TEXT NOT NULL DEFAULT '[]',
        download_links  TEXT NOT NULL DEFAULT '[]',
        is_featured     INTEGER NOT NULL DEFAULT 0,
        sort_order      INTEGER NOT NULL DEFAULT 0,
        status          TEXT NOT NULL DEFAULT 'published',
        created_at      INTEGER NOT NULL,
        updated_at      INTEGER NOT NULL
    )");
    $db->exec("CREATE INDEX idx_works_slug   ON works(slug)");
    $db->exec("CREATE INDEX idx_works_status ON works(status)");
    $db->exec("CREATE INDEX idx_works_sort   ON works(sort_order)");

    $db->exec("CREATE TABLE docs (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        category    TEXT NOT NULL DEFAULT '',
        title       TEXT NOT NULL,
        slug        TEXT NOT NULL UNIQUE,
        content     TEXT NOT NULL DEFAULT '',
        sort_order  INTEGER NOT NULL DEFAULT 0,
        status      TEXT NOT NULL DEFAULT 'published',
        required_tags_json TEXT NOT NULL DEFAULT '[]',
        created_at  INTEGER NOT NULL,
        updated_at  INTEGER NOT NULL
    )");
    $db->exec("CREATE INDEX idx_docs_slug   ON docs(slug)");
    $db->exec("CREATE INDEX idx_docs_cat    ON docs(category)");
    $db->exec("CREATE INDEX idx_docs_status ON docs(status)");
    $db->exec("CREATE INDEX idx_docs_sort   ON docs(sort_order)");

    $db->exec("CREATE TABLE donations (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        donor_name   TEXT NOT NULL,
        amount_fen   INTEGER NOT NULL DEFAULT 0,
        month        TEXT NOT NULL,
        created_at   INTEGER NOT NULL,
        updated_at   INTEGER NOT NULL
    )");
    $db->exec("CREATE INDEX idx_donations_month ON donations(month)");

    $db->exec("CREATE TABLE parkour_maps (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        source_file    TEXT NOT NULL,
        source_course_id INTEGER NOT NULL,
        source_name    TEXT NOT NULL,
        display_name   TEXT NOT NULL,
        close_at       INTEGER,
        status         TEXT NOT NULL DEFAULT 'published',
        created_at     INTEGER NOT NULL,
        updated_at     INTEGER NOT NULL
    )");
    $db->exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_parkour_maps_source ON parkour_maps(source_file, source_course_id)");
    $db->exec("CREATE INDEX IF NOT EXISTS idx_parkour_maps_status ON parkour_maps(status)");

    $db->exec("CREATE TABLE parkour_records (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        map_id         INTEGER NOT NULL,
        player_uuid    TEXT NOT NULL,
        time_ms        INTEGER NOT NULL,
        deaths         INTEGER NOT NULL,
        achieved_at    INTEGER NOT NULL,
        source_time_id INTEGER,
        created_at     INTEGER NOT NULL,
        FOREIGN KEY (map_id) REFERENCES parkour_maps(id) ON DELETE CASCADE
    )");
    $db->exec("CREATE INDEX IF NOT EXISTS idx_parkour_records_map ON parkour_records(map_id)");
    $db->exec("CREATE INDEX IF NOT EXISTS idx_parkour_records_player ON parkour_records(player_uuid)");
    $db->exec("CREATE INDEX IF NOT EXISTS idx_parkour_records_time ON parkour_records(time_ms)");
    $db->exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_parkour_records_source ON parkour_records(map_id, source_time_id)");

    $db->exec("CREATE TABLE parkour_player_cache (
        uuid        TEXT PRIMARY KEY,
        player_name TEXT NOT NULL,
        avatar_url  TEXT NOT NULL DEFAULT '',
        fetched_at  INTEGER NOT NULL,
        expires_at  INTEGER NOT NULL
    )");

    $db->exec("CREATE TABLE parkour_import_uploads (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        token         TEXT NOT NULL UNIQUE,
        original_name TEXT NOT NULL,
        file_path     TEXT NOT NULL,
        created_at    INTEGER NOT NULL
    )");
}

function migrateSiteTables($db, $driver) {
    // ZIP 本体由 Web 服务器分发，只在数据库保存已发布文件的元数据。
    $db->exec("CREATE TABLE IF NOT EXISTS archives (
        id CHAR(32) PRIMARY KEY,
        name VARCHAR(190) NOT NULL,
        size BIGINT NOT NULL,
        sha1 CHAR(40) NOT NULL,
        user_id BIGINT NOT NULL,
        created_at BIGINT NOT NULL
    )" . ($driver === 'mysql' ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4' : ''));

    // 迁移：新增用户账号相关表（users / user_sessions / oauth_states）
    createUserTables($db, $driver);
    // 迁移：新增首页数据/发展历程表
    createHomepageTables($db, $driver);

    // 迁移：users 表新增 role / perms_json 列（后台角色与权限节点）
    try {
        $test = $db->query("SELECT role FROM users LIMIT 0");
    } catch (PDOException $e) {
        if ($driver === 'mysql') {
            $db->exec("ALTER TABLE users ADD COLUMN role VARCHAR(16) NOT NULL DEFAULT 'user'");
        } else {
            $db->exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'");
        }
    }
    try {
        $test = $db->query("SELECT perms_json FROM users LIMIT 0");
    } catch (PDOException $e) {
        if ($driver === 'mysql') {
            $db->exec("ALTER TABLE users ADD COLUMN perms_json VARCHAR(500) NOT NULL DEFAULT '[]'");
        } else {
            $db->exec("ALTER TABLE users ADD COLUMN perms_json TEXT NOT NULL DEFAULT '[]'");
        }
    }
    // 迁移：users 表新增 tags_json 列（超级管理员为用户设置的标签）
    try {
        $test = $db->query("SELECT tags_json FROM users LIMIT 0");
    } catch (PDOException $e) {
        if ($driver === 'mysql') {
            $db->exec("ALTER TABLE users ADD COLUMN tags_json VARCHAR(500) NOT NULL DEFAULT '[]'");
        } else {
            $db->exec("ALTER TABLE users ADD COLUMN tags_json TEXT NOT NULL DEFAULT '[]'");
        }
    }

    // 迁移：新增 works 表
    if ($driver === 'mysql') {
        $db->exec("CREATE TABLE IF NOT EXISTS works (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            title VARCHAR(255) NOT NULL,
            slug VARCHAR(255) NOT NULL,
            description TEXT NOT NULL,
            markdown TEXT NOT NULL,
            cover VARCHAR(500) NOT NULL DEFAULT '',
            image VARCHAR(500) NOT NULL DEFAULT '',
            category VARCHAR(100) NOT NULL DEFAULT '',
            author VARCHAR(100) NOT NULL DEFAULT '',
            gallery_images TEXT NOT NULL,
            download_links TEXT NOT NULL,
            is_featured TINYINT NOT NULL DEFAULT 0,
            sort_order INT NOT NULL DEFAULT 0,
            status VARCHAR(16) NOT NULL DEFAULT 'published',
            created_at INT NOT NULL,
            updated_at INT NOT NULL,
            PRIMARY KEY (id),
            UNIQUE KEY idx_works_slug (slug),
            KEY idx_works_status (status),
            KEY idx_works_sort (sort_order)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    } else {
        try {
            $db->exec("CREATE TABLE works (
                id              INTEGER PRIMARY KEY AUTOINCREMENT,
                title           TEXT NOT NULL,
                slug            TEXT NOT NULL UNIQUE,
                description     TEXT NOT NULL DEFAULT '',
                markdown        TEXT NOT NULL DEFAULT '',
                cover           TEXT NOT NULL DEFAULT '',
                image           TEXT NOT NULL DEFAULT '',
                category        TEXT NOT NULL DEFAULT '',
                author          TEXT NOT NULL DEFAULT '',
                gallery_images  TEXT NOT NULL DEFAULT '[]',
                download_links  TEXT NOT NULL DEFAULT '[]',
                is_featured     INTEGER NOT NULL DEFAULT 0,
                sort_order      INTEGER NOT NULL DEFAULT 0,
                status          TEXT NOT NULL DEFAULT 'published',
                created_at      INTEGER NOT NULL,
                updated_at      INTEGER NOT NULL
            )");
            $db->exec("CREATE INDEX IF NOT EXISTS idx_works_slug   ON works(slug)");
            $db->exec("CREATE INDEX IF NOT EXISTS idx_works_status ON works(status)");
            $db->exec("CREATE INDEX IF NOT EXISTS idx_works_sort   ON works(sort_order)");
        } catch (PDOException $e) {
            if (strpos($e->getMessage(), 'already exists') === false) {
                throw $e;
            }
        }
    }

    // 迁移：works 表新增 category 列
    try {
        $test = $db->query("SELECT category FROM works LIMIT 0");
    } catch (PDOException $e) {
        if ($driver === 'mysql') {
            $db->exec("ALTER TABLE works ADD COLUMN category VARCHAR(100) NOT NULL DEFAULT ''");
        } else {
            $db->exec("ALTER TABLE works ADD COLUMN category TEXT NOT NULL DEFAULT ''");
        }
    }

    // 迁移：works 表新增 author 列
    try {
        $test = $db->query("SELECT author FROM works LIMIT 0");
    } catch (PDOException $e) {
        if ($driver === 'mysql') {
            $db->exec("ALTER TABLE works ADD COLUMN author VARCHAR(100) NOT NULL DEFAULT ''");
        } else {
            $db->exec("ALTER TABLE works ADD COLUMN author TEXT NOT NULL DEFAULT ''");
        }
    }

    // 迁移：works 表新增 gallery_images 列（JSON 数组）
    try {
        $test = $db->query("SELECT gallery_images FROM works LIMIT 0");
    } catch (PDOException $e) {
        if ($driver === 'mysql') {
            // MySQL: TEXT 列不能有 DEFAULT，应用层保证写入 '[]'
            $db->exec("ALTER TABLE works ADD COLUMN gallery_images TEXT NOT NULL");
        } else {
            $db->exec("ALTER TABLE works ADD COLUMN gallery_images TEXT NOT NULL DEFAULT '[]'");
        }
    }

    // 迁移：works 表新增 download_links 列（JSON 数组）
    try {
        $test = $db->query("SELECT download_links FROM works LIMIT 0");
    } catch (PDOException $e) {
        if ($driver === 'mysql') {
            $db->exec("ALTER TABLE works ADD COLUMN download_links TEXT NOT NULL");
        } else {
            $db->exec("ALTER TABLE works ADD COLUMN download_links TEXT NOT NULL DEFAULT '[]'");
        }
    }

    // 迁移：works 表新增 markdown 列（详细描述 Markdown）
    try {
        $test = $db->query("SELECT markdown FROM works LIMIT 0");
    } catch (PDOException $e) {
        if ($driver === 'mysql') {
            $db->exec("ALTER TABLE works ADD COLUMN markdown TEXT NOT NULL");
        } else {
            $db->exec("ALTER TABLE works ADD COLUMN markdown TEXT NOT NULL DEFAULT ''");
        }
    }

    // 迁移：新增 servers 表
    if ($driver === 'mysql') {
        $db->exec("CREATE TABLE IF NOT EXISTS servers (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            name VARCHAR(100) NOT NULL,
            address VARCHAR(255) NOT NULL,
            port INT NOT NULL DEFAULT 0,
            note VARCHAR(255) NOT NULL DEFAULT '',
            is_featured TINYINT NOT NULL DEFAULT 0,
            hide_address TINYINT NOT NULL DEFAULT 0,
            sort_order INT NOT NULL DEFAULT 0,
            created_at INT NOT NULL,
            updated_at INT NOT NULL,
            PRIMARY KEY (id),
            KEY idx_servers_sort (sort_order)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    } else {
        // SQLite — 使用 try/catch 兼容 "table already exists" 错误
        try {
            $db->exec("CREATE TABLE servers (
                id            INTEGER PRIMARY KEY AUTOINCREMENT,
                name          TEXT NOT NULL,
                address       TEXT NOT NULL,
                port          INTEGER NOT NULL DEFAULT 0,
                note          TEXT NOT NULL DEFAULT '',
                is_featured   INTEGER NOT NULL DEFAULT 0,
                hide_address  INTEGER NOT NULL DEFAULT 0,
                sort_order    INTEGER NOT NULL DEFAULT 0,
                created_at    INTEGER NOT NULL,
                updated_at    INTEGER NOT NULL
            )");
            $db->exec("CREATE INDEX IF NOT EXISTS idx_servers_sort ON servers(sort_order)");
        } catch (PDOException $e) {
            // 表已存在则忽略
            if (strpos($e->getMessage(), 'already exists') === false) {
                throw $e;
            }
        }
    }

    // 迁移：servers 表新增 port 列（已有表兼容）
    try {
        $test = $db->query("SELECT port FROM servers LIMIT 0");
    } catch (PDOException $e) {
        if ($driver === 'mysql') {
            $db->exec("ALTER TABLE servers ADD COLUMN port INT NOT NULL DEFAULT 0");
        } else {
            $db->exec("ALTER TABLE servers ADD COLUMN port INTEGER NOT NULL DEFAULT 0");
        }
    }

    // 迁移：news 表新增 is_pinned 列（置顶标记）
    try {
        $test = $db->query("SELECT is_pinned FROM news LIMIT 0");
    } catch (PDOException $e) {
        if ($driver === 'mysql') {
            $db->exec("ALTER TABLE news ADD COLUMN is_pinned TINYINT NOT NULL DEFAULT 0");
        } else {
            $db->exec("ALTER TABLE news ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0");
        }
    }

    // 迁移：servers 表新增 edition 列（已有表兼容）
    try {
        $test = $db->query("SELECT edition FROM servers LIMIT 0");
    } catch (PDOException $e) {
        if ($driver === 'mysql') {
            $db->exec("ALTER TABLE servers ADD COLUMN edition VARCHAR(10) NOT NULL DEFAULT 'java'");
        } else {
            $db->exec("ALTER TABLE servers ADD COLUMN edition TEXT NOT NULL DEFAULT 'java'");
        }
    }

    // 迁移：servers 表新增 hide_address 列（隐藏 IP / 对外加密查询地址）
    try {
        $test = $db->query("SELECT hide_address FROM servers LIMIT 0");
    } catch (PDOException $e) {
        if ($driver === 'mysql') {
            $db->exec("ALTER TABLE servers ADD COLUMN hide_address TINYINT NOT NULL DEFAULT 0");
        } else {
            $db->exec("ALTER TABLE servers ADD COLUMN hide_address INTEGER NOT NULL DEFAULT 0");
        }
    }

    // 迁移：news 表新增 view_count 列（浏览量）
    try {
        $test = $db->query("SELECT view_count FROM news LIMIT 0");
    } catch (PDOException $e) {
        if ($driver === 'mysql') {
            $db->exec("ALTER TABLE news ADD COLUMN view_count INT UNSIGNED NOT NULL DEFAULT 0");
        } else {
            $db->exec("ALTER TABLE news ADD COLUMN view_count INTEGER NOT NULL DEFAULT 0");
        }
    }

    // 迁移：新增 pcl_cards / pcl_vars 表（PCL2 主页卡片设计器）
    if ($driver === 'mysql') {
        $db->exec("CREATE TABLE IF NOT EXISTS pcl_cards (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            name VARCHAR(100) NOT NULL,
            kind VARCHAR(16) NOT NULL DEFAULT 'server',
            title VARCHAR(255) NOT NULL DEFAULT '',
            title_font_size INT NOT NULL DEFAULT 0,
            bare TINYINT NOT NULL DEFAULT 0,
            merge_servers TINYINT NOT NULL DEFAULT 0,
            buttons_align VARCHAR(8) NOT NULL DEFAULT 'left',
            rows_json TEXT NOT NULL,
            buttons_json TEXT NOT NULL,
            enabled TINYINT NOT NULL DEFAULT 1,
            sort_order INT NOT NULL DEFAULT 0,
            created_at INT NOT NULL,
            updated_at INT NOT NULL,
            PRIMARY KEY (id),
            KEY idx_pcl_cards_sort (sort_order)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        $db->exec("CREATE TABLE IF NOT EXISTS pcl_vars (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            var_key VARCHAR(64) NOT NULL,
            var_label VARCHAR(100) NOT NULL DEFAULT '',
            var_value VARCHAR(500) NOT NULL DEFAULT '',
            sort_order INT NOT NULL DEFAULT 0,
            created_at INT NOT NULL,
            updated_at INT NOT NULL,
            PRIMARY KEY (id),
            UNIQUE KEY idx_pcl_vars_key (var_key),
            KEY idx_pcl_vars_sort (sort_order)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    } else {
        try {
            $db->exec("CREATE TABLE pcl_cards (
                id              INTEGER PRIMARY KEY AUTOINCREMENT,
                name            TEXT NOT NULL,
                kind            TEXT NOT NULL DEFAULT 'server',
                title           TEXT NOT NULL DEFAULT '',
                title_font_size INTEGER NOT NULL DEFAULT 0,
                bare            INTEGER NOT NULL DEFAULT 0,
                merge_servers   INTEGER NOT NULL DEFAULT 0,
                buttons_align   TEXT NOT NULL DEFAULT 'left',
                rows_json       TEXT NOT NULL DEFAULT '[]',
                buttons_json    TEXT NOT NULL DEFAULT '[]',
                enabled         INTEGER NOT NULL DEFAULT 1,
                sort_order      INTEGER NOT NULL DEFAULT 0,
                created_at      INTEGER NOT NULL,
                updated_at      INTEGER NOT NULL
            )");
            $db->exec("CREATE INDEX IF NOT EXISTS idx_pcl_cards_sort ON pcl_cards(sort_order)");
        } catch (PDOException $e) {
            if (strpos($e->getMessage(), 'already exists') === false) {
                throw $e;
            }
        }
        try {
            $db->exec("CREATE TABLE pcl_vars (
                id         INTEGER PRIMARY KEY AUTOINCREMENT,
                var_key    TEXT NOT NULL UNIQUE,
                var_label  TEXT NOT NULL DEFAULT '',
                var_value  TEXT NOT NULL DEFAULT '',
                sort_order INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            )");
            $db->exec("CREATE INDEX IF NOT EXISTS idx_pcl_vars_sort ON pcl_vars(sort_order)");
        } catch (PDOException $e) {
            if (strpos($e->getMessage(), 'already exists') === false) {
                throw $e;
            }
        }
    }

    // 迁移：pcl_cards 新增 title_font_size 列（卡片标题字号，0=默认 13）
    try {
        $test = $db->query("SELECT title_font_size FROM pcl_cards LIMIT 0");
    } catch (PDOException $e) {
        if ($driver === 'mysql') {
            $db->exec("ALTER TABLE pcl_cards ADD COLUMN title_font_size INT NOT NULL DEFAULT 0");
        } else {
            $db->exec("ALTER TABLE pcl_cards ADD COLUMN title_font_size INTEGER NOT NULL DEFAULT 0");
        }
    }

    // 迁移：pcl_cards 新增 bare 列（无外壳卡，1=不渲染 MyCard 外壳，行直接作顶层元素）
    try {
        $test = $db->query("SELECT bare FROM pcl_cards LIMIT 0");
    } catch (PDOException $e) {
        if ($driver === 'mysql') {
            $db->exec("ALTER TABLE pcl_cards ADD COLUMN bare TINYINT NOT NULL DEFAULT 0");
        } else {
            $db->exec("ALTER TABLE pcl_cards ADD COLUMN bare INTEGER NOT NULL DEFAULT 0");
        }
    }

    // 迁移：pcl_cards 新增 merge_servers 列（server 卡合并模式，1=全部服务器拼进一张卡）
    try {
        $test = $db->query("SELECT merge_servers FROM pcl_cards LIMIT 0");
    } catch (PDOException $e) {
        if ($driver === 'mysql') {
            $db->exec("ALTER TABLE pcl_cards ADD COLUMN merge_servers TINYINT NOT NULL DEFAULT 0");
        } else {
            $db->exec("ALTER TABLE pcl_cards ADD COLUMN merge_servers INTEGER NOT NULL DEFAULT 0");
        }
    }

    // 迁移：pcl_cards 新增 buttons_align 列（按钮区对齐 left/center/right；MySQL TEXT 不能带 DEFAULT，用 VARCHAR）
    try {
        $test = $db->query("SELECT buttons_align FROM pcl_cards LIMIT 0");
    } catch (PDOException $e) {
        if ($driver === 'mysql') {
            $db->exec("ALTER TABLE pcl_cards ADD COLUMN buttons_align VARCHAR(8) NOT NULL DEFAULT 'left'");
        } else {
            $db->exec("ALTER TABLE pcl_cards ADD COLUMN buttons_align TEXT NOT NULL DEFAULT 'left'");
        }
    }

    // 迁移：新增 docs 表
    if ($driver === 'mysql') {
        $db->exec("CREATE TABLE IF NOT EXISTS docs (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            category VARCHAR(100) NOT NULL DEFAULT '',
            title VARCHAR(255) NOT NULL,
            slug VARCHAR(255) NOT NULL,
            content MEDIUMTEXT NOT NULL,
            sort_order INT NOT NULL DEFAULT 0,
            status VARCHAR(16) NOT NULL DEFAULT 'published',
            required_tags_json VARCHAR(500) NOT NULL DEFAULT '[]',
            created_at INT NOT NULL,
            updated_at INT NOT NULL,
            PRIMARY KEY (id),
            UNIQUE KEY idx_docs_slug (slug),
            KEY idx_docs_cat (category),
            KEY idx_docs_status (status),
            KEY idx_docs_sort (sort_order)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    } else {
        try {
            $db->exec("CREATE TABLE docs (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                category    TEXT NOT NULL DEFAULT '',
                title       TEXT NOT NULL,
                slug        TEXT NOT NULL UNIQUE,
                content     TEXT NOT NULL DEFAULT '',
                sort_order  INTEGER NOT NULL DEFAULT 0,
                status      TEXT NOT NULL DEFAULT 'published',
                required_tags_json TEXT NOT NULL DEFAULT '[]',
                created_at  INTEGER NOT NULL,
                updated_at  INTEGER NOT NULL
            )");
            $db->exec("CREATE INDEX IF NOT EXISTS idx_docs_slug   ON docs(slug)");
            $db->exec("CREATE INDEX IF NOT EXISTS idx_docs_cat    ON docs(category)");
            $db->exec("CREATE INDEX IF NOT EXISTS idx_docs_status ON docs(status)");
            $db->exec("CREATE INDEX IF NOT EXISTS idx_docs_sort   ON docs(sort_order)");
        } catch (PDOException $e) {
            if (strpos($e->getMessage(), 'already exists') === false) {
                throw $e;
            }
        }
    }

    // 迁移：docs 表新增 required_tags_json 列（按成员标签定向开放的内部文档）
    try {
        $test = $db->query("SELECT required_tags_json FROM docs LIMIT 0");
    } catch (PDOException $e) {
        if ($driver === 'mysql') {
            $db->exec("ALTER TABLE docs ADD COLUMN required_tags_json VARCHAR(500) NOT NULL DEFAULT '[]'");
        } else {
            $db->exec("ALTER TABLE docs ADD COLUMN required_tags_json TEXT NOT NULL DEFAULT '[]'");
        }
    }

    // 迁移：新增 donations 表（捐赠记录，金额存整数分）
    if ($driver === 'mysql') {
        $db->exec("CREATE TABLE IF NOT EXISTS donations (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            donor_name VARCHAR(100) NOT NULL,
            amount_fen INT NOT NULL DEFAULT 0,
            month VARCHAR(7) NOT NULL,
            created_at INT NOT NULL,
            updated_at INT NOT NULL,
            PRIMARY KEY (id),
            KEY idx_donations_month (month)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    } else {
        try {
            $db->exec("CREATE TABLE donations (
                id           INTEGER PRIMARY KEY AUTOINCREMENT,
                donor_name   TEXT NOT NULL,
                amount_fen   INTEGER NOT NULL DEFAULT 0,
                month        TEXT NOT NULL,
                created_at   INTEGER NOT NULL,
                updated_at   INTEGER NOT NULL
            )");
            $db->exec("CREATE INDEX IF NOT EXISTS idx_donations_month ON donations(month)");
        } catch (PDOException $e) {
            if (strpos($e->getMessage(), 'already exists') === false) {
                throw $e;
            }
        }
    }

    // 迁移：新增跑酷排行榜相关表
    if ($driver === 'mysql') {
        $db->exec("CREATE TABLE IF NOT EXISTS parkour_maps (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            source_file VARCHAR(255) NOT NULL,
            source_course_id INT NOT NULL,
            source_name VARCHAR(15) NOT NULL,
            display_name VARCHAR(100) NOT NULL,
            close_at INT NULL,
            status VARCHAR(16) NOT NULL DEFAULT 'published',
            created_at INT NOT NULL,
            updated_at INT NOT NULL,
            PRIMARY KEY (id),
            UNIQUE KEY idx_parkour_maps_source (source_file, source_course_id),
            KEY idx_parkour_maps_status (status)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        $db->exec("CREATE TABLE IF NOT EXISTS parkour_records (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            map_id INT UNSIGNED NOT NULL,
            player_uuid CHAR(36) NOT NULL,
            time_ms BIGINT NOT NULL,
            deaths INT NOT NULL,
            achieved_at INT NOT NULL,
            source_time_id INT NULL,
            created_at INT NOT NULL,
            PRIMARY KEY (id),
            KEY idx_parkour_records_map (map_id),
            KEY idx_parkour_records_player (player_uuid),
            KEY idx_parkour_records_time (time_ms),
            FOREIGN KEY (map_id) REFERENCES parkour_maps(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        $db->exec("CREATE TABLE IF NOT EXISTS parkour_player_cache (
            uuid CHAR(36) NOT NULL,
            player_name VARCHAR(100) NOT NULL,
            avatar_url VARCHAR(500) NOT NULL DEFAULT '',
            fetched_at INT NOT NULL,
            expires_at INT NOT NULL,
            PRIMARY KEY (uuid)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        $db->exec("CREATE TABLE IF NOT EXISTS parkour_import_uploads (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            token CHAR(32) NOT NULL,
            original_name VARCHAR(255) NOT NULL,
            file_path VARCHAR(500) NOT NULL,
            created_at INT NOT NULL,
            PRIMARY KEY (id),
            UNIQUE KEY idx_parkour_imports_token (token)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    } else {
        $db->exec("CREATE TABLE IF NOT EXISTS parkour_maps (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            source_file TEXT NOT NULL,
            source_course_id INTEGER NOT NULL,
            source_name TEXT NOT NULL,
            display_name TEXT NOT NULL,
            close_at INTEGER,
            status TEXT NOT NULL DEFAULT 'published',
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        )");
        $db->exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_parkour_maps_source ON parkour_maps(source_file, source_course_id)");
        $db->exec("CREATE INDEX IF NOT EXISTS idx_parkour_maps_status ON parkour_maps(status)");
        $db->exec("CREATE TABLE IF NOT EXISTS parkour_records (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            map_id INTEGER NOT NULL,
            player_uuid TEXT NOT NULL,
            time_ms INTEGER NOT NULL,
            deaths INTEGER NOT NULL,
            achieved_at INTEGER NOT NULL,
            source_time_id INTEGER,
            created_at INTEGER NOT NULL,
            FOREIGN KEY (map_id) REFERENCES parkour_maps(id) ON DELETE CASCADE
        )");
        $db->exec("CREATE INDEX IF NOT EXISTS idx_parkour_records_map ON parkour_records(map_id)");
        $db->exec("CREATE INDEX IF NOT EXISTS idx_parkour_records_player ON parkour_records(player_uuid)");
        $db->exec("CREATE INDEX IF NOT EXISTS idx_parkour_records_time ON parkour_records(time_ms)");
        $db->exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_parkour_records_source ON parkour_records(map_id, source_time_id)");
        $db->exec("CREATE TABLE IF NOT EXISTS parkour_player_cache (
            uuid TEXT PRIMARY KEY,
            player_name TEXT NOT NULL,
            avatar_url TEXT NOT NULL DEFAULT '',
            fetched_at INTEGER NOT NULL,
            expires_at INTEGER NOT NULL
        )");
        $db->exec("CREATE TABLE IF NOT EXISTS parkour_import_uploads (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            token TEXT NOT NULL UNIQUE,
            original_name TEXT NOT NULL,
            file_path TEXT NOT NULL,
            created_at INTEGER NOT NULL
        )");
    }

    return;
}

// ---- wall.db 建表（保持兼容） ----

function createWallTables($db, $driver) {
    if ($driver === 'mysql') {
        $db->exec("CREATE TABLE IF NOT EXISTS messages (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            name VARCHAR(20) NOT NULL,
            content VARCHAR(500) NOT NULL,
            ip VARCHAR(45) NOT NULL,
            status VARCHAR(16) NOT NULL DEFAULT 'approved',
            review_reason VARCHAR(255) NULL,
            created_at INT NOT NULL,
            PRIMARY KEY (id),
            KEY idx_created_at (created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        return;
    }

    $db->exec("CREATE TABLE messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        content TEXT NOT NULL,
        ip TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'approved',
        review_reason TEXT NULL,
        created_at INTEGER NOT NULL
    )");
    $db->exec("CREATE INDEX idx_created_at ON messages(created_at DESC)");
}

function migrateWallTables($db, $driver) {
    if ($driver === 'mysql') {
        $hasColumn = function ($column) use ($db) {
            $stmt = $db->prepare(
                "SELECT COUNT(*) FROM information_schema.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'messages' AND COLUMN_NAME = ?"
            );
            $stmt->execute([$column]);
            return (int)$stmt->fetchColumn() > 0;
        };
        if (!$hasColumn('status')) {
            $db->exec("ALTER TABLE messages ADD COLUMN status VARCHAR(16) NOT NULL DEFAULT 'approved'");
        }
        if (!$hasColumn('review_reason')) {
            $db->exec("ALTER TABLE messages ADD COLUMN review_reason VARCHAR(255) NULL");
        }
        return;
    }

    // SQLite：逐列判断，新增列时不能提前 return，否则后加的列永远补不上
    $existing = [];
    foreach ($db->query('PRAGMA table_info(messages)')->fetchAll(PDO::FETCH_ASSOC) as $col) {
        $existing[$col['name']] = true;
    }
    if (!isset($existing['status'])) {
        $db->exec("ALTER TABLE messages ADD COLUMN status TEXT NOT NULL DEFAULT 'approved'");
    }
    if (!isset($existing['review_reason'])) {
        $db->exec("ALTER TABLE messages ADD COLUMN review_reason TEXT NULL");
    }
}

// ---- 分页辅助 ----

// 管理列表按字面匹配关键词。列名只能来自各模块的固定列表。
// 每列使用独立占位符，兼容 MySQL 原生预处理与 SQLite。
function adminListSearch($query, array $columns, &$where, &$params) {
    $query = is_string($query) ? trim($query) : '';
    if ($query === '') return;

    $pattern = '%' . strtr($query, ['!' => '!!', '%' => '!%', '_' => '!_']) . '%';
    $matches = [];
    foreach ($columns as $index => $column) {
        $key = ':q' . $index;
        $matches[] = "$column LIKE $key ESCAPE '!'";
        $params[$key] = $pattern;
    }
    $where .= ($where === '' ? 'WHERE ' : ' AND ') . '(' . implode(' OR ', $matches) . ')';
}

function paginate($db, $countSql, $dataSql, $params = [], $page = 1, $limit = 20) {
    $page  = max(1, intval($page));
    $limit = min(100, max(1, intval($limit)));
    $offset = ($page - 1) * $limit;

    $totalStmt = $db->prepare($countSql);
    $totalStmt->execute($params);
    $total = (int) $totalStmt->fetchColumn();

    $stmt = $db->prepare($dataSql . " LIMIT :limit OFFSET :offset");
    foreach ($params as $k => $v) {
        $stmt->bindValue($k, $v);
    }
    $stmt->bindValue(':limit', $limit, PDO::PARAM_INT);
    $stmt->bindValue(':offset', $offset, PDO::PARAM_INT);
    $stmt->execute();
    $rows = $stmt->fetchAll();

    return [
        'data'  => $rows,
        'page'  => $page,
        'limit' => $limit,
        'total' => $total,
        'pages' => (int) ceil(($total ?: 1) / $limit),
    ];
}
