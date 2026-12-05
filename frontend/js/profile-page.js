/**
 * 统一用户主页模板 profile.html?id=xxx
 * 社区用户与合作手艺人共用，按 type 渲染不同区块
 */
(function () {
  var root = document.getElementById('profile-root');
  if (!root) return;

  var userId = ZJS.getQuery('id');
  var pendingShareWork = null;
  var profileUser = null;
  if (!userId) {
    root.innerHTML = '<p class="section-desc">缺少用户 ID 参数，请从展厅或手艺人列表进入。</p>';
    return;
  }

  Api.getUser(userId).then(function (user) {
    if (!user) {
      root.innerHTML = '<p class="section-desc">未找到该用户（ID: ' + ZJS.escapeHtml(userId) + '）</p>';
      return;
    }

    document.title = user.name + ' — 指间塑';

    if (user.type === 'artisan') {
      renderArtisanProfile(root, user);
    } else {
      profileUser = user;
      refreshMemberProfile(user, userId === 'me' || user.id === Api.getCurrentUserId());
    }
  });

  bindShareDialog();
  bindRenameDialog();

  function refreshMemberProfile(user, isSelf) {
    return Api.getWorksByUserId(user.id, isSelf).then(function (works) {
      renderMemberProfile(root, user, works, isSelf);
    });
  }

  function renderMemberProfile(root, user, works, isSelf) {
    var published = works.filter(function (w) {
      return w.status === 'published';
    });
    var displayWorks = isSelf
      ? works.slice()
      : works.filter(function (w) {
          return w.status === 'published';
        });
    displayWorks.sort(function (a, b) {
      var ta = a.publishedAt || a.updatedAt || a.createdAt || '';
      var tb = b.publishedAt || b.updatedAt || b.createdAt || '';
      return tb.localeCompare(ta);
    });
    var worksHtml =
      displayWorks
        .map(function (w) {
          return workCard(w, isSelf, user.id);
        })
        .join('') ||
      '<p class="section-desc">' +
      (ZJS.t ? ZJS.t('profile.noWorks') : '暂无作品。') +
      '</p>';

    var canEditAvatar = isSelf && typeof Api.uploadUserAvatar === 'function';

    root.innerHTML =
      '<nav class="breadcrumb"><a href="index.html">首页</a><span>/</span>' +
      (isSelf
        ? '<a href="gallery.html">' +
          (ZJS.t ? ZJS.t('nav.gallery') : '数字化展厅') +
          '</a><span>/</span>' +
          (ZJS.getLang && ZJS.getLang() === 'en' ? 'My profile' : '我的主页')
        : '<a href="gallery.html">' +
          (ZJS.t ? ZJS.t('nav.gallery') : '数字化展厅') +
          '</a><span>/</span>' +
          ZJS.escapeHtml(user.handle)) +
      '</nav>' +
      '<div class="author-profile-header">' +
      (canEditAvatar
        ? '<div class="author-profile-avatar author-profile-avatar-editable" id="profile-avatar-wrap" role="button" tabindex="0" title="点击更换头像">' +
          '<img id="profile-avatar-img" src="' +
          user.avatar +
          '" alt="' +
          ZJS.escapeHtml(user.name) +
          '">' +
          '<span class="avatar-upload-hint">更换头像</span>' +
          '<input type="file" id="profile-avatar-input" accept="image/jpeg,image/png,image/webp,image/gif" hidden>' +
          '</div>'
        : '<div class="author-profile-avatar"><img src="' +
          user.avatar +
          '" alt="' +
          ZJS.escapeHtml(user.name) +
          '"></div>') +
      '<div class="author-profile-info">' +
      '<div class="author-profile-name-row">' +
      '<h1 id="profile-display-handle">' + ZJS.escapeHtml(user.handle) + '</h1>' +
      (isSelf && typeof Api.updateUserNickname === 'function'
        ? '<button type="button" id="profile-edit-name-btn" class="btn btn-outline btn-sm profile-edit-name-btn">修改昵称</button>'
        : '') +
      (isSelf && typeof Api.getMyAddress === 'function'
        ? '<button type="button" id="profile-address-btn" class="btn btn-outline btn-sm profile-address-btn">添加收货地址</button>'
        : '') +
      '</div>' +
      (isSelf && typeof Api.getMyAddress === 'function'
        ? '<div id="profile-address-summary" class="profile-address-summary">加载收货地址…</div>' +
          '<div id="profile-address-panel" class="profile-address-panel" hidden>' +
          '<p class="profile-address-panel__title">收货地址</p>' +
          '<label class="profile-address-field"><span>收货人姓名</span>' +
          '<input type="text" id="addr-name" maxlength="30" placeholder="请输入真实姓名" autocomplete="name"></label>' +
          '<label class="profile-address-field"><span>手机号</span>' +
          '<input type="tel" id="addr-phone" maxlength="11" inputmode="numeric" placeholder="11 位手机号" autocomplete="tel"></label>' +
          '<label class="profile-address-field"><span>详细地址</span>' +
          '<textarea id="addr-address" rows="3" maxlength="200" placeholder="省 / 市 / 区（县）+ 街道门牌号"></textarea></label>' +
          '<p class="profile-address-panel__hint">首次填写立即生效；之后再修改需要管理员审核，审核期间新订单仍使用原地址。进行中的订单不支持更换地址。</p>' +
          '<div class="profile-address-panel__actions">' +
          '<button type="button" id="addr-save" class="btn btn-primary btn-sm">保存</button>' +
          '<button type="button" id="addr-cancel" class="btn btn-outline btn-sm">取消</button>' +
          '<button type="button" id="addr-cancel-request" class="btn btn-outline btn-sm" hidden>撤销修改申请</button>' +
          '</div>' +
          '<p id="addr-msg" class="profile-address-panel__msg"></p>' +
          '</div>'
        : '') +
      '<p class="author-profile-name" id="profile-display-name">' +
      ZJS.escapeHtml(user.name) +
      (isSelf
        ? ZJS.t
          ? ZJS.t('profile.mySpace')
          : ' · 我的花饽饽 DIY 空间'
        : ZJS.t
          ? ZJS.t('profile.creator')
          : ' · DIY 创作者') +
      '</p>' +
      (isSelf && typeof Api.updateUserNickname === 'function'
        ? '<div id="profile-name-edit" class="profile-name-edit" hidden>' +
          '<label class="profile-name-edit__label" for="profile-name-input">新昵称</label>' +
          '<input type="text" id="profile-name-input" class="profile-name-input" maxlength="20" value="' +
          ZJS.escapeAttr(user.name) +
          '" placeholder="请输入昵称">' +
          '<div class="profile-name-edit__actions">' +
          '<button type="button" id="profile-name-save" class="btn btn-primary btn-sm">保存</button>' +
          '<button type="button" id="profile-name-cancel" class="btn btn-outline btn-sm">取消</button>' +
          '</div></div>'
        : '') +
      '<p class="author-profile-bio">' + ZJS.escapeHtml(user.bio) + '</p>' +
      '<p class="author-profile-stats">' +
      (ZJS.t ? ZJS.t('profile.join') : '加入于 ') +
      ZJS.escapeHtml(user.joinDate) +
      (ZJS.t ? ZJS.t('profile.published') : ' · 已发布 ') +
      published.length +
      (isSelf && works.length !== published.length
        ? ' · 未发布 ' + (works.length - published.length)
        : '') +
      (ZJS.t ? ZJS.t('profile.works') : ' 件') +
      '</p>' +
      (isSelf
        ? ''
        : '<div class="profile-cta-row">' +
          '<a href="digital.html" class="btn btn-primary">' +
          (ZJS.t ? ZJS.t('profile.ctaOther') : '我也要 DIY 创作') +
          '</a></div>') +
      '</div></div>' +
      (isSelf
        ? '<h2 class="section-title">正在定制的真实花饽饽订单</h2>' +
          '<div class="custom-order-list" id="my-custom-orders"><p class="section-desc">加载中…</p></div>' +
          '<h2 class="section-title">正在定制的3D打印产品</h2>' +
          '<div class="custom-order-list" id="my-print-orders"><p class="section-desc">加载中…</p></div>'
        : '') +
      '<div class="profile-works-head">' +
      '<h2 class="section-title">' +
      (isSelf
        ? ZJS.t
          ? ZJS.t('profile.myWorks')
          : '我的 DIY 作品集'
        : ZJS.t
          ? ZJS.t('profile.theirWorks')
          : 'TA 的 DIY 作品集') +
      '</h2>' +
      (isSelf
        ? '<div class="profile-works-actions">' +
          '<button type="button" id="profile-new-work-btn" class="btn btn-primary btn-sm profile-new-work-btn">' +
          (ZJS.t ? ZJS.t('profile.newWork') : '新增作品') +
          '</button>' +
          (typeof Api.savePhotoWork === 'function'
            ? '<button type="button" id="profile-photo-upload-btn" class="btn btn-outline btn-sm profile-photo-upload-btn">' +
              (ZJS.t ? ZJS.t('profile.photoUpload') : '上传我的花饽饽图片') +
              '</button>'
            : '') +
          '</div>'
        : '') +
      '</div>' +
      '<div class="author-works-grid" id="my-works-grid">' + worksHtml + '</div>' +
      '<p class="detail-back"><a href="gallery.html" class="btn btn-outline">' +
      (ZJS.t ? ZJS.t('profile.back') : '← 返回数字化展厅') +
      '</a></p>';

    if (isSelf) {
      bindWorkManageActions(root, user, works);
      bindWorkThumbErrors(root);
      if (canEditAvatar) bindAvatarUpload(root, user);
      if (typeof Api.updateUserNickname === 'function') bindNameEdit(root, user);
      if (typeof Api.getMyAddress === 'function') bindAddressEdit(root);
      bindNewWorkDialog();
      bindPhotoUpload();
      bindReviewDialog();
      bindAskDialog();
      startOrderPolling();
    }
    document.title = user.name + ' — 指间塑';
  }

  function workThumbSrc(work) {
    var url = ZJS.normalizeWorkImageUrl ? ZJS.normalizeWorkImageUrl(work && work.image) : work && work.image;
    if (url) return url;
    return ZJS.workPlaceholderImage ? ZJS.workPlaceholderImage() : '';
  }

  var customOrderTimer = null;
  var customOrderVisibilityBound = false;
  /** 订单 id → 订单对象，点评弹窗要用它回填已有星级/文字/照片 */
  var customOrdersById = {};
  /** 作品 id → 作品对象：重命名后同步给分享弹窗用 */
  var worksByIdRef = {};

  /** 后端返回的是 ISO（UTC）时间串，卡片上转成本地时间显示 */
  function formatOrderTime(value) {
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

  /** 分 → 「288」「288.50」 */
  function formatPriceYuan(cents) {
    var n = Number(cents || 0);
    if (!n) return '';
    var yuan = n / 100;
    return Math.round(yuan * 100) % 100 === 0 ? String(Math.round(yuan)) : yuan.toFixed(2);
  }

  /** 定制订单的报价区：未定价 → 等待手艺人定价；已定价 → 金额 + 合适 / 不合适 */
  function orderPriceHtml(o) {
    var cents = Number(o.priceCents || 0);
    var response = o.priceResponse || '';
    var status = o.status || 'pending';
    var accepted = response === 'accepted';
    var inProgress = ['accepted', 'delivering', 'completed'].indexOf(status) >= 0;

    if (!cents) {
      /* 已经进入制作的老订单没走过报价流程，就不显示「等待定价」，免得误导 */
      if (inProgress) return '';
      return (
        '<div class="custom-order-price is-waiting">' +
        '<span class="custom-order-price__hint">等待该手艺人定价</span>' +
        '</div>'
      );
    }

    var html = '<div class="custom-order-price">';
    html +=
      '<div class="custom-order-price__amount">' +
      ZJS.escapeHtml('¥' + (o.priceText || formatPriceYuan(cents))) +
      '</div>';
    if (accepted) {
      html += '<span class="custom-order-price__state is-accepted">已接受报价</span>';
    } else if (!inProgress) {
      html +=
        '<div class="custom-order-price__actions">' +
        '<button type="button" class="btn btn-primary btn-sm" data-order-price="accept" data-order-id="' +
        ZJS.escapeAttr(o.id) +
        '">合适</button>' +
        '<button type="button" class="btn btn-outline btn-sm" data-order-price="reject" data-order-id="' +
        ZJS.escapeAttr(o.id) +
        '">不合适</button>' +
        '</div>';
      if (response === 'rejected') {
        html += '<span class="custom-order-price__hint is-rejected">已反馈不合适，等手艺人重新报价</span>';
      }
    }
    html += '</div>';
    return html;
  }

  /** 用户点「合适 / 不合适」：合适进入已接单制作，不合适保持正在接单并通知手艺人 */
  function bindOrderPriceActions(wrap) {
    if (typeof Api.respondCustomOrderPrice !== 'function') return;
    wrap.querySelectorAll('[data-order-price]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-order-id');
        var response = btn.getAttribute('data-order-price');
        if (!id) return;
        if (response === 'reject' && !confirm('告诉手艺人这个价格不合适？订单会保持「正在接单」，等对方重新报价。')) {
          return;
        }
        var actionBtns = btn.parentNode ? btn.parentNode.querySelectorAll('button') : [btn];
        actionBtns.forEach(function (b) {
          b.disabled = true;
        });
        Api.respondCustomOrderPrice(id, response).then(function (res) {
          if (!res || !res.ok) {
            actionBtns.forEach(function (b) {
              b.disabled = false;
            });
            alert((res && res.message) || '提交失败，请稍后重试');
            return;
          }
          refreshCustomOrders();
        });
      });
    });
  }

  /** 星级展示：★★★★★ */
  function starsHtml(rating) {
    var n = Math.max(0, Math.min(5, Number(rating || 0)));
    var html = '<span class="rating-stars" aria-label="' + n + ' 星">';
    for (var i = 1; i <= 5; i++) {
      html += '<span class="rating-star' + (i <= n ? ' is-on' : '') + '">★</span>';
    }
    return html + '</span>';
  }

  /** 已完成订单的「点评 / 修改点评」按钮 + 已点评星级 */
  function orderReviewActionHtml(o) {
    if (o.status !== 'completed') return '';
    var reviewed = !!o.review;
    return (
      '<button type="button" class="btn ' +
      (reviewed ? 'btn-outline' : 'btn-primary') +
      ' btn-sm custom-order-review-btn" data-review-order="' +
      ZJS.escapeAttr(o.id) +
      '">' +
      (reviewed ? '修改点评' : '点评') +
      '</button>' +
      (reviewed ? '<span class="custom-order-review-state">' + starsHtml(o.review.rating) + '</span>' : '')
    );
  }

  /** 进行中的订单可以随时提新需求；已完成只剩点评 */
  function orderAskActionHtml(o) {
    if (o.status === 'completed') return '';
    return (
      '<button type="button" class="btn btn-outline btn-sm custom-order-ask-btn" data-ask-order="' +
      ZJS.escapeAttr(o.id) +
      '">提需求</button>' +
      (o.messageCount ? '<span class="custom-order-msg-count">已沟通 ' + o.messageCount + ' 条</span>' : '')
    );
  }

  function renderCustomOrders(list) {
    var wrap = document.getElementById('my-custom-orders');
    if (!wrap) return;
    if (!list || !list.length) {
      wrap.innerHTML =
        '<p class="section-desc">暂无定制订单。进入作品详情页选择合作手艺人，把作品推送给他们即可开始定制。</p>';
      return;
    }
    customOrdersById = {};
    wrap.innerHTML = list
      .map(function (o) {
        var w = o.work || {};
        var thumb = workThumbSrc(w);
        customOrdersById[o.id] = o;
        return (
          '<article class="custom-order-card is-clickable" data-order-card="' +
          ZJS.escapeAttr(o.id) +
          '" role="link" tabindex="0" title="查看订单详情">' +
          (thumb
            ? '<img class="custom-order-thumb" src="' + ZJS.escapeAttr(thumb) + '" alt="" loading="lazy">'
            : '<div class="custom-order-thumb custom-order-thumb--empty" aria-hidden="true"></div>') +
          '<div class="custom-order-body">' +
          '<h3>' +
          ZJS.escapeHtml(w.title || '作品已删除') +
          '</h3>' +
          '<p class="custom-order-meta">手艺人：' +
          ZJS.escapeHtml(o.artisanName || '—') +
          '</p>' +
          '<p class="custom-order-meta">推送时间：' +
          ZJS.escapeHtml(formatOrderTime(o.createdAt)) +
          '</p>' +
          (o.ship && o.ship.address
            ? '<p class="custom-order-meta custom-order-meta--ship">配送至：' +
              ZJS.escapeHtml(o.ship.name || '') +
              ' ' +
              ZJS.escapeHtml(o.ship.phone || '') +
              ' · ' +
              ZJS.escapeHtml(o.ship.address) +
              (o.status && o.status !== 'completed'
                ? '<span class="custom-order-ship-note">（进行中订单不支持更换地址）</span>'
                : '') +
              '</p>'
            : '') +
          '</div>' +
          orderPriceHtml(o) +
          '<div class="custom-order-side">' +
          '<span class="custom-order-status is-' +
          ZJS.escapeAttr(o.status || 'pending') +
          '">' +
          ZJS.escapeHtml(o.statusLabel || o.status || '') +
          '</span>' +
          orderAskActionHtml(o) +
          orderReviewActionHtml(o) +
          '</div>' +
          '</article>'
        );
      })
      .join('');
    bindOrderPriceActions(wrap);
    bindOrderReviewActions(wrap);
    bindOrderAskActions(wrap);
    bindOrderCardNavigation(wrap);
  }

  /** 整张白条可点进订单详情；内部按钮点击不跳转 */
  function bindOrderCardNavigation(wrap) {
    wrap.querySelectorAll('[data-order-card]').forEach(function (card) {
      function go() {
        window.location.href = 'order.html?id=' + encodeURIComponent(card.getAttribute('data-order-card'));
      }
      card.addEventListener('click', function (e) {
        if (e.target.closest('button, a, input, textarea')) return;
        go();
      });
      card.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          go();
        }
      });
    });
  }

  function bindOrderAskActions(wrap) {
    wrap.querySelectorAll('[data-ask-order]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var order = customOrdersById[btn.getAttribute('data-ask-order')];
        if (order) openAskDialog(order);
      });
    });
  }

  /* —— 提需求弹窗：写清楚后写进订单沟通记录，后台订单详情能看到 —— */
  var askOrderId = '';
  var askDialogBound = false;

  function askEls() {
    return {
      dialog: document.getElementById('profile-ask-dialog'),
      input: document.getElementById('order-ask-textarea'),
      length: document.getElementById('order-ask-length'),
      error: document.getElementById('order-ask-error'),
      send: document.getElementById('order-ask-send'),
      cancel: document.getElementById('order-ask-cancel')
    };
  }

  function openAskDialog(order) {
    var els = askEls();
    if (!els.dialog) return;
    askOrderId = order.id;
    if (els.input) els.input.value = '';
    if (els.length) els.length.textContent = '0';
    if (els.error) els.error.textContent = '';
    if (els.send) {
      els.send.disabled = false;
      els.send.textContent = '提交需求';
    }
    els.dialog.classList.add('is-open');
    els.dialog.setAttribute('aria-hidden', 'false');
    if (els.input) els.input.focus();
  }

  function closeAskDialog() {
    var els = askEls();
    if (!els.dialog) return;
    els.dialog.classList.remove('is-open');
    els.dialog.setAttribute('aria-hidden', 'true');
  }

  function submitAsk() {
    var els = askEls();
    var text = els.input ? els.input.value.trim() : '';
    if (!text) {
      if (els.error) els.error.textContent = '写点需求或问题再提交';
      if (els.input) els.input.focus();
      return;
    }
    if (typeof Api.addCustomOrderMessage !== 'function') {
      if (els.error) els.error.textContent = '当前版本不支持提交，请刷新页面重试';
      return;
    }
    if (els.send) {
      els.send.disabled = true;
      els.send.textContent = '提交中…';
    }
    /* 提交需求响一声，提醒已经发给手艺人了 */
    if (ZJS.playOrderPushSound) ZJS.playOrderPushSound();
    Api.addCustomOrderMessage(askOrderId, text).then(function (res) {
      if (els.send) {
        els.send.disabled = false;
        els.send.textContent = '提交需求';
      }
      if (!res || !res.ok) {
        if (els.error) els.error.textContent = (res && res.message) || '提交失败，请稍后重试';
        return;
      }
      closeAskDialog();
      refreshCustomOrders();
      alert('已提交，手艺人会在订单详情里看到你的新需求。');
    });
  }

  function bindAskDialog() {
    if (askDialogBound) return;
    var els = askEls();
    if (!els.dialog) return;
    askDialogBound = true;
    if (els.input) {
      els.input.addEventListener('input', function () {
        if (els.length) els.length.textContent = String(els.input.value.length);
        if (els.error) els.error.textContent = '';
      });
    }
    if (els.send) els.send.addEventListener('click', submitAsk);
    if (els.cancel) els.cancel.addEventListener('click', closeAskDialog);
    els.dialog.addEventListener('click', function (e) {
      if (e.target === els.dialog) closeAskDialog();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && els.dialog.classList.contains('is-open')) closeAskDialog();
    });
  }

  /* —— 订单点评：五星 + 文字 + 拍照 / 相册照片 —— */
  var REVIEW_MAX_PHOTOS = 6;
  var REVIEW_RATING_TEXT = { 1: '很不满意', 2: '不太满意', 3: '一般', 4: '满意', 5: '非常满意' };
  var reviewState = { orderId: '', rating: 5, images: [], stream: null, open: false };
  var reviewDialogBound = false;

  function bindOrderReviewActions(wrap) {
    wrap.querySelectorAll('[data-review-order]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var order = customOrdersById[btn.getAttribute('data-review-order')];
        if (order) openReviewDialog(order);
      });
    });
  }

  function reviewEls() {
    return {
      dialog: document.getElementById('profile-review-dialog'),
      stars: document.querySelectorAll('#review-stars .review-star'),
      ratingText: document.getElementById('review-rating-text'),
      content: document.getElementById('review-content-input'),
      count: document.getElementById('review-content-count'),
      photoList: document.getElementById('review-photo-list'),
      pickBtn: document.getElementById('review-pick-btn'),
      cameraBtn: document.getElementById('review-camera-btn'),
      fileInput: document.getElementById('review-file-input'),
      cameraPanel: document.getElementById('review-camera-panel'),
      video: document.getElementById('review-camera-video'),
      cameraMsg: document.getElementById('review-camera-msg'),
      shootBtn: document.getElementById('review-shoot-btn'),
      cameraClose: document.getElementById('review-camera-close'),
      error: document.getElementById('review-error'),
      cancelBtn: document.getElementById('review-cancel-btn'),
      submitBtn: document.getElementById('review-submit-btn')
    };
  }

  function setReviewError(msg) {
    var els = reviewEls();
    if (els.error) els.error.textContent = msg || '';
  }

  function setReviewRating(n) {
    var rating = Math.max(1, Math.min(5, Number(n) || 5));
    reviewState.rating = rating;
    reviewEls().stars.forEach(function (btn) {
      var star = Number(btn.getAttribute('data-star'));
      btn.classList.toggle('is-on', star <= rating);
      btn.setAttribute('aria-checked', star === rating ? 'true' : 'false');
    });
    var text = document.getElementById('review-rating-text');
    if (text) text.textContent = rating + ' 星 · ' + REVIEW_RATING_TEXT[rating];
  }

  function renderReviewPhotos() {
    var els = reviewEls();
    if (!els.photoList) return;
    els.photoList.innerHTML = reviewState.images
      .map(function (src, i) {
        return (
          '<div class="review-photo">' +
          '<img src="' + ZJS.escapeAttr(src) + '" alt="点评照片">' +
          '<button type="button" class="review-photo__remove" data-review-photo="' + i + '" aria-label="移除这张照片">×</button>' +
          '</div>'
        );
      })
      .join('');
    els.photoList.querySelectorAll('[data-review-photo]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        reviewState.images.splice(Number(btn.getAttribute('data-review-photo')), 1);
        renderReviewPhotos();
      });
    });
    if (els.cameraBtn) els.cameraBtn.disabled = reviewState.images.length >= REVIEW_MAX_PHOTOS;
    if (els.pickBtn) els.pickBtn.disabled = reviewState.images.length >= REVIEW_MAX_PHOTOS;
  }

  function addReviewImage(src) {
    if (!src) return;
    if (reviewState.images.length >= REVIEW_MAX_PHOTOS) {
      setReviewError('最多 6 张照片');
      return;
    }
    reviewState.images.push(src);
    renderReviewPhotos();
    setReviewError('');
  }

  function compressReviewImage(dataUrl) {
    return ZJS.compressDataUrl
      ? ZJS.compressDataUrl(dataUrl, 1000, 0.82)
      : Promise.resolve(dataUrl);
  }

  function handleReviewFile(file) {
    if (!file) return;
    if (!file.type || file.type.indexOf('image/') !== 0) {
      setReviewError('请选择图片文件（JPG / PNG / WebP）');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setReviewError('单张照片不能超过 8MB');
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      compressReviewImage(String(reader.result || '')).then(addReviewImage);
    };
    reader.onerror = function () {
      setReviewError('读取照片失败，请换一张试试');
    };
    reader.readAsDataURL(file);
  }

  function stopReviewCamera() {
    var stream = reviewState.stream;
    reviewState.stream = null;
    if (stream && stream.getTracks) {
      stream.getTracks().forEach(function (track) {
        try {
          track.stop();
        } catch (e) {}
      });
    }
    var video = document.getElementById('review-camera-video');
    if (video) video.srcObject = null;
    var shoot = document.getElementById('review-shoot-btn');
    if (shoot) shoot.disabled = true;
    var panel = document.getElementById('review-camera-panel');
    if (panel) panel.hidden = true;
  }

  function startReviewCamera() {
    var els = reviewEls();
    if (!els.video || !els.cameraPanel) return;
    if (!window.ZJS || !ZJS.Camera) {
      setReviewError('当前浏览器不支持调用摄像头，请改用「从相册选择」');
      return;
    }
    stopReviewCamera();
    els.cameraPanel.hidden = false;
    if (els.cameraMsg) els.cameraMsg.textContent = '正在打开摄像头…';
    ZJS.Camera.requestVideoStream({ preferEnvironment: true })
      .then(function (stream) {
        if (!reviewState.open) {
          stream.getTracks().forEach(function (t) {
            try {
              t.stop();
            } catch (e) {}
          });
          return;
        }
        reviewState.stream = stream;
        var video = document.getElementById('review-camera-video');
        if (!video) return;
        video.srcObject = stream;
        var playing = video.play();
        if (playing && playing.catch) playing.catch(function () {});
        if (els.cameraMsg) els.cameraMsg.textContent = '对准实物，点「拍摄」';
        var shoot = document.getElementById('review-shoot-btn');
        if (shoot) shoot.disabled = false;
      })
      .catch(function (err) {
        var msg = ZJS.Camera.friendlyCameraError ? ZJS.Camera.friendlyCameraError(err) : '无法打开摄像头';
        if (els.cameraMsg) els.cameraMsg.textContent = msg;
      });
  }

  function captureReviewPhoto() {
    var els = reviewEls();
    var video = els.video;
    if (!video || !video.videoWidth) {
      setReviewError('摄像头还在启动，请稍等一下再拍');
      return;
    }
    if (reviewState.images.length >= REVIEW_MAX_PHOTOS) {
      setReviewError('最多 6 张照片');
      return;
    }
    var scale = Math.min(1, 1000 / Math.max(video.videoWidth, video.videoHeight));
    var canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    try {
      canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
      compressReviewImage(canvas.toDataURL('image/jpeg', 0.9)).then(addReviewImage);
    } catch (e) {
      setReviewError('拍摄失败，请重试或改用相册照片');
    }
  }

  function openReviewDialog(order) {
    var els = reviewEls();
    if (!els.dialog) return;
    reviewState.open = true;
    reviewState.orderId = order.id;
    reviewState.images = [];
    reviewState.stream = null;

    var review = order.review || null;
    setReviewRating(review ? Number(review.rating) || 5 : 5);
    if (els.content) els.content.value = review ? review.content || '' : '';
    if (els.count) els.count.textContent = String(els.content ? els.content.value.length : 0);
    (review && review.images ? review.images : []).forEach(function (src) {
      if (reviewState.images.length < REVIEW_MAX_PHOTOS) reviewState.images.push(src);
    });
    renderReviewPhotos();
    setReviewError('');
    if (els.cameraPanel) els.cameraPanel.hidden = true;
    if (els.submitBtn) {
      els.submitBtn.disabled = false;
      els.submitBtn.textContent = '确认点评';
    }
    els.dialog.classList.add('is-open');
    els.dialog.setAttribute('aria-hidden', 'false');
  }

  function closeReviewDialog() {
    reviewState.open = false;
    stopReviewCamera();
    var els = reviewEls();
    if (!els.dialog) return;
    els.dialog.classList.remove('is-open');
    els.dialog.setAttribute('aria-hidden', 'true');
  }

  function submitReview() {
    var els = reviewEls();
    if (!reviewState.orderId) return;
    if (reviewState.rating < 1) {
      setReviewError('先选一下星级');
      return;
    }
    var content = els.content ? els.content.value.trim() : '';
    if (!content && !reviewState.images.length) {
      setReviewError('写两句点评，或者配一张照片吧');
      return;
    }
    if (typeof Api.saveOrderReview !== 'function') {
      setReviewError('当前版本不支持点评，请刷新页面重试');
      return;
    }
    setReviewError('');
    if (els.submitBtn) {
      els.submitBtn.disabled = true;
      els.submitBtn.textContent = '提交中…';
    }
    Api.saveOrderReview(reviewState.orderId, {
      rating: reviewState.rating,
      content: content,
      images: reviewState.images.slice()
    }).then(function (res) {
      if (els.submitBtn) {
        els.submitBtn.disabled = false;
        els.submitBtn.textContent = '确认点评';
      }
      if (!res || !res.ok) {
        setReviewError((res && res.message) || '点评失败，请稍后重试');
        return;
      }
      closeReviewDialog();
      refreshCustomOrders();
      alert('点评已提交，会显示在这个作品的「互动」里。');
    });
  }

  function bindReviewDialog() {
    if (reviewDialogBound) return;
    var els = reviewEls();
    if (!els.dialog) return;
    reviewDialogBound = true;

    els.stars.forEach(function (btn) {
      btn.addEventListener('click', function () {
        setReviewRating(Number(btn.getAttribute('data-star')));
        setReviewError('');
      });
    });

    if (els.pickBtn) {
      els.pickBtn.addEventListener('click', function () {
        if (els.fileInput) els.fileInput.click();
      });
    }
    if (els.fileInput) {
      els.fileInput.addEventListener('change', function () {
        var files = Array.prototype.slice.call(els.fileInput.files || []);
        els.fileInput.value = '';
        var room = REVIEW_MAX_PHOTOS - reviewState.images.length;
        if (room <= 0) {
          setReviewError('最多 6 张照片');
          return;
        }
        files.slice(0, room).forEach(handleReviewFile);
      });
    }
    if (els.cameraBtn) els.cameraBtn.addEventListener('click', startReviewCamera);
    if (els.cameraClose) els.cameraClose.addEventListener('click', stopReviewCamera);
    if (els.shootBtn) els.shootBtn.addEventListener('click', captureReviewPhoto);

    if (els.content) {
      els.content.addEventListener('input', function () {
        if (els.count) els.count.textContent = String(els.content.value.length);
        setReviewError('');
      });
    }
    if (els.cancelBtn) els.cancelBtn.addEventListener('click', closeReviewDialog);
    if (els.submitBtn) els.submitBtn.addEventListener('click', submitReview);
    els.dialog.addEventListener('click', function (e) {
      if (e.target === els.dialog) closeReviewDialog();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && reviewState.open) closeReviewDialog();
    });
  }

  /** 打印状态文案与后台「打印申请」一致：待处理 / 处理中 / 已完成 / 已拒绝 */
  var PRINT_STATUS_LABEL = { pending: '待处理', handling: '处理中', done: '已完成', rejected: '已拒绝' };

  function renderPrintOrders(list) {
    var wrap = document.getElementById('my-print-orders');
    if (!wrap) return;
    if (!list || !list.length) {
      wrap.innerHTML =
        '<p class="section-desc">暂无 3D 打印申请。在数字化工作台点击「实体打印」提交申请后，这里会显示打印进度。</p>';
      return;
    }
    wrap.innerHTML = list
      .map(function (o) {
        var w = o.work || {};
        var thumb = workThumbSrc(w);
        var status = o.status || 'pending';
        var title = w.title || (o.workId ? '（作品已删除）' : '（未保存作品）');
        return (
          '<article class="custom-order-card">' +
          (thumb
            ? '<img class="custom-order-thumb" src="' + ZJS.escapeAttr(thumb) + '" alt="" loading="lazy">'
            : '<div class="custom-order-thumb custom-order-thumb--print" aria-hidden="true">3D</div>') +
          '<div class="custom-order-body">' +
          '<h3>' +
          ZJS.escapeHtml(title) +
          '</h3>' +
          '<p class="custom-order-meta">申请时间：' +
          ZJS.escapeHtml(formatOrderTime(o.createdAt)) +
          '</p>' +
          (o.note ? '<p class="custom-order-meta">备注：' + ZJS.escapeHtml(o.note) + '</p>' : '') +
          (o.ship && o.ship.address
            ? '<p class="custom-order-meta custom-order-meta--ship">配送至：' +
              ZJS.escapeHtml(o.ship.name || '') +
              ' ' +
              ZJS.escapeHtml(o.ship.phone || '') +
              ' · ' +
              ZJS.escapeHtml(o.ship.address) +
              '</p>'
            : '') +
          '</div>' +
          '<span class="custom-order-status is-' +
          ZJS.escapeAttr(status) +
          '">' +
          ZJS.escapeHtml(o.statusLabel || PRINT_STATUS_LABEL[status] || status) +
          '</span>' +
          '</article>'
        );
      })
      .join('');
  }

  function refreshPrintOrders() {
    if (typeof Api.getMyPrintOrders !== 'function') return Promise.resolve();
    return Api.getMyPrintOrders().then(function (list) {
      renderPrintOrders(list || []);
    });
  }

  function refreshCustomOrders() {
    if (typeof Api.getMyCustomOrders !== 'function') return Promise.resolve();
    return Api.getMyCustomOrders().then(function (list) {
      renderCustomOrders(list || []);
    });
  }

  /** 「我的」页面的订单区块（花饽饽定制 + 3D 打印）共用一套轮询，保持状态与后台同步 */
  function refreshAllOrders() {
    refreshCustomOrders();
    refreshPrintOrders();
    if (addressRefreshFn) addressRefreshFn();
  }

  function startOrderPolling() {
    refreshAllOrders();
    if (!customOrderVisibilityBound) {
      customOrderVisibilityBound = true;
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState !== 'hidden') refreshAllOrders();
      });
    }
    if (customOrderTimer) return;
    customOrderTimer = setInterval(function () {
      if (document.visibilityState !== 'hidden') refreshAllOrders();
    }, 15000);
  }

  function bindWorkThumbErrors(scope) {
    var placeholder = ZJS.workPlaceholderImage ? ZJS.workPlaceholderImage() : '';
    (scope || root).querySelectorAll('.author-work-card img').forEach(function (img) {
      if (img.dataset.thumbBound) return;
      img.dataset.thumbBound = '1';
      img.addEventListener(
        'error',
        function () {
          if (img.dataset.fallbackApplied || !placeholder) return;
          img.dataset.fallbackApplied = '1';
          img.src = placeholder;
          img.classList.add('is-fallback-thumb');
        },
        { once: true }
      );
    });
  }

  function openShareDialog(work) {
    pendingShareWork = work;
    var dialog = document.getElementById('profile-share-dialog');
    var titleInput = document.getElementById('profile-share-title-input');
    var descInput = document.getElementById('profile-share-desc-input');
    if (!dialog) return;
    if (titleInput) titleInput.value = work.title || '';
    if (descInput) {
      descInput.value =
        work.desc && work.desc.indexOf('工作台保存') < 0
          ? work.desc
          : '在指间塑数字化体验工作台捏制的面塑作品。';
    }
    dialog.classList.add('is-open');
    dialog.setAttribute('aria-hidden', 'false');
  }

  function closeShareDialog() {
    var dialog = document.getElementById('profile-share-dialog');
    if (!dialog) return;
    dialog.classList.remove('is-open');
    dialog.setAttribute('aria-hidden', 'true');
    pendingShareWork = null;
  }

  function bindShareDialog() {
    var dialog = document.getElementById('profile-share-dialog');
    var cancelBtn = document.getElementById('profile-share-cancel');
    var confirmBtn = document.getElementById('profile-share-confirm');
    if (cancelBtn) cancelBtn.addEventListener('click', closeShareDialog);
    if (dialog) {
      dialog.addEventListener('click', function (e) {
        if (e.target === dialog) closeShareDialog();
      });
    }
    if (confirmBtn) {
      confirmBtn.addEventListener('click', function () {
        if (!pendingShareWork || typeof Api.saveStudioWork !== 'function') return;
        var titleInput = document.getElementById('profile-share-title-input');
        var descInput = document.getElementById('profile-share-desc-input');
        var title = (titleInput && titleInput.value.trim()) || pendingShareWork.title || 'DIY 面塑作品';
        var desc =
          (descInput && descInput.value.trim()) ||
          pendingShareWork.desc ||
          '来自数字化体验工作台的手作面塑。';
        var work = pendingShareWork;
        closeShareDialog();
        Api.saveStudioWork({
          id: work.id,
          title: title,
          image: work.image || '',
          imageKeep: work.image || '',
          tag: isARSnapshotWork(work) ? 'AR截图' : work.tag || 'DIY体验',
          workType: isARSnapshotWork(work) ? 'ar_snapshot' : isPhotoWork(work) ? 'photo' : 'model',
          desc: desc,
          publish: true
        }).then(function (res) {
          if (!res.ok) {
            alert(res.message || '分享失败');
            return;
          }
          if (profileUser) {
            refreshMemberProfile(profileUser, true);
          }
          alert('已分享到数字化展厅！');
        });
      });
    }
  }

  /** 「新增作品」：先记录订单需求，带进 DIY 工作台的「操作提示」里常驻显示 */
  var STUDIO_BRIEF_KEY = 'zjs.studioBrief.v1';
  var briefDialogBound = false;

  function briefEls() {
    return {
      dialog: document.getElementById('profile-brief-dialog'),
      titleInput: document.getElementById('profile-brief-title-input'),
      input: document.getElementById('profile-brief-input'),
      error: document.getElementById('profile-brief-error'),
      count: document.getElementById('profile-brief-count'),
      confirm: document.getElementById('profile-brief-confirm')
    };
  }

  function updateBriefCount() {
    var els = briefEls();
    if (els.count && els.input) els.count.textContent = String(els.input.value.length);
  }

  function syncBriefChips() {
    var els = briefEls();
    if (!els.dialog || !els.input) return;
    var text = els.input.value;
    els.dialog.querySelectorAll('.profile-brief-chip').forEach(function (chip) {
      var phrase = chip.getAttribute('data-phrase') || '';
      chip.classList.toggle('is-active', !!phrase && text.indexOf(phrase) >= 0);
    });
  }

  function bindNewWorkDialog() {
    var openBtn = root.querySelector('#profile-new-work-btn');
    if (!openBtn) return;
    openBtn.addEventListener('click', openBriefDialog);
    if (briefDialogBound) return;

    var els = briefEls();
    if (!els.dialog) return;
    briefDialogBound = true;

    if (els.dialog) {
      els.dialog.querySelectorAll('.profile-brief-chip').forEach(function (chip) {
        chip.addEventListener('click', function () {
          var input = briefEls().input;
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
          syncBriefChips();
          updateBriefCount();
          input.focus();
        });
      });
    }

    if (els.input) {
      els.input.addEventListener('input', function () {
        updateBriefCount();
        syncBriefChips();
        var err = briefEls().error;
        if (err) err.textContent = '';
      });
    }

    var cancelBtn = document.getElementById('profile-brief-cancel');
    if (cancelBtn) cancelBtn.addEventListener('click', closeBriefDialog);
    if (els.dialog) {
      els.dialog.addEventListener('click', function (e) {
        if (e.target === els.dialog) closeBriefDialog();
      });
    }
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && els.dialog && els.dialog.classList.contains('is-open')) closeBriefDialog();
    });

    if (els.confirm) {
      els.confirm.addEventListener('click', function () {
        var cur = briefEls();
        var text = cur.input ? cur.input.value.trim() : '';
        if (!text) {
          if (cur.error) cur.error.textContent = '先写一点需求，再进工作台';
          if (cur.input) cur.input.focus();
          return;
        }
        var workTitle = cur.titleInput ? cur.titleInput.value.trim().slice(0, 30) : '';
        try {
          localStorage.setItem(
            STUDIO_BRIEF_KEY,
            JSON.stringify({ text: text, title: workTitle, createdAt: Date.now() })
          );
        } catch (e) {}
        if (cur.confirm) {
          cur.confirm.disabled = true;
          cur.confirm.textContent = '正在进入工作台…';
        }
        var page = 'studio.html?brief=1';
        var target = ZJS.resolve ? ZJS.resolve(page) : page;
        // 先响一声确认音再跳转，避免进入工作台的瞬间太生硬
        playEnterSound().then(function () {
          window.location.href = target;
        });
      });
    }

    updateBriefCount();
  }

  /** 进入工作台的确认音效：沿用接单提示音 audio/order-push.mp3 */
  function playEnterSound() {
    return new Promise(function (resolve) {
      var a = ZJS.playOrderPushSound ? ZJS.playOrderPushSound() : null;
      if (!a) {
        resolve();
        return;
      }
      var done = false;
      var timer = null;
      function finish() {
        if (done) return;
        done = true;
        if (timer) {
          window.clearTimeout(timer);
          timer = null;
        }
        resolve();
      }
      /* 音频有 2 秒多，不用等放完：响到主要部分（约 0.7s）就进工作台 */
      timer = window.setTimeout(finish, 700);
      a.onended = finish;
    });
  }

  function openBriefDialog() {
    var els = briefEls();
    if (!els.dialog) return;
    if (els.input && !els.input.value) {
      try {
        var raw = localStorage.getItem(STUDIO_BRIEF_KEY);
        var data = raw ? JSON.parse(raw) : null;
        if (data && data.text) els.input.value = String(data.text).slice(0, 200);
        if (data && data.title && els.titleInput && !els.titleInput.value) {
          els.titleInput.value = String(data.title).slice(0, 30);
        }
      } catch (e) {}
    }
    if (els.error) els.error.textContent = '';
    updateBriefCount();
    syncBriefChips();
    els.dialog.classList.add('is-open');
    els.dialog.setAttribute('aria-hidden', 'false');
    if (els.input) {
      els.input.focus();
      var len = els.input.value.length;
      try {
        els.input.setSelectionRange(len, len);
      } catch (e) {}
    }
  }

  function closeBriefDialog() {
    var els = briefEls();
    if (!els.dialog) return;
    els.dialog.classList.remove('is-open');
    els.dialog.setAttribute('aria-hidden', 'true');
    if (els.confirm) {
      els.confirm.disabled = false;
      els.confirm.textContent = '完成，进入工作台';
    }
  }

  /** —— 「上传我的花饽饽图片」：本地选图 / 现场拍照 → 写描述 → 存进我的 DIY 作品集 —— */
  var PHOTO_MAX_BYTES = 8 * 1024 * 1024;
  var PHOTO_MAX_EDGE = 1280;
  var PHOTO_QUALITY = 0.86;
  var photoState = { dataUrl: '', stream: null, source: 'file', open: false };
  var photoDialogBound = false;

  function photoEls() {
    return {
      dialog: document.getElementById('profile-photo-dialog'),
      source: document.getElementById('photo-source'),
      sourceTabs: document.querySelectorAll('[data-photo-source]'),
      panels: document.querySelectorAll('[data-photo-panel]'),
      pickBtn: document.getElementById('photo-pick-btn'),
      fileInput: document.getElementById('photo-file-input'),
      video: document.getElementById('photo-camera-video'),
      cameraMsg: document.getElementById('photo-camera-msg'),
      shootBtn: document.getElementById('photo-shoot-btn'),
      preview: document.getElementById('photo-preview'),
      previewImg: document.getElementById('photo-preview-img'),
      changeBtn: document.getElementById('photo-change-btn'),
      titleInput: document.getElementById('photo-title-input'),
      descInput: document.getElementById('photo-desc-input'),
      descCount: document.getElementById('photo-desc-count'),
      error: document.getElementById('photo-error'),
      cancelBtn: document.getElementById('photo-cancel-btn'),
      submitBtn: document.getElementById('photo-submit-btn')
    };
  }

  function setPhotoError(msg) {
    var els = photoEls();
    if (els.error) els.error.textContent = msg || '';
  }

  function stopPhotoCamera() {
    var stream = photoState.stream;
    photoState.stream = null;
    if (stream && stream.getTracks) {
      stream.getTracks().forEach(function (track) {
        try {
          track.stop();
        } catch (e) {}
      });
    }
    var video = document.getElementById('photo-camera-video');
    if (video) video.srcObject = null;
    var shoot = document.getElementById('photo-shoot-btn');
    if (shoot) shoot.disabled = true;
  }

  function startPhotoCamera() {
    var els = photoEls();
    if (!els.video) return;
    stopPhotoCamera();
    if (!window.ZJS || !ZJS.Camera) {
      if (els.cameraMsg) els.cameraMsg.textContent = '当前浏览器不支持调用摄像头，请改用「选择本地照片」。';
      return;
    }
    if (els.cameraMsg) els.cameraMsg.textContent = '正在打开摄像头…';
    ZJS.Camera.requestVideoStream({ preferEnvironment: true })
      .then(function (stream) {
        if (!photoState.open || photoState.source !== 'camera') {
          stream.getTracks().forEach(function (t) {
            try {
              t.stop();
            } catch (e) {}
          });
          return;
        }
        photoState.stream = stream;
        var video = document.getElementById('photo-camera-video');
        if (!video) return;
        video.srcObject = stream;
        var playing = video.play();
        if (playing && playing.catch) playing.catch(function () {});
        if (els.cameraMsg) els.cameraMsg.textContent = '把花饽饽放进取景框，点下方「拍照」';
        var shoot = document.getElementById('photo-shoot-btn');
        if (shoot) shoot.disabled = false;
      })
      .catch(function (err) {
        var msg = ZJS.Camera.friendlyCameraError ? ZJS.Camera.friendlyCameraError(err) : '无法打开摄像头';
        if (els.cameraMsg) els.cameraMsg.textContent = msg;
      });
  }

  function selectPhotoSource(source) {
    photoState.source = source === 'camera' ? 'camera' : 'file';
    var els = photoEls();
    els.sourceTabs.forEach(function (tab) {
      var on = tab.getAttribute('data-photo-source') === photoState.source;
      tab.classList.toggle('is-active', on);
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    els.panels.forEach(function (panel) {
      panel.hidden = panel.getAttribute('data-photo-panel') !== photoState.source;
    });
    setPhotoError('');
    if (photoState.source === 'camera') startPhotoCamera();
    else stopPhotoCamera();
  }

  function applyPhotoPreview(dataUrl) {
    var els = photoEls();
    setPhotoError('');
    var task =
      ZJS.compressDataUrl && dataUrl.indexOf('data:image') === 0
        ? ZJS.compressDataUrl(dataUrl, PHOTO_MAX_EDGE, PHOTO_QUALITY)
        : Promise.resolve(dataUrl);
    return task.then(function (small) {
      photoState.dataUrl = small || dataUrl;
      if (els.previewImg) els.previewImg.src = photoState.dataUrl;
      if (els.preview) els.preview.hidden = false;
      if (els.source) els.source.hidden = true;
      stopPhotoCamera();
      if (els.descInput) els.descInput.focus();
    });
  }

  function handlePhotoFile(file) {
    if (!file) return;
    if (!file.type || file.type.indexOf('image/') !== 0) {
      setPhotoError('请选择图片文件（JPG / PNG / WebP）');
      return;
    }
    if (file.size > PHOTO_MAX_BYTES) {
      setPhotoError('图片不能超过 8MB，换一张小一点的试试');
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      applyPhotoPreview(String(reader.result || ''));
    };
    reader.onerror = function () {
      setPhotoError('读取图片失败，请换一张试试');
    };
    reader.readAsDataURL(file);
  }

  function capturePhoto() {
    var els = photoEls();
    var video = els.video;
    if (!video || !video.videoWidth) {
      setPhotoError('摄像头还在启动，请稍等一下再拍');
      return;
    }
    var edge = Math.max(video.videoWidth, video.videoHeight);
    var scale = Math.min(1, PHOTO_MAX_EDGE / edge);
    var canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    try {
      canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
      applyPhotoPreview(canvas.toDataURL('image/jpeg', 0.9));
    } catch (e) {
      setPhotoError('拍照失败，请重试或改用「选择本地照片」');
    }
  }

  function resetPhotoSource() {
    photoState.dataUrl = '';
    var els = photoEls();
    if (els.preview) els.preview.hidden = true;
    if (els.previewImg) els.previewImg.removeAttribute('src');
    if (els.source) els.source.hidden = false;
    if (els.fileInput) els.fileInput.value = '';
    selectPhotoSource('file');
  }

  function openPhotoDialog() {
    var els = photoEls();
    if (!els.dialog) return;
    photoState.open = true;
    if (els.titleInput) els.titleInput.value = '';
    if (els.descInput) els.descInput.value = '';
    if (els.descCount) els.descCount.textContent = '0';
    if (els.submitBtn) {
      els.submitBtn.disabled = false;
      els.submitBtn.textContent = '上传';
    }
    resetPhotoSource();
    els.dialog.classList.add('is-open');
    els.dialog.setAttribute('aria-hidden', 'false');
    if (els.pickBtn) els.pickBtn.focus();
  }

  function closePhotoDialog() {
    photoState.open = false;
    stopPhotoCamera();
    var els = photoEls();
    if (!els.dialog) return;
    els.dialog.classList.remove('is-open');
    els.dialog.setAttribute('aria-hidden', 'true');
  }

  function photoTitleFromDesc(desc) {
    var line = String(desc || '')
      .split(/[。！？!?；;\n]/)[0]
      .trim();
    if (!line) return '我的花饽饽照片';
    return line.length > 18 ? line.slice(0, 18) + '…' : line;
  }

  function submitPhoto() {
    var els = photoEls();
    if (!photoState.dataUrl) {
      setPhotoError('先选一张照片，或现场拍一张');
      return;
    }
    var desc = els.descInput ? els.descInput.value.trim() : '';
    if (!desc) {
      setPhotoError('写一句作品描述吧，别人点进来才知道这张照片的故事');
      if (els.descInput) els.descInput.focus();
      return;
    }
    if (typeof Api.savePhotoWork !== 'function') {
      setPhotoError('当前版本不支持上传，请刷新页面后重试');
      return;
    }
    var title =
      els.titleInput && els.titleInput.value.trim()
        ? els.titleInput.value.trim()
        : photoTitleFromDesc(desc);
    setPhotoError('');
    if (els.submitBtn) {
      els.submitBtn.disabled = true;
      els.submitBtn.textContent = '上传中…';
    }
    Api.savePhotoWork({
      title: title,
      desc: desc,
      tag: '照片作品',
      image: photoState.dataUrl,
      imageReady: true,
      publish: false
    }).then(function (res) {
      if (els.submitBtn) {
        els.submitBtn.disabled = false;
        els.submitBtn.textContent = '上传';
      }
      if (!res || !res.ok) {
        setPhotoError((res && res.message) || '上传失败，请稍后重试');
        return;
      }
      closePhotoDialog();
      if (profileUser) refreshMemberProfile(profileUser, true);
      alert('已加入「我的 DIY 作品集」，点「分享到展厅」就能让更多人看到。');
    });
  }

  function bindPhotoUpload() {
    var openBtn = root.querySelector('#profile-photo-upload-btn');
    if (!openBtn) return;
    openBtn.addEventListener('click', openPhotoDialog);
    if (photoDialogBound) return;

    var els = photoEls();
    if (!els.dialog) return;
    photoDialogBound = true;

    els.sourceTabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        selectPhotoSource(tab.getAttribute('data-photo-source'));
      });
    });

    if (els.pickBtn) {
      els.pickBtn.addEventListener('click', function () {
        if (els.fileInput) els.fileInput.click();
      });
      ['dragenter', 'dragover'].forEach(function (type) {
        els.pickBtn.addEventListener(type, function (e) {
          e.preventDefault();
          els.pickBtn.classList.add('is-dragover');
        });
      });
      ['dragleave', 'dragend'].forEach(function (type) {
        els.pickBtn.addEventListener(type, function () {
          els.pickBtn.classList.remove('is-dragover');
        });
      });
      els.pickBtn.addEventListener('drop', function (e) {
        e.preventDefault();
        els.pickBtn.classList.remove('is-dragover');
        var files = e.dataTransfer && e.dataTransfer.files;
        if (files && files.length) handlePhotoFile(files[0]);
      });
    }

    if (els.fileInput) {
      els.fileInput.addEventListener('change', function () {
        var file = els.fileInput.files && els.fileInput.files[0];
        els.fileInput.value = '';
        handlePhotoFile(file);
      });
    }

    if (els.shootBtn) els.shootBtn.addEventListener('click', capturePhoto);
    if (els.changeBtn) els.changeBtn.addEventListener('click', resetPhotoSource);
    if (els.cancelBtn) els.cancelBtn.addEventListener('click', closePhotoDialog);
    if (els.submitBtn) els.submitBtn.addEventListener('click', submitPhoto);

    if (els.descInput) {
      els.descInput.addEventListener('input', function () {
        if (els.descCount) els.descCount.textContent = String(els.descInput.value.length);
        setPhotoError('');
      });
    }

    els.dialog.addEventListener('click', function (e) {
      if (e.target === els.dialog) closePhotoDialog();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && photoState.open) closePhotoDialog();
    });
    if (els.video) {
      els.video.addEventListener('loadedmetadata', function () {
        var shoot = document.getElementById('photo-shoot-btn');
        if (shoot && photoState.stream) shoot.disabled = false;
      });
    }
  }

  function syncProfileStats(user) {
    Api.getWorksByUserId(user.id, true).then(function (works) {
      var published = works.filter(function (w) {
        return w.status === 'published';
      });
      var statsEl = root.querySelector('.author-profile-stats');
      if (statsEl) {
        statsEl.innerHTML =
          (ZJS.t ? ZJS.t('profile.join') : '加入于 ') +
          ZJS.escapeHtml(user.joinDate) +
          (ZJS.t ? ZJS.t('profile.published') : ' · 已发布 ') +
          published.length +
          (works.length !== published.length
            ? ' · 未发布 ' + (works.length - published.length)
            : '') +
          (ZJS.t ? ZJS.t('profile.works') : ' 件');
      }
    });
  }

  /** 作品名后的铅笔图标 */
  function renameIconHtml(workId) {
    return (
      '<span class="work-rename-btn" role="button" tabindex="0" data-rename-work="' +
      ZJS.escapeAttr(workId) +
      '" aria-label="重命名作品" title="重命名">' +
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M12 20h9"></path>' +
      '<path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"></path>' +
      '</svg></span>'
    );
  }

  /* —— 作品重命名 —— */
  var renameWorkId = '';
  var renameDialogBound = false;

  function renameEls() {
    return {
      dialog: document.getElementById('profile-rename-dialog'),
      input: document.getElementById('profile-rename-input'),
      count: document.getElementById('profile-rename-count'),
      error: document.getElementById('profile-rename-error'),
      save: document.getElementById('profile-rename-save'),
      cancel: document.getElementById('profile-rename-cancel')
    };
  }

  function openRenameDialog(workId, currentTitle) {
    var els = renameEls();
    if (!els.dialog || !workId) return;
    renameWorkId = workId;
    if (els.input) els.input.value = currentTitle || '';
    if (els.count) els.count.textContent = String((currentTitle || '').length);
    if (els.error) els.error.textContent = '';
    if (els.save) {
      els.save.disabled = false;
      els.save.textContent = '保存';
    }
    els.dialog.classList.add('is-open');
    els.dialog.setAttribute('aria-hidden', 'false');
    if (els.input) {
      els.input.focus();
      els.input.select();
    }
  }

  function closeRenameDialog() {
    var els = renameEls();
    if (!els.dialog) return;
    els.dialog.classList.remove('is-open');
    els.dialog.setAttribute('aria-hidden', 'true');
  }

  /** 改完名字同步卡片文案、删除按钮里的标题、分享弹窗的默认标题 */
  function applyWorkTitle(workId, title) {
    if (worksByIdRef[workId]) worksByIdRef[workId].title = title;
    document.querySelectorAll('[data-rename-work]').forEach(function (btn) {
      if (btn.getAttribute('data-rename-work') !== workId) return;
      var wrap = btn.closest('.author-work-card-wrap');
      if (!wrap) return;
      var text = wrap.querySelector('.author-work-card-title-text');
      if (text) text.textContent = title;
      var del = wrap.querySelector('[data-delete-work]');
      if (del) del.setAttribute('data-work-title', title);
      var img = wrap.querySelector('[data-work-id]');
      if (img) img.setAttribute('alt', title);
    });
  }

  function submitRename() {
    var els = renameEls();
    var title = els.input ? els.input.value.trim() : '';
    if (!title) {
      if (els.error) els.error.textContent = '作品名称不能为空';
      if (els.input) els.input.focus();
      return;
    }
    if (typeof Api.renameWork !== 'function') {
      if (els.error) els.error.textContent = '当前版本不支持重命名，请刷新页面重试';
      return;
    }
    if (els.error) els.error.textContent = '';
    if (els.save) {
      els.save.disabled = true;
      els.save.textContent = '保存中…';
    }
    Api.renameWork(renameWorkId, title).then(function (res) {
      if (els.save) {
        els.save.disabled = false;
        els.save.textContent = '保存';
      }
      if (!res || !res.ok) {
        if (els.error) els.error.textContent = (res && res.message) || '重命名失败，请稍后重试';
        return;
      }
      applyWorkTitle(renameWorkId, res.title || title);
      closeRenameDialog();
    });
  }

  function bindRenameDialog() {
    if (renameDialogBound) return;
    var els = renameEls();
    if (!els.dialog) return;
    renameDialogBound = true;
    if (els.save) els.save.addEventListener('click', submitRename);
    if (els.cancel) els.cancel.addEventListener('click', closeRenameDialog);
    if (els.input) {
      els.input.addEventListener('input', function () {
        if (els.count) els.count.textContent = String(els.input.value.length);
        if (els.error) els.error.textContent = '';
      });
      els.input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          submitRename();
        }
      });
    }
    els.dialog.addEventListener('click', function (e) {
      if (e.target === els.dialog) closeRenameDialog();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && els.dialog.classList.contains('is-open')) closeRenameDialog();
    });
  }

  function bindWorkManageActions(root, user, works) {
    var worksById = {};
    (works || []).forEach(function (w) {
      worksById[w.id] = w;
    });
    worksByIdRef = worksById;

    root.querySelectorAll('[data-share-work]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        var id = btn.getAttribute('data-share-work');
        var work = worksById[id];
        if (!work) return;
        openShareDialog(work);
      });
    });

    root.querySelectorAll('[data-delete-work]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        var id = btn.getAttribute('data-delete-work');
        var title = btn.getAttribute('data-work-title') || '该作品';
        var delMsg = ZJS.t
          ? ZJS.t('profile.deleteConfirm', { title: title })
          : '确定删除「' + title + '」？删除后无法恢复。';
        if (!confirm(delMsg)) return;
        Api.deleteWork(id).then(function (res) {
          if (!res.ok) {
            alert(res.message || '删除失败');
            return;
          }
          removeWorkCard(btn);
          syncProfileStats(user);
        });
      });
    });

    root.querySelectorAll('[data-rename-work]').forEach(function (btn) {
      function trigger(e) {
        e.preventDefault();
        e.stopPropagation();
        var wrap = btn.closest('.author-work-card-wrap');
        var titleEl = wrap ? wrap.querySelector('.author-work-card-title-text') : null;
        openRenameDialog(btn.getAttribute('data-rename-work'), titleEl ? titleEl.textContent : '');
      }
      btn.addEventListener('click', trigger);
      btn.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') trigger(e);
      });
    });

    root.querySelectorAll('[data-edit-work]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        var id = btn.getAttribute('data-edit-work');
        window.location.href = ZJS.studioEditUrl(id);
      });
    });
  }

  function bindNameEdit(root, user) {
    var editBtn = root.querySelector('#profile-edit-name-btn');
    var editPanel = root.querySelector('#profile-name-edit');
    var nameInput = root.querySelector('#profile-name-input');
    var saveBtn = root.querySelector('#profile-name-save');
    var cancelBtn = root.querySelector('#profile-name-cancel');
    var handleEl = root.querySelector('#profile-display-handle');
    var nameEl = root.querySelector('#profile-display-name');
    if (!editBtn || !editPanel || !nameInput || !saveBtn || !cancelBtn) return;

    function showEdit() {
      nameInput.value = user.name || '';
      editPanel.hidden = false;
      editBtn.hidden = true;
      nameInput.focus();
      nameInput.select();
    }

    function hideEdit() {
      editPanel.hidden = true;
      editBtn.hidden = false;
    }

    function applyNameToPage(nextName) {
      var handle = '@' + nextName;
      user.name = nextName;
      user.handle = handle;
      profileUser = user;
      if (handleEl) handleEl.textContent = handle;
      if (nameEl) {
        nameEl.textContent =
          nextName +
          (ZJS.t ? ZJS.t('profile.mySpace') : ' · 我的花饽饽 DIY 空间');
      }
      document.title = nextName + ' — 指间塑';
    }

    editBtn.addEventListener('click', showEdit);
    cancelBtn.addEventListener('click', hideEdit);
    nameInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') saveBtn.click();
      if (e.key === 'Escape') hideEdit();
    });

    saveBtn.addEventListener('click', function () {
      var next = nameInput.value.trim();
      if (!next) {
        alert('昵称不能为空');
        return;
      }
      if (next.length > 20) {
        alert('昵称最多 20 字');
        return;
      }
      if (next === user.name) {
        hideEdit();
        return;
      }
      saveBtn.disabled = true;
      saveBtn.textContent = '保存中…';
      Api.updateUserNickname(user.id, next).then(function (res) {
        saveBtn.disabled = false;
        saveBtn.textContent = '保存';
        if (!res.ok) {
          alert(res.message || '修改失败');
          return;
        }
        applyNameToPage((res.user && res.user.name) || next);
        hideEdit();
      });
    });
  }

  var addressRefreshFn = null;

  /** 收货地址：首次填写直接生效，之后修改需管理员审核 */
  function bindAddressEdit(root) {
    var btn = root.querySelector('#profile-address-btn');
    var panel = root.querySelector('#profile-address-panel');
    var summary = root.querySelector('#profile-address-summary');
    var nameInput = root.querySelector('#addr-name');
    var phoneInput = root.querySelector('#addr-phone');
    var addrInput = root.querySelector('#addr-address');
    var saveBtn = root.querySelector('#addr-save');
    var cancelBtn = root.querySelector('#addr-cancel');
    var cancelReqBtn = root.querySelector('#addr-cancel-request');
    var msgEl = root.querySelector('#addr-msg');
    if (!btn || !panel || !summary || !nameInput || !phoneInput || !addrInput || !saveBtn) return;

    var state = { address: null, pending: null };

    function setMsg(text) {
      if (msgEl) msgEl.textContent = text || '';
    }

    function renderSummary() {
      var a = state.address;
      var p = state.pending;
      if (!a) {
        summary.innerHTML =
          '<span class="profile-address-summary__empty">尚未填写收货地址，推送定制订单前请先添加。</span>';
        btn.textContent = '添加收货地址';
      } else {
        summary.innerHTML =
          '<span class="profile-address-summary__label">默认收货地址</span>' +
          '<span class="profile-address-summary__value">' +
          ZJS.escapeHtml(a.name) +
          ' ' +
          ZJS.escapeHtml(a.phone) +
          ' · ' +
          ZJS.escapeHtml(a.address) +
          '</span>' +
          (p
            ? '<span class="profile-address-badge">新地址审核中</span>'
            : '');
        btn.textContent = p ? '地址修改审核中' : '修改收货地址';
      }
      summary.hidden = false;
    }

    function openPanel() {
      var src = state.pending
        ? { name: state.pending.newName, phone: state.pending.newPhone, address: state.pending.newAddress }
        : state.address;
      nameInput.value = (src && src.name) || '';
      phoneInput.value = (src && src.phone) || '';
      addrInput.value = (src && src.address) || '';
      saveBtn.disabled = !!state.pending;
      saveBtn.textContent = '保存';
      if (cancelReqBtn) cancelReqBtn.hidden = !state.pending;
      setMsg(
        state.pending
          ? '地址修改申请正在等待管理员审核，通过后新订单将使用新地址。'
          : ''
      );
      panel.hidden = false;
      btn.hidden = true;
      nameInput.focus();
      nameInput.select();
    }

    function closePanel() {
      panel.hidden = true;
      btn.hidden = false;
      setMsg('');
    }

    function applyState(data) {
      if (data && data.address !== undefined) state.address = data.address || null;
      if (data && data.pending !== undefined) state.pending = data.pending || null;
      renderSummary();
    }

    addressRefreshFn = function () {
      return Api.getMyAddress().then(function (d) {
        /* 不覆盖正在编辑的表单，仅同步地址状态 */
        applyState(d || {});
      });
    };

    btn.addEventListener('click', openPanel);
    if (cancelBtn) cancelBtn.addEventListener('click', closePanel);

    saveBtn.addEventListener('click', function () {
      var payload = {
        name: nameInput.value.trim(),
        phone: phoneInput.value.trim().replace(/[\s-]/g, ''),
        address: addrInput.value.trim()
      };
      if (!payload.name) return setMsg('请填写收货人姓名');
      if (!/^1[3-9]\d{9}$/.test(payload.phone)) return setMsg('请输入正确的 11 位手机号');
      if (payload.address.length < 5) return setMsg('请填写详细收货地址（不少于 5 个字）');

      saveBtn.disabled = true;
      saveBtn.textContent = '保存中…';
      Api.saveMyAddress(payload).then(function (res) {
        saveBtn.textContent = '保存';
        if (!res || !res.ok) {
          saveBtn.disabled = !!state.pending;
          setMsg((res && res.message) || '保存失败');
          return;
        }
        var d = res.data || {};
        applyState({ address: d.address, pending: d.pending });
        if (d.mode === 'pending') {
          saveBtn.disabled = true;
          if (cancelReqBtn) cancelReqBtn.hidden = false;
          setMsg(d.message || '修改申请已提交，等待管理员审核');
        } else {
          setMsg('');
          closePanel();
        }
      });
    });

    if (cancelReqBtn) {
      cancelReqBtn.addEventListener('click', function () {
        cancelReqBtn.disabled = true;
        Api.cancelAddressRequest().then(function (res) {
          cancelReqBtn.disabled = false;
          if (!res || !res.ok) return setMsg((res && res.message) || '撤销失败');
          state.pending = null;
          renderSummary();
          saveBtn.disabled = false;
          cancelReqBtn.hidden = true;
          setMsg('已撤销修改申请，当前仍使用原地址。');
        });
      });
    }

    Api.getMyAddress().then(function (d) {
      applyState(d || { address: null, pending: null });
    });
  }

  function bindAvatarUpload(root, user) {
    var wrap = root.querySelector('#profile-avatar-wrap');
    var input = root.querySelector('#profile-avatar-input');
    var img = root.querySelector('#profile-avatar-img');
    var hint = root.querySelector('.avatar-upload-hint');
    if (!wrap || !input || !img || typeof Api.uploadUserAvatar !== 'function') return;

    function openPicker() {
      input.click();
    }

    wrap.addEventListener('click', openPicker);
    wrap.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openPicker();
      }
    });

    input.addEventListener('change', function () {
      var file = input.files && input.files[0];
      input.value = '';
      if (!file) return;
      if (!file.type || file.type.indexOf('image/') !== 0) {
        alert('请选择图片文件');
        return;
      }
      if (file.size > 8 * 1024 * 1024) {
        alert('图片不能超过 8MB');
        return;
      }
      wrap.classList.add('is-uploading');
      if (hint) hint.textContent = '上传中…';
      Api.uploadUserAvatar(user.id, file).then(function (res) {
        wrap.classList.remove('is-uploading');
        if (hint) hint.textContent = '更换头像';
        if (!res.ok) {
          alert(res.message || '上传失败');
          return;
        }
        if (res.user && res.user.avatar) {
          var url = res.user.avatar;
          url += (url.indexOf('?') >= 0 ? '&' : '?') + 't=' + Date.now();
          img.src = url;
          user.avatar = res.user.avatar;
        }
      });
    });
  }

  function renderArtisanProfile(root, user) {
    var tags = (user.tags || []).map(function (t) { return '<span>' + ZJS.escapeHtml(t) + '</span>'; }).join('');
    var portfolio = (user.portfolio || []).map(function (p) {
      return '<figure class="work-item"><img src="' + p.image + '" alt="' + ZJS.escapeHtml(p.title) + '" loading="lazy">' +
        '<figcaption><h3>' + ZJS.escapeHtml(p.title) + '</h3><p>' + ZJS.escapeHtml(p.desc) + '</p></figcaption></figure>';
    }).join('');
    var shop = user.shop || {};

    root.innerHTML =
      '<nav class="breadcrumb"><a href="index.html">首页</a><span>/</span><a href="artisans.html">合作手艺人</a><span>/</span>' + ZJS.escapeHtml(user.name) + '</nav>' +
      '<div class="artisan-detail-hero">' +
      '<div class="artisan-detail-avatar"><img src="' + user.avatar + '" alt="' + ZJS.escapeHtml(user.name) + '"></div>' +
      '<div><h1>' + ZJS.escapeHtml(user.name) + '</h1>' +
      '<p class="artisan-detail-title">' + ZJS.escapeHtml(user.title || '') + '</p>' +
      '<p class="artisan-detail-intro">' + ZJS.escapeHtml(user.bio) + '</p>' +
      '<div class="artisan-detail-tags">' + tags + '</div></div></div>' +
      '<div class="detail-block"><h2>代表作品</h2><div class="works-grid">' + portfolio + '</div></div>' +
      '<div class="detail-block"><h2>店铺信息</h2><div class="shop-info"><dl>' +
      '<dt>店铺名称</dt><dd>' + ZJS.escapeHtml(shop.name) + '</dd>' +
      '<dt>地址</dt><dd>' + ZJS.escapeHtml(shop.address) + '</dd>' +
      '<dt>营业时间</dt><dd>' + ZJS.escapeHtml(shop.hours) + '</dd>' +
      '<dt>主营</dt><dd>' + ZJS.escapeHtml(shop.main) + '</dd>' +
      '<dt>备注</dt><dd>' + ZJS.escapeHtml(shop.note) + '</dd></dl></div></div>' +
      (user.wechat ? '<div class="detail-block"><h2>微信联系</h2><div class="contact-wechat"><div><h3>添加' + ZJS.escapeHtml(user.name) + '微信</h3>' +
      '<p>' + ZJS.escapeHtml(user.wechat.tip) + '</p><div class="wechat-id">微信号：' + ZJS.escapeHtml(user.wechat.id) + '</div></div>' +
      '<div class="wechat-qr"><img src="' + user.wechat.qr + '" alt="微信二维码"></div></div></div>' : '') +
      '<p class="detail-back"><a href="artisans.html" class="btn btn-outline">← 返回手艺人列表</a></p>';
  }

  function removeWorkCard(btn) {
    var card = btn.closest('.author-work-card-wrap');
    if (!card) return;
    card.remove();
    var grid = document.getElementById('my-works-grid');
    if (grid && !grid.querySelector('.author-work-card-wrap')) {
      grid.innerHTML =
        '<p class="section-desc">' +
        (ZJS.t ? ZJS.t('profile.noWorks') : '暂无作品。') +
        '</p>';
    }
  }

  function isARSnapshotWork(w) {
    return w && (w.workType === 'ar_snapshot' || w.tag === 'AR截图');
  }

  /** 用户自己上传的真实花饽饽照片：不关联面塑工作台，不能进工作台编辑 */
  function isPhotoWork(w) {
    return w && (w.workType === 'photo' || w.tag === '照片作品');
  }

  function workStatusBadge(w, isSelf) {
    if (!isSelf) return '';
    var published = w.status === 'published';
    return (
      '<span class="author-work-status author-work-status--' +
      (published ? 'published' : 'draft') +
      '">' +
      (published ? '已发布' : '未发布') +
      '</span>'
    );
  }

  function workCard(w, isSelf, userId) {
    var thumb = workThumbSrc(w);
    var isAr = isARSnapshotWork(w);
    var isPhoto = isPhotoWork(w);
    var shareLabel = w.status === 'published' ? '更新展厅' : '分享到展厅';
    var manage = '';
    if (isSelf) {
      /* 照片作品只在作品集里管理（分享 / 删除），没有工作台可编辑 */
      var actionBtns =
        (isAr || isPhoto
          ? ''
          : '<button type="button" class="btn btn-outline btn-sm" data-edit-work="' +
            ZJS.escapeHtml(w.id) +
            '">编辑</button>') +
        '<button type="button" class="btn btn-outline btn-sm" data-share-work="' +
        ZJS.escapeHtml(w.id) +
        '">' +
        shareLabel +
        '</button>' +
        '<button type="button" class="btn btn-outline btn-sm btn-danger-outline" data-delete-work="' +
        ZJS.escapeHtml(w.id) +
        '" data-work-title="' +
        ZJS.escapeAttr(w.title) +
        '">删除</button>';
      manage = '<div class="author-work-card-actions">' + actionBtns + '</div>';
    }
    var wrapClass =
      'author-work-card-wrap' +
      (isSelf && w.status !== 'published' ? ' author-work-card-wrap--draft' : '') +
      (isAr ? ' author-work-card-wrap--ar' : '');
    return (
      '<div class="' +
      wrapClass +
      '">' +
      '<a href="' +
      ZJS.workUrl(w.id) +
      '" class="author-work-card' +
      (isAr ? ' author-work-card--ar' : '') +
      '">' +
      workStatusBadge(w, isSelf) +
      (isAr ? '<span class="author-work-ar-label">AR 截图</span>' : '') +
      '<img' +
      (isAr ? ' class="author-work-card-img--ar"' : '') +
      ' src="' +
      thumb +
      '" data-work-id="' +
      ZJS.escapeHtml(w.id) +
      '" alt="' +
      ZJS.escapeHtml(w.title) +
      '" loading="lazy">' +
      '<div class="author-work-card-body"><span class="gallery-item-tag">' +
      ZJS.escapeHtml(isAr ? 'AR截图' : w.tag) +
      '</span>' +
      '<h3 class="author-work-card-title">' +
      '<span class="author-work-card-title-text">' +
      ZJS.escapeHtml(w.title) +
      '</span>' +
      (isSelf ? renameIconHtml(w.id) : '') +
      '</h3></div></a>' +
      manage +
      '</div>'
    );
  }
})();
