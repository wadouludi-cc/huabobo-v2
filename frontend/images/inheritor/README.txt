胶东花饽饽非遗传承人头像（模块② 六省黄点地图）
================================================

一、命名规则（只有一条）
把照片放进本目录，文件名 = inheritor-<点位ID>.jpg
  · 点位 ID 见下方清单，例：山东第 1 个黄点 → inheritor-shandong-1.jpg
  · 支持 .jpg / .jpeg / .png / .webp（同一点位优先取 .jpg）
  · 推荐正方形，200×200px 以上，卡片内按 52px 圆角裁切显示
  · 文件名写错不会报错，只是继续显示默认人物图标

二、当前 9 个黄点（姓名 / 简介均为待填占位）

  点位 ID          省份    头像文件名
  shandong-1       山东    inheritor-shandong-1.jpg
  shandong-2       山东    inheritor-shandong-2.jpg
  shandong-3       山东    inheritor-shandong-3.jpg
  shandong-4       山东    inheritor-shandong-4.jpg
  gansu-1          甘肃    inheritor-gansu-1.jpg
  shaanxi-1        陕西    inheritor-shaanxi-1.jpg
  shanxi-1         山西    inheritor-shanxi-1.jpg
  hebei-1          河北    inheritor-hebei-1.jpg
  henan-1          河南    inheritor-henan-1.jpg

三、文字部分由我生成
把「点位 ID + 姓名 + 头衔」发给我（例：shandong-1 张燕 省级非遗代表性传承人），
我会写好简介文案并回填到 js/huayang-yantai.js 的 PEOPLE 数组。

四、增删黄点
编辑 js/huayang-yantai.js 的 PEOPLE 数组，一条 = 一个黄点：
  id        同头像文件名里的点位 ID
  area      卡片标题显示的行政区 / 省份
  province  归属省份（shandong / gansu / shaanxi / shanxi / hebei / henan）
  x, y      模块①中国地图 900×780 坐标系内的坐标
  name / title / bio  卡片文字

旧版按区县命名的 inheritor-<区县ID>-1.jpg 仍然兼容（作为次选路径）。

五、照片不是正脸居中怎么办
卡片头像按 52px 圆形居中裁切，人不在画面中间会裁到别处。
可在 js/huayang-yantai.js 对应条目加一行 avatarPos，例如：
  avatarPos: '30% 26%'      /* 水平位置 垂直位置，百分比或 left/top */
人太小还可以加 avatarZoom 放大（非破坏性，不改原图）：
  avatarPos: '28% 26%', avatarZoom: 1.9
优先还是换成正脸单人照（正方形、人脸居中），效果最好。

已放置：inheritor-gansu-1.jpg（陈会平）、inheritor-shaanxi-1.jpg（申红云）、
inheritor-shanxi-1.jpg（董巧兰）、inheritor-hebei-1.jpg（侯京政）、
inheritor-henan-1.jpg（刘玉伟）、inheritor-shandong-4.jpg（贾雨萍）、inheritor-shandong-2.jpg（王美荣）、inheritor-shandong-1.jpg（李萍）。
仍待填：shandong-3（山东 1 位）。
