<?php
/**
 * works.php — UEMCraft 作品 API
 * ------------------------------
 * 公开接口：
 *   GET  ?action=list&category=xxx                    （已发布，按 sort_order + created_at）
 *   GET  ?action=detail&slug=xxx
 *   GET  ?action=categories                            （去重分类列表）
 *
 * 管理接口（需管理员会话，权限节点：works）：
 *   GET  ?action=admin_categories                         （含草稿的去重分类）
 *   GET  ?action=admin_list&summary=1&page=1&limit=20&status=all|published|draft&q=关键词
 *   GET  ?action=admin_detail&id=xxx
 *   POST ?action=create
 *   POST ?action=update
 *   POST ?action=delete
 */

require_once __DIR__ . '/common.php';

define('WORKS_STATUS_ALLOWED', ['published', 'draft']);

$action = $_GET['action'] ?? '';

try {
    $db = getSiteDb();

    // ---- 公开：已发布作品列表 ----
    if ($action === 'list') {
        $category = trim($_GET['category'] ?? '');
        $where = "WHERE status = 'published'";
        $params = [];
        if ($category !== '') {
            $where .= " AND category = :category";
            $params[':category'] = $category;
        }

        $stmt = $db->prepare("SELECT id, title, slug, description, cover, image, category, author, sort_order FROM works $where ORDER BY sort_order ASC, created_at DESC");
        $stmt->execute($params);
        $rows = $stmt->fetchAll();

        foreach ($rows as &$row) {
            $row['id'] = (int) $row['id'];
            $row['sort_order'] = (int) $row['sort_order'];
        }
        unset($row);

        json_response(['success' => true, 'data' => $rows]);
    }

    // ---- 公开：分类列表 ----
    if ($action === 'categories') {
        $stmt = $db->query("SELECT DISTINCT category FROM works WHERE status = 'published' AND category != '' ORDER BY category ASC");
        $rows = $stmt->fetchAll();
        $categories = array_map(function ($r) { return $r['category']; }, $rows);
        json_response(['success' => true, 'data' => $categories]);
    }

    // ---- 公开：作品详情（支持 ?id= 或 ?slug=） ----
    if ($action === 'detail') {
        $id   = intval($_GET['id'] ?? 0);
        $slug = trim($_GET['slug'] ?? '');

        if ($id <= 0 && $slug === '') {
            json_response(['success' => false, 'error' => '缺少 id 或 slug 参数'], 400);
        }

        if ($id > 0) {
            $stmt = $db->prepare("SELECT * FROM works WHERE id = ? AND status = 'published'");
            $stmt->execute([$id]);
        } else {
            $stmt = $db->prepare("SELECT * FROM works WHERE slug = ? AND status = 'published'");
            $stmt->execute([$slug]);
        }
        $row = $stmt->fetch();

        if (!$row) {
            json_response(['success' => false, 'error' => '作品不存在'], 404);
        }

        $row['id'] = (int) $row['id'];
        $row['sort_order'] = (int) $row['sort_order'];
        // 解析 JSON 字段
        $row['gallery_images'] = json_decode($row['gallery_images'] ?? '[]', true) ?: [];
        $row['download_links'] = json_decode($row['download_links'] ?? '[]', true) ?: [];

        json_response(['success' => true, 'data' => $row]);
    }

    // 分类建议包括草稿，不需要读取完整列表或正文。
    if ($action === 'admin_categories') {
        requireAdminNode($db, 'works');
        $stmt = $db->query("SELECT DISTINCT category FROM works WHERE category != '' ORDER BY category ASC");
        json_response(['success' => true, 'data' => $stmt->fetchAll(PDO::FETCH_COLUMN)]);
    }

    // ---- 管理：作品详情（用于编辑） ----
    if ($action === 'admin_detail') {
        requireAdminNode($db, 'works');

        $id = intval($_GET['id'] ?? 0);
        if ($id <= 0) {
            json_response(['success' => false, 'error' => '缺少 id 参数'], 400);
        }

        $stmt = $db->prepare("SELECT * FROM works WHERE id = ?");
        $stmt->execute([$id]);
        $row = $stmt->fetch();

        if (!$row) {
            json_response(['success' => false, 'error' => '作品不存在'], 404);
        }

        $row['id'] = (int) $row['id'];
        $row['sort_order'] = (int) $row['sort_order'];
        // 解析 JSON 字段
        $row['gallery_images'] = json_decode($row['gallery_images'] ?? '[]', true) ?: [];
        $row['download_links'] = json_decode($row['download_links'] ?? '[]', true) ?: [];

        json_response(['success' => true, 'data' => $row]);
    }

    // ---- 管理：作品列表（全部状态） ----
    if ($action === 'admin_list') {
        requireAdminNode($db, 'works');

        $page   = max(1, intval($_GET['page'] ?? 1));
        $limit  = min(100, max(1, intval($_GET['limit'] ?? 20)));
        $status = $_GET['status'] ?? 'all';

        $where  = '';
        $params = [];
        if (in_array($status, WORKS_STATUS_ALLOWED, true)) {
            $where = 'WHERE status = :status';
            $params[':status'] = $status;
        }
        adminListSearch($_GET['q'] ?? '', ['title', 'slug', 'author', 'category', 'description'], $where, $params);

        $totalStmt = $db->prepare("SELECT COUNT(*) FROM works $where");
        $totalStmt->execute($params);
        $total = (int) $totalStmt->fetchColumn();

        // 后台列表仅请求摘要。未指定 summary 的调用方继续收到完整记录。
        $columns = ($_GET['summary'] ?? '') === '1'
            ? 'id, title, slug, description, cover, image, category, author, sort_order, status, created_at, updated_at'
            : '*';
        $stmt = $db->prepare("SELECT $columns FROM works $where ORDER BY sort_order ASC, created_at DESC, id DESC LIMIT :limit OFFSET :offset");
        foreach ($params as $k => $v) {
            $stmt->bindValue($k, $v);
        }
        $stmt->bindValue(':limit', $limit, PDO::PARAM_INT);
        $stmt->bindValue(':offset', ($page - 1) * $limit, PDO::PARAM_INT);
        $stmt->execute();
        $rows = $stmt->fetchAll();

        foreach ($rows as &$row) {
            $row['id'] = (int) $row['id'];
            $row['sort_order'] = (int) $row['sort_order'];
            $row['created_at'] = (int) $row['created_at'];
            $row['updated_at'] = (int) $row['updated_at'];
        }
        unset($row);

        json_response([
            'success' => true,
            'data'    => $rows,
            'page'    => $page,
            'limit'   => $limit,
            'total'   => $total,
            'pages'   => (int) ceil($total / $limit),
        ]);
    }

    // ---- 管理：创建作品 ----
    if ($action === 'create') {
        requireAdminNode($db, 'works');
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            json_response(['success' => false, 'error' => '请使用 POST 请求'], 405);
        }

        $input = readInput();

        $title          = trim($input['title'] ?? '');
        $slug           = trim($input['slug'] ?? '');
        $description    = trim($input['description'] ?? '');
        $markdown       = trim($input['markdown'] ?? '');
        $cover          = trim($input['cover'] ?? '');
        $image          = trim($input['image'] ?? '');
        $category       = trim($input['category'] ?? '');
        $author         = trim($input['author'] ?? '');
        $gallery_images = json_encode($input['gallery_images'] ?? [], JSON_UNESCAPED_UNICODE);
        $download_links = json_encode($input['download_links'] ?? [], JSON_UNESCAPED_UNICODE);
        $sort_order     = intval($input['sort_order'] ?? 0);
        $status         = trim($input['status'] ?? 'published');

        // 校验
        if ($title === '') {
            json_response(['success' => false, 'error' => '标题不能为空'], 400);
        }
        if ($slug === '') {
            json_response(['success' => false, 'error' => 'slug 不能为空'], 400);
        }
        if (!preg_match('/^[a-z0-9][a-z0-9\-]*[a-z0-9]$/i', $slug)) {
            json_response(['success' => false, 'error' => 'slug 只能包含字母、数字和连字符'], 400);
        }
        if (!in_array($status, WORKS_STATUS_ALLOWED, true)) {
            $status = 'published';
        }

        // slug 唯一性
        $stmt = $db->prepare("SELECT COUNT(*) FROM works WHERE slug = ?");
        $stmt->execute([$slug]);
        if ((int) $stmt->fetchColumn() > 0) {
            json_response(['success' => false, 'error' => 'slug 已存在，请更换'], 400);
        }

        $ts = now();

        $stmt = $db->prepare("INSERT INTO works (title, slug, description, markdown, cover, image, category, author, gallery_images, download_links, sort_order, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
        $stmt->execute([$title, $slug, $description, $markdown, $cover, $image, $category, $author, $gallery_images, $download_links, $sort_order, $status, $ts, $ts]);

        json_response([
            'success' => true,
            'data' => [
                'id'     => (int) $db->lastInsertId(),
                'title'  => $title,
                'slug'   => $slug,
                'status' => $status,
            ],
        ]);
    }

    // ---- 管理：更新作品 ----
    if ($action === 'update') {
        requireAdminNode($db, 'works');
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            json_response(['success' => false, 'error' => '请使用 POST 请求'], 405);
        }

        $input = readInput();
        $id = requireId($input);

        $stmt = $db->prepare("SELECT * FROM works WHERE id = ?");
        $stmt->execute([$id]);
        $existing = $stmt->fetch();
        if (!$existing) {
            json_response(['success' => false, 'error' => '作品不存在'], 404);
        }

        // 部分更新
        $title       = array_key_exists('title', $input)       ? trim($input['title'])       : $existing['title'];
        $slug        = array_key_exists('slug', $input)        ? trim($input['slug'])        : $existing['slug'];
        $description = array_key_exists('description', $input) ? trim($input['description']) : $existing['description'];
        $markdown    = array_key_exists('markdown', $input)    ? trim($input['markdown'])    : ($existing['markdown'] ?? '');
        $cover       = array_key_exists('cover', $input)       ? trim($input['cover'])       : $existing['cover'];
        $image       = array_key_exists('image', $input)       ? trim($input['image'])       : $existing['image'];
        $category    = array_key_exists('category', $input)    ? trim($input['category'])    : $existing['category'];
        $author      = array_key_exists('author', $input)      ? trim($input['author'])      : ($existing['author'] ?? '');
        $gallery_images = array_key_exists('gallery_images', $input) ? json_encode($input['gallery_images'], JSON_UNESCAPED_UNICODE) : ($existing['gallery_images'] ?? '[]');
        $download_links = array_key_exists('download_links', $input) ? json_encode($input['download_links'], JSON_UNESCAPED_UNICODE) : ($existing['download_links'] ?? '[]');
        $sort_order  = array_key_exists('sort_order', $input)  ? intval($input['sort_order'])  : (int) $existing['sort_order'];
        $status      = array_key_exists('status', $input)      ? trim($input['status'])      : $existing['status'];

        // 校验
        if ($title === '') {
            json_response(['success' => false, 'error' => '标题不能为空'], 400);
        }
        if ($slug !== $existing['slug']) {
            if (!preg_match('/^[a-z0-9][a-z0-9\-]*[a-z0-9]$/i', $slug)) {
                json_response(['success' => false, 'error' => 'slug 只能包含字母、数字和连字符'], 400);
            }
            $stmt = $db->prepare("SELECT COUNT(*) FROM works WHERE slug = ? AND id != ?");
            $stmt->execute([$slug, $id]);
            if ((int) $stmt->fetchColumn() > 0) {
                json_response(['success' => false, 'error' => 'slug 已存在'], 400);
            }
        }
        if (!in_array($status, WORKS_STATUS_ALLOWED, true)) {
            $status = $existing['status'];
        }

        $stmt = $db->prepare("UPDATE works SET title=?, slug=?, description=?, markdown=?, cover=?, image=?, category=?, author=?, gallery_images=?, download_links=?, sort_order=?, status=?, updated_at=? WHERE id=?");
        $stmt->execute([$title, $slug, $description, $markdown, $cover, $image, $category, $author, $gallery_images, $download_links, $sort_order, $status, now(), $id]);

        json_response([
            'success' => true,
            'data' => [
                'id'     => $id,
                'title'  => $title,
                'slug'   => $slug,
                'status' => $status,
            ],
        ]);
    }

    // ---- 管理：删除作品 ----
    if ($action === 'delete') {
        requireAdminNode($db, 'works');
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            json_response(['success' => false, 'error' => '请使用 POST 请求'], 405);
        }

        $input = readInput();
        $id = requireId($input);

        $stmt = $db->prepare("DELETE FROM works WHERE id = ?");
        $stmt->execute([$id]);
        if ($stmt->rowCount() === 0) {
            json_response(['success' => false, 'error' => '作品不存在'], 404);
        }

        json_response(['success' => true, 'data' => ['id' => $id]]);
    }

    json_response(['success' => false, 'error' => '未知操作'], 400);

} catch (Throwable $e) {
    error_log('[works.php] ' . $e->getMessage());
    json_response(['success' => false, 'error' => '服务器内部错误'], 500);
}
