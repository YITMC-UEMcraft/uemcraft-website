/* 加入我们页。常见问题由原生 details 折叠。 */
(function () {
  const button = document.getElementById('copyGroup');
  const number = document.getElementById('groupNumber').textContent.trim();
  let reset;
  button.addEventListener('click', async () => {
    try {
      await window.UEMUtils.copyText(number);
      button.textContent = '已复制';
      clearTimeout(reset);
      reset = setTimeout(() => { button.textContent = '复制群号'; }, 2000);
    } catch (error) {
      prompt('请手动复制 QQ 群号', number);
    }
  });
})();
