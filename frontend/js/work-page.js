/**
 * 统一作品详情 work.html?id=xxx
 * 展厅作品（含 DIY）均展示互动、合作手艺人定制与指间塑统筹入口
 */
(function () {
  var root = document.getElementById('work-root');
  if (!root) return;

  var workId = ZJS.getQuery('id');
  if (!workId) {
    root.innerHTML = '<p class="section-desc">缺少作品 ID 参数。</p>';
    return;
  }

  function renderClassicDetail(work, author, artisans, eng) {
    root.innerHTML =
      '<nav class="breadcrumb"><a href="index.html">首页</a><span>/</span><a href="gallery.html">数字化展厅</a><span>/</span>' +
      ZJS.escapeHtml(work.title) +
      '</nav>' +
      renderOwnerManageBar(work) +
      '<div class="work-detail-layout">' +
      '<div class="work-detail-main">' +
      '<div class="work-detail-visual"><img src="' +
      ZJS.escapeAttr(work.image || (ZJS.workPlaceholderImage ? ZJS.workPlaceholderImage() : '')) +
      '" alt="' +
      ZJS.escapeHtml(work.title) +
      '"></div>' +
      engageSectionHtml(work, eng) +
      '</div>' +
      '<aside class="work-detail-side">' +
      '<h1>' + ZJS.escapeHtml(work.title) + '</h1>' +
      '<p class="work-detail-meta">创作者：<strong><a href="' + ZJS.profileUrl(work.userId) + '" class="author-link">' +
      ZJS.escapeHtml(author ? author.name || author.handle : '') + '</a></strong><br>发布时间：' +
      ZJS.escapeHtml(work.publishedAt || '—') + '</p>' +
      '<p class="work-detail-desc">' + ZJS.escapeHtml(work.desc) + '</p>' +
      '<div class="work-custom-box"><h3>选择合作手艺人定制</h3><p>以下手艺人均可承接实物定制，请点击选择。</p>' +
      '<div class="artisan-pick-list">' + renderArtisanPick(artisans, work) + '</div>' +
      '<a href="index.html#about" class="btn btn-outline" style="width:100%;justify-content:center;margin-top:12px;">联系指间塑统筹定制</a></div>' +
      '<a href="gallery.html" class="btn btn-outline" style="width:100%;justify-content:center;">← 返回展厅</a>' +
      '</aside></div>';

    bindClassicEngage(workId);
    bindOwnerManage(work);
    loadWorkReviews(work.id);
  }

  /** 真实花饽饽照片：大图 + 图片下方作品描述，不提供进入面塑 DIY 工作台 */
  function renderPhotoDetail(work, author, artisans, eng) {
    root.innerHTML =
      '<nav class="breadcrumb"><a href="index.html">首页</a><span>/</span><a href="gallery.html">数字化展厅</a><span>/</span>' +
      ZJS.escapeHtml(work.title) +
      '</nav>' +
      renderOwnerManageBar(work) +
      '<div class="work-detail-layout">' +
      '<div class="work-detail-main">' +
      '<div class="work-detail-visual work-detail-visual--photo"><img src="' +
      ZJS.escapeAttr(work.image || (ZJS.workPlaceholderImage ? ZJS.workPlaceholderImage() : '')) +
      '" alt="' +
      ZJS.escapeHtml(work.title) +
      '"></div>' +
      '<section class="work-photo-desc"><h2>作品描述</h2><p>' +
      ZJS.escapeHtml(work.desc || '作者还没有留下描述。') +
      '</p></section>' +
      engageSectionHtml(work, eng) +
      '</div>' +
      '<aside class="work-detail-side">' +
      '<h1>' + ZJS.escapeHtml(work.title) + '</h1>' +
      '<p class="work-detail-meta">创作者：<strong><a href="' + ZJS.profileUrl(work.userId) + '" class="author-link">' +
      ZJS.escapeHtml(author ? author.name || author.handle : '') + '</a></strong><br>发布时间：' +
      ZJS.escapeHtml(work.publishedAt || '—') + '</p>' +
      '<p class="work-photo-note">这是一张真实花饽饽照片，可以照着这张图向手艺人定制实物；照片本身不进面塑 DIY 工作台。</p>' +
      '<div class="work-custom-box"><h3>选择合作手艺人定制</h3><p>以下手艺人均可承接实物定制，请点击选择。</p>' +
      '<div class="artisan-pick-list">' + renderArtisanPick(artisans, work) + '</div>' +
      '<a href="index.html#about" class="btn btn-outline" style="width:100%;justify-content:center;margin-top:12px;">联系指间塑统筹定制</a></div>' +
      '<a href="gallery.html" class="btn btn-outline" style="width:100%;justify-content:center;">← 返回展厅</a>' +
      '</aside></div>';

    bindClassicEngage(workId);
    bindOwnerManage(work);
    loadWorkReviews(work.id);
  }

  function renderArtisanPick(artisans, work) {
    return artisans
      .map(function (a) {
        // 手艺人详情页带上 workId，便于在该页把作品作为定制订单推送给手艺人
        var link = a.link || '';
        if (link.indexOf('artisan-co.html') === 0) {
          link += (link.indexOf('?') >= 0 ? '&' : '?') + 'workId=' + encodeURIComponent(work.id);
        }
        return (
          '<a href="' + link + '" class="artisan-pick-item">' +
          '<img src="' + ZJS.escapeAttr(a.image) + '" alt="' + ZJS.escapeHtml(a.name) + '" width="48" height="48" loading="lazy">' +
          '<div class="artisan-pick-info"><strong>' + ZJS.escapeHtml(a.name) + '</strong>' +
          '<span class="artisan-pick-role">' + ZJS.escapeHtml(a.role) + '</span>' +
          '<span class="artisan-pick-meta">' + ZJS.escapeHtml(a.meta) + '</span></div>' +
          '<span class="artisan-pick-arrow">→</span></a>'
        );
      })
      .join('');
  }

  /** 作品详情里这栏叫「需求」，空状态也一起换说法 */
  var DEMAND_EMPTY_TEXT = '暂无需求，来说说你的想法吧';

  function engageSectionHtml(work, eng) {
    return (
      '<section class="work-engage" id="comments">' +
      '<div class="work-engage-head"><h2>互动</h2>' +
      '<div class="work-engage-actions">' +
      '<button type="button" class="work-like-btn' + (eng.likedByMe ? ' is-liked' : '') + '" id="work-like-btn" data-work-id="' + ZJS.escapeHtml(work.id) + '" aria-pressed="' + eng.likedByMe + '">' +
      ZJS.heartIcon(eng.likedByMe) + '<span id="work-like-count">' + eng.likeCount + '</span> 赞</button>' +
      '<span class="work-comment-stat">' + ZJS.commentIcon() + '<span id="work-comment-count">' + eng.commentCount + '</span> 条需求</span>' +
      '</div></div>' +
      '<div class="work-reviews" id="work-reviews" hidden></div>' +
      '<div class="work-comments-panel"><h3>新增需求</h3><div id="work-comment-list">' + ZJS.renderCommentList(eng.comments, DEMAND_EMPTY_TEXT) + '</div>' +
      '<div id="work-comment-form-wrap">' + ZJS.renderCommentForm(work.id, '写下你的新需求…', '发送新需求') + '</div></div></section>'
    );
  }

  function bindClassicEngage(workId) {
    var likeBtn = document.getElementById('work-like-btn');
    if (likeBtn) {
      likeBtn.addEventListener('click', function () {
        if (!ZJS.requireLogin('点赞')) return;
        Api.toggleWorkLike(workId).then(function (res) {
          if (res.needLogin) {
            ZJS.requireLogin('点赞');
            return;
          }
          if (res.ok && res.engagement) {
            likeBtn.classList.toggle('is-liked', res.engagement.likedByMe);
            likeBtn.setAttribute('aria-pressed', res.engagement.likedByMe);
            likeBtn.innerHTML =
              ZJS.heartIcon(res.engagement.likedByMe) +
              '<span id="work-like-count">' + res.engagement.likeCount + '</span> 赞';
            document.getElementById('work-comment-list').innerHTML = ZJS.renderCommentList(res.engagement.comments, DEMAND_EMPTY_TEXT);
            document.getElementById('work-comment-count').textContent = res.engagement.commentCount;
          }
        });
      });
    }

    var formWrap = document.getElementById('work-comment-form-wrap');
    if (formWrap) {
      formWrap.addEventListener('submit', function (e) {
        var form = e.target.closest('.comment-form');
        if (!form) return;
        e.preventDefault();
        var input = form.querySelector('.comment-input');
        if (!input || !ZJS.requireLogin('发送新需求')) return;
        /* 点击发送响一声，和提交订单需求保持一致 */
        if (ZJS.playOrderPushSound) ZJS.playOrderPushSound();
        Api.addWorkComment(workId, input.value).then(function (res) {
          if (res.needLogin) {
            ZJS.requireLogin('发送新需求');
            return;
          }
          if (!res.ok) {
            alert(res.message || '发送失败');
            return;
          }
          input.value = '';
          document.getElementById('work-comment-list').innerHTML = ZJS.renderCommentList(res.engagement.comments, DEMAND_EMPTY_TEXT);
          document.getElementById('work-comment-count').textContent = res.engagement.commentCount;
        });
      });
    }

    if (location.hash === '#comments') {
      var section = document.getElementById('comments');
      if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function isPhotoWork(work) {
    return work && (work.workType === 'photo' || work.tag === '照片作品');
  }

  function renderOwnerManageBar(work) {
    var uid = Api.getCurrentUserId();
    if (!ZJS.canManageWork(work, uid)) return '';
    /* 照片作品没有工作台快照，不提供「编辑作品」，只保留删除 */
    var editBtn = isPhotoWork(work)
      ? ''
      : '<a href="' +
        ZJS.studioEditUrl(work.id) +
        '" class="btn btn-primary btn-sm">编辑作品</a>';
    return (
      '<div class="work-owner-actions">' +
      editBtn +
      '<button type="button" class="btn btn-outline btn-sm btn-danger-outline" id="work-delete-btn" data-work-id="' +
      ZJS.escapeHtml(work.id) +
      '" data-work-title="' +
      ZJS.escapeAttr(work.title) +
      '">删除作品</button>' +
      '</div>'
    );
  }

  function bindOwnerManage(work) {
    var delBtn = document.getElementById('work-delete-btn');
    if (!delBtn) return;
    delBtn.addEventListener('click', function () {
      var title = delBtn.getAttribute('data-work-title') || '该作品';
      if (!confirm('确定删除「' + title + '」？')) return;
      Api.deleteWork(work.id).then(function (res) {
        if (!res.ok) {
          alert(res.message || '删除失败');
          return;
        }
        var profile =
          typeof ZJS.resolve === 'function'
            ? ZJS.resolve('profile.html?id=me')
            : 'profile.html?id=me';
        window.location.href = profile;
      });
    });
  }

  function reviewStarsHtml(rating) {
    var n = Math.max(0, Math.min(5, Number(rating || 0)));
    var html = '<span class="rating-stars" aria-label="' + n + ' 星">';
    for (var i = 1; i <= 5; i++) {
      html += '<span class="rating-star' + (i <= n ? ' is-on' : '') + '">★</span>';
    }
    return html + '</span>';
  }

  function reviewCardHtml(r) {
    var photos = (r.images || [])
      .map(function (src) {
        return (
          '<a class="review-photo" href="' +
          ZJS.escapeAttr(src) +
          '" target="_blank" rel="noopener">' +
          '<img src="' +
          ZJS.escapeAttr(src) +
          '" alt="点评照片" loading="lazy"></a>'
        );
      })
      .join('');
    return (
      '<article class="review-card">' +
      '<div class="review-card-head">' +
      reviewStarsHtml(r.rating) +
      '<a class="review-author" href="' +
      ZJS.profileUrl(r.userId) +
      '">' +
      ZJS.escapeHtml(r.userName || '用户') +
      '</a>' +
      '<time class="review-time">' +
      ZJS.escapeHtml(ZJS.formatCommentTime ? ZJS.formatCommentTime(r.createdAt) : '') +
      '</time>' +
      '</div>' +
      (r.content ? '<p class="review-text">' + ZJS.escapeHtml(r.content) + '</p>' : '') +
      (photos ? '<div class="review-photos-static">' + photos + '</div>' : '') +
      '</article>'
    );
  }

  /** 互动区里的点评：作品没发布到展厅时，后端只给作者本人返回数据 */
  function loadWorkReviews(id) {
    var box = document.getElementById('work-reviews');
    if (!box || typeof Api.getWorkReviews !== 'function') return;
    Api.getWorkReviews(id).then(function (list) {
      if (!list || !list.length) return;
      box.hidden = false;
      box.innerHTML =
        '<div class="work-reviews-head"><h3>点评</h3><span class="work-reviews-count">' +
        list.length +
        ' 条</span></div>' +
        list.map(reviewCardHtml).join('');
    });
  }

  Promise.all([Api.getWork(workId), Api.getWorkEngagement(workId)]).then(function (res) {
    var work = res[0];
    var eng = res[1];
    if (!work) {
      root.innerHTML = '<p class="section-desc">未找到该作品。</p>';
      return;
    }

    return Promise.all([Api.getUser(work.userId), Api.getAllArtisansForPick()]).then(function (pair) {
      var author = pair[0];
      var artisans = pair[1];
      document.title = work.title + ' — 指间塑';
      if (isPhotoWork(work)) {
        renderPhotoDetail(work, author, artisans, eng);
      } else {
        renderClassicDetail(work, author, artisans, eng);
      }
    });
  });
})();
