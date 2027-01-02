<?php
/**
 * stats.php — 首页 Hero 社团数据 API
 * --------------------------------
 * 供首页轮播图与统计条动态展示及后台管理。
 *
 * 接口：
 * - GET  ?action=hero          公开轮播图（未配置时使用内置校园图）
 * - POST ?action=save_hero     保存完整轮播顺序（权限节点：stats）
 * - GET  ?action=list          公开列表（按 sort_order 升序）
 * - GET  ?action=admin_list    管理列表（权限节点：stats）
 * - GET  ?action=admin_detail  单条详情（权限节点：stats）
 * - POST ?action=create        新增（权限节点：stats）
 * - POST ?action=update        更新（权限节点：stats）
 * - POST ?action=delete        删除（权限节点：stats）
 */

require_once __DIR__ . '/common.php';

const HERO_DEFAULTS = ['/assets/img/bg-1.jpg', '/assets/img/bg-2.jpg', '/assets/img/bg-3.jpg', '/assets/img/bg-4.jpg'];
const HERO_LIMIT = 8;

// 只发布内置图或首页图库中的本地图片。图库重命名后可能包含空格或中文。
function validHeroImage($url) {
    if (!is_string($url)) return false;
    if (in_array($url, HERO_DEFAULTS, true)) return true;
    if (!preg_match('~^/assets/img/hero/([^/\\\\?#%\x00-\x1f]+\.(?i:jpe?g|png|webp|gif))$~D', $url, $match)) return false;
    $dir = realpath(__DIR__ . '/../assets/img/hero');
    if (!$dir) return false;
    $path = $dir . DIRECTORY_SEPARATOR . $match[1];
    return realpath($path) === $path && is_file($path) && @getimagesize($path);
}

/** 统计项字段校验 */
function validateStatInput($input, $existing = null) {
    $label = array_key_exists('label', $input) ? trim((string) $input['label']) : ($existing['label'] ?? '');
    $value = array_key_exists('value', $input) ? trim((string) $input['value']) : ($existing['value'] ?? '');
    $sort  = array_key_exists('sort_order', $input) ? intval($input['sort_order']) : (int) ($existing['sort_order'] ?? 0);

    if ($label === '' || charCount($label) > 50) {
        json_response(['success' => false, 'error' => '名称长度应为 1–50 字'], 400);
    }
    if ($value === '' || charCount($value) > 50) {
        json_response(['success' => false, 'error' => '数值长度应为 1–50 字'], 400);
    }
    return ['label' => $label, 'value' => $value, 'sort_order' => $sort];
}

$action = $_GET['action'] ?? '';

try {
    $db = getSiteDb();

    if ($action === 'hero') {
        $images = $db->query("SELECT image FROM site_hero_images ORDER BY sort_order")->fetchAll(PDO::FETCH_COLUMN);
        header('Cache-Control: no-cache');
        json_response(['success' => true, 'data' => $images ?: HERO_DEFAULTS, 'defaults' => HERO_DEFAULTS, 'limit' => HERO_LIMIT]);
    }

    if ($action === 'save_hero') {
        requireAdminNode($db, 'stats');
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            json_response(['success' => false, 'error' => '请使用 POST'], 405);
        }
        $images = readInput()['images'] ?? null;
        if (!is_array($images) || !$images || count($images) > HERO_LIMIT) {
            json_response(['success' => false, 'error' => '请选择 1 至 ' . HERO_LIMIT . ' 张轮播图'], 400);
        }
        $images = array_values($images);
        foreach ($images as $image) {
            if (!validHeroImage($image)) {
                json_response(['success' => false, 'error' => '图片无效或已被移除，请重新选择首页图片'], 400);
            }
        }
        if (count(array_unique($images)) !== count($images)) {
            json_response(['success' => false, 'error' => '轮播图不能重复'], 400);
        }

        $db->beginTransaction();
        $db->exec("DELETE FROM site_hero_images");
        $insert = $db->prepare("INSERT INTO site_hero_images (sort_order, image) VALUES (?, ?)");
        foreach ($images as $index => $image) {
            $insert->execute([$index + 1, $image]);
        }
        $db->commit();
        json_response(['success' => true, 'data' => $images]);
    }

    // ---- 公开：统计列表 ----
    if ($action === 'list') {
        $stmt = $db->query("SELECT id, label, value, sort_order FROM site_stats ORDER BY sort_order ASC, id ASC");
        $rows = [];
        foreach ($stmt->fetchAll() as $row) {
            $row['id'] = (int) $row['id'];
            $row['sort_order'] = (int) $row['sort_order'];
            $rows[] = $row;
        }
        json_response(['success' => true, 'data' => $rows]);
    }

    // ---- 管理：列表 ----
    if ($action === 'admin_list') {
        requireAdminNode($db, 'stats');
        $stmt = $db->query("SELECT * FROM site_stats ORDER BY sort_order ASC, id ASC");
        $rows = [];
        foreach ($stmt->fetchAll() as $row) {
            $row['id'] = (int) $row['id'];
            $row['sort_order'] = (int) $row['sort_order'];
            $row['created_at'] = (int) $row['created_at'];
            $row['updated_at'] = (int) $row['updated_at'];
            $rows[] = $row;
        }
        json_response(['success' => true, 'data' => $rows]);
    }

    // ---- 管理：详情 ----
    if ($action === 'admin_detail') {
        requireAdminNode($db, 'stats');
        $id = requireId(['id' => $_GET['id'] ?? 0]);
        $stmt = $db->prepare("SELECT * FROM site_stats WHERE id = ?");
        $stmt->execute([$id]);
        $row = $stmt->fetch();
        if (!$row) {
            json_response(['success' => false, 'error' => '记录不存在'], 404);
        }
        json_response(['success' => true, 'data' => $row]);
    }

    // ---- 管理：新增 ----
    if ($action === 'create') {
        requireAdminNode($db, 'stats');
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            json_response(['success' => false, 'error' => '请使用 POST'], 405);
        }
        $fields = validateStatInput(readInput());
        $now = now();
        $stmt = $db->prepare("INSERT INTO site_stats (label, value, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?)");
        $stmt->execute([$fields['label'], $fields['value'], $fields['sort_order'], $now, $now]);
        json_response(['success' => true, 'data' => ['id' => (int) $db->lastInsertId()]]);
    }

    // ---- 管理：更新 ----
    if ($action === 'update') {
        requireAdminNode($db, 'stats');
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            json_response(['success' => false, 'error' => '请使用 POST'], 405);
        }
        $input = readInput();
        $id = requireId($input);
        $stmt = $db->prepare("SELECT * FROM site_stats WHERE id = ?");
        $stmt->execute([$id]);
        $existing = $stmt->fetch();
        if (!$existing) {
            json_response(['success' => false, 'error' => '记录不存在'], 404);
        }
        $fields = validateStatInput($input, $existing);
        $upd = $db->prepare("UPDATE site_stats SET label = ?, value = ?, sort_order = ?, updated_at = ? WHERE id = ?");
        $upd->execute([$fields['label'], $fields['value'], $fields['sort_order'], now(), $id]);
        json_response(['success' => true, 'data' => ['id' => $id]]);
    }

    // ---- 管理：删除 ----
    if ($action === 'delete') {
        requireAdminNode($db, 'stats');
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            json_response(['success' => false, 'error' => '请使用 POST'], 405);
        }
        $id = requireId(readInput());
        $stmt = $db->prepare("DELETE FROM site_stats WHERE id = ?");
        $stmt->execute([$id]);
        json_response(['success' => true, 'data' => ['deleted' => $id]]);
    }

    json_response(['success' => false, 'error' => '未知操作'], 400);
} catch (Throwable $e) {
    if (isset($db) && $db->inTransaction()) $db->rollBack();
    error_log('[stats.php] ' . $e->getMessage());
    json_response(['success' => false, 'error' => '服务器内部错误'], 500);
}
