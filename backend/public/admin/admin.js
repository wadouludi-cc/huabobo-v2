(function () {
  'use strict';

  var TOKEN_KEY = 'zhijiansu_admin_token';
  var API_BASE_KEY = 'zhijiansu_admin_api_base';

  var loginScreen = document.getElementById('login-screen');
  var loginForm = document.getElementById('login-form');
  var loginError = document.getElementById('login-error');
  var loginStatus = document.getElementById('login-status');
  var apiBaseInput = document.getElementById('api-base-input');
  var btnLoginSubmit = document.getElementById('btn-login-submit');

  function resolveApiBase() {
    var saved = localStorage.getItem(API_BASE_KEY);
    if (saved) return saved.replace(/\/$/, '');
    if (window.ADMIN_API_BASE) return String(window.ADMIN_API_BASE).replace(/\/$/, '');
    if (window.location.protocol === 'file:') {
      return 'http://127.0.0.1:3000';
    }
    return window.location.origin.replace(/\/$/, '');
  }

  function getApiBase() {
    return resolveApiBase();
  }

  function saveApiBaseFromInput() {
    if (apiBaseInput && apiBaseInput.value.trim()) {
      var v = apiBaseInput.value.trim().replace(/\/$/, '');
      localStorage.setItem(API_BASE_KEY, v);
      return v;
    }
    return getApiBase();
  }

  if (apiBaseInput) {
    apiBaseInput.value = getApiBase();
  }

  function friendlyFetchError(err) {
    var msg = (err && err.message) || '请求失败';
    if (msg === 'Failed to fetch' || msg.indexOf('NetworkError') >= 0 || msg.indexOf('fetch') >= 0) {
      return (
        '无法连接后台 API（' +
        getApiBase() +
        '）\n\n请检查：\n' +
        '1. 后端服务已启动（本地 `npm start` / 生产 `docker compose ps` 全 Up）\n' +
        '2. 同源部署无需放行端口；若前后端分开部署，在服务器安全组放行后端端口\n' +
        '3. 浏览器直接打开：' + getApiBase() + '/api/health\n' +
        '4. 本地打开 HTML 时，请在登录页确认 API 地址正确'
      );
    }
    return msg;
  }

  function isFileProtocolPage() {
    return window.location.protocol === 'file:';
  }

  function adminAssetUrl(relativePath) {
    return new URL(relativePath, window.location.href).href;
  }

  function warnIfFileProtocol() {
    if (!isFileProtocolPage()) return;
    var base = getApiBase();
    var tip = '本地文件模式：缩略图在本机生成；数据保存到 ' + base + '（可在下方修改 API 地址）';
    console.info('[admin]', tip);
    if (loginStatus) {
      loginStatus.textContent = tip;
      loginStatus.className = 'login-status';
    }
  }

  function pingApi() {
    if (!loginStatus) return;
    var base = getApiBase();
    loginStatus.textContent = '正在检测后台 ' + base + ' …';
    loginStatus.className = 'login-status';
    fetch(base + '/api/health', { method: 'GET', mode: 'cors' })
      .then(function (r) {
        return r.json();
      })
      .then(function (data) {
        if (data && data.ok) {
          var dbTip =
            data.db === 'connected'
              ? ''
              : '（⚠ 数据库未连接，保存新闻/艺人会失败）';
          loginStatus.textContent = '后台已连通' + dbTip;
          loginStatus.className = 'login-status ' + (data.db === 'connected' ? 'is-ok' : 'is-bad');
        } else {
          throw new Error('服务异常');
        }
      })
      .catch(function () {
        loginStatus.textContent = '后台未连通，请检查 Node 是否启动、3000 端口是否开放';
        loginStatus.className = 'login-status is-bad';
      });
  }
  var app = document.getElementById('app');
  var panelTitle = document.getElementById('panel-title');
  var adminUserEl = document.getElementById('admin-user');

  function token() {
    return localStorage.getItem(TOKEN_KEY) || '';
  }

  function setToken(t) {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  }

  function api(path, options) {
    options = options || {};
    var headers = options.headers || {};
    if (token()) headers.Authorization = 'Bearer ' + token();
    if (options.body && !(options.body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(options.body);
    }
    var timeoutMs = options.timeout || 45000;
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = controller
      ? setTimeout(function () {
          controller.abort();
        }, timeoutMs)
      : null;

    return fetch(getApiBase() + path, {
      method: options.method || 'GET',
      headers: headers,
      body: options.body,
      signal: controller ? controller.signal : undefined
    })
      .then(function (res) {
        return res.text().then(function (text) {
          var data;
          try {
            data = text ? JSON.parse(text) : {};
          } catch (e2) {
            throw new Error(
              '服务器返回异常（HTTP ' +
                res.status +
                '）。若刚更新过后台，请确认 routes/artisans.js、middleware/upload.js 已上传并重启 Node'
            );
          }
          if (!res.ok) {
            var err = new Error((data && data.message) || '请求失败');
            err.status = res.status;
            throw err;
          }
          return data;
        });
      })
      .catch(function (err) {
        if (err && err.name === 'AbortError') {
          throw new Error(
            '请求超时（' +
              Math.round(timeoutMs / 1000) +
              ' 秒）。常见原因：① 数据库未连接 ② 图片过大 ③ 服务器未重启最新代码。请先打开 ' +
              getApiBase() +
              '/api/health 查看 db 是否为 connected'
          );
        }
        if (err && err.message === 'Failed to fetch') {
          throw new Error(friendlyFetchError(err));
        }
        throw err;
      })
      .finally(function () {
        if (timer) clearTimeout(timer);
      });
  }

  /**
   * 带上传进度的请求。fetch 无法获取上传进度，大文件（GLB）改用 XHR。
   * options: { method, body, timeout, onProgress(loaded,total), onUploadComplete() }
   */
  function apiUpload(path, options) {
    options = options || {};
    var timeoutMs = options.timeout || 120000;
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open(options.method || 'POST', getApiBase() + path, true);
      if (token()) xhr.setRequestHeader('Authorization', 'Bearer ' + token());
      xhr.timeout = timeoutMs;

      if (xhr.upload && typeof options.onProgress === 'function') {
        xhr.upload.onprogress = function (evt) {
          if (evt.lengthComputable) options.onProgress(evt.loaded, evt.total);
        };
      }
      if (xhr.upload && typeof options.onUploadComplete === 'function') {
        xhr.upload.onload = function () {
          options.onUploadComplete();
        };
      }

      xhr.onload = function () {
        var text = xhr.responseText || '';
        var data;
        try {
          data = text ? JSON.parse(text) : {};
        } catch (e2) {
          reject(new Error('服务器返回异常（HTTP ' + xhr.status + '）。请确认后端服务已重启最新代码。'));
          return;
        }
        if (xhr.status < 200 || xhr.status >= 300) {
          var err = new Error((data && data.message) || '上传失败');
          err.status = xhr.status;
          reject(err);
          return;
        }
        resolve(data);
      };
      xhr.onerror = function () {
        reject(new Error('网络错误，上传失败。请检查后端服务（' + getApiBase() + '）是否正常。'));
      };
      xhr.ontimeout = function () {
        reject(new Error('上传超时（' + Math.round(timeoutMs / 1000) + ' 秒），请检查网络后重试。'));
      };
      xhr.onabort = function () {
        reject(new Error('上传已取消'));
      };

      xhr.send(options.body);
    });
  }

  function formatFileSize(bytes) {
    if (!bytes || bytes < 0) return '0 B';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1024 / 1024).toFixed(1) + ' MB';
  }

  function fieldVal(id) {
    var el = document.getElementById(id);
    return el ? el.value : '';
  }

  function onEl(id, event, handler) {
    var el = document.getElementById(id);
    if (el) el.addEventListener(event, handler);
  }

  function validateArtisanUploads() {
    var maxBytes = 8 * 1024 * 1024;
    var total = 0;
    var checks = [
      { el: document.getElementById('artisan-image'), label: '头像' },
      { el: document.getElementById('artisan-wechat-qr'), label: '微信二维码' }
    ];
    var i;
    for (i = 0; i < checks.length; i++) {
      var file = checks[i].el && checks[i].el.files[0];
      if (!file) continue;
      if (file.size > maxBytes) {
        return checks[i].label + ' 超过 8MB，请压缩后重试';
      }
      total += file.size;
    }
    var portfolioInputs = document.querySelectorAll('#artisan-portfolio-list .portfolio-file');
    for (i = 0; i < portfolioInputs.length; i++) {
      var pf = portfolioInputs[i].files[0];
      if (!pf) continue;
      if (pf.size > maxBytes) {
        return '作品 ' + (i + 1) + ' 图片超过 8MB，请压缩后重试';
      }
      total += pf.size;
    }
    if (total > 24 * 1024 * 1024) {
      return '本次上传图片合计超过 24MB，请减少数量或压缩后再保存';
    }
    return '';
  }

  function artisanApiSupportsDetail(data) {
    return !!(data && (data.portfolio !== undefined || data.contact !== undefined));
  }

  function showFormError(id, message) {
    var el = document.getElementById(id);
    if (!el) {
      alert(message);
      return;
    }
    el.textContent = message;
    el.hidden = !message;
  }

  function showLogin() {
    document.body.classList.remove('admin-auth');
    document.body.classList.add('admin-guest');
    loginScreen.hidden = false;
    app.hidden = true;
    if (typeof closeHumanPreview === 'function') closeHumanPreview();
    setToken('');
  }

  function showApp() {
    document.body.classList.remove('admin-guest');
    document.body.classList.add('admin-auth');
    loginScreen.hidden = true;
    app.hidden = false;
    bootModelThumbModule().catch(function () {});
    startAddressBadgePolling();
  }

  function escapeHtml(s) {
    if (!s) return '';
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function drawLineChart(canvas, labels, values, color, labelKey) {
    var ctx = canvas.getContext('2d');
    var w = canvas.width;
    var h = canvas.height;
    var pad = { top: 24, right: 20, bottom: 36, left: 44 };
    var cw = w - pad.left - pad.right;
    var ch = h - pad.top - pad.bottom;
    var max = Math.max.apply(null, values.concat([1]));

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(30,77,107,0.12)';
    ctx.lineWidth = 1;
    for (var g = 0; g <= 4; g++) {
      var gy = pad.top + (ch * g) / 4;
      ctx.beginPath();
      ctx.moveTo(pad.left, gy);
      ctx.lineTo(w - pad.right, gy);
      ctx.stroke();
    }

    var points = [];
    for (var i = 0; i < values.length; i++) {
      var x = pad.left + (cw * i) / Math.max(values.length - 1, 1);
      var y = pad.top + ch - (values[i] / max) * ch;
      points.push({ x: x, y: y });
    }

    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    points.forEach(function (p, idx) {
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();

    ctx.fillStyle = color;
    points.forEach(function (p) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.fillStyle = '#5c6378';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'center';
    labels.forEach(function (lb, i) {
      var x = pad.left + (cw * i) / Math.max(labels.length - 1, 1);
      ctx.fillText(lb.slice(5), x, h - 10);
    });

    ctx.textAlign = 'right';
    for (var j = 0; j <= 4; j++) {
      var val = Math.round((max * (4 - j)) / 4);
      var yy = pad.top + (ch * j) / 4;
      ctx.fillText(String(val), pad.left - 8, yy + 4);
    }
  }

  function loadDashboard() {
    return api('/api/admin/dashboard').then(function (res) {
      var d = res.data;
      document.getElementById('stat-users').textContent = d.totalUsers;
      document.getElementById('stat-works').textContent = d.totalWorks;
      var labels = d.userTrend.map(function (x) {
        return x.date;
      });
      drawLineChart(
        document.getElementById('chart-new'),
        labels,
        d.userTrend.map(function (x) {
          return x.count;
        }),
        '#c41e3a'
      );
      drawLineChart(
        document.getElementById('chart-total'),
        labels,
        d.userTotalTrend.map(function (x) {
          return x.total;
        }),
        '#1e4d6b'
      );
    });
  }

  var NEWS_PAGE_SIZE = 5;
  var newsPage = 1;
  var newsEditor = null;
  var NEWS_TITLE_MAX = 120;
  var NEWS_SUMMARY_MAX = 500;
  var NEWS_CONTENT_MAX = 20000;
  var selectedNewsImage = null;
  var newsImageOverlay = null;
  var newsImageOverlayScrollEl = null;

  function destroyNewsEditor() {
    clearNewsEditorImageSelection();
    if (newsEditor) {
      newsEditor.destroy();
      newsEditor = null;
    }
  }

  function getNewsEditorContentsEl() {
    return (
      document.querySelector('#news-editor-mount .toastui-editor-ww-container .ProseMirror') ||
      document.querySelector('#news-editor-mount .ProseMirror') ||
      document.querySelector('#news-editor-mount .toastui-editor-contents')
    );
  }

  function bindNewsImageSelection() {
    var mount = document.getElementById('news-editor-mount');
    if (!mount || mount._imgSelBound) return;
    mount._imgSelBound = true;

    mount.addEventListener(
      'mousedown',
      function (e) {
        if (e.target.closest('.news-img-resize-handle')) return;
        var img = e.target.closest('#news-editor-mount img');
        if (img && img.closest('.ProseMirror, .toastui-editor-contents')) {
          e.preventDefault();
          e.stopPropagation();
          selectNewsEditorImage(img);
          return;
        }
        if (!e.target.closest('.news-img-resize-overlay')) {
          clearNewsEditorImageSelection();
        }
      },
      true
    );
  }

  function clearNewsEditorImageSelection() {
    selectedNewsImage = null;
    if (newsImageOverlayScrollEl && newsImageOverlayScrollEl._newsImgScroll) {
      newsImageOverlayScrollEl.removeEventListener('scroll', newsImageOverlayScrollEl._newsImgScroll);
      newsImageOverlayScrollEl._newsImgScroll = null;
    }
    newsImageOverlayScrollEl = null;
    if (newsImageOverlay && newsImageOverlay.parentNode) {
      newsImageOverlay.parentNode.removeChild(newsImageOverlay);
    }
    newsImageOverlay = null;
    var root = getNewsEditorContentsEl();
    if (root) {
      root.querySelectorAll('img.news-editor-img-selected').forEach(function (img) {
        img.classList.remove('news-editor-img-selected');
      });
    }
  }

  function positionNewsImageOverlay() {
    if (!newsImageOverlay || !selectedNewsImage) return;
    var contents = getNewsEditorContentsEl();
    if (!contents || !contents.contains(selectedNewsImage)) {
      clearNewsEditorImageSelection();
      return;
    }
    var box = newsImageOverlay.querySelector('.news-img-resize-box');
    if (!box) return;
    var cr = contents.getBoundingClientRect();
    var ir = selectedNewsImage.getBoundingClientRect();
    newsImageOverlay.style.left = ir.left - cr.left + contents.scrollLeft + 'px';
    newsImageOverlay.style.top = ir.top - cr.top + contents.scrollTop + 'px';
    box.style.width = ir.width + 'px';
    box.style.height = ir.height + 'px';
  }

  function attachNewsImageOverlay(img) {
    clearNewsEditorImageSelection();
    selectedNewsImage = img;
    img.classList.add('news-editor-img-selected');

    var contents = getNewsEditorContentsEl();
    if (!contents) return;

    var host = contents.parentElement;
    if (host && getComputedStyle(host).position === 'static') {
      host.style.position = 'relative';
    }

    newsImageOverlay = document.createElement('div');
    newsImageOverlay.className = 'news-img-resize-overlay';
    newsImageOverlay.id = 'news-img-resize-overlay';

    var box = document.createElement('div');
    box.className = 'news-img-resize-box';

    var handle = document.createElement('div');
    handle.className = 'news-img-resize-handle';
    handle.title = '拖拽缩放';
    box.appendChild(handle);
    newsImageOverlay.appendChild(box);
    host.appendChild(newsImageOverlay);
    positionNewsImageOverlay();

    newsImageOverlayScrollEl = contents;
    var onScroll = function () {
      positionNewsImageOverlay();
    };
    contents._newsImgScroll = onScroll;
    contents.addEventListener('scroll', onScroll);

    handle.addEventListener('mousedown', function (e) {
      e.preventDefault();
      e.stopPropagation();
      var startX = e.clientX;
      var startWidth = selectedNewsImage.offsetWidth;
      var maxWidth = contents.clientWidth || startWidth;

      function onMove(ev) {
        var next = Math.max(80, Math.min(maxWidth, startWidth + (ev.clientX - startX)));
        var pct = Math.min(100, Math.round((next / maxWidth) * 100));
        selectedNewsImage.style.width = pct + '%';
        selectedNewsImage.style.height = 'auto';
        selectedNewsImage.style.maxWidth = '100%';
        positionNewsImageOverlay();
      }

      function onUp() {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        updateNewsCharCount();
      }

      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });
  }

  function selectNewsEditorImage(img) {
    if (!img) return;
    attachNewsImageOverlay(img);
  }

  function selectLastEditorImage() {
    var contents = getNewsEditorContentsEl();
    if (!contents) return;
    var imgs = contents.querySelectorAll('img');
    if (imgs.length) selectNewsEditorImage(imgs[imgs.length - 1]);
  }

  function ensureNewsEditor() {
    var mount = document.getElementById('news-editor-mount');
    if (!mount) return null;
    if (newsEditor) return newsEditor;
    if (!window.toastui || !window.toastui.Editor) {
      mount.innerHTML = '<p class="form-error">编辑器加载失败，请刷新页面后重试</p>';
      return null;
    }
    newsEditor = new toastui.Editor({
      el: mount,
      height: '560px',
      initialEditType: 'wysiwyg',
      previewStyle: 'tab',
      hideModeSwitch: true,
      usageStatistics: false,
      toolbarItems: [
        ['heading', 'bold', 'italic', 'strike'],
        ['hr', 'quote'],
        ['ul', 'ol'],
        ['table', 'link']
      ]
    });
    newsEditor.on('change', function () {
      updateNewsCharCount();
      if (selectedNewsImage && !document.body.contains(selectedNewsImage)) {
        clearNewsEditorImageSelection();
      } else {
        positionNewsImageOverlay();
      }
    });
    bindNewsImageSelection();
    updateNewsCharCount();
    return newsEditor;
  }

  function dispatchEditorKey(key, opts) {
    opts = opts || {};
    var pm = getNewsEditorContentsEl();
    if (!pm) return;
    pm.focus();
    var init = {
      key: key,
      code: key,
      keyCode: key === 'Enter' ? 13 : 0,
      which: key === 'Enter' ? 13 : 0,
      bubbles: true,
      cancelable: true,
      composed: true,
      shiftKey: !!opts.shiftKey
    };
    pm.dispatchEvent(new KeyboardEvent('keydown', init));
    pm.dispatchEvent(new KeyboardEvent('keyup', init));
  }

  function insertNewsNewParagraph() {
    ensureNewsEditor();
    dispatchEditorKey('Enter');
    clearNewsEditorImageSelection();
    updateNewsCharCount();
  }

  function insertNewsSoftBreak() {
    ensureNewsEditor();
    dispatchEditorKey('Enter', { shiftKey: true });
    updateNewsCharCount();
  }

  function getNewsEditorBlockElement() {
    var pm = getNewsEditorContentsEl();
    if (!pm) return null;

    if (selectedNewsImage && pm.contains(selectedNewsImage)) {
      return selectedNewsImage.closest('p') || selectedNewsImage.parentElement;
    }

    var sel = window.getSelection();
    if (!sel || !sel.rangeCount) return null;
    var node = sel.anchorNode;
    if (!node || !pm.contains(node)) return null;
    if (node.nodeType === 3) node = node.parentElement;

    var block = node;
    while (block && block !== pm) {
      if (/^(P|H1|H2|H3|H4|H5|H6|DIV|LI|BLOCKQUOTE|TD|TH|FIGURE)$/.test(block.tagName)) {
        return block;
      }
      block = block.parentElement;
    }
    return null;
  }

  function snapshotImagesInBlock(block) {
    var snaps = [];
    if (!block) return snaps;
    block.querySelectorAll('img').forEach(function (img) {
      snaps.push({
        el: img,
        width: img.style.width,
        height: img.style.height,
        maxWidth: img.style.maxWidth,
        display: img.style.display,
        marginLeft: img.style.marginLeft,
        marginRight: img.style.marginRight,
        pixelWidth: img.offsetWidth
      });
    });
    return snaps;
  }

  function restoreImageDimensions(snaps) {
    snaps.forEach(function (s) {
      if (s.width) {
        s.el.style.width = s.width;
      } else if (s.pixelWidth > 0) {
        s.el.style.width = s.pixelWidth + 'px';
      }
      s.el.style.height = s.height || 'auto';
      s.el.style.maxWidth = s.maxWidth || '100%';
    });
  }

  function blockHasOnlyImages(block) {
    if (!block) return false;
    var imgs = block.querySelectorAll('img');
    if (!imgs.length) return false;
    var clone = block.cloneNode(true);
    clone.querySelectorAll('img').forEach(function (img) {
      img.remove();
    });
    return !(clone.textContent || '').replace(/\u200b/g, '').trim();
  }

  function applyNewsTextAlign(align) {
    ensureNewsEditor();
    var pm = getNewsEditorContentsEl();
    if (!pm) return;
    pm.focus();

    var block = getNewsEditorBlockElement();
    if (!block) {
      alert('请先把光标放在要调整的段落里，或选中图片');
      return;
    }

    var snaps = snapshotImagesInBlock(block);
    var hasImages = snaps.length > 0;
    var imageOnly = hasImages && blockHasOnlyImages(block);

    if (hasImages) {
      restoreImageDimensions(snaps);
    }

    if (imageOnly) {
      block.style.textAlign = '';
      snaps.forEach(function (s) {
        var img = s.el;
        img.style.display = 'block';
        img.style.maxWidth = '100%';
        img.style.height = s.height || 'auto';
        if (align === 'center') {
          img.style.marginLeft = 'auto';
          img.style.marginRight = 'auto';
        } else if (align === 'right') {
          img.style.marginLeft = 'auto';
          img.style.marginRight = '0';
        } else {
          img.style.marginLeft = '0';
          img.style.marginRight = '0';
        }
      });
    } else if (hasImages) {
      if (align === 'left') {
        block.style.textAlign = '';
      } else {
        block.style.textAlign = align;
      }
      snaps.forEach(function (s) {
        var img = s.el;
        img.style.display = 'inline-block';
        img.style.verticalAlign = 'top';
        img.style.marginLeft = '';
        img.style.marginRight = '';
        img.style.maxWidth = '100%';
        img.style.height = s.height || 'auto';
        if (s.width) {
          img.style.width = s.width;
        } else if (s.pixelWidth > 0) {
          img.style.width = s.pixelWidth + 'px';
        }
      });
    } else {
      if (align === 'left') {
        block.style.textAlign = '';
      } else {
        block.style.textAlign = align;
      }
    }

    if (selectedNewsImage && block.contains(selectedNewsImage)) {
      setTimeout(positionNewsImageOverlay, 0);
    }
    updateNewsCharCount();
  }

  function getNewsEditorCharCount() {
    if (!newsEditor) return 0;
    if (typeof newsEditor.getCharacterCount === 'function') {
      return newsEditor.getCharacterCount();
    }
    if (typeof newsEditor.getText === 'function') {
      return newsEditor.getText().length;
    }
    return getNewsEditorContent().length;
  }

  function updateNewsCharCount() {
    var el = document.getElementById('news-char-count');
    if (!el) return;
    var count = getNewsEditorCharCount();
    el.textContent = count.toLocaleString() + ' / ' + NEWS_CONTENT_MAX.toLocaleString() + ' 字';
    el.classList.toggle('is-over', count > NEWS_CONTENT_MAX);
  }

  function validateNewsForm() {
    var title = document.getElementById('news-title').value.trim();
    var summary = document.getElementById('news-summary').value;
    var contentLen = getNewsEditorCharCount();
    if (!title) {
      alert('请填写标题');
      return false;
    }
    if (title.length > NEWS_TITLE_MAX) {
      alert('标题最多 ' + NEWS_TITLE_MAX + ' 字');
      return false;
    }
    if (summary.length > NEWS_SUMMARY_MAX) {
      alert('概述最多 ' + NEWS_SUMMARY_MAX + ' 字');
      return false;
    }
    if (contentLen > NEWS_CONTENT_MAX) {
      alert('正文最多 ' + NEWS_CONTENT_MAX + ' 字，当前 ' + contentLen + ' 字');
      return false;
    }
    return true;
  }

  function getSelectedEditorImage() {
    if (selectedNewsImage && document.body.contains(selectedNewsImage)) {
      return selectedNewsImage;
    }
    return null;
  }

  function applySelectedImageWidth(width) {
    ensureNewsEditor();
    var img = getSelectedEditorImage();
    if (!img) {
      alert('请先点击正文中的图片（会出现蓝色边框），再选择宽度');
      return;
    }
    img.style.width = width;
    img.style.height = 'auto';
    img.style.maxWidth = '100%';
    positionNewsImageOverlay();
    updateNewsCharCount();
  }

  function saveNewsForm() {
    if (!validateNewsForm()) return;
    var id = document.getElementById('news-edit-id').value;
    var fd = new FormData();
    fd.append('title', document.getElementById('news-title').value);
    fd.append('summary', document.getElementById('news-summary').value);
    fd.append('content', getNewsEditorContent());
    var pub = document.getElementById('news-published').value;
    if (pub) fd.append('publishedAt', pub);
    var file = document.getElementById('news-image').files[0];
    if (file) fd.append('image', file);
    var path = id ? '/api/admin/news/' + id : '/api/admin/news';
    api(path, { method: id ? 'PUT' : 'POST', body: fd })
      .then(function () {
        document.getElementById('news-form').hidden = true;
        destroyNewsEditor();
        if (!id) newsPage = 1;
        loadNews(newsPage);
      })
      .catch(function (err) {
        alert(err.message || '保存失败');
      });
  }

  function setNewsEditorContent(content) {
    var editor = ensureNewsEditor();
    if (!editor) return;
    var text = content || '';
    if (text && /<[a-z][\s\S]*>/i.test(text.trim())) {
      editor.setHTML(text);
    } else {
      editor.setMarkdown(text);
    }
    updateNewsCharCount();
  }

  function getNewsEditorContent() {
    if (!newsEditor) return '';
    if (typeof newsEditor.getHTML === 'function') {
      return newsEditor.getHTML();
    }
    return newsEditor.getMarkdown();
  }

  function switchNewsEditorTab(tab) {
    var writePanel = document.getElementById('news-editor-panel');
    var previewPanel = document.getElementById('news-preview-panel');
    var writeBtn = document.getElementById('news-editor-tab-write');
    var previewBtn = document.getElementById('news-editor-tab-preview');
    if (!writePanel || !previewPanel) return;

    if (tab === 'preview') {
      refreshNewsPreview();
      writePanel.hidden = true;
      previewPanel.hidden = false;
      if (writeBtn) {
        writeBtn.classList.remove('is-active');
        writeBtn.setAttribute('aria-selected', 'false');
      }
      if (previewBtn) {
        previewBtn.classList.add('is-active');
        previewBtn.setAttribute('aria-selected', 'true');
      }
      return;
    }

    writePanel.hidden = false;
    previewPanel.hidden = true;
    if (writeBtn) {
      writeBtn.classList.add('is-active');
      writeBtn.setAttribute('aria-selected', 'true');
    }
    if (previewBtn) {
      previewBtn.classList.remove('is-active');
      previewBtn.setAttribute('aria-selected', 'false');
    }
  }

  function refreshNewsPreview() {
    var el = document.getElementById('news-content-preview');
    if (!el) return;
    el.innerHTML = '<p class="field-hint">正在调用后台渲染预览…</p>';
    api('/api/admin/news/preview-content', {
      method: 'POST',
      body: { content: getNewsEditorContent() }
    })
      .then(function (res) {
        el.innerHTML = res.html || '<p class="field-hint">暂无正文</p>';
      })
      .catch(function (err) {
        el.innerHTML = '<p class="form-error">' + escapeHtml(err.message || '预览失败') + '</p>';
      });
  }

  function todayDateInputValue() {
    return new Date().toISOString().slice(0, 10);
  }

  function parseNewsDateInput(value) {
    if (!value) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    var d = new Date(value);
    if (isNaN(d.getTime())) return '';
    return d.toISOString().slice(0, 10);
  }

  function renderTablePager(wrap, meta, onPage) {
    var page = meta.page || 1;
    var pages = meta.pages || 1;
    var total = meta.total || 0;
    if (total <= NEWS_PAGE_SIZE) return;

    var pager = document.createElement('div');
    pager.className = 'table-pager';
    pager.innerHTML =
      '<span class="pager-info">共 ' +
      total +
      ' 条 · 第 ' +
      page +
      ' / ' +
      pages +
      ' 页</span>' +
      '<div class="pager-actions">' +
      '<button type="button" class="btn btn-ghost pager-btn" data-pager="prev"' +
      (page <= 1 ? ' disabled' : '') +
      '>上一页</button>' +
      '<button type="button" class="btn btn-ghost pager-btn" data-pager="next"' +
      (page >= pages ? ' disabled' : '') +
      '>下一页</button>' +
      '</div>';

    pager.querySelectorAll('[data-pager]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (btn.disabled) return;
        var next = btn.getAttribute('data-pager') === 'next' ? page + 1 : page - 1;
        onPage(next);
      });
    });

    wrap.appendChild(pager);
  }

  function newsThumbHtml(url) {
    if (!url) {
      return '<span class="news-list-thumb news-list-thumb--empty">无图</span>';
    }
    return (
      '<img class="news-list-thumb" src="' +
      escapeHtml(url) +
      '" alt="" loading="lazy" decoding="async">'
    );
  }

  function bindNewsThumbErrors(wrap) {
    wrap.querySelectorAll('img.news-list-thumb').forEach(function (img) {
      img.addEventListener('error', function () {
        var span = document.createElement('span');
        span.className = 'news-list-thumb news-list-thumb--empty';
        span.textContent = '无图';
        img.replaceWith(span);
      });
    });
  }

  function loadNews(page) {
    if (typeof page === 'number' && page > 0) newsPage = page;
    return api('/api/news?limit=' + NEWS_PAGE_SIZE + '&page=' + newsPage).then(function (res) {
      var wrap = document.getElementById('news-list');
      var data = res.data || {};
      var list = data.list || [];
      var total = data.total || 0;

      if (!list.length && total > 0 && newsPage > 1) {
        newsPage -= 1;
        return loadNews(newsPage);
      }

      if (!total) {
        wrap.innerHTML = '<p class="empty-hint">暂无新闻，点击「发布新闻」添加</p>';
        return;
      }

      wrap.innerHTML =
        '<table class="data-table data-table-news"><thead><tr>' +
        '<th class="cell-thumb">封面</th><th class="cell-title">标题</th><th class="cell-summary">概述</th><th class="cell-date">发布时间</th><th class="cell-actions">操作</th>' +
        '</tr></thead><tbody>' +
        list
          .map(function (n) {
            return (
              '<tr><td class="cell-thumb">' +
              newsThumbHtml(n.image) +
              '</td><td class="cell-title">' +
              escapeHtml(n.title) +
              '</td><td class="cell-summary">' +
              escapeHtml(n.summary || '—') +
              '</td><td class="cell-date">' +
              escapeHtml(n.publishedAt) +
              '</td><td class="cell-actions"><div class="table-actions">' +
              '<button type="button" class="btn btn-ghost" data-edit-news="' +
              n.id +
              '">编辑</button>' +
              '<button type="button" class="btn btn-danger" data-del-news="' +
              n.id +
              '">删除</button></div></td></tr>'
            );
          })
          .join('') +
        '</tbody></table>';

      renderTablePager(wrap, data, function (p) {
        loadNews(p);
      });

      bindNewsThumbErrors(wrap);

      wrap.querySelectorAll('[data-del-news]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (!confirm('确定删除这条新闻？')) return;
          api('/api/admin/news/' + btn.getAttribute('data-del-news'), { method: 'DELETE' }).then(function () {
            loadNews(newsPage);
          });
        });
      });
      wrap.querySelectorAll('[data-edit-news]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          openNewsForm(btn.getAttribute('data-edit-news'));
        });
      });
    });
  }

  function openNewsForm(id) {
    var form = document.getElementById('news-form');
    form.hidden = false;
    document.getElementById('news-edit-id').value = id || '';
    document.getElementById('news-form-title').textContent = id ? '编辑新闻' : '发布新闻';
    document.getElementById('news-image').value = '';
    showImagePreview(document.getElementById('news-cover-preview'), '');
    switchNewsEditorTab('write');
    destroyNewsEditor();
    if (!id) {
      document.getElementById('news-title').value = '';
      document.getElementById('news-summary').value = '';
      document.getElementById('news-published').value = todayDateInputValue();
      setNewsEditorContent('');
      return;
    }
    api('/api/news/' + id).then(function (res) {
      var n = res.data;
      document.getElementById('news-title').value = n.title;
      document.getElementById('news-summary').value = n.summary || '';
      showImagePreview(document.getElementById('news-cover-preview'), n.image || '');
      document.getElementById('news-published').value = parseNewsDateInput(n.publishedAt);
      setNewsEditorContent(n.content || '');
    });
  }

  function uploadNewsContentImage(file) {
    var fd = new FormData();
    fd.append('image', file);
    return api('/api/admin/news/upload-content-image', { method: 'POST', body: fd });
  }

  function insertNewsContentImages(files) {
    var btn = document.getElementById('news-insert-images');
    if (!files || !files.length) return Promise.resolve();
    ensureNewsEditor();
    if (!newsEditor) return Promise.resolve();

    var list = Array.prototype.slice.call(files);
    btn.disabled = true;
    var origText = btn.textContent;
    btn.textContent = '上传中…';

    var chain = Promise.resolve();
    list.forEach(function (file) {
      chain = chain.then(function () {
        if (!file.type || file.type.indexOf('image/') !== 0) {
          throw new Error('「' + (file.name || '文件') + '」不是图片');
        }
        if (file.size > 8 * 1024 * 1024) {
          throw new Error('「' + (file.name || '文件') + '」超过 8MB');
        }
        return uploadNewsContentImage(file).then(function (res) {
          if (res && res.url) {
            newsEditor.exec('addImage', { imageUrl: res.url, altText: '' });
            updateNewsCharCount();
            setTimeout(selectLastEditorImage, 80);
          }
        });
      });
    });

    return chain
      .then(function () {
        btn.textContent = origText;
        btn.disabled = false;
      })
      .catch(function (err) {
        btn.textContent = origText;
        btn.disabled = false;
        alert(err.message || '图片上传失败');
      });
  }

  function loadUsers(keyword) {
    var q = '?limit=50';
    if (keyword) q += '&keyword=' + encodeURIComponent(keyword);
    var wrap = document.getElementById('users-list');
    return api('/api/admin/users' + q)
      .then(function (res) {
        var list = (res.data && res.data.list) || [];
        if (!list.length) {
          wrap.innerHTML = '<p class="empty-hint">暂无注册用户（用户在前端 register.html 注册后会出现在此）</p>';
          return;
        }
        wrap.innerHTML =
          '<table class="data-table"><thead><tr><th>昵称</th><th>用户名</th><th>注册时间</th><th>操作</th></tr></thead><tbody>' +
          list
            .map(function (u) {
              return (
                '<tr><td>' +
                escapeHtml(u.nickname) +
                '</td><td>' +
                escapeHtml(u.username) +
                '</td><td>' +
                escapeHtml(u.createdAt) +
                '</td><td class="cell-actions"><div class="table-actions">' +
                '<button type="button" class="btn btn-ghost" data-pwd-user="' +
                u.id +
                '">改密</button>' +
                '<button type="button" class="btn btn-danger" data-del-user="' +
                u.id +
                '">删除</button></div></td></tr>'
              );
            })
            .join('') +
          '</tbody></table>';

        wrap.querySelectorAll('[data-del-user]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            if (!confirm('确定删除该用户？相关作品与留言将一并删除。')) return;
            api('/api/admin/users/' + btn.getAttribute('data-del-user'), { method: 'DELETE' }).then(function () {
              loadUsers(document.getElementById('user-keyword').value);
              loadDashboard();
            });
          });
        });
        wrap.querySelectorAll('[data-pwd-user]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var pwd = prompt('请输入新密码（至少 6 位）：');
            if (!pwd) return;
            api('/api/admin/users/' + btn.getAttribute('data-pwd-user') + '/password', {
              method: 'PATCH',
              body: { newPassword: pwd }
            }).then(function () {
              alert('密码已更新');
            });
          });
        });
      })
      .catch(function (err) {
        wrap.innerHTML =
          '<p class="empty-hint" style="color:var(--primary);">加载用户失败：' +
          escapeHtml(err.message || '请检查登录状态与数据库') +
          '</p>';
      });
  }

  function loadArtisans() {
    return api('/api/artisans').then(function (res) {
      var wrap = document.getElementById('artisans-list');
      var list = res.data;
      if (!list.length) {
        wrap.innerHTML = '<p class="empty-hint">暂无合作艺人</p>';
        return;
      }
      wrap.innerHTML = list
        .map(function (a) {
          return (
            '<article class="artisan-admin-card">' +
            '<img src="' +
            escapeHtml(adminUploadUrl(a.image || '')) +
            '" alt="">' +
            '<div class="body"><h4>' +
            escapeHtml(a.name) +
            '</h4><p>' +
            escapeHtml(a.title) +
            '</p></div>' +
            '<div class="actions">' +
            '<button type="button" class="btn btn-ghost" data-edit-artisan="' +
            a.id +
            '">编辑</button>' +
            '<button type="button" class="btn btn-danger" data-del-artisan="' +
            a.id +
            '">删除</button></div></article>'
          );
        })
        .join('');

      wrap.querySelectorAll('[data-del-artisan]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (!confirm('确定删除？')) return;
          api('/api/admin/artisans/' + btn.getAttribute('data-del-artisan'), { method: 'DELETE' }).then(
            loadArtisans
          );
        });
      });
      wrap.querySelectorAll('[data-edit-artisan]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          openArtisanForm(btn.getAttribute('data-edit-artisan'));
        });
      });
    });
  }

  function showImagePreview(el, url) {
    if (!el) return;
    if (!url) {
      el.hidden = true;
      el.innerHTML = '';
      return;
    }
    el.hidden = false;
    el.innerHTML = '<img src="' + escapeHtml(url) + '" alt="">';
  }

  function createPortfolioRow(item, index) {
    item = item || {};
    var row = document.createElement('div');
    row.className = 'portfolio-editor-item';
    row.setAttribute('data-index', String(index));

    var head = document.createElement('div');
    head.className = 'portfolio-editor-head';
    head.innerHTML =
      '<strong>作品 ' +
      (index + 1) +
      '</strong><button type="button" class="btn btn-danger portfolio-remove">删除</button>';
    row.appendChild(head);

    function addField(label, inputEl) {
      var wrap = document.createElement('label');
      var span = document.createElement('span');
      span.textContent = label;
      wrap.appendChild(span);
      wrap.appendChild(inputEl);
      row.appendChild(wrap);
    }

    var titleInput = document.createElement('input');
    titleInput.type = 'text';
    titleInput.className = 'portfolio-title';
    titleInput.value = item.title || '';
    addField('作品名称', titleInput);

    var descInput = document.createElement('textarea');
    descInput.className = 'portfolio-desc';
    descInput.rows = 2;
    descInput.value = item.desc || '';
    addField('作品说明', descInput);

    var fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.className = 'portfolio-file';
    fileInput.accept = 'image/*';
    addField('作品图片', fileInput);

    var keepInput = document.createElement('input');
    keepInput.type = 'hidden';
    keepInput.className = 'portfolio-image-keep';
    keepInput.value = item.imagePath || '';
    row.appendChild(keepInput);

    if (item.image) {
      var preview = document.createElement('div');
      preview.className = 'portfolio-preview';
      var img = document.createElement('img');
      img.src = adminUploadUrl(item.image);
      img.alt = '';
      preview.appendChild(img);
      row.appendChild(preview);
    }

    row.querySelector('.portfolio-remove').addEventListener('click', function () {
      row.remove();
      reindexPortfolioRows();
    });
    fileInput.addEventListener('change', function (e) {
      var file = e.target.files[0];
      var previewEl = row.querySelector('.portfolio-preview');
      if (!file) return;
      if (!previewEl) {
        previewEl = document.createElement('div');
        previewEl.className = 'portfolio-preview';
        row.appendChild(previewEl);
      }
      previewEl.innerHTML = '';
      var imgEl = document.createElement('img');
      imgEl.src = URL.createObjectURL(file);
      imgEl.alt = '';
      previewEl.appendChild(imgEl);
      keepInput.value = '';
    });
    return row;
  }

  function reindexPortfolioRows() {
    var list = document.getElementById('artisan-portfolio-list');
    if (!list) return;
    list.querySelectorAll('.portfolio-editor-item').forEach(function (row, idx) {
      row.setAttribute('data-index', String(idx));
      var head = row.querySelector('.portfolio-editor-head strong');
      if (head) head.textContent = '作品 ' + (idx + 1);
    });
  }

  function resetArtisanPortfolio(items) {
    var list = document.getElementById('artisan-portfolio-list');
    if (!list) return;
    list.innerHTML = '';
    (items || []).forEach(function (item, idx) {
      list.appendChild(createPortfolioRow(item, idx));
    });
  }

  function resetArtisanFormExtra() {
    document.getElementById('artisan-image-keep').value = '';
    document.getElementById('artisan-wechat-qr-keep').value = '';
    document.getElementById('artisan-image').value = '';
    document.getElementById('artisan-wechat-qr').value = '';
    showImagePreview(document.getElementById('artisan-image-preview'), '');
    showImagePreview(document.getElementById('artisan-wechat-preview'), '');
    [
      'artisan-contact-shop',
      'artisan-contact-address',
      'artisan-contact-hours',
      'artisan-contact-main',
      'artisan-contact-phone',
      'artisan-contact-note',
      'artisan-wechat-id',
      'artisan-wechat-tip'
    ].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.value = '';
    });
    resetArtisanPortfolio([]);
  }

  function fillArtisanForm(a) {
    document.getElementById('artisan-name').value = a.name;
    document.getElementById('artisan-title').value = a.title || '';
    document.getElementById('artisan-bio').value = a.bio || '';
    document.getElementById('artisan-tags').value = (a.tags || []).join('，');
    document.getElementById('artisan-sort').value = a.sortOrder || 0;
    document.getElementById('artisan-image-keep').value = a.imagePath || '';
    showImagePreview(document.getElementById('artisan-image-preview'), adminUploadUrl(a.image || ''));

    var c = a.contact || {};
    var contactFields = {
      'artisan-contact-shop': c.shopName,
      'artisan-contact-address': c.address,
      'artisan-contact-hours': c.hours,
      'artisan-contact-main': c.main,
      'artisan-contact-phone': c.phone,
      'artisan-contact-note': c.note
    };
    Object.keys(contactFields).forEach(function (fid) {
      var el = document.getElementById(fid);
      if (el) el.value = contactFields[fid] || '';
    });

    var w = a.wechat || {};
    var wechatIdEl = document.getElementById('artisan-wechat-id');
    var wechatTipEl = document.getElementById('artisan-wechat-tip');
    if (wechatIdEl) wechatIdEl.value = w.id || '';
    if (wechatTipEl) wechatTipEl.value = w.tip || '';
    document.getElementById('artisan-wechat-qr-keep').value = a.wechatQrPath || '';
    showImagePreview(document.getElementById('artisan-wechat-preview'), adminUploadUrl(w.qr || ''));

    resetArtisanPortfolio(a.portfolio || []);
    showFormError('artisan-form-error', '');
  }

  function collectPortfolioPayload(fd) {
    var rows = document.querySelectorAll('#artisan-portfolio-list .portfolio-editor-item');
    var payload = [];
    rows.forEach(function (row) {
      var titleEl = row.querySelector('.portfolio-title');
      var descEl = row.querySelector('.portfolio-desc');
      var keepEl = row.querySelector('.portfolio-image-keep');
      var fileInput = row.querySelector('.portfolio-file');
      var title = titleEl ? titleEl.value.trim() : '';
      var desc = descEl ? descEl.value.trim() : '';
      var keep = keepEl ? keepEl.value : '';
      var file = fileInput && fileInput.files[0];
      payload.push({ title: title, desc: desc, image: keep || '', newImage: file ? '1' : '0' });
      if (file) fd.append('portfolioImages', file);
    });
    fd.append('portfolio', JSON.stringify(payload));
  }

  function openArtisanForm(id) {
    var form = document.getElementById('artisan-form');
    form.hidden = false;
    showFormError('artisan-form-error', '');
    document.getElementById('artisan-edit-id').value = id || '';
    document.getElementById('artisan-form-title').textContent = id ? '编辑合作艺人' : '添加合作艺人';
    if (!id) {
      ['artisan-name', 'artisan-title', 'artisan-bio', 'artisan-tags'].forEach(function (fid) {
        document.getElementById(fid).value = '';
      });
      document.getElementById('artisan-sort').value = '0';
      resetArtisanFormExtra();
      return;
    }
    api('/api/artisans/' + id)
      .then(function (res) {
        var data = res.data || {};
        fillArtisanForm(data);
        if (!artisanApiSupportsDetail(data)) {
          showFormError(
            'artisan-form-error',
            '⚠ 服务器后台版本较旧（不支持作品/联系方式上传）。请上传最新后台代码并重启 Node，否则保存可能失败或一直转圈。'
          );
        }
      })
      .catch(function (err) {
        showFormError('artisan-form-error', err.message || '加载艺人信息失败');
      });
  }

  function adminUploadUrl(url) {
    if (!url) return '';
    var u = String(url);
    var i = u.indexOf('/uploads/');
    if (i >= 0) return getApiBase().replace(/\/$/, '') + '/api' + u.slice(i);
    var j = u.indexOf('/images/');
    if (j >= 0) return u.slice(j + 1);
    return u;
  }

  function modelThumbHtml(url) {
    var src = adminUploadUrl(url);
    if (!src) {
      return '<span class="model-list-thumb model-list-thumb--empty">无图</span>';
    }
    return (
      '<img class="model-list-thumb" src="' +
      escapeHtml(src) +
      '" alt="" loading="lazy" decoding="async">'
    );
  }

  function bindModelThumbErrors(wrap) {
    wrap.querySelectorAll('img.model-list-thumb').forEach(function (img) {
      img.addEventListener('error', function () {
        var span = document.createElement('span');
        span.className = 'model-list-thumb model-list-thumb--empty';
        span.textContent = '无图';
        img.replaceWith(span);
      });
    });
  }

  var cachedCategories = [];

  function getSelectedCategoryIds() {
    var checked = document.querySelectorAll('#model-category-list input[type="checkbox"]:checked');
    return Array.prototype.map.call(checked, function (el) { return el.value; }).filter(Boolean);
  }

  function fillModelCategorySelect(selectedId, selectedIds) {
    var wrap = document.getElementById('model-category-list');
    // 兼容老 select（若有残留页面缓存）
    var sel = document.getElementById('model-category');
    var ids = selectedIds && selectedIds.length ? selectedIds : (selectedId ? [selectedId] : []);
    if (wrap) {
      if (!cachedCategories.length) {
        wrap.innerHTML = '<p class="empty-hint">暂无分类，请先新增分类。</p>';
      } else {
        wrap.innerHTML = cachedCategories.map(function (c) {
          var on = ids.indexOf(c.id) >= 0 ? ' checked' : '';
          return '<label class="check-option"><input type="checkbox" value="' + escapeHtml(c.id) + '"' + on + '><span>' + escapeHtml(c.name) + '</span></label>';
        }).join('');
      }
    }
    if (sel) {
      var options = ['<option value="">请选择分类</option>'].concat(
        cachedCategories.map(function (c) {
          return (
            '<option value="' +
            escapeHtml(c.id) +
            '"' +
            (c.id === selectedId ? ' selected' : '') +
            '>' +
            escapeHtml(c.name) +
            '</option>'
          );
        })
      );
      sel.innerHTML = options.join('');
      if (selectedId) sel.value = selectedId;
    }
  }

  function loadCategories() {
    return api('/api/admin/studio-model-categories').then(function (res) {
      cachedCategories = (res.data && res.data.list) || [];
      var wrap = document.getElementById('categories-list');
      if (!wrap) return cachedCategories;
      if (!cachedCategories.length) {
        wrap.innerHTML = '<p class="empty-hint">暂无分类，请先新增分类后再上传模型。</p>';
        fillModelCategorySelect('');
        return cachedCategories;
      }
      wrap.innerHTML =
        '<table class="data-table"><thead><tr><th>分类名称</th><th>模型数</th><th>排序</th><th class="cell-actions">操作</th></tr></thead><tbody>' +
        cachedCategories
          .map(function (c) {
            return (
              '<tr><td>' +
              escapeHtml(c.name) +
              '</td><td>' +
              escapeHtml(String(c.modelCount || 0)) +
              '</td><td>' +
              escapeHtml(String(c.sortOrder || 0)) +
              '</td><td class="cell-actions"><div class="table-actions">' +
              '<button type="button" class="btn btn-ghost" data-edit-category="' +
              c.id +
              '">编辑</button>' +
              '<button type="button" class="btn btn-danger" data-del-category="' +
              c.id +
              '">删除</button></div></td></tr>'
            );
          })
          .join('') +
        '</tbody></table>';
      wrap.querySelectorAll('[data-edit-category]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          openCategoryForm(btn.getAttribute('data-edit-category'));
        });
      });
      wrap.querySelectorAll('[data-del-category]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (!confirm('确定删除该分类？分类下还有模型时无法删除。')) return;
          api('/api/admin/studio-model-categories/' + btn.getAttribute('data-del-category'), {
            method: 'DELETE'
          })
            .then(function () {
              return loadStudioLibraryAdmin();
            })
            .catch(function (err) {
              alert((err && err.message) || '删除失败');
            });
        });
      });
      fillModelCategorySelect(
        (document.getElementById('model-category') && document.getElementById('model-category').value) || '',
        getSelectedCategoryIds()
      );
      return cachedCategories;
    });
  }

  function openCategoryForm(id) {
    var form = document.getElementById('category-form');
    var errEl = document.getElementById('category-form-error');
    form.hidden = false;
    if (typeof form.scrollIntoView === 'function') {
      form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    errEl.hidden = true;
    document.getElementById('category-edit-id').value = id || '';
    document.getElementById('category-form-title').textContent = id ? '编辑分类' : '新增分类';
    if (!id) {
      document.getElementById('category-name').value = '';
      document.getElementById('category-sort').value = String(cachedCategories.length);
      return;
    }
    var c = cachedCategories.find(function (x) {
      return x.id === id;
    });
    if (!c) return;
    document.getElementById('category-name').value = c.name || '';
    document.getElementById('category-sort').value = String(c.sortOrder || 0);
  }

  function saveCategoryForm(e) {
    e.preventDefault();
    var errEl = document.getElementById('category-form-error');
    errEl.hidden = true;
    var id = document.getElementById('category-edit-id').value;
    var name = document.getElementById('category-name').value.trim();
    if (!name) {
      errEl.textContent = '请填写分类名称';
      errEl.hidden = false;
      return;
    }
    api('/api/admin/studio-model-categories' + (id ? '/' + id : ''), {
      method: id ? 'PUT' : 'POST',
      body: {
        name: name,
        sortOrder: parseInt(document.getElementById('category-sort').value, 10) || 0
      }
    })
      .then(function () {
        document.getElementById('category-form').hidden = true;
        return loadStudioLibraryAdmin();
      })
      .catch(function (err) {
        errEl.textContent = err.message || '保存失败';
        errEl.hidden = false;
      });
  }

  function loadStudioLibraryAdmin() {
    return loadCategories().then(loadModels);
  }

  function loadModels() {
    return api('/api/admin/studio-models').then(function (res) {
      var wrap = document.getElementById('models-list');
      var list = (res.data && res.data.list) || [];
      if (!list.length) {
        wrap.innerHTML =
          '<p class="empty-hint">暂无模型，请先确保已有分类，再点击「上传模型」添加 GLB。上传后出现在工作台对应分类弹窗中。</p>';
        return;
      }
      wrap.innerHTML =
        '<table class="data-table data-table-models"><thead><tr><th class="cell-thumb">缩略图</th><th class="cell-title">名称</th><th>分类</th><th class="cell-summary">介绍</th><th>排序</th><th class="cell-date">更新时间</th><th class="cell-actions">操作</th></tr></thead><tbody>' +
        list
          .map(function (m) {
            var catLabel = (m.categoryNames && m.categoryNames.length ? m.categoryNames.join('、') : (m.categoryName || '未分类'));
            return (
              '<tr><td class="cell-thumb">' +
              modelThumbHtml(m.thumbnail) +
              '</td><td class="cell-title">' +
              escapeHtml(m.name) +
              '</td><td>' +
              escapeHtml(catLabel) +
              '</td><td class="cell-summary">' +
              escapeHtml(m.desc || '—') +
              '</td><td>' +
              escapeHtml(String(m.sortOrder || 0)) +
              '</td><td class="cell-date">' +
              escapeHtml(m.updatedAt || m.createdAt || '') +
              '</td><td class="cell-actions"><div class="table-actions">' +
              '<button type="button" class="btn btn-ghost" data-edit-model="' +
              m.id +
              '">编辑</button>' +
              '<button type="button" class="btn btn-danger" data-del-model="' +
              m.id +
              '">删除</button></div></td></tr>'
            );
          })
          .join('') +
        '</tbody></table>';

      bindModelThumbErrors(wrap);
      wrap.querySelectorAll('[data-edit-model]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          openModelForm(btn.getAttribute('data-edit-model'));
        });
      });
      wrap.querySelectorAll('[data-del-model]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (!confirm('确定删除该模型？前端模型库将不再显示。')) return;
          api('/api/admin/studio-models/' + btn.getAttribute('data-del-model'), { method: 'DELETE' }).then(
            loadStudioLibraryAdmin
          );
        });
      });
    });
  }

  var modelAutoThumbBlob = null;
  var modelThumbGenId = 0;
  var modelThumbPendingPromise = null;

  window.AdminModelThumb = window.AdminModelThumb || {
    ready: false,
    error: null,
    bootPromise: null,
    generateModelThumbnailFromGlb: null
  };

  function thumbModuleReady() {
    return !!(window.AdminModelThumb && window.AdminModelThumb.generateModelThumbnailFromGlb);
  }

  function loadThumbBundleScript() {
    var mod = window.AdminModelThumb;
    if (thumbModuleReady()) return Promise.resolve(window.AdminModelThumb);
    if (mod && mod.bootPromise) return mod.bootPromise;

    mod.bootPromise = new Promise(function (resolve, reject) {
      function doneOk() {
        if (thumbModuleReady()) {
          window.AdminModelThumb.ready = true;
          resolve(window.AdminModelThumb);
        } else {
          reject(new Error('缩略图 bundle 未正确初始化'));
        }
      }
      var existing =
        document.querySelector('script[data-admin-thumb-bundle]') ||
        document.querySelector('script[src*="admin-thumb.bundle.js"]');
      if (existing) {
        if (existing.readyState === 'complete' || existing.getAttribute('data-loaded') === '1') {
          doneOk();
          return;
        }
        existing.addEventListener('load', doneOk);
        existing.addEventListener('error', function () {
          reject(new Error('缩略图 bundle 加载失败，请确认 vendor/admin-thumb.bundle.js 与 index.html 在同一目录'));
        });
        setTimeout(function () {
          if (thumbModuleReady()) doneOk();
        }, 0);
        return;
      }
      var script = document.createElement('script');
      script.src = adminAssetUrl('./vendor/admin-thumb.bundle.js');
      script.setAttribute('data-admin-thumb-bundle', '1');
      script.onload = doneOk;
      script.onerror = function () {
        reject(new Error('缩略图 bundle 加载失败，请确认 vendor/admin-thumb.bundle.js 存在'));
      };
      document.head.appendChild(script);
    })
      .catch(function (err) {
        mod.bootPromise = null;
        mod.error = (err && err.message) || 'Three.js 加载失败';
        throw err;
      });

    return mod.bootPromise;
  }

  function bootModelThumbModule() {
    return loadThumbBundleScript();
  }

  function setModelThumbStatus(msg) {
    var el = document.getElementById('model-thumb-status');
    if (el) el.textContent = msg || '';
  }

  function setModelUploadProgress(loaded, total) {
    var wrap = document.getElementById('model-upload-progress');
    var fill = document.getElementById('model-upload-progress-fill');
    var text = document.getElementById('model-upload-progress-text');
    if (!wrap || !fill || !text) return;
    wrap.hidden = false;
    wrap.classList.remove('is-done', 'is-error');
    var pct = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
    fill.style.width = pct + '%';
    text.textContent =
      '正在上传 ' + pct + '%（' + formatFileSize(loaded) + ' / ' + formatFileSize(total) + '）';
  }

  function finishModelUploadProgress(ok, msg) {
    var wrap = document.getElementById('model-upload-progress');
    var fill = document.getElementById('model-upload-progress-fill');
    var text = document.getElementById('model-upload-progress-text');
    if (!wrap || !fill || !text) return;
    wrap.hidden = false;
    wrap.classList.remove('is-done', 'is-error');
    wrap.classList.add(ok ? 'is-done' : 'is-error');
    fill.style.width = '100%';
    text.textContent = msg || (ok ? '上传完成，正在保存…' : '上传失败');
  }

  function resetModelUploadProgress() {
    var wrap = document.getElementById('model-upload-progress');
    var fill = document.getElementById('model-upload-progress-fill');
    var text = document.getElementById('model-upload-progress-text');
    if (wrap) {
      wrap.hidden = true;
      wrap.classList.remove('is-done', 'is-error');
    }
    if (fill) fill.style.width = '0%';
    if (text) text.textContent = '';
  }

  function waitForModelThumbModule(maxMs) {
    maxMs = maxMs || 20000;
    return Promise.race([
      bootModelThumbModule(),
      new Promise(function (_resolve, reject) {
        setTimeout(function () {
          reject(new Error('缩略图模块加载超时，请确认 vendor/admin-thumb.bundle.js 可访问'));
        }, maxMs);
      })
    ]);
  }

  function generateAutoThumbnailFromGlbFile(file) {
    var genId = ++modelThumbGenId;
    modelAutoThumbBlob = null;
    setModelThumbStatus('正在根据模型生成缩略图…');
    showImagePreview(document.getElementById('model-thumb-preview'), '');

    modelThumbPendingPromise = waitForModelThumbModule()
      .then(function (mod) {
        return mod.generateModelThumbnailFromGlb(file);
      })
      .then(function (blob) {
        if (genId !== modelThumbGenId) return null;
        if (!blob || !blob.size) throw new Error('缩略图为空');
        modelAutoThumbBlob = asImageFile(blob, 'model-thumb.png');
        showImagePreview(document.getElementById('model-thumb-preview'), URL.createObjectURL(modelAutoThumbBlob));
        setModelThumbStatus('缩略图已自动生成');
        return modelAutoThumbBlob;
      })
      .catch(function (err) {
        if (genId !== modelThumbGenId) return null;
        setModelThumbStatus('');
        console.warn('[admin] 缩略图生成失败', err);
        alert((err && err.message) || '缩略图生成失败，仍可保存模型');
        return null;
      })
      .finally(function () {
        if (genId === modelThumbGenId) modelThumbPendingPromise = null;
      });

    return modelThumbPendingPromise;
  }

  function generateAutoThumbnailFromGlbUrl(url) {
    if (!url) return Promise.resolve(null);
    setModelThumbStatus('正在从已有模型生成缩略图…');
    return fetch(url)
      .then(function (r) {
        if (!r.ok) throw new Error('无法读取模型文件');
        return r.blob();
      })
      .then(function (blob) {
        var file = new File([blob], 'model.glb', { type: 'model/gltf-binary' });
        return generateAutoThumbnailFromGlbFile(file);
      })
      .catch(function () {
        setModelThumbStatus('');
        return null;
      });
  }

  function openModelForm(id) {
    var form = document.getElementById('model-form');
    var errEl = document.getElementById('model-form-error');
    form.hidden = false;
    if (typeof form.scrollIntoView === 'function') {
      form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    errEl.hidden = true;
    document.getElementById('model-edit-id').value = id || '';
    document.getElementById('model-form-title').textContent = id ? '编辑模型' : '上传 GLB 模型';
    document.getElementById('model-glb').value = '';
    document.getElementById('model-glb-info').textContent = '';
    modelAutoThumbBlob = null;
    modelThumbGenId += 1;
    setModelThumbStatus('');
    resetModelUploadProgress();
    showImagePreview(document.getElementById('model-thumb-preview'), '');

    if (!id) {
      document.getElementById('model-name').value = '';
      document.getElementById('model-desc').value = '';
      document.getElementById('model-sort').value = '0';
      document.getElementById('model-glb-keep').value = '';
      document.getElementById('model-thumb-keep').value = '';
      fillModelCategorySelect('', []);
      return;
    }

    api('/api/admin/studio-models').then(function (res) {
      var list = (res.data && res.data.list) || [];
      var m = list.find(function (x) {
        return x.id === id;
      });
      if (!m) return;
      var ids = m.categoryIds && m.categoryIds.length ? m.categoryIds : (m.categoryId ? [m.categoryId] : []);
      fillModelCategorySelect(m.categoryId || '', ids);
      document.getElementById('model-name').value = m.name || '';
      document.getElementById('model-desc').value = m.desc || '';
      document.getElementById('model-sort').value = String(m.sortOrder || 0);
      document.getElementById('model-glb-keep').value = m.glbUrl || '';
      document.getElementById('model-thumb-keep').value = m.thumbnail || '';
      document.getElementById('model-glb-info').textContent = m.glbUrl
        ? '当前模型：' + m.glbUrl + '（不上传新文件则保留）'
        : '';
      if (m.thumbnail) {
        showImagePreview(document.getElementById('model-thumb-preview'), adminUploadUrl(m.thumbnail));
        setModelThumbStatus('当前缩略图（更换 GLB 后将重新生成）');
      } else if (m.glbUrl) {
        generateAutoThumbnailFromGlbUrl(adminUploadUrl(m.glbUrl) || m.glbUrl);
      }
    });
  }

  function saveModelForm(e) {
    e.preventDefault();
    var errEl = document.getElementById('model-form-error');
    errEl.hidden = true;
    var id = document.getElementById('model-edit-id').value;
    var name = document.getElementById('model-name').value.trim();
    if (!name) {
      errEl.textContent = '请填写模型名称';
      errEl.hidden = false;
      return;
    }
    var categoryIds = getSelectedCategoryIds();
    var legacySel = document.getElementById('model-category');
    if (!categoryIds.length && legacySel && legacySel.value) categoryIds = [legacySel.value];
    if (!categoryIds.length) {
      errEl.textContent = '请选择归属分类（可多选）';
      errEl.hidden = false;
      return;
    }
    var glbFile = document.getElementById('model-glb').files[0];
    if (!id && !glbFile) {
      errEl.textContent = '请上传 GLB 模型文件';
      errEl.hidden = false;
      return;
    }

    function submitModelForm() {
      var submitBtn = document.getElementById('model-save-btn');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = glbFile ? '上传中…' : '保存中…';
      }
      var ready = Promise.resolve(modelAutoThumbBlob);
      if (glbFile && !modelAutoThumbBlob) {
        setModelThumbStatus('等待缩略图生成完成…');
        ready = modelThumbPendingPromise || generateAutoThumbnailFromGlbFile(glbFile);
      }
      ready
        .catch(function () {
          return null;
        })
        .then(function () {
          return modelAutoThumbBlob ? blobToDataUrl(modelAutoThumbBlob) : Promise.resolve('');
        })
        .then(function (thumbDataUrl) {
          var fd = new FormData();
          fd.append('name', name);
          fd.append('categoryIds', JSON.stringify(categoryIds));
          fd.append('categoryId', categoryIds[0]);
          fd.append('desc', document.getElementById('model-desc').value);
          fd.append('sortOrder', document.getElementById('model-sort').value || '0');
          if (glbFile) fd.append('glb', glbFile);
          if (modelAutoThumbBlob) {
            fd.append('thumbnail', asImageFile(modelAutoThumbBlob, 'model-thumb.png'), 'model-thumb.png');
          }
          if (thumbDataUrl && thumbDataUrl.indexOf('data:image') === 0) {
            fd.append('thumbnailBase64', thumbDataUrl);
          }
          if (id) {
            fd.append('glbUrlKeep', document.getElementById('model-glb-keep').value);
            if (!glbFile) {
              fd.append('thumbnailKeep', document.getElementById('model-thumb-keep').value);
            }
          }
          var saveBtn = document.getElementById('model-save-btn');
          var isUpload = !!glbFile;
          if (isUpload) {
            resetModelUploadProgress();
            setModelUploadProgress(0, glbFile.size);
            if (saveBtn) {
              saveBtn.disabled = true;
              saveBtn.textContent = '上传中…';
            }
          }
          var req = isUpload
            ? apiUpload('/api/admin/studio-models' + (id ? '/' + id : ''), {
                method: id ? 'PUT' : 'POST',
                body: fd,
                timeout: 120000,
                onProgress: function (loaded, total) {
                  setModelUploadProgress(loaded, total);
                },
                onUploadComplete: function () {
                  finishModelUploadProgress(true, '文件已上传，服务器正在处理（保存与生成记录）…');
                }
              })
            : api('/api/admin/studio-models' + (id ? '/' + id : ''), {
                method: id ? 'PUT' : 'POST',
                body: fd,
                timeout: 120000
              });
          return req.then(
            function (res) {
              if (isUpload) finishModelUploadProgress(true, '上传完成');
              return res;
            },
            function (err) {
              if (isUpload) finishModelUploadProgress(false, err.message || '上传失败');
              if (saveBtn) {
                saveBtn.disabled = false;
                saveBtn.textContent = '保存';
              }
              throw err;
            }
          );
        })
        .then(function () {
          document.getElementById('model-form').hidden = true;
          resetModelUploadProgress();
          var saveBtn = document.getElementById('model-save-btn');
          if (saveBtn) {
            saveBtn.disabled = false;
            saveBtn.textContent = '保存';
          }
          loadStudioLibraryAdmin();
        })
        .catch(function (err) {
          var saveBtn = document.getElementById('model-save-btn');
          if (saveBtn) {
            saveBtn.disabled = false;
            saveBtn.textContent = '保存';
          }
          errEl.textContent = err.message || '保存失败';
          errEl.hidden = false;
        });
    }

    submitModelForm();
  }

  function asImageFile(blob, filename) {
    var type = (blob && blob.type) || (/\.png$/i.test(filename) ? 'image/png' : 'image/jpeg');
    if (typeof File !== 'undefined') {
      try {
        return new File([blob], filename, { type: type });
      } catch (e) {}
    }
    var next = blob instanceof Blob ? blob : new Blob([blob], { type: type });
    if (!next.type) next = new Blob([next], { type: type });
    return next;
  }

  function blobToDataUrl(blob) {
    return new Promise(function (resolve) {
      if (!blob) {
        resolve('');
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        resolve(String(reader.result || ''));
      };
      reader.onerror = function () {
        resolve('');
      };
      reader.readAsDataURL(blob);
    });
  }

  var digitalHumans = [];
  var editingHuman = null;
  var humanThumbBlob = null;
  var humanThumbPending = null;
  var humanThumbGenId = 0;
  var humanPreviewHandle = null;
  var humanPreviewToken = 0;
  var humanObjectUrls = [];

  function rememberObjectUrl(url) {
    if (url) humanObjectUrls.push(url);
    return url;
  }

  function revokeHumanObjectUrls() {
    humanObjectUrls.forEach(function (url) {
      try {
        URL.revokeObjectURL(url);
      } catch (e) {}
    });
    humanObjectUrls = [];
  }

  function findHuman(id) {
    return digitalHumans.find(function (h) {
      return h.id === id;
    }) || null;
  }

  function humanThumbHtml(url) {
    var src = adminUploadUrl(url);
    if (!src) return '<span class="human-list-thumb human-list-thumb--empty">无图</span>';
    return (
      '<img class="human-list-thumb" src="' +
      escapeHtml(src) +
      '" alt="" loading="lazy" decoding="async">'
    );
  }

  function humanBackgroundHtml(bg) {
    if (!bg) return '';
    if (bg.type === 'image' && bg.image) {
      return (
        '<span class="human-bg-cell"><img class="human-bg-thumb" src="' +
        escapeHtml(adminUploadUrl(bg.image)) +
        '" alt=""> 图片</span>'
      );
    }
    return (
      '<span class="human-bg-cell"><span class="human-bg-swatch" style="background:' +
      escapeHtml(bg.color || '#f3ebe0') +
      '"></span> 纯色</span>'
    );
  }

  function renderDigitalHumans(list) {
    var wrap = document.getElementById('humans-list');
    if (!wrap) return;
    if (!list.length) {
      wrap.innerHTML =
        '<p class="empty-hint">暂无数字人。未启用时前端显示“数字人暂未配置”。</p>';
      return;
    }
    wrap.innerHTML =
      '<table class="data-table data-table-humans"><thead><tr>' +
      '<th class="cell-thumb">缩略图</th><th>名称</th><th>性别</th><th>背景</th><th>状态</th><th>更新时间</th><th class="cell-actions">操作</th>' +
      '</tr></thead><tbody>' +
      list
        .map(function (h) {
          var enabled = !!h.enabled;
          var gender = h.gender === 'male' ? '男' : '女';
          var status = enabled
            ? '<span class="badge badge-on">已启用</span>'
            : '<span class="badge">未启用</span>';
          var toggleLabel = enabled ? '停用' : '启用';
          var toggleValue = enabled ? '0' : '1';
          var rigWarn =
            h.rigInfo && h.rigInfo.compatible === false
              ? ' <span class="badge badge-warn">骨骼需检查</span>'
              : '';
          return (
            '<tr><td class="cell-thumb">' +
            humanThumbHtml(h.thumbnail) +
            '</td><td>' +
            escapeHtml(h.name) +
            rigWarn +
            '</td><td>' +
            gender +
            '</td><td>' +
            humanBackgroundHtml(h.background) +
            '</td><td>' +
            status +
            '</td><td>' +
            escapeHtml(h.updatedAt || '') +
            '</td><td class="cell-actions"><div class="table-actions">' +
            '<button type="button" class="btn btn-ghost" data-preview-human="' +
            escapeHtml(h.id) +
            '">预览</button>' +
            '<button type="button" class="btn btn-ghost" data-edit-human="' +
            escapeHtml(h.id) +
            '">编辑</button>' +
            '<button type="button" class="btn btn-ghost" data-toggle-human="' +
            toggleValue +
            '" data-human-id="' +
            escapeHtml(h.id) +
            '">' +
            toggleLabel +
            '</button>' +
            '<button type="button" class="btn btn-danger" data-del-human="' +
            escapeHtml(h.id) +
            '">删除</button>' +
            '</div></td></tr>'
          );
        })
        .join('') +
      '</tbody></table>';

    wrap.querySelectorAll('img.human-list-thumb, img.human-bg-thumb').forEach(function (img) {
      img.addEventListener('error', function () {
        img.style.visibility = 'hidden';
      });
    });
    wrap.querySelectorAll('[data-preview-human]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        previewHumanRecord(btn.getAttribute('data-preview-human'));
      });
    });
    wrap.querySelectorAll('[data-edit-human]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openHumanForm(btn.getAttribute('data-edit-human'));
      });
    });
    wrap.querySelectorAll('[data-toggle-human]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-human-id');
        var enable = btn.getAttribute('data-toggle-human') === '1';
        var human = findHuman(id);
        var label = enable ? '启用' : '停用';
        if (!confirm('确定' + label + '「' + (human ? human.name : '') + '」？' + (enable ? '\n启用后会自动停用其他数字人。' : ''))) return;
        api('/api/admin/digital-humans/' + encodeURIComponent(id) + (enable ? '/activate' : '/deactivate'), {
          method: 'POST'
        })
          .then(loadDigitalHumans)
          .catch(function (err) {
            alert(err.message || '操作失败');
          });
      });
    });
    wrap.querySelectorAll('[data-del-human]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-del-human');
        var human = findHuman(id);
        if (!confirm('确定删除「' + (human ? human.name : '') + '」？\n模型、背景图和缩略图会一起删除；若正在前端使用，前台将显示“数字人暂未配置”。')) return;
        api('/api/admin/digital-humans/' + encodeURIComponent(id), { method: 'DELETE' })
          .then(function () {
            if (editingHuman && editingHuman.id === id) closeHumanForm();
            return loadDigitalHumans();
          })
          .catch(function (err) {
            alert(err.message || '删除失败');
          });
      });
    });
  }

  function loadDigitalHumans() {
    return api('/api/admin/digital-humans')
      .then(function (res) {
        digitalHumans = (res.data && res.data.list) || [];
        renderDigitalHumans(digitalHumans);
      })
      .catch(function (err) {
        var wrap = document.getElementById('humans-list');
        if (wrap) {
          wrap.innerHTML =
            '<p class="empty-hint">加载失败：' + escapeHtml(err.message || '') + '</p>';
        }
      });
  }

  function setHumanGender(gender) {
    document.querySelectorAll('input[name="human-gender"]').forEach(function (el) {
      el.checked = el.value === gender;
    });
  }

  function getHumanGender() {
    var el = document.querySelector('input[name="human-gender"]:checked');
    return el && el.value === 'male' ? 'male' : 'female';
  }

  function getHumanBgType() {
    var el = document.querySelector('input[name="human-bg-type"]:checked');
    return el && el.value === 'image' ? 'image' : 'color';
  }

  function setHumanBgType(type) {
    document.querySelectorAll('input[name="human-bg-type"]').forEach(function (el) {
      el.checked = el.value === type;
    });
    var row = document.getElementById('human-bg-image-row');
    if (row) row.hidden = type !== 'image';
    if (type !== 'image') {
      showImagePreview(document.getElementById('human-bg-preview'), '');
    } else if (
      editingHuman &&
      editingHuman.background &&
      editingHuman.background.image &&
      !(document.getElementById('human-bg-image').files || [])[0]
    ) {
      showImagePreview(
        document.getElementById('human-bg-preview'),
        adminUploadUrl(editingHuman.background.image)
      );
    }
  }

  function setHumanBgColor(value) {
    var color = value || '#f3ebe0';
    var input = document.getElementById('human-bg-color');
    var label = document.getElementById('human-bg-color-value');
    if (input) input.value = color;
    if (label) label.textContent = color;
  }

  function setHumanThumbStatus(msg) {
    var el = document.getElementById('human-thumb-status');
    if (el) el.textContent = msg || '';
  }

  function setHumanGlbStatus(msg) {
    var el = document.getElementById('human-glb-status');
    if (el) el.textContent = msg || '';
  }

  function humanBackgroundForPreview() {
    var type = getHumanBgType();
    var color = document.getElementById('human-bg-color').value || '#f3ebe0';
    var file = document.getElementById('human-bg-image').files[0];
    var image = '';
    if (type === 'image') {
      if (file) image = rememberObjectUrl(URL.createObjectURL(file));
      else if (editingHuman && editingHuman.background && editingHuman.background.image) {
        image = adminUploadUrl(editingHuman.background.image);
      }
    }
    return { type: type, color: color, image: image };
  }

  function applyHumanPreviewBackground(el, bg) {
    if (!el) return;
    if (bg && bg.type === 'image' && bg.image) {
      el.style.background =
        'url("' + bg.image + '") center / cover no-repeat, ' + (bg.color || '#f3ebe0');
    } else {
      el.style.background = (bg && bg.color) || '#f3ebe0';
    }
  }

  function closeHumanPreview() {
    humanPreviewToken += 1;
    if (humanPreviewHandle && humanPreviewHandle.dispose) {
      try {
        humanPreviewHandle.dispose();
      } catch (e) {}
    }
    humanPreviewHandle = null;
    var modal = document.getElementById('human-preview-modal');
    if (modal) modal.hidden = true;
    var stage = document.getElementById('human-preview-stage');
    if (stage) {
      stage.innerHTML = '';
      stage.style.background = '';
    }
  }

  function openHumanPreview(opts) {
    opts = opts || {};
    var modal = document.getElementById('human-preview-modal');
    var stage = document.getElementById('human-preview-stage');
    var title = document.getElementById('human-preview-title');
    var meta = document.getElementById('human-preview-meta');
    if (!modal || !stage) return;
    closeHumanPreview();
    var token = ++humanPreviewToken;
    if (title) title.textContent = opts.title || '数字人预览';
    if (meta) meta.textContent = opts.meta || '';
    applyHumanPreviewBackground(stage, opts.background);
    stage.innerHTML = '<p class="empty-hint">预览加载中…</p>';
    modal.hidden = false;
    waitForModelThumbModule()
      .then(function (mod) {
        if (!mod || !mod.createDigitalHumanPreview) throw new Error('预览模块未就绪');
        return mod.createDigitalHumanPreview(stage, { glbUrl: opts.glbUrl });
      })
      .then(function (handle) {
        if (token !== humanPreviewToken) {
          if (handle && handle.dispose) {
            try {
              handle.dispose();
            } catch (e) {}
          }
          return;
        }
        humanPreviewHandle = handle;
        if (handle && handle.ready && handle.ready.catch) {
          handle.ready.catch(function (err) {
            if (token !== humanPreviewToken) return;
            if (meta) meta.textContent = '预览失败：' + ((err && err.message) || err);
          });
        }
      })
      .catch(function (err) {
        stage.innerHTML =
          '<p class="empty-hint">预览失败：' + escapeHtml((err && err.message) || '') + '</p>';
      });
  }

  function previewHumanRecord(id) {
    var human = findHuman(id);
    if (!human) return;
    var bg = human.background || {};
    openHumanPreview({
      title: human.name,
      meta: (human.gender === 'male' ? '男声' : '女声') + ' · ' + (bg.type === 'image' ? '图片背景' : '纯色背景'),
      glbUrl: adminUploadUrl(human.glbUrl),
      background: { type: bg.type, color: bg.color, image: bg.image ? adminUploadUrl(bg.image) : '' }
    });
  }

  function previewCurrentHuman() {
    var file = document.getElementById('human-glb').files[0];
    var glbUrl = '';
    if (file) glbUrl = rememberObjectUrl(URL.createObjectURL(file));
    else if (editingHuman && editingHuman.glbUrl) glbUrl = adminUploadUrl(editingHuman.glbUrl);
    if (!glbUrl) {
      alert('请先选择 GLB 模型，或先保存数字人');
      return;
    }
    var name = document.getElementById('human-name').value.trim() || (editingHuman ? editingHuman.name : '数字人预览');
    var bg = humanBackgroundForPreview();
    openHumanPreview({
      title: name,
      meta: (getHumanGender() === 'male' ? '男声' : '女声') + ' · ' + (bg.type === 'image' ? '图片背景' : '纯色背景'),
      glbUrl: glbUrl,
      background: bg
    });
  }

  function generateHumanThumbnail(fileOrUrl) {
    var genId = ++humanThumbGenId;
    humanThumbBlob = null;
    setHumanThumbStatus('正在根据模型生成缩略图…');
    var promise = waitForModelThumbModule()
      .then(function (mod) {
        if (!mod || !mod.generateDigitalHumanThumbnail) throw new Error('缩略图模块未就绪');
        return mod.generateDigitalHumanThumbnail(fileOrUrl, { width: 360, height: 480 });
      })
      .then(function (blob) {
        if (genId !== humanThumbGenId) return null;
        if (!blob || !blob.size) throw new Error('缩略图为空');
        humanThumbBlob = asImageFile(blob, 'digital-human-thumb.png');
        showImagePreview(
          document.getElementById('human-thumb-preview'),
          rememberObjectUrl(URL.createObjectURL(humanThumbBlob))
        );
        setHumanThumbStatus('缩略图已自动生成');
        return humanThumbBlob;
      })
      .catch(function (err) {
        if (genId !== humanThumbGenId) return null;
        setHumanThumbStatus('');
        console.warn('[admin] 数字人缩略图生成失败', err);
        alert((err && err.message) || '缩略图生成失败，仍可保存数字人');
        return null;
      })
      .finally(function () {
        if (genId === humanThumbGenId) humanThumbPending = null;
      });
    humanThumbPending = promise;
    return promise;
  }

  function openHumanForm(id) {
    closeHumanPreview();
    revokeHumanObjectUrls();
    var form = document.getElementById('human-form');
    var errEl = document.getElementById('human-form-error');
    if (!form) return;
    form.hidden = false;
    if (errEl) errEl.hidden = true;
    editingHuman = id ? findHuman(id) : null;
    humanThumbBlob = null;
    humanThumbPending = null;
    humanThumbGenId += 1;
    document.getElementById('human-edit-id').value = id || '';
    document.getElementById('human-form-title').textContent = id ? '编辑数字人' : '新增数字人';
    document.getElementById('human-glb').value = '';
    document.getElementById('human-bg-image').value = '';
    document.getElementById('human-name').value = '';
    setHumanBgColor('#f3ebe0');
    document.getElementById('human-enabled').checked = false;
    setHumanGender('female');
    setHumanBgType('color');
    setHumanGlbStatus('');
    setHumanThumbStatus('');
    showImagePreview(document.getElementById('human-thumb-preview'), '');
    showImagePreview(document.getElementById('human-bg-preview'), '');

    if (!editingHuman) return;
    var h = editingHuman;
    var bg = h.background || {};
    document.getElementById('human-name').value = h.name || '';
    setHumanBgColor(bg.color || '#f3ebe0');
    document.getElementById('human-enabled').checked = !!h.enabled;
    setHumanGender(h.gender === 'male' ? 'male' : 'female');
    setHumanBgType(bg.type === 'image' ? 'image' : 'color');
    setHumanGlbStatus(h.glbUrl ? '当前模型：' + h.glbUrl + '（不选新文件则保留）' : '');
    if (bg.type === 'image' && bg.image) {
      showImagePreview(document.getElementById('human-bg-preview'), adminUploadUrl(bg.image));
    }
    if (h.thumbnail) {
      showImagePreview(document.getElementById('human-thumb-preview'), adminUploadUrl(h.thumbnail));
      setHumanThumbStatus('当前缩略图（更换 GLB 后会重新生成）');
    }
  }

  function closeHumanForm() {
    closeHumanPreview();
    var form = document.getElementById('human-form');
    if (form) form.hidden = true;
    revokeHumanObjectUrls();
    editingHuman = null;
    humanThumbBlob = null;
    humanThumbPending = null;
    humanThumbGenId += 1;
  }

  function saveHumanForm(e) {
    e.preventDefault();
    var errEl = document.getElementById('human-form-error');
    if (errEl) errEl.hidden = true;
    var id = document.getElementById('human-edit-id').value;
    var name = document.getElementById('human-name').value.trim();
    if (!name) return showFormError('human-form-error', '请填写数字人名称');
    var glbFile = document.getElementById('human-glb').files[0];
    if (!id && !glbFile) return showFormError('human-form-error', '请上传 GLB 模型文件');
    var bgType = getHumanBgType();
    var bgFile = document.getElementById('human-bg-image').files[0];
    var existingBg = editingHuman && editingHuman.background && editingHuman.background.image;
    if (bgType === 'image' && !bgFile && !existingBg) {
      return showFormError('human-form-error', '图片背景请上传背景图');
    }

    var submitBtn = e.target.querySelector('button[type="submit"]');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = '保存中…';
    }

    var ready = humanThumbPending || Promise.resolve(humanThumbBlob);
    if (glbFile && !humanThumbBlob && !humanThumbPending) {
      ready = generateHumanThumbnail(glbFile);
    }

    Promise.resolve(ready)
      .catch(function () {
        return null;
      })
      .then(function () {
        var fd = new FormData();
        fd.append('name', name);
        fd.append('gender', getHumanGender());
        fd.append('backgroundType', bgType);
        fd.append('backgroundColor', document.getElementById('human-bg-color').value || '#f3ebe0');
        fd.append('enabled', document.getElementById('human-enabled').checked ? 'true' : 'false');
        if (glbFile) fd.append('glb', glbFile);
        if (bgType === 'image' && bgFile) fd.append('backgroundImage', bgFile);
        if (bgType === 'color') fd.append('removeBackgroundImage', 'true');
        if (humanThumbBlob) {
          fd.append('thumbnail', asImageFile(humanThumbBlob, 'digital-human-thumb.png'), 'digital-human-thumb.png');
        }
        return api('/api/admin/digital-humans' + (id ? '/' + id : ''), {
          method: id ? 'PUT' : 'POST',
          body: fd,
          timeout: 120000
        });
      })
      .then(function () {
        closeHumanForm();
        return loadDigitalHumans();
      })
      .catch(function (err) {
        showFormError('human-form-error', (err && err.message) || '保存失败');
      })
      .finally(function () {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = '保存';
        }
      });
  }

  var printOrderCache = {};
  var printPreviewHandle = null;
  var printComposition = null;
  var printStlPromise = null;
  var PRINT_STATUS_LABEL = { pending: '待处理', handling: '处理中', done: '已完成', rejected: '已拒绝' };

  /** 三维模块是 ES module，可能在第一次点开时才就绪 */
  function ensurePrintStl() {
    if (window.AdminPrintStl) return Promise.resolve(window.AdminPrintStl);
    if (!printStlPromise) {
      printStlPromise = new Promise(function (resolve, reject) {
        var settled = false;
        function done() {
          if (settled) return;
          settled = true;
          if (window.AdminPrintStl) resolve(window.AdminPrintStl);
          else reject(new Error('三维模块加载失败，请刷新页面后重试'));
        }
        window.addEventListener('admin-print-stl-ready', done, { once: true });
        setTimeout(done, 12000);
      });
    }
    return printStlPromise;
  }

  function printModelResolver(modelMap) {
    return function (modelId) {
      var m = modelMap && modelMap[modelId];
      if (!m || !m.glbUrl) return '';
      return adminUploadUrl(m.glbUrl);
    };
  }

  function loadPrints() {
    return api('/api/admin/print-orders').then(function (res) {
      var wrap = document.getElementById('prints-list');
      if (!wrap) return;
      var list = (res.data && res.data.list) || [];
      printOrderCache = {};
      if (!list.length) {
        wrap.innerHTML = '<p class="empty-hint">暂无打印申请</p>';
        return;
      }
      list.forEach(function (o) {
        printOrderCache[o.id] = o;
      });
      bindAddressMask(wrap);
      wrap.innerHTML =
        '<table class="data-table data-table-prints"><thead><tr><th class="cell-thumb">作品</th><th>作品名</th><th>申请人</th><th>收货地址</th><th>联系方式</th><th>状态</th><th>申请时间</th><th class="cell-actions">操作</th><th class="cell-eye">隐私</th></tr></thead><tbody>' +
        list
          .map(function (o) {
            var w = o.work || {};
            var img = w.image ? adminUploadUrl(w.image) : '';
            var firstModelId = ((o.snapshot && o.snapshot.instances) || [])[0];
            var thumb = img
              ? '<img class="print-thumb" src="' + escapeHtml(img) + '" alt="" loading="lazy">'
              : '<span class="print-thumb print-thumb-empty" data-print-thumb-model="' +
                escapeHtml((firstModelId && firstModelId.modelId) || '') +
                '">3D</span>';
            var ship = o.ship || {};
            var addrHtml = ship.address
              ? escapeHtml(ship.name || '—') +
                '<br>' +
                addrSecretText(ship.phone, 'print-ship-phone') +
                '<br>' +
                addrSecretText(ship.address, 'print-ship-addr')
              : '<span class="print-ship-missing">未填写收货地址</span>';
            var user = o.user || {};
            return (
              '<tr data-addr-row="pr-' +
              escapeHtml(o.id) +
              '"><td class="cell-thumb">' +
              thumb +
              '</td><td>' +
              escapeHtml(printWorkTitle(o)) +
              '</td><td>' +
              escapeHtml(user.nickname || user.handle || '—') +
              '</td><td class="print-addr-cell">' +
              addrHtml +
              '</td><td>' +
              addrSecretText(o.contact) +
              '</td><td><span class="order-status-tag is-' +
              escapeHtml(o.status) +
              '">' +
              escapeHtml(PRINT_STATUS_LABEL[o.status] || o.status) +
              '</span></td><td>' +
              escapeHtml(o.createdAt || '') +
              '</td><td class="cell-actions"><div class="table-actions">' +
              '<button type="button" class="btn btn-ghost" data-print-view="' +
              escapeHtml(o.id) +
              '">查看详情</button>' +
              '<button type="button" class="btn btn-danger" data-print-del="' +
              escapeHtml(o.id) +
              '">删除</button>' +
              '</div></td><td class="cell-eye">' +
              addrEyeButton() +
              '</td></tr>'
            );
          })
          .join('') +
        '</tbody></table>';
      applyAddressPrivacy(wrap);

      wrap.querySelectorAll('[data-print-view]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          openPrintDetail(btn.getAttribute('data-print-view'));
        });
      });

      wrap.querySelectorAll('[data-print-del]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          deletePrintOrder(btn.getAttribute('data-print-del'), btn);
        });
      });

      // 作品没有封面图时，退而用所用模型在模型库里的缩略图
      var placeholders = wrap.querySelectorAll('[data-print-thumb-model]');
      if (placeholders.length) {
        loadStudioModelMap().then(function (modelMap) {
          placeholders.forEach(function (el) {
            var mid = el.getAttribute('data-print-thumb-model');
            var m = mid && modelMap[mid];
            if (!m || !m.thumbnail) return;
            var src = adminUploadUrl(m.thumbnail);
            if (!src) return;
            var imgEl = document.createElement('img');
            imgEl.className = 'print-thumb';
            imgEl.src = src;
            imgEl.alt = '';
            imgEl.loading = 'lazy';
            if (el.parentNode) el.parentNode.replaceChild(imgEl, el);
          });
        });
      }
    }).catch(function (err) {
      var wrap = document.getElementById('prints-list');
      if (wrap) wrap.innerHTML = '<p class="empty-hint">加载失败：' + escapeHtml(err.message || '') + '</p>';
    });
  }

  function closePrintPreview() {
    if (printPreviewHandle) {
      try { printPreviewHandle.dispose(); } catch (e) {}
      printPreviewHandle = null;
    }
    printComposition = null;
  }

  function closePrintDetail() {
    var modal = document.getElementById('print-detail-modal');
    if (modal) modal.hidden = true;
    closePrintPreview();
    var body = document.getElementById('print-detail-body');
    if (body) body.innerHTML = '';
  }

  function openPrintDetail(id) {
    var modal = document.getElementById('print-detail-modal');
    var body = document.getElementById('print-detail-body');
    if (!modal || !body) return;
    closePrintPreview();
    modal.hidden = false;
    var item = printOrderCache[id];
    if (!item) {
      body.innerHTML = '<p class="form-error">申请数据已失效，请关掉弹窗刷新列表</p>';
      return;
    }
    renderPrintDetail(item);
  }

  /** 打印申请的作品名：未保存过的作品没有 workId */
  function printWorkTitle(item) {
    var w = item.work || {};
    if (w.title) return w.title;
    return item.workId ? '（作品已删除）' : '（未保存作品）';
  }

  /** 删除打印申请：后端硬删除，用户「我的」页面的打印进度随之消失 */
  function deletePrintOrder(id, btn) {
    var item = printOrderCache[id];
    if (!item) {
      alert('申请数据已失效，请刷新列表后重试');
      return;
    }
    if (
      !confirm(
        '确定删除打印申请「' +
          printWorkTitle(item) +
          '」？\n删除后该用户的「我的」页面不再显示这条申请，且不可恢复。'
      )
    ) {
      return;
    }
    if (btn) btn.disabled = true;
    api('/api/admin/print-orders/' + encodeURIComponent(id), { method: 'DELETE' })
      .then(function () {
        delete printOrderCache[id];
        var modal = document.getElementById('print-detail-modal');
        if (modal && !modal.hidden) closePrintDetail();
        return loadPrints();
      })
      .catch(function (err) {
        if (btn) btn.disabled = false;
        alert(err.message || '删除失败');
      });
  }

  function renderPrintDetail(item) {
    var body = document.getElementById('print-detail-body');
    if (!body) return;
    var w = item.work || {};
    var user = item.user || {};
    var ship = item.ship || {};
    var titleEl = document.getElementById('print-detail-title');
    if (titleEl) titleEl.textContent = '打印申请 · ' + printWorkTitle(item);

    var statusBtns = ['pending', 'handling', 'done', 'rejected']
      .map(function (key) {
        return (
          '<button type="button" class="btn ' +
          (key === item.status ? 'btn-primary' : 'btn-ghost') +
          '" data-print-status="' +
          key +
          '">' +
          PRINT_STATUS_LABEL[key] +
          '</button>'
        );
      })
      .join('');

    var snapshotNote =
      item.snapshotSource === 'order'
        ? '提交申请时留存的快照'
        : item.snapshotSource === 'work'
        ? '使用作品当前保存的快照（旧申请无独立快照）'
        : '无三维数据';

    body.innerHTML =
      '<div class="print-detail-grid">' +
      '<div class="print-detail-left">' +
      '<div id="print-preview-stage" class="print-preview-stage"><p class="editor-section-hint">正在加载三维模型…</p></div>' +
      '<div class="print-preview-actions">' +
      '<button type="button" id="btn-print-download-stl" class="btn btn-primary" disabled>下载 STL</button>' +
      '<span id="print-stl-hint" class="editor-section-hint"></span>' +
      '</div>' +
      '</div>' +
      '<div class="print-detail-info">' +
      '<dl class="print-info-list">' +
      '<dt>作品</dt><dd>' +
      escapeHtml(printWorkTitle(item)) +
      '</dd>' +
      '<dt>申请人</dt><dd>' +
      escapeHtml(user.nickname || user.handle || '—') +
      '</dd>' +
      '<dt>联系方式</dt><dd>' +
      escapeHtml(item.contact || '—') +
      '</dd>' +
      '<dt>收货地址</dt><dd>' +
      (ship.address
        ? escapeHtml((ship.name || '') + ' ' + (ship.phone || '')) + '<br>' + escapeHtml(ship.address)
        : '<span class="print-ship-missing">未填写</span>') +
      '</dd>' +
      '<dt>备注</dt><dd>' +
      escapeHtml(item.note || '—') +
      '</dd>' +
      '<dt>申请时间</dt><dd>' +
      escapeHtml(item.createdAt || '') +
      '</dd>' +
      '<dt>三维数据</dt><dd>' +
      escapeHtml(snapshotNote) +
      '</dd>' +
      '<dt>当前状态</dt><dd><span class="order-status-tag is-' +
      escapeHtml(item.status) +
      '">' +
      escapeHtml(PRINT_STATUS_LABEL[item.status] || item.status) +
      '</span></dd>' +
      '</dl>' +
      '<h4>更新状态</h4>' +
      '<div class="order-status-actions">' +
      statusBtns +
      '</div>' +
      '<div class="order-danger-actions">' +
      '<button type="button" class="btn btn-danger" id="btn-print-delete">删除该申请</button>' +
      '<span class="editor-section-hint">删除后用户「我的」页面不再显示这条申请</span>' +
      '</div>' +
      '</div></div>';

    body.querySelectorAll('[data-print-status]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-print-status');
        if (key === item.status) return;
        btn.disabled = true;
        api('/api/admin/print-orders/' + encodeURIComponent(item.id), {
          method: 'PATCH',
          body: { status: key }
        })
          .then(function () {
            item.status = key;
            loadPrints();
            renderPrintDetail(item);
          })
          .catch(function (err) {
            btn.disabled = false;
            alert(err.message || '状态更新失败');
          });
      });
    });

    var downloadBtn = document.getElementById('btn-print-download-stl');
    if (downloadBtn) {
      downloadBtn.addEventListener('click', function () {
        downloadPrintStl(item);
      });
    }

    var delBtn = document.getElementById('btn-print-delete');
    if (delBtn) {
      delBtn.addEventListener('click', function () {
        deletePrintOrder(item.id, delBtn);
      });
    }

    renderPrintPreview(item);
  }

  function renderPrintPreview(item) {
    var stage = document.getElementById('print-preview-stage');
    var hint = document.getElementById('print-stl-hint');
    if (!stage) return;
    var instances = (item.snapshot && item.snapshot.instances) || [];
    if (!instances.length) {
      stage.innerHTML = '<p class="editor-section-hint">该申请没有三维快照，无法生成 STL。</p>';
      return;
    }
    if (hint) hint.textContent = '正在加载模型…';

    Promise.all([ensurePrintStl(), loadStudioModelMap()])
      .then(function (arr) {
        var mod = arr[0];
        var modelMap = arr[1] || {};
        return mod.buildComposition(instances, printModelResolver(modelMap)).then(function (built) {
          if (!built.root.children.length) {
            stage.innerHTML =
              '<p class="editor-section-hint">模型库中找不到该作品使用的模型（可能已被删除），无法生成 STL。</p>';
            if (hint) hint.textContent = '';
            return;
          }
          stage.innerHTML = '';
          printPreviewHandle = mod.createCompositionPreview(stage, built.root, {});
          printComposition = built.root;
          var size = mod.measureInMm(built.root);
          var parts = [];
          if (size) parts.push('成品约 ' + size.width + '×' + size.depth + '×' + size.height + ' mm（长×宽×高）');
          if (built.missing.length) parts.push(built.missing.length + ' 个模型缺失未计入');
          if (hint) hint.textContent = parts.join('，');
          var btn = document.getElementById('btn-print-download-stl');
          if (btn) btn.disabled = false;
        });
      })
      .catch(function (err) {
        stage.innerHTML = '<p class="form-error">三维预览加载失败：' + escapeHtml(err.message || '') + '</p>';
        if (hint) hint.textContent = '';
      });
  }

  function downloadPrintStl(item) {
    var btn = document.getElementById('btn-print-download-stl');
    var hint = document.getElementById('print-stl-hint');
    var mod = window.AdminPrintStl;
    if (!mod || !printComposition) return;
    if (btn) btn.disabled = true;
    if (hint) hint.textContent = '正在生成 STL…';
    setTimeout(function () {
      try {
        var out = mod.exportStl(printComposition);
        if (!out.blob) throw new Error('模型没有可导出的三角面');
        var base = (item.work && item.work.title) || 'huabobo';
        var name = String(base).replace(/[\\/:*?"<>|\s]+/g, '_') + '-' + String(item.id).slice(0, 6) + '.stl';
        mod.downloadStl(out.blob, name);
        if (hint) {
          hint.textContent =
            '已导出 ' + out.triangles + ' 个三角面，尺寸约 ' +
            out.size.width + '×' + out.size.depth + '×' + out.size.height + ' mm';
        }
      } catch (e) {
        if (hint) hint.textContent = '导出失败：' + (e.message || '未知错误');
      } finally {
        if (btn) btn.disabled = false;
      }
    }, 30);
  }

  /* ---------------- 定制订单 ---------------- */
  var ORDER_STATUS = [
    { key: 'pending', label: '正在接单' },
    { key: 'accepted', label: '已接单制作' },
    { key: 'delivering', label: '准备派送' },
    { key: 'completed', label: '已完成' }
  ];

  var orderPreviewHandles = [];
  var orderModelMap = null;
  /* 订单详情「三维模型」：老模型没有缩略图时，在浏览器里逐个生成静态预览图（同一模型只生成一次） */
  var orderThumbQueue = [];
  var orderThumbRunning = false;
  var orderThumbGenToken = 0;
  var orderModelThumbCache = {};

  /* 状态更新音效（叮咚）：与前端推送订单同一份音频，四个状态共用；点击时立刻播，失败时停掉 */
  var ORDER_SOUND_SRC = 'audio/order-push.mp3';
  var orderStatusSound = null;

  function getOrderStatusSound() {
    if (!orderStatusSound) {
      try {
        orderStatusSound = new Audio(ORDER_SOUND_SRC);
        orderStatusSound.preload = 'auto';
        orderStatusSound.volume = 0.9;
      } catch (e) {
        orderStatusSound = null;
      }
    }
    return orderStatusSound;
  }

  function playOrderStatusSound() {
    var a = getOrderStatusSound();
    if (!a) return;
    try {
      a.currentTime = 0;
    } catch (e) {}
    var p = a.play();
    /* 浏览器拒绝自动播放时静默忽略，不影响状态更新 */
    if (p && typeof p.catch === 'function') p.catch(function () {});
  }

  function stopOrderStatusSound() {
    if (!orderStatusSound) return;
    try {
      orderStatusSound.pause();
      orderStatusSound.currentTime = 0;
    } catch (e) {}
  }

  function orderStatusLabel(status) {
    for (var i = 0; i < ORDER_STATUS.length; i++) {
      if (ORDER_STATUS[i].key === status) return ORDER_STATUS[i].label;
    }
    return status || '';
  }

  /** 分 → 「288」「288.5」 */
  function formatOrderPrice(cents) {
    var n = Number(cents || 0);
    if (!n) return '';
    var yuan = n / 100;
    return Math.round(yuan * 100) % 100 === 0 ? String(Math.round(yuan)) : yuan.toFixed(2);
  }

  /** 作品详情页里用户提的「新增需求」 */
  function orderDemandHtml(d) {
    return (
      '<div class="admin-order-msg is-demand">' +
      '<div class="admin-order-msg-head">' +
      '<span class="admin-order-msg-role">作品页新增需求</span>' +
      '<time>' +
      escapeHtml(formatOrderTimeText(d.createdAt)) +
      '</time></div>' +
      '<p class="admin-order-msg-text">' +
      escapeHtml(d.text || '') +
      '</p></div>'
    );
  }

  /** 售后留言 / 管理员回复的一条记录 */
  function orderMessageHtml(m) {
    var isUser = m.role !== 'admin';
    return (
      '<div class="admin-order-msg ' +
      (isUser ? 'is-user' : 'is-admin') +
      '">' +
      '<div class="admin-order-msg-head">' +
      '<span class="admin-order-msg-role">' +
      (isUser ? '用户新需求' : '管理员回复') +
      '</span>' +
      '<time>' +
      escapeHtml(formatOrderTimeText(m.createdAt)) +
      '</time>' +
      '</div>' +
      '<p class="admin-order-msg-text">' +
      escapeHtml(m.content || '') +
      '</p></div>'
    );
  }

  /** ISO 时间 → 本地「2026-12-04 18:30」，后台其它地方也复用 */
  function formatOrderTimeText(value) {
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

  /* —— 订单里的渲染图：自动裁掉大片空白，让模型撑满照片 —— */
  var reframedImageCache = {};

  function applyReframe(el) {
    if (!el || el.dataset.reframed) return;
    el.dataset.reframed = '1';
    var src = el.getAttribute('src');
    reframeRenderImage(src).then(function (next) {
      if (next && next !== src) el.src = next;
    });
  }

  function reframeRenderImage(src) {
    return new Promise(function (resolve) {
      if (!src) {
        resolve('');
        return;
      }
      if (reframedImageCache[src] !== undefined) {
        resolve(reframedImageCache[src]);
        return;
      }
      var probe = new Image();
      probe.crossOrigin = 'anonymous';
      probe.onload = function () {
        var out = '';
        try {
          out = cropToContent(probe);
        } catch (e) {
          out = '';
        }
        reframedImageCache[src] = out || src;
        resolve(reframedImageCache[src]);
      };
      probe.onerror = function () {
        reframedImageCache[src] = src;
        resolve(src);
      };
      probe.src = src;
    });
  }

  /** 纯色底的渲染图 → 按内容裁切并居中放大；真实照片（四周颜色杂乱）原样返回 */
  function cropToContent(img) {
    var iw = img.naturalWidth;
    var ih = img.naturalHeight;
    if (!iw || !ih) return '';

    var scale = Math.min(1, 720 / Math.max(iw, ih));
    var w = Math.max(1, Math.round(iw * scale));
    var h = Math.max(1, Math.round(ih * scale));
    var work = document.createElement('canvas');
    work.width = w;
    work.height = h;
    var wctx = work.getContext('2d');
    wctx.drawImage(img, 0, 0, w, h);
    var data = wctx.getImageData(0, 0, w, h).data;

    function px(x, y) {
      var i = (y * w + x) * 4;
      return [data[i], data[i + 1], data[i + 2], data[i + 3]];
    }
    var bgPx = px(1, 1);
    /* 透明底的 PNG 用米色兜底，方块里才不会出现黑底 */
    var bg = bgPx[3] < 16 ? [243, 235, 224] : [bgPx[0], bgPx[1], bgPx[2]];
    function diff(p) {
      if (p[3] < 16) return 0;
      var dr = p[0] - bg[0];
      var dg = p[1] - bg[1];
      var db = p[2] - bg[2];
      return Math.sqrt(dr * dr + dg * dg + db * db);
    }

    /* 只有四周几乎同一底色的渲染图才裁，实拍照片不动 */
    var borderTotal = 0;
    var borderFlat = 0;
    var step = Math.max(1, Math.round(Math.max(w, h) / 160));
    function checkBorderPixel(x, y) {
      borderTotal += 1;
      if (diff(px(x, y)) < 24) borderFlat += 1;
    }
    for (var bx = 0; bx < w; bx += step) {
      checkBorderPixel(bx, 0);
      checkBorderPixel(bx, h - 1);
    }
    for (var by = 0; by < h; by += step) {
      checkBorderPixel(0, by);
      checkBorderPixel(w - 1, by);
    }
    if (!borderTotal || borderFlat / borderTotal < 0.75) return '';

    var minX = w;
    var minY = h;
    var maxX = -1;
    var maxY = -1;
    for (var y = 0; y < h; y += 2) {
      for (var x = 0; x < w; x += 2) {
        if (diff(px(x, y)) > 28) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0 || maxY < 0) return '';

    var bw = maxX - minX + 1;
    var bh = maxY - minY + 1;
    /* 本来就已经撑满，或者只有零星噪点，都不用动 */
    if (bw * bh >= w * h * 0.88) return '';
    if (bw < w * 0.08 || bh < h * 0.08) return '';

    var outSize = 720;
    var pad = 0.04;
    var inner = outSize * (1 - pad * 2);
    var k = Math.min(inner / bw, inner / bh);
    var dw = bw * k;
    var dh = bh * k;
    var out = document.createElement('canvas');
    out.width = outSize;
    out.height = outSize;
    var octx = out.getContext('2d');
    octx.fillStyle = 'rgb(' + bg[0] + ',' + bg[1] + ',' + bg[2] + ')';
    octx.fillRect(0, 0, outSize, outSize);
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(
      img,
      (minX / w) * iw,
      (minY / h) * ih,
      (bw / w) * iw,
      (bh / h) * ih,
      (outSize - dw) / 2,
      (outSize - dh) / 2,
      dw,
      dh
    );
    return out.toDataURL('image/jpeg', 0.9);
  }

  /** 作品封面 + 单件模型照片都处理一遍 */
  function reframeOrderImages(scope) {
    if (!scope) return;
    var cover = scope.querySelector('.order-detail-photo img');
    if (cover) applyReframe(cover);
    scope.querySelectorAll('#order-model-grid img.order-model-thumb').forEach(applyReframe);
  }

  /** 报价旁的一句提示，直接把「用户反馈 → 下一步」讲清楚 */
  function orderPriceTip(o) {
    var cents = Number(o.priceCents || 0);
    var resp = o.priceResponse || '';
    if (o.status && o.status !== 'pending') {
      return cents
        ? '订单已进入「' + orderStatusLabel(o.status) + '」，报价 ¥' + formatOrderPrice(cents) + ' 已锁定。'
        : '订单已进入「' + orderStatusLabel(o.status) + '」，不再需要报价。';
    }
    if (!cents) return '填好价格点「确定」，用户端才会出现金额和「合适 / 不合适」两个按钮。';
    if (resp === 'accepted') {
      return '用户已接受报价 ¥' + formatOrderPrice(cents) + '，订单进入已接单制作。';
    }
    if (resp === 'rejected') {
      return '用户觉得 ¥' + formatOrderPrice(cents) + ' 不合适，可改价后重新点「确定」再次报价。';
    }
    return '已报价 ¥' + formatOrderPrice(cents) + '，等待用户确认。';
  }

  function disposeOrderPreviews() {
    orderPreviewHandles.forEach(function (h) {
      try {
        if (h && h.dispose) h.dispose();
      } catch (e) {}
    });
    orderPreviewHandles = [];
    /* 关掉详情就作废还在排队的预览生成任务，并释放已生成的 blob 图 */
    orderThumbGenToken += 1;
    orderThumbQueue = [];
    Object.keys(orderModelThumbCache).forEach(function (k) {
      var item = orderModelThumbCache[k];
      if (item && item.url) {
        try {
          URL.revokeObjectURL(item.url);
        } catch (e) {}
      }
    });
    orderModelThumbCache = {};
  }

  function fillOrderModelThumbs(modelId, url) {
    var grid = document.getElementById('order-model-grid');
    if (!grid) return;
    grid.querySelectorAll('[data-thumb-for]').forEach(function (el) {
      if (el.getAttribute('data-thumb-for') !== modelId) return;
      if (!url) {
        el.textContent = '预览加载失败';
        el.removeAttribute('data-thumb-for');
        return;
      }
      var img = document.createElement('img');
      img.className = 'order-model-thumb';
      img.src = url;
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      el.replaceWith(img);
    });
  }

  function enqueueOrderModelThumb(modelId, glbUrl, token) {
    orderThumbQueue.push({ modelId: modelId, glbUrl: glbUrl, token: token });
    pumpOrderThumbQueue();
  }

  /* 串行处理：一次只开一个离屏 WebGL，模型再多也不会把上下文/内存撑爆 */
  function pumpOrderThumbQueue() {
    if (orderThumbRunning) return;
    var job = null;
    while (orderThumbQueue.length) {
      var next = orderThumbQueue.shift();
      if (next.token === orderThumbGenToken) {
        job = next;
        break;
      }
    }
    if (!job) return;
    if (orderModelThumbCache[job.modelId]) {
      pumpOrderThumbQueue();
      return;
    }
    var mod = window.AdminModelThumb;
    if (!mod || !mod.generateModelThumbnailFromGlb) {
      orderModelThumbCache[job.modelId] = { error: true };
      fillOrderModelThumbs(job.modelId, '');
      pumpOrderThumbQueue();
      return;
    }
    orderThumbRunning = true;
    fetch(job.glbUrl)
      .then(function (r) {
        if (!r.ok) throw new Error('读取模型失败');
        return r.blob();
      })
      .then(function (blob) {
        var file = new File([blob], 'model.glb', { type: 'model/gltf-binary' });
        return mod.generateModelThumbnailFromGlb(file, 320);
      })
      .then(function (blob) {
        if (job.token !== orderThumbGenToken) return;
        var url = URL.createObjectURL(blob);
        orderModelThumbCache[job.modelId] = { url: url };
        fillOrderModelThumbs(job.modelId, url);
      })
      .catch(function () {
        if (job.token !== orderThumbGenToken) return;
        orderModelThumbCache[job.modelId] = { error: true };
        fillOrderModelThumbs(job.modelId, '');
      })
      .then(function () {
        orderThumbRunning = false;
        pumpOrderThumbQueue();
      });
  }

  /* ===== 收货地址审核 ===== */
  var addressBadgeTimer = null;

  function addressUserLabel(u) {
    return (u && (u.nickname || u.handle || u.username)) || '—';
  }

  /* ===== 隐私遮罩（地址审核 / 打印申请 / 订单管理共用）：手机号和地址默认隐藏，点行尾眼睛才显示 =====
     显隐状态只存在内存里（key 形如 a-地址ID / p-申请ID / pr-打印单ID / or-订单ID），刷新页面回到默认隐藏 */
  var revealedAddressRows = {};
  var EYE_ICON =
    '<svg class="icon-eye" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M2 12s3.6-6.4 10-6.4S22 12 22 12s-3.6 6.4-10 6.4S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
  var EYE_OFF_ICON =
    '<svg class="icon-eye-off" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M10.6 6.1A9.9 9.9 0 0 1 12 6c6.4 0 10 6 10 6a17.6 17.6 0 0 1-3.2 3.9"/>' +
    '<path d="M6.4 8.1A17.4 17.4 0 0 0 2 12s3.6 6 10 6a9.9 9.9 0 0 0 4.1-.9"/>' +
    '<path d="M9.9 10a3 3 0 0 0 4.1 4.1"/><path d="m3 3 18 18"/></svg>';

  /** 手机号/地址这类隐私文本：默认渲染成 ***，原文只放在 data 属性里，点眼睛才写回 DOM */
  function addrSecretText(text, extraClass) {
    var t = String(text || '');
    if (!t) return '—';
    return (
      '<span class="addr-secret' +
      (extraClass ? ' ' + extraClass : '') +
      '" data-addr-text="' +
      escapeHtml(t) +
      '">***</span>'
    );
  }

  /** 申请表格里的「原地址/新地址」：姓名保持可见，手机号与地址可隐藏 */
  function fmtMaskedAddressCell(name, phone, address) {
    if (!address && !phone) return '—';
    return (
      escapeHtml(name || '') +
      ' ' +
      addrSecretText(phone) +
      '<br>' +
      addrSecretText(address, 'address-line')
    );
  }

  function addrEyeButton() {
    return (
      '<button type="button" class="addr-eye" data-addr-eye="1" title="显示手机号和地址" aria-label="显示手机号和地址" aria-pressed="false">' +
      EYE_ICON +
      EYE_OFF_ICON +
      '</button>'
    );
  }

  /** masked=true 显示 ***，false 写回原文并让眼睛变睁眼态 */
  function setAddressRowMasked(row, masked) {
    if (!row) return;
    row.classList.toggle('is-masked', masked);
    row.querySelectorAll('.addr-secret').forEach(function (el) {
      el.textContent = masked ? '***' : el.getAttribute('data-addr-text') || '';
    });
    var eye = row.querySelector('[data-addr-eye]');
    if (!eye) return;
    eye.classList.toggle('is-revealed', !masked);
    eye.setAttribute('aria-pressed', masked ? 'false' : 'true');
    var label = masked ? '显示手机号和地址' : '隐藏手机号和地址';
    eye.setAttribute('title', label);
    eye.setAttribute('aria-label', label);
  }

  /** 默认全部隐藏；重新渲染表格后，本次会话里点开过的行继续保持显示 */
  function applyAddressPrivacy(container) {
    if (!container) return;
    container.querySelectorAll('[data-addr-row]').forEach(function (row) {
      setAddressRowMasked(row, !revealedAddressRows[row.getAttribute('data-addr-row')]);
    });
  }

  /** 表格容器只绑一次事件，重新渲染 innerHTML 不影响 */
  function bindAddressMask(container) {
    if (!container || container.getAttribute('data-mask-bound') === '1') return;
    container.setAttribute('data-mask-bound', '1');
    container.addEventListener('click', function (e) {
      var target = e.target;
      var eye = target && target.closest ? target.closest('[data-addr-eye]') : null;
      if (!eye || !container.contains(eye)) return;
      var row = eye.closest('[data-addr-row]');
      if (!row) return;
      var key = row.getAttribute('data-addr-row');
      var reveal = !revealedAddressRows[key];
      if (reveal) revealedAddressRows[key] = true;
      else delete revealedAddressRows[key];
      setAddressRowMasked(row, !reveal);
    });
  }

  function refreshAddressBadge() {
    return api('/api/admin/addresses/pending-count')
      .then(function (res) {
        var n = Number((res.data && res.data.count) || 0);
        var badge = document.getElementById('address-nav-badge');
        if (badge) {
          badge.textContent = n > 99 ? '99+' : String(n);
          badge.hidden = n <= 0;
        }
        return n;
      })
      .catch(function () {
        return 0;
      });
  }

  function startAddressBadgePolling() {
    refreshAddressBadge();
    if (addressBadgeTimer) return;
    addressBadgeTimer = setInterval(refreshAddressBadge, 20000);
  }

  function reviewAddressRequest(id, action, btn) {
    if (btn) btn.disabled = true;
    return api('/api/admin/addresses/requests/' + encodeURIComponent(id), {
      method: 'PATCH',
      body: { action: action }
    })
      .then(function (res) {
        if (btn) btn.disabled = false;
        var msg = (res.data && res.data.message) || '已处理';
        loadOrders();
        return loadAddresses().then(function () {
          var hint = document.getElementById('address-pending-hint');
          if (!hint) return;
          hint.hidden = false;
          hint.textContent = msg;
          setTimeout(function () {
            hint.hidden = true;
          }, 4000);
        });
      })
      .catch(function (err) {
        if (btn) btn.disabled = false;
        alert(err.message || '操作失败');
      });
  }

  function loadAddresses() {
    return api('/api/admin/addresses')
      .then(function (res) {
        var d = (res && res.data) || {};
        var pending = d.pending || [];
        var list = d.list || [];
        var pendingEl = document.getElementById('address-pending-list');
        var usersEl = document.getElementById('address-users-list');
        var hint = document.getElementById('address-pending-hint');
        var badge = document.getElementById('address-nav-badge');

        if (badge) {
          badge.textContent = pending.length > 99 ? '99+' : String(pending.length);
          badge.hidden = pending.length <= 0;
        }
        if (hint) {
          if (pending.length > 0) {
            hint.hidden = false;
            hint.innerHTML =
              '有 <strong>' +
              pending.length +
              '</strong> 位用户提交了收货地址修改申请，请及时审核。同意后该用户新订单使用新地址，进行中的订单仍用下单时的地址。';
          } else {
            hint.hidden = true;
            hint.innerHTML = '';
          }
        }

        if (pendingEl) {
          bindAddressMask(pendingEl);
          pendingEl.innerHTML = pending.length
            ? '<table class="data-table"><thead><tr><th>用户</th><th>原地址</th><th>新地址</th><th>申请时间</th><th class="cell-actions">操作</th><th class="cell-eye">隐私</th></tr></thead><tbody>' +
              pending
                .map(function (r) {
                  return (
                    '<tr data-addr-row="p-' +
                    escapeHtml(r.id) +
                    '"><td>' +
                    escapeHtml(addressUserLabel(r.user)) +
                    '</td><td class="address-cell">' +
                    fmtMaskedAddressCell(r.oldName, r.oldPhone, r.oldAddress) +
                    '</td><td class="address-cell address-cell--new">' +
                    fmtMaskedAddressCell(r.newName, r.newPhone, r.newAddress) +
                    '</td><td>' +
                    escapeHtml(r.createdAt || '') +
                    '</td><td class="cell-actions"><button type="button" class="btn btn-primary" data-addr-approve="' +
                    escapeHtml(r.id) +
                    '">同意</button><button type="button" class="btn btn-ghost" data-addr-reject="' +
                    escapeHtml(r.id) +
                    '">不同意</button></td><td class="cell-eye">' +
                    addrEyeButton() +
                    '</td></tr>'
                  );
                })
                .join('') +
              '</tbody></table>'
            : '<p class="empty-hint">暂无待审核的地址修改申请</p>';
          applyAddressPrivacy(pendingEl);

          pendingEl.querySelectorAll('[data-addr-approve]').forEach(function (btn) {
            btn.addEventListener('click', function () {
              if (!confirm('同意后该用户的新地址立即生效（仅影响之后的新订单），确定同意？')) return;
              reviewAddressRequest(btn.getAttribute('data-addr-approve'), 'approve', btn);
            });
          });
          pendingEl.querySelectorAll('[data-addr-reject]').forEach(function (btn) {
            btn.addEventListener('click', function () {
              if (!confirm('不同意后该用户继续使用原收货地址，确定驳回？')) return;
              reviewAddressRequest(btn.getAttribute('data-addr-reject'), 'reject', btn);
            });
          });
        }

        if (usersEl) {
          bindAddressMask(usersEl);
          usersEl.innerHTML = list.length
            ? '<table class="data-table"><thead><tr><th>用户</th><th>收货人</th><th>手机号</th><th>收货地址</th><th>更新时间</th><th class="cell-eye">隐私</th></tr></thead><tbody>' +
              list
                .map(function (a) {
                  return (
                    '<tr data-addr-row="a-' +
                    escapeHtml(a.id) +
                    '"><td>' +
                    escapeHtml(addressUserLabel(a.user)) +
                    '</td><td>' +
                    escapeHtml(a.name || '') +
                    '</td><td>' +
                    addrSecretText(a.phone) +
                    '</td><td class="address-cell">' +
                    addrSecretText(a.address, 'address-line') +
                    '</td><td>' +
                    escapeHtml(a.updatedAt || '') +
                    '</td><td class="cell-eye">' +
                    addrEyeButton() +
                    '</td></tr>'
                  );
                })
                .join('') +
              '</tbody></table>'
            : '<p class="empty-hint">暂无用户填写收货地址</p>';
          applyAddressPrivacy(usersEl);
        }
      })
      .catch(function (err) {
        var pendingEl = document.getElementById('address-pending-list');
        if (pendingEl) pendingEl.innerHTML = '<p class="empty-hint">加载失败：' + escapeHtml(err.message || '') + '</p>';
      });
  }

  function loadOrders() {
    return api('/api/admin/custom-orders')
      .then(function (res) {
        var wrap = document.getElementById('orders-list');
        if (!wrap) return;
        var list = (res.data && res.data.list) || [];
        if (!list.length) {
          wrap.innerHTML = '<p class="empty-hint">暂无定制订单</p>';
          return;
        }
        bindAddressMask(wrap);
        wrap.innerHTML =
          '<table class="data-table data-table-orders"><thead><tr><th class="cell-thumb">作品</th><th>作品名</th><th>用户</th><th>收货地址</th><th>手艺人</th><th>状态</th><th>推送时间</th><th class="cell-actions">操作</th><th class="cell-eye">隐私</th></tr></thead><tbody>' +
          list
            .map(function (o) {
              var w = o.work || {};
              var thumb = w.image
                ? '<img class="data-thumb" src="' + escapeHtml(adminUploadUrl(w.image)) + '" alt="">'
                : '<span class="editor-section-hint">—</span>';
              return (
                '<tr data-addr-row="or-' +
                escapeHtml(o.id) +
                '"><td class="cell-thumb">' +
                thumb +
                '</td><td>' +
                escapeHtml(w.title || '作品已删除') +
                '</td><td>' +
                escapeHtml((o.user && (o.user.nickname || o.user.handle)) || '—') +
                '</td><td class="address-cell">' +
                fmtMaskedAddressCell(
                  (o.ship && o.ship.name) || '',
                  (o.ship && o.ship.phone) || '',
                  (o.ship && o.ship.address) || ''
                ) +
                '</td><td>' +
                escapeHtml(o.artisanName || '—') +
                '</td><td><span class="order-status-tag is-' +
                escapeHtml(o.status) +
                '">' +
                escapeHtml(o.statusLabel || orderStatusLabel(o.status)) +
                '</span></td><td>' +
                escapeHtml(o.createdAt || '') +
                '</td><td class="cell-actions"><div class="table-actions">' +
                '<button type="button" class="btn btn-ghost" data-order-view="' +
                escapeHtml(o.id) +
                '">查看详情</button>' +
                '<button type="button" class="btn btn-danger" data-order-del="' +
                escapeHtml(o.id) +
                '" data-order-title="' +
                escapeHtml((w && w.title) || '') +
                '">删除</button>' +
                '</div></td><td class="cell-eye">' +
                addrEyeButton() +
                '</td></tr>'
              );
            })
            .join('') +
          '</tbody></table>';
        applyAddressPrivacy(wrap);

        wrap.querySelectorAll('[data-order-view]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            openOrderDetail(btn.getAttribute('data-order-view'));
          });
        });

        wrap.querySelectorAll('[data-order-del]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            deleteCustomOrder(
              btn.getAttribute('data-order-del'),
              btn.getAttribute('data-order-title'),
              btn
            );
          });
        });
      })
      .catch(function (err) {
        var wrap = document.getElementById('orders-list');
        if (wrap) wrap.innerHTML = '<p class="empty-hint">加载失败：' + escapeHtml(err.message || '') + '</p>';
      });
  }

  function loadStudioModelMap() {
    if (orderModelMap) return Promise.resolve(orderModelMap);
    return api('/api/admin/studio-models')
      .then(function (res) {
        var map = {};
        ((res.data && res.data.list) || []).forEach(function (m) {
          map[m.id] = m;
        });
        orderModelMap = map;
        return map;
      })
      .catch(function () {
        return {};
      });
  }

  function closeOrderDetail() {
    var modal = document.getElementById('order-detail-modal');
    if (modal) modal.hidden = true;
    disposeOrderPreviews();
    var body = document.getElementById('order-detail-body');
    if (body) body.innerHTML = '';
  }

  function openOrderDetail(id) {
    var modal = document.getElementById('order-detail-modal');
    var body = document.getElementById('order-detail-body');
    if (!modal || !body) return;
    disposeOrderPreviews();
    modal.hidden = false;
    body.innerHTML = '<p class="editor-section-hint">加载中…</p>';

    Promise.all([api('/api/admin/custom-orders/' + encodeURIComponent(id)), loadStudioModelMap()])
      .then(function (arr) {
        var o = (arr[0] && arr[0].data) || {};
        renderOrderDetail(o, arr[1] || {});
      })
      .catch(function (err) {
        body.innerHTML = '<p class="form-error">加载失败：' + escapeHtml(err.message || '') + '</p>';
      });
  }

  function renderOrderDetail(o, modelMap) {
    var body = document.getElementById('order-detail-body');
    if (!body) return;
    var titleEl = document.getElementById('order-detail-title');
    if (titleEl) titleEl.textContent = '订单详情 · ' + ((o.work && o.work.title) || o.id);

    var w = o.work || {};
    var img = w.image ? adminUploadUrl(w.image) : '';
    var instances = (w.studio && w.studio.instances) || [];
    /* 同一个模型只展示一张照片，重复的用「×N」标在名字右下角；
       模型已在模型管理里被删除（modelMap 里查不到）的不再展示，也不再显示「模型已删除」占位 */
    modelMap = modelMap || {};
    var modelGroups = [];
    var modelGroupIndex = {};
    for (var gi = 0; gi < instances.length; gi++) {
      var gid = instances[gi].modelId || '';
      if (!gid || !modelMap[gid]) continue;
      if (modelGroupIndex[gid] === undefined) {
        modelGroupIndex[gid] = modelGroups.length;
        modelGroups.push({ modelId: gid, count: 0 });
      }
      modelGroups[modelGroupIndex[gid]].count += 1;
    }

    var priceCents = Number(o.priceCents || 0);
    var priceLocked = !!o.priceBlocksStatus;
    var priceEditable = o.status === 'pending';
    var messages = o.messages || [];
    var demands = o.demands || [];
    var statusBtns = ORDER_STATUS.map(function (s) {
      var locked = priceLocked && s.key !== 'pending' && s.key !== o.status;
      return (
        '<button type="button" class="btn ' +
        (s.key === o.status ? 'btn-primary' : 'btn-ghost') +
        '" data-order-status="' +
        s.key +
        '"' +
        (locked ? ' disabled title="用户还没确认报价，暂时不能改到这个状态"' : '') +
        '>' +
        s.label +
        '</button>'
      );
    }).join('');

    var ship = o.ship || {};
    var addressHtml = ship.address
      ? escapeHtml((ship.name || '') + ' ' + (ship.phone || '')) + '<br>' + escapeHtml(ship.address)
      : '—';
    var addressNote = '';
    if (o.currentAddress && o.currentAddress.address && o.currentAddress.address !== ship.address) {
      addressNote +=
        '<p class="order-address-note">用户当前默认地址：' +
        escapeHtml(o.currentAddress.name + ' ' + o.currentAddress.phone) +
        ' · ' +
        escapeHtml(o.currentAddress.address) +
        '</p>';
    }
    if (o.pendingAddressChange) {
      var pc = o.pendingAddressChange;
      addressNote +=
        '<p class="order-address-note is-pending">该用户提交了地址修改申请，待审核：' +
        escapeHtml(pc.name + ' ' + pc.phone) +
        ' · ' +
        escapeHtml(pc.address) +
        '（同意后仅影响新订单，进行中的订单仍用本单地址）' +
        '<button type="button" class="btn btn-ghost btn-sm" data-goto-addresses="1">去地址审核</button></p>';
    }

    body.innerHTML =
      '<div class="order-detail-grid">' +
      /* 左列：作品封面 + 单件照片（原来的三维模型缩略图） */
      '<div class="order-detail-left">' +
      '<div class="order-detail-photo"><h4>作品照片</h4>' +
      (img
        ? '<img src="' + escapeHtml(img) + '" alt="作品照片">'
        : '<p class="editor-section-hint">该作品没有封面图片</p>') +
      '</div>' +
      '<h4>单个模型照片' +
      (modelGroups.length ? '<span class="order-model-count">共 ' + modelGroups.length + ' 张</span>' : '') +
      '</h4>' +
      '<div class="order-model-grid" id="order-model-grid"></div>' +
      '</div>' +
      /* 右列：报价 → 当前状态 + 更新状态 → 基础信息 → 备注 + 用户追加需求 */
      '<div class="order-detail-info"><h4>订单信息</h4>' +
      '<div class="order-price-block">' +
      '<div class="order-price-head"><span class="order-price-label">报价</span>' +
      '<div class="order-price-editor">' +
      '<input type="number" id="order-price-input" class="order-price-input" min="0" step="0.01" inputmode="decimal" placeholder="未定价" value="' +
      (priceCents ? priceCents / 100 : '') +
      '"' +
      (priceEditable ? '' : ' disabled') +
      '>' +
      '<span class="order-price-unit">元</span>' +
      '<button type="button" class="btn btn-primary btn-sm" id="btn-order-price-save"' +
      (priceEditable ? '' : ' disabled') +
      '>确定</button>' +
      '</div></div>' +
      '<p class="order-price-tip' +
      (o.priceResponse === 'rejected' ? ' is-rejected' : '') +
      '">' +
      escapeHtml(orderPriceTip(o)) +
      '</p></div>' +
      '<div class="order-status-block">' +
      '<div class="order-status-row"><span class="order-info-label">当前状态</span>' +
      '<span class="order-status-tag is-' + escapeHtml(o.status) + '">' +
      escapeHtml(o.statusLabel || orderStatusLabel(o.status)) + '</span>' +
      (o.priceResponse === 'rejected'
        ? '<span class="order-price-flag is-rejected">用户觉得价格不合适</span>'
        : '') +
      '</div>' +
      '<div class="order-status-row"><span class="order-info-label">更新状态</span>' +
      '<div class="order-status-actions" id="order-status-actions">' + statusBtns + '</div></div>' +
      (priceLocked
        ? '<p class="editor-section-hint order-price-lock">用户还没确认报价，状态先锁在「正在接单」；用户点「合适」后即可继续更新。</p>'
        : '') +
      '</div>' +
      '<dl class="order-info-list">' +
      '<dt>作品</dt><dd>' + escapeHtml(w.title || '作品已删除') + '</dd>' +
      '<dt>用户</dt><dd>' + escapeHtml((o.user && (o.user.nickname || o.user.handle)) || '—') + '</dd>' +
      '<dt>收货地址</dt><dd>' + addressHtml + '</dd>' +
      '<dt>手艺人</dt><dd>' + escapeHtml(o.artisanName || '—') + '</dd>' +
      '<dt>推送时间</dt><dd>' + escapeHtml(formatOrderTimeText(o.createdAt)) + '</dd>' +
      '</dl>' +
      addressNote +
      '<div class="order-note-block">' +
      '<h4>备注</h4>' +
      '<p class="order-note-text">' + escapeHtml(o.note || '—') +
      (demands.length
        ? '<span class="order-msg-badge">作品页新增 ' + demands.length + ' 条需求</span>'
        : '') +
      '</p></div>' +
      '<h4>用户追加需求' +
      (demands.length ? '<span class="order-model-count">共 ' + demands.length + ' 条</span>' : '') +
      '</h4>' +
      '<p class="admin-demand-source">来自作品详情页的「新增需求」</p>' +
      (demands.length
        ? '<div class="admin-order-thread">' + demands.map(orderDemandHtml).join('') + '</div>'
        : '<p class="editor-section-hint">用户还没有在作品页提新需求。</p>') +
      '<h4>售后留言' +
      (messages.length ? '<span class="order-model-count">共 ' + messages.length + ' 条</span>' : '') +
      '</h4>' +
      '<p class="admin-demand-source">来自「我的」订单卡片的「售后」入口</p>' +
      (messages.length
        ? '<div class="admin-order-thread">' + messages.map(orderMessageHtml).join('') + '</div>'
        : '<p class="editor-section-hint">用户还没有售后留言。</p>') +
      '<div class="admin-order-reply">' +
      '<textarea id="order-reply-input" rows="2" maxlength="500" placeholder="回复用户（会出现在订单详情的沟通记录里）…"></textarea>' +
      '<button type="button" class="btn btn-primary btn-sm" id="btn-order-reply">回复用户</button>' +
      '</div>' +
      '<div class="order-danger-actions">' +
      '<button type="button" class="btn btn-danger" id="btn-order-delete">删除该订单</button>' +
      '<span class="editor-section-hint">删除后用户「我的」页面不再显示这个订单</span>' +
      '</div>' +
      '</div></div>';

    /* 先处理作品封面；下面的模型照片在 grid 渲染完后再处理一次 */
    reframeOrderImages(body);

    body.querySelectorAll('[data-order-status]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-order-status');
        if (key === o.status) return;
        updateOrderStatus(o.id, key, btn);
      });
    });
    var priceSaveBtn = document.getElementById('btn-order-price-save');
    if (priceSaveBtn) {
      priceSaveBtn.addEventListener('click', function () {
        saveOrderPrice(o.id, priceSaveBtn);
      });
    }
    var replyBtn = document.getElementById('btn-order-reply');
    if (replyBtn) {
      replyBtn.addEventListener('click', function () {
        replyOrder(o.id, replyBtn);
      });
    }
    /* 提前加载音效，第一次点状态按钮不延迟 */
    getOrderStatusSound();

    var gotoAddrBtn = body.querySelector('[data-goto-addresses]');
    if (gotoAddrBtn) {
      gotoAddrBtn.addEventListener('click', function () {
        closeOrderDetail();
        switchPanel('addresses');
      });
    }

    var delOrderBtn = document.getElementById('btn-order-delete');
    if (delOrderBtn) {
      delOrderBtn.addEventListener('click', function () {
        deleteCustomOrder(o.id, w.title, delOrderBtn);
      });
    }

    var grid = document.getElementById('order-model-grid');
    if (!grid) return;
    if (!modelGroups.length) {
      grid.innerHTML = '<p class="editor-section-hint">该作品没有更多单件照片</p>';
      return;
    }

    /* 单件照片（原三维模型缩略图）按模型去重展示：同一个模型只出一张图；
       有服务端缩略图的直接贴图，没有缩略图的按模型串行生成一张静态预览图，
       既不限制条数，也不会同时占用多个 WebGL 上下文 */
    var thumbToken = ++orderThumbGenToken;
    var pending = [];
    var html = '';
    for (var i = 0; i < modelGroups.length; i++) {
      var ins = modelGroups[i];
      var m = modelMap[ins.modelId];
      var name = (m && m.name) || ins.modelId || '模型 ' + (i + 1);
      var thumb = m && m.thumbnail ? adminUploadUrl(m.thumbnail) : '';
      var cached = orderModelThumbCache[ins.modelId];
      var cell;
      if (thumb) {
        cell =
          '<img class="order-model-thumb" data-thumb-model="' +
          escapeHtml(ins.modelId) +
          '" src="' +
          escapeHtml(thumb) +
          '" alt="' +
          escapeHtml(name) +
          '" loading="lazy" decoding="async">';
      } else if (cached && cached.url) {
        cell =
          '<img class="order-model-thumb" src="' +
          escapeHtml(cached.url) +
          '" alt="' +
          escapeHtml(name) +
          '" loading="lazy" decoding="async">';
      } else if (m && m.glbUrl && !(cached && cached.error)) {
        cell =
          '<div class="order-model-empty" data-thumb-for="' +
          escapeHtml(ins.modelId) +
          '">预览生成中…</div>';
        if (pending.indexOf(ins.modelId) < 0) pending.push(ins.modelId);
      } else {
        /* 模型还在但没有可用的模型文件（glbUrl 为空），给个中性提示，不再提「模型已删除」 */
        cell = '<div class="order-model-empty">' + (m && m.glbUrl ? '预览加载失败' : '暂无预览') + '</div>';
      }
      html +=
        '<div class="order-model-item">' +
        cell +
        '<p class="order-model-name" title="' +
        escapeHtml(name) +
        '">' +
        '<span class="order-model-name-text">' +
        escapeHtml(name) +
        '</span>' +
        (ins.count > 1
          ? '<span class="order-model-repeat" aria-label="共 ' + ins.count + ' 个">×' + ins.count + '</span>'
          : '') +
        '</p></div>';
    }
    grid.innerHTML = html;
    reframeOrderImages(body);

    /* 缩略图缺失/被删/坏图时：能拿到 GLB 就退回浏览器生成；模型已被删除则整项不展示 */
    function fallbackThumb(img) {
      var modelId = img.getAttribute('data-thumb-model');
      var m = modelId ? modelMap[modelId] : null;
      var cached = modelId ? orderModelThumbCache[modelId] : null;
      if (!m) {
        var item = img.closest ? img.closest('.order-model-item') : null;
        if (item && item.parentNode) item.parentNode.removeChild(item);
        return;
      }
      if (!m.glbUrl || (cached && cached.error)) {
        var box = document.createElement('div');
        box.className = 'order-model-empty';
        box.textContent = '预览加载失败';
        img.replaceWith(box);
        return;
      }
      var ph = document.createElement('div');
      ph.className = 'order-model-empty';
      ph.setAttribute('data-thumb-for', modelId);
      ph.textContent = '预览生成中…';
      img.replaceWith(ph);
      enqueueOrderModelThumb(modelId, adminUploadUrl(m.glbUrl), thumbToken);
    }

    grid.querySelectorAll('img.order-model-thumb').forEach(function (img) {
      img.addEventListener('error', function () {
        fallbackThumb(img);
      });
      img.addEventListener('load', function () {
        if (img.naturalWidth > 0 && img.naturalWidth < 8) fallbackThumb(img);
      });
      if (img.complete && img.naturalWidth > 0 && img.naturalWidth < 8) fallbackThumb(img);
    });

    pending.forEach(function (modelId) {
      var m = modelMap[modelId];
      if (!m || !m.glbUrl) return;
      enqueueOrderModelThumb(modelId, adminUploadUrl(m.glbUrl), thumbToken);
    });
  }

  /** 报价：写进订单后用户端出现金额和「合适 / 不合适」，清空则回到等待定价 */
  function saveOrderPrice(id, btn) {
    var input = document.getElementById('order-price-input');
    var raw = input ? input.value.trim() : '';
    var yuan = raw === '' ? 0 : Number(raw);
    if (!isFinite(yuan) || yuan < 0) {
      alert('请输入正确的价格（元）');
      if (input) input.focus();
      return;
    }
    if (!yuan && !confirm('清空报价？用户端会重新显示「等待该手艺人定价」。')) return;
    if (btn) btn.disabled = true;
    return api('/api/admin/custom-orders/' + encodeURIComponent(id) + '/price', {
      method: 'PATCH',
      body: { price: yuan }
    })
      .then(function () {
        if (btn) btn.disabled = false;
        openOrderDetail(id);
        loadOrders();
      })
      .catch(function (err) {
        if (btn) btn.disabled = false;
        alert(err.message || '报价失败');
      });
  }

  /** 回复用户追加的需求：写进订单沟通记录，用户在订单详情里能看到 */
  function replyOrder(id, btn) {
    var input = document.getElementById('order-reply-input');
    var text = input ? input.value.trim() : '';
    if (!text) {
      alert('写点回复再提交');
      if (input) input.focus();
      return;
    }
    if (btn) btn.disabled = true;
    return api('/api/admin/custom-orders/' + encodeURIComponent(id) + '/messages', {
      method: 'POST',
      body: { content: text }
    })
      .then(function () {
        if (btn) btn.disabled = false;
        openOrderDetail(id);
        loadOrders();
      })
      .catch(function (err) {
        if (btn) btn.disabled = false;
        alert(err.message || '回复失败');
      });
  }

  function updateOrderStatus(id, status, btn) {
    if (btn) btn.disabled = true;
    playOrderStatusSound();
    return api('/api/admin/custom-orders/' + encodeURIComponent(id), {
      method: 'PATCH',
      body: { status: status }
    })
      .then(function () {
        if (btn) btn.disabled = false;
        openOrderDetail(id);
        loadOrders();
      })
      .catch(function (err) {
        stopOrderStatusSound();
        if (btn) btn.disabled = false;
        alert(err.message || '状态更新失败');
      });
  }

  /** 删除订单：后端硬删除，用户「我的」页面的定制订单随之消失 */
  function deleteCustomOrder(id, title, btn) {
    if (
      !confirm(
        '确定删除订单「' +
          (title || id) +
          '」？\n删除后该用户的「我的」页面不再显示这个订单，且不可恢复。'
      )
    ) {
      return;
    }
    if (btn) btn.disabled = true;
    api('/api/admin/custom-orders/' + encodeURIComponent(id), { method: 'DELETE' })
      .then(function () {
        var modal = document.getElementById('order-detail-modal');
        if (modal && !modal.hidden) closeOrderDetail();
        return loadOrders();
      })
      .catch(function (err) {
        if (btn) btn.disabled = false;
        alert(err.message || '删除失败');
      });
  }

  function loadComments() {
    return api('/api/admin/comments?limit=50').then(function (res) {
      var wrap = document.getElementById('comments-list');
      var list = res.data.list;
      if (!list.length) {
        wrap.innerHTML = '<p class="empty-hint">暂无留言</p>';
        return;
      }
      wrap.innerHTML =
        '<table class="data-table"><thead><tr><th>作品</th><th>用户</th><th>内容</th><th>时间</th><th></th></tr></thead><tbody>' +
        list
          .map(function (c) {
            return (
              '<tr><td>' +
              escapeHtml(c.workTitle) +
              '</td><td>' +
              escapeHtml(c.userName) +
              '<br><small>' +
              escapeHtml(c.username) +
              '</small></td><td>' +
              escapeHtml(c.text) +
              '</td><td>' +
              escapeHtml(c.createdAt) +
              '</td><td><button type="button" class="btn btn-danger" data-del-comment="' +
              c.id +
              '">删除</button></td></tr>'
            );
          })
          .join('') +
        '</tbody></table>';

      wrap.querySelectorAll('[data-del-comment]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          api('/api/admin/comments/' + btn.getAttribute('data-del-comment'), { method: 'DELETE' }).then(
            loadComments
          );
        });
      });
    });
  }

  var ABOUT_PRINT_SLOTS = 5;

  function renderAboutPrintSlots(works) {
    var list = document.getElementById('about-print-list');
    if (!list) return;
    works = works || [];
    list.innerHTML = '';
    for (var i = 0; i < ABOUT_PRINT_SLOTS; i++) {
      var item = works[i] || {};
      var row = document.createElement('div');
      row.className = 'about-print-editor-item';
      row.setAttribute('data-slot', String(i));
      row.innerHTML =
        '<div class="portfolio-editor-head"><strong>作品 ' +
        (i + 1) +
        '</strong></div>' +
        '<label><span>名称</span><input type="text" class="about-print-title" value="' +
        escapeHtml(item.title || '') +
        '"></label>' +
        '<label><span>说明</span><textarea class="about-print-desc" rows="2">' +
        escapeHtml(item.desc || '') +
        '</textarea></label>' +
        '<label><span>作品图片</span><input type="file" class="about-print-file" accept="image/*"></label>' +
        '<input type="hidden" class="about-print-image-keep" value="' +
        escapeHtml(item.image || '') +
        '">';
      list.appendChild(row);
      var preview = document.createElement('div');
      preview.className = 'portfolio-preview about-print-preview';
      if (item.image) {
        preview.innerHTML = '<img src="' + escapeHtml(item.image) + '" alt="">';
      }
      row.appendChild(preview);
      var fileInput = row.querySelector('.about-print-file');
      fileInput.addEventListener('change', function () {
        var f = this.files && this.files[0];
        var prev = this.closest('.about-print-editor-item').querySelector('.about-print-preview');
        if (!f || !prev) return;
        prev.innerHTML = '<img src="' + URL.createObjectURL(f) + '" alt="">';
      });
    }
  }

  function loadAbout() {
    return api('/api/admin/about').then(function (res) {
      var d = res.data || {};
      document.getElementById('about-hero-title').value = d.heroTitle || '';
      document.getElementById('about-hero-subtitle').value = d.heroSubtitle || '';
      document.getElementById('about-intro-title').value = d.introTitle || '';
      document.getElementById('about-intro-text').value = d.introText || '';
      document.getElementById('about-values').value = (d.values || []).join('，');
      document.getElementById('about-print-title').value = d.printSectionTitle || '';
      document.getElementById('about-print-desc').value = d.printSectionDesc || '';
      document.getElementById('about-join-title').value = d.joinTitle || '';
      document.getElementById('about-join-text').value = d.joinText || '';
      document.getElementById('about-intro-image-keep').value = d.introImage || '';
      showImagePreview(document.getElementById('about-intro-preview'), d.introImage || '');
      var c = d.contact || {};
      document.getElementById('about-contact-note').value = c.note || '';
      document.getElementById('about-contact-email').value = c.email || '';
      document.getElementById('about-contact-wechat').value = c.wechat || '';
      document.getElementById('about-contact-address').value = c.address || '';
      document.getElementById('about-contact-hours').value = c.hours || '';
      renderAboutPrintSlots(d.printWorks || []);
    });
  }

  function saveAboutForm(e) {
    if (e) e.preventDefault();
    var errEl = document.getElementById('about-form-error');
    errEl.hidden = true;
    var fd = new FormData();
    fd.append('heroTitle', document.getElementById('about-hero-title').value);
    fd.append('heroSubtitle', document.getElementById('about-hero-subtitle').value);
    fd.append('introTitle', document.getElementById('about-intro-title').value);
    fd.append('introText', document.getElementById('about-intro-text').value);
    fd.append('values', document.getElementById('about-values').value);
    fd.append('printSectionTitle', document.getElementById('about-print-title').value);
    fd.append('printSectionDesc', document.getElementById('about-print-desc').value);
    fd.append('joinTitle', document.getElementById('about-join-title').value);
    fd.append('joinText', document.getElementById('about-join-text').value);
    fd.append('introImageKeep', document.getElementById('about-intro-image-keep').value);
    fd.append(
      'contact',
      JSON.stringify({
        note: document.getElementById('about-contact-note').value,
        email: document.getElementById('about-contact-email').value,
        wechat: document.getElementById('about-contact-wechat').value,
        address: document.getElementById('about-contact-address').value,
        hours: document.getElementById('about-contact-hours').value
      })
    );

    var introFile = document.getElementById('about-intro-image').files[0];
    if (introFile) fd.append('introImage', introFile);

    var printPayload = [];
    document.querySelectorAll('#about-print-list .about-print-editor-item').forEach(function (row) {
      var titleEl = row.querySelector('.about-print-title');
      var descEl = row.querySelector('.about-print-desc');
      var keepEl = row.querySelector('.about-print-image-keep');
      var fileInput = row.querySelector('.about-print-file');
      var hasFile = !!(fileInput && fileInput.files && fileInput.files[0]);
      printPayload.push({
        title: titleEl ? titleEl.value : '',
        desc: descEl ? descEl.value : '',
        image: keepEl ? keepEl.value : '',
        hasNewFile: hasFile
      });
      if (hasFile) fd.append('printWorkImages', fileInput.files[0]);
    });
    fd.append('printWorks', JSON.stringify(printPayload));

    api('/api/admin/about', { method: 'PUT', body: fd })
      .then(function () {
        alert('关于我们已保存');
        loadAbout();
      })
      .catch(function (err) {
        errEl.textContent = err.message || '保存失败';
        errEl.hidden = false;
      });
  }

  var panelLoaders = {
    dashboard: loadDashboard,
    news: loadNews,
    users: function () {
      return loadUsers('');
    },
    artisans: loadArtisans,
    about: loadAbout,
    models: loadStudioLibraryAdmin,
    humans: loadDigitalHumans,
    comments: loadComments,
    prints: loadPrints,
    orders: loadOrders,
    addresses: loadAddresses
  };

  var panelTitles = {
    dashboard: '数据看板',
    news: '新闻资讯',
    users: '注册用户',
    artisans: '合作艺人',
    about: '关于我们',
    models: '模型管理',
    humans: '数字人管理',
    comments: '作品留言',
    prints: '打印申请',
    orders: '订单管理',
    addresses: '地址审核'
  };

  function switchPanel(name) {
    document.querySelectorAll('.nav-item').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.getAttribute('data-panel') === name);
    });
    document.querySelectorAll('.panel').forEach(function (p) {
      p.classList.toggle('is-active', p.id === 'panel-' + name);
    });
    panelTitle.textContent = panelTitles[name] || name;
    if (name === 'news') newsPage = 1;
    if (panelLoaders[name]) panelLoaders[name]();
  }

  loginForm.addEventListener('submit', function (e) {
    e.preventDefault();
    loginError.hidden = true;
    var base = saveApiBaseFromInput();
    var fd = new FormData(loginForm);
    if (btnLoginSubmit) {
      btnLoginSubmit.disabled = true;
      btnLoginSubmit.textContent = '登录中…';
    }
    fetch(base + '/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: fd.get('username'),
        password: fd.get('password')
      })
    })
      .then(function (r) {
        return r.text().then(function (text) {
          var data;
          try {
            data = text ? JSON.parse(text) : {};
          } catch (e2) {
            throw new Error('服务器返回异常，请确认访问的是 Node 后台地址（带 :3000 端口）');
          }
          if (!r.ok) throw new Error(data.message || '登录失败');
          return data;
        });
      })
      .then(function (data) {
        setToken(data.token);
        adminUserEl.textContent = data.username;
        showApp();
        switchPanel('dashboard');
      })
      .catch(function (err) {
        loginError.textContent = friendlyFetchError(err);
        loginError.hidden = false;
      })
      .finally(function () {
        if (btnLoginSubmit) {
          btnLoginSubmit.disabled = false;
          btnLoginSubmit.textContent = '登录';
        }
      });
  });

  if (apiBaseInput) {
    apiBaseInput.addEventListener('change', function () {
      saveApiBaseFromInput();
      pingApi();
    });
  }

  warnIfFileProtocol();
  pingApi();

  document.getElementById('btn-logout').addEventListener('click', function () {
    setToken('');
    showLogin();
  });

  document.querySelectorAll('.nav-item').forEach(function (btn) {
    btn.addEventListener('click', function () {
      switchPanel(btn.getAttribute('data-panel'));
    });
  });

  document.getElementById('btn-news-new').addEventListener('click', function () {
    openNewsForm('');
  });
  document.getElementById('news-cancel').addEventListener('click', function () {
    document.getElementById('news-form').hidden = true;
    destroyNewsEditor();
  });
  document.getElementById('news-editor-tab-write').addEventListener('click', function () {
    switchNewsEditorTab('write');
  });
  document.getElementById('news-editor-tab-preview').addEventListener('click', function () {
    switchNewsEditorTab('preview');
  });
  document.getElementById('news-insert-paragraph').addEventListener('click', insertNewsNewParagraph);
  document.getElementById('news-insert-linebreak').addEventListener('click', insertNewsSoftBreak);
  document.querySelectorAll('.news-align-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      applyNewsTextAlign(btn.getAttribute('data-align'));
    });
  });
  document.getElementById('news-insert-images').addEventListener('click', function () {
    document.getElementById('news-content-images').click();
  });
  document.getElementById('news-content-images').addEventListener('change', function () {
    var input = this;
    var files = input.files;
    if (!files || !files.length) return;
    insertNewsContentImages(files).finally(function () {
      input.value = '';
    });
  });
  document.getElementById('news-image').addEventListener('change', function () {
    var file = this.files && this.files[0];
    var preview = document.getElementById('news-cover-preview');
    if (!file) {
      showImagePreview(preview, '');
      return;
    }
    showImagePreview(preview, URL.createObjectURL(file));
  });
  document.getElementById('news-save-btn').addEventListener('click', saveNewsForm);
  document.getElementById('news-form').addEventListener('submit', function (e) {
    e.preventDefault();
  });
  document.querySelectorAll('.news-img-width').forEach(function (btn) {
    btn.addEventListener('click', function () {
      applySelectedImageWidth(btn.getAttribute('data-width'));
    });
  });

  document.getElementById('about-form').addEventListener('submit', saveAboutForm);
  document.getElementById('about-intro-image').addEventListener('change', function () {
    var file = this.files && this.files[0];
    if (file) {
      showImagePreview(document.getElementById('about-intro-preview'), URL.createObjectURL(file));
    }
  });

  document.getElementById('btn-category-new').addEventListener('click', function () {
    openCategoryForm('');
  });
  document.getElementById('category-cancel').addEventListener('click', function () {
    document.getElementById('category-form').hidden = true;
  });
  document.getElementById('category-form').addEventListener('submit', saveCategoryForm);
  document.getElementById('btn-model-new').addEventListener('click', function () {
    if (!cachedCategories.length) {
      alert('请先新增至少一个分类，再上传模型');
      openCategoryForm('');
      return;
    }
    openModelForm('');
  });
  document.getElementById('model-cancel').addEventListener('click', function () {
    document.getElementById('model-form').hidden = true;
  });
  document.getElementById('model-form').addEventListener('submit', saveModelForm);
  document.getElementById('model-glb').addEventListener('change', function () {
    var file = this.files && this.files[0];
    if (!file) return;
    generateAutoThumbnailFromGlbFile(file);
  });

  onEl('btn-human-new', 'click', function () {
    openHumanForm('');
  });
  onEl('human-cancel', 'click', closeHumanForm);
  onEl('human-preview-btn', 'click', previewCurrentHuman);
  onEl('human-preview-close', 'click', closeHumanPreview);
  onEl('order-detail-close', 'click', closeOrderDetail);
  var humanFormEl = document.getElementById('human-form');
  if (humanFormEl) humanFormEl.addEventListener('submit', saveHumanForm);
  onEl('human-glb', 'change', function () {
    var file = this.files && this.files[0];
    if (!file) return;
    setHumanGlbStatus(
      '已选择：' + file.name + '（' + Math.round((file.size / 1024 / 1024) * 10) / 10 + ' MB）'
    );
    generateHumanThumbnail(file);
  });
  onEl('human-bg-image', 'change', function () {
    var file = this.files && this.files[0];
    if (!file) return;
    showImagePreview(
      document.getElementById('human-bg-preview'),
      rememberObjectUrl(URL.createObjectURL(file))
    );
    setHumanBgType('image');
  });
  onEl('human-bg-color', 'input', function () {
    var label = document.getElementById('human-bg-color-value');
    if (label) label.textContent = this.value || '#f3ebe0';
  });
  document.querySelectorAll('input[name="human-bg-type"]').forEach(function (el) {
    el.addEventListener('change', function () {
      setHumanBgType(this.value);
    });
  });
  var humanPreviewModal = document.getElementById('human-preview-modal');
  if (humanPreviewModal) {
    humanPreviewModal.addEventListener('click', function (e) {
      if (e.target === humanPreviewModal) closeHumanPreview();
    });
  }
  onEl('btn-prints-refresh', 'click', function () {
    loadPrints();
  });
  onEl('print-detail-close', 'click', closePrintDetail);
  onEl('btn-orders-refresh', 'click', function () {
    loadOrders();
  });
  onEl('btn-addresses-refresh', 'click', function () {
    loadAddresses();
    refreshAddressBadge();
  });
  onEl('order-detail-modal', 'click', function (e) {
    if (e.target === this) closeOrderDetail();
  });

  document.getElementById('btn-user-search').addEventListener('click', function () {
    loadUsers(document.getElementById('user-keyword').value.trim());
  });

  document.getElementById('btn-artisan-new').addEventListener('click', function () {
    openArtisanForm('');
  });
  onEl('btn-portfolio-add', 'click', function () {
    var list = document.getElementById('artisan-portfolio-list');
    if (!list) return;
    var idx = list.querySelectorAll('.portfolio-editor-item').length;
    list.appendChild(createPortfolioRow({}, idx));
  });
  onEl('artisan-image', 'change', function (e) {
    var file = e.target.files[0];
    if (file) {
      showImagePreview(document.getElementById('artisan-image-preview'), URL.createObjectURL(file));
      document.getElementById('artisan-image-keep').value = '';
    }
  });
  onEl('artisan-wechat-qr', 'change', function (e) {
    var file = e.target.files[0];
    if (file) {
      showImagePreview(document.getElementById('artisan-wechat-preview'), URL.createObjectURL(file));
      document.getElementById('artisan-wechat-qr-keep').value = '';
    }
  });
  onEl('artisan-cancel', 'click', function () {
    document.getElementById('artisan-form').hidden = true;
    showFormError('artisan-form-error', '');
  });
  document.getElementById('artisan-form').addEventListener('submit', function (e) {
    e.preventDefault();
    showFormError('artisan-form-error', '');
    var uploadErr = validateArtisanUploads();
    if (uploadErr) {
      showFormError('artisan-form-error', uploadErr);
      return;
    }
    var id = fieldVal('artisan-edit-id');
    var btnSave = document.getElementById('artisan-submit-btn');
    var fd = new FormData();
    fd.append('name', fieldVal('artisan-name'));
    fd.append('title', fieldVal('artisan-title'));
    fd.append('bio', fieldVal('artisan-bio'));
    fd.append('tags', fieldVal('artisan-tags'));
    fd.append('sortOrder', fieldVal('artisan-sort'));
    fd.append('contactShopName', fieldVal('artisan-contact-shop'));
    fd.append('contactAddress', fieldVal('artisan-contact-address'));
    fd.append('contactHours', fieldVal('artisan-contact-hours'));
    fd.append('contactMain', fieldVal('artisan-contact-main'));
    fd.append('contactPhone', fieldVal('artisan-contact-phone'));
    fd.append('contactNote', fieldVal('artisan-contact-note'));
    fd.append('wechatId', fieldVal('artisan-wechat-id'));
    fd.append('wechatTip', fieldVal('artisan-wechat-tip'));
    fd.append('imageKeep', fieldVal('artisan-image-keep'));
    fd.append('wechatQrKeep', fieldVal('artisan-wechat-qr-keep'));
    collectPortfolioPayload(fd);
    var avatarEl = document.getElementById('artisan-image');
    if (avatarEl && avatarEl.files[0]) fd.append('image', avatarEl.files[0]);
    var wechatEl = document.getElementById('artisan-wechat-qr');
    if (wechatEl && wechatEl.files[0]) fd.append('wechatQr', wechatEl.files[0]);
    var path = id ? '/api/admin/artisans/' + id : '/api/admin/artisans';
    if (btnSave) {
      btnSave.disabled = true;
      btnSave.textContent = '上传并保存中…';
    }
    api(path, { method: 'POST', body: fd, timeout: 120000 })
      .then(function () {
        document.getElementById('artisan-form').hidden = true;
        loadArtisans();
      })
      .catch(function (err) {
        showFormError('artisan-form-error', err.message || '保存失败');
      })
      .finally(function () {
        if (btnSave) {
          btnSave.disabled = false;
          btnSave.textContent = '保存';
        }
      });
  });

  if (token()) {
    api('/api/admin/dashboard')
      .then(function () {
        showApp();
        adminUserEl.textContent = 'admin';
        switchPanel('dashboard');
      })
      .catch(function () {
        setToken('');
        showLogin();
      });
  } else {
    showLogin();
  }

  bootModelThumbModule().catch(function () {});
})();
