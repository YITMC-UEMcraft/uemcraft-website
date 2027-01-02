<?php
/**
 * news/index.php — 新闻路由
 *
 * /news/           → 列表页
 * /news/{slug}     → 详情页
 *
 * 需要 Apache .htaccess 配置 URL 重写
 */

require_once __DIR__ . '/../api/common.php';

// 从 URL 路径中提取 slug
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$slug = '';

// 匹配 /news/{slug} 模式
if (preg_match('#^/news/([a-zA-Z0-9_-]+)/?$#', $path, $m)) {
    $slug = trim($m[1]);
}

$isDetail = $slug !== '';

// 详情页 SEO 数据
$page_title   = '资讯动态 — UEMCraft';
$page_desc    = 'UEMCraft 资讯动态——应急管理大学 Minecraft 同好会的最新消息与公告。';
$page_image   = '';
$page_url     = 'https://uemcraft.cn/news/' . ($slug ? urlencode($slug) : '');
$article_date = '';
$article_author = '';
$article_tags = [];

if ($isDetail) {
    try {
        $db   = getSiteDb();
        $stmt = $db->prepare("SELECT title, slug, excerpt, cover, author, tags, date FROM news WHERE slug = :slug AND status = 'published'");
        $stmt->execute([':slug' => $slug]);
        $row = $stmt->fetch();

        if ($row) {
            $page_title     = ($row['title'] ?: '文章') . ' — 资讯动态 — UEMCraft';
            $page_desc      = $row['excerpt'] ?: $page_desc;
            $page_image     = $row['cover'] ?? '';
            $article_date   = $row['date'] ?? '';
            $article_author = $row['author'] ?? '';
            $article_tags   = json_decode($row['tags'] ?? '[]', true) ?: [];
        }
    } catch (Throwable $e) {
        error_log('[news/index.php] ' . $e->getMessage());
    }
}

// 绝对图片 URL
$abs_image = '';
if ($page_image !== '') {
    $abs_image = strpos($page_image, 'http') === 0 ? $page_image : 'https://uemcraft.cn' . $page_image;
}

// ISO 日期
$iso_date = $article_date ? $article_date . 'T00:00:00+08:00' : '';
?>
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1.0">
  <meta name="description" content="<?php echo htmlspecialchars($page_desc, ENT_QUOTES, 'UTF-8'); ?>">
  <meta name="theme-color" content="#213d87">
  <meta name="robots" content="index, follow">
  <title><?php echo htmlspecialchars($page_title, ENT_QUOTES, 'UTF-8'); ?></title>
  <link rel="canonical" href="https://uemcraft.cn/news/<?php echo $slug ? urlencode($slug) : ''; ?>">

<?php if ($isDetail): ?>
  <!-- JSON-LD 结构化数据 -->
  <script type="application/ld+json">
  <?php
  $ld = [
      '@context' => 'https://schema.org',
      '@type'    => 'NewsArticle',
      'headline' => $page_title,
      'description' => $page_desc,
      'mainEntityOfPage' => ['@type' => 'WebPage', '@id' => $page_url],
      'publisher' => [
          '@type' => 'Organization',
          'name'  => 'UEMCraft',
          'logo'  => ['@type' => 'ImageObject', 'url' => 'https://uemcraft.cn/assets/img/logo-256.webp'],
      ],
  ];
  if ($iso_date) $ld['datePublished'] = $iso_date;
  if ($article_author) $ld['author'] = ['@type' => 'Person', 'name' => $article_author];
  if ($abs_image) $ld['image'] = $abs_image;
  if ($article_tags) $ld['keywords'] = implode(', ', $article_tags);
  echo json_encode($ld, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
  ?>
  </script>
<?php endif; ?>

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
  <link rel="stylesheet" href="/css/tokens.css?v=4eb0cd5">
  <link rel="stylesheet" href="/css/base.css?v=4eb0cd5">
  <link rel="stylesheet" href="/css/layout.css?v=4eb0cd5">
  <link rel="stylesheet" href="/css/components.css?v=4eb0cd5">
  <link rel="stylesheet" href="/css/pages.css?v=4eb0cd5">
  <link rel="stylesheet" href="/css/content-pages.css?v=9e796cd">
</head>
<body>

<script src="/js/components-header.js?v=4eb0cd5"></script>
<a href="#main" class="skip-link">跳转到主内容</a>

<!-- ====== Main ====== -->
<main id="main" class="news-page">

<?php if ($isDetail): ?>
<!-- 文章详情页 -->
<article class="news-article" aria-labelledby="articleTitle">
  <header class="container news-heading">
    <nav class="breadcrumb" aria-label="面包屑">
      <a href="/index.html">首页</a> <span>/</span> <a href="/news/">资讯动态</a> <span>/</span> <span id="articleCrumb" aria-current="page">加载中…</span>
    </nav>
    <h1 id="articleTitle">资讯动态</h1>
    <p class="hero-sub" id="articleSub">加载中…</p>
    <div class="article-meta" id="articleMeta" style="display:none;"></div>
    <figure id="articleCover" hidden>
      <button type="button" aria-label="放大查看封面" aria-haspopup="dialog" title="放大查看封面">
        <img alt="" fetchpriority="high">
      </button>
      <figcaption></figcaption>
    </figure>
  </header>

  <div class="container article-container">
    <div class="article-body" id="articleContent"></div>
    <div class="article-return">
      <a href="/news/" class="btn btn-outline">← 返回资讯列表</a>
    </div>
  </div>
</article>
<dialog id="coverPreview" class="lightbox" aria-label="封面预览">
  <button type="button" class="lightbox-close" aria-label="关闭"></button>
  <div class="lightbox-body"><img class="lightbox-img" alt=""></div>
</dialog>

<?php else: ?>
<!-- 新闻列表页 -->
<header class="container news-heading">
  <nav class="breadcrumb" aria-label="面包屑">
    <a href="/index.html">首页</a> <span>/</span> <span aria-current="page">资讯动态</span>
  </nav>
  <h1>资讯动态</h1>
  <p class="hero-sub">关注 UEMCraft 的最新消息与公告</p>
</header>
<div class="container news-feed">
  <div id="newsList"></div>
</div>
<?php endif; ?>

</main>

<script src="/js/components-footer.js?v=4eb0cd5"></script>

<!-- Markdown 引擎：marked.js（自托管，零依赖，避免 CDN 阻塞） -->
<?php if ($isDetail): ?>
<script defer src="/js/marked.umd.js?v=4eb0cd5"></script>
<?php endif; ?>

<!-- 内容数据与渲染 -->
<script defer src="/js/utils.js?v=4eb0cd5"></script>
<script defer src="/js/cjk-spacing.js?v=4eb0cd5"></script>
<?php if ($isDetail): ?>
<script defer src="/js/code-highlight.js?v=4eb0cd5"></script>
<script defer src="/js/lightbox.js?v=4eb0cd5"></script>
<?php endif; ?>
<script defer src="/js/content.js?v=9e796cd"></script>

<!-- 全局交互脚本 -->
<script defer src="/js/nav.js?v=4eb0cd5"></script>
<script defer src="/js/page-transition.js?v=4eb0cd5"></script>
<script defer src="/js/theme.js?v=4eb0cd5"></script>
<script defer src="/js/reveal.js?v=4eb0cd5"></script>

<?php if ($isDetail): ?>
<!-- 传递 slug 给前端 -->
<script>
  window.__NEWS_SLUG__ = '<?php echo addslashes($slug); ?>';
</script>
<?php endif; ?>

</body>
</html>
