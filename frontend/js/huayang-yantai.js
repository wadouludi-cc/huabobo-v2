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

  /* 每个黄点 = 一位传承人；x / y 为模块①地图坐标系内的点位 */
  var PEOPLE = [
    /* —— 山东 · 烟台各县市区 —— */
    {
      id: 'zhifu',
      area: '芝罘区',
      province: 'shandong',
      x: 646.9,
      y: 369.2,
      name: '戚惠雯',
      title: '胶东花饽饽传承人',
      bio: '拥有鲁迅美术学院附中专业设计背景的她，从2016年开始，就清醒地认识到，要让这门古老手艺活起来，必须将现代审美注入这古老的「面团」。'
    },
    {
      id: 'fushan',
      area: '福山区',
      province: 'shandong',
      x: 601.9,
      y: 379.2,
      name: '赵亚琳',
      title: '福山面塑 · 区级非遗代表性传承人',
      bio: '女，1978年4月生，烟台市福山区回里镇东黄山人。现为区级非遗保护项目「福山面塑」代表性传承人，长期从事福山民间面塑技艺的传承与推广，作品多见于婚嫁、年节等礼俗场景，注重福字、寿桃等吉祥造型。'
    },
    {
      id: 'laishan',
      area: '莱山区',
      province: 'shandong',
      x: 679.9,
      y: 352.2,
      name: '石广芹',
      title: '胶东花饽饽习俗代表性传承人',
      bio: '莱山地区的胶东花饽饽习俗历史悠久，它源于劳动者深厚的生活土壤，是根据本地地域特色、节日和生活习俗从而形成的一种民间艺术，它以面为加工对象，以刀、剪、笔等工具进行创作，是民间托物寄情、祈福平安的生活艺术用品，体现了劳动人民基本的审美观念和精神品质。'
    },
    {
      id: 'muping',
      area: '牟平区',
      province: 'shandong',
      x: 619.4,
      y: 349.7,
      name: '【传承人姓名 · 待补充】',
      title: '胶东花饽饽非遗传承人',
      bio: '【简介待补充】牟平地处胶东半岛东侧，渔农礼俗并存，花饽饽在祭海、年节、喜庆宴席中应用广泛。'
    },
    {
      id: 'penglai',
      area: '蓬莱区',
      province: 'shandong',
      x: 625.9,
      y: 381.7,
      name: '【传承人姓名 · 待补充】',
      title: '胶东花饽饽非遗传承人',
      bio: '【简介待补充】蓬莱为历史文化名城，旅游与非遗展示结合，花饽饽常作为特色伴手礼与展演项目。'
    },
    {
      id: 'longkou',
      area: '龙口市',
      province: 'shandong',
      x: 660.9,
      y: 356.2,
      name: '张燕',
      title: '胶东黄县面塑 · 龙口市级非遗代表性传承人',
      bio: '张燕是龙口市级非物质文化遗产「胶东黄县面塑」代表性传承人，创立「燕子面塑」工坊十余年，致力于传统面塑的创新与教育传承。她曾任南山老年大学、明德中学、培基小学等校面塑指导老师，推动非遗进校园，并创作《盛世中华》《关公》（被山东工艺美术学院收藏）等代表作。近年活跃于冬奥主题创作（如2022年捏制「冰墩墩」）、花饽饽文化推广及面塑公益教学，持续推动黄县面塑从民俗食品向工艺美术转型。'
    },
    {
      id: 'laizhou',
      area: '莱州市',
      province: 'shandong',
      x: 604.9,
      y: 361.2,
      name: '孟昭泰',
      title: '胶东花饽饽习俗（莱州面塑）省级非遗传承人',
      bio: '1954年4月28日出生于山东莱州，山东省省级乡村工匠名师，「胶东花饽饽习俗」（莱州面塑）省级非遗项目传承人，技艺门类为食品制作，2019年度乡村文化和旅游能人。他开设了山东省首个以面塑为主题的博物馆「昭泰面塑艺术博物馆」。'
    },
    {
      id: 'zhaoyuan',
      area: '招远市',
      province: 'shandong',
      x: 635.9,
      y: 343.2,
      name: '王燕',
      title: '招远面塑技艺传承人',
      bio: '传承人王燕一直以「传承非遗文化，弘扬指尖艺术」为己任，在继承祖辈江米人技艺的基础上，突破传统竹签技艺，融合绘画和雕塑手法，创新研制了招远面塑技艺。为了让珍贵的手工艺更好地传承和发扬，王燕成立了面塑工作室，并走进中小学课堂，成立学生社团和兴趣小组。至今，广大学员、学生是招远面塑技艺的主要传承群体，分布在全国各地。'
    },
    {
      id: 'qixia',
      area: '栖霞市',
      province: 'shandong',
      x: 629.9,
      y: 364.2,
      name: '贾雨萍',
      title: '胶东花饽饽习俗传承人',
      bio: '作为胶东花饽饽习俗的传承人，贾雨萍从小时候起就对花饽饽产生浓厚的兴趣，缘起便是小时候过年时看奶奶、妈妈做花饽饽，蒸出来的花饽饽不仅漂亮精致，又十分美味、实用，这对当地人来说，就是年的味道。长大后，贾雨萍对花饽饽的学习热情并未减退，反而愈加向往。一次偶然的机会，从没正式做过花饽饽的贾雨萍接到了第一笔新婚花饽饽订单，她回忆以往见过的饽饽样式，潜心研究，做出一对「龙凤呈祥」花饽饽，生动美观，由此开始了花饽饽制作的生涯路。'
    },
    {
      id: 'laiyang',
      area: '莱阳市',
      province: 'shandong',
      x: 616.4,
      y: 370.2,
      name: '【传承人姓名 · 待补充】',
      title: '胶东花饽饽非遗传承人',
      bio: '【简介待补充】莱阳梨乡，传承人注重果蔬、花鸟等乡土题材，作品色彩明快、寓意吉祥。'
    },
    {
      id: 'haiyang',
      area: '海阳市',
      province: 'shandong',
      x: 639.4,
      y: 380.7,
      name: '【传承人姓名 · 待补充】',
      title: '胶东花饽饽非遗传承人',
      bio: '【简介待补充】海阳大秧歌之乡，民俗活动频繁，花饽饽在秧歌庙会、滨海旅游推介中频频亮相。'
    },

    /* —— 其余五省 —— */
    {
      id: 'gansu',
      area: '甘肃',
      province: 'gansu',
      x: 401.6,
      y: 332.7,
      name: '【传承人姓名 · 待补充】',
      title: '甘肃花饽饽非遗传承人',
      bio: '【简介待补充】甘肃地处丝路要道，面食文化深厚，花饽饽与节庆礼仪相伴相生，待补充当地传承人介绍。'
    },
    {
      id: 'shaanxi',
      area: '陕西',
      province: 'shaanxi',
      x: 514.1,
      y: 367.1,
      name: '【传承人姓名 · 待补充】',
      title: '关中礼馍非遗传承人',
      bio: '【简介待补充】关中平原素有「面食王国」之称，礼馍、花馍在婚丧嫁娶与岁时节令中承担重要礼仪功能，待补充当地传承人介绍。'
    },
    {
      id: 'shanxi',
      area: '山西',
      province: 'shanxi',
      x: 554.6,
      y: 335.9,
      name: '【传承人姓名 · 待补充】',
      title: '晋面花馍非遗传承人',
      bio: '【简介待补充】晋地民间面塑历史悠久，花馍与庙会、婚嫁、祝寿等场景结合，待补充当地传承人介绍。'
    },
    {
      id: 'hebei',
      area: '河北',
      province: 'hebei',
      x: 616.5,
      y: 335.5,
      name: '【传承人姓名 · 待补充】',
      title: '燕赵花馍非遗传承人',
      bio: '【简介待补充】燕赵大地民俗浓厚，花饽饽与春节、元宵、婚庆等习俗交织，待补充当地传承人介绍。'
    },
    {
      id: 'henan',
      area: '河南',
      province: 'henan',
      x: 568.4,
      y: 394.9,
      name: '【传承人姓名 · 待补充】',
      title: '中原面花非遗传承人',
      bio: '【简介待补充】中原地区为华夏文明发祥地，面塑与礼仪文化同源，待补充当地传承人介绍。'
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

  function defaultAvatarPath(id, ext) {
    return 'images/inheritor/inheritor-' + id + '-1.' + (ext || AVATAR_EXTS[0]);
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
      var personId = img.getAttribute('data-person') || '';
      var extTry = 0;
      var customSrc = img.getAttribute('src');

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

      function tryNextExtension() {
        if (customSrc && customSrc.indexOf('inheritor-' + personId) === -1) {
          showPlaceholder();
          return;
        }
        extTry += 1;
        if (extTry >= AVATAR_EXTS.length) {
          showPlaceholder();
          return;
        }
        img.src = defaultAvatarPath(personId, AVATAR_EXTS[extTry]);
      }

      img.onload = function () {
        if (img.naturalWidth > 0) showPhoto();
        else tryNextExtension();
      };
      img.onerror = tryNextExtension;

      if (img.complete) {
        if (img.naturalWidth > 0) showPhoto();
        else tryNextExtension();
      }
    });
  }

  function renderInheritors(items) {
    if (!cardList) return;
    cardList.innerHTML = items
      .map(function (person) {
        var src = person.avatar || defaultAvatarPath(person.id);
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
