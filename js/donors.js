/* 只显示公开昵称。统计按全部捐赠人次计算，名单按月合并相同昵称。 */
(function () {
  'use strict';

  const list = document.getElementById('donorList');
  const status = document.getElementById('donorStatus');
  const year = document.getElementById('donorYear');
  const groups = new Map();

  function renderMonths() {
    const months = document.createDocumentFragment();
    for (const [month, names] of groups) {
      if (year.value && !month.startsWith(year.value + '-')) continue;
      const block = document.createElement('section');
      block.className = 'donor-month';
      block.innerHTML = '<div class="donor-month-head"><h3 class="donor-month-title"></h3>'
        + '<span class="donor-month-count"></span></div><ul class="donor-chips"></ul>';
      const [y, m] = month.split('-');
      block.querySelector('h3').textContent = y + ' 年 ' + Number(m) + ' 月';
      block.querySelector('.donor-month-count').textContent = names.size + ' 人';
      const chips = block.querySelector('ul');
      for (const name of names) {
        const chip = document.createElement('li');
        chip.className = 'donor-chip';
        const label = document.createElement('span');
        label.textContent = name;
        chip.appendChild(label);
        chips.appendChild(chip);
      }
      months.appendChild(block);
    }
    list.replaceChildren(months);
  }

  async function load() {
    status.textContent = '正在加载捐赠名单…';
    try {
      const response = await fetch('/api/donations.php?action=list');
      const json = await response.json();
      if (!response.ok || !json.success || !Array.isArray(json.data)) throw new Error();

      const now = new Date();
      const current = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
      const years = new Set();
      let thisMonth = 0;
      // 接口已按年月倒序排列，Map 和 Set 保留原次序。
      for (const { month, donor_name } of json.data) {
        if (month === current) thisMonth++;
        years.add(month.slice(0, 4));
        if (!groups.has(month)) groups.set(month, new Set());
        groups.get(month).add(donor_name);
      }
      document.getElementById('statTotal').textContent = json.data.length;
      document.getElementById('statMonths').textContent = groups.size;
      document.getElementById('statThisMonth').textContent = thisMonth;
      status.hidden = groups.size > 0;
      if (!groups.size) {
        status.textContent = '暂无捐赠记录，敬请期待';
        return;
      }
      if (years.size > 1) {
        for (const value of years) year.add(new Option(value + ' 年', value));
        year.hidden = false;
      }
      renderMonths();
    } catch (err) {
      status.hidden = false;
      status.innerHTML = '捐赠名单加载失败 <button class="btn btn-ghost btn-sm">重新加载</button>';
      status.querySelector('button').addEventListener('click', load);
    }
  }

  year.addEventListener('change', renderMonths);
  load();
})();
