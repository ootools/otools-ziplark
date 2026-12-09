/**
 * context-menu.js — 宿主统一右键菜单（contextMenu）动作消费层。
 *
 * 宿主把系统右键点击收敛成两条既有通道投递给插件：
 *   1. 动作意图：`ziplark-context-action` 本地事件（host-bridge 从 deep-link
 *      mailbox 的 `contextAction` 参数解出），本文件监听；
 *   2. 文件列表：`ziplark-open-file` 本地事件（host-bridge 从 onOtoolsOpenFile /
 *      consume_open_files / 敲门解出），upstream main.js 已监听并 openArchive。
 *
 * 本文件只处理「动作型」意图（如 extract-here）。纯打开（open）无需干预：
 * upstream 已自动 openArchive。配对策略：先到的暂存，两条齐后按 actionId 执行；
 * 动作先到但 8 秒内无文件则丢弃，避免污染后续普通打开。
 */
(function () {
  'use strict';

  var ACTION_TTL_MS = 8000;
  var pendingAction = null;   // { id, at }
  var processed = new Set();  // 已处理过的 path+id，防重复

  function listen(event, handler) {
    try {
      return window.__TAURI__.event.listen(event, handler);
    } catch (_) {
      return Promise.resolve(function () {});
    }
  }

  function currentArchivePath() {
    try {
      var st = window.__ztState;
      var arc = st && typeof st.getCurrentArchive === 'function' ? st.getCurrentArchive() : null;
      return arc && arc.path ? String(arc.path) : '';
    } catch (_) {
      return '';
    }
  }

  /** 等待 upstream openArchive 把 path 设为 currentArchive（最多 ~3s）。 */
  function waitArchiveReady(path, done, tries) {
    tries = tries || 0;
    if (currentArchivePath() === path) {
      done(true);
      return;
    }
    if (tries >= 30) {
      done(false);
      return;
    }
    setTimeout(function () { waitArchiveReady(path, done, tries + 1); }, 100);
  }

  function runExtractHere(path) {
    var key = 'extract-here|' + path;
    if (processed.has(key)) return;
    processed.add(key);
    waitArchiveReady(path, function (ready) {
      if (!ready) return;
      try {
        var fn = window.extractArchiveHere || (typeof extractArchiveHere === 'function' ? extractArchiveHere : null);
        if (typeof fn === 'function') {
          Promise.resolve(fn()).catch(function () { /* UI 会 toast 错误 */ });
        }
      } catch (_) { /* 归档未就绪时静默 */ }
    });
  }

  function onAction(id) {
    pendingAction = { id: String(id || ''), at: Date.now() };
    // 过期清理：只清自己那条，避免误删后来者。
    var mine = pendingAction;
    setTimeout(function () {
      if (pendingAction === mine) pendingAction = null;
    }, ACTION_TTL_MS);
  }

  function onFile(path) {
    var action = pendingAction;
    pendingAction = null;
    if (!action || !path) return;      // 无动作意图 → 交给 upstream 普通打开
    if (Date.now() - action.at > ACTION_TTL_MS) return;
    if (action.id === 'extract-here') {
      runExtractHere(path);
    }
    // 'open' 及其他未知 id：upstream 已 openArchive，无需额外动作。
  }

  function init() {
    listen('ziplark-context-action', function (e) {
      onAction(e && e.payload);
    });
    listen('ziplark-open-file', function (e) {
      onFile(e && e.payload);
    });
  }

  // 暴露纯逻辑测试钩子。
  window.__ZIPLARK_CTX_TEST__ = {
    onAction: onAction,
    onFile: onFile,
    currentArchivePath: currentArchivePath,
    setPending: function (v) { pendingAction = v; },
    getPending: function () { return pendingAction; },
  };

  init();
})();
