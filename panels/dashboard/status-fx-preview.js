/* Dashboard preview adapter for the shared Status Signal FX engine.
 *
 * The same engine that paints the live Orca status bar paints these canvases.
 * Nothing here touches the persisted config; the panel passes the resolved
 * options on every control change, exactly like the injector does.
 */
(function (global) {
  'use strict'

  var engine = global.OrcaStatusFX
  var state = {
    main: null,
    thumbs: [],
    paused: false,
    options: null
  }

  function mountSafe(host, options) {
    try {
      return engine.mount(host, options)
    } catch (e) {
      return null
    }
  }

  function buildThumbs(container) {
    if (!container || !engine) return
    if (container.dataset.built === '1') return
    container.dataset.built = '1'
    var names = engine.motifs
    for (var i = 0; i < names.length; i++) {
      var key = names[i]
      var button = document.createElement('button')
      button.type = 'button'
      button.className = 'status-thumb'
      button.dataset.style = key
      button.setAttribute('role', 'option')
      button.setAttribute('aria-selected', 'false')
      var stage = document.createElement('span')
      stage.className = 'status-thumb__stage'
      stage.setAttribute('aria-hidden', 'true')
      var canvasHost = document.createElement('span')
      canvasHost.className = 'status-thumb__canvas'
      stage.append(canvasHost)
      var label = document.createElement('span')
      label.className = 'status-thumb__label'
      label.textContent = (engine.styles && engine.styles[key]) || key
      button.append(stage, label)
      container.append(button)
      var fx = mountSafe(canvasHost, {
        mode: 'uniform',
        style: key,
        state: 'working',
        position: 'both',
        brightness: 0.85,
        speed: 0.6,
        thickness: 2.5,
        density: 1,
        trail: 1,
        glow: 0.6,
        fps: 30,
        preview: true,
        animated: true
      })
      state.thumbs.push({ key: key, fx: fx, button: button })
    }
  }

  function update(options) {
    if (!engine) return
    state.options = options || {}
    var stage = document.getElementById('uiStatusFxStage')
    if (stage) {
      if (!state.main) state.main = mountSafe(stage, state.options)
      else {
        try {
          state.main.update(state.options)
        } catch (e) {
          /* A stale element from a previous render is rebuilt below. */
          state.main = mountSafe(stage, state.options)
        }
      }
    }
    for (var i = 0; i < state.thumbs.length; i++) {
      var thumb = state.thumbs[i]
      if (!thumb.fx) continue
      try {
        thumb.fx.update({
          brightness: Math.max(0.4, Number(state.options.brightness) || 0.65),
          speed: state.options.speed,
          animated: state.options.animated !== false && !state.paused,
          enabled: state.options.enabled !== false,
          state: 'working'
        })
      } catch (e) {}
    }
    if (state.main) {
      try {
        state.main.update(
          Object.assign({}, state.options, {
            animated: state.options.animated !== false && !state.paused
          })
        )
      } catch (e) {}
    }
    var selected = selectedStyle()
    for (var j = 0; j < state.thumbs.length; j++) {
      var item = state.thumbs[j]
      var active = item.key === selected
      item.button.setAttribute('aria-selected', String(active))
      item.button.classList.toggle('is-active', active)
    }
  }

  function selectedStyle() {
    var options = state.options || {}
    return options.mode === 'uniform' ? options.style : null
  }

  function highlight(styleKey) {
    for (var i = 0; i < state.thumbs.length; i++) {
      var item = state.thumbs[i]
      var active = item.key === styleKey
      item.button.setAttribute('aria-selected', String(active))
      item.button.classList.toggle('is-active', active)
    }
  }

  function pause(value) {
    state.paused = value === true
    if (state.main) {
      try {
        state.main.update({ animated: !state.paused })
      } catch (e) {}
    }
    for (var i = 0; i < state.thumbs.length; i++) {
      try {
        state.thumbs[i].fx?.update({ animated: !state.paused })
      } catch (e) {}
    }
  }

  function destroy() {
    try {
      state.main?.destroy()
    } catch (e) {}
    state.main = null
    for (var i = 0; i < state.thumbs.length; i++) {
      try {
        state.thumbs[i].fx?.destroy()
      } catch (e) {}
    }
    state.thumbs = []
    var container = document.getElementById('uiStatusFxThumbs')
    if (container) {
      container.replaceChildren()
      container.dataset.built = '0'
    }
  }

  function init() {
    if (!engine) return false
    buildThumbs(document.getElementById('uiStatusFxThumbs'))
    return true
  }

  global.OrcaStatusFxPreview = {
    init: init,
    update: update,
    highlight: highlight,
    pause: pause,
    destroy: destroy,
    thumbs: function () {
      return state.thumbs.slice()
    }
  }
})(window)
