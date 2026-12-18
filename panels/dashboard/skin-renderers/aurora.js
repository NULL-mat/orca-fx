;(function (root) {
  'use strict'

  var SKIN = 'aurora-glass'
  var VERSION = 2
  var DEFAULTS = {
    skin: SKIN,
    theme: 'dark',
    motion: true,
    reducedMotion: false,
    strength: 0.6,
    speed: 0.35,
    density: 0.55,
    glow: 0.45,
    colors: { primary: [0.545, 0.486, 0.965], secondary: [0.333, 0.902, 0.878] },
    width: 736,
    height: 95,
    radius: 14,
    tuning: {
      auroraBandCount: 5,
      auroraFlowSpeed: 50,
      auroraColorBlend: 50,
      auroraWaveAmplitude: 50
    }
  }

  function num(value, fallback) {
    var n = Number(value)
    return isFinite(n) ? n : fallback
  }
  function clamp(n, lo, hi) {
    return n < lo ? lo : n > hi ? hi : n
  }
  function clamp01(n) {
    return clamp(n, 0, 1)
  }
  function parseHex(hex) {
    if (typeof hex !== 'string') return null
    var s = hex.trim().replace(/^#/, '')
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2]
    if (s.length !== 6 || /[^0-9a-fA-F]/.test(s)) return null
    return [
      parseInt(s.slice(0, 2), 16) / 255,
      parseInt(s.slice(2, 4), 16) / 255,
      parseInt(s.slice(4, 6), 16) / 255
    ]
  }
  function parseColor(value, fallback) {
    if (Array.isArray(value) && value.length >= 3) {
      var rgb = [num(value[0], fallback[0]), num(value[1], fallback[1]), num(value[2], fallback[2])]
      return [clamp01(rgb[0]), clamp01(rgb[1]), clamp01(rgb[2])]
    }
    if (typeof value === 'string') {
      var hex = parseHex(value)
      if (hex) return hex
      var m = value.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i)
      if (m) return [clamp01(Number(m[1]) / 255), clamp01(Number(m[2]) / 255), clamp01(Number(m[3]) / 255)]
    }
    return fallback.slice()
  }
  function pickBool(value, base) {
    return value === undefined || value === null ? base : !!value
  }
  function normalizeOptions(raw, base) {
    var o = raw && typeof raw === 'object' ? raw : {}
    var b = base || DEFAULTS
    var colors = o.colors && typeof o.colors === 'object' ? o.colors : {}
    var tuning = o.tuning && typeof o.tuning === 'object' ? o.tuning : {}
    var baseTuning = b.tuning || DEFAULTS.tuning
    return {
      skin: SKIN,
      theme: o.theme === undefined ? b.theme : (o.theme === 'light' ? 'light' : 'dark'),
      motion: pickBool(o.motion, b.motion),
      reducedMotion: pickBool(o.reducedMotion, b.reducedMotion),
      strength: clamp01(num(o.strength, b.strength)),
      speed: clamp01(num(o.speed, b.speed)),
      density: clamp01(num(o.density, b.density)),
      glow: clamp01(num(o.glow, b.glow)),
      colors: {
        primary: colors.primary === undefined ? b.colors.primary.slice() : parseColor(colors.primary, b.colors.primary),
        secondary: colors.secondary === undefined ? b.colors.secondary.slice() : parseColor(colors.secondary, b.colors.secondary)
      },
      width: Math.max(1, num(o.width, b.width)),
      height: Math.max(1, num(o.height, b.height)),
      radius: Math.max(0, num(o.radius, b.radius)),
      tuning: {
        auroraBandCount: clamp(Math.round(num(tuning.auroraBandCount, baseTuning.auroraBandCount)), 1, 10),
        auroraFlowSpeed: clamp(num(tuning.auroraFlowSpeed, baseTuning.auroraFlowSpeed), 0, 100),
        auroraColorBlend: clamp(num(tuning.auroraColorBlend, baseTuning.auroraColorBlend), 0, 100),
        auroraWaveAmplitude: clamp(num(tuning.auroraWaveAmplitude, baseTuning.auroraWaveAmplitude), 0, 100)
      }
    }
  }

  var VERT_SRC = [
    'attribute vec2 aPos;',
    'void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }'
  ].join('\n')

  var FRAG_SRC = [
    '#ifdef GL_FRAGMENT_PRECISION_HIGH',
    'precision highp float;',
    '#else',
    'precision mediump float;',
    '#endif',
    'uniform vec2 uRes;',
    'uniform float uAspect;',
    'uniform float uRadius;',
    'uniform float uDpr;',
    'uniform float uTime;',
    'uniform float uStrength;',
    'uniform float uDensity;',
    'uniform float uGlow;',
    'uniform float uBands;',
    'uniform float uWave;',
    'uniform float uBlend;',
    'uniform float uPointerAmt;',
    'uniform vec2 uPointer;',
    'uniform vec3 uPrimary;',
    'uniform vec3 uSecondary;',
    'uniform float uTheme;',
    'float hash21(vec2 p){',
    '  p = fract(p * vec2(123.34, 456.21));',
    '  p += dot(p, p + 45.32);',
    '  return fract(p.x * p.y);',
    '}',
    'float vnoise(vec2 p){',
    '  vec2 i = floor(p);',
    '  vec2 f = fract(p);',
    '  vec2 u = f * f * (3.0 - 2.0 * f);',
    '  float a = hash21(i);',
    '  float b = hash21(i + vec2(1.0, 0.0));',
    '  float c = hash21(i + vec2(0.0, 1.0));',
    '  float d = hash21(i + vec2(1.0, 1.0));',
    '  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);',
    '}',
    'float fbm3(vec2 p){',
    '  float s = 0.0;',
    '  float a = 0.5;',
    '  mat2 m = mat2(0.8, -0.6, 0.6, 0.8);',
    '  for (int i = 0; i < 3; i++) {',
    '    s += a * vnoise(p);',
    '    p = m * p * 2.03 + 11.7;',
    '    a *= 0.5;',
    '  }',
    '  return s / 0.875;',
    '}',
    'float fbm4(vec2 p){',
    '  float s = 0.0;',
    '  float a = 0.5;',
    '  mat2 m = mat2(0.8, -0.6, 0.6, 0.8);',
    '  for (int i = 0; i < 4; i++) {',
    '    s += a * vnoise(p);',
    '    p = m * p * 2.03 + 7.3;',
    '    a *= 0.5;',
    '  }',
    '  return s / 0.9375;',
    '}',
    'vec2 P(vec2 n){ return vec2(n.x * uAspect, n.y); }',
    'vec2 bezier(vec2 a, vec2 b, vec2 c, vec2 d, float t){',
    '  float u = 1.0 - t;',
    '  return u * u * u * a + 3.0 * u * u * t * b + 3.0 * u * t * t * c + t * t * t * d;',
    '}',
    'float curveDist(vec2 p, vec2 a, vec2 b, vec2 c, vec2 d){',
    '  float best = 1e9;',
    '  vec2 prev = a;',
    '  for (int i = 1; i <= 12; i++) {',
    '    vec2 cur = bezier(a, b, c, d, float(i) / 12.0);',
    '    vec2 e = cur - prev;',
    '    vec2 w = p - prev;',
    '    float h = clamp(dot(w, e) / max(dot(e, e), 1e-7), 0.0, 1.0);',
    '    vec2 diff = w - e * h;',
    '    float d2 = dot(diff, diff);',
    '    if (d2 < best) best = d2;',
    '    prev = cur;',
    '  }',
    '  return sqrt(best);',
    '}',
    'float sdRoundBox(vec2 p, vec2 b, float r){',
    '  vec2 q = abs(p) - b + r;',
    '  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;',
    '}',
    'vec3 bandPalette(float h, vec3 teal, vec3 cyan, vec3 sky, vec3 violet, vec3 magenta){',
    '  h = fract(h);',
    '  vec3 a = mix(teal, cyan, smoothstep(0.0, 0.25, h));',
    '  vec3 b = mix(cyan, sky, smoothstep(0.25, 0.45, h));',
    '  vec3 c = mix(sky, violet, smoothstep(0.45, 0.70, h));',
    '  vec3 d = mix(violet, magenta, smoothstep(0.70, 0.95, h));',
    '  vec3 r = mix(a, b, smoothstep(0.15, 0.30, h));',
    '  r = mix(r, c, smoothstep(0.38, 0.52, h));',
    '  return mix(r, d, smoothstep(0.62, 0.78, h));',
    '}',
    'vec3 curtain(vec2 p, vec2 a, vec2 b, vec2 c, vec2 d,',
    '  float wNeg, float wPos, float ridgeW,',
    '  vec3 cRidge, vec3 cNeg, vec3 cPos, vec3 cVeil, vec3 cFold,',
    '  float rayFreq, float rayAmt, float foldSide, float foldAmt,',
    '  float seed, float time, float bodyAmt, float ridgeAmt, float haloAmt){',
    '  float ad = curveDist(p, a, b, c, d);',
    '  float dA = length(p - a);',
    '  float dD = length(p - d);',
    '  float taper = smoothstep(0.0, 0.16, dA) * smoothstep(0.0, 0.16, dD);',
    '  if (taper <= 0.001) return vec3(0.0);',
    '  vec2 chord = d - a;',
    '  float sideC = chord.x * (p.y - a.y) - chord.y * (p.x - a.x);',
    '  float sideS = smoothstep(-0.06, 0.06, sideC);',
    '  float wmod = 0.80 + 0.42 * fbm3(p * 1.9 + vec2(seed * 5.0, seed * 1.7 + time * 0.10));',
    '  float w = max(mix(wNeg, wPos, sideS) * wmod, 1e-4);',
    '  float body = exp(-pow(ad / w, 1.9)) * (0.72 + 0.40 * exp(-ad / (w * 0.5)));',
    '  float wv = fbm3(vec2(p.x * 1.35 + seed * 3.0, p.y * 1.7 - seed * 2.0 + time * 0.16));',
    '  vec2 cdir = chord / max(length(chord), 1e-4);',
    '  vec2 cperp = vec2(-cdir.y, cdir.x);',
    '  float along = dot(p, cperp) * rayFreq;',
    '  float across = dot(p, cdir);',
    '  float r1 = vnoise(vec2(along + wv * 2.4 + seed * 9.0, across * 1.8 + seed * 2.0 + time * 0.10));',
    '  float r2 = vnoise(vec2(along * 2.15 - wv * 1.4 + seed * 4.0, across * 2.6 + time * 0.14));',
    '  float ray = clamp(r1 * 0.68 + r2 * 0.42, 0.0, 1.0);',
    '  float rayS = smoothstep(0.24, 0.82, ray);',
    '  float foldMod = mix(1.0, 0.72 + 0.50 * rayS, rayAmt);',
    '  float veilN = 0.74 + 0.50 * fbm3(vec2(along * 0.30 + seed * 3.0, across * 1.5 + time * 0.12));',
    '  float edgeMix = clamp(ad / w, 0.0, 1.0);',
    '  vec3 bodyCol = mix(mix(cNeg, cPos, sideS), cVeil, smoothstep(0.30, 1.0, edgeMix) * 0.9);',
    '  bodyCol = mix(bodyCol, cVeil, 0.20 * fbm3(p * 2.6 + vec2(seed, 2.1)));',
    '  vec3 col = bodyCol * (body * foldMod * veilN * taper * bodyAmt);',
    '  float pxMin = 1.15 * uDpr / max(uRes.y, 1.0);',
    '  float thin = clamp((uRes.y / max(uDpr, 1.0)) / 510.0, 0.50, 1.0);',
    '  float rw = max(ridgeW * (0.74 + 0.46 * fbm3(p * 3.4 + vec2(seed * 2.0, time * 0.08))), pxMin);',
    '  float ridge = exp(-pow(ad / max(rw, 1e-5), 2.0));',
    '  float ridgeMod = 0.66 + 0.50 * rayS;',
    '  float gA = 0.55 + 0.45 * clamp(uGlow, 0.0, 1.0);',
    '  col += cRidge * (ridge * ridgeMod * taper * (0.22 + 0.42 * gA) * thin * ridgeAmt);',
    '  float sideMask = foldSide > 0.0 ? sideS : (1.0 - sideS);',
    '  float foldOff = w * 0.56 * (0.68 + 0.45 * fbm3(p * 2.3 + vec2(seed * 7.0, time * 0.09)));',
    '  float fdist = ad - foldOff;',
    '  float fold = exp(-pow(fdist / max(rw * 2.0 + w * 0.05, 1.25 * pxMin), 2.0));',
    '  col += cFold * (fold * sideMask * (0.08 + 0.12 * rayS) * taper * foldAmt * thin);',
    '  float halo = exp(-pow(ad / (w * 1.7), 1.5)) * taper;',
    '  col += cVeil * (halo * 0.10 * haloAmt);',
    '  return max(col, vec3(0.0));',
    '}',
    'void main(){',
    '  vec2 frag = gl_FragCoord.xy;',
    '  vec2 uv = vec2(frag.x / uRes.x, 1.0 - frag.y / uRes.y);',
    '  vec2 fpy = vec2(frag.x, uRes.y - frag.y);',
    '  float time = uTime;',
    '  float aspect = uAspect;',
    '  float dens = clamp(uDensity, 0.0, 1.0);',
    '  float glow = clamp(uGlow, 0.0, 1.0);',
    '  float str = clamp(uStrength, 0.0, 1.0);',
    '  float bodyGain = 0.56 + str * 0.80;',
    '  float glowGain = 0.40 + glow * 1.20;',
    '  vec3 deep    = vec3(0.007, 0.009, 0.036);',
    '  vec3 indigo  = vec3(0.020, 0.022, 0.086);',
    '  vec3 violet  = mix(vec3(0.26, 0.13, 0.78), uPrimary, 0.25);',
    '  vec3 magenta = mix(vec3(0.72, 0.18, 0.72), uPrimary, 0.15);',
    '  vec3 pink    = vec3(1.00, 0.52, 0.90);',
    '  vec3 teal    = mix(vec3(0.05, 0.70, 0.58), uSecondary, 0.25);',
    '  vec3 cyan    = mix(vec3(0.08, 0.58, 0.78), uSecondary, 0.22);',
    '  vec3 aqua    = vec3(0.66, 0.96, 0.90);',
    '  vec3 sky     = vec3(0.10, 0.32, 0.82);',
    '  vec3 blue    = vec3(0.04, 0.14, 0.52);',
    '  vec2 ptr = vec2(uPointer.x, uPointer.y);',
    '  vec2 uvp = uv + (ptr - vec2(0.5, 0.45)) * 0.045 * uPointerAmt;',
    '  vec2 p = vec2(uvp.x * aspect, uvp.y);',
    '  vec3 col = mix(indigo, deep, smoothstep(-0.10, 0.95, uv.y * 0.55 + uv.x * 0.22));',
    '  col *= 0.86;',
    '  col += vec3(0.004, 0.010, 0.030) * smoothstep(0.40, 1.0, uv.x) * (0.30 + 0.70 * uv.y);',
    '  col += vec3(0.010, 0.006, 0.030) * smoothstep(0.50, 0.0, uv.x) * smoothstep(0.30, 0.95, uv.y);',
    '  vec2 cp = p * 1.05;',
    '  vec2 cq = vec2(fbm3(cp + vec2(time * 0.07, 0.0)), fbm3(cp + vec2(5.2, 1.3) - vec2(0.0, time * 0.05)));',
    '  float cloud = fbm4(cp * 1.1 + cq * 1.8 + vec2(0.0, time * 0.03));',
    '  col += vec3(0.004, 0.007, 0.028) * smoothstep(0.42, 0.90, cloud) * (0.30 + 0.40 * uBlend) * (0.55 + 0.45 * str);',
    '  col += violet * 0.012 * smoothstep(0.50, 0.95, cloud) * smoothstep(0.25, 0.95, uv.y) * smoothstep(0.45, 0.0, uv.x);',
    '  float vglow = exp(-length((uv - vec2(0.0, 0.90)) * vec2(1.55, 1.35)) * 4.6);',
    '  col += violet * (0.17 * vglow) * (0.45 + 0.65 * str) * glowGain;',
    '  float tglow = exp(-length((uv - vec2(0.97, 0.08)) * vec2(1.25, 1.55)) * 3.8);',
    '  col += teal * (0.20 * tglow) * (0.45 + 0.65 * str) * glowGain;',
    '  float brglow = exp(-length((uv - vec2(0.94, 1.0)) * vec2(1.7, 1.6)) * 5.2);',
    '  col += teal * (0.10 * brglow) * (0.45 + 0.65 * str);',
    '  float blglow = exp(-length((uv - vec2(0.03, 0.98)) * vec2(1.35, 1.45)) * 6.2);',
    '  col += mix(pink, magenta, 0.5) * (0.17 * blglow) * (0.45 + 0.65 * str) * glowGain;',
    '  vec2 q = vec2(uv.x * clamp(aspect, 1.0, 2.6), uv.y);',
    '  vec2 qw = q * vec2(1.0, 1.25) + 0.46 * vec2(',
    '    fbm3(q * 0.95 + vec2(time * 0.09, 1.7)) - 0.5,',
    '    fbm3(q * 0.95 + vec2(4.2, -time * 0.07)) - 0.5);',
    '  float edgeEnv = 0.15 + 1.0 * smoothstep(0.20, 0.62, length((uv - 0.5) * vec2(1.05, 1.15)));',
    '  for (int i = 0; i < 10; i++) {',
    '    if (float(i) >= uBands) break;',
    '    float fi = float(i);',
    '    float hs = fract(sin((fi + 1.0) * 12.9898) * 43758.5453);',
    '    float slope = 0.14 + 0.30 * hs - 0.15;',
    '    float lineC = qw.y + qw.x * slope + (hs - 0.5) * 0.46;',
    '    float band = lineC * (5.0 + 2.4 * hs) + fi * 2.7 + 0.35 * sin(time * 0.35 + fi * 1.9);',
    '    float rib = pow(clamp(1.0 - abs(sin(band)), 0.0, 1.0), 2.6);',
    '    vec3 bc = bandPalette(hs * 0.92 + 0.05, teal, cyan, sky, violet, magenta);',
    '    float bi = rib * edgeEnv * (0.008 + 0.011 * glowGain) * bodyGain * (1.0 / (0.75 + 0.06 * uBands));',
    '    col += bc * bi;',
    '  }',
    '  vec2 wp = p;',
    '  float wAmp = 0.085 * (0.35 + 0.65 * uWave);',
    '  wp += vec2(',
    '    fbm3(p * 1.15 + vec2(0.0, time * 0.13)) - 0.5,',
    '    fbm3(p * 1.15 + vec2(7.1, 2.9) - vec2(time * 0.10, 0.0)) - 0.5',
    '  ) * wAmp;',
    '  float t = time;',
    '  col += curtain(',
    '    wp,',
    '    P(vec2(1.06, -0.10)), P(vec2(1.02, 0.24)), P(vec2(0.88, 0.66)), P(vec2(0.52, 0.96)),',
    '    0.22, 0.30, 0.0060,',
    '    mix(aqua, vec3(0.95, 1.0, 0.98), 0.45),',
    '    mix(teal, cyan, 0.45), mix(cyan, sky, 0.30), mix(blue, violet, 0.35), mix(cyan, aqua, 0.45),',
    '    (4.0 + dens * 3.0), 0.34, 1.0, 0.28,',
    '    1.7, t, 0.60 * bodyGain, 0.30, 0.90',
    '  );',
    '  col += curtain(',
    '    wp,',
    '    P(vec2(0.96, 0.02)), P(vec2(0.94, 0.30)), P(vec2(0.80, 0.60)), P(vec2(0.62, 0.84)),',
    '    0.12, 0.16, 0.0070,',
    '    mix(cyan, aqua, 0.4),',
    '    mix(teal, cyan, 0.5), mix(cyan, sky, 0.35), mix(sky, violet, 0.35), mix(cyan, aqua, 0.3),',
    '    (5.0 + dens * 4.0), 0.30, 1.0, 0.22,',
    '    3.1, t, 0.34 * bodyGain, 0.16, 0.80',
    '  );',
    '  col += curtain(',
    '    wp,',
    '    P(vec2(-0.08, 0.42)), P(vec2(-0.06, 0.80)), P(vec2(0.12, 1.02)), P(vec2(0.62, 1.06)),',
    '    0.26, 0.20, 0.0052,',
    '    mix(pink, magenta, 0.40),',
    '    mix(magenta, violet, 0.45), mix(violet, magenta, 0.25), mix(violet, blue, 0.50), mix(pink, magenta, 0.45),',
    '    (4.0 + dens * 3.0), 0.30, -1.0, 0.30,',
    '    2.9, t, 0.72 * bodyGain, 0.22, 1.0',
    '  );',
    '  col += curtain(',
    '    wp,',
    '    P(vec2(0.30, 0.55)), P(vec2(0.42, 0.70)), P(vec2(0.60, 0.72)), P(vec2(0.84, 0.55)),',
    '    0.07, 0.28, 0.0044,',
    '    mix(aqua, vec3(0.97, 1.0, 1.0), 0.40),',
    '    mix(cyan, sky, 0.45), mix(cyan, violet, 0.35), mix(blue, violet, 0.45), mix(magenta, pink, 0.35),',
    '    (6.0 + dens * 4.0), 0.32, 1.0, 0.58,',
    '    5.3, t, 0.32 * bodyGain, 1.55, 0.85',
    '  );',
    '  col += curtain(',
    '    wp,',
    '    P(vec2(0.42, 0.66)), P(vec2(0.54, 0.82)), P(vec2(0.72, 0.84)), P(vec2(0.94, 0.68)),',
    '    0.06, 0.16, 0.0070,',
    '    mix(violet, magenta, 0.4),',
    '    mix(sky, violet, 0.5), mix(magenta, violet, 0.34), mix(violet, blue, 0.45), mix(magenta, pink, 0.4),',
    '    (5.0 + dens * 4.0), 0.30, 1.0, 0.34,',
    '    6.9, t, 0.26 * bodyGain, 0.08, 0.75',
    '  );',
    '  float shBand = exp(-pow((uv.x * 0.72 + uv.y * 0.62 - 0.46) / 0.17, 2.0));',
    '  col += vec3(0.40, 0.56, 0.90) * (0.022 * shBand) * (0.5 + 0.8 * str);',
    '  float shBand2 = exp(-pow((uv.x * 0.35 - uv.y * 0.9 - 0.12) / 0.06, 2.0));',
    '  col += vec3(0.52, 0.58, 0.92) * (0.007 * shBand2);',
    '  vec2 hs = uRes * 0.5;',
    '  float rr = min(uRadius, min(hs.x, hs.y));',
    '  float sdf = sdRoundBox(fpy - hs, hs, rr);',
    '  float di = max(-sdf, 0.0);',
    '  float dp = max(uDpr, 0.75);',
    '  float edgeTop = 1.0 - smoothstep(0.0, 0.11, uv.y);',
    '  float edgeBot = smoothstep(0.89, 1.0, uv.y);',
    '  float edgeLeft = 1.0 - smoothstep(0.0, 0.07, uv.x);',
    '  float edgeRight = smoothstep(0.93, 1.0, uv.x);',
    '  vec3 rimTop = mix(',
    '    mix(violet, vec3(0.55, 0.74, 1.0), smoothstep(0.04, 0.30, uv.x)),',
    '    mix(cyan, teal, smoothstep(0.55, 0.95, uv.x)),',
    '    smoothstep(0.34, 0.58, uv.x));',
    '  vec3 rimRight = mix(mix(aqua, cyan, 0.35), teal, smoothstep(0.06, 0.34, uv.y));',
    '  rimRight = mix(rimRight, mix(teal, sky, 0.45), smoothstep(0.34, 0.58, uv.y));',
    '  rimRight = mix(rimRight, mix(sky, violet, 0.55), smoothstep(0.55, 0.76, uv.y));',
    '  rimRight = mix(rimRight, mix(violet, pink, 0.55), smoothstep(0.76, 0.96, uv.y));',
    '  vec3 rimBot = mix(',
    '    mix(mix(pink, magenta, 0.5), violet, smoothstep(0.02, 0.24, uv.x)),',
    '    mix(mix(blue, violet, 0.35), mix(teal, cyan, 0.45), smoothstep(0.50, 0.88, uv.x)),',
    '    smoothstep(0.22, 0.52, uv.x));',
    '  vec3 rimLeft = mix(',
    '    mix(violet, magenta, smoothstep(0.12, 0.55, uv.y)),',
    '    mix(magenta, pink, smoothstep(0.62, 0.95, uv.y) * 0.6),',
    '    0.5);',
    '  vec3 rimCol = (rimTop * edgeTop + rimBot * edgeBot + rimLeft * edgeLeft + rimRight * edgeRight + vec3(0.32, 0.42, 0.82) * 0.03) / (edgeTop + edgeBot + edgeLeft + edgeRight + 0.03);',
    
    '  float spotTop1 = exp(-pow((uv.x - 0.16) / 0.13, 2.0));',
    '  float spotTop2 = exp(-pow((uv.x - 0.67) / 0.17, 2.0));',
    '  float spotTop3 = exp(-pow((uv.x - 0.33) / 0.09, 2.0)) * 0.55;',
    '  float cTR = exp(-length((uv - vec2(0.985, 0.025)) * vec2(1.0, 1.35)) * 8.0);',
    '  float cBL = exp(-length((uv - vec2(0.02, 0.975)) * vec2(1.0, 1.15)) * 9.0);',
    '  float cTL = exp(-length((uv - vec2(0.012, 0.03)) * vec2(1.0, 1.3)) * 8.0);',
    '  float rimLine = exp(-di / (1.15 * dp));',
    '  float rimCore = exp(-pow(di / (1.8 * dp), 2.0));',
    '  float gs = clamp(uRes.y / (510.0 * uDpr), 0.35, 1.0);',
    '  float rimGlow = exp(-di / (11.0 * dp * gs));',
    '  float rimWide = exp(-di / (30.0 * dp * gs));',
    '  float rimGain = 0.66 + 0.40 * str + 0.24 * glow;',
    '  vec3 rimLight = rimCol * (rimLine * 0.82 + rimCore * 0.50 + rimGlow * 0.34 * glowGain + rimWide * 0.085 * glowGain);',
    '  rimLight += mix(rimCol, vec3(1.0), 0.62) * (cTR * 1.05 + cBL * 1.05 + cTL * 0.40) * (rimCore * 0.80 + rimGlow * 0.45);',
    '  vec3 topHot = mix(vec3(0.62, 0.80, 1.0), vec3(0.78, 1.0, 0.97), smoothstep(0.3, 0.6, uv.x));',
    '  rimLight += topHot * (spotTop1 + spotTop2 + spotTop3) * edgeTop * (rimCore * 0.62 + rimGlow * 0.34 + rimLine * 0.25);',
    '  col += rimLight * rimGain;',
    '  float groove = exp(-pow((di - 3.0 * dp) / (1.3 * dp), 2.0));',
    '  col *= 1.0 - 0.24 * groove;',
    '  float innerLine = exp(-pow((di - 5.4 * dp) / (1.4 * dp), 2.0));',
    '  col += rimCol * innerLine * (0.04 + 0.22 * edgeBot + 0.14 * edgeTop) * (0.6 + 0.5 * str);',
    '  if (uPointerAmt > 0.001) {',
    '    vec2 pd = (uv - ptr) * vec2(aspect, 1.0);',
    '    float pr = exp(-dot(pd, pd) * 26.0);',
    '    float prWide = exp(-dot(pd, pd) * 6.5);',
    '    col += mix(vec3(0.78, 0.88, 1.0), rimCol, 0.35) * (pr * 0.22 + prWide * 0.07) * uPointerAmt * (0.55 + glow * 0.9);',
    '    float ringD = length(pd);',
    '    float ring = exp(-pow((ringD - 0.085) / 0.013, 2.0));',
    '    col += mix(vec3(0.55, 0.85, 1.0), rimCol, 0.5) * ring * 0.08 * uPointerAmt * glowGain;',
    '  }',
    '  float grain = hash21(floor(fpy / max(dp * 0.8, 1.0))) - 0.5;',
    '  float grainSoft = vnoise(fpy / (dp * 2.4)) - 0.5;',
    '  col += (grain * 0.016 + grainSoft * 0.014) * (0.45 + dens * 0.95);',
    '  float vig = smoothstep(0.34, 0.90, length((uv - 0.5) * vec2(1.0, 1.18)));',
    '  col *= 1.0 - 0.24 * vig;',
    '  col += (hash21(fpy + 19.7) - 0.5) / 255.0;',
    '  col = max(col, vec3(0.0));',
    '  col = mix(vec3(dot(col, vec3(0.299, 0.587, 0.114))), col, 1.08);',
    '  col = clamp(col, 0.0, 1.0);',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n')
  function createGL(canvas) {
    var gl = null
    try {
      var attrs = {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: false,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance'
      }
      gl = canvas.getContext('webgl', attrs) || canvas.getContext('experimental-webgl', attrs)
    } catch (e) {
      gl = null
    }
    if (!gl) return null
    var log = ''
    try {
      function compile(type, src) {
        var sh = gl.createShader(type)
        if (!sh) return null
        gl.shaderSource(sh, src)
        gl.compileShader(sh)
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
          log += String(gl.getShaderInfoLog(sh) || 'shader compile failed')
          gl.deleteShader(sh)
          return null
        }
        return sh
      }
      var vs = compile(gl.VERTEX_SHADER, VERT_SRC)
      var fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC)
      if (!vs || !fs) return { error: log || 'shader compile failed' }
      var prog = gl.createProgram()
      gl.attachShader(prog, vs)
      gl.attachShader(prog, fs)
      gl.linkProgram(prog)
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        log += String(gl.getProgramInfoLog(prog) || 'program link failed')
        gl.deleteProgram(prog)
        gl.deleteShader(vs)
        gl.deleteShader(fs)
        return { error: log }
      }
      gl.useProgram(prog)
      var buf = gl.createBuffer()
      gl.bindBuffer(gl.ARRAY_BUFFER, buf)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
      var loc = gl.getAttribLocation(prog, 'aPos')
      gl.enableVertexAttribArray(loc)
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
      var names = [
        'uRes', 'uAspect', 'uRadius', 'uDpr', 'uTime', 'uStrength', 'uDensity', 'uGlow',
        'uBands', 'uWave', 'uBlend', 'uPointerAmt', 'uPointer', 'uPrimary', 'uSecondary', 'uTheme'
      ]
      var u = {}
      for (var i = 0; i < names.length; i++) u[names[i]] = gl.getUniformLocation(prog, names[i])
      return { gl: gl, prog: prog, vs: vs, fs: fs, buf: buf, u: u, log: '' }
    } catch (e) {
      log += String(e && e.message ? e.message : e)
      return { error: log || 'webgl init failed' }
    }
  }

  function destroyGL(res) {
    if (!res || !res.gl) return
    var gl = res.gl
    try {
      if (res.prog) gl.deleteProgram(res.prog)
      if (res.vs) gl.deleteShader(res.vs)
      if (res.fs) gl.deleteShader(res.fs)
      if (res.buf) gl.deleteBuffer(res.buf)
      var ext = gl.getExtension('WEBGL_lose_context')
      if (ext && ext.loseContext) ext.loseContext()
    } catch (e) {}
  }

  function drawFallback(ctx, w, h, opt, time) {
    try {
      var r = h
      var bg = ctx.createLinearGradient(0, 0, 0, h)
      bg.addColorStop(0, '#0d1330')
      bg.addColorStop(0.55, '#141b3f')
      bg.addColorStop(1, '#0c1028')
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, w, h)
      var str = opt.strength
      var pulse = 0.94 + 0.06 * Math.sin(time * 0.6)
      function glow(cx, cy, rad, color, alpha) {
        var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad)
        g.addColorStop(0, color)
        g.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.globalAlpha = alpha
        ctx.fillStyle = g
        ctx.fillRect(0, 0, w, h)
        ctx.globalAlpha = 1
      }
      glow(w * 0.03, h * 0.9, h * 0.95, 'rgba(130,70,235,0.85)', 0.55 * str * pulse)
      glow(w * 0.95, h * 0.08, h * 1.1, 'rgba(45,225,205,0.85)', 0.62 * str * pulse)
      glow(w * 0.55, h * 0.98, h * 0.7, 'rgba(40,190,210,0.6)', 0.35 * str * pulse)
      function ribbon(pts, width, color, glowColor, glowBlur, alpha) {
        ctx.save()
        ctx.beginPath()
        ctx.moveTo(pts[0] * w, pts[1] * h)
        ctx.bezierCurveTo(pts[2] * w, pts[3] * h, pts[4] * w, pts[5] * h, pts[6] * w, pts[7] * h)
        ctx.lineCap = 'round'
        ctx.globalAlpha = alpha
        ctx.shadowColor = glowColor
        ctx.shadowBlur = glowBlur * r
        ctx.strokeStyle = color
        ctx.lineWidth = width * r
        ctx.stroke()
        ctx.restore()
      }
      ribbon([0.46, -0.02, 0.7, -0.02, 0.95, 0.08, 0.985, 0.56], 0.2, 'rgba(30,200,195,0.5)', 'rgba(60,255,230,0.85)', 0.16, 0.8 * str)
      ribbon([0.45, -0.03, 0.68, -0.02, 0.94, 0.07, 0.985, 0.56], 0.016, 'rgba(190,255,246,0.95)', 'rgba(120,255,240,0.95)', 0.05, 0.9 * str)
      ribbon([0.52, 0.1, 0.7, 0.16, 0.86, 0.3, 0.94, 0.62], 0.14, 'rgba(40,140,235,0.35)', 'rgba(70,180,255,0.6)', 0.12, 0.6 * str)
      ribbon([0.34, 0.49, 0.42, 0.69, 0.56, 0.8, 0.7, 0.69], 0.13, 'rgba(60,190,235,0.42)', 'rgba(90,240,255,0.75)', 0.1, 0.75 * str)
      ribbon([0.34, 0.49, 0.42, 0.69, 0.56, 0.8, 0.7, 0.69], 0.013, 'rgba(215,252,255,0.95)', 'rgba(140,245,255,0.9)', 0.04, 0.85 * str)
      ribbon([0.47, 0.54, 0.59, 0.74, 0.74, 0.78, 0.91, 0.55], 0.12, 'rgba(170,70,225,0.42)', 'rgba(230,100,240,0.7)', 0.1, 0.72 * str)
      ribbon([0.47, 0.54, 0.59, 0.74, 0.74, 0.78, 0.91, 0.55], 0.011, 'rgba(255,150,235,0.85)', 'rgba(255,120,230,0.8)', 0.035, 0.7 * str)
      ribbon([0.02, 0.16, -0.04, 0.55, -0.02, 0.9, 0.27, 1.03], 0.16, 'rgba(175,70,220,0.45)', 'rgba(225,110,245,0.8)', 0.13, 0.8 * str)
      ribbon([0.015, 0.16, -0.035, 0.54, -0.02, 0.88, 0.26, 1.03], 0.013, 'rgba(255,175,245,0.9)', 'rgba(255,140,240,0.9)', 0.04, 0.85 * str)
      var rad = Math.max(0, opt.radius)
      var rimGrad = ctx.createLinearGradient(0, 0, w, h)
      rimGrad.addColorStop(0, 'rgba(150,120,255,0.9)')
      rimGrad.addColorStop(0.35, 'rgba(120,190,255,0.85)')
      rimGrad.addColorStop(0.7, 'rgba(90,240,215,0.9)')
      rimGrad.addColorStop(1, 'rgba(200,110,235,0.85)')
      ctx.save()
      ctx.beginPath()
      var inset = 1.5
      ctx.moveTo(rad + inset, inset)
      ctx.lineTo(w - rad - inset, inset)
      ctx.quadraticCurveTo(w - inset, inset, w - inset, rad + inset)
      ctx.lineTo(w - inset, h - rad - inset)
      ctx.quadraticCurveTo(w - inset, h - inset, w - rad - inset, h - inset)
      ctx.lineTo(rad + inset, h - inset)
      ctx.quadraticCurveTo(inset, h - inset, inset, h - rad - inset)
      ctx.lineTo(inset, rad + inset)
      ctx.quadraticCurveTo(inset, inset, rad + inset, inset)
      ctx.closePath()
      ctx.strokeStyle = rimGrad
      ctx.lineWidth = Math.max(1.2, 1.6)
      ctx.shadowColor = 'rgba(140,170,255,0.9)'
      ctx.shadowBlur = 10
      ctx.stroke()
      ctx.restore()
      // grain
      var seed = 1337
      ctx.save()
      for (var i = 0; i < 900; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0
        var gx = (seed / 4294967296) * w
        seed = (seed * 1664525 + 1013904223) >>> 0
        var gy = (seed / 4294967296) * h
        ctx.fillStyle = (i % 2) ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.05)'
        ctx.fillRect(gx, gy, 1, 1)
      }
      ctx.restore()
    } catch (e) {}
  }

  function applyCssFallback(layer) {
    try {
      layer.style.background = 'radial-gradient(120% 160% at 100% 0%, rgba(45,225,205,0.55), rgba(45,225,205,0) 55%), radial-gradient(110% 150% at 0% 100%, rgba(160,80,230,0.6), rgba(160,80,230,0) 60%), linear-gradient(160deg, #0d1330, #141b3f 55%, #0c1028)'
      layer.style.boxShadow = 'inset 0 0 0 1px rgba(170,160,255,0.55), inset 0 0 18px rgba(120,180,255,0.35)'
    } catch (e) {}
  }
  function create(container, options) {
    var doc = (root && root.document) || (typeof document !== 'undefined' ? document : null)
    var opt = normalizeOptions(options)
    var state = {
      disposed: false,
      time: 0,
      width: opt.width,
      height: opt.height,
      radius: opt.radius,
      dpr: 1,
      pointerActive: false,
      pointerX: 0.5,
      pointerY: 0.38
    }
    var glRes = null
    var glError = ''
    var ctx2d = null
    var mode = 'css'

    var raf = typeof root.requestAnimationFrame === 'function'
      ? function (fn) { return root.requestAnimationFrame(fn) }
      : function (fn) { return setTimeout(function () { fn(Date.now()) }, 16) }
    var caf = typeof root.cancelAnimationFrame === 'function'
      ? function (id) { root.cancelAnimationFrame(id) }
      : function (id) { clearTimeout(id) }

    var layer = null
    var canvas = null

    if (doc && typeof doc.createElement === 'function') {
      layer = doc.createElement('div')
      layer.className = 'orac-v2-layer'
      layer.setAttribute('data-material', SKIN)
      layer.setAttribute('aria-hidden', 'true')
      layer.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:0;overflow:hidden;border-radius:inherit;'
      canvas = doc.createElement('canvas')
      canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;'
      layer.appendChild(canvas)
      if (container && typeof container.insertBefore === 'function' && container.firstChild) {
        container.insertBefore(layer, container.firstChild)
      } else if (container && typeof container.appendChild === 'function') {
        container.appendChild(layer)
      }

      var res = createGL(canvas)
      if (res && res.gl) {
        glRes = res
        mode = 'webgl'
      } else {
        if (res && res.error) glError = res.error
        var fresh = canvas
        if (layer && fresh && fresh.parentNode === layer) {
          try {
            var c2 = doc.createElement('canvas')
            c2.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;'
            layer.replaceChild(c2, fresh)
            fresh = c2
          } catch (e) {}
        }
        canvas = fresh
        try {
          ctx2d = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null
        } catch (e) {
          ctx2d = null
        }
        if (ctx2d) {
          mode = 'canvas2d'
        } else {
          mode = 'css'
          if (layer) applyCssFallback(layer)
        }
      }
    }

    var lastTs = 0
    var rafId = 0

    function readRadius() {
      var r = opt.radius
      try {
        if (root && typeof root.getComputedStyle === 'function' && container) {
          var cs = root.getComputedStyle(container)
          var parsed = cs && cs.borderTopLeftRadius ? parseFloat(cs.borderTopLeftRadius) : NaN
          if (isFinite(parsed) && parsed >= 0) r = parsed
        }
      } catch (e) {}
      return Math.max(0, num(r, opt.radius))
    }

    function measure() {
      var w = 0
      var h = 0
      try {
        if (container && typeof container.getBoundingClientRect === 'function') {
          var rect = container.getBoundingClientRect()
          if (rect) {
            w = num(rect.width, 0)
            h = num(rect.height, 0)
          }
        }
      } catch (e) {}
      if (!(w > 0)) w = opt.width
      if (!(h > 0)) h = opt.height
      return { w: Math.max(1, w), h: Math.max(1, h) }
    }

    function render() {
      if (state.disposed) return
      var w = state.width
      var h = state.height
      if (mode === 'webgl' && glRes) {
        var gl = glRes.gl
        var u = glRes.u
        var aspect = w / h
        var radCss = readRadius()
        var dpr = state.dpr
        try {
          if (u.uRes) gl.uniform2f(u.uRes, canvas.width, canvas.height)
          if (u.uAspect) gl.uniform1f(u.uAspect, aspect)
          if (u.uRadius) gl.uniform1f(u.uRadius, radCss * dpr)
          if (u.uDpr) gl.uniform1f(u.uDpr, dpr)
          if (u.uTime) gl.uniform1f(u.uTime, state.time)
          if (u.uStrength) gl.uniform1f(u.uStrength, opt.strength)
          if (u.uDensity) gl.uniform1f(u.uDensity, opt.density)
          if (u.uGlow) gl.uniform1f(u.uGlow, opt.glow)
          if (u.uBands) gl.uniform1f(u.uBands, opt.tuning.auroraBandCount)
          if (u.uWave) gl.uniform1f(u.uWave, opt.tuning.auroraWaveAmplitude / 100)
          if (u.uBlend) gl.uniform1f(u.uBlend, opt.tuning.auroraColorBlend / 100)
          if (u.uPointerAmt) gl.uniform1f(u.uPointerAmt, state.pointerActive ? 1 : 0)
          if (u.uPointer) gl.uniform2f(u.uPointer, state.pointerX, state.pointerY)
          if (u.uPrimary) gl.uniform3f(u.uPrimary, opt.colors.primary[0], opt.colors.primary[1], opt.colors.primary[2])
          if (u.uSecondary) gl.uniform3f(u.uSecondary, opt.colors.secondary[0], opt.colors.secondary[1], opt.colors.secondary[2])
          if (u.uTheme) gl.uniform1f(u.uTheme, opt.theme === 'light' ? 1 : 0)
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
        } catch (e) {
          glError = String(e && e.message ? e.message : e)
        }
      } else if (mode === 'canvas2d' && ctx2d) {
        drawFallback(ctx2d, w, h, opt, state.time)
      }
    }

    function resize() {
      if (state.disposed) return
      var m = measure()
      state.width = m.w
      state.height = m.h
      var dpr = Math.min(2, Math.max(1, num(root.devicePixelRatio, 1)))
      state.dpr = dpr
      if (canvas) {
        var bw = Math.max(1, Math.round(m.w * dpr))
        var bh = Math.max(1, Math.round(m.h * dpr))
        if (canvas.width !== bw) canvas.width = bw
        if (canvas.height !== bh) canvas.height = bh
      }
      if (mode === 'webgl' && glRes) {
        try {
          glRes.gl.viewport(0, 0, canvas.width, canvas.height)
        } catch (e) {}
      }
      render()
    }

    var mql = null
    var mediaReduced = false
    function onMediaChange(e) {
      mediaReduced = !!(e ? e.matches : (mql && mql.matches))
      syncLoop()
    }
    if (root && typeof root.matchMedia === 'function') {
      try {
        mql = root.matchMedia('(prefers-reduced-motion: reduce)')
        mediaReduced = !!(mql && mql.matches)
        if (mql) {
          if (typeof mql.addEventListener === 'function') mql.addEventListener('change', onMediaChange)
          else if (typeof mql.addListener === 'function') mql.addListener(onMediaChange)
        }
      } catch (e) {
        mql = null
      }
    }

    function shouldAnimate() {
      return !state.disposed && opt.motion && !opt.reducedMotion && !mediaReduced && opt.speed > 0
    }

    function flowRate() {
      var flow = 0.35 + (opt.tuning.auroraFlowSpeed / 100) * 1.3
      return opt.speed * 1.5 * flow
    }

    function step(ts) {
      rafId = 0
      if (!shouldAnimate()) return
      var now = typeof ts === 'number' ? ts : Date.now()
      if (!lastTs) lastTs = now
      var delta = now - lastTs
      if (delta >= 30) {
        lastTs = now
        state.time += Math.min(delta, 120) / 1000 * flowRate()
        render()
      }
      schedule()
    }

    function schedule() {
      if (rafId || state.disposed || !shouldAnimate()) return
      rafId = raf(step)
    }

    function syncLoop() {
      if (shouldAnimate()) schedule()
      else if (rafId) {
        caf(rafId)
        rafId = 0
      }
    }

    var resizeObserver = null
    function onWinResize() { resize() }
    if (root && typeof root.ResizeObserver === 'function') {
      try {
        resizeObserver = new root.ResizeObserver(function () { resize() })
        resizeObserver.observe(container)
      } catch (e) {
        resizeObserver = null
      }
    } else if (root && typeof root.addEventListener === 'function') {
      root.addEventListener('resize', onWinResize)
    }

    resize()
    syncLoop()

    var controller = {
      update: function (nextOptions) {
        if (state.disposed) return
        var prevRadius = opt.radius
        opt = normalizeOptions(nextOptions, opt)
        if (opt.radius !== prevRadius) state.radius = opt.radius
        resize()
        syncLoop()
      },
      setPointer: function (nx, ny) {
        if (state.disposed) return
        var x = num(nx, 0.5)
        var y = num(ny, 0.5)
        state.pointerX = clamp01(x)
        state.pointerY = clamp01(y)
        state.pointerActive = true
        if (!shouldAnimate()) render()
      },
      clearPointer: function () {
        if (state.disposed) return
        state.pointerActive = false
        state.pointerX = 0.5
        state.pointerY = 0.38
        if (!shouldAnimate()) render()
      },
      resize: function () {
        resize()
      },
      dispose: function () {
        if (state.disposed) return
        state.disposed = true
        if (rafId) {
          caf(rafId)
          rafId = 0
        }
        if (resizeObserver) {
          try { resizeObserver.disconnect() } catch (e) {}
          resizeObserver = null
        } else if (root && typeof root.removeEventListener === 'function') {
          try { root.removeEventListener('resize', onWinResize) } catch (e) {}
        }
        if (mql) {
          try {
            if (typeof mql.removeEventListener === 'function') mql.removeEventListener('change', onMediaChange)
            else if (typeof mql.removeListener === 'function') mql.removeListener(onMediaChange)
          } catch (e) {}
          mql = null
        }
        if (glRes) {
          destroyGL(glRes)
          glRes = null
        }
        ctx2d = null
        if (layer && layer.parentNode && typeof layer.parentNode.removeChild === 'function') {
          try { layer.parentNode.removeChild(layer) } catch (e) {}
        }
        layer = null
        canvas = null
      },
      diagnostics: function () {
        return {
          skin: SKIN,
          webgl: mode === 'webgl' && !!glRes,
          layers: [mode === 'webgl' ? 'webgl-aurora' : mode === 'canvas2d' ? 'fallback-2d' : 'fallback-css'],
          animated: shouldAnimate(),
          renderer: mode,
          glError: glError || undefined
        }
      }
    }
    return controller
  }

  var material = {
    id: SKIN,
    version: VERSION,
    defaults: DEFAULTS,
    create: create,
    normalizeOptions: function (options) { return normalizeOptions(options) }
  }
  root.OrcaSkinV2Materials = root.OrcaSkinV2Materials || {}
  root.OrcaSkinV2Materials[material.id] = material
})(typeof window !== 'undefined' ? window : globalThis)
