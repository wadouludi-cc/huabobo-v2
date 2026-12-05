/**
 * 「数字化体验 → 开始体验」入口的创作需求弹窗
 *
 * 和「我的 → 新增作品」用的是同一套弹窗样式与同一份本地存储（zjs.studioBrief.v1），
 * 填完直接进 DIY 工作台，作品名称、需求都会带过去，进工作台后「操作提示」里常驻显示。
 */
(function () {
  'use strict';

  var STUDIO_BRIEF_KEY = 'zjs.studioBrief.v1';
  var CHIPS = [
    { label: '喜庆红金', phrase: '喜欢喜庆的红金配色' },
    { label: '传统纹样', phrase: '想要传统吉祥纹样' },
    { label: '卡通可爱', phrase: '想要卡通可爱的风格' },
    { label: '多层立体', phrase: '希望做成多层立体的' },
    { label: '加小动物', phrase: '想加小动物造型' },
    { label: '加花卉', phrase: '想加花卉元素' }
  ];

  var html =
    '<div id="start-brief-dialog" class="profile-dialog" aria-hidden="true">' +
    '<div class="profile-dialog__panel profile-brief-dialog__panel" role="dialog" aria-labelledby="start-brief-title">' +
    '<h3 id="start-brief-title" class="profile-dialog__title">新增作品 · 先说说你的想法</h3>' +
    '<p class="profile-dialog__desc">写下这个作品喜欢什么、要什么特殊元素、想再加点什么。进入 DIY 工作台后，这段需求会一直显示在「操作提示」里，照着捏就行。</p>' +
    '<label class="profile-dialog__field"><span>作品名称</span>' +
    '<input id="start-brief-name" type="text" maxlength="30" class="profile-dialog__input" placeholder="给作品起个名字，例：春日暖阳" autocomplete="off">' +
    '</label>' +
    '<label class="profile-dialog__field"><span>作品需求</span>' +
    '<textarea id="start-brief-input" rows="5" maxlength="200" class="profile-dialog__input" placeholder="例：想做一个寿桃主题的花饽饽，喜欢喜庆的红金配色，希望有盘绕的桃枝和两只小喜鹊，底座再加一圈小福字。"></textarea>' +
    '</label>' +
    '<div class="profile-brief-chips" aria-label="常用需求，点一下加入">' +
    CHIPS.map(function (c) {
      return (
        '<button type="button" class="profile-brief-chip" data-phrase="' +
        c.phrase +
        '">' +
        c.label +
        '</button>'
      );
    }).join('') +
    '</div>' +
    '<div class="profile-brief-meta">' +
    '<span id="start-brief-error" class="profile-brief-error" role="alert"></span>' +
    '<span class="profile-brief-count"><b id="start-brief-count">0</b>/200</span>' +
    '</div>' +
    '<div class="profile-dialog__actions">' +
    '<button type="button" id="start-brief-cancel" class="btn btn-outline">取消</button>' +
    '<button type="button" id="start-brief-confirm" class="btn btn-primary">完成，进入工作台</button>' +
    '</div></div></div>';

  var dialog = null;

  function els() {
    return {
      dialog: dialog,
      name: document.getElementById('start-brief-name'),
      input: document.getElementById('start-brief-input'),
      error: document.getElementById('start-brief-error'),
      count: document.getElementById('start-brief-count'),
      confirm: document.getElementById('start-brief-confirm'),
      cancel: document.getElementById('start-brief-cancel')
    };
  }

  function updateCount() {
    var e = els();
    if (e.count && e.input) e.count.textContent = String(e.input.value.length);
  }

  function syncChips() {
    var e = els();
    if (!e.input) return;
    var text = e.input.value;
    dialog.querySelectorAll('.profile-brief-chip').forEach(function (chip) {
      var phrase = chip.getAttribute('data-phrase') || '';
      chip.classList.toggle('is-active', !!phrase && text.indexOf(phrase) >= 0);
    });
  }

  function open() {
    var e = els();
    if (!e.dialog) return;
    /* 之前填过就接着改，不覆盖用户内容 */
    if (e.input && !e.input.value) {
      try {
        var raw = localStorage.getItem(STUDIO_BRIEF_KEY);
        var data = raw ? JSON.parse(raw) : null;
        if (data && data.text) e.input.value = String(data.text).slice(0, 200);
        if (data && data.title && e.name && !e.name.value) {
          e.name.value = String(data.title).slice(0, 30);
        }
      } catch (err) {}
    }
    if (e.error) e.error.textContent = '';
    updateCount();
    syncChips();
    e.dialog.classList.add('is-open');
    e.dialog.setAttribute('aria-hidden', 'false');
    if (e.input) {
      e.input.focus();
      var len = e.input.value.length;
      try {
        e.input.setSelectionRange(len, len);
      } catch (err) {}
    }
  }

  function close() {
    var e = els();
    if (!e.dialog) return;
    e.dialog.classList.remove('is-open');
    e.dialog.setAttribute('aria-hidden', 'true');
    if (e.confirm) {
      e.confirm.disabled = false;
      e.confirm.textContent = '完成，进入工作台';
    }
  }

  function confirmStart() {
    var e = els();
    var text = e.input ? e.input.value.trim() : '';
    if (!text) {
      if (e.error) e.error.textContent = '先写一点需求，再进工作台';
      if (e.input) e.input.focus();
      return;
    }
    var title = e.name ? e.name.value.trim().slice(0, 30) : '';
    try {
      localStorage.setItem(
        STUDIO_BRIEF_KEY,
        JSON.stringify({ text: text, title: title, createdAt: Date.now() })
      );
    } catch (err) {}
    if (e.confirm) {
      e.confirm.disabled = true;
      e.confirm.textContent = '正在进入工作台…';
    }
    var page = 'studio.html?brief=1';
    var target = ZJS.resolve ? ZJS.resolve(page) : page;
    /* 先响一声再跳转，和工作台里的保存音效一致 */
    var sound = ZJS.playOrderPushSound ? ZJS.playOrderPushSound() : null;
    if (!sound) {
      window.location.href = target;
      return;
    }
    var done = false;
    function go() {
      if (done) return;
      done = true;
      window.location.href = target;
    }
    window.setTimeout(go, 700);
    sound.onended = go;
  }

  function bind() {
    var e = els();
    if (!e.dialog) return;

    dialog.querySelectorAll('.profile-brief-chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        var input = els().input;
        var phrase = chip.getAttribute('data-phrase') || '';
        if (!input || !phrase) return;
        var text = input.value;
        if (chip.classList.contains('is-active')) {
          text = text.split(phrase).join('');
          text = text
            .replace(/[、，,]{2,}/g, '，')
            .replace(/^[、，,\s]+/, '')
            .replace(/[、，,\s]+$/, '');
        } else {
          var head = text.replace(/[、，,\s]+$/, '');
          if (!head) {
            text = phrase;
          } else if (/[。！？.!?；;]$/.test(head)) {
            text = head + phrase;
          } else {
            text = head + '，' + phrase;
          }
        }
        input.value = text.slice(0, 200);
        syncChips();
        updateCount();
        input.focus();
      });
    });

    if (e.input) {
      e.input.addEventListener('input', function () {
        updateCount();
        syncChips();
        var err = els().error;
        if (err) err.textContent = '';
      });
    }

    if (e.cancel) e.cancel.addEventListener('click', close);
    if (e.confirm) e.confirm.addEventListener('click', confirmStart);

    e.dialog.addEventListener('click', function (ev) {
      if (ev.target === e.dialog) close();
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && e.dialog.classList.contains('is-open')) close();
    });
  }

  document.body.insertAdjacentHTML('beforeend', html);
  dialog = document.getElementById('start-brief-dialog');
  bind();

  window.ZJSStartBrief = { open: open, close: close };

  /* 未登录用户从「开始体验」去登录，登录后回落到 digital.html?start=1，直接弹框 */
  if (ZJS.getQuery && ZJS.getQuery('start') && Api.isLoggedIn && Api.isLoggedIn()) {
    open();
    try {
      var url = window.location.pathname + window.location.hash;
      window.history.replaceState(null, '', url);
    } catch (e) {}
  }
})();
