/**
 * 馒有花样 — 模块② 非遗传承人分布地图（六省 · 黄点即传承人）
 *
 * 地图本体克隆模块①的中国地图（#china-bun-map），保证两处省界完全一致；
 * 黄点坐标沿用同一套 900×780 坐标系，直接叠在省界之上。
 */
(function () {
  var SVG_NS = 'http://www.w3.org/2000/svg';

  var PROVINCES = {
    gansu: '甘肃',
    shaanxi: '陕西',
    shanxi: '山西',
    hebei: '河北',
    henan: '河南',
    shandong: '山东'
  };

  /* 每个黄点 = 一位传承人；x / y 为模块①地图坐标系内的点位
   *
   * 现在是空位状态：姓名 / 头衔 / 简介都等真实传承人资料，
   * 头像按 id 放进 images/inheritor/（见该目录 README.txt）。
   */
  var PEOPLE = [
    /* —— 山东（4 个点） —— */
    {
      id: 'shandong-1',
      area: '山东',
      province: 'shandong',
      x: 646.9,
      y: 369.2,
      name: '待补充传承人 1',
      title: '非遗传承人（姓名待补充）',
      bio: '【待补充】提供传承人姓名与头衔后，我来生成这段介绍文案。'
    },
    {
      id: 'shandong-2',
      area: '山东',
      province: 'shandong',
      x: 601.9,
      y: 379.2,
      name: '待补充传承人 2',
      title: '非遗传承人（姓名待补充）',
      bio: '【待补充】提供传承人姓名与头衔后，我来生成这段介绍文案。'
    },
    {
      id: 'shandong-3',
      area: '山东',
      province: 'shandong',
      x: 679.9,
      y: 352.2,
      name: '待补充传承人 3',
      title: '非遗传承人（姓名待补充）',
      bio: '【待补充】提供传承人姓名与头衔后，我来生成这段介绍文案。'
    },
    {
      id: 'shandong-4',
      area: '山东',
      province: 'shandong',
      x: 619.4,
      y: 349.7,
      name: '待补充传承人 4',
      title: '非遗传承人（姓名待补充）',
      bio: '【待补充】提供传承人姓名与头衔后，我来生成这段介绍文案。'
    },

    /* —— 其余五省（各 1 个点） —— */
    {
      id: 'gansu-1',
      area: '甘肃',
      province: 'gansu',
      x: 401.6,
      y: 332.7,
      name: '待补充传承人',
      title: '非遗传承人（姓名待补充）',
      bio: '【待补充】提供传承人姓名与头衔后，我来生成这段介绍文案。'
    },
    {
      id: 'shaanxi-1',
      area: '陕西',
      province: 'shaanxi',
      x: 514.1,
      y: 367.1,
      name: '待补充传承人',
      title: '非遗传承人（姓名待补充）',
      bio: '【待补充】提供传承人姓名与头衔后，我来生成这段介绍文案。'
    },
    {
      id: 'shanxi-1',
      area: '山西',
      province: 'shanxi',
      x: 554.6,
      y: 335.9,
      name: '待补充传承人',
      title: '非遗传承人（姓名待补充）',
      bio: '【待补充】提供传承人姓名与头衔后，我来生成这段介绍文案。'
    },
    {
      id: 'hebei-1',
      area: '河北',
      province: 'hebei',
      x: 616.5,
      y: 335.5,
      name: '待补充传承人',
      title: '非遗传承人（姓名待补充）',
      bio: '【待补充】提供传承人姓名与头衔后，我来生成这段介绍文案。'
    },
    {
      id: 'henan-1',
      area: '河南',
      province: 'henan',
      x: 568.4,
      y: 394.9,
      name: '待补充传承人',
      title: '非遗传承人（姓名待补充）',
      bio: '【待补充】提供传承人姓名与头衔后，我来生成这段介绍文案。'
    }
  ];

  var stage = document.getElementById('yantai-map-stage');
  var sourceMap = document.getElementById('china-bun-map');
  if (!stage || !sourceMap) return;

  var card = document.getElementById('yantai-inheritor-card');
  var cardEmpty = document.getElementById('yantai-card-empty');
  var cardDistrict = document.getElementById('yantai-card-district');
  var cardList = document.getElementById('yantai-inheritor-list');
  var guide = document.getElementById('yantai-guide');

  var AVATAR_PLACEHOLDER =
    '<span class="yantai-inheritor-avatar__icon" aria-hidden="true">' +
    '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
    '<circle cx="24" cy="18" r="8" fill="currentColor" opacity="0.2"/>' +
    '<path d="M10 42c0-7.7 6.3-14 14-14s14 6.3 14 14" fill="currentColor" opacity="0.2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' +
    '</svg></span>';

  var AVATAR_EXTS = ['jpg', 'jpeg', 'png', 'webp'];

  function escapeHtml(s) {
    if (!s) return '';
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* 头像候选路径：优先 inheritor-<id>.jpg，其次兼容旧的 inheritor-<id>-1.jpg */
  function avatarCandidates(person) {
    var list = [];
    if (person.avatar) list.push(person.avatar);
    AVATAR_EXTS.forEach(function (ext) {
      list.push('images/inheritor/inheritor-' + person.id + '.' + ext);
    });
    AVATAR_EXTS.forEach(function (ext) {
      list.push('images/inheritor/inheritor-' + person.id + '-1.' + ext);
    });
    return list;
  }

  /* ============ 地图本体：克隆模块①的中国地图 ============ */

  function cloneMap() {
    var svg = sourceMap.cloneNode(true);
    svg.removeAttribute('id');
    svg.setAttribute('id', 'yantai-map');
    svg.setAttribute('role', 'group');
    svg.setAttribute('aria-label', '六省非遗传承人分布地图');

    /* 模块①的选中态不带过来；黄点会抢走点击，省份不再单独高亮 */
    svg.querySelectorAll('.map-region').forEach(function (g) {
      g.classList.remove('is-active');
      g.removeAttribute('aria-pressed');
    });

    /* 「胶东」副标签与黄点会撞在一起，这里不重复显示 */
    svg.querySelectorAll('.region-sublabel').forEach(function (el) {
      if (el.parentNode) el.parentNode.removeChild(el);
    });

    /* 滤镜沿用模块①文档级的 #region-glow，避免同一页出现重复 id */
    var defs = svg.querySelector('defs');
    if (defs && defs.parentNode) defs.parentNode.removeChild(defs);

    stage.innerHTML = '';
    stage.appendChild(svg);
    fitStage(svg);
    return svg;
  }

  /* 按实际图形边界收紧 viewBox，与模块①的显示比例保持一致 */
  function fitStage(svg) {
    var layers = svg.querySelectorAll('.map-china-bg, .map-china-frame, .map-region');
    if (!layers.length) return;

    var minX = Infinity;
    var minY = Infinity;
    var maxX = -Infinity;
    var maxY = -Infinity;

    layers.forEach(function (el) {
      var b = el.getBBox();
      minX = Math.min(minX, b.x);
      minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.width);
      maxY = Math.max(maxY, b.y + b.height);
    });

    if (!isFinite(minX)) return;

    var pad = 8;
    var x = minX - pad;
    var y = minY - pad;
    var w = maxX - minX + pad * 2;
    var h = maxY - minY + pad * 2;

    svg.setAttribute('viewBox', x + ' ' + y + ' ' + w + ' ' + h);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');

    var ocean = svg.querySelector('.map-ocean');
    if (ocean) {
      ocean.setAttribute('x', x);
      ocean.setAttribute('y', y);
      ocean.setAttribute('width', w);
      ocean.setAttribute('height', h);
      ocean.setAttribute('rx', 18);
    }

    stage.style.aspectRatio = w + ' / ' + h;
  }

  /* ============ 黄点：一位传承人一个点 ============ */

  function buildDots(svg) {
    var html = PEOPLE.map(function (p) {
      var label = escapeHtml(p.area + ' ' + p.name);
      return (
        '<g class="inheritor-dot-group" data-person="' +
        escapeHtml(p.id) +
        '" role="button" tabindex="0" aria-label="' +
        label +
        '">' +
        '<title>' +
        escapeHtml(p.area + ' · ' + p.name) +
        '</title>' +
        '<circle class="inheritor-dot-halo" cx="' + p.x + '" cy="' + p.y + '" r="7.5"/>' +
        '<circle class="inheritor-dot-glow" cx="' + p.x + '" cy="' + p.y + '" r="5.8"/>' +
        '<circle class="inheritor-dot-ring" cx="' + p.x + '" cy="' + p.y + '" r="4.6"/>' +
        '<circle class="inheritor-dot" cx="' + p.x + '" cy="' + p.y + '" r="3.6"/>' +
        '</g>'
      );
    }).join('');

    var g = document.createElementNS(SVG_NS, 'g');
    g.setAttribute('class', 'inheritor-dots');
    g.innerHTML = html;
    svg.appendChild(g);
    return g;
  }

  /* ============ 右侧卡片 ============ */

  function bindAvatarFallbacks() {
    if (!cardList) return;
    cardList.querySelectorAll('.yantai-inheritor-avatar__img').forEach(function (img) {
      var wrap = img.parentElement;
      var person = findPerson(img.getAttribute('data-person') || '');
      if (!person) return;

      var list = avatarCandidates(person);
      var idx = 0;

      function showPlaceholder() {
        if (!wrap) return;
        wrap.classList.remove('is-awaiting-photo', 'has-photo');
        wrap.classList.add('no-photo');
      }

      function showPhoto() {
        if (!wrap) return;
        wrap.classList.remove('is-awaiting-photo', 'no-photo');
        wrap.classList.add('has-photo');
      }

      function tryNext() {
        idx += 1;
        if (idx >= list.length) {
          showPlaceholder();
          return;
        }
        img.src = list[idx];
      }

      img.onload = function () {
        if (img.naturalWidth > 0) showPhoto();
        else tryNext();
      };
      img.onerror = tryNext;

      if (img.complete) {
        if (img.naturalWidth > 0) showPhoto();
        else tryNext();
      }
    });
  }

  function renderInheritors(items) {
    if (!cardList) return;
    cardList.innerHTML = items
      .map(function (person) {
        var src = avatarCandidates(person)[0];
        return (
          '<div class="yantai-inheritor-item">' +
          '<div class="yantai-inheritor-avatar is-awaiting-photo">' +
          '<img class="yantai-inheritor-avatar__img" src="' +
          escapeHtml(src) +
          '" alt="' +
          escapeHtml((person.name || '传承人') + ' 头像') +
          '" width="52" height="52" decoding="async" data-person="' +
          escapeHtml(person.id) +
          '"/>' +
          AVATAR_PLACEHOLDER +
          '</div>' +
          '<div class="yantai-inheritor-body">' +
          '<h4 class="yantai-inheritor-name">' +
          escapeHtml(person.name) +
          '</h4>' +
          '<p class="yantai-inheritor-title">' +
          escapeHtml(person.title) +
          '</p>' +
          '<p class="yantai-inheritor-bio">' +
          escapeHtml(person.bio) +
          '</p>' +
          '</div></div>'
        );
      })
      .join('');

    bindAvatarFallbacks();
  }

  function showCard(areaText, items) {
    if (!card) return;
    if (cardDistrict) cardDistrict.textContent = areaText;
    renderInheritors(items);

    if (cardEmpty) cardEmpty.hidden = true;
    card.hidden = false;
    requestAnimationFrame(function () {
      card.classList.add('is-visible');
    });
    if (guide) guide.classList.add('is-dismissed');
  }

  /* ============ 交互 ============ */

  var map = cloneMap();
  if (!map) return;
  var dots = buildDots(map);

  function setActiveStates(provinceKey, personId) {
    map.querySelectorAll('.map-region').forEach(function (g) {
      var isOn = g.getAttribute('data-region') === provinceKey;
      g.classList.toggle('is-active', isOn);
      g.setAttribute('aria-pressed', isOn ? 'true' : 'false');
    });
    dots.querySelectorAll('.inheritor-dot-group').forEach(function (g) {
      var isOn = g.getAttribute('data-person') === personId;
      g.classList.toggle('is-active', isOn);
      g.setAttribute('aria-pressed', isOn ? 'true' : 'false');
    });
  }

  function findPerson(id) {
    for (var i = 0; i < PEOPLE.length; i++) {
      if (PEOPLE[i].id === id) return PEOPLE[i];
    }
    return null;
  }

  function activatePerson(id) {
    var person = findPerson(id);
    if (!person) return;
    setActiveStates(person.province, person.id);
    showCard(person.area, [person]);
  }

  function activateProvince(key) {
    var list = PEOPLE.filter(function (p) {
      return p.province === key;
    });
    if (!list.length) return;
    setActiveStates(key, null);
    showCard(PROVINCES[key] + ' · 共 ' + list.length + ' 位传承人', list);
  }

  function dotTarget(node) {
    while (node && node !== dots) {
      if (node.getAttribute && node.getAttribute('data-person')) return node;
      node = node.parentNode;
    }
    return null;
  }

  dots.addEventListener('click', function (e) {
    var el = dotTarget(e.target);
    if (!el) return;
    e.stopPropagation();
    activatePerson(el.getAttribute('data-person'));
  });

  dots.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var el = dotTarget(e.target);
    if (!el) return;
    e.preventDefault();
    activatePerson(el.getAttribute('data-person'));
  });

  map.querySelectorAll('.map-region').forEach(function (g) {
    var key = g.getAttribute('data-region');
    g.addEventListener('click', function () {
      activateProvince(key);
    });
    g.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        activateProvince(key);
      }
    });
  });

  /* 模块 Tab 高亮（滚动到对应区块时） */
  var tabs = document.querySelectorAll('.huayang-module-tab[href^="#"]');
  var sections = [];
  tabs.forEach(function (tab) {
    var id = tab.getAttribute('href').slice(1);
    var sec = document.getElementById(id);
    if (sec) sections.push({ tab: tab, el: sec });
  });

  function updateTabs() {
    var scrollY = window.scrollY + varNavOffset();
    var current = sections[0];
    sections.forEach(function (s) {
      if (s.el.offsetTop <= scrollY) current = s;
    });
    if (!current) return;
    tabs.forEach(function (t) {
      t.classList.toggle('is-active', t === current.tab);
    });
  }

  function varNavOffset() {
    return 120;
  }

  if (sections.length && tabs.length) {
    window.addEventListener('scroll', updateTabs, { passive: true });
    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        tabs.forEach(function (t) {
          t.classList.toggle('is-active', t === tab);
        });
      });
    });
  }
})();
