/**
 * 订单详情 order.html?id=xxx — 仅订单本人可见
 * 展示订单信息、需求记录、与手艺人的沟通记录，并支持随时追加需求
 */
(function () {
  var root = document.getElementById('order-root');
  if (!root) return;

  var orderId = ZJS.getQuery('id');
  if (!orderId) {
    root.innerHTML = '<p class="section-desc">缺少订单 ID 参数，请从「我的」页面进入。</p>';
    return;
  }

  var STATUS_LABEL = {
    pending: '正在接单',
    accepted: '已接单制作',
    delivering: '准备派送',
    completed: '已完成'
  };

  if (!Api.isLoggedIn || !Api.isLoggedIn()) {
    var back = encodeURIComponent('order.html?id=' + orderId);
    window.location.replace('login.html?return=' + back);
    return;
  }

  function esc(s) {
    return ZJS.escapeHtml(s);
  }

  function formatTime(value) {
    if (!value) return '';
    var d = new Date(value);
    if (isNaN(d.getTime())) return String(value);
    function pad(n) {
      return n < 10 ? '0' + n : '' + n;
    }
    return (
      d.getFullYear() +
      '-' +
      pad(d.getMonth() + 1) +
      '-' +
      pad(d.getDate()) +
      ' ' +
      pad(d.getHours()) +
      ':' +
      pad(d.getMinutes())
    );
  }

  function priceText(o) {
    var cents = Number(o.priceCents || 0);
    if (!cents) return '<span class="order-price-waiting">等待该手艺人定价</span>';
    var amount = o.priceText || String(Math.round(cents) / 100);
    var state = '';
    if (o.priceResponse === 'accepted') state = '<span class="order-price-state is-ok">已接受报价</span>';
    else if (o.priceResponse === 'rejected') state = '<span class="order-price-state is-bad">已反馈价格不合适</span>';
    return '<b class="order-price-amount">¥' + esc(amount) + '</b>' + state;
  }

  function messageHtml(m) {
    var isAdmin = m.role === 'admin';
    return (
      '<div class="order-msg ' +
      (isAdmin ? 'is-admin' : 'is-user') +
      '">' +
      '<div class="order-msg-head"><span class="order-msg-role">' +
      (isAdmin ? '手艺人 / 客服' : '我') +
      '</span><time>' +
      esc(formatTime(m.createdAt)) +
      '</time></div>' +
      '<p class="order-msg-text">' +
      esc(m.content) +
      '</p></div>'
    );
  }

  function render(o) {
    var w = o.work || {};
    var thumb = ZJS.normalizeWorkImageUrl ? ZJS.normalizeWorkImageUrl(w.image) : w.image;
    var messages = o.messages || [];
    var threadHtml = messages.length
      ? messages.map(messageHtml).join('')
      : '<p class="order-thread-empty">还没有追加需求。做的时候想到什么，都可以在这里告诉手艺人。</p>';

    document.title = (w.title || '订单详情') + ' — 指间塑';

    root.innerHTML =
      '<nav class="breadcrumb"><a href="index.html">首页</a><span>/</span>' +
      '<a href="profile.html?id=me">我的主页</a><span>/</span>订单详情</nav>' +
      '<div class="order-detail">' +
      '<header class="order-detail-head">' +
      (thumb
        ? '<img class="order-detail-thumb" src="' + ZJS.escapeAttr(thumb) + '" alt="">'
        : '<div class="order-detail-thumb order-detail-thumb--empty">暂无封面</div>') +
      '<div class="order-detail-head-main">' +
      '<h1>' + esc(w.title || '作品已删除') + '</h1>' +
      '<p class="order-detail-meta">手艺人：' + esc(o.artisanName || '—') +
      ' · 推送时间：' + esc(formatTime(o.createdAt)) + '</p>' +
      '<p class="order-detail-status"><span class="custom-order-status is-' +
      ZJS.escapeAttr(o.status || 'pending') + '">' +
      esc(o.statusLabel || STATUS_LABEL[o.status] || o.status) + '</span></p>' +
      '</div></header>' +
      '<div class="order-detail-grid">' +
      '<section class="order-panel">' +
      '<h2>需求记录</h2>' +
      '<p class="order-note">' + (o.note ? esc(o.note) : '下单时没有填写需求。') + '</p>' +
      '<h2>沟通记录<span class="order-thread-count">' + messages.length + ' 条</span></h2>' +
      '<div class="order-thread" id="order-thread">' + threadHtml + '</div>' +
      '<form class="order-ask-form" id="order-ask-form">' +
      '<label for="order-ask-input">追加需求 / 提问</label>' +
      '<textarea id="order-ask-input" rows="4" maxlength="500" placeholder="例：底座再加一圈小福字，颜色想再红一点；或者想问问大概什么时候能做好"></textarea>' +
      '<div class="order-ask-actions">' +
      '<span class="order-ask-count"><b id="order-ask-count">0</b>/500</span>' +
      '<button type="submit" class="btn btn-primary" id="order-ask-submit">提交需求</button>' +
      '</div>' +
      '<p class="order-ask-msg" id="order-ask-msg" role="status"></p>' +
      '</form>' +
      '</section>' +
      '<aside class="order-side">' +
      '<div class="order-side-card">' +
      '<h3>订单信息</h3>' +
      '<dl class="order-side-list">' +
      '<dt>报价</dt><dd>' + priceText(o) + '</dd>' +
      '<dt>收货地址</dt><dd>' +
      (o.ship && o.ship.address
        ? esc((o.ship.name || '') + ' ' + (o.ship.phone || '')) + '<br>' + esc(o.ship.address)
        : '—') +
      '</dd>' +
      '<dt>作品</dt><dd>' +
      (w.id ? '<a href="' + ZJS.workUrl(w.id) + '">查看作品详情 →</a>' : '作品已删除') +
      '</dd>' +
      '</dl></div>' +
      '<a class="btn btn-outline order-side-back" href="profile.html?id=me">← 返回我的主页</a>' +
      '</aside></div></div>';

    bindForm(o);
    if (ZJS.getQuery('ask')) {
      var input = document.getElementById('order-ask-input');
      if (input) {
        input.scrollIntoView({ block: 'center' });
        input.focus();
      }
    }
  }

  function bindForm(o) {
    var form = document.getElementById('order-ask-form');
    var input = document.getElementById('order-ask-input');
    var count = document.getElementById('order-ask-count');
    var msgEl = document.getElementById('order-ask-msg');
    var btn = document.getElementById('order-ask-submit');
    if (!form || !input || !btn) return;

    input.addEventListener('input', function () {
      if (count) count.textContent = String(input.value.length);
      if (msgEl) msgEl.textContent = '';
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var text = input.value.trim();
      if (!text) {
        if (msgEl) {
          msgEl.textContent = '先写下需求或问题再提交';
          msgEl.className = 'order-ask-msg is-error';
        }
        input.focus();
        return;
      }
      btn.disabled = true;
      btn.textContent = '提交中…';
      /* 提交需求时响一声，提醒用户已经发出去了 */
      if (ZJS.playOrderPushSound) ZJS.playOrderPushSound();
      Api.addCustomOrderMessage(o.id, text).then(function (res) {
        btn.disabled = false;
        btn.textContent = '提交需求';
        if (!res || !res.ok) {
          if (msgEl) {
            msgEl.textContent = (res && res.message) || '提交失败，请稍后重试';
            msgEl.className = 'order-ask-msg is-error';
          }
          return;
        }
        input.value = '';
        if (count) count.textContent = '0';
        reload(true);
      });
    });
  }

  function reload(keepNotice) {
    Api.getMyCustomOrder(orderId).then(function (o) {
      if (!o) {
        root.innerHTML =
          '<p class="section-desc">未找到该订单，或它不属于当前登录账号。' +
          '<a href="profile.html?id=me">返回我的主页</a></p>';
        return;
      }
      render(o);
      if (keepNotice) {
        var msgEl = document.getElementById('order-ask-msg');
        if (msgEl) {
          msgEl.textContent = '已提交，手艺人会在订单里看到你的新需求。';
          msgEl.className = 'order-ask-msg is-ok';
        }
        var thread = document.getElementById('order-thread');
        if (thread) thread.scrollTop = thread.scrollHeight;
      }
    });
  }

  reload(false);
})();
