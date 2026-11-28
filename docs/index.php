<?php
/**
 * docs/index.php — 指南与文档阅读页
 *
 * /docs/           → 阅读页，未选择文档时正文区提示「请在左侧选择要阅读的文章」
 * /docs/{slug}     → 阅读页，加载指定文档
 *
 * 没有独立的文档列表页；文档列表与本页目录都在左侧边栏，无右侧目录栏。
 * 需要 Apache .htaccess 配置 URL 重写
 */

require_once __DIR__ . '/../api/common.php';

// 从 URL 路径中提取 slug
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$slug = '';

// 匹配 /docs/{slug} 模式
if (preg_match('#^/docs/([a-zA-Z0-9_-]+)/?$#', $path, $m)) {
    $slug = trim($m[1]);
}

$isDetail = $slug !== '';

// 详情页 SEO 数据
$page_title = '指南与文档 — UEMCraft';
$page_desc  = 'UEMCraft 指南与文档——服务器规则、新手教程、建筑指南等。';

if ($isDetail) {
    try {
        $db   = getSiteDb();
        $user = currentUser($db);
        $stmt = $db->prepare("SELECT title, category, required_tags_json FROM docs WHERE slug = :slug AND status = 'published'");
        $stmt->execute([':slug' => $slug]);
        $row = $stmt->fetch();

        // 受限文档对无权者不输出标题（防泄露），与公开文档一致仅在可见时展示
        if ($row && docVisibleTo($row, $user)) {
            $page_title = ($row['title'] ?: '文档') . ' — 指南与文档 — UEMCraft';
        }
    } catch (Throwable $e) {
        error_log('[docs/index.php] ' . $e->getMessage());
    }
}
?>
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1.0">
  <meta name="description" content="<?php echo htmlspecialchars($page_desc, ENT_QUOTES, 'UTF-8'); ?>">
  <meta name="theme-color" content="#213d87">
  <title><?php echo htmlspecialchars($page_title, ENT_QUOTES, 'UTF-8'); ?></title>
  <link rel="icon" href="../favicon.ico" type="images/x-icon">
  <script>
    (function(){
      var t = localStorage.getItem('uemcraft-theme');
      if(!t) t = window.matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', t);
      document.documentElement.style.colorScheme = t;
      var tex = localStorage.getItem('uemcraft-texture');
      if(tex && tex !== 'none'){
        document.documentElement.setAttribute('data-texture', tex);
        var s = document.createElement('style');
        s.id = 'texture-style';
        s.textContent = 'body::after{background-image:url(/assets/img/background_textures/'+tex+'.png);}';
        document.head.appendChild(s);
      }
    })();
  </script>
  <link rel="stylesheet" href="/css/tokens.css?v=c6052a9">
  <link rel="stylesheet" href="/css/base.css?v=c6052a9">
  <link rel="stylesheet" href="/css/layout.css?v=c6052a9">
  <link rel="stylesheet" href="/css/components.css?v=c6052a9">
  <link rel="stylesheet" href="/css/pages.css?v=c6052a9">
</head>
<body class="docs-detail">

<script src="/js/components-header.js?v=c6052a9"></script>
<a href="#main" class="skip-link">跳转到主内容</a>

<!-- ====== Main ====== -->
<main id="main">

<!-- 阅读页：左侧文档列表 + 正文 + 右侧本页目录（三栏，参考 VitePress） -->
<div class="docs-layout" data-current-slug="<?php echo htmlspecialchars($slug, ENT_QUOTES, 'UTF-8'); ?>">

  <!-- 左侧边栏：只放文档列表 -->
  <aside class="docs-sidebar" id="docsSidebar">
    <div class="docs-sidebar-header">
      <a href="/docs/" class="docs-sidebar-title">指南与文档</a>
    </div>
    <button class="docs-sidebar-toggle" id="docsSidebarToggle" aria-label="展开文档列表" aria-expanded="false">
      <span>文档目录</span>
      <span class="docs-sidebar-toggle-icon">▼</span>
    </button>
    <div class="docs-sidebar-scroll" id="docsSidebarScroll">
      <nav class="docs-sidebar-nav" id="docsSidebarNav" aria-label="文档列表">
        <div class="docs-sidebar-loading">加载中…</div>
      </nav>
    </div>
  </aside>

  <!-- 主内容区 -->
  <article class="docs-content">
    <div class="docs-breadcrumb">
      <a href="/docs/">指南与文档</a> <span>/</span>
      <span id="docsCrumb"><?php echo $isDetail ? '加载中…' : '未选择文档'; ?></span>
    </div>
    <div class="docs-body" id="docsBody"><?php if (!$isDetail): ?>
      <div class="docs-empty">
        <div class="docs-empty-mark" aria-hidden="true">文</div>
        <p class="docs-empty-title">请在左侧选择要阅读的文章</p>
        <p class="docs-empty-hint">左侧按分类列出了全部指南与文档。选定后这里显示正文，右侧会自动生成本页目录。</p>
      </div>
    <?php endif; ?></div>
    <div class="docs-footer-nav" id="docsFooterNav"></div>
  </article>

  <!-- 右侧：本页目录（由 js/docs.js 依据正文的 h2/h3 生成） -->
  <aside class="docs-outline is-empty" id="docsOutline" aria-label="本页目录">
    <div class="docs-outline-title">本页目录</div>
    <button class="docs-outline-toggle" id="docsOutlineToggle" aria-expanded="false" aria-controls="docsToc">
      <span>本页目录</span>
      <span class="docs-outline-toggle-icon">▼</span>
    </button>
    <nav class="docs-toc" id="docsToc"></nav>
  </aside>

</div>

</main>

<script src="/js/components-footer.js?v=c6052a9"></script>

<!-- Markdown 引擎 -->
<script defer src="/js/marked.umd.js?v=c6052a9"></script>
<script defer src="/js/utils.js?v=c6052a9"></script>
<script defer src="/js/cjk-spacing.js?v=c6052a9"></script>
<script defer src="/js/code-highlight.js?v=c6052a9"></script>

<!-- 全局交互脚本 -->
<script defer src="/js/nav.js?v=c6052a9"></script>
<script defer src="/js/page-transition.js?v=c6052a9"></script>
<script defer src="/js/theme.js?v=c6052a9"></script>
<script defer src="/js/reveal.js?v=c6052a9"></script>

<!-- 图片查看器（与作品页共用） -->
<script defer src="/js/lightbox.js?v=c6052a9"></script>

<!-- 文档页面逻辑 -->
<script defer src="/js/docs.js?v=c6052a9"></script>

<?php if ($isDetail): ?>
<script>
  window.__DOCS_SLUG__ = '<?php echo addslashes($slug); ?>';
</script>
<?php endif; ?>

</body>
</html>
