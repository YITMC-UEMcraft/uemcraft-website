<?php
/**
 * pcl.php — UEMCraft PCL2 主页卡片设计器 API
 * --------------------------------------------
 * 全部为管理接口（需管理员会话，权限节点：pcl）：
 *   GET  ?action=card_list&summary=1         卡片列表
 *   GET  ?action=card_detail&id=xxx        卡片详情
 *   POST ?action=card_create               新建卡片
 *   POST ?action=card_update               更新卡片
 *   POST ?action=card_delete               删除卡片
 *   GET  ?action=var_list                  变量列表
 *   POST ?action=var_create                新建变量
 *   POST ?action=var_update                更新变量
 *   POST ?action=var_delete                删除变量
 *
 * homepage/index.php 服务端直读 DB，不需要公开接口。
 */

require_once __DIR__ . '/common.php';

$action = $_GET['action'] ?? '';

/** 行类型白名单 */
const PCL_ROW_TYPES = ['list_item', 'text', 'hint', 'status_dot', 'image', 'divider', 'header_image', 'notice', 'footer'];

/** 按钮 EventType 白名单（PCL2 CustomEvent.EventType 全集） */
const PCL_EVENT_TYPES = [
    'None', '打开网页', '打开文件', '打开帮助', '执行命令', '启动游戏', '复制文本',
    '刷新主页', '刷新页面', '刷新帮助', '今日人品', '内存优化', '清理垃圾',
    '弹出窗口', '弹出提示', '切换页面', '导入整合包', '安装整合包', '下载文件',
    '修改设置', '写入设置', '修改变量', '写入变量', '加入房间', '检查更新',
];

/** 按钮 ColorType 白名单 */
const PCL_COLOR_TYPES = ['Normal', 'Highlight', 'Red'];

/** 卡级按钮区对齐白名单 */
const PCL_BUTTONS_ALIGN = ['left', 'center', 'right'];

/** 按钮级对齐白名单（'' = 默认，进左组） */
const PCL_BUTTON_ALIGN = ['', 'left', 'right'];

/**
 * 校验并规范化 rows_json：必须是 JSON 数组，每行 type 合法。
 * 返回规范化后的 JSON 字符串；非法时 json_response 报错退出。
 */
function validateRowsJson($raw) {
    $rows = json_decode((string)$raw, true);
    if (!is_array($rows)) {
        json_response(['success' => false, 'error' => '内容行不是合法的 JSON 数组'], 400);
    }
    foreach ($rows as &$row) {
        if (!is_array($row) || !isset($row['type']) || !in_array($row['type'], PCL_ROW_TYPES, true)) {
            json_response(['success' => false, 'error' => '存在非法的内容行类型'], 400);
        }
        if ($row['type'] === 'hint' && isset($row['theme']) && !in_array($row['theme'], ['Blue', 'Red', 'Yellow', 'Green'], true)) {
            json_response(['success' => false, 'error' => '提示行主题必须是 Blue/Red/Yellow/Green'], 400);
        }
        if ($row['type'] === 'image' && isset($row['stretch']) && $row['stretch'] !== ''
            && !in_array($row['stretch'], ['Uniform', 'UniformToFill', 'Fill', 'None'], true)) {
            json_response(['success' => false, 'error' => '图片缩放模式必须是 Uniform/UniformToFill/Fill/None'], 400);
        }
        if ($row['type'] === 'header_image') {
            // 三线夹图：src/badge 为字符串；height 0（默认 170）或 60-500
            foreach (['src', 'badge'] as $k) {
                if (isset($row[$k]) && !is_string($row[$k])) {
                    json_response(['success' => false, 'error' => '头图的 ' . $k . ' 必须是字符串'], 400);
                }
            }
            $height = $row['height'] ?? '';
            if (!in_array($height, [0, '0', ''], true) && (intval($height) < 60 || intval($height) > 500)) {
                json_response(['success' => false, 'error' => '头图高度必须在 60-500 之间（0=默认）'], 400);
            }
        }
        if (in_array($row['type'], ['divider', 'notice', 'footer'], true) && isset($row['text']) && !is_string($row['text'])) {
            json_response(['success' => false, 'error' => '分隔线/公告/页脚的 text 必须是字符串'], 400);
        }
        if ($row['type'] === 'footer') {
            // 厚底边开关统一为布尔值（缺省 true）
            $row['thick_border'] = (bool)($row['thick_border'] ?? true);
        }
    }
    unset($row);
    return json_encode(array_values($rows), JSON_UNESCAPED_UNICODE);
}

/**
 * 校验并规范化 buttons_json：必须是 JSON 数组，每项 event_type / color_type 合法。
 */
function validateButtonsJson($raw) {
    $buttons = json_decode((string)$raw, true);
    if (!is_array($buttons)) {
        json_response(['success' => false, 'error' => '按钮不是合法的 JSON 数组'], 400);
    }
    foreach ($buttons as &$btn) {
        if (!is_array($btn)) {
            json_response(['success' => false, 'error' => '存在非法的按钮项'], 400);
        }
        $et = $btn['event_type'] ?? 'None';
        if (!in_array($et, PCL_EVENT_TYPES, true)) {
            json_response(['success' => false, 'error' => '存在非法的事件类型：' . $et], 400);
        }
        $ct = $btn['color_type'] ?? 'Normal';
        if (!in_array($ct, PCL_COLOR_TYPES, true)) {
            json_response(['success' => false, 'error' => '存在非法的按钮颜色：' . $ct], 400);
        }
        $style = $btn['style'] ?? 'text';
        if ($style === '' ) {
            $style = 'text';
        }
        if (!in_array($style, ['text', 'icon_text'], true)) {
            json_response(['success' => false, 'error' => '按钮样式必须是 text/icon_text'], 400);
        }
        $btn['style'] = $style;
        $align = $btn['align'] ?? '';
        if (!is_string($align) || !in_array($align, PCL_BUTTON_ALIGN, true)) {
            json_response(['success' => false, 'error' => '按钮对齐必须是 left/right 或留空'], 400);
        }
        $btn['align'] = $align; // 全量覆盖语义：缺省回写 ''
        if ($style === 'icon_text') {
            // 图标文字按钮：矢量 Path 数据必填（自由文本，只限长度）
            $logo = trim((string)($btn['logo_path'] ?? ''));
            if ($logo === '') {
                json_response(['success' => false, 'error' => '图标按钮必须填写矢量 Path 数据（logo_path）'], 400);
            }
            if (charCount($logo) > 4000) {
                json_response(['success' => false, 'error' => 'logo_path 过长（最多 4000 字符）'], 400);
            }
            $btn['logo_path'] = $logo;
            if (isset($btn['logo_scale']) && $btn['logo_scale'] !== '') {
                $scale = floatval($btn['logo_scale']);
                if ($scale < 0.1 || $scale > 5) {
                    json_response(['success' => false, 'error' => '图标缩放必须在 0.1-5 之间'], 400);
                }
            }
            if (isset($btn['tooltip']) && !is_string($btn['tooltip'])) {
                json_response(['success' => false, 'error' => '按钮 tooltip 必须是字符串'], 400);
            }
        }
        foreach (['width', 'height'] as $dim) {
            if (isset($btn[$dim]) && $btn[$dim] !== '' && (intval($btn[$dim]) < 0 || intval($btn[$dim]) > 2000)) {
                json_response(['success' => false, 'error' => '按钮尺寸必须在 0-2000 之间（0=自动）'], 400);
            }
        }
    }
    unset($btn);
    return json_encode(array_values($buttons), JSON_UNESCAPED_UNICODE);
}

/** 卡片行规范化为 int 字段 */
function normalizeCardRow($row) {
    $row['id'] = (int)$row['id'];
    $row['enabled'] = (int)$row['enabled'];
    $row['sort_order'] = (int)$row['sort_order'];
    $row['title_font_size'] = (int)($row['title_font_size'] ?? 0);
    $row['bare'] = (int)($row['bare'] ?? 0);
    $row['merge_servers'] = (int)($row['merge_servers'] ?? 0);
    $row['buttons_align'] = (string)($row['buttons_align'] ?? 'left');
    $row['created_at'] = (int)$row['created_at'];
    $row['updated_at'] = (int)$row['updated_at'];
    return $row;
}

/** 卡片布局字段校验：bare / merge_servers / buttons_align（全量覆盖语义，缺省回写默认值） */
function validateCardLayout($input, $kind) {
    $bare = intval($input['bare'] ?? 0) ? 1 : 0;
    $mergeServers = intval($input['merge_servers'] ?? 0) ? 1 : 0;
    $buttonsAlign = (string)($input['buttons_align'] ?? 'left');
    if ($buttonsAlign === '') {
        $buttonsAlign = 'left';
    }
    if (!in_array($buttonsAlign, PCL_BUTTONS_ALIGN, true)) {
        json_response(['success' => false, 'error' => '按钮区对齐必须是 left/center/right'], 400);
    }
    if ($kind === 'standalone') {
        $mergeServers = 0; // 合并模式仅对 kind='server' 有意义
    }
    return ['bare' => $bare, 'merge_servers' => $mergeServers, 'buttons_align' => $buttonsAlign];
}

/** 标题字号校验：0=默认（MyCard 原生 13），否则 8-200 */
function validateTitleFontSize($input) {
    $tfs = intval($input['title_font_size'] ?? 0);
    if ($tfs < 0 || $tfs > 200) {
        json_response(['success' => false, 'error' => '标题字号必须在 8-200 之间（0=默认）'], 400);
    }
    return $tfs;
}

try {
    $db = getSiteDb();

    // ---- 卡片列表 ----
    if ($action === 'card_list') {
        requireAdminNode($db, 'pcl');
        // 后台列表仅请求摘要。未指定 summary 的调用方继续收到完整记录。
        $columns = ($_GET['summary'] ?? '') === '1'
            ? 'id, name, kind, title, title_font_size, bare, merge_servers, buttons_align, enabled, sort_order, created_at, updated_at'
            : '*';
        $rows = $db->query("SELECT $columns FROM pcl_cards ORDER BY sort_order ASC, id ASC")->fetchAll();
        foreach ($rows as &$row) {
            $row = normalizeCardRow($row);
        }
        unset($row);
        json_response(['success' => true, 'data' => $rows]);
    }

    // ---- 卡片详情 ----
    if ($action === 'card_detail') {
        requireAdminNode($db, 'pcl');
        $id = requireId($_GET);
        $stmt = $db->prepare("SELECT * FROM pcl_cards WHERE id = ?");
        $stmt->execute([$id]);
        $row = $stmt->fetch();
        if (!$row) {
            json_response(['success' => false, 'error' => '卡片不存在'], 404);
        }
        json_response(['success' => true, 'data' => normalizeCardRow($row)]);
    }

    // ---- 新建卡片 ----
    if ($action === 'card_create') {
        requireAdminNode($db, 'pcl');
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            json_response(['success' => false, 'error' => '请用 POST 提交'], 405);
        }
        $input = readInput();
        $name = trim((string)($input['name'] ?? ''));
        if ($name === '' || charCount($name) > 100) {
            json_response(['success' => false, 'error' => '内部名称必填且不超过 100 字符'], 400);
        }
        $kind = $input['kind'] ?? 'server';
        if (!in_array($kind, ['server', 'standalone'], true)) {
            json_response(['success' => false, 'error' => '卡片类型必须是 server 或 standalone'], 400);
        }
        $title = (string)($input['title'] ?? '');
        if (charCount($title) > 255) {
            json_response(['success' => false, 'error' => '标题模板不超过 255 字符'], 400);
        }
        $rowsJson = validateRowsJson($input['rows_json'] ?? '[]');
        $buttonsJson = validateButtonsJson($input['buttons_json'] ?? '[]');
        $enabled = intval($input['enabled'] ?? 1) ? 1 : 0;
        $sortOrder = intval($input['sort_order'] ?? 0);
        $titleFontSize = validateTitleFontSize($input);
        $layout = validateCardLayout($input, $kind);
        $ts = now();

        $stmt = $db->prepare("INSERT INTO pcl_cards (name, kind, title, title_font_size, bare, merge_servers, buttons_align, rows_json, buttons_json, enabled, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
        $stmt->execute([$name, $kind, $title, $titleFontSize, $layout['bare'], $layout['merge_servers'], $layout['buttons_align'], $rowsJson, $buttonsJson, $enabled, $sortOrder, $ts, $ts]);

        json_response(['success' => true, 'data' => ['id' => (int)$db->lastInsertId()]]);
    }

    // ---- 更新卡片 ----
    if ($action === 'card_update') {
        requireAdminNode($db, 'pcl');
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            json_response(['success' => false, 'error' => '请用 POST 提交'], 405);
        }
        $input = readInput();
        $id = requireId($input);

        $stmt = $db->prepare("SELECT * FROM pcl_cards WHERE id = ?");
        $stmt->execute([$id]);
        if (!$stmt->fetch()) {
            json_response(['success' => false, 'error' => '卡片不存在'], 404);
        }

        $name = trim((string)($input['name'] ?? ''));
        if ($name === '' || charCount($name) > 100) {
            json_response(['success' => false, 'error' => '内部名称必填且不超过 100 字符'], 400);
        }
        $kind = $input['kind'] ?? 'server';
        if (!in_array($kind, ['server', 'standalone'], true)) {
            json_response(['success' => false, 'error' => '卡片类型必须是 server 或 standalone'], 400);
        }
        $title = (string)($input['title'] ?? '');
        if (charCount($title) > 255) {
            json_response(['success' => false, 'error' => '标题模板不超过 255 字符'], 400);
        }
        $rowsJson = validateRowsJson($input['rows_json'] ?? '[]');
        $buttonsJson = validateButtonsJson($input['buttons_json'] ?? '[]');
        $enabled = intval($input['enabled'] ?? 1) ? 1 : 0;
        $sortOrder = intval($input['sort_order'] ?? 0);
        $titleFontSize = validateTitleFontSize($input);
        $layout = validateCardLayout($input, $kind);

        $stmt = $db->prepare("UPDATE pcl_cards SET name = ?, kind = ?, title = ?, title_font_size = ?, bare = ?, merge_servers = ?, buttons_align = ?, rows_json = ?, buttons_json = ?, enabled = ?, sort_order = ?, updated_at = ? WHERE id = ?");
        $stmt->execute([$name, $kind, $title, $titleFontSize, $layout['bare'], $layout['merge_servers'], $layout['buttons_align'], $rowsJson, $buttonsJson, $enabled, $sortOrder, now(), $id]);

        json_response(['success' => true]);
    }

    // ---- 删除卡片 ----
    if ($action === 'card_delete') {
        requireAdminNode($db, 'pcl');
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            json_response(['success' => false, 'error' => '请用 POST 提交'], 405);
        }
        $id = requireId(readInput());
        $stmt = $db->prepare("DELETE FROM pcl_cards WHERE id = ?");
        $stmt->execute([$id]);
        json_response(['success' => true]);
    }

    // ---- 变量列表 ----
    if ($action === 'var_list') {
        requireAdminNode($db, 'pcl');
        $rows = $db->query("SELECT * FROM pcl_vars ORDER BY sort_order ASC, id ASC")->fetchAll();
        foreach ($rows as &$row) {
            $row['id'] = (int)$row['id'];
            $row['sort_order'] = (int)$row['sort_order'];
            $row['created_at'] = (int)$row['created_at'];
            $row['updated_at'] = (int)$row['updated_at'];
        }
        unset($row);
        json_response(['success' => true, 'data' => $rows]);
    }

    // ---- 新建变量 ----
    if ($action === 'var_create') {
        requireAdminNode($db, 'pcl');
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            json_response(['success' => false, 'error' => '请用 POST 提交'], 405);
        }
        $input = readInput();
        [$varKey, $varLabel, $varValue, $sortOrder] = validateVarInput($input);

        $stmt = $db->prepare("SELECT COUNT(*) FROM pcl_vars WHERE var_key = ?");
        $stmt->execute([$varKey]);
        if ((int)$stmt->fetchColumn() > 0) {
            json_response(['success' => false, 'error' => '键名已存在：' . $varKey], 400);
        }

        $ts = now();
        $stmt = $db->prepare("INSERT INTO pcl_vars (var_key, var_label, var_value, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)");
        $stmt->execute([$varKey, $varLabel, $varValue, $sortOrder, $ts, $ts]);

        json_response(['success' => true, 'data' => ['id' => (int)$db->lastInsertId()]]);
    }

    // ---- 更新变量 ----
    if ($action === 'var_update') {
        requireAdminNode($db, 'pcl');
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            json_response(['success' => false, 'error' => '请用 POST 提交'], 405);
        }
        $input = readInput();
        $id = requireId($input);
        [$varKey, $varLabel, $varValue, $sortOrder] = validateVarInput($input);

        $stmt = $db->prepare("SELECT COUNT(*) FROM pcl_vars WHERE var_key = ? AND id != ?");
        $stmt->execute([$varKey, $id]);
        if ((int)$stmt->fetchColumn() > 0) {
            json_response(['success' => false, 'error' => '键名已存在：' . $varKey], 400);
        }

        $stmt = $db->prepare("UPDATE pcl_vars SET var_key = ?, var_label = ?, var_value = ?, sort_order = ?, updated_at = ? WHERE id = ?");
        $stmt->execute([$varKey, $varLabel, $varValue, $sortOrder, now(), $id]);

        json_response(['success' => true]);
    }

    // ---- 删除变量 ----
    if ($action === 'var_delete') {
        requireAdminNode($db, 'pcl');
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            json_response(['success' => false, 'error' => '请用 POST 提交'], 405);
        }
        $id = requireId(readInput());
        $stmt = $db->prepare("DELETE FROM pcl_vars WHERE id = ?");
        $stmt->execute([$id]);
        json_response(['success' => true]);
    }

    json_response(['success' => false, 'error' => '未知 action'], 400);
} catch (Throwable $e) {
    error_log('pcl.php 错误: ' . $e->getMessage());
    json_response(['success' => false, 'error' => '服务器内部错误'], 500);
}

/** 变量输入校验，返回 [var_key, var_label, var_value, sort_order] */
function validateVarInput($input) {
    $varKey = trim((string)($input['var_key'] ?? ''));
    if (!preg_match('/^[a-zA-Z0-9_]{1,64}$/', $varKey)) {
        json_response(['success' => false, 'error' => '键名只能是字母/数字/下划线，1-64 字符'], 400);
    }
    $varLabel = (string)($input['var_label'] ?? '');
    if (charCount($varLabel) > 100) {
        json_response(['success' => false, 'error' => '说明不超过 100 字符'], 400);
    }
    $varValue = (string)($input['var_value'] ?? '');
    if (charCount($varValue) > 500) {
        json_response(['success' => false, 'error' => '值不超过 500 字符'], 400);
    }
    return [$varKey, $varLabel, $varValue, intval($input['sort_order'] ?? 0)];
}
