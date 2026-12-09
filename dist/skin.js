/*!
 * Ziplark UI 重设计皮肤层（运行时增强）：明暗切换 + 状态栏信息 + 文件行图标分色。
 *
 * 设计稿见 Ardot fileId 756046283439206。本脚本在 tabs.js 之后加载，只做
 * 「不破坏 main.js 事件绑定」的增强：
 *  1. 明暗切换：把主题写入 localStorage['ziplark-theme'] 并切换 <html data-zl-theme>，
 *     状态栏右下角注入一个切换按钮；首屏按缓存 / 系统偏好设置初始主题。
 *  2. 状态栏：在 appfoot 右侧注入 格式 / 压缩信息（跟随 arc-meta），与「校验状态」
 *     一起构成设计稿的底栏。
 *  3. 文件行图标分色：tree 用虚拟滚动，renderRows() 重写 #tree-rows.innerHTML，
 *     用 MutationObserver 给每个 .ricon 加 is-dir / ext-* class（CSS 按 class 上色）。
 *  4. 行选中态：给 .row 同步 selected class（CSS 高亮整行）。
 *
 * 所有 id 节点、class、onclick 均不改动；脚本在无 document 环境安全退出。
 */
(function () {
  'use strict';
  if (typeof document === 'undefined' || !document.querySelector) return;

  const $ = (id) => document.getElementById(id);
  const THEME_KEY = 'ziplark-theme';

  /* ---------- 1. 明暗切换 ---------- */
  function readStoredTheme() {
    try { return localStorage.getItem(THEME_KEY); } catch (_) { return null; }
  }
  function systemDark() {
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }
  function applyTheme(mode) {
    document.documentElement.setAttribute('data-zl-theme', mode);
  }
  const initialTheme = readStoredTheme() || (systemDark() ? 'dark' : 'light');
  applyTheme(initialTheme);

  /* 状态栏右下角注入分隔线 + 明暗按钮（appfoot 原内容保留，仅追加） */
  const foot = document.querySelector('.appfoot');
  const spacer = document.createElement('span');
  spacer.className = 'zl-status-spacer';
  const sep = document.createElement('span');
  sep.className = 'zl-status-sep';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'zl-theme-toggle';
  const tLabels = {
    en: 'Toggle light / dark theme', 'zh-CN': '切换明暗主题', 'zh-TW': '切換明暗主題',
    ja: '明暗テーマを切り替え', ko: '밝기 테마 전환', es: 'Cambiar tema claro / oscuro',
    fr: 'Basculer le thème clair / sombre', de: 'Helles / dunkles Design wechseln',
    ru: 'Переключить светлую / тёмную тему',
  };
  function currentLang() {
    try { return localStorage.getItem('ziplark-lang') || 'en'; } catch (_) { return 'en'; }
  }
  toggle.title = tLabels[currentLang()] || tLabels.en;
  toggle.setAttribute('aria-label', toggle.title);
  toggle.addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-zl-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    try { localStorage.setItem(THEME_KEY, next); } catch (_) { /* 隐私模式 */ }
  });
  if (foot) {
    foot.appendChild(spacer);
    foot.appendChild(sep);
    foot.appendChild(toggle);
  }

  /* ---------- 2. 状态栏信息（跟随 arc-meta） ---------- */
  const arcMeta = $('arc-meta');
  const info = document.createElement('span');
  info.className = 'zl-status-info';
  const infoSep = document.createElement('span');
  infoSep.className = 'zl-status-sep';
  function syncStatus() {
    if (!arcMeta) return;
    const text = (arcMeta.textContent || '').trim();
    info.textContent = text;
    const show = text.length > 0;
    info.style.display = show ? '' : 'none';
    infoSep.style.display = show ? '' : 'none';
  }
  if (foot) {
    // 插到 spacer 之前（原 footer 文本 → 信息 → spacer → 明暗按钮）
    foot.insertBefore(infoSep, spacer);
    foot.insertBefore(info, infoSep);
  }
  syncStatus();
  if (arcMeta && typeof MutationObserver !== 'undefined') {
    const metaObserver = new MutationObserver(() => syncStatus());
    metaObserver.observe(arcMeta, {childList: true, characterData: true, subtree: true});
  }

  /* ---------- 3 & 4. 文件行图标分色 + 选中态 ---------- */
  const rowsHolder = $('tree-rows');
  function extClass(name) {
    const clean = String(name || '').toLowerCase();
    const dot = clean.lastIndexOf('.');
    if (dot < 0) return '';
    const ext = clean.slice(dot + 1).replace(/[^a-z0-9]/g, '');
    return ext ? 'ext-' + ext : '';
  }
  function decorateRows() {
    if (!rowsHolder) return;
    const rows = rowsHolder.querySelectorAll('.row');
    rows.forEach((row) => {
      const isDir = row.getAttribute('data-dir') === 'true';
      const ricon = row.querySelector('.ricon');
      if (ricon) {
        ricon.classList.toggle('is-dir', isDir);
        // 清理旧 ext-* class 后按当前路径重打
        Array.from(ricon.classList).forEach((c) => { if (c.indexOf('ext-') === 0) ricon.classList.remove(c); });
        if (!isDir) {
          const ec = extClass(row.getAttribute('data-path'));
          if (ec) ricon.classList.add(ec);
        }
      }
      // 选中态：main.js 用 .rcheck.on 表示选中，同步到整行
      const selected = !!row.querySelector('.rcheck.on');
      row.classList.toggle('selected', selected);
    });
  }
  decorateRows();
  if (rowsHolder && typeof MutationObserver !== 'undefined') {
    // 只监听 childList：renderRows() 整段重写 #tree-rows.innerHTML，childList
    // 变化即可捕获新行。切勿监听 class/data-* 属性——decorateRows 自身会切换
    // class，属性监听会形成「改 class → 触发 → 再改」的无限重绘循环。
    let decorating = false;
    const observer = new MutationObserver(() => {
      if (decorating) return;
      decorating = true;
      try { decorateRows(); } finally { decorating = false; }
    });
    observer.observe(rowsHolder, {childList: true});
  }

  /* 语言切换后刷新明暗按钮提示 */
  document.addEventListener('change', (event) => {
    if (event.target && event.target.id === 'lang-select') {
      toggle.title = tLabels[currentLang()] || tLabels.en;
      toggle.setAttribute('aria-label', toggle.title);
    }
  });

  /* 主题跟随系统：用户未手动设置过时，系统主题变化实时生效 */
  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e) => {
      if (!readStoredTheme()) applyTheme(e.matches ? 'dark' : 'light');
    };
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }

  /* ---------- 5. 创建压缩页：两栏面板布局（设计稿画板 02） ----------
   * 只做「节点搬家 + 视觉增强」，绝不重建带 id 的节点：main.js 把
   * btn-add/btn-clear/btn-create/pw-* 的 onclick/oninput 直接绑在节点对象上，
   * appendChild 移动节点不会丢事件。新增文案走本地 9 语言字典；压缩级别 4 档
   * 按钮的文本读 #level 里已被上游 applyLanguage 翻译过的 <option>，零硬编码、
   * 自动跟随语言切换。input-list 每次被 renderInputs() 整段重建，用 MutationObserver
   * 监听 childList 装饰新 li（图标/文件名/路径 + 计数）。
   */
  const ZL_CREATE_I18N = {
    en: {title: 'Compression settings', sub: 'Adjust options, then create the archive', pending: 'Files to pack', add: 'Add files', encrypt: 'Password (AES-256)'},
    'zh-CN': {title: '压缩设置', sub: '调整参数后即可创建归档', pending: '待打包文件', add: '添加文件', encrypt: '密码加密 (AES-256)'},
    'zh-TW': {title: '壓縮設定', sub: '調整參數後即可建立封存檔', pending: '待封裝檔案', add: '新增檔案', encrypt: '密碼加密 (AES-256)'},
    ja: {title: '圧縮設定', sub: '設定を調整してアーカイブを作成', pending: 'パッケージ対象', add: 'ファイル追加', encrypt: 'パスワード (AES-256)'},
    ko: {title: '압축 설정', sub: '옵션을 조정한 뒤 보관함 만들기', pending: '패키징할 파일', add: '파일 추가', encrypt: '비밀번호 (AES-256)'},
    es: {title: 'Ajustes de compresión', sub: 'Ajusta las opciones y crea el archivo', pending: 'Archivos a empaquetar', add: 'Añadir archivos', encrypt: 'Contraseña (AES-256)'},
    fr: {title: 'Paramètres de compression', sub: 'Ajustez les options puis créez l’archive', pending: 'Fichiers à empaqueter', add: 'Ajouter des fichiers', encrypt: 'Mot de passe (AES-256)'},
    de: {title: 'Komprimierungseinstellungen', sub: 'Optionen anpassen und Archiv erstellen', pending: 'Zu packende Dateien', add: 'Dateien hinzufügen', encrypt: 'Passwort (AES-256)'},
    ru: {title: 'Настройки сжатия', sub: 'Настройте параметры и создайте архив', pending: 'Файлы для упаковки', add: 'Добавить файлы', encrypt: 'Пароль (AES-256)'},
  };
  // DOM 可能在脚本执行时仍处 loading（如部分 webview / headless），故查询延迟到
  // initCreateView() 内、DOM 就绪后进行；这些 let 供上面的辅助函数闭包引用。
  let createView = null, createDrop = null, inputList = null, levelSel = null;
  let listTitleEl = null, panelTitleEl = null, panelSubEl = null,
      addLabelEl = null, encryptLabelEl = null;
  const levelBtns = [];

  function createText(key) {
    const dict = ZL_CREATE_I18N[currentLang()] || ZL_CREATE_I18N.en;
    return dict[key] || ZL_CREATE_I18N.en[key] || key;
  }
  function updateListTitle() {
    if (!listTitleEl || !inputList) return;
    const n = inputList.querySelectorAll('li').length;
    const zh = currentLang().indexOf('zh') === 0;
    listTitleEl.textContent = createText('pending') + (zh ? ' ' + n + ' 项' : ' · ' + n);
  }
  function refreshCreateI18n() {
    if (panelTitleEl) panelTitleEl.textContent = createText('title');
    if (panelSubEl) panelSubEl.textContent = createText('sub');
    if (addLabelEl) addLabelEl.textContent = createText('add');
    if (encryptLabelEl) encryptLabelEl.textContent = createText('encrypt');
    levelBtns.forEach((b) => {
      const opt = levelSel && levelSel.querySelector('option[value="' + b.dataset.level + '"]');
      if (opt) b.textContent = opt.textContent;
    });
    updateListTitle();
  }
  function syncLevel() {
    levelBtns.forEach((b) => b.classList.toggle('active', !!levelSel && levelSel.value === b.dataset.level));
  }
  function decorateInputs() {
    if (!inputList) return;
    inputList.querySelectorAll('li').forEach((li) => {
      if (li.getAttribute('data-zl-dec')) return;
      li.setAttribute('data-zl-dec', '1');
      const p = li.querySelector('.path');
      if (!p) return;
      const full = (p.textContent || '').trim();
      const slash = Math.max(full.lastIndexOf('/'), full.lastIndexOf('\\'));
      const name = slash >= 0 ? full.slice(slash + 1) : full;
      const dir = slash >= 0 ? full.slice(0, slash) : '';
      p.textContent = dir;
      p.classList.add('zl-input-dir');
      const ico = document.createElement('span');
      ico.className = 'zl-input-icon ' + extClass(name);
      const nm = document.createElement('span');
      nm.className = 'zl-input-name';
      nm.textContent = name;
      li.insertBefore(ico, p);
      li.insertBefore(nm, p);
    });
    updateListTitle();
  }

  let createInitTries = 0;
  function initCreateView() {
    createView = $('view-create');
    createDrop = $('create-drop');
    inputList = $('input-list');
    levelSel = $('level');
    // create-options 内所有控件都要就绪才动手；个别 webview 下 pw-* 会比
    // level 晚一拍，缺任何一个就延时重试，避免包装了一半。
    if ((!createView || !createDrop || !inputList || !levelSel ||
         !$('pw-create') || !$('pw-create2') || !createView.querySelector('.create-options'))
        && createInitTries++ < 120) {
      setTimeout(initCreateView, 16);
      return;
    }
    if (createView && createDrop && inputList && levelSel) {
    const optionsBox = createView.querySelector('.create-options');
    const pwMismatch = $('pw-mismatch');
    const createFoot = createView.querySelector('.create-foot');
    if (optionsBox && createFoot && !createView.querySelector('.zl-create-body')) {
      /* 左栏：拖放区 + 待打包文件标题 + 文件列表 */
      const left = document.createElement('div');
      left.className = 'zl-create-main';
      left.appendChild(createDrop);
      const listHead = document.createElement('div');
      listHead.className = 'zl-list-head';
      listTitleEl = document.createElement('span');
      listTitleEl.className = 'zl-list-title';
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'zl-add-btn';
      addLabelEl = document.createElement('span');
      addBtn.appendChild(addLabelEl);
      addBtn.addEventListener('click', () => { const b = $('btn-add'); if (b) b.click(); });
      listHead.appendChild(listTitleEl);
      listHead.appendChild(addBtn);
      left.appendChild(listHead);
      left.appendChild(inputList);

      /* 右栏：标题 + 压缩选项 + 压缩级别按钮组 + 密码开关 + 主按钮 */
      const right = document.createElement('div');
      right.className = 'zl-create-side';
      const panelHead = document.createElement('div');
      panelHead.className = 'zl-panel-head';
      panelTitleEl = document.createElement('div');
      panelTitleEl.className = 'zl-panel-title';
      panelSubEl = document.createElement('div');
      panelSubEl.className = 'zl-panel-sub';
      panelHead.appendChild(panelTitleEl);
      panelHead.appendChild(panelSubEl);
      right.appendChild(panelHead);
      right.appendChild(optionsBox);

      /* 压缩级别：4 档按钮，点选写入 #level.value（主按钮读它） */
      const levelLabel = levelSel.parentNode;
      if (levelLabel && levelLabel.classList) {
        levelLabel.classList.add('zl-opt-level');
        const seg = document.createElement('div');
        seg.className = 'zl-level-seg';
        ['store', 'fast', 'default', 'best'].forEach((v) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'zl-level-btn';
          b.dataset.level = v;
          b.addEventListener('click', () => { levelSel.value = v; syncLevel(); });
          seg.appendChild(b);
          levelBtns.push(b);
        });
        levelLabel.appendChild(seg);
      }

      /* 密码开关：关闭时清空两个密码框（保持「空=无密码」语义）。
       * 必须从 optionsBox 内取 pw-create：个别 webview 下全局 $('pw-create') 会
       * 拿到尚未挂载（parentNode 为 null）的游离节点，导致包装失效。 */
      const pwCreate = optionsBox.querySelector('#pw-create'),
            pwCreate2 = optionsBox.querySelector('#pw-create2');
      const pwLabel = pwCreate && pwCreate.parentNode;
      if (pwLabel && pwLabel.classList) {
        // 隐藏上游「密码 (ZIP / 7z)」label 文案，避免与开关标题「密码加密」重复；
        // input 保留（main.js 靠它读密码）。
        pwLabel.classList.add('zl-pw-main');
        const wrap = document.createElement('div');
        wrap.className = 'zl-pw-wrap';
        const head = document.createElement('div');
        head.className = 'zl-pw-head';
        encryptLabelEl = document.createElement('span');
        const sw = document.createElement('button');
        sw.type = 'button';
        sw.className = 'zl-switch on';
        sw.addEventListener('click', () => {
          const on = sw.classList.toggle('on');
          wrap.classList.toggle('off', !on);
          if (!on) {
            [pwCreate, pwCreate2].forEach((el) => {
              if (el) { el.value = ''; if (typeof el.oninput === 'function') el.oninput(); }
            });
          }
        });
        head.appendChild(encryptLabelEl);
        head.appendChild(sw);
        wrap.appendChild(head);
        // 必须先把 wrap 放到 pwLabel 原位（此时 pwLabel.parentNode 仍是原 label
        // 的父节点 .create-options），再搬两个 label 进去。顺序颠倒会让
        // pwLabel.parentNode 变成 wrap，insertBefore(self) 抛 HierarchyRequestError。
        const pwAnchor = pwLabel.parentNode;
        if (pwAnchor) pwAnchor.insertBefore(wrap, pwLabel);
        wrap.appendChild(pwLabel);
        if (pwCreate2 && pwCreate2.parentNode) wrap.appendChild(pwCreate2.parentNode);
      }

      if (pwMismatch) right.appendChild(pwMismatch);
      right.appendChild(createFoot);

      const body = document.createElement('div');
      body.className = 'zl-create-body';
      body.appendChild(left);
      body.appendChild(right);
      createView.appendChild(body);

      refreshCreateI18n();
      syncLevel();
      decorateInputs();
      if (typeof MutationObserver !== 'undefined') {
        const inputObserver = new MutationObserver(() => decorateInputs());
        inputObserver.observe(inputList, {childList: true});
      }
      document.addEventListener('change', (e) => {
        if (e.target && e.target.id === 'lang-select') refreshCreateI18n();
      });
    }
    }
  }

  /* DOM 就绪后再重排：script 在 </body> 前，通常已 interactive；headless /
   * 部分 webview 仍可能是 loading，此时挂 DOMContentLoaded 兜底。 */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initCreateView, {once: true});
  } else {
    initCreateView();
  }
})();
