/*!
 * Orca Metal FX — circular composer send-button material renderer.
 *
 * Classic script (no modules, no dependencies) so it can be embedded verbatim
 * in the Orca renderer and loaded by the dashboard from file://.
 *
 * Pipeline:
 *   - a single shared WebGL2 context renders analytic metal surfaces:
 *     curved normals, procedural studio environment, roughness, multi-layer
 *     bevels, specular glints, thin-film dispersion, pointer dent and four
 *     structurally different motions;
 *   - when WebGL2 is unavailable every pixel is computed on a Canvas 2D
 *     ImageData instead of falling back to a CSS gradient;
 *   - one shared rAF scheduler, IntersectionObserver visibility, CPU frame
 *     caps, prefers-reduced-motion and full dispose/restore.
 *
 * `mount(element, options)` decorates an existing button. It never replaces
 * click handlers, disabled state, focus ring or the native icon: the canvas is
 * a pointer-events:none layer with z-index -1 inside the button's own stacking
 * context, so the host's arrow/text paints above it.
 */
;(function (global) {
  'use strict'

  var VERSION = 2
  var ENGINE = 'metal-fx'
  // Bumped whenever the embedded pipeline changes. A re-injection disposes a
  // controller built from a different script instead of reusing stale closures.
  var BUILD = 'fx-metal-2.2.6'

  /* --------------------------------------------------------------------- *
   * Material presets. Keep ids, tints, roughness and dispersion aligned with
   * `src/ui/liquid-metal.ts`; `src/ui/metal-runtime.test.mjs` enforces it.
   * --------------------------------------------------------------------- */
  var MATERIALS = [
    { id: 'silver', name: '液态银', tint: [0.8, 0.86, 0.98], deep: [0.09, 0.12, 0.16], roughness: 0.14, dispersion: 0.05, bend: 0.85, grain: 0 },
    { id: 'chrome', name: '镜面铬', tint: [0.9, 0.93, 1], deep: [0.04, 0.05, 0.07], roughness: 0.045, dispersion: 0.03, bend: 0.12, grain: 0 },
    { id: 'chromatic', name: '彩色铬', tint: [0.78, 0.84, 1], deep: [0.07, 0.06, 0.12], roughness: 0.12, dispersion: 0.78, bend: 0.42, grain: 0 },
    { id: 'titanium', name: '钛金属', tint: [0.7, 0.72, 0.74], deep: [0.1, 0.11, 0.12], roughness: 0.42, dispersion: 0.05, bend: 0.1, grain: 0.18 },
    { id: 'gold', name: '液态金', tint: [1, 0.74, 0.34], deep: [0.15, 0.09, 0.02], roughness: 0.16, dispersion: 0.06, bend: 0.55, grain: 0 },
    { id: 'dark', name: '深色金属', tint: [0.3, 0.37, 0.5], deep: [0.02, 0.03, 0.05], roughness: 0.22, dispersion: 0.06, bend: 0.22, grain: 0.04 },
    { id: 'brushed', name: '磨砂金属', tint: [0.78, 0.81, 0.85], deep: [0.13, 0.15, 0.17], roughness: 0.55, dispersion: 0.02, bend: 0.08, grain: 1 },
    { id: 'aurora', name: '极光金属', tint: [0.56, 0.72, 0.98], deep: [0.03, 0.08, 0.11], roughness: 0.16, dispersion: 0.85, bend: 0.62, grain: 0 }
  ]

  var DEFAULTS = {
    enabled: true,
    material: 'silver',
    surface: 'rim',
    halo: true,
    environment: true,
    cursorReflection: true,
    neighborReflection: false,
    bend: true,
    motion: 'flow',
    trigger: 'always',
    reflection: 0.78,
    highlight: 0.9,
    roughness: null,
    edgeWidth: 1.6,
    haloRange: 16,
    dispersion: 0.22,
    speed: 1,
    bendStrength: 0.45,
    cursorRange: 120,
    animated: true,
    reflectionTargets: []
  }

  var LEGACY_MATERIALS = {
    'liquid-silver': 'silver',
    'mirror-chrome': 'chrome',
    'color-chrome': 'chromatic',
    titanium: 'titanium',
    'liquid-gold': 'gold',
    'dark-metal': 'dark',
    'brushed-metal': 'brushed',
    'aurora-metal': 'aurora'
  }
  var LEGACY_SURFACES = { border: 'rim', full: 'full', highlight: 'local' }
  var LEGACY_MOTIONS = { 'ring-sweep': 'sweep', flow: 'flow', static: 'static', wave: 'wave' }
  var LEGACY_TRIGGERS = { content: 'typing', focus: 'focus', always: 'always', working: 'working' }
  var SURFACES = ['rim', 'full', 'local']
  var MOTIONS = ['static', 'flow', 'sweep', 'wave']
  var TRIGGERS = ['typing', 'focus', 'always', 'working']

  var clamp = function (value, min, max) {
    return Math.max(min, Math.min(max, value))
  }
  function number(value, fallback) {
    var n = Number(value)
    return Number.isFinite(n) ? n : fallback
  }
  function oneOf(value, allowed, legacy, fallback) {
    if (typeof value === 'string' && legacy && Object.prototype.hasOwnProperty.call(legacy, value)) {
      return legacy[value]
    }
    return typeof value === 'string' && allowed.indexOf(value) >= 0 ? value : fallback
  }
  function getMaterial(id) {
    var key = typeof id === 'string' && LEGACY_MATERIALS[id] ? LEGACY_MATERIALS[id] : id
    for (var i = 0; i < MATERIALS.length; i += 1) if (MATERIALS[i].id === key) return MATERIALS[i]
    return MATERIALS[0]
  }
  function materialIndex(id) {
    var material = getMaterial(id)
    for (var i = 0; i < MATERIALS.length; i += 1) if (MATERIALS[i].id === material.id) return i
    return 0
  }

  /**
   * Normalise an untrusted configuration (including old saved configs). The
   * `null` roughness means "follow the material preset".
   */
  function normalizeOptions(value) {
    var raw = value && typeof value === 'object' && !Array.isArray(value) ? value : {}
    var has = function (key) {
      return Object.prototype.hasOwnProperty.call(raw, key) && raw[key] !== undefined
    }
    var material = oneOf(raw.material, MATERIALS.map(function (m) { return m.id }), LEGACY_MATERIALS, DEFAULTS.material)
    var preset = getMaterial(material)
    var out = {
      enabled: typeof raw.enabled === 'boolean' ? raw.enabled : DEFAULTS.enabled,
      material: material,
      surface: oneOf(raw.surface, SURFACES, LEGACY_SURFACES, DEFAULTS.surface),
      halo: typeof raw.halo === 'boolean' ? raw.halo : typeof raw.glow === 'boolean' ? raw.glow : DEFAULTS.halo,
      environment: typeof raw.environment === 'boolean' ? raw.environment : typeof raw.reflection === 'boolean' ? raw.reflection : DEFAULTS.environment,
      cursorReflection: typeof raw.cursorReflection === 'boolean' ? raw.cursorReflection : DEFAULTS.cursorReflection,
      neighborReflection: typeof raw.neighborReflection === 'boolean' ? raw.neighborReflection : DEFAULTS.neighborReflection,
      bend: typeof raw.bend === 'boolean' ? raw.bend : typeof raw.deform === 'boolean' ? raw.deform : DEFAULTS.bend,
      motion: oneOf(raw.motion, MOTIONS, LEGACY_MOTIONS, DEFAULTS.motion),
      trigger: oneOf(raw.trigger, TRIGGERS, LEGACY_TRIGGERS, DEFAULTS.trigger),
      reflection: clamp(number(has('reflection') && typeof raw.reflection === 'number' ? raw.reflection : raw.reflectionStrength, DEFAULTS.reflection), 0, 1),
      highlight: clamp(number(has('highlight') ? raw.highlight : raw.highlightBrightness, DEFAULTS.highlight), 0, 1),
      edgeWidth: clamp(number(has('edgeWidth') ? raw.edgeWidth : raw.edgeThickness, DEFAULTS.edgeWidth), 0, 8),
      haloRange: clamp(number(has('haloRange') ? raw.haloRange : raw.glowRange, DEFAULTS.haloRange), 0, 48),
      dispersion: clamp(number(has('dispersion') ? raw.dispersion : undefined, DEFAULTS.dispersion), 0, 1),
      speed: clamp(number(has('speed') ? raw.speed : raw.flowSpeed, DEFAULTS.speed), 0.1, 2.5),
      bendStrength: clamp(number(has('bendStrength') ? raw.bendStrength : raw.deformStrength, DEFAULTS.bendStrength), 0, 1),
      cursorRange: clamp(number(has('cursorRange') ? raw.cursorRange : undefined, DEFAULTS.cursorRange), 0, 240),
      animated: raw.animated === false ? false : true,
      reflectionTargets: Array.isArray(raw.reflectionTargets) ? raw.reflectionTargets.slice() : []
    }
    if (has('roughness')) {
      out.roughness = raw.roughness === null ? null : clamp(number(raw.roughness, preset.roughness), 0, 1)
    } else {
      out.roughness = DEFAULTS.roughness
    }
    return out
  }
  function resolvedRoughness(options, material) {
    return options.roughness === null || options.roughness === undefined
      ? material.roughness
      : clamp(options.roughness, 0, 1)
  }

  /* --------------------------------------------------------------------- *
   * WebGL2 shaders
   * --------------------------------------------------------------------- */
  var VERTEX_SOURCE = [
    '#version 300 es',
    'void main(){',
    '  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);',
    '  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);',
    '}'
  ].join('\n')

  var FRAGMENT_SOURCE = [
    '#version 300 es',
    'precision highp float;',
    'out vec4 outColor;',
    'uniform vec2 res, center, halfSize, pointer;',
    'uniform float dpr, time, reflection, highlight, roughness, edgeWidth, haloRange, dispersion;',
    'uniform float bendStrength, cursorRange, hover, bendAmt, alpha, materialBend, materialDisp, grain;',
    'uniform vec3 tint, deepTint;',
    'uniform int mode, motion, materialId, halo, environment, cursorGlint, bendOn, iconDark;',
    'const float PI = 3.14159265;',
    'float gauss(float x, float w){ return exp(-x*x / max(w*w, 0.00001)); }',
    'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
    'vec3 spectrum(float a){ return 0.55 + 0.45 * cos(a + vec3(0.0, 2.094, 4.188)); }',
    'float angleDiff(float a, float b){ return atan(sin(a - b), cos(a - b)); }',
    // Procedural studio: a wide overhead softbox, a cool floor bounce, a
    // diagonal strip light and a narrow edge light. `sharp` raises contrast.
    'vec3 env(vec3 r, float phase, float rough, float sharp){',
    '  float width = 0.10 + rough * 0.34;',
    '  float v = r.y + 0.06 * sin(r.x * 3.0 + phase);',
    '  float top = gauss(v - 0.60, width) * (0.72 + 0.28 * smoothstep(-1.0, 0.6, r.x));',
    '  float bottom = gauss(v + 0.67, width * 0.8) * (0.82 + 0.18 * cos(r.x * 3.0));',
    '  float strip = gauss(r.x + 0.62 + r.y * 0.29, width * 0.36) * smoothstep(-0.9, -0.1, r.y);',
    '  float edge = gauss(r.x - 0.80 + r.y * 0.12, width * 0.48) * 0.62;',
    '  float soft = gauss(v - 0.12, width * 2.2) * 0.24;',
    '  vec3 c = vec3(0.030, 0.038, 0.055)',
    '    + top * vec3(0.97, 1.0, 1.10)',
    '    + bottom * vec3(0.66, 0.75, 1.0)',
    '    + strip * vec3(0.92, 0.96, 1.0)',
    '    + edge * vec3(0.80, 0.90, 1.0)',
    '    + soft * vec3(0.42, 0.50, 0.72);',
    '  return max(c * sharp, 0.0);',
    '}',
    'void main(){',
    '  vec2 pix = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y) / dpr;',
    '  vec2 raw = (pix - center) / halfSize;',
    '  vec2 p = vec2(raw.x, -raw.y);',
    '  float radius = min(halfSize.x, halfSize.y);',
    '  float aa = 1.0 / max(radius, 1.0);',
    '  float rr = length(p);',
    '  float a = atan(p.y, p.x);',
    '  vec2 mouse = (pointer - center) / halfSize;',
    '  mouse.y = -mouse.y;',
    '  float ma = atan(mouse.y, mouse.x);',
    '  float influence = hover * exp(-length(pointer - pix) / max(cursorRange, 1.0));',
    '  float dent = float(bendOn) * bendStrength * bendAmt * 0.120 * gauss(angleDiff(a, ma), 0.48);',
    '  float shape = 1.0 - dent;',
    '  float r = rr / shape;',
    '  float inside = 1.0 - smoothstep(1.0 - aa * 0.5, 1.0 + aa * 0.5, r);',
    '  float rw = clamp(edgeWidth / radius, 0.025, 0.26);',
    '  float rim = smoothstep(1.0 - rw - aa, 1.0 - rw + aa, r) * inside;',
    '  float lip = gauss(r - (1.0 - rw * 0.16), max(aa * 0.5, rw * 0.12));',
    '  float innerLip = gauss(r - (1.0 - rw * 0.95), max(aa * 0.55, rw * 0.12));',
    '  float outerLine = gauss(r - (1.0 - aa * 0.85), max(aa * 1.1, 0.012));',
    '  float bevelDark = gauss(r - (1.0 - rw * 0.52), max(aa * 0.75, rw * 0.2));',
    '  float slope = clamp((r - (1.0 - rw)) / max(rw, 0.01), 0.0, 1.0);',
    '  float phase = time;',
    // Flow washes the whole surface; sweep keeps the surface calm and moves a
    // rotating specular band around the rim; wave adds travelling ripples.
    '  float flowW = materialBend * (0.085 * sin(p.x * 3.0 + p.y * 2.0 + phase * 0.60) + 0.045 * sin(p.y * 5.0 - p.x * 2.0 + phase * 0.33));',
    '  if (motion == 0) flowW = materialBend * (0.085 * sin(p.x * 3.0 + p.y * 2.0) + 0.045 * sin(p.y * 5.0 - p.x * 2.0));',
    '  vec2 nxy = p * (0.46 + 0.50 * pow(clamp(r, 0.0, 1.0), 2.2));',
    '  if (motion != 2) nxy += vec2(flowW, flowW * 0.75);',
    '  if (motion == 3) {',
    '    nxy += vec2(0.14 * sin(p.y * 7.0 + p.x * 3.0 - phase * 1.7) + 0.06 * sin(p.x * 9.0 - phase * 2.3),',
    '                0.12 * cos(p.x * 6.0 - p.y * 2.0 + phase * 1.4));',
    '  }',
    '  nxy += float(bendOn) * bendAmt * bendStrength * 0.18 * normalize(p - mouse + vec2(0.0001));',
    '  if (mode == 0) nxy = mix(nxy, normalize(p + vec2(0.0001)) * sin(slope * PI) * 0.92, rim * 0.85);',
    '  vec3 n = normalize(vec3(nxy, sqrt(max(0.04, 1.0 - dot(nxy, nxy)))));',
    '  vec3 refl = reflect(vec3(0.0, 0.0, -1.0), n);',
    '  float rotAngle = motion == 0 ? 0.0 : phase * (motion == 2 ? 0.10 : 0.18);',
    '  mat2 rot = mat2(cos(rotAngle), -sin(rotAngle), sin(rotAngle), cos(rotAngle));',
    '  refl.xy = rot * refl.xy;',
    '  float sweepCore = 0.0;',
    '  float sweepTail = 0.0;',
    '  if (motion == 2) {',
    '    float band = angleDiff(a, phase * 1.65);',
    '    sweepCore = gauss(band, 0.16);',
    '    sweepTail = gauss(angleDiff(a, phase * 1.65 - 0.42), 0.34) * 0.55;',
    '    refl.xy += vec2(cos(a), sin(a)) * gauss(band, 0.30) * 0.35;',
    '  }',
    // Material-specific environment response.
    '  float rough = roughness;',
    '  vec3 light;',
    '  if (environment == 0) {',
    '    float width = 0.20 + rough * 0.30;',
    '    float v = refl.y + 0.06 * sin(refl.x * 3.0 + phase * 0.4);',
    '    light = vec3(0.10) + gauss(v - 0.46, width) * vec3(0.48, 0.52, 0.60) + gauss(v + 0.55, width) * vec3(0.30, 0.36, 0.50);',
    '  } else if (materialId == 1) {',
    '    light = env(refl, phase * 0.35, rough, 1.5);',
    '    light += gauss(refl.y - 0.16, 0.045) * 0.9;',
    '    light -= gauss(refl.y - 0.05, 0.035) * 0.65;',
    '  } else if (materialId == 3) {',
    '    light = env(refl, phase * 0.30, rough, 0.92);',
    '    light = light * 0.82 + vec3(0.10, 0.105, 0.11);',
    '  } else if (materialId == 5) {',
    '    light = env(refl, phase * 0.30, rough, 1.15);',
    '  } else if (materialId == 6) {',
    '    light = env(refl, phase * 0.26, rough, 1.0);',
    '  } else if (materialId == 7) {',
    '    light = env(refl, phase * 0.50, rough, 1.1);',
    '  } else {',
    '    light = env(refl, phase * 0.40, rough, materialId == 4 ? 1.12 : 1.0);',
    '  }',
    '  if (motion == 2) light += (sweepCore * 1.15 + sweepTail) * vec3(1.0, 1.0, 1.08);',    // Broad, naturally curved ribbon reflections. Chrome keeps a very small
    // fluid component so it stays a crisp mirror rather than liquid mercury.
    '  float ribbonPhase = phase * (motion == 1 ? 0.55 : motion == 3 ? 1.05 : 0.15);',
    '  float ribbon = gauss(p.y - (0.56 - 0.34 * p.x * p.x + 0.08 * sin(p.x * 3.0 + ribbonPhase) * materialBend), 0.10 + rough * 0.20) * 0.82;',
    '  ribbon += gauss(p.y - (-0.72 + 0.27 * p.x + 0.10 * sin(p.x * 3.0 - ribbonPhase * 0.7) * materialBend), 0.13 + rough * 0.20) * 0.55;',
    '  ribbon *= 0.35 + materialBend * 0.85;',
    '  float fres = pow(clamp(r, 0.0, 1.0), 3.5);',
    '  vec3 body = tint * (0.06 + (light * 0.62 + vec3(ribbon)) * reflection * (0.65 + highlight * 0.9));',
    '  body += deepTint * (0.10 + 0.22 * fres);',
    // Full metal stays bright at the rim but recesses slightly under the icon
    // so the native arrow keeps contrast on every material.
    '  if (mode == 1) body *= mix(1.0, 0.70, smoothstep(0.58, 0.04, r) * 0.55);',
    // Thin-film dispersion: chromatic is a silver mirror with edge colour,
    // aurora lets colour run through the curved reflections.
    '  float colorAmount = clamp(materialDisp + dispersion * 0.45, 0.0, 1.0);',
    '  vec3 rainbow = spectrum(a * 1.9 + refl.x * 2.4 + refl.y * 2.0 + phase * 0.28);',
    '  if (materialId == 2) {',
    '    float edgeMask = 0.22 + 0.78 * smoothstep(0.52, 1.0, r) + 0.30 * clamp(length(light), 0.0, 1.0);',
    '    body = mix(body, body * (0.45 + rainbow * 1.25), colorAmount * 0.62 * clamp(edgeMask, 0.0, 1.0));',
    '  } else if (materialId == 7) {',
    '    vec3 aurora = spectrum(a * 1.15 + refl.x * 1.8 + refl.y * 1.3 + phase * 0.42);',
    '    body = mix(body, body * (0.55 + aurora * 1.35), colorAmount * 0.62);',
    '  } else {',
    '    body = mix(body, body * (0.46 + rainbow * 1.22), colorAmount * 0.48);',
    '  }',
    // Directional fine brushing (deterministic, not random noise).
    '  if (materialId == 6) {',
    '    float coord = pix.x * 0.86 + pix.y * 0.30;',
    '    float line = 0.5 + 0.5 * sin(coord * 2.4 + hash(vec2(floor(coord * 0.5), 3.0)) * 6.28318);',
    '    body *= 0.84 + line * 0.22;',
    '  }',
    '  if (materialId == 5) {',
    '    body *= 0.55;',
    '    vec3 edgeRefl = env(normalize(vec3(nxy * 1.25, 0.55)), phase * 0.3, rough, 1.2);',
    '    body += tint * edgeRefl * 0.30 * rim;',
    '  }',
    '  float glint = 0.0;',
    '  if (cursorGlint == 1) {',
    '    glint = gauss(angleDiff(a, ma), 0.34) * influence * highlight;',
    '    body += tint * glint * (0.18 + 0.62 * fres);',
    '  }',
    '  vec3 specTint = mix(vec3(1.0), tint, materialId == 4 ? 0.20 : 0.52);',
    '  body += specTint * (lip * 0.44 + innerLip * 0.16) * highlight * (0.58 + 0.42 * abs(sin(a + 0.5)));',
    // Local presentation: a narrow, directional specular streak on a dark body.
    '  float streakAngle = influence > 0.02 ? ma : (0.8 + (motion == 0 ? 0.0 : 0.22 * sin(phase * 0.5)));',
    '  float streakMask = smoothstep(1.02, 0.30, r) * smoothstep(0.05, 0.28, r);',
    '  float streak = gauss(angleDiff(a, streakAngle), 0.18) * streakMask * highlight;',
    '  if (mode == 2) body += specTint * streak * 0.9;',
    // Ring sweep: a clear specular core with a fading tail that travels
    // around the rim. It is the dominant structure of this motion.
    '  if (motion == 2) body += specTint * (sweepCore * 0.95 + sweepTail * 0.35) * (0.30 + 0.70 * rim);',
    // The rim is a real ring: outer highlight, dark groove, inner bevel and a
    // material-tinted body. Thin neon outlines are explicitly avoided.
    '  vec3 ring = tint * (0.20 + light * reflection * 1.35 + lip * 0.55 + innerLip * 0.22);',
    '  ring = mix(ring, ring * (0.40 + rainbow * 1.40), colorAmount * 0.55);',
    '  if (cursorGlint == 1) ring += tint * glint * 0.60;',
    '  ring += specTint * outerLine * 0.85 * highlight;',
    '  ring -= deepTint * bevelDark * 0.38;',
    '  ring = max(ring, 0.0);',
    '  vec3 core = deepTint * (0.52 + 0.25 * fres) + body * 0.14 + fres * body * 0.10;',
    '  vec3 outBase = body;',
    '  if (mode == 0) outBase = mix(core, ring, rim);',
    '  if (mode == 2) {',
    '    float spot = gauss(angleDiff(a, streakAngle), 0.24) * streakMask;',
    '    vec3 darkBody = body * 0.22 + deepTint * 0.18;',
    '    vec3 localCore = mix(core, darkBody, 0.50);',
    '    outBase = mix(localCore, body, clamp(spot * 1.20 + rim * 0.34, 0.0, 1.0));',
    '  }',
    // Sweep presentation: calm the mirror, then run one clear specular core
    // with a fading tail around the rim.
    '  outBase += tint * glint * (0.22 + 0.40 * (mode == 0 ? 0.45 : 1.0)) * smoothstep(1.05, 0.10, r);',
    '  if (motion == 2) {',
    '    float sweepMask = gauss(angleDiff(a, phase * 1.65), 0.14);',
    '    float sweepRadial = smoothstep(0.35, 0.98, r);',
    '    outBase *= 0.30;',
    '    outBase += specTint * (sweepMask * 2.0 + sweepTail * 0.5) * sweepRadial * (0.40 + 0.60 * rim);',
    '    outBase -= deepTint * gauss(angleDiff(a, phase * 1.65 - 0.34), 0.20) * sweepRadial * 0.22;',
    '  }',
    // Keep the native arrow readable over every polished surface, including
    // the chrome white/black split: the very centre is a shallow recessed
    // medallion rather than a bright mirror.
    '  if (mode == 1 && iconDark == 0) outBase *= mix(1.0, 0.70, smoothstep(0.58, 0.05, r) * 0.62);',
    // A dark arrow (light primary button) needs a mid-tone metallic centre;
    // a light arrow (dark button) needs the dark core. This adapts the centre
    // without touching the native icon, its colour or its hit area.
    '  if (iconDark == 1) {',
    '    vec3 medallion = mix(vec3(0.30, 0.32, 0.36), tint * 0.70, 0.35);',
    '    float medallionMask = smoothstep(0.52, 0.06, r) * 0.86;',
    '    outBase = mix(outBase, medallion, medallionMask);',
    '  }',
    '  outBase = outBase / (1.0 + outBase * 0.42);',
    '  outBase = clamp(outBase, 0.0, 0.96);',
    '  float outside = max(0.0, (r - 1.0) * radius);',
    '  float h = float(halo) * exp(-outside / max(1.0, haloRange * 0.32)) * (1.0 - inside)',
    '    * (0.13 + 0.10 * highlight) * exp(-outside * outside / max(1.0, haloRange * haloRange));',
    '  vec3 haloColor = mix(tint, tint * (0.5 + rainbow), colorAmount * 0.5);',
    '  float opacity = (inside + h) * alpha;',
    '  vec3 result = (outBase * inside + haloColor * h) / max(inside + h, 0.0001);',
    '  outColor = vec4(result, clamp(opacity, 0.0, 1.0));',
    '}'
  ].join('\n')

  /* --------------------------------------------------------------------- *
   * Shared WebGL context. One context renders every mounted button; each
   * instance copies its viewport crop onto its own 2D canvas. The context is
   * rendered into a fixed square and cropped, so switching between 24–48px
   * buttons and thumbnails does not reallocate the drawing buffer every frame.
   * --------------------------------------------------------------------- */
  var shared = null
  var glFailed = false
  var sharedSize = 512

  function compile(gl, type, source) {
    var shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      var log = gl.getShaderInfoLog(shader)
      gl.deleteShader(shader)
      throw new Error(log || 'shader compile failed')
    }
    return shader
  }

  function initGL() {
    if (shared) return shared
    if (global.__ORCA_METAL_FORCE_CPU) return null
    if (glFailed || typeof document === 'undefined') return null
    try {
      var canvas = document.createElement('canvas')
      canvas.width = sharedSize
      canvas.height = sharedSize
      var gl = canvas.getContext('webgl2', {
        alpha: true,
        premultipliedAlpha: false,
        antialias: false,
        preserveDrawingBuffer: true
      })
      if (!gl) throw new Error('WebGL2 unavailable')
      var program = gl.createProgram()
      var vertex = compile(gl, gl.VERTEX_SHADER, VERTEX_SOURCE)
      var fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SOURCE)
      gl.attachShader(program, vertex)
      gl.attachShader(program, fragment)
      gl.linkProgram(program)
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(program) || 'program link failed')
      }
      gl.deleteShader(vertex)
      gl.deleteShader(fragment)
      var uniforms = {}
      var count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS)
      for (var i = 0; i < count; i += 1) {
        var info = gl.getActiveUniform(program, i)
        if (!info) continue
        var name = info.name.replace(/\[0\]$/, '')
        uniforms[name] = gl.getUniformLocation(program, info.name)
      }
      shared = { canvas: canvas, gl: gl, program: program, uniforms: uniforms }
      canvas.addEventListener('webglcontextlost', function (event) {
        event.preventDefault()
        shared = null
      })
      canvas.addEventListener('webglcontextrestored', function () {
        shared = null
      })
      return shared
    } catch (error) {
      glFailed = true
      shared = null
      if (global.console && global.console.warn) global.console.warn('Orca Metal FX: Canvas 2D fallback', error)
      return null
    }
  }

  /* --------------------------------------------------------------------- *
   * Shared scheduler.
   * --------------------------------------------------------------------- */
  var instances = new Set()
  var rafId = 0

  function tick(ms) {
    rafId = 0
    var again = false
    instances.forEach(function (instance) {
      try {
        if (instance._frame(ms)) again = true
      } catch (error) {
        /* one broken host node must not stop every button */
      }
    })
    if (again && instances.size) rafId = global.requestAnimationFrame(tick)
  }
  function wake() {
    if (!rafId && instances.size && typeof global.requestAnimationFrame === 'function') {
      rafId = global.requestAnimationFrame(tick)
    }
  }

  /* --------------------------------------------------------------------- *
   * Pointer tracking. A single global pointer position feeds every instance;
   * each instance decides whether it is inside its own cursor range.
   * --------------------------------------------------------------------- */
  var pointer = [-10000, -10000]
  var pointerDown = false
  var pointerBound = false
  function bindPointer() {
    if (pointerBound || typeof global.addEventListener !== 'function') return
    pointerBound = true
    global.addEventListener('pointermove', onPointerMove, { passive: true })
    global.addEventListener('pointerdown', onPointerMove, { passive: true })
    global.addEventListener('pointerup', onPointerMove, { passive: true })
    global.addEventListener('blur', onPointerLeave)
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('pointerleave', onPointerLeave)
    }
  }
  function unbindPointer() {
    if (!pointerBound || instances.size) return
    pointerBound = false
    global.removeEventListener('pointermove', onPointerMove)
    global.removeEventListener('pointerdown', onPointerMove)
    global.removeEventListener('pointerup', onPointerMove)
    global.removeEventListener('blur', onPointerLeave)
    if (typeof document !== 'undefined' && document.removeEventListener) {
      document.removeEventListener('pointerleave', onPointerLeave)
    }
  }
  function onPointerMove(event) {
    pointer = [event.clientX, event.clientY]
    pointerDown = event.type === 'pointerdown' ? true : event.type === 'pointerup' ? false : pointerDown
    instances.forEach(function (instance) {
      instance._pointer()
    })
    wake()
  }
  function onPointerLeave() {
    pointer = [-10000, -10000]
    pointerDown = false
    instances.forEach(function (instance) {
      instance._pointer()
    })
    wake()
  }

  function hexToLinear(hex) {
    var match = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''))
    if (!match) return [0.3, 0.37, 0.5]
    var value = parseInt(match[1], 16)
    return [
      Math.pow(((value >> 16) & 255) / 255, 1.8),
      Math.pow(((value >> 8) & 255) / 255, 1.8),
      Math.pow((value & 255) / 255, 1.8)
    ]
  }

  /**
   * The native icon uses `currentColor`. Read its luminance so the metal can
   * keep a readable contrast at the very centre without changing the icon.
   */
  function iconIsDark(element) {
    try {
      var color = getComputedStyle(element).color
      var match = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(String(color || ''))
      if (!match) return false
      var luminance =
        (0.2126 * Number(match[1]) + 0.7152 * Number(match[2]) + 0.0722 * Number(match[3])) / 255
      return luminance < 0.5
    } catch (error) {
      return false
    }
  }

  /* --------------------------------------------------------------------- *
   * Canvas 2D per-pixel fallback. Same math as the shader; a resolution cap
   * and a frame cap keep it usable without a GPU.
   * --------------------------------------------------------------------- */
  var cpuCache = typeof WeakMap === 'function' ? new WeakMap() : null
  function cpuCanvas(ctx) {
    if (!cpuCache) return null
    var canvas = cpuCache.get(ctx)
    if (!canvas) {
      canvas = document.createElement('canvas')
      cpuCache.set(ctx, canvas)
    }
    return canvas
  }

  function renderCpu(ctx, width, height, cx, cy, radius, material, options, phase, local, bendAmount) {
    var scale = Math.min(1.25, 132 / Math.max(width, height))
    var W = Math.max(1, Math.round(width * scale))
    var H = Math.max(1, Math.round(height * scale))
    var canvas = cpuCanvas(ctx)
    if (!canvas) return
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W
      canvas.height = H
    }
    var g = canvas.getContext('2d')
    if (!g) return
    var image = g.createImageData(W, H)
    var data = image.data
    var reduced = options.reducedMotion === true
    var rough = resolvedRoughness(options, material)
    var rimW = clamp(options.edgeWidth / radius, 0.025, 0.26)
    var aa = 1 / Math.max(radius, 1)
    var colorAmount = clamp(material.dispersion + options.dispersion * 0.45, 0, 1)
    var metallic = material.tint
    var deepTint = material.deep
    var grain = material.grain
    var mi = materialIndex(material.id)
    var mode = SURFACES.indexOf(options.surface)
    var motion = MOTIONS.indexOf(options.motion)
    if (mode < 0) mode = 0
    if (motion < 0) motion = 1
    var ma = Math.atan2(cy - local[1], local[0] - cx)
    var pixelDist = Math.hypot(local[0], local[1])
    var influence = options.hover * Math.exp(-pixelDist / Math.max(options.cursorRange, 1))
    var bendOn = options.bend && !reduced
    var rot = phase * (motion === 2 ? 0.1 : 0.18)
    var cs = Math.cos(rot)
    var sn = Math.sin(rot)
    var haloRange = Math.max(1, options.haloRange)
    var haloOn = options.halo ? 1 : 0
    var environment = options.environment
    var glintOn = options.cursorReflection
    var timePhase = motion === 0 ? 0 : phase
    var bend = bendOn ? options.bendStrength * bendAmount : 0
    var budget = 0
    var angular = function (x, y) { return Math.atan2(Math.sin(x - y), Math.cos(x - y)) }
    var gauss = function (x, w) { return Math.exp((-x * x) / Math.max(w * w, 0.00001)) }
    var smooth = function (a, b, x) { var k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k) }
    var spectrum = function (x, channel) { return 0.55 + 0.45 * Math.cos(x + channel * 2.094) }
    var hash = function (x, y) { var v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v) }

    for (var y = 0; y < H; y += 1) {
      for (var x = 0; x < W; x += 1) {
        var X = (x + 0.5) / scale
        var Y = (y + 0.5) / scale
        var px = (X - cx) / radius
        var py = (cy - Y) / radius
        var rr = Math.hypot(px, py)
        var off = (rr - 1) * radius
        if (off > haloRange * 1.4 + 3) continue
        var angle = Math.atan2(py, px)
        var dent = bend * 0.12 * influence * gauss(angular(angle, ma), 0.48)
        var r = rr / (1 - dent)
        var inside = 1 - smooth(1 - aa * 0.5, 1 + aa * 0.5, r)
        var rim = smooth(1 - rimW - aa, 1 - rimW + aa, r) * inside
        var lip = gauss(r - (1 - rimW * 0.16), Math.max(aa * 0.5, rimW * 0.12))
        var innerLip = gauss(r - (1 - rimW * 0.95), Math.max(aa * 0.55, rimW * 0.12))
        var outerLine = gauss(r - (1 - aa * 0.85), Math.max(aa * 1.1, 0.012))
        var bevelDark = gauss(r - (1 - rimW * 0.52), Math.max(aa * 0.75, rimW * 0.2))
        var slope = clamp((r - (1 - rimW)) / Math.max(rimW, 0.01), 0, 1)
        var flow = material.bend * (0.085 * Math.sin(px * 3 + py * 2 + timePhase * 0.6) + 0.045 * Math.sin(py * 5 - px * 2 + timePhase * 0.33))
        if (motion === 0) flow = material.bend * (0.085 * Math.sin(px * 3 + py * 2) + 0.045 * Math.sin(py * 5 - px * 2))
        var nr = 0.46 + 0.5 * Math.pow(clamp(r, 0, 1), 2.2)
        var nx = px * nr
        var ny = py * nr
        if (motion !== 2) {
          nx += flow
          ny += flow * 0.75
        }
        if (motion === 3) {
          nx += 0.14 * Math.sin(py * 7 + px * 3 - timePhase * 1.7) + 0.06 * Math.sin(px * 9 - timePhase * 2.3)
          ny += 0.12 * Math.cos(px * 6 - py * 2 + timePhase * 1.4)
        }
        var mdx = px - (local[0] - cx) / radius
        var mdy = py + (local[1] - cy) / radius
        var mlen = Math.hypot(mdx, mdy) || 0.0001
        nx += bend * 0.18 * influence * (mdx / mlen)
        ny += bend * 0.18 * influence * (mdy / mlen)
        if (mode === 0) {
          var nMix = rim * 0.85
          var ns = Math.sin(slope * Math.PI) * 0.92
          var pl = Math.hypot(px, py) || 0.0001
          nx = nx * (1 - nMix) + (px / pl) * ns * nMix
          ny = ny * (1 - nMix) + (py / pl) * ns * nMix
        }
        var nzz = Math.sqrt(Math.max(0.04, 1 - nx * nx - ny * ny))
        var nlen = Math.hypot(nx, ny, nzz) || 1
        nx /= nlen
        ny /= nlen
        nzz /= nlen
        var rx = 2 * nzz * nx
        var ry = 2 * nzz * ny
        var ex = rx * cs - ry * sn
        var ey = rx * sn + ry * cs
        var sweepCore = 0
        var sweepTail = 0
        if (motion === 2) {
          var band = angular(angle, phase * 1.65)
          sweepCore = gauss(band, 0.16)
          sweepTail = gauss(angular(angle, phase * 1.65 - 0.42), 0.34) * 0.55
          ex += Math.cos(angle) * gauss(band, 0.3) * 0.35
          ey += Math.sin(angle) * gauss(band, 0.3) * 0.35
        }
        var envWidth = 0.1 + rough * 0.34
        var v = ey + 0.06 * Math.sin(ex * 3 + phase)
        var top = gauss(v - 0.6, envWidth) * (0.72 + 0.28 * smooth(-1, 0.6, ex))
        var bottom = gauss(v + 0.67, envWidth * 0.8) * (0.82 + 0.18 * Math.cos(ex * 3))
        var strip = gauss(ex + 0.62 + ey * 0.29, envWidth * 0.36) * smooth(-0.9, -0.1, ey)
        var edge = gauss(ex - 0.8 + ey * 0.12, envWidth * 0.48) * 0.62
        var soft = gauss(v - 0.12, envWidth * 2.2) * 0.24
        var lr, lg, lb
        if (!environment) {
          var ew = 0.2 + rough * 0.3
          var ev = ey + 0.06 * Math.sin(ex * 3 + phase * 0.4)
          var up = gauss(ev - 0.46, ew)
          var down = gauss(ev + 0.55, ew)
          lr = 0.1 + up * 0.48 + down * 0.3
          lg = 0.1 + up * 0.52 + down * 0.36
          lb = 0.1 + up * 0.6 + down * 0.5
        } else if (mi === 1) {
          lr = 1.5 * Math.max(0, 0.03 + top * 0.97 + bottom * 0.66 + strip * 0.92 + edge * 0.8 + soft * 0.42)
          lg = 1.5 * Math.max(0, 0.038 + top + bottom * 0.75 + strip * 0.96 + edge * 0.9 + soft * 0.5)
          lb = 1.5 * Math.max(0, 0.055 + top * 1.1 + bottom + strip + edge + soft * 0.72)
          lr += gauss(ey - 0.16, 0.045) * 0.9 - gauss(ey - 0.05, 0.035) * 0.65
          lg += gauss(ey - 0.16, 0.045) * 0.9 - gauss(ey - 0.05, 0.035) * 0.65
          lb += gauss(ey - 0.16, 0.045) * 0.9 - gauss(ey - 0.05, 0.035) * 0.65
        } else {
          var sharp = mi === 3 ? 0.92 : mi === 5 ? 1.15 : mi === 4 ? 1.12 : 1
          lr = Math.max(0, 0.03 + top * 0.97 + bottom * 0.66 + strip * 0.92 + edge * 0.8 + soft * 0.42) * sharp
          lg = Math.max(0, 0.038 + top + bottom * 0.75 + strip * 0.96 + edge * 0.9 + soft * 0.5) * sharp
          lb = Math.max(0, 0.055 + top * 1.1 + bottom + strip + edge + soft * 0.72) * sharp
          if (mi === 3) {
            lr = lr * 0.82 + 0.1
            lg = lg * 0.82 + 0.105
            lb = lb * 0.82 + 0.11
          }
        }
        lr += sweepCore * 1.15 + sweepTail
        lg += sweepCore * 1.15 + sweepTail
        lb += (sweepCore * 1.15 + sweepTail) * 1.08
        var ribbonPhase = phase * (motion === 1 ? 0.55 : motion === 3 ? 1.05 : 0.15)
        var ribbon = gauss(py - (0.56 - 0.34 * px * px + 0.08 * Math.sin(px * 3 + ribbonPhase) * material.bend), 0.1 + rough * 0.2) * 0.82
        ribbon += gauss(py - (-0.72 + 0.27 * px + 0.1 * Math.sin(px * 3 - ribbonPhase * 0.7) * material.bend), 0.13 + rough * 0.2) * 0.55
        ribbon *= 0.35 + material.bend * 0.85
        var fres = Math.pow(clamp(r, 0, 1), 3.5)
        var k = (0.65 + options.highlight * 0.9) * options.reflection
        var bodyR = metallic[0] * (0.06 + (lr * 0.62 + ribbon) * k) + deepTint[0] * (0.1 + 0.22 * fres)
        var bodyG = metallic[1] * (0.06 + (lg * 0.62 + ribbon) * k) + deepTint[1] * (0.1 + 0.22 * fres)
        var bodyB = metallic[2] * (0.06 + (lb * 0.62 + ribbon) * k) + deepTint[2] * (0.1 + 0.22 * fres)
        if (mode === 1) {
          var dim = 1 - smooth(0.58, 0.04, r) * 0.55 * 0.3
          bodyR *= dim
          bodyG *= dim
          bodyB *= dim
        }
        var rain = angle * 1.9 + ex * 2.4 + ey * 2 + phase * 0.28
        var rr2 = spectrum(rain, 0)
        var rg2 = spectrum(rain, 1)
        var rb2 = spectrum(rain, 2)
        if (mi === 2) {
          var edgeMask = clamp(0.22 + 0.78 * smooth(0.52, 1, r) + 0.3 * Math.min(1, Math.hypot(lr, lg, lb)), 0, 1)
          var mixC = colorAmount * 0.62 * edgeMask
          bodyR += (bodyR * (0.45 + rr2 * 1.25) - bodyR) * mixC
          bodyG += (bodyG * (0.45 + rg2 * 1.25) - bodyG) * mixC
          bodyB += (bodyB * (0.45 + rb2 * 1.25) - bodyB) * mixC
        } else if (mi === 7) {
          var aur = angle * 1.15 + ex * 1.8 + ey * 1.3 + phase * 0.42
          var mixA = colorAmount * 0.62
          bodyR += (bodyR * (0.55 + spectrum(aur, 0) * 1.35) - bodyR) * mixA
          bodyG += (bodyG * (0.55 + spectrum(aur, 1) * 1.35) - bodyG) * mixA
          bodyB += (bodyB * (0.55 + spectrum(aur, 2) * 1.35) - bodyB) * mixA
        } else {
          var mixD = colorAmount * 0.48
          bodyR += (bodyR * (0.46 + rr2 * 1.22) - bodyR) * mixD
          bodyG += (bodyG * (0.46 + rg2 * 1.22) - bodyG) * mixD
          bodyB += (bodyB * (0.46 + rb2 * 1.22) - bodyB) * mixD
        }
        if (mi === 6) {
          var coord = X * 0.86 + Y * 0.3
          var line = 0.5 + 0.5 * Math.sin(coord * 2.4 + hash(Math.floor(coord * 0.5), 3) * 6.28318)
          var brush = 0.84 + line * 0.22
          bodyR *= brush
          bodyG *= brush
          bodyB *= brush
        }
        if (mi === 5) {
          bodyR *= 0.55
          bodyG *= 0.55
          bodyB *= 0.55
          var er = Math.max(0, 0.03 + top * 0.97 + bottom * 0.66 + strip * 0.92 + edge * 0.8 + soft * 0.42) * 1.2
          bodyR += metallic[0] * er * 0.3 * rim
          bodyG += metallic[1] * er * 0.3 * rim
          bodyB += metallic[2] * er * 0.3 * rim
        }
        var glint = 0
        if (glintOn) {
          glint = gauss(angular(angle, ma), 0.34) * influence * options.highlight
          bodyR += metallic[0] * glint * (0.18 + 0.62 * fres)
          bodyG += metallic[1] * glint * (0.18 + 0.62 * fres)
          bodyB += metallic[2] * glint * (0.18 + 0.62 * fres)
        }
        var specMix = mi === 4 ? 0.2 : 0.52
        var specAmp = (lip * 0.44 + innerLip * 0.16) * options.highlight * (0.58 + 0.42 * Math.abs(Math.sin(angle + 0.5)))
        var specR = 1 + (metallic[0] - 1) * specMix
        var specG = 1 + (metallic[1] - 1) * specMix
        var specB = 1 + (metallic[2] - 1) * specMix
        bodyR += specR * specAmp
        bodyG += specG * specAmp
        bodyB += specB * specAmp
        var streakAngle = influence > 0.02 ? ma : 0.8 + (motion === 0 ? 0 : 0.22 * Math.sin(phase * 0.5))
        var streakMask = smooth(1.02, 0.3, r) * smooth(0.05, 0.28, r)
        var streak = gauss(angular(angle, streakAngle), 0.18) * streakMask * options.highlight
        if (mode === 2) {
          bodyR += specR * streak * 0.9
          bodyG += specG * streak * 0.9
          bodyB += specB * streak * 0.9
        }
        if (motion === 2) {
          var sweepAmp = (sweepCore * 0.95 + sweepTail * 0.35) * (0.3 + 0.7 * rim)
          bodyR += specR * sweepAmp
          bodyG += specG * sweepAmp
          bodyB += specB * sweepAmp
        }
        var ringR = metallic[0] * (0.2 + lr * options.reflection * 1.35 + lip * 0.55 + innerLip * 0.22)
        var ringG = metallic[1] * (0.2 + lg * options.reflection * 1.35 + lip * 0.55 + innerLip * 0.22)
        var ringB = metallic[2] * (0.2 + lb * options.reflection * 1.35 + lip * 0.55 + innerLip * 0.22)
        var ringMix = colorAmount * 0.55
        ringR += (ringR * (0.4 + rr2 * 1.4) - ringR) * ringMix
        ringG += (ringG * (0.4 + rg2 * 1.4) - ringG) * ringMix
        ringB += (ringB * (0.4 + rb2 * 1.4) - ringB) * ringMix
        if (glintOn) {
          var ringGlint = glint * 0.6
          ringR += metallic[0] * ringGlint
          ringG += metallic[1] * ringGlint
          ringB += metallic[2] * ringGlint
        }
        ringR += specR * outerLine * 0.85 * options.highlight - deepTint[0] * bevelDark * 0.38
        ringG += specG * outerLine * 0.85 * options.highlight - deepTint[1] * bevelDark * 0.38
        ringB += specB * outerLine * 0.85 * options.highlight - deepTint[2] * bevelDark * 0.38
        ringR = Math.max(ringR, 0)
        ringG = Math.max(ringG, 0)
        ringB = Math.max(ringB, 0)
        var coreR = deepTint[0] * (0.52 + 0.25 * fres) + bodyR * 0.14 + fres * bodyR * 0.1
        var coreG = deepTint[1] * (0.52 + 0.25 * fres) + bodyG * 0.14 + fres * bodyG * 0.1
        var coreB = deepTint[2] * (0.52 + 0.25 * fres) + bodyB * 0.14 + fres * bodyB * 0.1
        if (mode === 0) {
          bodyR = coreR * (1 - rim) + ringR * rim
          bodyG = coreG * (1 - rim) + ringG * rim
          bodyB = coreB * (1 - rim) + ringB * rim
        }
        if (mode === 2) {
          var spot = gauss(angular(angle, streakAngle), 0.24) * streakMask
          var spotMix = clamp(spot * 1.2 + rim * 0.34, 0, 1)
          var darkR = bodyR * 0.22 + deepTint[0] * 0.18
          var darkG = bodyG * 0.22 + deepTint[1] * 0.18
          var darkB = bodyB * 0.22 + deepTint[2] * 0.18
          var localCoreR = coreR * 0.5 + darkR * 0.5
          var localCoreG = coreG * 0.5 + darkG * 0.5
          var localCoreB = coreB * 0.5 + darkB * 0.5
          bodyR = localCoreR * (1 - spotMix) + bodyR * spotMix
          bodyG = localCoreG * (1 - spotMix) + bodyG * spotMix
          bodyB = localCoreB * (1 - spotMix) + bodyB * spotMix
        }
        if (mode === 1 && !options.iconDark) {
          var medallion = 1 - smooth(0.58, 0.05, r) * 0.62 * 0.3
          bodyR *= medallion
          bodyG *= medallion
          bodyB *= medallion
        }
        var glintBase = (0.22 + 0.4 * (mode === 0 ? 0.45 : 1)) * smooth(1.05, 0.1, r)
        bodyR += metallic[0] * glint * glintBase
        bodyG += metallic[1] * glint * glintBase
        bodyB += metallic[2] * glint * glintBase
        if (motion === 2) {
          var sweepMask = gauss(angular(angle, phase * 1.65), 0.14)
          var sweepRadial = smooth(0.35, 0.98, r)
          var sweepFactor = (sweepMask * 2 + sweepTail * 0.5) * sweepRadial * (0.4 + 0.6 * rim)
          var sweepGap = gauss(angular(angle, phase * 1.65 - 0.34), 0.2) * sweepRadial * 0.22
          bodyR = bodyR * 0.3 + specR * sweepFactor - deepTint[0] * sweepGap
          bodyG = bodyG * 0.3 + specG * sweepFactor - deepTint[1] * sweepGap
          bodyB = bodyB * 0.3 + specB * sweepFactor - deepTint[2] * sweepGap
        }
        if (options.iconDark) {
          var medR = (0.30 + (metallic[0] * 0.7 - 0.30) * 0.35)
          var medG = (0.32 + (metallic[1] * 0.7 - 0.32) * 0.35)
          var medB = (0.36 + (metallic[2] * 0.7 - 0.36) * 0.35)
          var medMask = smooth(0.52, 0.06, r) * 0.86
          bodyR += (medR - bodyR) * medMask
          bodyG += (medG - bodyG) * medMask
          bodyB += (medB - bodyB) * medMask
        }
        bodyR = clamp(bodyR / (1 + bodyR * 0.42), 0, 0.96)
        bodyG = clamp(bodyG / (1 + bodyG * 0.42), 0, 0.96)
        bodyB = clamp(bodyB / (1 + bodyB * 0.42), 0, 0.96)
        var outside = Math.max(0, (r - 1) * radius)
        var h = haloOn
          ? Math.exp(-outside / Math.max(1, haloRange * 0.32)) * (1 - inside) *
            (0.13 + 0.1 * options.highlight) * Math.exp(-(outside * outside) / Math.max(1, haloRange * haloRange))
          : 0
        var opacity = inside + h
        if (opacity < 0.002) continue
        var haloR2 = metallic[0] * (1 + (0.5 + rr2 - 1) * colorAmount * 0.5)
        var haloG2 = metallic[1] * (1 + (0.5 + rg2 - 1) * colorAmount * 0.5)
        var haloB2 = metallic[2] * (1 + (0.5 + rb2 - 1) * colorAmount * 0.5)
        var idx = (y * W + x) * 4
        data[idx] = 255 * clamp((bodyR * inside + haloR2 * h) / opacity, 0, 1)
        data[idx + 1] = 255 * clamp((bodyG * inside + haloG2 * h) / opacity, 0, 1)
        data[idx + 2] = 255 * clamp((bodyB * inside + haloB2 * h) / opacity, 0, 1)
        data[idx + 3] = 255 * clamp(opacity, 0, 1)
        budget += 1
      }
    }
    g.putImageData(image, 0, 0)
    ctx.clearRect(0, 0, width, height)
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(canvas, 0, 0, width, height)
    return budget
  }

  /* --------------------------------------------------------------------- *
   * mount(): decorate an existing button.
   * --------------------------------------------------------------------- */
  var mounted = typeof WeakMap === 'function' ? new WeakMap() : null

  function mount(element, initial) {
    if (!element || element.nodeType !== 1) throw new Error('OrcaMetalFX.mount expects an element')
    if (mounted && mounted.has(element)) {
      var prev = mounted.get(element)
      prev.update(initial || {})
      return prev
    }

    var options = normalizeOptions(Object.assign({}, DEFAULTS, initial || {}))
    options.reducedMotion = !!(
      typeof global.matchMedia === 'function' &&
      global.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
    var material = getMaterial(options.material)
    var phase = 0
    var last = 0
    var opacity = 0
    var dirty = true
    var disposed = false
    var paused = false
    var visible = true
    var hover = 0
    var bendAmount = 0
    var bendVelocity = 0
    var activeOverride = null
    var typing = false
    var focused = false
    var working = false
    var lastDraw = 0
    var neighborLayers = []
    var mediaQuery = null
    var resizeObserver = null
    var intersectionObserver = null

    var canvas = document.createElement('canvas')
    canvas.className = 'orca-metal-fx-layer'
    canvas.setAttribute('aria-hidden', 'true')
    Object.assign(canvas.style, {
      position: 'absolute',
      pointerEvents: 'none',
      zIndex: '-1',
      display: 'block',
      left: '0px',
      top: '0px',
      width: '0px',
      height: '0px'
    })
    var previous = {
      position: element.style.position,
      isolation: element.style.isolation,
      overflow: element.style.overflow
    }
    try {
      if (getComputedStyle(element).position === 'static') element.style.position = 'relative'
    } catch (error) {
      element.style.position = 'relative'
    }
    element.style.isolation = 'isolate'
    element.style.overflow = 'visible'
    element.insertBefore(canvas, element.firstChild)
    var ctx = canvas.getContext('2d')
    if (!ctx) {
      // A host without 2D canvas (jsdom, a locked-down webview) still gets a
      // working button: remove the layer and report the off backend.
      canvas.remove()
      element.style.position = previous.position
      element.style.isolation = previous.isolation
      element.style.overflow = previous.overflow
      options = Object.assign(options, { disabledBackend: true })
    }

    function needsActive() {
      if (options.enabled === false) return false
      if (activeOverride !== null) return activeOverride
      if (options.trigger === 'always') return true
      if (options.trigger === 'working') return working
      if (options.trigger === 'typing') return typing
      if (options.trigger === 'focus') return focused
      return true
    }

    function targetSize() {
      var rect = element.getBoundingClientRect()
      var width = Math.max(0, rect.width || element.clientWidth || 0)
      var height = Math.max(0, rect.height || element.clientHeight || 0)
      var pad = Math.ceil(clamp(Math.max(options.haloRange, 0) * 1.35 + 6, 8, 64))
      return {
        rect: rect,
        width: width,
        height: height,
        pad: pad,
        totalW: width + pad * 2,
        totalH: height + pad * 2
      }
    }

    function placeCanvas(rect, pad, totalW, totalH, dpr) {
      var left = -pad
      var top = -pad
      var px = Math.max(1, Math.round(totalW * dpr))
      var py = Math.max(1, Math.round(totalH * dpr))
      if (canvas.width !== px || canvas.height !== py) {
        canvas.width = px
        canvas.height = py
      }
      canvas.style.left = left + 'px'
      canvas.style.top = top + 'px'
      canvas.style.width = totalW + 'px'
      canvas.style.height = totalH + 'px'
    }

    function setTargets(targets) {
      for (var i = 0; i < neighborLayers.length; i += 1) {
        try { neighborLayers[i].node.remove() } catch (error) {}
        try { neighborLayers[i].target.style.position = neighborLayers[i].previousPosition } catch (error) {}
      }
      neighborLayers = []
      var list = Array.isArray(targets) ? targets : []
      for (var j = 0; j < list.length; j += 1) {
        var target = list[j]
        if (!target || target === element || target.nodeType !== 1) continue
        if (typeof document === 'undefined' || !document.body) continue
        var node = document.createElement('span')
        node.className = 'orca-metal-fx-neighbor'
        node.setAttribute('aria-hidden', 'true')
        Object.assign(node.style, {
          position: 'fixed',
          pointerEvents: 'none',
          zIndex: '2147482999',
          display: 'none',
          borderRadius: '12px',
          mixBlendMode: 'screen'
        })
        var priorPosition = target.style.position
        if (!priorPosition || priorPosition === 'static') target.style.position = 'relative'
        document.body.appendChild(node)
        neighborLayers.push({ target: target, node: node, previousPosition: priorPosition })
      }
    }
    setTargets(options.reflectionTargets)

    function pointerState() {
      var size = targetSize()
      var cx = size.rect.left + size.width / 2
      var cy = size.rect.top + size.height / 2
      var dist = Math.hypot(pointer[0] - cx, pointer[1] - cy)
      var reach = Math.max(size.width, size.height) / 2 + Math.max(options.cursorRange, 1)
      hover = 1 - clamp(dist / reach, 0, 1)
      if (dist > reach * 1.15) hover = 0
    }

    function updateNeighbors(rect, opacityNow) {
      if (!neighborLayers.length) return
      var cx = rect.left + rect.width / 2
      var cy = rect.top + rect.height / 2
      var material = getMaterial(options.material)
      var color = material.tint
      var rgba = 'rgba(' + Math.round(color[0] * 255) + ',' + Math.round(color[1] * 255) + ',' + Math.round(color[2] * 255) + ',0.70)'
      for (var i = 0; i < neighborLayers.length; i += 1) {
        var layer = neighborLayers[i]
        var targetRect = layer.target.getBoundingClientRect()
        if (!targetRect.width || !targetRect.height) {
          layer.node.style.display = 'none'
          continue
        }
        var x = cx - targetRect.left
        var y = cy - targetRect.top
        var dx = Math.max(0, -x, x - targetRect.width)
        var dy = Math.max(0, -y, y - targetRect.height)
        var distance = Math.hypot(dx, dy)
        var strength = options.neighborReflection && options.enabled !== false
          ? Math.max(0, 1 - distance / 180) * opacityNow * 0.38
          : 0
        if (strength < 0.004) {
          layer.node.style.display = 'none'
          continue
        }
        Object.assign(layer.node.style, {
          display: 'block',
          left: targetRect.left + 'px',
          top: targetRect.top + 'px',
          width: targetRect.width + 'px',
          height: targetRect.height + 'px',
          background: 'radial-gradient(circle at ' + x + 'px ' + y + 'px, ' + rgba + ' 0%, rgba(0,0,0,0) 72%)',
          opacity: String(strength)
        })
      }
    }

    function draw(ms) {
      if (!ctx) return false
      var size = targetSize()
      if (!size.width || !size.height) return false
      var dpr = Math.min(global.devicePixelRatio || 1, 2)
      placeCanvas(size.rect, size.pad, size.totalW, size.totalH, dpr)
      var width = size.totalW
      var height = size.totalH
      var cx = width / 2
      var cy = height / 2
      var radius = Math.min(size.width, size.height) / 2
      var local = [pointer[0] - size.rect.left + size.pad, pointer[1] - size.rect.top + size.pad]
      var sh = initGL()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      if (sh) {
        var gl = sh.gl
        var px = canvas.width
        var py = canvas.height
        var need = Math.max(px, py)
        if (need > sharedSize) {
          sharedSize = need
          sh.canvas.width = sharedSize
          sh.canvas.height = sharedSize
          gl.viewport(0, 0, px, py)
        }
        gl.viewport(0, 0, px, py)
        gl.useProgram(sh.program)
        var u = sh.uniforms
        var f = function (name, value) { if (u[name]) gl.uniform1f(u[name], value) }
        var i2 = function (name, value) { if (u[name]) gl.uniform1i(u[name], value) }
        var v2 = function (name, x, y) { if (u[name]) gl.uniform2f(u[name], x, y) }
        var v3 = function (name, value) { if (u[name]) gl.uniform3fv(u[name], value) }
        v2('res', px, py)
        // `res` is in device pixels for the y-flip, while the shader divides
        // gl_FragCoord by dpr before comparing against these values: center,
        // halfSize and pointer are therefore CSS pixels.
        v2('center', cx, cy)
        v2('halfSize', size.width / 2, size.height / 2)
        v2('pointer', local[0], local[1])
        f('dpr', dpr)
        f('time', phase)
        f('reflection', options.reflection)
        f('highlight', options.highlight)
        f('roughness', resolvedRoughness(options, material))
        f('edgeWidth', options.edgeWidth)
        f('haloRange', options.haloRange)
        f('dispersion', options.dispersion)
        f('bendStrength', options.bendStrength)
        f('cursorRange', Math.max(1, options.cursorRange))
        f('hover', hover)
        f('bendAmt', bendAmount)
        f('alpha', opacity)
        f('materialBend', material.bend)
        f('materialDisp', material.dispersion)
        f('grain', material.grain)
        v3('tint', material.tint)
        v3('deepTint', material.deep)
        i2('mode', Math.max(0, SURFACES.indexOf(options.surface)))
        i2('motion', Math.max(0, MOTIONS.indexOf(options.motion)))
        i2('materialId', materialIndex(material.id))
        i2('halo', options.halo ? 1 : 0)
        i2('environment', options.environment ? 1 : 0)
        i2('cursorGlint', options.cursorReflection ? 1 : 0)
        i2('bendOn', options.bend && !options.reducedMotion ? 1 : 0)
        i2('iconDark', iconIsDark(element) ? 1 : 0)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        // The viewport renders into the bottom-left of the square buffer;
        // copy that region at device resolution onto the per-button canvas.
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.drawImage(sh.canvas, 0, sh.canvas.height - py, px, py, 0, 0, px, py)
      } else {
        // CPU math runs in CSS pixels; the transform scales it to the DPR
        // backing store exactly like the GL path.
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        renderCpu(ctx, width, height, cx, cy, radius, material, {
          surface: options.surface,
          motion: options.motion,
          edgeWidth: options.edgeWidth,
          haloRange: options.haloRange,
          dispersion: options.dispersion,
          reflection: options.reflection,
          highlight: options.highlight,
          roughness: options.roughness,
          cursorReflection: options.cursorReflection,
          halo: options.halo,
          environment: options.environment,
          bend: options.bend,
          bendStrength: options.bendStrength,
          cursorRange: options.cursorRange,
          hover: hover,
          reducedMotion: options.reducedMotion,
          iconDark: iconIsDark(element)
        }, phase, local, bendAmount)
      }
      ctx.canvas.style.opacity = String(opacity)
      updateNeighbors(size.rect, opacity)
      return true
    }

    function _frame(ms) {
      if (disposed) return false
      if (!canvas.isConnected) return false
      var dt = last ? Math.min(0.06, (ms - last) / 1000) : 0.016
      last = ms
      var size = targetSize()
      var active = needsActive() && !paused && visible && !(typeof document !== 'undefined' && document.hidden)
      var wanted = active ? 1 : 0
      opacity += (wanted - opacity) * Math.min(1, dt * 12)
      if (Math.abs(opacity - wanted) < 0.008) opacity = wanted
      pointerState()
      // Spring-eased bend: a slightly under-damped spring gives a small
      // elastic rebound when the pointer leaves instead of a linear snap back.
      if (active && options.bend && !options.reducedMotion) {
        var target = hover > 0.12 ? 1 : 0
        var stiffness = 190
        var damping = 17
        bendVelocity += (target - bendAmount) * stiffness * dt
        bendVelocity *= Math.exp(-damping * dt)
        bendAmount = clamp(bendAmount + bendVelocity * dt, 0, 1.35)
      } else {
        bendAmount += (0 - bendAmount) * Math.min(1, dt * 10)
        bendVelocity = 0
      }
      var animating =
        active &&
        options.animated !== false &&
        !options.reducedMotion &&
        options.motion !== 'static' &&
        opacity > 0.002
      if (animating) {
        var motionSpeed = options.motion === 'sweep' ? 1.15 : options.motion === 'wave' ? 0.95 : 0.55
        phase += dt * clamp(options.speed, 0.1, 2.5) * motionSpeed
      }
      var springing = Math.abs(bendVelocity) > 0.01 || bendAmount > 0.002
      if (!active) {
        // While faded out there is nothing to draw; park the loop until an
        // event wakes it.
        canvas.style.opacity = String(opacity)
        if (opacity <= 0.002) {
          opacity = 0
          canvas.style.display = 'none'
          return false
        }
      } else {
        canvas.style.display = 'block'
      }
      var needsDraw = dirty || animating || springing || opacity !== wanted
      if (!needsDraw) return false
      var isCpu = !initGL()
      var interval = isCpu ? 1000 / 20 : 0
      if (interval && ms - lastDraw < interval) return true
      lastDraw = ms
      dirty = false
      try {
        draw(ms)
      } catch (error) {
        dirty = true
        return true
      }
      return (
        animating ||
        springing ||
        Math.abs(opacity - wanted) > 0.002 ||
        opacity !== wanted
      )
    }

    function _pointer() {
      dirty = true
      wake()
    }

    function onVisibility(entries) {
      for (var i = 0; i < entries.length; i += 1) {
        visible = !!entries[i].isIntersecting
      }
      dirty = true
      wake()
    }
    function onReducedMotion(event) {
      options.reducedMotion = !!event.matches
      if (options.reducedMotion) {
        bendAmount = 0
        bendVelocity = 0
        phase = 0
      }
      dirty = true
      wake()
    }
    if (typeof IntersectionObserver === 'function') {
      try {
        intersectionObserver = new IntersectionObserver(onVisibility)
        intersectionObserver.observe(element)
      } catch (error) {
        intersectionObserver = null
      }
    }
    if (typeof ResizeObserver === 'function') {
      try {
        resizeObserver = new ResizeObserver(function () {
          dirty = true
          wake()
        })
        resizeObserver.observe(element)
      } catch (error) {
        resizeObserver = null
      }
    }
    try {
      mediaQuery = global.matchMedia('(prefers-reduced-motion: reduce)')
      if (mediaQuery && mediaQuery.addEventListener) {
        mediaQuery.addEventListener('change', onReducedMotion)
      }
    } catch (error) {
      mediaQuery = null
    }

    var instance = {
      version: VERSION,
      engine: ENGINE,
      get mode() { return options.disabledBackend ? 'off' : initGL() ? 'webgl2' : 'canvas2d' },
      get element() { return element },
      _frame: _frame,
      _pointer: _pointer,
      update: function (next) {
        var merged = normalizeOptions(Object.assign({}, options, next || {}))
        merged.reducedMotion = options.reducedMotion
        merged.disabledBackend = options.disabledBackend
        var materialChanged = merged.material !== options.material
        options = merged
        material = getMaterial(options.material)
        if (materialChanged) phase = 0
        if (!next || !('reflectionTargets' in next)) {
          // keep existing targets only if they are the same array
        } else {
          setTargets(options.reflectionTargets)
        }
        dirty = true
        wake()
        return instance
      },
      setWorking: function (value) { working = !!value; dirty = true; wake(); return instance },
      setTyping: function (value) { typing = !!value; dirty = true; wake(); return instance },
      setFocused: function (value) { focused = !!value; dirty = true; wake(); return instance },
      setActive: function (value) { activeOverride = value === null || value === undefined ? null : !!value; dirty = true; wake(); return instance },
      setPaused: function (value) { paused = !!value; dirty = true; wake(); return instance },
      setAnimated: function (value) { options.animated = value !== false; dirty = true; wake(); return instance },
      render: function () {
        pointerState()
        // Direct renders (panel previews, first paint) show the effect now
        // instead of waiting for the fade-in scheduled by the shared loop.
        opacity = needsActive() && !paused ? 1 : 0
        canvas.style.display = opacity > 0 ? 'block' : 'none'
        dirty = false
        lastDraw = 0
        draw(0)
        return instance
      },
      get backend() { return options.disabledBackend ? 'off' : initGL() ? 'webgl2' : 'canvas2d' },
      get phase() { return phase },
      get opacity() { return opacity },
      diagnostics: function () {
        return {
          version: VERSION,
          engine: ENGINE,
          mode: options.disabledBackend ? 'off' : initGL() ? 'webgl2' : 'canvas2d',
          backend: options.disabledBackend ? 'off' : initGL() ? 'webgl2' : 'canvas2d',
          contexts: initGL() ? 1 : 0,
          active: needsActive(),
          opacity: opacity,
          phase: phase,
          hover: hover,
          bend: bendAmount,
          surface: options.surface,
          motion: options.motion,
          material: options.material,
          nodes: 1
        }
      },
      destroy: function () {
        if (disposed) return
        disposed = true
        try { canvas.remove() } catch (error) {}
        for (var i = 0; i < neighborLayers.length; i += 1) {
          try { neighborLayers[i].node.remove() } catch (error) {}
          try { neighborLayers[i].target.style.position = neighborLayers[i].previousPosition } catch (error) {}
        }
        neighborLayers = []
        if (resizeObserver) resizeObserver.disconnect()
        if (intersectionObserver) intersectionObserver.disconnect()
        if (mediaQuery && mediaQuery.removeEventListener) {
          mediaQuery.removeEventListener('change', onReducedMotion)
        }
        element.style.position = previous.position
        element.style.isolation = previous.isolation
        element.style.overflow = previous.overflow
        instances.delete(instance)
        if (mounted) mounted.delete(element)
        if (!instances.size) {
          unbindPointer()
          if (rafId) {
            global.cancelAnimationFrame(rafId)
            rafId = 0
          }
        }
      }
    }
    if (mounted) mounted.set(element, instance)
    instances.add(instance)
    bindPointer()
    wake()
    return instance
  }

  function diagnostics() {
    var first = null
    instances.forEach(function (instance) {
      if (!first) first = instance
    })
    if (!first) return { version: VERSION, engine: ENGINE, mode: 'off', contexts: 0 }
    var diag = first.diagnostics()
    diag.instances = instances.size
    return diag
  }

  var api = {
    version: VERSION,
    build: BUILD,
    engine: ENGINE,
    mount: mount,
    materials: MATERIALS,
    defaults: DEFAULTS,
    normalizeOptions: normalizeOptions,
    getMaterial: getMaterial,
    resolvedRoughness: resolvedRoughness,
    diagnostics: diagnostics,
    shaderSource: function () {
      return { vertex: VERTEX_SOURCE, fragment: FRAGMENT_SOURCE }
    }
  }

  if (typeof module === 'object' && module && module.exports) module.exports = api
  global.OrcaMetalFX = api
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this)
