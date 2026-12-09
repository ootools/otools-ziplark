// shell/context-menu.js 的纯逻辑测试：node:vm 加载 classic script（不进浏览器），
// 通过 window.__ZIPLARK_CTX_TEST__ 钩子驱动动作意图 × 文件配对。
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeWindow(archivePath = '') {
  const listeners = new Map();
  const window = {
    console,
    setTimeout,
    clearTimeout,
    __TAURI__: {
      event: {
        listen: async (name, handler) => {
          if (!listeners.has(name)) listeners.set(name, new Set());
          listeners.get(name).add(handler);
          return () => {};
        },
      },
    },
    __ztState: {
      getCurrentArchive: () => (archivePath ? {path: archivePath} : null),
    },
  };
  const sandbox = {window, console, setTimeout, clearTimeout};
  vm.createContext(sandbox);
  const source = fs.readFileSync(path.join(root, 'shell/context-menu.js'), 'utf8');
  vm.runInContext(source, sandbox, {filename: 'shell/context-menu.js'});
  window.__listeners = listeners;
  return window;
}

test('extract-here pairs action then file and triggers extract once archive is ready', () => {
  const window = makeWindow('/tmp/a.zip');
  let called = 0;
  window.extractArchiveHere = () => { called++; return Promise.resolve(); };
  const hooks = window.__ZIPLARK_CTX_TEST__;

  hooks.onAction('extract-here');
  assert.equal(hooks.getPending().id, 'extract-here');
  hooks.onFile('/tmp/a.zip');
  assert.equal(hooks.getPending(), null, 'pending consumed after pairing');
  assert.equal(called, 1, 'extractArchiveHere triggered when currentArchive matches');
});

test('file without a pending action does nothing', () => {
  const window = makeWindow('/tmp/a.zip');
  let called = 0;
  window.extractArchiveHere = () => { called++; };
  const hooks = window.__ZIPLARK_CTX_TEST__;
  hooks.onFile('/tmp/a.zip');
  assert.equal(called, 0);
});

test('open action never triggers extract (upstream handles plain open)', () => {
  const window = makeWindow('/tmp/c.zip');
  let called = 0;
  window.extractArchiveHere = () => { called++; };
  const hooks = window.__ZIPLARK_CTX_TEST__;
  hooks.onAction('open');
  hooks.onFile('/tmp/c.zip');
  assert.equal(called, 0);
});

test('extract-here dedupes the same path+action', () => {
  const window = makeWindow('/tmp/a.zip');
  let called = 0;
  window.extractArchiveHere = () => { called++; };
  const hooks = window.__ZIPLARK_CTX_TEST__;
  hooks.onAction('extract-here');
  hooks.onFile('/tmp/a.zip');
  hooks.onAction('extract-here');
  hooks.onFile('/tmp/a.zip');
  assert.equal(called, 1, 'same path+action must not extract twice');
});

test('context-menu.js registers both local event listeners', () => {
  const window = makeWindow();
  assert.ok(window.__listeners.has('ziplark-context-action'));
  assert.ok(window.__listeners.has('ziplark-open-file'));
});
