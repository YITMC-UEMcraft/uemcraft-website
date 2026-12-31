/* ============================================================
   components-footer.js — 共享组件：页脚
   放在 </main> 后，同步注入 footer + 回到顶部按钮。
   ============================================================ */
(function () {
  'use strict';

  function renderFooter() {
    var html = '';
    html += '<footer class="site-footer" role="contentinfo">';
    html += '<div class="footer-grid">';

    // 品牌区
    html += '<div class="footer-brand">';
    html += '<div class="footer-logo"><img src="/assets/img/logo-256.webp" alt="UEMCraft" width="36" height="36"><span>应急管理大学<br>Minecraft 同好会</span></div>';
    html += '<p>以 Minecraft 为平台，建设校园数字复原与创作社区。MUA 成员组织。</p>';
    html += '<div class="footer-badges">';
    html += '<a href="/index.html" class="footer-badge">UEMCraft</a>';
    html += '<a href="https://www.mualliance.cn/" target="_blank" rel="noopener" class="footer-badge">MUA</a>';
    html += '</div></div>';

    // 链接分区
    html += '<div class="footer-links">';

    html += '<div class="footer-col"><h4>快速链接</h4><ul>';
    var footerLinks = [
      ['/index.html', '首页'],
      ['/about.html', '关于我们'],
      ['/join.html', '加入我们'],
      ['/events.html', '活动中心'],
      ['/gallery/', '作品展示'],
      ['/parkour/', '跑酷排行'],
      ['/news/', '资讯动态'],
      ['/docs/', '指南与文档'],
      ['/wall/', '留言墙'],
      ['/donors/', '捐赠者']
    ];
    for (var i = 0; i < footerLinks.length; i++) {
      html += '<li><a href="' + footerLinks[i][0] + '">' + footerLinks[i][1] + '</a></li>';
    }
    html += '</ul></div>';

    html += '<div class="footer-col"><h4>联系方式</h4><ul>';
    html += '<li><a href="https://qm.qq.com/q/VYDnv3ZJwC" target="_blank" class="footer-contact-link" rel="noopener"><span class="iconfont icon-QQ" aria-hidden="true"></span> QQ</a></li>';
    html += '<li><a href="https://pd.qq.com/s/94uyddngr" target="_blank" class="footer-contact-link" rel="noopener"><span class="iconfont icon-qqchannel" aria-hidden="true"></span> QQ 频道</a></li>';
    html += '<li><a href="https://space.bilibili.com/3546888496221012" target="_blank" class="footer-contact-link" rel="noopener"><span class="iconfont icon-bilibili-fill" aria-hidden="true"></span> Bilibili</a></li>';
    html += '<li><a href="https://v.douyin.com/Q44xZngm3ls/" target="_blank" class="footer-contact-link" rel="noopener"><span class="iconfont icon-douyin" aria-hidden="true"></span> 抖音</a></li>';
    html += '</ul></div>';

    html += '<div class="footer-col"><h4>相关链接</h4><ul>';
    html += '<li><a href="https://www.yitmc.cn" target="_blank" rel="noopener">燕理 MC 玩家创作协会</a></li>';
    html += '<li><a href="https://www.mualliance.cn/" target="_blank" rel="noopener">MUA 高校联盟</a></li>';
    html += '<li><a href="https://skin.uemcraft.cn/" target="_blank" rel="noopener">YIT &amp; UEM 皮肤站</a></li>';
    html += '<li><a href="https://www.ncist.edu.cn/" target="_blank" rel="noopener">应急管理大学</a></li>';
    html += '</ul></div>';

    html += '</div></div>';

    // 底部：居中单列，三行
    html += '<div class="footer-bottom">';
    html += '<p class="fb-copy"><span class="copy-sym">&copy;</span> <span id="year"></span> 应急管理大学 Minecraft 同好会 - UEMCraft</p>';
    html += '<p class="fb-beian" data-no-cjk>';
    html += '<a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener">赣ICP备2026018930号</a>';
    html += '<span class="footer-sep" aria-hidden="true"></span>';
    html += '<a href="https://beian.mps.gov.cn/" target="_blank" rel="noopener" class="beian-icon" data-no-cjk><img src="/assets/img/备案图标.png" alt="" style="height:14px;width:auto;">赣公网安备 36072102000273号</a>';
    html += '</p>';
    html += '<p class="fb-trademark"><a href="https://www.minecraft.net/zh-hans" target="_blank" rel="noopener">Minecraft</a> 是微软公司的商标<br>本站为社群非商业用途</p>';
    html += '</div></footer>';

    // 回到顶部
    html += '<button class="back-to-top" aria-label="回到顶部" title="回到顶部">↑</button>';

    document.write(html);
  }

  renderFooter();
})();
