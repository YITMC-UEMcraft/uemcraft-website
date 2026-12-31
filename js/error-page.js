/* 错误页的随机提示与漂浮像素。装饰方块避开中间的文字和操作。 */
(function () {
  'use strict';

  const box = document.querySelector('.error-page > div');
  const messages = box.id === 'd403' ? [
    '你没有进入这个领地的权限。<br>——领地插件提示：此区域仅对主人与信任者开放。',
    '冒险模式不允许访问这里。<br>你需要 OP 权限。',
    '这里被屏障方块挡住了。<br>此区块仅对管理员开放。',
    '基岩挡住了去路。<br>在生存模式下，你无法破坏它。',
    '白名单检查失败。<br>你的名字不在这份名单上。',
    '权限节点缺失：uemcraft.access<br>请联系管理员。',
    '这块地已被圈地。<br>请输入 /res tp，或联系领地主人。',
    '这里不是冒险地图的出生点。<br>此区域禁止进入。',
  ] : [
    '边境之地……<br>很久以前，岩石之令曾到访过此地。',
    '嘶嘶嘶……嘭！<br>苦力怕刚刚经过这里，什么都没留下。',
    '这里只有虚空。<br>下方是基岩，上方是星星，中间什么都没有。',
    '区块加载失败<br>你的种子码没问题吗？',
    '末影人搬走了这个页面。<br>它大概被放到了某个遥远的地方。',
    '这个坐标的方块不存在。<br>试试 /tp @p 回到安全区域？',
    '你掉进了未加载的区块。<br>服务器还在生成地形，请稍后再来。',
    '这石头脆脆的？<br>……原来是被蠹虫蚀掉了。',
  ];
  box.querySelector('p').innerHTML = messages[Math.floor(Math.random() * messages.length)];

  const colors = ['primary', 'accent-1', 'accent-4', 'gold', 'red', 'ok'];
  for (let i = 0; i < 12; i++) {
    const block = document.createElement('span');
    block.className = 'd404-block';
    block.style.width = block.style.height = 6 + Math.floor(Math.random() * 15) + 'px';
    block.style.background = 'var(--c-' + colors[i % colors.length] + ')';
    block.style.left = (i % 2 ? 78 : 0) + Math.random() * 20 + '%';
    block.style.top = Math.random() * 100 + '%';
    block.style.animationDelay = -Math.random() * 4 + 's';
    block.style.animationDuration = 4 + Math.random() * 5 + 's';
    box.appendChild(block);
  }
})();
