<?php
/** ZIP 托管。管理接口均要求 archives 权限，发布后由 Web 服务器提供静态下载。 */
require_once __DIR__ . '/common.php';

const ARCHIVE_DIR = __DIR__ . '/../assets/downloads';
const ARCHIVE_CHUNK = 1048576;
const ARCHIVE_TTL = 86400;

function archiveError($message, $status = 400) {
    json_response(['success' => false, 'error' => $message], $status);
}

function archiveLimit() {
    $mb = (int) getenv('ZIP_MAX_MB');
    return (int) min(PHP_INT_MAX, ($mb > 0 ? $mb : 2048) * 1048576);
}

function archiveView($row) {
    // 原名仅用于显示。公开路径只含 ASCII，避免服务端配置中的空格、转义和多重扩展名。
    $stem = preg_replace('/[^a-zA-Z0-9_-]+/', '-', substr($row['name'], 0, -4));
    $stem = trim(substr($stem, 0, 60), '-_') ?: 'pack';
    return [
        'id' => $row['id'], 'name' => $row['name'], 'size' => (int) $row['size'],
        'sha1' => $row['sha1'], 'created_at' => (int) $row['created_at'],
        'url' => '/assets/downloads/' . $stem . '-' . $row['id'] . '.zip',
    ];
}

function archiveRecord($db, $id) {
    $stmt = $db->prepare('SELECT * FROM archives WHERE id = ?');
    $stmt->execute([$id]);
    return $stmt->fetch();
}

function archiveInUse($db, $id) {
    // 唯一的文件名后缀也能命中绝对地址、相对地址和斜杠转义的 JSON。
    $fields = [
        'works' => ['download_links', 'markdown'], 'news' => ['content'],
        'events' => ['link', 'content'], 'docs' => ['content'],
        'pcl_cards' => ['rows_json', 'buttons_json'], 'pcl_vars' => ['var_value'],
    ];
    foreach ($fields as $table => $columns) {
        $conditions = array_map(function ($col) { return "INSTR($col, ?) > 0"; }, $columns);
        $stmt = $db->prepare("SELECT 1 FROM $table WHERE " . implode(' OR ', $conditions) . ' LIMIT 1');
        $stmt->execute(array_fill(0, count($columns), '-' . $id . '.zip'));
        if ($stmt->fetchColumn()) return true;
    }
    return false;
}

function archiveDelete($db, $id) {
    $row = archiveRecord($db, $id);
    if (!$row) archiveError('文件不存在或已删除', 404);
    if (archiveInUse($db, $id)) {
        archiveError('站内仍在使用此文件，请先移除作品、新闻、活动、文档或 PCL 主页中的链接。', 409);
    }
    $path = ARCHIVE_DIR . '/' . basename(archiveView($row)['url']);
    if (file_exists($path) && !@unlink($path)) archiveError('删除失败，请检查目录权限', 500);
    $stmt = $db->prepare('DELETE FROM archives WHERE id = ?');
    $stmt->execute([$id]);
    json_response(['success' => true]);
}

// 每次上传的 JSON 同时作为锁文件。独立于数据文件，便于 Windows 下校验及发布。
function archiveTempPrefix() {
    $dir = realpath(getenv('ZIP_TEMP_DIR') ?: sys_get_temp_dir());
    if (!$dir || !is_writable($dir)) archiveError('ZIP 临时目录不可写', 500);
    $root = realpath(__DIR__ . '/..');
    if (stripos($dir . DIRECTORY_SEPARATOR, $root . DIRECTORY_SEPARATOR) === 0) {
        archiveError('请将 ZIP_TEMP_DIR 设置在网站目录外', 500);
    }
    return $dir . '/uemcraft-zip-' . substr(hash('sha256', __DIR__), 0, 12) . '-';
}

function archiveDiscard($base, $lock) {
    if (is_file($base . '.part') && !@unlink($base . '.part')) {
        archiveError('清理临时文件失败', 500);
    }
    fclose($lock);
    @unlink($base . '.json');
}

function archiveCleanup($prefix) {
    foreach (glob($prefix . '*.json') ?: [] as $path) {
        if (!preg_match('/^[a-f0-9]{32}\.json$/D', substr($path, strlen($prefix)))) continue;
        $lock = @fopen($path, 'r+b');
        if (!$lock) continue;
        if (flock($lock, LOCK_EX | LOCK_NB) && fstat($lock)['mtime'] < time() - ARCHIVE_TTL) {
            // 跨盘复制时若进程超时，下载目录可能残留未发布的副本。
            $id = substr($path, strlen($prefix), 32);
            @unlink(ARCHIVE_DIR . '/.' . $id . '.tmp');
            archiveDiscard(substr($path, 0, -5), $lock);
        } else {
            fclose($lock);
        }
    }
}

function archiveStart($input, $userId) {
    $name = $input['name'] ?? '';
    $size = $input['size'] ?? null;
    if (!is_string($name) || charCount($name) > 190 || !preg_match('~^[^/\\\\\x00-\x1f\x7f]+\.zip$~iD', $name)) {
        archiveError('请选择文件名合法且不超过 190 个字符的 .zip 文件');
    }
    if (!is_int($size) || $size < 22 || $size > archiveLimit()) archiveError('ZIP 文件大小不符合限制', 413);
    if (!class_exists('ZipArchive')) archiveError('请先在服务器启用 PHP zip 扩展', 503);
    if (!is_dir(ARCHIVE_DIR) && !@mkdir(ARCHIVE_DIR, 0755, true) && !is_dir(ARCHIVE_DIR)) {
        archiveError('无法创建 assets/downloads 目录，请检查权限', 500);
    }
    if (!is_writable(ARCHIVE_DIR)) archiveError('assets/downloads 目录不可写', 500);

    $prefix = archiveTempPrefix();
    archiveCleanup($prefix);
    $id = bin2hex(random_bytes(16));
    $base = $prefix . $id;
    $lock = @fopen($base . '.json', 'x+b');
    if (!$lock || !flock($lock, LOCK_EX)) archiveError('创建上传任务失败', 500);
    if (function_exists('chmod')) @chmod($base . '.json', 0600);
    $meta = json_encode(compact('name', 'size', 'userId'));
    $part = @fopen($base . '.part', 'x+b');
    if (!$part || fwrite($lock, $meta) !== strlen($meta)) {
        if ($part) { fclose($part); @unlink($base . '.part'); }
        fclose($lock);
        @unlink($base . '.json');
        archiveError('无法初始化上传，请检查临时目录和磁盘空间', 500);
    }
    if (function_exists('chmod')) @chmod($base . '.part', 0600);
    fclose($part);
    fclose($lock);
    json_response(['success' => true, 'data' => ['id' => $id, 'chunkSize' => ARCHIVE_CHUNK]]);
}

function archiveChunk($path, $size) {
    $offset = filter_var($_GET['offset'] ?? null, FILTER_VALIDATE_INT);
    if ($offset === false || $offset < 0 || $offset >= $size || $offset % ARCHIVE_CHUNK !== 0) {
        archiveError('分片位置无效');
    }
    $length = min(ARCHIVE_CHUNK, $size - $offset);
    $bytes = file_get_contents('php://input', false, null, 0, $length + 1);
    if ($bytes === false || strlen($bytes) !== $length) archiveError('分片长度不符，请检查服务器请求大小限制');
    if ($offset === 0 && substr($bytes, 0, 4) !== "PK\x03\x04") archiveError('请选择有效的非空 ZIP 文件');
    $out = @fopen($path, 'r+b');
    if (!$out) archiveError('临时文件丢失，请重新上传', 410);
    $received = fstat($out)['size'];
    if ($received < $offset || fseek($out, $offset) !== 0) archiveError('请按顺序上传分片', 409);
    if ($received >= $offset + $length) {
        // 写入成功后响应可能丢失，同一分片重试不能重复追加。
        if (fread($out, $length) !== $bytes) archiveError('此处已有不同的分片，请重新上传', 409);
    } elseif (fwrite($out, $bytes) !== $length || !fflush($out)) {
        ftruncate($out, $offset);
        archiveError('分片写入失败，请检查剩余空间', 507);
    }
    fclose($out);
    json_response(['success' => true, 'data' => ['offset' => $offset + $length]]);
}

function archiveFinish($db, $id, $meta, $base, $lock) {
    $part = $base . '.part';
    $size = $meta['size'];
    if (filesize($part) !== $size) archiveError('文件尚未上传完整', 409);
    if (function_exists('set_time_limit') && (int) ini_get('max_execution_time') > 0) {
        @set_time_limit(max(300, (int) ini_get('max_execution_time')));
    }
    $zip = new ZipArchive();
    if ($zip->open($part, ZipArchive::CHECKCONS) !== true || !$zip->numFiles) {
        archiveError('ZIP 文件损坏或为空，请重新选择文件', 422);
    }
    $zip->close();
    $sha1 = sha1_file($part);
    if (!$sha1) archiveError('计算 SHA-1 失败', 500);
    $file = archiveView(['id' => $id, 'name' => $meta['name'], 'size' => $size,
                         'sha1' => $sha1, 'created_at' => time()]);
    $dest = ARCHIVE_DIR . '/' . basename($file['url']);
    // 同盘优先用硬链接，跨盘才复制。仅在校验、写入完成后原子改名为可下载的 ZIP。
    $stage = ARCHIVE_DIR . '/.' . $id . '.tmp';
    if (file_exists($dest)) archiveError('目标文件已存在，请重新上传', 409);
    if (is_file($stage)) @unlink($stage);
    $linked = function_exists('link') && @link($part, $stage);
    if (!$linked && (!@copy($part, $stage) || filesize($stage) !== $size)) {
        @unlink($stage);
        archiveError('发布失败，请检查下载目录的磁盘空间', 507);
    }
    if (function_exists('chmod')) @chmod($stage, 0644);
    try {
        $db->beginTransaction();
        $stmt = $db->prepare('INSERT INTO archives (id, name, size, sha1, user_id, created_at) VALUES (?, ?, ?, ?, ?, ?)');
        $stmt->execute([$id, $file['name'], $size, $sha1, $meta['userId'], $file['created_at']]);
        if (!rename($stage, $dest)) throw new RuntimeException('无法发布 ZIP');
        $db->commit();
    } catch (Throwable $e) {
        if ($db->inTransaction()) $db->rollBack();
        @unlink($stage);
        @unlink($dest);
        throw $e;
    }
    // 已提交的文件必须返回成功。临时文件若被占用，交给后续清理。
    if (@unlink($part)) {
        fclose($lock);
        @unlink($base . '.json');
    }
    json_response(['success' => true, 'data' => $file]);
}

header('Cache-Control: private, no-store');
try {
    $db = getSiteDb();
    $user = requireAdminNode($db, 'archives');
    $userId = (int) $user['id'];
    $action = $_GET['action'] ?? '';
    if ($action === 'list') {
        $rows = $db->query('SELECT * FROM archives ORDER BY created_at DESC, id DESC')->fetchAll();
        json_response(['success' => true, 'data' => array_map('archiveView', $rows),
                       'maxSize' => archiveLimit(), 'zipEnabled' => class_exists('ZipArchive')]);
    }
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') archiveError('请使用 POST 请求', 405);
    $binary = $action === 'chunk';
    $type = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0]));
    if ($type !== ($binary ? 'application/octet-stream' : 'application/json')) {
        archiveError('请求格式错误', 415);
    }
    $input = $binary ? $_GET : json_decode(file_get_contents('php://input', false, null, 0, 4096), true);
    if (!is_array($input)) archiveError('参数无效');
    if ($action === 'start') archiveStart($input, $userId);

    $id = $input['id'] ?? '';
    if (!is_string($id) || !preg_match('/^[a-f0-9]{32}$/D', $id)) archiveError('文件编号无效');
    if ($action === 'delete') archiveDelete($db, $id);
    if (!in_array($action, ['chunk', 'finish', 'cancel'], true)) archiveError('未知操作');

    $base = archiveTempPrefix() . $id;
    $lock = @fopen($base . '.json', 'r+b');
    if ($lock && !flock($lock, LOCK_EX)) archiveError('无法锁定上传任务，请重试', 503);
    $row = ($action === 'finish' || !$lock) ? archiveRecord($db, $id) : null;
    if ($row || !$lock || !is_file($base . '.part')) {
        // 最终响应丢失后允许原上传者再次确认结果。
        if ($action === 'finish' && $row && (int) $row['user_id'] === $userId) {
            json_response(['success' => true, 'data' => archiveView($row)]);
        }
        if ($action === 'cancel' && !$row) json_response(['success' => true]);
        archiveError('上传已结束或临时文件已过期，请刷新后重新选择文件', 410);
    }
    $meta = json_decode(stream_get_contents($lock), true);
    if (($meta['userId'] ?? null) !== $userId) archiveError('无权操作此上传任务', 403);
    if ($action === 'cancel') {
        archiveDiscard($base, $lock);
        json_response(['success' => true]);
    }
    touch($base . '.json');
    if ($binary) archiveChunk($base . '.part', $meta['size']);
    archiveFinish($db, $id, $meta, $base, $lock);
} catch (Throwable $e) {
    error_log('[archives] ' . $e->getMessage());
    archiveError('处理 ZIP 文件失败，请检查服务器日志', 500);
}
