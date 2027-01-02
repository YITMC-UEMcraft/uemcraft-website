/* ============================================================
   wall.js — 留言墙前端交互
   ============================================================ */

(function() {
  'use strict';

  var API_URL = '../api/wall.php';
  var LIMIT = 20;

  var form = document.getElementById('wallForm');
  var nameInput = document.getElementById('wallName');
  var loginLink = document.getElementById('wallLogin');
  var accountId = 0;
  var contentInput = document.getElementById('wallContent');
  var charCount = document.getElementById('charCount');
  var submitBtn = document.getElementById('submitBtn');
  var formMessage = document.getElementById('formMessage');
  var wallList = document.getElementById('wallList');
  var totalCount = document.getElementById('totalCount');
  var pagination = document.getElementById('wallPagination');
  var prevBtn = document.getElementById('prevPage');
  var nextBtn = document.getElementById('nextPage');
  var pageInfo = document.getElementById('pageInfo');

  var currentPage = 1;
  var totalPages = 1;
  var pendingList;
  var messageTimer;

  /* ---- Helpers ---- */
  function pad(n) { return n < 10 ? '0' + n : n; }

  function formatDate(ts) {
    var d = new Date(ts * 1000);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function escapeHtml(text) {
    var div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  function showFormMessage(msg, type) {
    clearTimeout(messageTimer);
    formMessage.textContent = msg;
    formMessage.className = 'wall-form-message is-' + (type || 'info');
    if (msg) {
      messageTimer = setTimeout(function() {
        formMessage.textContent = '';
        formMessage.className = 'wall-form-message';
      }, 5000);
    }
  }

  function setLoading(isLoading) {
    submitBtn.disabled = isLoading;
    submitBtn.textContent = isLoading ? '发送中…' : '发表留言';
  }

  /* ---- Character count ---- */
  if (contentInput && charCount) {
    contentInput.addEventListener('input', function() {
      var len = contentInput.value.length;
      charCount.textContent = len;
      charCount.classList.toggle('is-max', len >= 500);
    });
  }

  /* ---- Fetch messages ---- */
  function loadMessages(page, moveToList) {
    page = page || 1;
    pagination.style.display = 'none';
    wallList.innerHTML = '<div class="wall-loading" role="status">正在加载留言…</div>';
    if (moveToList) {
      var heading = document.getElementById('messagesTitle');
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({ block: 'start' });
    }

    function failed(error) {
      wallList.innerHTML = '<div class="wall-empty" role="alert">' + escapeHtml(error || '加载失败') +
        ' <button type="button" class="btn btn-ghost btn-sm">重试</button></div>';
      wallList.querySelector('button').onclick = function() { loadMessages(page, true); };
    }

    var xhr = new XMLHttpRequest();
    if (pendingList) {
      pendingList.onreadystatechange = null;
      pendingList.abort();
    }
    pendingList = xhr;
    xhr.open('GET', API_URL + '?action=list&page=' + page + '&limit=' + LIMIT, true);
    xhr.onreadystatechange = function() {
      if (xhr.readyState !== 4) return;
      pendingList = null;
      if (xhr.status !== 200) return failed();
      try {
        var res = JSON.parse(xhr.responseText);
        if (!res.success) return failed(res.error);
        if (res.pages > 0 && page > res.pages) return loadMessages(res.pages, moveToList);
        currentPage = res.page;
        totalPages = res.pages;
        totalCount.textContent = res.total;
        document.getElementById('wallTotal').hidden = false;
        renderMessages(res.data);
        renderPagination();
      } catch (e) {
        failed();
      }
    };
    xhr.send();
  }

  function renderMessages(data) {
    if (!data || data.length === 0) {
      wallList.innerHTML = '<div class="wall-empty">还没有留言，来做第一个留言的人吧！</div>';
      return;
    }

    var frag = document.createDocumentFragment();
    data.forEach(function(item) {
      var card = document.createElement('div');
      card.className = 'wall-card';
      card.innerHTML =
        '<div class="wall-card-header">' +
          '<span class="wall-card-name">' + escapeHtml(item.name) + '</span>' +
          '<time class="wall-card-time" datetime="' + formatDate(item.created_at) + '" title="' + formatDate(item.created_at) + '">' + formatDate(item.created_at) + '</time>' +
        '</div>' +
        '<div class="wall-card-body">' + escapeHtml(item.content).replace(/\n/g, '<br>') + '</div>';
      frag.appendChild(card);
    });
    wallList.innerHTML = '';
    wallList.appendChild(frag);
  }

  function renderPagination() {
    pagination.style.display = totalPages > 1 ? '' : 'none';
    prevBtn.disabled = currentPage <= 1;
    nextBtn.disabled = currentPage >= totalPages;
    pageInfo.textContent = currentPage + ' / ' + totalPages;
  }

  /* ---- Pagination events ---- */
  if (prevBtn) {
    prevBtn.addEventListener('click', function() {
      if (currentPage > 1) {
        loadMessages(currentPage - 1, true);
      }
    });
  }
  if (nextBtn) {
    nextBtn.addEventListener('click', function() {
      if (currentPage < totalPages) {
        loadMessages(currentPage + 1, true);
      }
    });
  }

  /* ---- Submit form ---- */
  if (form) {
    function setAccount(account) {
      accountId = account ? account.id : 0;
      document.getElementById('wallNameLabel').textContent = accountId ? '皮肤站昵称' : '游客昵称';
      loginLink.hidden = !!accountId;
      if (accountId) {
        var nickname = (account.nickname || '').trim() || '皮肤站用户';
        nameInput.value = Array.from(nickname).slice(0, 20).join('');
      } else if (nameInput.readOnly) {
        nameInput.value = '';
      }
      nameInput.readOnly = !!accountId;
      setInvalid(nameInput, false);
    }

    // 仅在当前标签页跨登录跳转保留正文，返回后立即移除，不自动发表。
    var draftKey = 'uemcraft-wall-login-draft';
    loginLink.addEventListener('click', function() {
      try { sessionStorage.setItem(draftKey, contentInput.value); } catch (e) {}
    });
    try {
      var draft = sessionStorage.getItem(draftKey);
      sessionStorage.removeItem(draftKey);
      if (draft && !contentInput.value) {
        contentInput.value = draft;
        contentInput.dispatchEvent(new Event('input'));
      }
    } catch (e) {}

    submitBtn.disabled = true;
    Promise.resolve(window.UEMHeaderAccount).then(function(account) {
      setAccount(account);
      submitBtn.disabled = false;
    });

    form.addEventListener('submit', function(e) {
      e.preventDefault();
      if (submitBtn.disabled) return;

      var name = (nameInput.value || '').trim();
      var content = (contentInput.value || '').trim();
      setInvalid(nameInput, !accountId && (Array.from(name).length < 2 || name.length > 20));
      setInvalid(contentInput, !content || content.length > 500);
      var invalid = form.querySelector('[aria-invalid="true"]');
      if (invalid) return invalid.focus();

      setLoading(true);
      showFormMessage('');

      var xhr = new XMLHttpRequest();
      xhr.open('POST', API_URL + '?action=post', true);
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.onreadystatechange = function() {
        if (xhr.readyState !== 4) return;
        setLoading(false);

        try {
          var res = JSON.parse(xhr.responseText);
          if (res.success) {
            var status = res.data && res.data.status;
            if (status === 'hidden') {
              showFormMessage('留言已提交，审核通过后将展示', 'info');
            } else {
              showFormMessage('留言发表成功！', 'success');
            }
            if (nameInput.value.trim() === name && contentInput.value.trim() === content) {
              contentInput.value = '';
              if (!accountId) nameInput.value = '';
              charCount.textContent = '0';
              charCount.classList.remove('is-max');
            }
            loadMessages(1);
          } else if (xhr.status === 409) {
            setAccount(res.account);
            showFormMessage(res.error, 'info');
          } else {
            showFormMessage(res.error || '发表失败，请稍后重试', 'error');
          }
        } catch (e) {
          showFormMessage('网络错误，请稍后重试', 'error');
        }
      };
      var payload = { account_id: accountId, content: content };
      if (!accountId) payload.name = name;
      xhr.send(JSON.stringify(payload));
    });

    // Clear error on input
    function setInvalid(el, invalid) {
      el.classList.toggle('is-error', invalid);
      el.setAttribute('aria-invalid', String(invalid));
    }
    nameInput.addEventListener('input', function() { setInvalid(nameInput, false); });
    contentInput.addEventListener('input', function() { setInvalid(contentInput, false); });
  }

  /* ---- Init ---- */
  loadMessages(1);
})();
