<?php
/**
 * docs.php — UEMCraft 指南与文档 API
 * ------------------------------------
 * 公开接口：
 *   GET  ?action=list                                     （仅 status=published，按 category, sort_order）
 *   GET  ?action=detail&slug=xxx                           （仅 status=published）
 *   GET  ?action=categories                                （返回所有分类列表）
 *
 *   受限文档：docs.required_tags_json 非空时，仅「成员标签与所需标签有交集」
 *   的登录用户（以及管理员角色）可见；无权者与访客的 list/categories/detail
 *   中完全不可见，detail 返回与「不存在」相同的 404 文案，不泄露存在性。
 *
 * 管理接口（需管理员会话，权限节点：docs）：
 *   GET  ?action=admin_categories                         （含草稿的去重分类）
 *   GET  ?action=admin_list&page=1&limit=20&status=all|published|draft&q=关键词
 *   GET  ?action=admin_detail&id=xxx
 *   POST ?action=create    （JSON {category, title, slug, content, sort_order?, status?, required_tags?}）
 *   POST ?action=update    （JSON {id, ...任意字段}）
 *   POST ?action=delete    （JSON {id}）
 */

require_once __DIR__ . '/common.php';

define('DOCS_STATUS_ALLOWED', ['published', 'draft']);

$action = $_GET['action'] ?? '';

try {
    $db = getSiteDb();

    // ---- 公开：文档列表（仅已发布，按可见性过滤） ----
    if ($action === 'list') {
        $user = currentUser($db);
        $stmt = $db->query("SELECT id, category, title, slug, sort_order, required_tags_json FROM docs WHERE status = 'published' ORDER BY category ASC, sort_order ASC, id ASC");
        $rows = [];
        foreach ($stmt->fetchAll() as $row) {
            if (!docVisibleTo($row, $user)) continue;
            $rows[] = [
                'id'         => (int) $row['id'],
                'category'   => $row['category'],
                'title'      => $row['title'],
                'slug'       => $row['slug'],
                'sort_order' => (int) $row['sort_order'],
            ];
        }
        json_response(['success' => true, 'data' => $rows]);
    }

    // ---- 公开：文档详情（仅已发布，按可见性过滤；不可见与不存在同文案） ----
    if ($action === 'detail') {
        $slug = trim($_GET['slug'] ?? '');
        if ($slug === '') {
            json_response(['success' => false, 'error' => '缺少 slug 参数'], 400);
        }

        $user = currentUser($db);
        $stmt = $db->prepare("SELECT * FROM docs WHERE slug = :slug AND status = 'published'");
        $stmt->execute([':slug' => $slug]);
        $row = $stmt->fetch();

        if (!$row || !docVisibleTo($row, $user)) {
            json_response(['success' => false, 'error' => '文档不存在'], 404);
        }

        $row['id'] = (int) $row['id'];
        $row['sort_order'] = (int) $row['sort_order'];

        json_response(['success' => true, 'data' => $row]);
    }

    // ---- 公开：分类列表（与 list 同一可见性过滤） ----
    if ($action === 'categories') {
        $user = currentUser($db);
        $stmt = $db->query("SELECT DISTINCT category FROM docs WHERE status = 'published' AND category != '' ORDER BY category ASC");
        $rows = [];
        foreach ($stmt->fetchAll(PDO::FETCH_COLUMN) as $category) {
            // 该分类下是否存在可见文档
            $stmt2 = $db->prepare("SELECT COUNT(*) FROM docs WHERE category = :cat AND status = 'published'");
            $stmt2->execute([':cat' => $category]);
            $docs = $db->prepare("SELECT required_tags_json FROM docs WHERE category = :cat AND status = 'published'");
            $docs->execute([':cat' => $category]);
            $visible = false;
            foreach ($docs->fetchAll() as $row) {
                if (docVisibleTo($row, $user)) { $visible = true; break; }
            }
            if ($visible) $rows[] = $category;
        }
        sort($rows);
        json_response(['success' => true, 'data' => $rows]);
    }

    // 分类建议包括草稿，不需要读取完整列表或正文。
    if ($action === 'admin_categories') {
        requireAdminNode($db, 'docs');
        $stmt = $db->query("SELECT DISTINCT category FROM docs WHERE category != '' ORDER BY category ASC");
        json_response(['success' => true, 'data' => $stmt->fetchAll(PDO::FETCH_COLUMN)]);
    }

    // ---- 管理：文档详情（含正文，用于编辑） ----
    if ($action === 'admin_detail') {
        requireAdminNode($db, 'docs');

        $id = intval($_GET['id'] ?? 0);
        if ($id <= 0) {
            json_response(['success' => false, 'error' => '缺少 id 参数'], 400);
        }

        $stmt = $db->prepare("SELECT * FROM docs WHERE id = ?");
        $stmt->execute([$id]);
        $row = $stmt->fetch();

        if (!$row) {
            json_response(['success' => false, 'error' => '文档不存在'], 404);
        }

        $row['id'] = (int) $row['id'];
        $row['sort_order'] = (int) $row['sort_order'];
        $tags = json_decode($row['required_tags_json'] ?? '[]', true);
        $row['required_tags'] = is_array($tags) ? array_values($tags) : [];
        unset($row['required_tags_json']);

        json_response(['success' => true, 'data' => $row]);
    }

    // ---- 管理：文档列表（全部状态） ----
    if ($action === 'admin_list') {
        requireAdminNode($db, 'docs');

        $page   = max(1, intval($_GET['page'] ?? 1));
        $limit  = min(100, max(1, intval($_GET['limit'] ?? 50)));
        $status = $_GET['status'] ?? 'all';

        $where  = '';
        $params = [];
        if (in_array($status, DOCS_STATUS_ALLOWED, true)) {
            $where = 'WHERE status = :status';
            $params[':status'] = $status;
        }
        adminListSearch($_GET['q'] ?? '', ['title', 'slug', 'category'], $where, $params);

        $totalStmt = $db->prepare("SELECT COUNT(*) FROM docs $where");
        $totalStmt->execute($params);
        $total = (int) $totalStmt->fetchColumn();

        $stmt = $db->prepare("SELECT id, category, title, slug, sort_order, status, required_tags_json, created_at, updated_at FROM docs $where ORDER BY category ASC, sort_order ASC, id ASC LIMIT :limit OFFSET :offset");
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
            $tags = json_decode($row['required_tags_json'] ?? '[]', true);
            $row['required_tags'] = is_array($tags) ? array_values($tags) : [];
            unset($row['required_tags_json']);
        }
        unset($row);

        json_response([
            'success' => true,
            'data'    => $rows,
            'page'    => $page,
            'limit'   => $limit,
            'total'   => $total,
            'pages'   => (int) ceil(($total ?: 1) / $limit),
        ]);
    }

    // ---- 管理：创建文档 ----
    if ($action === 'create') {
        requireAdminNode($db, 'docs');
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            json_response(['success' => false, 'error' => '请使用 POST 请求'], 405);
        }

        $input = readInput();

        $category  = trim($input['category'] ?? '');
        $title     = trim($input['title'] ?? '');
        $slug      = trim($input['slug'] ?? '');
        $content   = $input['content'] ?? '';
        $sort_order = intval($input['sort_order'] ?? 0);
        $status    = trim($input['status'] ?? 'draft');
        $requiredTags = array_key_exists('required_tags', $input) ? validateDocTags($input['required_tags']) : [];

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
        if (!in_array($status, DOCS_STATUS_ALLOWED, true)) {
            $status = 'draft';
        }

        // slug 唯一性
        $stmt = $db->prepare("SELECT COUNT(*) FROM docs WHERE slug = ?");
        $stmt->execute([$slug]);
        if ((int) $stmt->fetchColumn() > 0) {
            json_response(['success' => false, 'error' => 'slug 已存在，请更换'], 400);
        }

        $ts = now();
        $tagsJson = json_encode($requiredTags, JSON_UNESCAPED_UNICODE);

        $stmt = $db->prepare("INSERT INTO docs (category, title, slug, content, sort_order, status, required_tags_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
        $stmt->execute([$category, $title, $slug, $content, $sort_order, $status, $tagsJson, $ts, $ts]);

        json_response([
            'success' => true,
            'data' => [
                'id'     => (int) $db->lastInsertId(),
                'title'  => $title,
                'slug'   => $slug,
                'status' => $status,
                'required_tags' => $requiredTags,
            ],
        ]);
    }

    // ---- 管理：更新文档 ----
    if ($action === 'update') {
        requireAdminNode($db, 'docs');
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            json_response(['success' => false, 'error' => '请使用 POST 请求'], 405);
        }

        $input = readInput();
        $id = requireId($input);

        // 查询现有记录
        $stmt = $db->prepare("SELECT * FROM docs WHERE id = ?");
        $stmt->execute([$id]);
        $existing = $stmt->fetch();
        if (!$existing) {
            json_response(['success' => false, 'error' => '文档不存在'], 404);
        }

        // 部分更新
        $category  = array_key_exists('category', $input)  ? trim($input['category'])  : $existing['category'];
        $title     = array_key_exists('title', $input)     ? trim($input['title'])     : $existing['title'];
        $slug      = array_key_exists('slug', $input)      ? trim($input['slug'])      : $existing['slug'];
        $content   = array_key_exists('content', $input)   ? $input['content']         : $existing['content'];
        $sort_order = array_key_exists('sort_order', $input) ? intval($input['sort_order']) : (int) $existing['sort_order'];
        $status    = array_key_exists('status', $input)    ? trim($input['status'])    : $existing['status'];

        // 校验
        if ($title === '') {
            json_response(['success' => false, 'error' => '标题不能为空'], 400);
        }
        if ($slug !== $existing['slug']) {
            if (!preg_match('/^[a-z0-9][a-z0-9\-]*[a-z0-9]$/i', $slug)) {
                json_response(['success' => false, 'error' => 'slug 只能包含字母、数字和连字符'], 400);
            }
            $stmt = $db->prepare("SELECT COUNT(*) FROM docs WHERE slug = ? AND id != ?");
            $stmt->execute([$slug, $id]);
            if ((int) $stmt->fetchColumn() > 0) {
                json_response(['success' => false, 'error' => 'slug 已存在'], 400);
            }
        }
        if (!in_array($status, DOCS_STATUS_ALLOWED, true)) {
            $status = $existing['status'];
        }

        $requiredTags = array_key_exists('required_tags', $input) ? validateDocTags($input['required_tags']) : null;
        $tagsJson = $requiredTags !== null
            ? json_encode($requiredTags, JSON_UNESCAPED_UNICODE)
            : $existing['required_tags_json'];

        $stmt = $db->prepare("UPDATE docs SET category=?, title=?, slug=?, content=?, sort_order=?, status=?, required_tags_json=?, updated_at=? WHERE id=?");
        $stmt->execute([$category, $title, $slug, $content, $sort_order, $status, $tagsJson, now(), $id]);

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

    // ---- 管理：删除文档 ----
    if ($action === 'delete') {
        requireAdminNode($db, 'docs');
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            json_response(['success' => false, 'error' => '请使用 POST 请求'], 405);
        }

        $input = readInput();
        $id = requireId($input);

        $stmt = $db->prepare("DELETE FROM docs WHERE id = ?");
        $stmt->execute([$id]);
        if ($stmt->rowCount() === 0) {
            json_response(['success' => false, 'error' => '文档不存在'], 404);
        }

        json_response(['success' => true, 'data' => ['id' => $id]]);
    }

    json_response(['success' => false, 'error' => '未知操作'], 400);

} catch (Throwable $e) {
    error_log('[docs.php] ' . $e->getMessage());
    json_response(['success' => false, 'error' => '服务器内部错误'], 500);
}
