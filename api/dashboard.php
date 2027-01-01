<?php
/** GET /api/dashboard.php — 仅返回本账号可管理的模块概览和最近编辑的内容。 */
require_once __DIR__ . '/common.php';

header('Cache-Control: private, no-store');
try {
    $db = getSiteDb();
    $user = requireUser($db);
    if (!in_array($user['role'], ['admin', 'super_admin'], true)) {
        json_response(['success' => false, 'error' => '需要管理员权限'], 403);
    }

    $perms = userPermissions($user);
    $stats = [];
    $recent = [];
    $failed = [];
    // 表名来自固定映射。各模块分别取前 6 条，再由客户端合并或按类型查看。
    foreach (['news', 'events', 'works', 'docs'] as $node) {
        if (!in_array($node, $perms, true)) continue;
        try {
            $counts = ['total' => 0];
            foreach ($db->query("SELECT status, COUNT(*) AS n FROM $node GROUP BY status") as $row) {
                $counts[$row['status']] = (int) $row['n'];
                $counts['total'] += (int) $row['n'];
            }
            $stmt = $db->query("SELECT id, title, status, updated_at FROM $node ORDER BY updated_at DESC, id DESC LIMIT 6");
            $recent[$node] = $stmt->fetchAll();
            $stats[$node] = $counts;
        } catch (Throwable $e) {
            $failed[] = $node;
            error_log("[dashboard/$node] " . $e->getMessage());
        }
    }

    // 不加载留言正文、捐赠金额、用户信息或服务器地址。
    $tables = [
        'archives' => 'archives',
        'wall' => 'messages', 'donations' => 'donations', 'parkour' => 'parkour_maps',
        'servers' => 'servers', 'pcl' => 'pcl_cards', 'stats' => 'site_stats', 'timeline' => 'timeline_events',
    ];
    if ($user['role'] === 'super_admin') $tables['users'] = 'users';
    foreach ($tables as $node => $table) {
        if ($node !== 'users' && !in_array($node, $perms, true)) continue;
        try {
            $source = $node === 'wall' ? getWallDb() : $db;
            if ($node === 'donations') {
                $stmt = $db->prepare("SELECT COUNT(*) AS total, COUNT(CASE WHEN month = ? THEN 1 END) AS monthly FROM donations");
                $month = (new DateTimeImmutable('now', new DateTimeZone('Asia/Shanghai')))->format('Y-m');
                $stmt->execute([$month]);
                $stats[$node] = array_map('intval', $stmt->fetch());
            } else {
                $stats[$node] = ['total' => (int) $source->query("SELECT COUNT(*) FROM $table")->fetchColumn()];
            }
        } catch (Throwable $e) {
            $failed[] = $node;
            error_log("[dashboard/$node] " . $e->getMessage());
        }
    }
    json_response(['success' => true, 'data' => ['stats' => $stats, 'recent' => $recent, 'failed' => $failed]]);
} catch (Throwable $e) {
    error_log('[dashboard] ' . $e->getMessage());
    json_response(['success' => false, 'error' => '无法加载仪表盘，请稍后重试'], 500);
}
