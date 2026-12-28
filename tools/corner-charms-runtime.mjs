#!/usr/bin/env node
/**
 * Node-side bridge between the Corner Charms (输入框角饰) controls and the
 * shared renderer.
 *
 * The engine is `panels/dashboard/corner-charms.js`, a classic script shared
 * with the dashboard preview and evaluated verbatim inside Orca's renderer by
 * the CDP injector. This module embeds the same source + CSS + local WebP
 * materials and adds only the host wiring:
 *   - one controller per real composer card, found through the selectors the
 *     existing FX injector already uses;
 *   - working state from the real `data-native-chat-working` renderer marker
 *     or the worker's recorded status events (`ui-live.json`), never invented;
 *   - send confirmation only after the composer actually clears or a user
 *     message appears (Enter is a candidate, never treated as a send itself;
 *     Shift+Enter and IME composition are ignored);
 *   - remount/destroy on composer replacement, session switch, config off,
 *     renderer reload (bootstrap payload) and plugin unload.
 */
import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import '../panels/dashboard/corner-charms.js'

const engineApi = globalThis.OrcaCornerCharms

export const CORNER_CHARMS_ENGINE_PATH = fileURLToPath(
  new URL('../panels/dashboard/corner-charms.js', import.meta.url)
)
export const CORNER_CHARMS_CSS_PATH = fileURLToPath(
  new URL('../panels/dashboard/corner-charms.css', import.meta.url)
)
export const CORNER_CHARMS_ASSET_DIR = fileURLToPath(
  new URL('../assets/corner-charms/', import.meta.url)
)

let engineCache = null
let cssCache = null
let assetCache = null

function readCached(path, kind) {
  try {
    const stat = statSync(path)
    const stamp = `${stat.mtimeMs}:${stat.size}`
    const cache = kind === 'engine' ? engineCache : cssCache
    if (cache && cache.stamp === stamp) return cache.source
    const source = readFileSync(path, 'utf8')
    if (kind === 'engine') engineCache = { stamp, source }
    else cssCache = { stamp, source }
    return source
  } catch {
    return (kind === 'engine' ? engineCache : cssCache)?.source ?? ''
  }
}

export function readCornerCharmsEngine() {
  return readCached(CORNER_CHARMS_ENGINE_PATH, 'engine')
}

export function readCornerCharmsCss() {
  return readCached(CORNER_CHARMS_CSS_PATH, 'css')
}

function charmFiles() {
  const charms = engineApi?.CHARMS ?? {}
  const files = {}
  for (const id of Object.keys(charms)) {
    const file = charms[id]?.file
    if (typeof file === 'string' && /^[a-z0-9-]+\.webp$/.test(file)) files[id] = file
  }
  return files
}

/**
 * The six transparent WebP materials as local data URLs. Cached by file stamp
 * so the injector never fetches an external image and replacing a material is
 * picked up on the next apply. Missing files become empty strings and the
 * renderer hides the charm (graceful degradation).
 */
export function readCornerCharmAssets() {
  const files = charmFiles()
  const ids = Object.keys(files)
  const stamps = []
  for (const id of ids) {
    const file = `${CORNER_CHARMS_ASSET_DIR}${files[id]}`
    try {
      const stat = statSync(file)
      stamps.push(`${file}:${stat.mtimeMs}:${stat.size}`)
    } catch {
      stamps.push(`${file}:missing`)
    }
  }
  const stamp = stamps.join('|')
  if (assetCache && assetCache.stamp === stamp) return assetCache.assets
  const assets = {}
  for (const id of ids) {
    try {
      assets[id] = `data:image/webp;base64,${readFileSync(
        `${CORNER_CHARMS_ASSET_DIR}${files[id]}`
      ).toString('base64')}`
    } catch {
      assets[id] = ''
    }
  }
  assetCache = { stamp, assets }
  return assets
}

/** True only when both the master switch and the shared engine exist. */
export function cornerCharmsEnabled(config) {
  return Boolean(engineApi && config && config.cornerCharm === true)
}

/**
 * Translate the flat UI config into the engine's own contract. The engine
 * normalizes again, so the panel preview, the worker and the injector all use
 * one validation path.
 */
export function cornerCharmsConfigFromUi(config) {
  if (!engineApi) return {}
  const raw = config && typeof config === 'object' ? config : {}
  return engineApi.normalizeConfig(engineApi.configFromUi(raw))
}

/** Minimal live payload for the in-page host; no transcripts or prompt text. */
export function cornerCharmsLive(live) {
  const source = live && typeof live === 'object' ? live : {}
  const states = ['working', 'waiting', 'approval', 'completed', 'failed', 'idle']
  return {
    status: typeof source.status === 'string' && states.includes(source.status) ? source.status : null,
    statusAt:
      typeof source.statusAt === 'number' && Number.isFinite(source.statusAt)
        ? source.statusAt
        : null,
    sessions: Array.isArray(source.sessions)
      ? source.sessions
          .filter((row) => row && typeof row === 'object' && typeof row.sessionId === 'string')
          .slice(0, 64)
          .map((row) => ({
            sessionId: row.sessionId,
            state: typeof row.state === 'string' ? row.state : null
          }))
      : []
  }
}

/**
 * The in-page host. Kept as a plain function source so its code is embedded
 * verbatim and hashed; it has no Node dependencies.
 */
const HOST_BODY = `function createHost(engine, doc, win, CSS, HOST_VERSION) {
  var disposed = false;
  var settings = null;
  var live = {};
  var assetMap = {};
  var entries = new Map();
  var observer = null;
  var discoverTimer = 0;
  var syncTimer = 0;
  var sendTimer = 0;
  var pendingSend = null;
  var listeners = [];
  var WORKING_STATES = { working: 1, monitoring: 1, thinking: 1, tool: 1, tooling: 1 };

  function clean(value) {
    return String(value || '').replace(/[\\u200b\\u200c\\u200d\\ufeff]/g, '').trim();
  }

  function ensureStyle() {
    var style = doc.getElementById('powertools-corner-charms-style');
    if (!style) {
      style = doc.createElement('style');
      style.id = 'powertools-corner-charms-style';
      (doc.head || doc.documentElement).appendChild(style);
    }
    if (style.textContent !== CSS) style.textContent = CSS;
  }

  function removeStyle() {
    var style = doc.getElementById('powertools-corner-charms-style');
    if (style && style.parentNode) style.parentNode.removeChild(style);
  }

  function on(target, type, fn, opts) {
    if (!target || typeof target.addEventListener !== 'function') return;
    target.addEventListener(type, fn, opts);
    listeners.push(function () {
      try { target.removeEventListener(type, fn, opts); } catch (error) {}
    });
  }

  function composerList() {
    var list = [];
    var seen = new Set();
    function add(el) {
      if (el && !seen.has(el)) { seen.add(el); list.push(el); }
    }
    function overlaps(el) {
      for (var i = 0; i < list.length; i += 1) {
        var existing = list[i];
        if (existing === el || (existing.contains && existing.contains(el)) || (el.contains && el.contains(existing))) {
          return true;
        }
      }
      return false;
    }
    try {
      // Prefer the rounded composer card (what existing FX card effects mount
      // on). Extra composer containers elsewhere in the page are added only
      // when they do not nest the same composer.
      doc.querySelectorAll('.native-chat-composer-card').forEach(add);
      doc.querySelectorAll('[data-native-chat-composer]').forEach(function (el) {
        if (!overlaps(el)) add(el);
      });
      doc.querySelectorAll('[data-native-chat-prompt-editor="true"], [data-native-chat-prompt-editor]').forEach(function (editor) {
        if (list.some(function (container) { return container.contains(editor); })) return;
        var wrapped = (editor.closest && editor.closest('form')) || editor.parentElement;
        if (wrapped && !overlaps(wrapped)) add(wrapped);
      });
    } catch (error) {}
    return list;
  }

  function focusedSessionId() {
    try {
      var tab = doc.querySelector('[data-testid="sortable-tab"][data-active="true"][data-tab-id]');
      var id = tab && tab.getAttribute('data-tab-id');
      var match = id && /^structured-agent-session-(.+)$/.exec(id);
      return match ? match[1] : null;
    } catch (error) {
      return null;
    }
  }

  function workingFromLive() {
    var sessions = live && Array.isArray(live.sessions) ? live.sessions : [];
    var focusId = focusedSessionId();
    if (focusId) {
      var row = null;
      for (var i = 0; i < sessions.length; i += 1) {
        if (sessions[i] && sessions[i].sessionId === focusId) { row = sessions[i]; break; }
      }
      if (row) return Boolean(WORKING_STATES[String(row.state || '').toLowerCase()]);
    }
    return Boolean(live && live.status === 'working');
  }

  function workingFor(card) {
    try {
      var scope = null;
      if (card && typeof card.closest === 'function') {
        var candidate = card.closest('[data-tab-id], [data-active-pane], [data-tab-group-body-id]');
        if (candidate) {
          var nearby = candidate.querySelectorAll('.native-chat-composer-card, [data-native-chat-composer]');
          if (nearby.length <= 1) scope = candidate;
        }
      }
      var rootScope = scope || doc;
      if (rootScope.matches && rootScope.matches('[data-native-chat-working="true"]')) return true;
      if (rootScope.querySelector('[data-native-chat-working="true"]')) return true;
      if (rootScope.matches && rootScope.matches('[data-native-chat-working]')) return false;
      if (rootScope.querySelector('[data-native-chat-working]')) return false;
    } catch (error) {}
    return workingFromLive();
  }

  function setWorking(card, entry) {
    var next = workingFor(card);
    if (entry.working === next) return;
    entry.working = next;
    try { entry.controller.setState({ working: next }); } catch (error) {}
  }

  function syncWorking() {
    if (disposed) return;
    entries.forEach(function (entry, card) { setWorking(card, entry); });
  }

  function destroyEntry(card) {
    var entry = entries.get(card);
    if (!entry) return;
    entries.delete(card);
    try { entry.controller.destroy(); } catch (error) {}
  }

  function destroyAll() {
    Array.from(entries.keys()).forEach(destroyEntry);
  }

  function mountComposer(card) {
    if (!settings || !card || entries.has(card) || !card.isConnected) return;
    if (typeof engine.mountCornerCharm !== 'function') return;
    try {
      var controller = engine.mountCornerCharm(card, {
        config: settings,
        assetUrls: assetMap,
        portal: doc.body || doc.documentElement
      });
      var entry = { controller: controller, working: null };
      entries.set(card, entry);
      setWorking(card, entry);
    } catch (error) {}
  }

  function discover() {
    if (disposed) return;
    if (!settings || settings.enabled !== true) { destroyAll(); return; }
    if (!doc.body) return;
    ensureStyle();
    var cards = composerList();
    var active = new Set(cards);
    Array.from(entries.keys()).forEach(function (card) {
      if (!card.isConnected || !active.has(card)) destroyEntry(card);
    });
    cards.forEach(function (card) {
      if (!entries.has(card)) mountComposer(card);
    });
    // A session switch can reuse the same card with a different draft; re-read
    // the editor before evaluating content-based triggers.
    entries.forEach(function (entry, card) {
      if (card.isConnected && active.has(card) && typeof entry.controller.refresh === 'function') {
        try { entry.controller.refresh(); } catch (error) {}
      }
    });
    syncWorking();
  }

  function scheduleSync() {
    if (disposed || syncTimer) return;
    syncTimer = win.setTimeout(function () {
      syncTimer = 0;
      if (disposed) return;
      discover();
    }, 120);
  }

  function assetsDiffer(next) {
    var keys = Object.keys(next);
    var current = Object.keys(assetMap);
    if (keys.length !== current.length) return true;
    for (var i = 0; i < keys.length; i += 1) {
      if (assetMap[keys[i]] !== next[keys[i]]) return true;
    }
    return false;
  }

  function readEditor(editor) {
    if (!editor) return '';
    if (editor.tagName === 'TEXTAREA' || editor.tagName === 'INPUT') return String(editor.value || '');
    if (typeof editor.value === 'string') return editor.value;
    return String(editor.textContent || '');
  }

  function userMessageCount() {
    try { return doc.querySelectorAll('[data-native-chat-message-author="user"]').length; } catch (error) { return 0; }
  }

  function suggestionsOpen() {
    try {
      var list = doc.querySelector('[role="listbox"][data-focus-behavior="composer-suggestions"]');
      if (!list) return false;
      var rect = list.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    } catch (error) {
      return false;
    }
  }

  function clearSendWatch() {
    if (sendTimer) { win.clearTimeout(sendTimer); sendTimer = 0; }
    pendingSend = null;
  }

  function checkSend() {
    sendTimer = 0;
    var pending = pendingSend;
    if (!pending) return;
    var elapsed = Date.now() - pending.at;
    var card = pending.card;
    var editor = pending.editor;
    if (pending.sessionId !== focusedSessionId() || !card || !card.isConnected || !entries.has(card)) {
      pendingSend = null;
      return;
    }
    var connected = Boolean(editor && editor.isConnected);
    var text = connected ? clean(readEditor(editor)) : '';
    var cleared = connected && text === '' && pending.beforeText !== '';
    var userAdded = userMessageCount() > pending.beforeUsers;
    if (cleared || userAdded) {
      pendingSend = null;
      try { entries.get(card).controller.notifySend(); } catch (error) {}
      return;
    }
    if (elapsed >= 700) {
      pendingSend = null;
      return;
    }
    sendTimer = win.setTimeout(checkSend, 40);
  }

  function beginSend(card, editor) {
    if (disposed || !card || !editor || !entries.has(card)) return;
    var text = clean(readEditor(editor));
    if (!text) return;
    var now = Date.now();
    if (pendingSend && pendingSend.card === card && now - pendingSend.at < 120) return;
    clearSendWatch();
    pendingSend = {
      card: card,
      editor: editor,
      beforeText: text,
      beforeUsers: userMessageCount(),
      sessionId: focusedSessionId(),
      at: now
    };
    sendTimer = win.setTimeout(checkSend, 30);
  }

  function onKeyDown(event) {
    if (disposed || event.key !== 'Enter' || event.shiftKey || event.repeat) return;
    if (event.isComposing || event.keyCode === 229) return;
    var target = event.target;
    var editor = target && target.closest
      ? target.closest('[data-native-chat-prompt-editor="true"], [data-native-chat-prompt-editor]')
      : null;
    if (!editor) return;
    if (editor.closest && editor.closest('[data-queued-message-editor]')) return;
    var card = editor.closest('.native-chat-composer-card, [data-native-chat-composer], form');
    if (!card || !entries.has(card)) return;
    if (suggestionsOpen()) return;
    beginSend(card, editor);
  }

  function onClick(event) {
    if (disposed || (typeof event.button === 'number' && event.button > 0)) return;
    var target = event.target;
    var button = target && target.closest
      ? target.closest('button[data-variant="composer-primary"][data-size="icon-round"]')
      : null;
    if (!button || button.disabled) return;
    if (button.closest('[data-native-chat-critical-action="stop"]')) return;
    if (button.querySelector('[data-composer-primary-label]')) return;
    var card = button.closest('.native-chat-composer-card, [data-native-chat-composer], form');
    if (!card || !entries.has(card)) return;
    var editor = card.querySelector('[data-native-chat-prompt-editor="true"], [data-native-chat-prompt-editor], textarea');
    if (!editor) return;
    beginSend(card, editor);
  }

  function attachObserver() {
    if (observer || disposed) return;
    try {
      var target = doc.body || doc.documentElement;
      if (!target) return;
      observer = new MutationObserver(function () { scheduleSync(); });
      observer.observe(target, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['data-native-chat-working']
      });
    } catch (error) {
      observer = null;
    }
  }

  function start() {
    on(doc, 'focusin', scheduleSync, true);
    on(doc, 'click', scheduleSync, true);
    on(doc, 'visibilitychange', scheduleSync);
    on(doc, 'keydown', onKeyDown, true);
    on(doc, 'click', onClick, true);
    on(win, 'focus', scheduleSync);
    if (doc.body) {
      attachObserver();
      discover();
    } else {
      doc.addEventListener('DOMContentLoaded', function () {
        if (disposed) return;
        attachObserver();
        discover();
      }, { once: true });
    }
  }

  function apply(options) {
    if (disposed) return false;
    var data = options && typeof options === 'object' ? options : {};
    var nextAssets = data.assets && typeof data.assets === 'object' ? data.assets : {};
    if (assetsDiffer(nextAssets)) {
      Object.keys(assetMap).forEach(function (key) { delete assetMap[key]; });
      Object.keys(nextAssets).forEach(function (key) { assetMap[key] = nextAssets[key]; });
      destroyAll();
    }
    if (data.live && typeof data.live === 'object') live = data.live;
    settings = engine.normalizeConfig(data.config || {});
    if (settings.enabled !== true) {
      destroyAll();
      removeStyle();
      return true;
    }
    ensureStyle();
    discover();
    entries.forEach(function (entry, card) {
      try { entry.controller.update(settings); } catch (error) {}
      setWorking(card, entry);
    });
    return true;
  }

  function applyLive(next) {
    if (disposed) return false;
    if (next && typeof next === 'object') live = next;
    syncWorking();
    return true;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (discoverTimer) win.clearTimeout(discoverTimer);
    discoverTimer = 0;
    if (syncTimer) win.clearTimeout(syncTimer);
    syncTimer = 0;
    clearSendWatch();
    try { if (observer) observer.disconnect(); } catch (error) {}
    observer = null;
    listeners.splice(0).forEach(function (off) {
      try { off(); } catch (error) {}
    });
    destroyAll();
    removeStyle();
    try { localStorage.removeItem('powertools-corner-charms'); } catch (error) {}
    try { doc.querySelectorAll('.fx-corner-charm').forEach(function (el) { el.remove(); }); } catch (error) {}
    try { if (win.__powertoolsCornerCharms === api) delete win.__powertoolsCornerCharms; } catch (error) {}
  }

  var api = {
    version: HOST_VERSION,
    get disposed() { return disposed; },
    apply: apply,
    applyLive: applyLive,
    sync: discover,
    dispose: dispose,
    diagnostics: function () {
      return {
        version: HOST_VERSION,
        disposed: disposed,
        controllers: entries.size,
        style: Boolean(doc.getElementById('powertools-corner-charms-style')),
        reduced: Boolean(win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches),
        live: {
          status: live && live.status ? live.status : null,
          sessions: live && Array.isArray(live.sessions) ? live.sessions.length : 0
        }
      };
    }
  };

  start();
  return api;
}`

function hostBuildHash(engine, css) {
  return createHash('sha1')
    .update(engine)
    .update(css)
    .update(HOST_BODY)
    .digest('hex')
    .slice(0, 12)
}

/**
 * Defines/updates the shared host in the evaluated document. The engine and
 * host are rebuilt only when their source hash changes, so slider updates
 * reach the existing controllers via `controller.update()` instead of
 * rebuilding the overlay DOM.
 */
function buildHostSetupSource() {
  const engine = readCornerCharmsEngine()
  const css = readCornerCharmsCss()
  if (!engine.trim() || !css.trim()) return { source: '', engineBuild: '', hostVersion: '' }
  const engineBuild = createHash('sha1').update(engine).digest('hex').slice(0, 12)
  const hostBuild = hostBuildHash(engine, css)
  const hostVersion = `corner-charms:2:${hostBuild}`
  const source = `(() => {
  const ENGINE_BUILD = '${engineBuild}';
  if (!window.OrcaCornerCharms || window.OrcaCornerCharms.build !== ENGINE_BUILD) {
    try {
      ${engine}
      if (window.OrcaCornerCharms) window.OrcaCornerCharms.build = ENGINE_BUILD;
    } catch (error) {
      /* The availability check below catches a failed engine setup. */
    }
  }
  const engine = window.OrcaCornerCharms;
  if (!engine) return false;
  const HOST_VERSION = ${JSON.stringify(hostVersion)};
  const existing = window.__powertoolsCornerCharms;
  if (existing && existing.version === HOST_VERSION && !existing.disposed) return true;
  try {
    if (existing && typeof existing.dispose === 'function') existing.dispose();
  } catch (error) {}
  const CSS = ${JSON.stringify(css)};
  ${HOST_BODY}
  window.__powertoolsCornerCharms = createHost(engine, document, window, CSS, HOST_VERSION);
  return true;
})()`
  return { source, engineBuild, hostVersion }
}

/** Full apply expression: mount/update the host with the current config. */
export function buildCornerCharmsSource(config, live = {}) {
  const setup = buildHostSetupSource()
  if (!setup.source) return 'false'
  const settings = cornerCharmsConfigFromUi(config)
  const assets = readCornerCharmAssets()
  const liveData = cornerCharmsLive(live)
  return `;(() => {
  try {
    if (!${setup.source}) return false;
    const host = window.__powertoolsCornerCharms;
    if (!host || typeof host.apply !== 'function') return false;
    const settings = ${JSON.stringify(settings)};
    const ok = host.apply({
      config: settings,
      assets: ${JSON.stringify(assets)},
      live: ${JSON.stringify(liveData)}
    });
    try {
      if (settings.enabled === true) {
        localStorage.setItem('powertools-corner-charms', JSON.stringify({ config: settings }));
      } else {
        localStorage.removeItem('powertools-corner-charms');
      }
    } catch (error) {}
    return ok;
  } catch (error) {
    return false;
  }
})()`
}

/** Live-only update: forwards working state without rebuilding the DOM. */
export function buildCornerCharmsLiveSource(live = {}, enabled = true) {
  const liveData = cornerCharmsLive(live)
  if (!enabled) return ''
  return `(() => {
  try {
    const host = window.__powertoolsCornerCharms;
    if (!host || typeof host.applyLive !== 'function' || host.disposed) return false;
    return host.applyLive(${JSON.stringify(liveData)});
  } catch (error) {
    return false;
  }
})()`
}

/** Removes the host, overlays, stylesheet, listeners and stored payload. */
export function buildCornerCharmsDisposeSource() {
  return `;(() => {
  try {
    window.__powertoolsCornerCharms?.dispose?.();
  } catch (error) {}
  try {
    delete window.__powertoolsCornerCharms;
  } catch (error) {}
  try {
    localStorage.removeItem('powertools-corner-charms');
  } catch (error) {}
  try {
    document.querySelectorAll('.fx-corner-charm').forEach((el) => el.remove());
    document.getElementById('powertools-corner-charms-style')?.remove();
  } catch (error) {}
})()`
}

/**
 * Replays the latest config on a new document after a renderer reload. The
 * assets are embedded once in the bootstrap script, so a reload does not need
 * the injector to re-send the full source before the charm appears.
 */
export function buildCornerCharmsBootstrapSource() {
  const setup = buildHostSetupSource()
  if (!setup.source) return ''
  const assets = readCornerCharmAssets()
  return `;(() => {
  try {
    const raw = localStorage.getItem('powertools-corner-charms');
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (!saved || !saved.config || saved.config.enabled !== true) return;
    if (!${setup.source}) return;
    const host = window.__powertoolsCornerCharms;
    if (!host || typeof host.apply !== 'function') return;
    host.apply({ config: saved.config, assets: ${JSON.stringify(assets)}, live: {} });
  } catch (error) {}
})()`
}
