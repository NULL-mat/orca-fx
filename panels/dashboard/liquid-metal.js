/*
 * Liquid Metal runtime.
 *
 * A classic script on purpose: the Token Lens panel is loaded from a file://
 * URL, where ES modules are blocked, and the CDP injector evaluates this file
 * as a string inside Orca's renderer. It defines `window.OrcaLiquidMetal`.
 *
 * Design:
 *   - One WebGL2 context per host, and one full-stage fragment shader that
 *     evaluates every node. Components never get their own context or loop.
 *   - The metal is a procedural environment reflection (fbm studio bands +
 *     specular + Fresnel + dispersion + liquid warp), not a CSS gradient.
 *   - Text and icon shapes are rasterised into one mask texture; the shader
 *     keeps their anti-aliased outline and reflects the metal inside it.
 *   - When WebGL2 is unavailable the same node list is rendered as an SVG
 *     filter (feTurbulence + feSpecularLighting + feDisplacementMap). That is
 *     still a specular metal, not a plain gradient.
 *   - Every entry point is silent on failure; `dispose()` removes listeners,
 *     observers, the context and the DOM it created.
 */
;(function (root) {
  'use strict'

  var VERSION = 1
  var MAX_NODES = 8
  var orcaRetryTimer = 0
  var orcaRetryOptions = null
  var COMPONENT_KIND = {
    button: 0,
    badge: 0,
    circle: 1,
    text: 2,
    icon: 3,
    plain: 4
  }
  var DEFAULT_ACCENT = '#9fd3ff'
  var DEFAULT_MATERIAL = {
    id: 'liquid-silver',
    base: '#d9e2ec',
    deep: '#46525f',
    tintA: '#9fd3ff',
    tintB: '#cfc0ff',
    highlight: '#ffffff',
    roughness: 0.26,
    dispersion: 0.2
  }

  /*
   * Self-contained material table. The Token Lens worker uses the typed table
   * in `src/ui/liquid-metal.ts`; the parity test loads both and compares them,
   * so the injected page never needs to fetch plugin TypeScript at runtime.
   */
  var MATERIALS = [
    { id: 'liquid-silver', base: '#d9e2ec', deep: '#46525f', tintA: '#9fd3ff', tintB: '#cfc0ff', highlight: '#ffffff', roughness: 0.26, dispersion: 0.2 },
    { id: 'mirror-chrome', base: '#eef2f7', deep: '#2b3442', tintA: '#bfe6ff', tintB: '#e8d8ff', highlight: '#ffffff', roughness: 0.1, dispersion: 0.16 },
    { id: 'color-chrome', base: '#dfe7f5', deep: '#3b2a5a', tintA: '#7db9ff', tintB: '#ff9ad5', highlight: '#ffffff', roughness: 0.18, dispersion: 0.68 },
    { id: 'titanium', base: '#b8b2a8', deep: '#4b4640', tintA: '#d9c7a8', tintB: '#a8c4d4', highlight: '#fbf7ef', roughness: 0.5, dispersion: 0.12 },
    { id: 'liquid-gold', base: '#f2cf7a', deep: '#6b4a12', tintA: '#ffe9a8', tintB: '#ffb347', highlight: '#fff8df', roughness: 0.24, dispersion: 0.22 },
    { id: 'dark-metal', base: '#6f7784', deep: '#14181f', tintA: '#8fb6d9', tintB: '#b39ddb', highlight: '#e8edf5', roughness: 0.42, dispersion: 0.18 },
    { id: 'brushed-metal', base: '#c3c8cf', deep: '#59616b', tintA: '#dfe6ee', tintB: '#aab4c0', highlight: '#ffffff', roughness: 0.72, dispersion: 0.08 },
    { id: 'aurora-metal', base: '#cfe3ee', deep: '#24424f', tintA: '#7cf0d0', tintB: '#b18cff', highlight: '#f2fffb', roughness: 0.3, dispersion: 0.55 }
  ]

  var DEFAULTS = {
    enabled: true,
    component: 'circle',
    material: 'liquid-silver',
    surface: 'border',
    glow: true,
    reflection: true,
    cursorReflection: true,
    neighborReflection: true,
    deform: true,
    motion: 'ring-sweep',
    trigger: 'always',
    reflectionStrength: 0.78,
    highlightBrightness: 0.9,
    roughness: 0.28,
    edgeThickness: 1.6,
    glowRange: 16,
    dispersion: 0.28,
    flowSpeed: 1,
    deformStrength: 0.45,
    neighborDistance: 56,
    cursorRange: 120
  }

  function getMaterial(id) {
    for (var i = 0; i < MATERIALS.length; i += 1) {
      if (MATERIALS[i].id === id) return MATERIALS[i]
    }
    return MATERIALS[0]
  }

  var VERTEX_SOURCE = [
    '#version 300 es',
    'in vec2 aPos;',
    'out vec2 vUv;',
    'void main() {',
    '  vUv = aPos * 0.5 + 0.5;',
    '  gl_Position = vec4(aPos, 0.0, 1.0);',
    '}'
  ].join('\n')

  var FRAGMENT_SOURCE = [
    '#version 300 es',
    'precision highp float;',
    'in vec2 vUv;',
    'out vec4 fragColor;',
    '',
    'uniform vec2 uResolution;',
    'uniform float uTime;',
    'uniform vec2 uPointer;',
    'uniform float uPointerActive;',
    'uniform float uReduced;',
    'uniform float uActive;',
    '',
    'uniform int uNodeCount;',
    'uniform vec4 uRect[8];',
    'uniform float uRadius[8];',
    'uniform float uKind[8];',
    'uniform float uSelected[8];',
    'uniform float uHover[8];',
    'uniform float uPress[8];',
    'uniform vec4 uPlain[8];',
    '',
    'uniform vec4 uBase;',
    'uniform vec4 uDeep;',
    'uniform vec4 uTintA;',
    'uniform vec4 uTintB;',
    'uniform vec4 uHighlight;',
    'uniform vec4 uAccent;',
    '',
    'uniform float uReflection;',
    'uniform float uHighlightAmount;',
    'uniform float uRoughness;',
    'uniform float uDispersion;',
    'uniform float uEdge;',
    'uniform float uGlow;',
    'uniform float uDeform;',
    'uniform float uNeighbor;',
    'uniform float uCursorRange;',
    'uniform float uFlow;',
    'uniform float uGlowOn;',
    'uniform float uReflectionOn;',
    'uniform float uCursorOn;',
    'uniform float uNeighborOn;',
    'uniform int uSurface;',
    'uniform int uMotion;',
    'uniform sampler2D uMask;',
    '',
    'const float PI = 3.14159265359;',
    '',
    'float hash21(vec2 p) {',
    '  p = fract(p * vec2(123.34, 456.21));',
    '  p += dot(p, p + 45.32);',
    '  return fract(p.x * p.y);',
    '}',
    '',
    'float noise2(vec2 p) {',
    '  vec2 i = floor(p);',
    '  vec2 f = fract(p);',
    '  vec2 u = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),',
    '             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);',
    '}',
    '',
    'float fbm(vec2 p) {',
    '  float v = 0.0;',
    '  float a = 0.5;',
    '  for (int i = 0; i < 3; i++) {',
    '    v += a * noise2(p);',
    '    p = p * 2.02 + 11.7;',
    '    a *= 0.5;',
    '  }',
    '  return v;',
    '}',
    '',
    'float sdRoundBox(vec2 p, vec2 b, float r) {',
    '  vec2 q = abs(p) - b + r;',
    '  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;',
    '}',
    '',
    '// Procedural studio reflection: soft bands plus a hard moving specular',
    '// streak. Roughness widens the streak and softens the bands.',
    'vec3 studio(vec3 R, float t) {',
    '  vec2 p = R.xy * 2.6;',
    '  p += vec2(t * 0.17, -t * 0.11);',
    '  float bands = fbm(p + vec2(0.0, R.y * 1.6));',
    '  float bandEdge = smoothstep(0.08, 0.92, bands);',
    '  float streak = pow(max(0.0, sin(R.y * 6.2 + bands * 2.4 + t * 0.9)), 26.0);',
    '  vec3 col = mix(uDeep.rgb, uBase.rgb, bandEdge);',
    '  col = mix(col, uHighlight.rgb, streak * (0.5 + 0.4 * (1.0 - uRoughness)));',
    '  float fringe = pow(1.0 - abs(R.z), 3.0) * uDispersion;',
    '  col += uTintA.rgb * fringe * 0.55;',
    '  col += uTintB.rgb * pow(clamp(bands, 0.0, 1.0), 3.0) * uDispersion * 0.3;',
    '  return col;',
    '}',
    '',
    'void main() {',
    '  vec2 pixel = vec2(vUv.x * uResolution.x, (1.0 - vUv.y) * uResolution.y);',
    '  float t = (uReduced > 0.5 || uMotion == 0) ? 0.0 : uTime * uFlow;',
    '  float pointerDist = distance(pixel, uPointer);',
    '  float pointerInf = (1.0 - smoothstep(0.0, max(1.0, uCursorRange), pointerDist)) * uPointerActive;',
    '  vec2 warp = vec2(',
    '    fbm(pixel * 0.045 + vec2(t * 0.2, 0.0)),',
    '    fbm(pixel * 0.045 + vec2(7.3, -t * 0.17))',
    '  ) - 0.5;',
    '  vec2 warped = pixel + warp * (2.0 + 18.0 * uDeform * pointerInf);',
    '  vec3 color = vec3(0.0);',
    '  float alpha = 0.0;',
    '  float aa = 1.0;',
    '',
    '  for (int i = 0; i < 8; i++) {',
    '    if (i >= uNodeCount) break;',
    '    vec4 rect = uRect[i];',
    '    vec2 halfSize = rect.zw * 0.5;',
    '    vec2 center = rect.xy + halfSize;',
    '    vec2 p = warped - center;',
    '    float kind = uKind[i];',
    '    float alphaMask = 1.0;',
    '    float glyphEdge = 0.0;',
    '    float sd;',
    '    if (kind < 0.5) {',
    '      sd = sdRoundBox(p, halfSize, uRadius[i]);',
    '    } else if (kind < 1.5) {',
    '      sd = length(p) - min(halfSize.x, halfSize.y);',
    '    } else if (kind < 3.5) {',
    '      // The mask is one stage-sized atlas, not a per-node texture: sample',
    '      // it in stage space so a glyph keeps its size and position.',
    '      vec2 muv = pixel / uResolution;',
    '      alphaMask = texture(uMask, muv).a;',
    '      // Border needs an actual glyph outline. Erode the mask by the edge',
    '      // width and keep the difference: the result is a band hugging the',
    '      // glyph, so "border" is visibly thinner than "full".',
    '      vec2 texel = vec2(1.0 / max(uResolution.x, 1.0), 1.0 / max(uResolution.y, 1.0));',
    '      float ew = max(0.5, uEdge);',
    '      float e0 = texture(uMask, muv - vec2(ew * texel.x, 0.0)).a;',
    '      float e1 = texture(uMask, muv + vec2(ew * texel.x, 0.0)).a;',
    '      float e2 = texture(uMask, muv - vec2(0.0, ew * texel.y)).a;',
    '      float e3 = texture(uMask, muv + vec2(0.0, ew * texel.y)).a;',
    '      float eroded = min(min(e0, e1), min(e2, e3));',
    '      glyphEdge = clamp(alphaMask - eroded, 0.0, 1.0);',
    '      sd = sdRoundBox(p, halfSize, uRadius[i]);',
    '    } else {',
    '      sd = sdRoundBox(p, halfSize, uRadius[i]);',
    '      alphaMask = 0.0;',
    '    }',
    '',
    '    float outer = 1.0 - smoothstep(0.0, aa, sd);',
    '    float inner = 1.0 - smoothstep(0.0, aa, sd + max(0.5, uEdge));',
    '    float ring = clamp(outer - inner, 0.0, 1.0);',
    '',
    '    // Bevel normal: the mask gradient for glyphs, the SDF gradient for shapes.',
    '    vec2 grad;',
    '    if (kind > 1.5 && kind < 3.5) {',
    '      vec2 muv = pixel / uResolution;',
    '      float ax = texture(uMask, muv + vec2(1.0 / max(uResolution.x, 1.0), 0.0)).a;',
    '      float ay = texture(uMask, muv + vec2(0.0, 1.0 / max(uResolution.y, 1.0))).a;',
    '      grad = vec2(ax - alphaMask, ay - alphaMask) * 6.0;',
    '    } else {',
    '      float gx = sdRoundBox(p + vec2(1.0, 0.0), halfSize, uRadius[i]) - sd;',
    '      float gy = sdRoundBox(p + vec2(0.0, 1.0), halfSize, uRadius[i]) - sd;',
    '      grad = vec2(gx, gy) * 2.0;',
    '    }',
    '    vec3 N = normalize(vec3(-grad, 1.2));',
    '    vec3 V = vec3(0.0, 0.0, 1.0);',
    '',
    '    // Light direction: motion + the pointer bending the reflection.',
    '    float angle = 0.0;',
    '    if (uMotion == 1) angle = t * 0.6;',
    '    else if (uMotion == 2) angle = atan(p.y, p.x) + t * 1.1;',
    '    else if (uMotion == 3) angle = sin(p.x * 0.03 + t * 1.3) * 1.2;',
    '    if (uCursorOn > 0.5 && uPointerActive > 0.5) {',
    '      vec2 toPointer = normalize(uPointer - center + vec2(0.0001));',
    '      angle = mix(angle, atan(toPointer.y, toPointer.x), 0.65 * pointerInf);',
    '    }',
    '    vec3 L = normalize(vec3(cos(angle) * 0.75, sin(angle) * 0.75, 0.9));',
    '    vec3 H = normalize(L + V);',
    '    float ndh = max(dot(N, H), 0.0);',
    '    float shininess = mix(240.0, 16.0, uRoughness);',
    '    float spec = pow(ndh, shininess) * uHighlightAmount;',
    '    float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0);',
    '',
    '    // Neighbour reflection: a soft, distance-attenuated tint from every',
    '    // other node, so adjacent components visibly reflect into the metal.',
    '    // The whole tint is gated by uNeighborOn: the switch must be able to',
    '    // turn the reflection off, not just hide its slider.',
    '    vec3 neighbourTint = vec3(0.0);',
    '    for (int j = 0; j < 8; j++) {',
    '      if (j >= uNodeCount) break;',
    '      if (j == i) continue;',
    '      vec2 oc = uRect[j].xy + uRect[j].zw * 0.5;',
    '      float d = max(0.0, distance(pixel, oc) - length(uRect[j].zw) * 0.4);',
    '      float f = 1.0 - smoothstep(0.0, max(1.0, uNeighbor), d);',
    '      neighbourTint += uTintA.rgb * f * 0.35 + uBase.rgb * f * 0.1;',
    '    }',
    '    neighbourTint *= uNeighborOn;',
    '',
    '    vec3 col;',
    '    if (kind > 3.5) {',
    '      // Plain card: dark surface plus the reflection metal neighbours cast.',
    '      col = uPlain[i].rgb;',
    '      col += neighbourTint * 0.22 * (0.35 + fres);',
    '      col += uHighlight.rgb * spec * 0.12;',
    '    } else {',
    '      vec3 R = reflect(-V, N);',
    '      R.xy += warp * (0.35 + uDeform * 1.4 * pointerInf);',
    '      vec3 env = studio(R, t);',
    '      vec3 metal = mix(uDeep.rgb * 0.55, env, uReflection * uReflectionOn);',
    '      metal += uHighlight.rgb * spec;',
    '      metal += uHighlight.rgb * (0.14 * uHover[i] + 0.26 * uPress[i]) * (0.3 + 0.7 * spec);',
    '      metal += uTintA.rgb * (0.06 * uHover[i] + 0.12 * uPress[i]) * fres;',
    '      metal += uTintA.rgb * fres * uDispersion * 0.45;',
    '      metal += uTintB.rgb * pow(fres, 3.0) * uDispersion * 0.2;',
    '      metal += neighbourTint * fres * 0.5;',
    '      metal *= 1.0 - 0.35 * uDeform * pointerInf * smoothstep(0.0, 18.0, abs(sd));',
    '      col = metal;',
    '    }',
    '',
    '    float surface;',
    '    if (kind > 3.5) {',
    '      surface = outer;',
    '    } else if (kind > 1.5 && kind < 3.5) {',
    '      surface = uSurface == 2 ? clamp(spec * 1.8 + fres * 0.6, 0.0, 1.0)',
    '        : (uSurface == 0 ? glyphEdge : 1.0);',
    '    } else if (uSurface == 0) {',
    '      surface = min(1.0, ring * (1.0 + 0.35 * uPress[i]));',
    '    } else if (uSurface == 1) {',
    '      surface = outer;',
    '    } else {',
    '      surface = ring * clamp(spec * 1.8 + fres * 0.6, 0.0, 1.0);',
    '    }',
    '    float shape = (kind > 1.5 && kind < 3.5) ? alphaMask * surface * outer : surface;',
    '',
    '    float glow = 0.0;',
    '    if (uGlowOn > 0.5 && uActive > 0.5) {',
    '      glow = (1.0 - smoothstep(0.0, max(1.0, uGlow), max(sd, 0.0))) * step(0.0, sd);',
    '    }',
    '',
    '    if (uSelected[i] > 0.5 && uActive > 0.5) {',
    '      float sel = 1.0 - smoothstep(0.0, 1.5, abs(sd - 3.0));',
    '      color += uAccent.rgb * sel * 0.55;',
    '      alpha = max(alpha, sel * 0.45);',
    '    }',
    '',
    '    float a = clamp(shape * uActive, 0.0, 1.0);',
    '    color += col * a + uHighlight.rgb * glow * 0.25;',
    '    alpha = clamp(alpha + a + glow * 0.35, 0.0, 1.0);',
    '  }',
    '',
    '  fragColor = vec4(color, alpha);',
    '}'
  ].join('\n')

  function clamp(value, min, max, fallback) {
    var number = Number(value)
    if (!isFinite(number)) return fallback
    return Math.min(max, Math.max(min, number))
  }

  function hexToRgba(hex, fallback) {
    var value = String(hex || '').trim()
    if (/^#[0-9a-f]{3}$/i.test(value)) {
      value =
        '#' +
        value[1] +
        value[1] +
        value[2] +
        value[2] +
        value[3] +
        value[3]
    }
    var match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value)
    if (!match) return fallback
    return [
      parseInt(match[1], 16) / 255,
      parseInt(match[2], 16) / 255,
      parseInt(match[3], 16) / 255,
      1
    ]
  }

  /**
   * Accept either a CSS hex colour or an already-normalised rgba array.
   * `normalizeMaterial` is called with its own output when a config update
   * omits the material, so it must be idempotent instead of resetting a
   * valid material to the default silver.
   */
  function colorToRgba(value, fallback) {
    if (Array.isArray(value) && value.length >= 3) {
      return [
        clamp(value[0], 0, 1, fallback[0]),
        clamp(value[1], 0, 1, fallback[1]),
        clamp(value[2], 0, 1, fallback[2]),
        1
      ]
    }
    return hexToRgba(value, fallback)
  }

  function normalizeMaterial(material) {
    var source = material && typeof material === 'object' ? material : {}
    return {
      id: typeof source.id === 'string' ? source.id : DEFAULT_MATERIAL.id,
      base: colorToRgba(source.base, hexToRgba(DEFAULT_MATERIAL.base, [0.85, 0.89, 0.93, 1])),
      deep: colorToRgba(source.deep, hexToRgba(DEFAULT_MATERIAL.deep, [0.27, 0.32, 0.37, 1])),
      tintA: colorToRgba(source.tintA, hexToRgba(DEFAULT_MATERIAL.tintA, [0.62, 0.83, 1, 1])),
      tintB: colorToRgba(source.tintB, hexToRgba(DEFAULT_MATERIAL.tintB, [0.81, 0.75, 1, 1])),
      highlight: colorToRgba(
        source.highlight,
        hexToRgba(DEFAULT_MATERIAL.highlight, [1, 1, 1, 1])
      ),
      roughness: clamp(source.roughness, 0, 1, DEFAULT_MATERIAL.roughness),
      dispersion: clamp(source.dispersion, 0, 1, DEFAULT_MATERIAL.dispersion)
    }
  }

  function normalizeConfig(config) {
    var source = config && typeof config === 'object' ? config : {}
    var surface = ['border', 'full', 'highlight'].indexOf(source.surface) >= 0 ? source.surface : 'border'
    var motion =
      ['static', 'flow', 'ring-sweep', 'wave'].indexOf(source.motion) >= 0
        ? source.motion
        : 'ring-sweep'
    return {
      enabled: source.enabled !== false,
      component: typeof source.component === 'string' ? source.component : 'circle',
      material: typeof source.material === 'string' ? source.material : DEFAULT_MATERIAL.id,
      surface: surface,
      glow: source.glow !== false,
      reflection: source.reflection !== false,
      cursorReflection: source.cursorReflection !== false,
      neighborReflection: source.neighborReflection !== false,
      deform: source.deform !== false,
      motion: motion,
      trigger: typeof source.trigger === 'string' ? source.trigger : 'always',
      reflectionStrength: clamp(source.reflectionStrength, 0, 1, 0.78),
      highlightBrightness: clamp(source.highlightBrightness, 0, 1, 0.9),
      roughness: clamp(source.roughness, 0, 1, 0.28),
      edgeThickness: clamp(source.edgeThickness, 0, 8, 1.6),
      glowRange: clamp(source.glowRange, 0, 48, 16),
      dispersion: clamp(source.dispersion, 0, 1, 0.28),
      flowSpeed: clamp(source.flowSpeed, 0.1, 2.5, 1),
      deformStrength: clamp(source.deformStrength, 0, 1, 0.45),
      neighborDistance: clamp(source.neighborDistance, 0, 160, 56),
      cursorRange: clamp(source.cursorRange, 0, 240, 120)
    }
  }

  function normalizeNode(node, index) {
    var rect = node && node.rect ? node.rect : {}
    var x = Number(rect.x) || 0
    var y = Number(rect.y) || 0
    var w = Math.max(1, Number(rect.w) || 1)
    var h = Math.max(1, Number(rect.h) || 1)
    var kind = node && COMPONENT_KIND[node.kind] !== undefined ? COMPONENT_KIND[node.kind] : 0
    return {
      id: (node && node.id) || 'node-' + index,
      kind: kind,
      rect: { x: x, y: y, w: w, h: h },
      radius: clamp(node && node.radius, 0, Math.min(w, h) / 2, Math.min(w, h) / 2),
      text: node && typeof node.text === 'string' ? node.text.slice(0, 64) : '',
      font: node && typeof node.font === 'string' ? node.font : '',
      path: node && typeof node.path === 'string' ? node.path : '',
      selected: Boolean(node && node.selected),
      hovered: Boolean(node && node.hovered),
      pressed: Boolean(node && node.pressed)
    }
  }

  function normalizeNodes(nodes) {
    var list = Array.isArray(nodes) ? nodes.slice(0, MAX_NODES) : []
    return list.map(normalizeNode)
  }

  function escapeXml(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
  }

  /** Accept either a CSS colour string or an already-normalised rgba array. */
  function cssColor(value, fallback) {
    if (typeof value === 'string' && value.trim()) return value
    if (Array.isArray(value) && value.length >= 3) {
      return (
        'rgb(' +
        Math.round(Number(value[0]) * 255) +
        ' ' +
        Math.round(Number(value[1]) * 255) +
        ' ' +
        Math.round(Number(value[2]) * 255) +
        ')'
      )
    }
    return fallback
  }

  /**
   * SVG fallback. Kept as a pure string builder so tests can inspect it
   * without a DOM. It deliberately uses feTurbulence + feSpecularLighting +
   * feDisplacementMap: a flat gradient would not be a metal.
   */
  function buildFallbackSvg(nodes, config, material, options) {
    var opts = options || {}
    var cfg = normalizeConfig(config)
    var sourceMaterial = material || getMaterial(cfg.material)
    var width = Math.max(1, Number(opts.width) || 600)
    var height = Math.max(1, Number(opts.height) || 320)
    var reduced = Boolean(opts.reducedMotion) || cfg.motion === 'static'
    var uid = 'lm' + Math.random().toString(36).slice(2, 9)
    var theme =
      opts.theme === 'light' || opts.theme === 'dark'
        ? opts.theme
        : detectTheme(opts.host)
    var base = cssColor(sourceMaterial && sourceMaterial.base, DEFAULT_MATERIAL.base)
    var deepSource = sourceMaterial && sourceMaterial.deep
    var deep =
      theme === 'light'
        ? cssColor(
            themedDeep(colorToRgba(deepSource, [0.2, 0.22, 0.25, 1]), 'light'),
            DEFAULT_MATERIAL.deep
          )
        : cssColor(deepSource, DEFAULT_MATERIAL.deep)
    var tintA = cssColor(sourceMaterial && sourceMaterial.tintA, DEFAULT_MATERIAL.tintA)
    var tintB = cssColor(sourceMaterial && sourceMaterial.tintB, DEFAULT_MATERIAL.tintB)
    var highlight = cssColor(sourceMaterial && sourceMaterial.highlight, DEFAULT_MATERIAL.highlight)
    var stops = [
      [0, deep],
      [8, base],
      [16, highlight],
      [27, base],
      [38, deep],
      [49, base],
      [58, highlight],
      [69, tintA],
      [78, base],
      [88, deep],
      [94, tintB],
      [100, base]
    ]
      .map(function (stop) {
        // Dispersion controls how strongly the two tint bands appear; at 0
        // the gradient stays neutral metal instead of always showing colour.
        var opacity =
          stop[0] === 69 || stop[0] === 94
            ? Math.min(1, 0.18 + cfg.dispersion * 0.8)
            : 0.9 + (stop[0] % 7) * 0.01
        return (
          '<stop offset="' +
          stop[0] +
          '%" stop-color="' +
          escapeXml(stop[1]) +
          '" stop-opacity="' +
          opacity.toFixed(2) +
          '"/>'
        )
      })
      .join('')

    var animatedStops = reduced
      ? ''
      : '<animateTransform attributeName="gradientTransform" type="rotate" from="0 0.5 0.5" to="360 0.5 0.5" dur="' +
        ((cfg.motion === 'wave' ? 7 : 9) / Math.max(0.1, cfg.flowSpeed)).toFixed(2) +
        's" repeatCount="indefinite"/>'
    var animatedNoise = reduced
      ? ''
      : '<animate attributeName="baseFrequency" dur="11s" repeatCount="indefinite" values="0.014 0.042;0.03 0.022;0.014 0.042"/>'
    var animatedLight = reduced
      ? ''
      : '<animate attributeName="azimuth" dur="13s" repeatCount="indefinite" values="235;305;235"/>'
    // Match the WebGL path: `deform` off leaves only the small base warp, so
    // the deform-strength slider cannot keep displacing the surface.
    var deformScale = (2 + (cfg.deform ? cfg.deformStrength * 10 : 0)).toFixed(2)
    var surfaceScale = (1 + cfg.reflectionStrength * 7).toFixed(2)
    var specConstant = (1.2 + cfg.highlightBrightness * 1.8).toFixed(2)
    var specExponent = Math.round(12 + (1 - cfg.roughness) * 70)
    var edge = Math.max(0.6, cfg.edgeThickness)
    var glowOpacity = cfg.glow ? Math.min(0.65, 0.12 + cfg.glowRange / 80) : 0
    var pointerRadius = cfg.cursorReflection
      ? Math.max(6, Math.min(120, cfg.cursorRange * 0.3 + cfg.glowRange * 0.3))
      : 0
    var kindNames = ['button', 'circle', 'text', 'icon', 'plain']

    var shapes = normalizeNodes(nodes)
      .map(function (node, index) {
        var rect = node.rect
        var x = rect.x.toFixed(2)
        var y = rect.y.toFixed(2)
        var w = rect.w.toFixed(2)
        var h = rect.h.toFixed(2)
        var r = node.radius.toFixed(2)
        var name = kindNames[node.kind] || 'button'
        var label = node.text || ''
        var common =
          'class="lm-node lm-node--' +
          name +
          '" data-lm-node="' +
          escapeXml(node.id) +
          '"'
        // Environment reflection off: keep the deep flat tone and specular
        // lighting, but drop the moving gradient (matches the WebGL path,
        // which mixes toward `deep * 0.55` when reflection is disabled).
        var metalPaintColor = cfg.reflection
          ? 'url(#' + uid + '-grad)'
          : escapeXml(deep)
        var paint =
          'fill="' + metalPaintColor + '" filter="url(#' + uid + '-metal)"'
        var strokePaint =
          'fill="none" stroke="' + metalPaintColor + '" stroke-width="' + edge + '" filter="url(#' + uid + '-metal)"'
        var glow =
          glowOpacity > 0
            ? '<rect x="' +
              x +
              '" y="' +
              y +
              '" width="' +
              w +
              '" height="' +
              h +
              '" rx="' +
              r +
              '" fill="' +
              escapeXml(highlight) +
              '" opacity="' +
              glowOpacity.toFixed(2) +
              '" filter="url(#' +
              uid +
              '-blur)"/>'
            : ''
        var interaction =
          node.hovered || node.pressed
            ? '<rect x="' +
              x +
              '" y="' +
              y +
              '" width="' +
              w +
              '" height="' +
              h +
              '" rx="' +
              r +
              '" fill="' +
              escapeXml(highlight) +
              '" opacity="' +
              (node.pressed ? '0.22' : '0.12') +
              '" filter="url(#' +
              uid +
              '-blur)"/>'
            : ''
        var body = ''
        // Glyphs can be filled (full), outlined (border) or reduced to a
        // specular highlight. Without the stroke branch, border and full were
        // identical for text and icons.
        var glyphPaint = cfg.surface === 'border' ? strokePaint : paint
        var glyphOpacity = cfg.surface === 'highlight' ? ' opacity="0.72"' : ''
        if (name === 'text') {
          var fontSize = Math.max(10, Number(label ? rect.h * 0.72 : rect.h * 0.5))
          body =
            '<text x="' +
            (rect.x + rect.w / 2).toFixed(2) +
            '" y="' +
            (rect.y + rect.h / 2).toFixed(2) +
            '" text-anchor="middle" dominant-baseline="central" font-size="' +
            fontSize.toFixed(2) +
            '" font-weight="700" ' +
            glyphPaint +
            glyphOpacity +
            '>' +
            escapeXml(label || 'Metal') +
            '</text>'
        } else if (name === 'icon') {
          var scale = Math.min(rect.w, rect.h) / 24
          body =
            '<path d="' +
            escapeXml(node.path || 'M12 2l2.2 6.2L21 10l-5.4 3.6L17.8 21 12 17.2 6.2 21l2.2-7.4L3 10l6.8-1.8z') +
            '" transform="translate(' +
            (rect.x + rect.w / 2 - 12 * scale).toFixed(2) +
            ' ' +
            (rect.y + rect.h / 2 - 12 * scale).toFixed(2) +
            ') scale(' +
            scale.toFixed(3) +
            ')" ' +
            glyphPaint +
            glyphOpacity +
            '/>'
        } else if (name === 'plain') {
          var neighbourOpacity = cfg.neighborReflection
            ? Math.min(0.65, 0.2 + cfg.neighborDistance / 200)
            : 0
          body =
            '<rect x="' +
            x +
            '" y="' +
            y +
            '" width="' +
            w +
            '" height="' +
            h +
            '" rx="' +
            r +
            '" fill="#10141b" stroke="' +
            escapeXml(tintA) +
            '" stroke-opacity="0.35"/>' +
            (neighbourOpacity > 0
              ? '<rect x="' +
                x +
                '" y="' +
                y +
                '" width="' +
                w +
                '" height="' +
                h +
                '" rx="' +
                r +
                '" fill="url(#' +
                uid +
                '-neighbour)" opacity="' +
                neighbourOpacity.toFixed(2) +
                '"/>'
              : '')
        } else if (cfg.surface === 'border') {
          body =
            '<rect x="' +
            x +
            '" y="' +
            y +
            '" width="' +
            w +
            '" height="' +
            h +
            '" rx="' +
            r +
            '" ' +
            strokePaint +
            '/>'
        } else {
          body =
            '<rect x="' +
            x +
            '" y="' +
            y +
            '" width="' +
            w +
            '" height="' +
            h +
            '" rx="' +
            r +
            '" ' +
            paint +
            (cfg.surface === 'highlight' ? ' opacity="0.72"' : '') +
            '/>'
        }
        var selected = node.selected
          ? '<rect x="' +
            (rect.x - 4).toFixed(2) +
            '" y="' +
            (rect.y - 4).toFixed(2) +
            '" width="' +
            (rect.w + 8).toFixed(2) +
            '" height="' +
            (rect.h + 8).toFixed(2) +
            '" rx="' +
            (node.radius + 4).toFixed(2) +
            '" fill="none" stroke="' +
            escapeXml(String(opts.accent || DEFAULT_ACCENT)) +
            '" stroke-width="1" stroke-dasharray="3 3" opacity="0.8"/>'
          : ''
        return '<g ' + common + '>' + glow + interaction + body + selected + '</g>'
      })
      .join('')

    return (
      '<svg class="lm-fallback-svg" xmlns="http://www.w3.org/2000/svg" width="' +
      width +
      '" height="' +
      height +
      '" viewBox="0 0 ' +
      width +
      ' ' +
      height +
      '" aria-hidden="true" focusable="false">' +
      '<defs>' +
      '<linearGradient id="' +
      uid +
      '-grad" x1="0" y1="0" x2="1" y2="1">' +
      stops +
      animatedStops +
      '</linearGradient>' +
      '<radialGradient id="' +
      uid +
      '-neighbour" cx="0.5" cy="0.5" r="0.6">' +
      '<stop offset="0%" stop-color="' +
      escapeXml(tintA) +
      '" stop-opacity="0.55"/>' +
      '<stop offset="100%" stop-color="' +
      escapeXml(tintA) +
      '" stop-opacity="0"/>' +
      '</radialGradient>' +
      '<filter id="' +
      uid +
      '-blur" x="-40%" y="-40%" width="180%" height="180%">' +
      '<feGaussianBlur stdDeviation="' +
      (4 + cfg.glowRange * 0.2).toFixed(2) +
      '"/>' +
      '</filter>' +
      '<filter id="' +
      uid +
      '-metal" x="-40%" y="-40%" width="180%" height="180%">' +
      '<feTurbulence type="fractalNoise" baseFrequency="0.014 0.042" numOctaves="3" seed="11" result="noise">' +
      animatedNoise +
      '</feTurbulence>' +
      '<feDisplacementMap in="SourceGraphic" in2="noise" scale="' +
      deformScale +
      '" xChannelSelector="R" yChannelSelector="G" result="warped"/>' +
      '<feSpecularLighting in="noise" surfaceScale="' +
      surfaceScale +
      '" specularConstant="' +
      specConstant +
      '" specularExponent="' +
      specExponent +
      '" lighting-color="' +
      escapeXml(highlight) +
      '" result="spec">' +
      '<feDistantLight azimuth="235" elevation="42">' +
      animatedLight +
      '</feDistantLight>' +
      '</feSpecularLighting>' +
      '<feComposite in="spec" in2="warped" operator="in" result="specIn"/>' +
      '<feBlend in="warped" in2="specIn" mode="screen" result="metal"/>' +
      '<feComposite in="metal" in2="SourceGraphic" operator="in"/>' +
      '</filter>' +
      '</defs>' +
      shapes +
      '<circle class="lm-pointer" cx="0" cy="0" r="' +
      pointerRadius.toFixed(1) +
      '" fill="' +
      escapeXml(highlight) +
      '" opacity="0" filter="url(#' +
      uid +
      '-blur)"/>' +
      '</svg>'
    )
  }

  function createFallbackHandle(options, reason) {
    var opts = options || {}
    var host = opts.fallbackContainer || (opts.canvas && opts.canvas.parentElement)
    var nodes = normalizeNodes(opts.nodes)
    var config = normalizeConfig(opts.config)
    var material = normalizeMaterial(opts.material || getMaterial(config.material))
    var paused = false
    var disposed = false
    var pointer = { x: 0, y: 0, active: false }
    var frames = 0
    var theme =
      opts.theme === 'light' || opts.theme === 'dark' ? opts.theme : detectTheme(host)

    function size() {
      if (!host || !host.getBoundingClientRect) return { width: 600, height: 320 }
      var rect = host.getBoundingClientRect()
      return { width: Math.max(1, rect.width), height: Math.max(1, rect.height) }
    }

    function applyPointer() {
      if (!host) return
      var dot = host.querySelector('.lm-pointer')
      if (!dot) return
      var active = Boolean(pointer.active) && config.cursorReflection
      dot.setAttribute('cx', String(pointer.x))
      dot.setAttribute('cy', String(pointer.y))
      dot.setAttribute('opacity', active ? '0.85' : '0')
    }

    function paint() {
      if (!host || disposed) return
      if (!config.enabled) {
        host.innerHTML = ''
        return
      }
      try {
        if (opts.theme !== 'light' && opts.theme !== 'dark') theme = detectTheme(host)
        var box = size()
        host.innerHTML = buildFallbackSvg(nodes, config, material, {
          width: box.width,
          height: box.height,
          reducedMotion: Boolean(opts.reducedMotion),
          accent: opts.accent,
          theme: theme
        })
        var svg = host.firstElementChild
        if (svg) {
          svg.style.position = 'absolute'
          svg.style.inset = '0'
          svg.style.width = '100%'
          svg.style.height = '100%'
          svg.style.pointerEvents = 'none'
          svg.classList.toggle('is-paused', paused)
        }
        applyPointer()
        frames += 1
      } catch (error) {
        opts.onError && opts.onError(error)
      }
    }

    paint()
    return {
      version: VERSION,
      mode: 'fallback',
      reason: reason || 'webgl2-unavailable',
      setNodes: function (next) {
        nodes = normalizeNodes(next)
        paint()
      },
      setConfig: function (nextConfig, nextMaterial) {
        config = normalizeConfig(nextConfig)
        if (nextMaterial) material = normalizeMaterial(nextMaterial)
        paint()
      },
      setPointer: function (x, y, active) {
        pointer.x = Number(x) || 0
        pointer.y = Number(y) || 0
        pointer.active = Boolean(active)
        applyPointer()
      },
      setReducedMotion: function (value) {
        opts.reducedMotion = Boolean(value)
        paint()
      },
      setTheme: function (value) {
        if (value === 'light' || value === 'dark') opts.theme = value
        paint()
      },
      setNodeState: function (index, hovered, pressed) {
        var node = nodes[index]
        if (!node) return
        if (node.hovered === Boolean(hovered) && node.pressed === Boolean(pressed)) return
        node.hovered = Boolean(hovered)
        node.pressed = Boolean(pressed)
        paint()
      },
      setActive: function () {},
      pause: function () {
        paused = true
        var svg = host && host.firstElementChild
        if (svg) {
          svg.classList.add('is-paused')
          if (typeof svg.pauseAnimations === 'function') svg.pauseAnimations()
        }
      },
      resume: function () {
        paused = false
        var svg = host && host.firstElementChild
        if (svg) {
          svg.classList.remove('is-paused')
          if (typeof svg.unpauseAnimations === 'function') svg.unpauseAnimations()
        }
      },
      render: function () {
        paint()
      },
      diagnostics: function () {
        return {
          version: VERSION,
          engine: 'liquid-metal',
          mode: 'fallback',
          reason: reason || 'webgl2-unavailable',
          contexts: 0,
          nodes: nodes.length,
          paused: paused,
          reducedMotion: Boolean(opts.reducedMotion),
          frames: frames,
          errors: []
        }
      },
      dispose: function () {
        if (disposed) return
        disposed = true
        if (host) host.innerHTML = ''
      }
    }
  }

  function compileShader(gl, type, source) {
    var shader = gl.createShader(type)
    if (!shader) throw new Error('shader-create-failed')
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      var log = gl.getShaderInfoLog(shader) || 'shader-compile-failed'
      gl.deleteShader(shader)
      throw new Error(log.slice(0, 300))
    }
    return shader
  }

  function createProgram(gl) {
    var vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SOURCE)
    var fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SOURCE)
    var program = gl.createProgram()
    if (!program) throw new Error('program-create-failed')
    gl.attachShader(program, vertex)
    gl.attachShader(program, fragment)
    gl.linkProgram(program)
    gl.deleteShader(vertex)
    gl.deleteShader(fragment)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      var log = gl.getProgramInfoLog(program) || 'program-link-failed'
      gl.deleteProgram(program)
      throw new Error(log.slice(0, 300))
    }
    return program
  }

  function create(options) {
    var opts = options || {}
    var canvas = opts.canvas
    if (!canvas || typeof canvas.getContext !== 'function') {
      return createFallbackHandle(opts, 'no-canvas')
    }

    var gl = null
    try {
      gl = canvas.getContext('webgl2', {
        alpha: true,
        premultipliedAlpha: true,
        antialias: true,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: false,
        powerPreference: 'low-power'
      })
    } catch (error) {
      gl = null
    }
    if (!gl) return createFallbackHandle(opts, 'webgl2-unavailable')

    var nodes = normalizeNodes(opts.nodes)
    var config = normalizeConfig(opts.config)
    var material = normalizeMaterial(opts.material || getMaterial(config.material))
    var reducedMotion = Boolean(opts.reducedMotion)
    var accent = hexToRgba(opts.accent || DEFAULT_ACCENT, [0.62, 0.83, 1, 1])
    var disposed = false
    var paused = false
    var visible = true
    var active = true
    var dirty = true
    var maskDirty = true
    var frames = 0
    var errors = []
    var raf = 0
    var inFrame = false
    var lastTime = 0
    var pointer = { x: -9999, y: -9999, active: 0 }
    var pointerTarget = { x: -9999, y: -9999, active: 0 }
    var resolution = [1, 1]
    var dpr = 1
    var maskCanvas = document.createElement('canvas')
    var maskCtx = maskCanvas.getContext('2d')
    var intersection = null
    var resizeObserver = null
    var fallbackHandle = null
    var theme =
      opts.theme === 'light' || opts.theme === 'dark'
        ? opts.theme
        : detectTheme(opts.canvas || opts.fallbackContainer)

    var buffer = null
    var vao = null
    var texture = null
    var program = null
    var loc = {}
    var names = [
      'uResolution',
      'uTime',
      'uPointer',
      'uPointerActive',
      'uReduced',
      'uActive',
      'uNodeCount',
      'uRect[0]',
      'uRadius[0]',
      'uKind[0]',
      'uSelected[0]',
      'uHover[0]',
      'uPress[0]',
      'uPlain[0]',
      'uBase',
      'uDeep',
      'uTintA',
      'uTintB',
      'uHighlight',
      'uAccent',
      'uReflection',
      'uHighlightAmount',
      'uRoughness',
      'uDispersion',
      'uEdge',
      'uGlow',
      'uDeform',
      'uNeighbor',
      'uCursorRange',
      'uFlow',
      'uGlowOn',
      'uReflectionOn',
      'uCursorOn',
      'uNeighborOn',
      'uSurface',
      'uMotion',
      'uMask'
    ]

    /**
     * Create every GL object the frame needs. Called once at startup and again
     * after a context restore: the old program/buffers/VAO/texture/locations
     * are invalid at that point, so a real restore must rebuild them.
     */
    function buildGlResources() {
      try {
        program = createProgram(gl)
        buffer = gl.createBuffer()
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
        gl.bufferData(
          gl.ARRAY_BUFFER,
          new Float32Array([-1, -1, 3, -1, -1, 3]),
          gl.STATIC_DRAW
        )
        vao = gl.createVertexArray()
        gl.bindVertexArray(vao)
        var position = gl.getAttribLocation(program, 'aPos')
        gl.enableVertexAttribArray(position)
        gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)
        texture = gl.createTexture()
        gl.bindTexture(gl.TEXTURE_2D, texture)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          1,
          1,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          new Uint8Array([0, 0, 0, 0])
        )
        loc = {}
        for (var i = 0; i < names.length; i += 1) {
          loc[names[i]] = gl.getUniformLocation(program, names[i])
        }
        return true
      } catch (error) {
        errors.push(String(error && error.message ? error.message : error).slice(0, 160))
        program = null
        return false
      }
    }

    if (!buildGlResources()) {
      // One retry covers a transient driver/shader failure; if it still fails,
      // release the WebGL context before falling back to SVG instead of
      // leaving a live context with no program attached.
      if (!buildGlResources()) {
        try {
          var lose = gl.getExtension('WEBGL_lose_context')
          if (lose) lose.loseContext()
        } catch (error) {
          /* context may already be gone */
        }
        return createFallbackHandle(opts, 'shader-failed')
      }
    }

    var rectData = new Float32Array(MAX_NODES * 4)
    var radiusData = new Float32Array(MAX_NODES)
    var kindData = new Float32Array(MAX_NODES)
    var selectedData = new Float32Array(MAX_NODES)
    var hoverData = new Float32Array(MAX_NODES)
    var pressData = new Float32Array(MAX_NODES)
    var plainData = new Float32Array(MAX_NODES * 4)

    function syncSize() {
      var rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null
      var cssW = Math.max(1, (rect && rect.width) || canvas.clientWidth || 1)
      var cssH = Math.max(1, (rect && rect.height) || canvas.clientHeight || 1)
      var nextDpr = Math.min(2, (root.devicePixelRatio || 1))
      var width = Math.max(1, Math.round(cssW * nextDpr))
      var height = Math.max(1, Math.round(cssH * nextDpr))
      resolution[0] = cssW
      resolution[1] = cssH
      dpr = nextDpr
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
        maskCanvas.width = width
        maskCanvas.height = height
        maskDirty = true
      }
      gl.viewport(0, 0, width, height)
    }

    function drawMask() {
      if (!maskCtx) return
      maskCtx.setTransform(1, 0, 0, 1, 0, 0)
      maskCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height)
      maskCtx.scale(dpr, dpr)
      maskCtx.fillStyle = '#fff'
      maskCtx.textAlign = 'center'
      maskCtx.textBaseline = 'middle'
      for (var i = 0; i < nodes.length; i += 1) {
        var node = nodes[i]
        if (node.kind === 2) {
          var fontSize = Math.max(10, node.rect.h * 0.72)
          maskCtx.font = node.font || '700 ' + fontSize.toFixed(1) + 'px system-ui, sans-serif'
          maskCtx.fillText(
            node.text || ' ',
            node.rect.x + node.rect.w / 2,
            node.rect.y + node.rect.h / 2
          )
        } else if (node.kind === 3) {
          var scale = Math.min(node.rect.w, node.rect.h) / 24
          maskCtx.save()
          maskCtx.translate(
            node.rect.x + node.rect.w / 2 - 12 * scale,
            node.rect.y + node.rect.h / 2 - 12 * scale
          )
          maskCtx.scale(scale, scale)
          try {
            maskCtx.fill(
              new Path2D(
                node.path ||
                  'M12 2l2.2 6.2L21 10l-5.4 3.6L17.8 21 12 17.2 6.2 21l2.2-7.4L3 10l6.8-1.8z'
              )
            )
          } catch (error) {
            maskCtx.beginPath()
            maskCtx.arc(12, 12, 9, 0, Math.PI * 2)
            maskCtx.fill()
          }
          maskCtx.restore()
        }
      }
      gl.bindTexture(gl.TEXTURE_2D, texture)
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        maskCanvas
      )
      maskDirty = false
    }

    function uploadNodes() {
      rectData.fill(0)
      radiusData.fill(0)
      kindData.fill(0)
      selectedData.fill(0)
      hoverData.fill(0)
      pressData.fill(0)
      plainData.fill(0)
      for (var i = 0; i < nodes.length; i += 1) {
        var node = nodes[i]
        var offset = i * 4
        rectData[offset] = node.rect.x
        rectData[offset + 1] = node.rect.y
        rectData[offset + 2] = node.rect.w
        rectData[offset + 3] = node.rect.h
        radiusData[i] = node.radius
        kindData[i] = node.kind
        selectedData[i] = node.selected ? 1 : 0
        hoverData[i] = node.hovered ? 1 : 0
        pressData[i] = node.pressed ? 1 : 0
        plainData[offset] = 0.055
        plainData[offset + 1] = 0.07
        plainData[offset + 2] = 0.1
        plainData[offset + 3] = 1
      }
      gl.uniform4fv(loc['uRect[0]'], rectData)
      gl.uniform1fv(loc['uRadius[0]'], radiusData)
      gl.uniform1fv(loc['uKind[0]'], kindData)
      gl.uniform1fv(loc['uSelected[0]'], selectedData)
      gl.uniform1fv(loc['uHover[0]'], hoverData)
      gl.uniform1fv(loc['uPress[0]'], pressData)
      gl.uniform4fv(loc['uPlain[0]'], plainData)
    }

    function render(now) {
      if (disposed) return
      syncSize()
      if (maskDirty) drawMask()
      gl.useProgram(program)
      gl.bindVertexArray(vao)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, texture)
      gl.uniform1i(loc.uMask, 0)
      gl.uniform2f(loc.uResolution, resolution[0], resolution[1])
      gl.uniform1f(loc.uTime, now || 0)
      gl.uniform2f(loc.uPointer, pointer.x, pointer.y)
      gl.uniform1f(loc.uPointerActive, pointer.active)
      gl.uniform1f(loc.uReduced, reducedMotion ? 1 : 0)
      gl.uniform1f(loc.uActive, active && config.enabled ? 1 : 0)
      gl.uniform1i(loc.uNodeCount, nodes.length)
      uploadNodes()
      gl.uniform4fv(loc.uBase, material.base)
      gl.uniform4fv(loc.uDeep, themedDeep(material.deep, theme))
      gl.uniform4fv(loc.uTintA, material.tintA)
      gl.uniform4fv(loc.uTintB, material.tintB)
      gl.uniform4fv(loc.uHighlight, material.highlight)
      gl.uniform4fv(loc.uAccent, accent)
      gl.uniform1f(loc.uReflection, config.reflectionStrength)
      gl.uniform1f(loc.uHighlightAmount, config.highlightBrightness)
      // The material preset already seeds this value when the material
      // changes; flooring it here made the roughness slider inert for
      // brushed/mirror metals. The slider is now authoritative.
      gl.uniform1f(loc.uRoughness, config.roughness)
      gl.uniform1f(loc.uDispersion, config.dispersion)
      gl.uniform1f(loc.uEdge, Math.max(0.5, config.edgeThickness))
      gl.uniform1f(loc.uGlow, config.glowRange)
      gl.uniform1f(loc.uDeform, reducedMotion || !config.deform ? 0 : config.deformStrength)
      gl.uniform1f(loc.uNeighbor, config.neighborDistance)
      gl.uniform1f(loc.uCursorRange, config.cursorRange)
      gl.uniform1f(loc.uFlow, config.flowSpeed)
      gl.uniform1f(loc.uGlowOn, config.glow ? 1 : 0)
      gl.uniform1f(loc.uReflectionOn, config.reflection ? 1 : 0)
      gl.uniform1f(loc.uCursorOn, config.cursorReflection ? 1 : 0)
      gl.uniform1f(loc.uNeighborOn, config.neighborReflection ? 1 : 0)
      gl.uniform1i(loc.uSurface, config.surface === 'full' ? 1 : config.surface === 'highlight' ? 2 : 0)
      gl.uniform1i(loc.uMotion, config.motion === 'flow' ? 1 : config.motion === 'ring-sweep' ? 2 : config.motion === 'wave' ? 3 : 0)
      gl.disable(gl.DEPTH_TEST)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      frames += 1
      dirty = false
    }

    function shouldAnimate() {
      return Boolean(
        !reducedMotion &&
          config.enabled &&
          active &&
          config.motion !== 'static' &&
          (config.motion === 'flow' ||
            config.motion === 'ring-sweep' ||
            config.motion === 'wave')
      )
    }

    function loop(now) {
      raf = 0
      if (disposed || paused || !visible || document.hidden) return
      inFrame = true
      var time = now / 1000
      lastTime = time
      if (typeof opts.onBeforeFrame === 'function') {
        try {
          opts.onBeforeFrame(time)
        } catch (error) {
          errors.push(String(error && error.message ? error.message : error).slice(0, 160))
        }
      }
      var dx = pointerTarget.x - pointer.x
      var dy = pointerTarget.y - pointer.y
      var da = pointerTarget.active - pointer.active
      var moving = Math.abs(dx) > 0.08 || Math.abs(dy) > 0.08 || Math.abs(da) > 0.002
      pointer.x += dx * 0.18
      pointer.y += dy * 0.18
      pointer.active += da * 0.18
      if (moving) dirty = true
      var animate = shouldAnimate()
      var failed = false
      try {
        if (animate || dirty) render(time)
      } catch (error) {
        errors.push(String(error && error.message ? error.message : error).slice(0, 160))
        failed = true
      } finally {
        inFrame = false
      }
      // Keep the loop alive while the surface animates or the eased pointer
      // is still catching up to its target. Static, reduced-motion and
      // settled frames stop; the next setNodes/setConfig/setPointer/resize
      // starts it again. This also prevents the start() calls made by
      // onBeforeFrame from queueing a second rAF alongside the one this
      // callback would schedule.
      if (!failed && (animate || moving)) start()
    }

    function start() {
      if (raf || inFrame || disposed || paused || !visible || document.hidden) return
      raf = root.requestAnimationFrame(loop)
    }

    function stop() {
      if (raf) {
        root.cancelAnimationFrame(raf)
        raf = 0
      }
    }

    function onVisibility() {
      if (document.hidden) stop()
      else start()
    }
    document.addEventListener('visibilitychange', onVisibility)

    function releaseGlResources() {
      try {
        if (texture) gl.deleteTexture(texture)
        if (buffer) gl.deleteBuffer(buffer)
        if (vao) gl.deleteVertexArray(vao)
        if (program) gl.deleteProgram(program)
      } catch (error) {
        /* the context may already be gone */
      }
      texture = null
      buffer = null
      vao = null
      program = null
      loc = {}
    }

    /**
     * A clean last resort after an unrecoverable context/shader failure:
     * remove the dead canvas and keep the effect alive as the SVG fallback.
     */
    function activateFallback(reason) {
      if (disposed || fallbackHandle) return
      stop()
      errors.push(reason)
      releaseGlResources()
      try {
        var lose = gl.getExtension('WEBGL_lose_context')
        if (lose) lose.loseContext()
      } catch (error) {
        /* context may already be gone */
      }
      try {
        canvas.remove()
      } catch (error) {
        /* detached canvas */
      }
      fallbackHandle = createFallbackHandle(opts, reason)
      fallbackHandle.setNodes(nodes)
      fallbackHandle.setConfig(config, material)
      fallbackHandle.setReducedMotion(reducedMotion)
      if (paused) fallbackHandle.pause()
      else if (!active) fallbackHandle.setActive(false)
    }

    var onContextLost = function (event) {
      if (event && event.preventDefault) event.preventDefault()
      errors.push('webgl-context-lost')
      stop()
    }
    var onContextRestored = function () {
      if (disposed || fallbackHandle) return
      // Everything created on the old context is invalid. Rebuild the
      // program, buffer, VAO, texture and uniform locations before drawing
      // again; retry once, then degrade to the SVG renderer instead of
      // leaving a permanently blank overlay.
      var restored = buildGlResources()
      if (!restored) restored = buildGlResources()
      if (!restored) {
        activateFallback('webgl-restore-failed')
        return
      }
      try {
        syncSize()
      } catch (error) {
        errors.push(String(error && error.message ? error.message : error).slice(0, 160))
      }
      dirty = true
      maskDirty = true
      start()
    }
    canvas.addEventListener('webglcontextlost', onContextLost, false)
    canvas.addEventListener('webglcontextrestored', onContextRestored, false)

    if (typeof root.IntersectionObserver === 'function') {
      try {
        intersection = new root.IntersectionObserver(function (entries) {
          for (var i = 0; i < entries.length; i += 1) {
            visible = entries[i].isIntersecting
          }
          if (visible) start()
          else stop()
        })
        intersection.observe(canvas)
      } catch (error) {
        intersection = null
      }
    }
    if (typeof root.ResizeObserver === 'function') {
      try {
        resizeObserver = new root.ResizeObserver(function () {
          dirty = true
          if (!paused) start()
        })
        resizeObserver.observe(canvas)
      } catch (error) {
        resizeObserver = null
      }
    }

    syncSize()
    start()

    return {
      version: VERSION,
      get mode() {
        return fallbackHandle ? fallbackHandle.mode : 'webgl2'
      },
      setNodes: function (next) {
        nodes = normalizeNodes(next)
        if (fallbackHandle) {
          fallbackHandle.setNodes(nodes)
          return
        }
        maskDirty = true
        dirty = true
        if (!paused) start()
      },
      setConfig: function (nextConfig, nextMaterial) {
        config = normalizeConfig(nextConfig)
        if (nextMaterial) material = normalizeMaterial(nextMaterial)
        if (fallbackHandle) {
          fallbackHandle.setConfig(config, material)
          return
        }
        dirty = true
        if (!paused) start()
      },
      setPointer: function (x, y, activeValue) {
        if (fallbackHandle) {
          fallbackHandle.setPointer(x, y, activeValue)
          return
        }
        pointerTarget.x = Number(x) || 0
        pointerTarget.y = Number(y) || 0
        pointerTarget.active = activeValue === false ? 0 : 1
        dirty = true
        if (!paused) start()
      },
      setReducedMotion: function (value) {
        reducedMotion = Boolean(value)
        if (fallbackHandle) {
          fallbackHandle.setReducedMotion(reducedMotion)
          return
        }
        dirty = true
        if (!paused) start()
      },
      setTheme: function (value) {
        if (value !== 'light' && value !== 'dark') return
        theme = value
        if (fallbackHandle) {
          if (fallbackHandle.setTheme) fallbackHandle.setTheme(value)
          return
        }
        dirty = true
        if (!paused) start()
      },
      setNodeState: function (index, hovered, pressed) {
        if (fallbackHandle) {
          fallbackHandle.setNodeState(index, hovered, pressed)
          return
        }
        var node = nodes[index]
        if (!node) return
        var nextHovered = Boolean(hovered)
        var nextPressed = Boolean(pressed)
        if (node.hovered === nextHovered && node.pressed === nextPressed) return
        node.hovered = nextHovered
        node.pressed = nextPressed
        dirty = true
        if (!paused) start()
      },
      setActive: function (value) {
        var next = Boolean(value)
        if (fallbackHandle) {
          fallbackHandle.setActive(next)
          return
        }
        if (active === next) return
        active = next
        dirty = true
        // Deactivating still needs one dirty frame to clear the surface; a
        // static/idle loop is otherwise parked and would keep the last frame.
        start()
      },
      pause: function () {
        if (fallbackHandle) {
          fallbackHandle.pause()
          return
        }
        paused = true
        stop()
        // Draw one last frame so a config change is visible while paused.
        try {
          render(lastTime)
        } catch (error) {
          /* paused rendering is best effort */
        }
      },
      resume: function () {
        if (fallbackHandle) {
          fallbackHandle.resume()
          return
        }
        paused = false
        dirty = true
        start()
      },
      render: function () {
        if (fallbackHandle) {
          fallbackHandle.render()
          return
        }
        try {
          render(lastTime)
        } catch (error) {
          errors.push(String(error && error.message ? error.message : error).slice(0, 160))
        }
      },
      diagnostics: function () {
        if (fallbackHandle) {
          var restored = fallbackHandle.diagnostics()
          restored.errors = errors.slice(-5)
          return restored
        }
        return {
          version: VERSION,
          engine: 'liquid-metal',
          mode: 'webgl2',
          contexts: 1,
          nodes: nodes.length,
          dpr: dpr,
          paused: paused,
          visible: visible,
          reducedMotion: reducedMotion,
          frames: frames,
          errors: errors.slice(-5)
        }
      },
      dispose: function () {
        if (disposed) return
        disposed = true
        stop()
        document.removeEventListener('visibilitychange', onVisibility)
        canvas.removeEventListener('webglcontextlost', onContextLost)
        canvas.removeEventListener('webglcontextrestored', onContextRestored)
        if (intersection) intersection.disconnect()
        if (resizeObserver) resizeObserver.disconnect()
        if (fallbackHandle) {
          try {
            fallbackHandle.dispose()
          } catch (error) {
            /* already disposed */
          }
          fallbackHandle = null
        }
        try {
          gl.deleteTexture(texture)
          gl.deleteBuffer(buffer)
          gl.deleteVertexArray(vao)
          gl.deleteProgram(program)
          var lose = gl.getExtension('WEBGL_lose_context')
          if (lose) lose.loseContext()
        } catch (error) {
          /* the context may already be gone */
        }
        nodes = []
      }
    }
  }

  function parseCssColor(value) {
    var match =
      /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/i.exec(
        String(value || '')
      )
    if (!match) return null
    return [
      Number(match[1]) / 255,
      Number(match[2]) / 255,
      Number(match[3]) / 255,
      match[4] === undefined ? 1 : Number(match[4])
    ]
  }

  function luminance(color) {
    return 0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2]
  }

  /**
   * Best-effort light/dark detection for the surface the metal is drawn on.
   * The composer button sits on the app theme, so a near-white metal over a
   * light theme needs a deeper crevice tone to keep its silhouette readable.
   */
  function detectTheme(host) {
    try {
      if (typeof document === 'undefined') return 'dark'
      var html = document.documentElement
      var explicit = html && (html.getAttribute('data-theme') || html.getAttribute('data-color-scheme'))
      if (explicit === 'light' || explicit === 'dark') return explicit
      var classes = (html && html.className) || ''
      if (typeof classes === 'string') {
        if (/(^|\s)light(\s|$)/.test(classes)) return 'light'
        if (/(^|\s)dark(\s|$)/.test(classes)) return 'dark'
      }
      var compute =
        typeof root.getComputedStyle === 'function'
          ? root.getComputedStyle
          : typeof getComputedStyle === 'function'
            ? getComputedStyle
            : null
      if (!compute) return 'dark'
      var node = host
      while (node && node.nodeType === 1) {
        var background = parseCssColor(compute(node).backgroundColor)
        if (background && background[3] > 0.1) {
          return luminance(background) > 0.55 ? 'light' : 'dark'
        }
        node = node.parentElement
      }
    } catch (error) {
      /* theme detection is cosmetic only */
    }
    return 'dark'
  }

  /** Deepen the crevice tone on light backgrounds; dark themes keep it as-is. */
  function themedDeep(deep, theme) {
    if (theme !== 'light') return deep
    var target = [0.03, 0.04, 0.06]
    return [
      deep[0] * 0.55 + target[0] * 0.45,
      deep[1] * 0.55 + target[1] * 0.45,
      deep[2] * 0.55 + target[2] * 0.45,
      1
    ]
  }

  function readAccent() {
    try {
      var value = getComputedStyle(document.documentElement).getPropertyValue('--orca-primary').trim()
      return /^#[0-9a-f]{3,6}$/i.test(value) ? value : DEFAULT_ACCENT
    } catch (error) {
      return DEFAULT_ACCENT
    }
  }

  function findComposerButtons() {
    if (!document.querySelectorAll) return []
    var all = document.querySelectorAll(
      'button[data-variant="composer-primary"][data-size="icon-round"]'
    )
    return Array.prototype.slice.call(all)
  }

  function editorText() {
    var editor = document.querySelector(
      '[data-native-chat-prompt-editor="true"], [data-native-chat-prompt-editor]'
    )
    if (!editor) return null
    return {
      editor: editor,
      text: String(editor.textContent || '')
        .replace(/[​‌‍﻿]/g, '')
        .trim()
    }
  }

  function computeActive(config) {
    if (config.trigger === 'always') return true
    var state = editorText()
    if (config.trigger === 'working') {
      return Boolean(document.querySelector('[data-native-chat-working="true"]'))
    }
    if (!state) return false
    if (config.trigger === 'focus') {
      return (
        document.activeElement === state.editor ||
        (state.editor.contains && state.editor.contains(document.activeElement))
      )
    }
    return state.text.length > 0
  }

  /**
   * Attach the metal ring to Orca's composer send/stop buttons. One fixed
   * canvas covers the union of the buttons, one WebGL context renders them
   * all, and every listener is removed by `dispose()`. Failure is silent:
   * the host page keeps working without an overlay.
   */
  function attachOrca(options) {
    var opts = options || {}
    var config = normalizeConfig(opts.config)
    var material = normalizeMaterial(opts.material || getMaterial(config.material))
    var existing = root.__orcaLiquidMetal
    if (existing && existing.version === VERSION && existing.update) {
      if (!config.enabled) {
        // A re-injection that turns the effect off must remove the overlay,
        // not leave a transparent or stale host behind.
        if (existing.dispose) existing.dispose()
        return null
      }
      existing.update(config, material)
      return existing
    }
    if (existing && existing.dispose) existing.dispose()

    if (!config.enabled || typeof document === 'undefined' || !document.body) return null
    var buttons = findComposerButtons()
    if (!buttons.length) {
      // The composer may not be mounted yet (SPA boot, workspace switch).
      // Retry quietly; a successful attach clears the timer.
      orcaRetryOptions = opts
      if (!orcaRetryTimer) {
        orcaRetryTimer = setTimeout(function () {
          orcaRetryTimer = 0
          if (orcaRetryOptions) attachOrca(orcaRetryOptions)
        }, 1200)
      }
      return null
    }
    orcaRetryOptions = null
    if (orcaRetryTimer) {
      clearTimeout(orcaRetryTimer)
      orcaRetryTimer = 0
    }

    var host = document.createElement('div')
    host.className = 'orca-liquid-metal-host'
    host.setAttribute('aria-hidden', 'true')
    host.style.cssText =
      'position:fixed;left:0;top:0;width:0;height:0;pointer-events:none;z-index:2147483000;overflow:visible'
    document.body.appendChild(host)
    var canvas = document.createElement('canvas')
    canvas.className = 'orca-liquid-metal-canvas'
    canvas.style.cssText =
      'position:absolute;left:0;top:0;width:100%;height:100%;display:block;pointer-events:none'
    host.appendChild(canvas)

    var pad = Math.min(64, Math.max(12, config.glowRange + config.edgeThickness + 10))
    var nodes = []
    var stamp = ''
    var active = true
    var disposed = false
    var reduced = false
    try {
      reduced = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches
    } catch (error) {
      reduced = false
    }

    function sync() {
      if (disposed || !buttons.length) return
      // React may replace the composer button; pick the new node up rather
      // than drawing a ring around a detached element.
      var connected = false
      for (var c = 0; c < buttons.length; c += 1) {
        if (buttons[c].isConnected) {
          connected = true
          break
        }
      }
      if (!connected) {
        var replacement = findComposerButtons()
        if (replacement.length) {
          buttons = replacement
          stamp = ''
        } else {
          host.style.width = '0px'
          host.style.height = '0px'
          return
        }
      }
      var list = []
      var nextStamp = ''
      for (var i = 0; i < buttons.length; i += 1) {
        var button = buttons[i]
        if (!button.isConnected) continue
        var rect = button.getBoundingClientRect()
        if (!rect.width || !rect.height) continue
        var hovered = false
        var pressed = false
        try {
          hovered = button.matches(':hover')
          pressed = button.matches(':active')
        } catch (error) {
          hovered = false
          pressed = false
        }
        list.push({
          index: i,
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
          hovered: hovered,
          pressed: pressed
        })
        nextStamp +=
          pad.toFixed(1) +
          ':' +
          (hovered ? 'h' : '') +
          (pressed ? 'a' : '') +
          ':' +
          rect.left.toFixed(1) +
          ',' +
          rect.top.toFixed(1) +
          ',' +
          rect.width.toFixed(1) +
          ',' +
          rect.height.toFixed(1) +
          ';'
      }
      if (!list.length) {
        host.style.width = '0px'
        host.style.height = '0px'
        return
      }
      var unionLeft = list[0].left
      var unionTop = list[0].top
      var unionRight = list[0].left + list[0].width
      var unionBottom = list[0].top + list[0].height
      for (var j = 1; j < list.length; j += 1) {
        unionLeft = Math.min(unionLeft, list[j].left)
        unionTop = Math.min(unionTop, list[j].top)
        unionRight = Math.max(unionRight, list[j].left + list[j].width)
        unionBottom = Math.max(unionBottom, list[j].top + list[j].height)
      }
      unionLeft -= pad
      unionTop -= pad
      unionRight += pad
      unionBottom += pad
      var width = Math.max(1, unionRight - unionLeft)
      var height = Math.max(1, unionBottom - unionTop)
      host.style.left = unionLeft + 'px'
      host.style.top = unionTop + 'px'
      host.style.width = width + 'px'
      host.style.height = height + 'px'
      var nextNodes = list.map(function (item) {
        return {
          id: 'composer-' + item.index,
          kind: 'circle',
          rect: {
            x: item.left - unionLeft,
            y: item.top - unionTop,
            w: item.width,
            h: item.height
          },
          radius: item.width / 2,
          hovered: item.hovered,
          pressed: item.pressed
        }
      })
      nodes = nextNodes
      if (nextStamp !== stamp) {
        stamp = nextStamp
        engine.setNodes(nodes)
      }
    }

    var engine = create({
      canvas: canvas,
      fallbackContainer: host,
      nodes: nodes,
      config: config,
      material: material,
      reducedMotion: reduced,
      accent: readAccent(),
      theme: detectTheme(buttons[0] || host),
      mode: 'button',
      onBeforeFrame: sync
    })

    function updateActive() {
      if (disposed) return
      // A parked loop (static motion, reduced motion, inactive trigger) does
      // not run sync every frame. Re-read the targets on the events that can
      // move or replace the composer button, then re-evaluate the trigger.
      sync()
      var next = computeActive(config)
      host.style.opacity = next ? '1' : '0'
      if (next === active) return
      active = next
      engine.setActive(active)
      if (active) engine.resume()
      else engine.pause()
    }

    function onPointerMove(event) {
      if (!active) return
      sync()
      var rect = host.getBoundingClientRect()
      engine.setPointer(event.clientX - rect.left, event.clientY - rect.top, true)
    }
    function onPointerLeave() {
      engine.setPointer(0, 0, false)
      // The idle loop stops for static/reduced-motion configs, so clear the
      // hover/press state explicitly instead of waiting for the next frame.
      sync()
    }
    function onViewportChange() {
      sync()
      if (active) engine.resume()
    }
    var motionQuery = null
    function onMotionChange(event) {
      reduced = Boolean(event.matches)
      engine.setReducedMotion(reduced)
    }

    root.addEventListener('pointermove', onPointerMove, { passive: true })
    root.addEventListener('pointerdown', onPointerMove, { passive: true })
    root.addEventListener('pointerup', onViewportChange, { passive: true })
    root.addEventListener('pointercancel', onPointerLeave, { passive: true })
    root.addEventListener('blur', onPointerLeave)
    root.addEventListener('resize', onViewportChange, { passive: true })
    root.addEventListener('scroll', onViewportChange, { passive: true, capture: true })
    document.addEventListener('input', updateActive, true)
    document.addEventListener('focusin', updateActive, true)
    document.addEventListener('focusout', updateActive, true)
    document.addEventListener('keyup', updateActive, true)
    var workingObserver = null
    if (typeof MutationObserver === 'function') {
      try {
        workingObserver = new MutationObserver(updateActive)
        workingObserver.observe(document.documentElement, {
          attributes: true,
          attributeFilter: [
            'data-native-chat-working',
            'data-variant',
            'data-size'
          ],
          subtree: true
        })
      } catch (error) {
        workingObserver = null
      }
    }
    try {
      motionQuery = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)')
      if (motionQuery && motionQuery.addEventListener) {
        motionQuery.addEventListener('change', onMotionChange)
      }
    } catch (error) {
      motionQuery = null
    }

    var controller = {
      version: VERSION,
      mode: engine.mode,
      update: function (nextConfig, nextMaterial) {
        config = normalizeConfig(nextConfig)
        material = normalizeMaterial(nextMaterial || material)
        pad = Math.min(64, Math.max(12, config.glowRange + config.edgeThickness + 10))
        engine.setConfig(config, material)
        if (engine.setTheme) engine.setTheme(detectTheme(buttons[0] || host))
        // Reuse the trigger path so the overlay opacity follows a new
        // trigger/edited-text combination; a config re-injection previously
        // left the old opacity on the host.
        updateActive()
      },
      diagnostics: function () {
        var diag = engine.diagnostics()
        diag.buttons = buttons.length
        diag.trigger = config.trigger
        diag.active = active
        return diag
      },
      dispose: function () {
        if (disposed) return
        disposed = true
        root.removeEventListener('pointermove', onPointerMove)
        root.removeEventListener('pointerdown', onPointerMove)
        root.removeEventListener('pointerup', onViewportChange)
        root.removeEventListener('pointercancel', onPointerLeave)
        root.removeEventListener('blur', onPointerLeave)
        root.removeEventListener('resize', onViewportChange)
        root.removeEventListener('scroll', onViewportChange, true)
        document.removeEventListener('input', updateActive, true)
        document.removeEventListener('focusin', updateActive, true)
        document.removeEventListener('focusout', updateActive, true)
        document.removeEventListener('keyup', updateActive, true)
        if (workingObserver) workingObserver.disconnect()
        if (motionQuery && motionQuery.removeEventListener) {
          motionQuery.removeEventListener('change', onMotionChange)
        }
        try {
          engine.dispose()
        } catch (error) {
          /* already disposed */
        }
        host.remove()
        if (root.__orcaLiquidMetal === controller) delete root.__orcaLiquidMetal
      }
    }
    root.__orcaLiquidMetal = controller
    sync()
    updateActive()
    return controller
  }

  function removeOrca() {
    if (orcaRetryTimer) {
      clearTimeout(orcaRetryTimer)
      orcaRetryTimer = 0
    }
    orcaRetryOptions = null
    var controller = root.__orcaLiquidMetal
    if (controller && controller.dispose) controller.dispose()
    if (root.__orcaLiquidMetal) delete root.__orcaLiquidMetal
    if (typeof document !== 'undefined' && document.querySelectorAll) {
      var hosts = document.querySelectorAll('.orca-liquid-metal-host')
      for (var i = 0; i < hosts.length; i += 1) hosts[i].remove()
    }
  }

  var api = {
    version: VERSION,
    create: create,
    attachOrca: attachOrca,
    removeOrca: removeOrca,
    buildFallbackSvg: buildFallbackSvg,
    normalizeConfig: normalizeConfig,
    normalizeMaterial: normalizeMaterial,
    getMaterial: getMaterial,
    themedDeep: themedDeep,
    detectTheme: detectTheme,
    MATERIALS: MATERIALS,
    DEFAULTS: DEFAULTS,
    shaderSource: function () {
      return { vertex: VERTEX_SOURCE, fragment: FRAGMENT_SOURCE }
    },
    diagnostics: function () {
      var controller = root.__orcaLiquidMetal
      return controller && controller.diagnostics
        ? controller.diagnostics()
        : { version: VERSION, engine: 'liquid-metal', mode: 'off', contexts: 0 }
    }
  }

  if (typeof module === 'object' && module && module.exports) {
    module.exports = api
  }
  root.OrcaLiquidMetal = api
  if (root.window) root.window.OrcaLiquidMetal = api
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this)
