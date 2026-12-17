;(function () {
  'use strict'
  var SKIN_IDS = {
    frost: 'frosted-crystal',
    aurora: 'aurora-glass',
    metal: 'liquid-metal-skin',
    pixel: 'pixel-neon'
  }
  var COPY = {
    frost: ['NEW PROMPT', 'Let’s create something beautiful', 'Search|Think|Pro|↑'],
    aurora: ['NEW PROMPT', 'Let’s make a miracle', 'Search|Think|Pro|↑'],
    metal: ['AI PROMPT', 'Build anything…', 'Search|Think|Pro|↑'],
    pixel: ['AI PROMPT', 'Prompt the future', 'Search|Think|Pro|↑']
  }
  var COLORS = {
    frost: { primary: '#bfe4f2', secondary: '#8b7cf6' },
    aurora: { primary: '#8b7cf6', secondary: '#55e6e0' },
    metal: { primary: '#c8ccd8', secondary: '#8b7cf6' },
    pixel: { primary: '#5ce6ff', secondary: '#c56bff' }
  }
  function param(params, key, fallback) {
    var value = params.get(key)
    if (value === null || value === '') return fallback
    var number = Number(value)
    return isFinite(number) ? number : fallback
  }
  var page = document.body.dataset.skin
  var skinId = SKIN_IDS[page] || page
  var params = new URLSearchParams(location.search)
  var width = param(params, 'w', 970)
  var height = param(params, 'h', 510)
  var radius = param(params, 'radius', height <= 140 ? 14 : 24)
  var compact = param(params, 'compact', height <= 140 ? 1 : 0) === 1
  var motion = params.get('motion') !== '0'
  var copy = COPY[page] || COPY.frost

  var stage = document.createElement('div')
  stage.className = 'stage'
  var title = document.createElement('div')
  title.className = 'preview-title'
  title.textContent = page.toUpperCase() + ' · ' + skinId
  var card = document.createElement('div')
  card.className = 'mock-composer' + (compact ? ' compact' : '')
  card.id = 'composer'
  card.style.width = width + 'px'
  card.style.height = height + 'px'
  card.style.borderRadius = radius + 'px'
  var content = document.createElement('div')
  content.className = 'mock-content'
  var label = document.createElement('div')
  label.className = 'mock-label'
  label.appendChild(document.createElement('i'))
  var labelText = document.createElement('span')
  labelText.textContent = copy[0]
  label.appendChild(labelText)
  var prompt = document.createElement('div')
  prompt.className = 'mock-prompt'
  var text = copy[1]
  var splitAt = Math.ceil(text.length * 0.52)
  prompt.textContent = text.slice(0, splitAt)
  var caret = document.createElement('span')
  caret.className = 'caret-ice'
  prompt.appendChild(caret)
  prompt.appendChild(document.createTextNode(text.slice(splitAt)))
  var toolbar = document.createElement('div')
  toolbar.className = 'mock-toolbar'
  function tool(className, textContent) {
    var node = document.createElement('span')
    node.className = className
    node.textContent = textContent
    return node
  }
  toolbar.appendChild(tool('mock-avatar', ''))
  toolbar.appendChild(tool('mock-tool plus', '+'))
  toolbar.appendChild(tool('mock-tool', '◎ Search'))
  toolbar.appendChild(tool('mock-tool', '✧ Think'))
  var proTool = tool('mock-tool', 'Pro ⌄')
  proTool.style.marginLeft = 'auto'
  toolbar.appendChild(proTool)
  toolbar.appendChild(tool('mock-tool send', '↑'))
  content.appendChild(label)
  content.appendChild(prompt)
  content.appendChild(toolbar)
  card.appendChild(content)
  stage.appendChild(title)
  stage.appendChild(card)
  document.body.appendChild(stage)

  var material = window.OrcaSkinV2Materials && window.OrcaSkinV2Materials[skinId]
  var options = {
    skin: skinId,
    theme: 'dark',
    motion: motion,
    reducedMotion: false,
    strength: param(params, 'strength', 0.6),
    speed: param(params, 'speed', 0.35),
    density: param(params, 'density', 0.55),
    glow: param(params, 'glow', 0.45),
    colors: {
      primary: params.get('primary') || (COLORS[page] && COLORS[page].primary),
      secondary: params.get('secondary') || (COLORS[page] && COLORS[page].secondary)
    },
    width: width,
    height: height,
    radius: radius,
    tuning: {}
  }
  window.__harness = { skin: skinId, options: options, card: card, ready: false, error: null }
  if (!material || typeof material.create !== 'function') {
    window.__harness.error = 'missing material ' + skinId
    return
  }
  try {
    window.__skinController = material.create(card, options)
    var pointer = (params.get('pointer') || '').split(',').map(Number)
    if (pointer.length === 2 && isFinite(pointer[0]) && isFinite(pointer[1])) {
      window.__skinController.setPointer(pointer[0], pointer[1])
    }
    window.__harness.ready = true
  } catch (error) {
    window.__harness.error = String(error && error.stack ? error.stack : error)
  }
})()
