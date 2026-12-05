/**
 * 登录 / 注册 — 对接后台 POST /api/users/register、/api/users/login
 */
(function () {
  var loginForm = document.getElementById('login-form');
  var registerForm = document.getElementById('register-form');
  var authError = document.getElementById('auth-error');

  /* 「数字化体验 → 开始体验」带过来 return=studio，登录/注册来回切时别把这个参数丢掉，
     否则注册完会落到「我的」页面，还得再点一次「新增作品」才能进工作台 */
  function keepReturnParam() {
    var ret = ZJS.getQuery && ZJS.getQuery('return');
    if (!ret) return;
    document
      .querySelectorAll('a[href^="register.html"], a[href^="login.html"]')
      .forEach(function (a) {
        var href = a.getAttribute('href') || '';
        if (href.indexOf('return=') >= 0) return;
        a.setAttribute(
          'href',
          href + (href.indexOf('?') >= 0 ? '&' : '?') + 'return=' + encodeURIComponent(ret)
        );
      });
  }
  keepReturnParam();

  function showError(msg) {
    if (authError) {
      authError.textContent = msg || '';
      authError.hidden = !msg;
    } else if (msg) {
      alert(msg);
    }
  }

  function setSubmitting(form, loading) {
    var btn = form && form.querySelector('button[type="submit"]');
    if (!btn) return;
    btn.disabled = !!loading;
    btn.textContent = loading ? btn.getAttribute('data-loading') || '提交中…' : btn.getAttribute('data-label') || '提交';
  }

  function initSubmitBtn(form, label, loadingLabel) {
    var btn = form && form.querySelector('button[type="submit"]');
    if (!btn) return;
    btn.setAttribute('data-label', label);
    btn.setAttribute('data-loading', loadingLabel);
  }

  function normalizeUsername(raw) {
    return String(raw || '').trim().replace(/\s+/g, '');
  }

  function afterAuthSuccess(userId, isRegister) {
    var ret = ZJS.getQuery && ZJS.getQuery('return');
    if (ret === 'studio') {
      if (isRegister) alert('注册成功！即将进入 DIY 体验。');
      window.location.href = 'studio.html';
      return;
    }
    /* 「数字化体验 → 开始体验」的未登录用户：登录后回到该页并直接弹出创作需求框 */
    if (ret === 'start') {
      if (isRegister) alert('注册成功！先给作品起个名字吧。');
      window.location.href = 'digital.html?start=1';
      return;
    }
    if (isRegister) alert('注册成功！');
    window.location.href =
      'profile.html?id=' + encodeURIComponent(userId || 'me');
  }

  if (registerForm) {
    initSubmitBtn(registerForm, '注册', '注册中…');
    registerForm.addEventListener('submit', function (e) {
      e.preventDefault();
      showError('');
      if (!window.Api || !Api.registerUser) {
        showError('数据服务未加载，请刷新页面或检查 api-config.js');
        return;
      }
      var fd = new FormData(registerForm);
      var username = normalizeUsername(fd.get('username'));
      var password = fd.get('password');
      if (username.length < 2 || username.length > 20) {
        showError('用户名需为 2-20 个字符');
        return;
      }
      if (!password || String(password).length < 6) {
        showError('密码至少 6 位');
        return;
      }
      setSubmitting(registerForm, true);
      Api.registerUser({
        nickname: fd.get('nickname'),
        username: username,
        password: password
      })
        .then(function (res) {
          if (res.ok && res.userId) {
            sessionStorage.setItem('zhijiansu_user_id', res.userId);
            afterAuthSuccess(res.userId, true);
          } else {
            showError(res.message || '注册失败');
          }
        })
        .catch(function (err) {
          showError((err && err.message) || '注册失败');
        })
        .finally(function () {
          setSubmitting(registerForm, false);
        });
    });
  }

  if (loginForm) {
    initSubmitBtn(loginForm, '登录', '登录中…');
    loginForm.addEventListener('submit', function (e) {
      e.preventDefault();
      showError('');
      if (!window.Api || !Api.login) {
        showError('数据服务未加载，请刷新页面或检查 api-config.js');
        return;
      }
      var fd = new FormData(loginForm);
      var username = normalizeUsername(fd.get('username'));
      var password = fd.get('password');
      if (!username) {
        showError('请输入用户名');
        return;
      }
      if (!password) {
        showError('请输入密码');
        return;
      }
      setSubmitting(loginForm, true);
      Api.login(username, password)
        .then(function (res) {
          if (res.ok && res.userId) {
            sessionStorage.setItem('zhijiansu_user_id', res.userId);
            afterAuthSuccess(res.userId, false);
          } else {
            showError(res.message || '登录失败');
          }
        })
        .catch(function (err) {
          showError((err && err.message) || '登录失败');
        })
        .finally(function () {
          setSubmitting(loginForm, false);
        });
    });
  }
})();
