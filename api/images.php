<?php
/**
 * images.php — UEMCraft 图片管理 API
 * ------------------------------------
 * 管理接口（需管理员会话，权限节点：images）：
 *   GET  ?action=list&folder=news|gallery|docs|hero       （列出指定目录下所有图片）
 *   POST ?action=upload&folder=news|gallery|docs|hero     （上传图片，自动重命名为 yy-mm-dd-title 格式）
 *   POST ?action=delete                                   （删除图片，需通过引用检查）
 *   POST ?action=rename                                   （重命名图片，需通过引用检查）
 */

require_once __DIR__ . '/common.php';

$ALLOWED_EXT = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'ico'];
$MAX_SIZE    = 10 * 1024 * 1024; // 10MB

// 允许的图片子目录
$ALLOWED_FOLDERS = ['news', 'gallery', 'docs', 'hero'];
$BASE_IMG_DIR = realpath(__DIR__ . '/../assets/img');

$action = $_GET['action'] ?? '';

/**
 * 获取并验证目标目录
 */
function resolveFolder($folder) {
    global $ALLOWED_FOLDERS, $BASE_IMG_DIR;

    if (!in_array($folder, $ALLOWED_FOLDERS, true)) {
        json_response(['success' => false, 'error' => '无效的目录：' . $folder], 400);
    }

    $dir = $BASE_IMG_DIR . '/' . $folder;
    if (!is_dir($dir)) {
        mkdir($dir, 0755, true);
    }
    $real = realpath($dir);
    if (!$real) {
        json_response(['success' => false, 'error' => '图片目录创建失败'], 500);
    }
    return $real;
}

// 列表中的 name 是相对于当前图片目录的路径，可能包含子目录。
function resolveImageFile($dir, $name) {
    global $ALLOWED_EXT;
    $path = realpath($dir . DIRECTORY_SEPARATOR . $name);
    if (!$path || !is_file($path) || strpos($path, $dir . DIRECTORY_SEPARATOR) !== 0
        || str_replace('\\', '/', substr($path, strlen($dir) + 1)) !== $name
        || !in_array(strtolower(pathinfo($path, PATHINFO_EXTENSION)), $ALLOWED_EXT, true)) {
        json_response(['success' => false, 'error' => '图片不存在或路径非法'], 404);
    }
    return $path;
}

// 首页轮播、封面、正文、作品相册和 PCL 配置都可能引用图片。INSTR 按字面量查找，文件名中的 _ 和 % 不作通配符。
function checkImageReferences($db, $imageUrl) {
    $fields = [
        'news'   => ['cover', 'content'],
        'events' => ['cover', 'content'],
        'works'  => ['cover', 'image', 'markdown', 'gallery_images'],
        'docs'   => ['content'],
        'pcl_cards' => ['rows_json', 'buttons_json'],
        'pcl_vars'  => ['var_value'],
    ];
    $refs = [];
    $stmt = $db->prepare("SELECT sort_order FROM site_hero_images WHERE image = ?");
    $stmt->execute([$imageUrl]);
    foreach ($stmt->fetchAll(PDO::FETCH_COLUMN) as $order) {
        $refs[] = ['type' => 'stats', 'id' => (int) $order, 'title' => '第 ' . $order . ' 张', 'field' => 'hero'];
    }
    $encoded = implode('/', array_map('rawurlencode', explode('/', $imageUrl)));
    $paths = array_unique([$imageUrl, $encoded]);
    foreach ($fields as $table => $columns) {
        $title = ['pcl_cards' => 'name', 'pcl_vars' => 'var_key'][$table] ?? 'title';
        $node = in_array($table, ['pcl_cards', 'pcl_vars'], true) ? 'pcl' : $table;
        foreach ($columns as $column) {
            $values = $paths;
            if (in_array($column, ['gallery_images', 'rows_json', 'buttons_json'], true)) {
                // JSON 数据中的斜杠可能被转义。
                foreach ($paths as $path) {
                    $values[] = str_replace('/', '\\/', $path);
                }
            }
            $conditions = array_fill(0, count($values), "INSTR($column, ?) > 0");
            $stmt = $db->prepare("SELECT id, $title AS title FROM $table WHERE " . implode(' OR ', $conditions));
            $stmt->execute($values);
            while ($row = $stmt->fetch()) {
                $refs[] = ['type' => $node, 'id' => (int)$row['id'], 'title' => $row['title'], 'field' => $column];
            }
        }
    }
    return $refs;
}

function ensureImageUnused($db, $user, $imageUrl, $operation) {
    $refs = checkImageReferences($db, $imageUrl);
    if (!$refs) return;

    $types = ['news' => '新闻', 'events' => '活动', 'works' => '作品', 'docs' => '文档', 'pcl' => 'PCL', 'stats' => '首页数据'];
    $fields = ['cover' => '封面', 'content' => '正文', 'image' => '大图', 'markdown' => '详情', 'gallery_images' => '相册',
               'rows_json' => '卡片内容', 'buttons_json' => '卡片按钮', 'var_value' => '变量值', 'hero' => '轮播图'];
    $permissions = userPermissions($user);
    $descriptions = [];
    $visible = [];
    foreach ($refs as $ref) {
        // 图片管理员未必能查看关联模块的草稿或内部文档。
        if (!in_array($ref['type'], $permissions, true)) continue;
        $ref['label'] = $types[$ref['type']] . '「' . $ref['title'] . '」的' . $fields[$ref['field']];
        $visible[] = $ref;
        $descriptions[] = $ref['label'];
    }
    $restricted = count($visible) < count($refs);
    if ($restricted) $descriptions[] = '其他受限内容';
    json_response([
        'success' => false,
        'error'   => '该图片正在被引用，无法' . $operation,
        'refs'    => $visible,
        'restricted' => $restricted,
        'message' => '请先解除引用（' . implode('、', $descriptions) . '）',
    ], 409);
}

try {
    // ---- 列出图片 ----
    if ($action === 'list') {
        requireAdminNode(getSiteDb(), 'images');

        $folder = $_GET['folder'] ?? 'news';
        $IMG_DIR = resolveFolder($folder);

        $files = [];
        $iterator = new RecursiveIteratorIterator(
            new RecursiveDirectoryIterator($IMG_DIR, RecursiveDirectoryIterator::SKIP_DOTS),
            RecursiveIteratorIterator::SELF_FIRST
        );

        foreach ($iterator as $file) {
            if (!$file->isFile()) continue;
            $ext = strtolower($file->getExtension());
            if (!in_array($ext, $ALLOWED_EXT, true)) continue;

            $relativePath = str_replace('\\', '/', substr($file->getRealPath(), strlen($IMG_DIR) + 1));
            $files[] = [
                'name'   => $relativePath,
                'url'    => '/assets/img/' . $folder . '/' . $relativePath,
                'folder' => $folder,
                'size'   => $file->getSize(),
                'mtime'  => $file->getMTime(),
            ];
        }

        // 按修改时间倒序
        usort($files, function ($a, $b) {
            return $b['mtime'] - $a['mtime'];
        });

        json_response(['success' => true, 'data' => $files]);
    }

    // ---- 上传图片 ----
    if ($action === 'upload') {
        requireAdminNode(getSiteDb(), 'images');
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            json_response(['success' => false, 'error' => '请使用 POST 请求'], 405);
        }

        $folder = $_GET['folder'] ?? 'news';
        $IMG_DIR = resolveFolder($folder);

        if (empty($_FILES['file'])) {
            json_response(['success' => false, 'error' => '未选择文件'], 400);
        }

        $file = $_FILES['file'];

        if ($file['error'] !== UPLOAD_ERR_OK) {
            $errMap = [
                UPLOAD_ERR_INI_SIZE   => '文件超过服务器大小限制',
                UPLOAD_ERR_FORM_SIZE  => '文件超过表单大小限制',
                UPLOAD_ERR_PARTIAL    => '文件仅部分上传',
                UPLOAD_ERR_NO_FILE    => '未选择文件',
                UPLOAD_ERR_NO_TMP_DIR => '服务器临时目录缺失',
                UPLOAD_ERR_CANT_WRITE => '写入磁盘失败',
            ];
            $msg = $errMap[$file['error']] ?? '上传错误 #' . $file['error'];
            json_response(['success' => false, 'error' => $msg], 400);
        }

        if ($file['size'] > $MAX_SIZE) {
            json_response(['success' => false, 'error' => '文件大小超过 10MB 限制'], 400);
        }

        // 验证扩展名
        $origName = $file['name'];
        $ext = strtolower(pathinfo($origName, PATHINFO_EXTENSION));
        if (!in_array($ext, $ALLOWED_EXT, true)) {
            json_response(['success' => false, 'error' => '不支持的文件类型，允许：' . implode(', ', $ALLOWED_EXT)], 400);
        }

        // 验证 MIME
        $mime = (new finfo(FILEINFO_MIME_TYPE))->file($file['tmp_name']);
        $allowedMimes = [
            'image/jpeg', 'image/png', 'image/gif',
            'image/webp', 'image/svg+xml', 'image/x-icon',
        ];
        if (!in_array($mime, $allowedMimes, true)) {
            json_response(['success' => false, 'error' => '文件 MIME 类型不合法：' . $mime], 400);
        }
        if ($folder === 'hero') {
            $formats = ['jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp', 'gif' => 'image/gif'];
            if (($formats[$ext] ?? null) !== $mime || !@getimagesize($file['tmp_name'])) {
                json_response(['success' => false, 'error' => '首页轮播图仅支持 JPG、PNG、WebP 或 GIF 图片'], 400);
            }
        }

        // 生成文件名：yy-mm-dd-title
        $title = trim($_POST['title'] ?? '');
        if ($title === '') {
            $title = pathinfo($origName, PATHINFO_FILENAME);
        }
        // 清理标题部分：只保留字母数字中文和连字符
        $baseName = preg_replace('/[^\w\-]/u', '_', $title);
        $baseName = preg_replace('/_+/', '_', $baseName);
        $baseName = trim($baseName, '_');
        if ($baseName === '') $baseName = 'image';

        $datePrefix = date('y-m-d');
        $targetName = $datePrefix . '-' . $baseName . '.' . $ext;
        $targetPath = $IMG_DIR . '/' . $targetName;

        // 文件名冲突：加数字后缀
        $counter = 1;
        while (file_exists($targetPath)) {
            $targetName = $datePrefix . '-' . $baseName . '-' . $counter . '.' . $ext;
            $targetPath = $IMG_DIR . '/' . $targetName;
            $counter++;
        }

        if (!move_uploaded_file($file['tmp_name'], $targetPath)) {
            json_response(['success' => false, 'error' => '保存文件失败'], 500);
        }

        json_response([
            'success' => true,
            'data' => [
                'name'   => $targetName,
                'url'    => '/assets/img/' . $folder . '/' . $targetName,
                'folder' => $folder,
                'size'   => $file['size'],
            ],
        ]);
    }

    // ---- 删除图片 ----
    if ($action === 'delete') {
        $db = getSiteDb();
        $user = requireAdminNode($db, 'images');
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            json_response(['success' => false, 'error' => '请使用 POST 请求'], 405);
        }

        $input = readInput();
        $name   = trim($input['name'] ?? '');
        $folder = trim($input['folder'] ?? 'news');

        if ($name === '') {
            json_response(['success' => false, 'error' => '缺少文件名'], 400);
        }

        $IMG_DIR = resolveFolder($folder);
        $realPath = resolveImageFile($IMG_DIR, $name);
        ensureImageUnused($db, $user, '/assets/img/' . $folder . '/' . $name, '删除');

        // 执行删除
        if (!unlink($realPath)) {
            json_response(['success' => false, 'error' => '删除文件失败'], 500);
        }

        json_response(['success' => true, 'data' => ['name' => $name, 'folder' => $folder]]);
    }

    // ---- 重命名图片 ----
    if ($action === 'rename') {
        $db = getSiteDb();
        $user = requireAdminNode($db, 'images');
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            json_response(['success' => false, 'error' => '请使用 POST 请求'], 405);
        }

        $input    = readInput();
        $name     = trim($input['name'] ?? '');
        $newName  = trim($input['newName'] ?? '');
        $folder   = trim($input['folder'] ?? 'news');

        if ($name === '' || $newName === '') {
            json_response(['success' => false, 'error' => '缺少文件名或新文件名'], 400);
        }

        // 验证新文件名合法性
        if (preg_match('/[\/\\\\:*?"<>|]/', $newName) || $newName !== basename($newName)
            || ($folder === 'hero' && preg_match('/[#%\x00-\x1f]/', $newName))) {
            json_response(['success' => false, 'error' => '新文件名包含非法字符'], 400);
        }

        $IMG_DIR = resolveFolder($folder);
        $realOldPath = resolveImageFile($IMG_DIR, $name);
        if (strcasecmp(pathinfo($newName, PATHINFO_EXTENSION), pathinfo($realOldPath, PATHINFO_EXTENSION)) !== 0) {
            json_response(['success' => false, 'error' => '重命名时请保留原图片扩展名'], 400);
        }

        // 仅变更文件名，保留原来的子目录，返回与 list 相同的相对路径。
        $slash = strrpos($name, '/');
        if ($slash !== false) $newName = substr($name, 0, $slash + 1) . $newName;
        $newPath = $IMG_DIR . '/' . $newName;
        if (file_exists($newPath)) {
            json_response(['success' => false, 'error' => '目标文件名已存在'], 409);
        }
        ensureImageUnused($db, $user, '/assets/img/' . $folder . '/' . $name, '重命名');

        // 执行重命名
        if (!rename($realOldPath, $newPath)) {
            json_response(['success' => false, 'error' => '重命名失败'], 500);
        }

        json_response([
            'success' => true,
            'data' => [
                'name'    => $newName,
                'oldName' => $name,
                'folder'  => $folder,
                'url'     => '/assets/img/' . $folder . '/' . $newName,
            ],
        ]);
    }

    json_response(['success' => false, 'error' => '未知操作'], 400);

} catch (Throwable $e) {
    error_log('[images.php] ' . $e->getMessage());
    json_response(['success' => false, 'error' => '服务器内部错误'], 500);
}
