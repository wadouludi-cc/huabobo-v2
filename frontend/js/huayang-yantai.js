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
      area: '山东 · 日照',
      province: 'shandong',
      x: 646.9,
      y: 369.2,
      name: '李萍',
      title: '省级非遗「胶东花饽饽习俗」代表性传承人',
      avatarPos: '28% 26%',
      avatarZoom: 1.9,
      bio: '日照人，从业近十年，把花馍从案板做到了短视频——十几万粉丝里还有海外朋友下单。上色全靠火龙果、菠菜、南瓜蒸出的天然果蔬汁；造型上敢玩，醒狮、花束、糖葫芦都做过，蛇年把「醒灵蛇」和「醒狮」揉在一起，哪吒火了就捏个哪吒花馍。第二届山东省花饽饽（花馍）制作技艺大赛上，她凭《仓廪盈五谷 花馍绘振兴》拿下个人一等奖，《五谷丰登》《龙凤呈祥》《南极仙翁》也获省赛优秀作品奖，还上过日照市春晚。如今她常开公益课，把面团递到社区和孩子手里。'
    },
    {
      id: 'shandong-2',
      area: '山东 · 菏泽牡丹区',
      province: 'shandong',
      x: 601.9,
      y: 379.2,
      name: '王美荣',
      title: '区级非遗「曹州花馍」第四代传承人',
      avatarPos: '68% 32%',
      bio: '菏泽牡丹区皇镇张屯人，家里的花馍手艺传到她这儿是第四代，十几岁就能独自撑起案板，一捏三十多年。菏泽是牡丹之乡，她把牡丹揉进面团：花瓣一片片单独捏、单独卷，再拼起来，一朵要半个多小时，一个花馍蛋糕得花三四个小时。她还给老配方「减负」——菠菜汁、南瓜泥、红曲米粉上色，全麦、黑麦、玉米粉入面，馅料换成紫薯、核桃、低糖豆沙。如今她的花馍卖到外省市甚至国外，也常带着面团进校园。'
    },
    {
      id: 'shandong-3',
      area: '山东',
      province: 'shandong',
      x: 619.4,
      y: 349.7,
      name: '待补充传承人',
      title: '非遗传承人（姓名待补充）',
      bio: '【待补充】提供传承人姓名与头衔后，我来生成这段介绍文案。'
    },
    {
      id: 'shandong-4',
      area: '山东 · 栖霞',
      province: 'shandong',
      x: 679.9,
      y: 352.2,
      name: '贾雨萍',
      title: '省级非遗「胶东花饽饽习俗」代表性传承人',
      avatarPos: '43% 20%',
      avatarZoom: 1.6,
      bio: '1977 年生，栖霞人，五六岁起跟着奶奶、母亲捏饽饽，结婚饽饽、祝寿饽饽、周岁饽饽、上梁饽饽样样拿手。2019 年被命名为省级非遗「胶东花饽饽习俗」代表性传承人；2016 年注册「巧妹儿」食品坊，后来成了烟台市非遗传习基地和非遗工坊，作品十几个系列、上百个种类，被山东省文化馆、山东工艺美术学院等收藏。她常年在中小学讲课、免费带徒，徒弟遍布各地——「把更好的手艺更好地传下去」。'
    },

    /* —— 其余五省（各 1 个点） —— */
    {
      id: 'gansu-1',
      area: '甘肃 · 临泽',
      province: 'gansu',
      x: 401.6,
      y: 332.7,
      name: '陈会平',
      avatarPos: '30% 26%',
      avatarZoom: 1.7,
      title: '省级非遗「临泽面塑」代表性传承人',
      bio: '1988 年在徐州街头第一次见到面塑，从此白天务农、夜里灯下苦练，捏坏的面团不知堆了多少。如今是副高级面塑艺术师、省级非遗「临泽面塑」代表性传承人，也是甘肃省「乡村工匠」，人物、动物、花卉、卡通四大类七十多个品种信手拈来。为了让作品不易开裂，他反复试验出添料与铁丝塑形的法子；2010 年起又把课开进校园和社区——「一个人的力量有限，只有孩子们爱上它，面塑才算真正活下去」。'
    },
    {
      id: 'shaanxi-1',
      area: '陕西 · 澄城',
      province: 'shaanxi',
      x: 514.1,
      y: 367.1,
      name: '申红云',
      avatarPos: '76% 18%',
      title: '省级非遗「澄城面花」代表性传承人',
      bio: '澄城县尧头镇人，跟着祖辈学做花馍，一捏就是四十多年。她和丈夫惠相楼把家里的手艺做成「红云花馍」非遗工坊，四千平方米的传习基地每年接待研学和游客近万人次，作品远销十三个国家和地区。原创面花《吉祥鸡》不用模具，全凭一双手、一把剪刀搓捻剪叠、点色而成，入选了义务教育六年级美术教材——用她的话说，是「从农家案板走到了课本里」。'
    },
    {
      id: 'shanxi-1',
      area: '山西 · 闻喜',
      province: 'shanxi',
      x: 554.6,
      y: 335.9,
      name: '董巧兰',
      avatarPos: '50% 16%',
      title: '国家级非遗「面花（闻喜花馍）」代表性传承人',
      bio: '1954 年生，山西闻喜人，第五批国家级非遗「面花（闻喜花馍）」代表性传承人。自幼随祖母、母亲学捏花馍，龙凤糕、麒麟送子、三羊开泰这些老纹样不用图稿也能成形，村里婚嫁、乔迁、上梁的礼馍多出自她手。如今她的重心是「传帮带」：一年带四十多名徒弟，其中多是大学生，每周还到小学上课，也曾在一堂面向十三个国家的实景课上，把一团白面捏成花。'
    },
    {
      id: 'hebei-1',
      area: '河北 · 雄安容城',
      province: 'hebei',
      x: 616.5,
      y: 335.5,
      name: '侯京政',
      avatarPos: '50% 30%',
      avatarZoom: 1.5,
      title: '雄安新区非遗「王家营村花饽饽制作技艺」代表性传承人',
      bio: '雄安新区容城县晾马台镇张庄村人。小时候跟着家里老人学做花饽饽，一捏二十多年：鸡蛋、牛奶和面，颜色全靠南瓜、菠菜、甜菜根、仙人掌果粉调出来，一点色素不加。他给老手艺装上雄安元素——白洋淀的「鸟中大熊猫」青头潜鸭被捏成三厘米的小面塑，荷花、地标、卡通 IP「小雄小安」也陆续揉进面团。一进腊月每天订单上百个，礼盒发往北京、天津、山东、湖北。'
    },
    {
      id: 'henan-1',
      area: '河南 · 新乡',
      province: 'henan',
      x: 568.4,
      y: 394.9,
      name: '刘玉伟',
      avatarPos: '78% 34%',
      title: '河南省非遗「面塑」代表性传承人',
      bio: '1983 年生，16 岁在新乡第一次见到面塑，从此用面团捏世间百态。先后拜民俗学家倪宝诚、北京汤派面塑第五代传人李学珍为师，把北方的粗犷大气与中原的细腻灵动揉成自己的风格；独创「面韵」套色技法，改良配方让面塑能长久留存。《马报平安》入选中国美术馆马年生肖主题展并被永久收藏。他走进百所学校、收徒十二人，还靠短视频让百万网友看见这门指尖手艺，足迹遍及十余国。'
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

  /* 头像样式：场景照可用 avatarPos 定裁切焦点，avatarZoom 放大到人脸 */
  function avatarStyle(person) {
    var css = [];
    if (person.avatarPos && !person.avatarZoom) {
      css.push('object-position:' + person.avatarPos);
    }
    if (person.avatarZoom) {
      css.push('transform:scale(' + person.avatarZoom + ')');
      css.push('transform-origin:' + (person.avatarPos || '50% 50%'));
    }
    return css.length ? ' style="' + escapeHtml(css.join(';')) + '"' : '';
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
          '"' +
          avatarStyle(person) +
          '/>' +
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
