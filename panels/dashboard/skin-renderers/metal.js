;(function (root) {
  'use strict'
  var SKIN_ID = 'liquid-metal-skin'
  var VERT = [
    'attribute vec2 aPos;',
    'void main() { gl_Position = vec4(aPos, 0.0, 1.0); }'
  ].join('\n')
  var FRAG = [
    'precision highp float;',
    'uniform vec2 uRes;',
    'uniform float uRadius;',
    'uniform float uTime;',
    'uniform vec2 uPointer;',
    'uniform float uRough;',
    'uniform float uReflect;',
    'uniform float uDisp;',
    'uniform float uDeform;',
    'uniform float uStrength;',
    'uniform float uDensity;',
    'uniform float uGlow;',
    'uniform vec3 uPrimary;',
    'uniform vec3 uSecondary;',
    'uniform float uTheme;',
    'float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
    'float sdRoundBox(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r; }',
    'float boxLight(vec2 p, vec2 c, vec2 h, float s){ vec2 q = abs(p - c) - h; float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); return 1.0 - smoothstep(-s, s, d); }',
    'vec3 envAt(vec2 st, vec2 drift, float rs){',
    '  vec3 col = mix(vec3(0.030, 0.033, 0.043), vec3(0.085, 0.094, 0.118), smoothstep(-1.0, 1.0, -st.y));',
    '  col += uSecondary * 0.022 * (1.0 - smoothstep(-0.9, 0.2, st.y));',
    '  vec2 kd = drift;',
    '  col += vec3(0.42, 0.44, 0.49) * 0.72 * boxLight(st, vec2(0.06, 0.02) + kd * 0.25, vec2(0.50, 0.38), 0.42 + rs * 2.2);',
    '  col += vec3(1.0, 0.985, 0.96) * 3.6 * boxLight(st, vec2(-0.60, -0.78) + kd * vec2(0.55, 0.4), vec2(0.38, 0.32), 0.12 + rs);',
    '  col += vec3(0.93, 0.96, 1.0) * 2.0 * boxLight(st, vec2(0.18, -0.86) + kd * vec2(0.9, 0.25), vec2(0.82, 0.42), 0.16 + rs);',
    '  col += vec3(1.0, 0.99, 0.97) * 3.0 * boxLight(st, vec2(0.86, -0.52) + kd * vec2(0.8, 0.3), vec2(0.15, 0.34), 0.10 + rs * 0.8);',
    '  col += vec3(0.90, 0.93, 1.0) * 2.4 * boxLight(st, vec2(-1.10, 0.06) + kd * vec2(0.5, 0.5), vec2(0.24, 0.80), 0.12 + rs);',
    '  col += vec3(0.86, 0.90, 1.0) * 1.1 * boxLight(st, vec2(1.10, 0.16) + kd * vec2(0.4, 0.5), vec2(0.22, 0.72), 0.14 + rs);',
    '  col += vec3(0.72, 0.78, 0.92) * 0.6 * boxLight(st, vec2(0.0, 1.08), vec2(1.25, 0.34), 0.25 + rs);',
    '  col += uSecondary * 0.5 * boxLight(st, vec2(-0.95, 0.55) + kd * 0.5, vec2(0.30, 0.25), 0.25 + rs);',
    '  return col;',
    '}',
    'vec3 shadeEnv(vec2 nxy, float disp, float soft, vec2 drift){',
    '  float m = length(nxy);',
    '  if (m > 2.6) nxy *= 2.6 / m;',
    '  vec3 N = normalize(vec3(nxy, 1.0));',
    '  vec2 st = 2.0 * N.z * N.xy * 1.55;',
    '  vec3 c;',
    '  float dd = disp;',
    '  c.r = envAt(st + vec2(dd, dd * 0.35), drift, soft).r;',
    '  c.g = envAt(st, drift, soft).g;',
    '  c.b = envAt(st - vec2(dd, dd * 0.35), drift, soft).b;',
    '  return c;',
    '}',
    'void main(){',
    '  vec2 P = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uRes.y;',
    '  float Wn = uRes.x / uRes.y;',
    '  float px = 1.0 / uRes.y;',
    '  float rr = uRadius / uRes.y;',
    '  vec2 hb = vec2(Wn * 0.5, 0.5);',
    '  vec2 c = P - hb;',
    '  float d = -sdRoundBox(c, hb, rr);',
    '  float e = px * 1.5;',
    '  vec2 g = vec2(',
    '    sdRoundBox(c + vec2(e, 0.0), hb, rr) - sdRoundBox(c - vec2(e, 0.0), hb, rr),',
    '    sdRoundBox(c + vec2(0.0, e), hb, rr) - sdRoundBox(c - vec2(0.0, e), hb, rr)',
    '  );',
    '  g = g / max(length(g), 1e-5);',
    '  float t = uTime;',
    '  vec2 ptr = (uPointer - 0.5) * 2.0;',
    '  vec2 drift = vec2(sin(t * 0.43) * 0.10, cos(t * 0.31) * 0.07) + ptr * vec2(0.40, 0.28);',
    '  float soft = uRough * 0.34;',
    '  float disp = 0.004 + uDisp * 0.026;',
    '  vec3 chrome = mix(vec3(0.96, 0.97, 1.0), uPrimary, 0.42) * (0.72 + 0.42 * uReflect);',
    '  vec2 sway = vec2(sin(t * 0.52), cos(t * 0.41)) * 0.007 * (0.35 + uDeform);',
    '  vec3 surf;',
    '  {',
    '    float tl = exp(-dot((P - vec2(0.24, 0.13)) * vec2(0.85, 1.0), (P - vec2(0.24, 0.13)) * vec2(0.85, 1.0)) * 3.2);',
    '    surf = vec3(0.022, 0.024, 0.033) + vec3(0.105, 0.114, 0.142) * tl;',
    '    vec2 ls = P - vec2(0.04, 0.62);',
    '    surf += vec3(0.016, 0.018, 0.025) * exp(-dot(ls, ls) * 8.0);',
    '    float uN = P.x / Wn;',
    '    float diag = exp(-pow((P.y - (0.90 - 0.34 * uN)) / 0.14, 2.0)) * smoothstep(0.02, 0.30, uN);',
    '    surf += vec3(0.070, 0.077, 0.097) * diag;',
    '    float midW = exp(-pow((P.y - 0.66) / 0.17, 2.0)) * smoothstep(0.30, 0.72, uN);',
    '    surf += vec3(0.045, 0.050, 0.066) * midW;',
    '    float topB = exp(-pow((P.x / Wn - 0.16) / 0.30, 2.0)) * (1.0 - smoothstep(0.06, 0.30, P.y));',
    '    surf += vec3(0.020, 0.023, 0.031) * topB;',
    '    vec2 pn = (P - vec2(Wn * 0.5, 0.55)) * 0.09;',
    '    surf += shadeEnv(pn, 0.003, 0.45, drift) * 0.030 * uReflect;',
    '    surf += (hash21(floor(P * 420.0)) - 0.5) * 0.006 * (0.4 + uDensity);',
    '    if (uTheme > 0.5) surf = mix(surf, vec3(0.34, 0.37, 0.44) + vec3(0.22, 0.23, 0.26) * tl, 0.86);',
    '  }',
    '  float wide = clamp((Wn - 2.2) * 0.16, 0.0, 0.55);',
    '  // ---- TOP-RIGHT LIQUID FOLD ----',
    '  {',
    '    vec2 s = vec2(Wn - P.x, P.y);',
    '    vec2 sp = vec2(s.x / (1.0 + wide), s.y) - sway;',
    '    float foldT = 0.45 + 0.85 * uDeform;',
    '    float bn = clamp((0.78 - sp.x) / 0.78, 1e-4, 1.0);',
    '    float f = 0.028 + 0.64 * pow(bn, 2.0);',
    '    float dfdx = -1.28 * bn;',
    '    float wob = 0.016 * sin(sp.x * 9.0 + t * 0.55) * uDeform * smoothstep(0.02, 0.12, sp.y);',
    '    float F = sp.y - f + wob;',
    '    vec2 gradF = normalize(vec2(dfdx, 1.0));',
    '    float mAsk = (1.0 - smoothstep(0.66, 0.86, sp.x)) * (1.0 - smoothstep(0.54, 0.68, sp.y));',
    '    if (mAsk > 0.001) {',
    '      float valley = exp(-pow((F - 0.044) / 0.050, 2.0));',
    '      surf *= 1.0 - 0.97 * valley * mAsk;',
    '      float under = exp(-pow((F - 0.108) / 0.042, 2.0));',
    '      surf += vec3(0.062, 0.074, 0.106) * under * mAsk * (0.60 + 0.45 * uDensity);',
    '      float under2 = exp(-pow((F - 0.40) / 0.11, 2.0));',
    '      surf += vec3(0.018, 0.022, 0.033) * under2 * mAsk;',
    '      surf *= 1.0 - 0.94 * exp(-pow((F + 0.040) / 0.044, 2.0)) * mAsk;',
    '      float wall = exp(-pow((F + 0.012) / 0.030, 2.0));',
    '      vec2 nWall = gradF * (1.05 * foldT * wall);',
    '      float above = 1.0 - smoothstep(-0.05, 0.02, F);',
    '      vec2 nSheet = vec2(-0.09, -0.10) * above + vec2(-0.06, -0.04) * wall;',
    '      vec3 envS = min(shadeEnv(nWall + nSheet, disp, soft + 0.05, drift) * chrome, vec3(1.5));',
    '      float up = max(-F, 0.0);',
    '      float cornerF = 0.25 + 0.75 * (1.0 - smoothstep(0.44, 0.60, sp.x));',
    '      float lip = exp(-pow((up - 0.105) / 0.022, 2.0));',
    '      float topGl = exp(-pow((sp.y - 0.030 - 0.085 * sp.x) / 0.018, 2.0));',
    '      float hot = exp(-pow((sp.x - 0.195) / 0.135, 2.0) - pow((sp.y - 0.112) / 0.085, 2.0));',
    '      float lobe2 = exp(-pow((sp.x - 0.400) / 0.075, 2.0) - pow((sp.y - 0.048) / 0.032, 2.0));',
    '      float sep = exp(-pow((sp.x - 0.325 - 0.90 * (sp.y - 0.06)) / 0.022, 2.0));',
    '      float wrap = exp(-pow((sp.x - 0.095) / 0.065, 2.0)) * smoothstep(0.255, 0.320, sp.y) * (1.0 - smoothstep(0.40, 0.52, sp.y));',
    '      vec2 pk = sp - vec2(0.108, 0.150);',
    '      vec2 pkr = vec2(pk.x * 0.90 - pk.y * 0.44, pk.x * 0.44 + pk.y * 0.90);',
    '      float pe = length(pkr / vec2(0.086, 0.106));',
    '      float pocket = 1.0 - smoothstep(0.15, 1.05, pe);',
    '      float tone = 0.07 + (0.98 * hot + 0.92 * lobe2 + 0.36 * lip + 0.30 * topGl) * cornerF + 0.62 * wrap;',
    '      tone *= 1.0 - 0.86 * pocket;',
    '      tone *= 1.0 - 0.88 * sep * (1.0 - pocket);',
    '      tone = clamp(tone, 0.0, 1.0);',
    '      vec3 silver = mix(vec3(0.040, 0.044, 0.058), vec3(0.50, 0.55, 0.67), smoothstep(0.14, 0.86, tone));',
    '      silver += vec3(0.66, 0.70, 0.80) * pow(smoothstep(0.62, 1.0, tone), 2.2) * 1.55;',
    '      vec3 sheetCol = silver * 0.88 + envS * 0.16 * tone;',
    '      float sheetW = clamp((1.0 - smoothstep(-0.100, -0.078, F)) * mAsk, 0.0, 1.0);',
    '      surf = mix(surf, sheetCol, sheetW);',
    '      float ridgeLine = exp(-pow(F / 0.0046, 2.0)) * (1.0 - 0.42 * smoothstep(0.28, 0.70, sp.x) + 0.75 * exp(-pow((sp.x - 0.50) / 0.055, 2.0))) + 0.10 * exp(-pow(F / 0.022, 2.0));',
    '      float spark = 0.82 + 0.18 * sin(sp.x * 46.0 + 1.3);',
    '      surf += vec3(0.95, 0.97, 1.0) * ridgeLine * spark * mAsk * (0.85 + 0.45 * uReflect);',
    '    }',
    '  }',
    '  // ---- BOTTOM-LEFT CURL ----',
    '  {',
    '    vec2 bl = vec2(P.x, 1.0 - P.y);',
    '    vec2 cc = bl - vec2(0.03, 0.03);',
    '    float r = length(cc) / (1.0 + wide * 0.60);',
    '    float th = atan(cc.y, cc.x);',
    '    float inCorner = (1.0 - smoothstep(0.55, 0.75, bl.x)) * (1.0 - smoothstep(0.55, 0.75, bl.y));',
    '    if (inCorner > 0.001) {',
    '      float Rc = 0.128 + 0.010 * sin(th * 2.0 - 0.5) + 0.005 * sin(t * 0.5) * uDeform;',
    '      float w = 0.022;',
    '      float ampT = smoothstep(0.01, 0.34, th) * (1.0 - smoothstep(1.2308, 1.5608, th));',
    '      ampT = pow(max(ampT, 1e-5), 0.7);',
    '      float q = (r - Rc) / w;',
    '      float band = (1.0 - smoothstep(0.22, 0.85, q)) * smoothstep(-2.1, -0.25, q);',
    '      float dhdr = ampT * (-(q + 0.55)) * band * 0.085;',
    '      vec2 radial = cc / max(r, 1e-4);',
    '      vec2 slopeBL = radial * dhdr;',
    '      vec2 slopeP = vec2(slopeBL.x * 1.30, -slopeBL.y * 1.30);',
    '      float innerDark = exp(-pow((q + 2.15) / 0.55, 2.0)) * ampT;',
    '      surf *= 1.0 - 0.80 * innerDark * inCorner;',
    '      float outerDark = exp(-pow((q - 1.45) / 0.40, 2.0)) * ampT;',
    '      surf *= 1.0 - 0.40 * outerDark * inCorner;',
    '      vec3 envC = min(shadeEnv(slopeP * 0.85, disp, soft + 0.06, drift) * chrome, vec3(1.6));',
    '      float hot = pow(max(band, 0.0), 1.55);',
    '      float crestBL = exp(-pow((q + 0.22) / 0.30, 2.0));',
    '      float arcGrad = 0.66 + 0.34 * exp(-pow((th - 0.72) / 0.55, 2.0));',
    '      vec3 curlCol = vec3(0.030, 0.035, 0.050) + vec3(0.96, 0.98, 1.0) * (hot * 1.05 + crestBL * 0.85) * arcGrad * (1.0 + 0.18 * envC.g) + envC * 0.26 * hot;',
    '      float cw = clamp(smoothstep(0.06, 0.62, band) * smoothstep(0.12, 0.65, ampT) * inCorner, 0.0, 1.0);',
    '      surf = mix(surf, curlCol, cw * 0.96);',
    '      float R2 = Rc - 0.080;',
    '      float band2 = exp(-pow((r - R2) / 0.012, 2.0));',
    '      float a2 = smoothstep(0.15, 0.9, th) * (1.0 - smoothstep(0.6708, 1.4208, th));',
    '      surf += vec3(0.66, 0.72, 0.84) * band2 * a2 * inCorner * 0.55 * uDensity;',
    '    }',
    '  }',
    '  // ---- MULTI-LAYER BEVEL ----',
    '  float T = clamp(0.027, 3.4 / uRes.y, 14.0 / uRes.y);',
    '  {',
    '    float chamfer = 1.0 - smoothstep(0.0, T * 0.36, d);',
    '    float groove = exp(-pow((d - T * 0.47) / (T * 0.078), 2.0));',
    '    float rim2 = exp(-pow((d - T * 0.70) / (T * 0.056), 2.0));',
    '    float innerShade = exp(-pow((d - T * 1.06) / (T * 0.30), 2.0));',
    '    surf *= 1.0 - 0.42 * innerShade;',
    '    vec3 chCol = shadeEnv(g * (1.95 * chamfer + 0.18), disp, soft, drift) * chrome * (0.82 + 0.34 * chamfer) + vec3(0.15, 0.17, 0.22) * (0.55 + 0.45 * chamfer);',
    '    float edgeF = 1.0 - smoothstep(0.0, T * 0.11, d);',
    '    chCol += vec3(0.54, 0.58, 0.68) * edgeF * (0.55 + 0.55 * uReflect);',
    '    vec3 grooveCol = vec3(0.004, 0.005, 0.007);',
    '    vec3 r2Col = shadeEnv(g * (0.62 * rim2 + 0.22), disp, soft, drift) * chrome * 1.0 + vec3(0.13, 0.15, 0.19);',
    '    float wC = 1.0 - smoothstep(T * 0.28, T * 0.38, d);',
    '    surf = mix(surf, grooveCol, clamp(groove * 0.97, 0.0, 1.0));',
    '    surf = mix(surf, r2Col, clamp(rim2 * 0.92, 0.0, 1.0));',
    '    surf = mix(surf, chCol, clamp(wC, 0.0, 1.0));',
    '  }',
    '  // ---- SPECULAR SWEEPS ----',
    '  float sxN = P.x / Wn;',
    '  float sweepShift = (uPointer.x - 0.5) * 0.05 + 0.014 * sin(t * 0.47);',
    '  float topS = exp(-pow((sxN - (0.42 + sweepShift)) / 0.045, 2.0));',
    '  float botS = exp(-pow((sxN - (0.29 - sweepShift * 0.5)) / 0.050, 2.0)) + 0.4 * exp(-pow((sxN - 0.70) / 0.035, 2.0));',
    '  float leftS = exp(-pow((P.y - (0.60 + (uPointer.y - 0.5) * 0.10)) / 0.11, 2.0));',
    '  float rightS = exp(-pow((P.y - 0.52) / 0.16, 2.0)) * 0.65;',
    '  float edgeProx = exp(-pow(d / (T * 0.9), 2.0));',
    '  float sweepGain = (0.55 + 0.75 * uReflect) * (0.7 + 0.5 * uGlow);',
    '  vec3 sweepCol = vec3(1.0, 0.985, 0.96);',
    '  vec3 sweep = vec3(0.0);',
    '  float wt = 1.0 - smoothstep(0.0, 0.10, P.y);',
    '  float wb = smoothstep(0.90, 1.0, P.y);',
    '  float wl = 1.0 - smoothstep(0.0, 0.10, P.x);',
    '  float wr = smoothstep(Wn - 0.10, Wn, P.x);',
    '  sweep += sweepCol * topS * 1.45 * wt;',
    '  sweep += sweepCol * botS * 1.05 * wb;',
    '  sweep += sweepCol * leftS * 1.25 * wl;',
    '  sweep += sweepCol * rightS * 0.9 * wr;',
    '  float tlC = exp(-pow((P.x + P.y) / 0.13, 2.0));',
    '  float blC = exp(-pow((P.x + (1.0 - P.y)) / 0.10, 2.0));',
    '  sweep += sweepCol * (tlC * 0.9 + blC * 1.1);',
    '  surf += sweep * edgeProx * sweepGain;',
    '  // ---- BLOOM ----',
    '  float halo = 0.0;',
    '  halo += topS * exp(-pow(P.y / 0.085, 2.0)) * 0.55;',
    '  halo += botS * exp(-pow((1.0 - P.y) / 0.060, 2.0)) * 0.26;',
    '  halo += leftS * exp(-pow(P.x / 0.08, 2.0)) * 0.35;',
    '  vec2 lh = vec2(Wn - P.x - 0.30, P.y - 0.15);',
    '  halo += exp(-dot(lh, lh) * 16.0) * 0.55;',
    '  vec2 chp = vec2(P.x - 0.12, (1.0 - P.y) - 0.12);',
    '  halo += exp(-dot(chp, chp) * 30.0) * 0.5;',
    '  halo += exp(-pow((sxN - 0.34) / 0.11, 2.0)) * exp(-pow((P.y - 0.90) / 0.10, 2.0)) * 0.35;',
    '  surf += vec3(0.80, 0.86, 1.0) * halo * (0.14 + 0.55 * uGlow);',
    '  surf *= 0.70 + 0.60 * uStrength;',
    '  vec3 col = 1.0 - exp(-max(surf, 0.0) * 1.32);',
    '  col = pow(col, vec3(0.94));',
    '  col += (hash21(gl_FragCoord.xy + t) - 0.5) * 0.012;',
    '  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);',
    '}'
  ].join('\n')
  var DEFAULTS = {
    skin: SKIN_ID, theme: 'dark', motion: true, reducedMotion: false,
    strength: 0.6, speed: 0.35, density: 0.55, glow: 0.45,
    colors: { primary: '#c8ccd8', secondary: '#8b7cf6' },
    width: 736, height: 95, radius: 14,
    tuning: {
      metalSkinRoughness: 28, metalSkinReflection: 82,
      metalSkinDispersion: 35, metalSkinDeform: 62
    }
  }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v) }
  function num(v, f) { v = Number(v); return isFinite(v) ? v : f }
  function parseColor(v, f) {
    if (typeof v !== 'string') return f
    var m = /^#?([0-9a-f]{6})$/i.exec(v.trim())
    if (m) {
      var n = parseInt(m[1], 16)
      return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
    }
    var s = /^#?([0-9a-f]{3})$/i.exec(v.trim())
    if (s) {
      return [parseInt(s[1][0] + s[1][0], 16) / 255, parseInt(s[1][1] + s[1][1], 16) / 255, parseInt(s[1][2] + s[1][2], 16) / 255]
    }
    return f
  }
  function normalizeOptions(raw, base) {
    var src = raw && typeof raw === 'object' ? raw : {}
    var b = base || DEFAULTS
    var tRaw = src.tuning && typeof src.tuning === 'object' ? src.tuning : {}
    var cRaw = src.colors && typeof src.colors === 'object' ? src.colors : {}
    var tuning = {
      metalSkinRoughness: clamp(num(tRaw.metalSkinRoughness, b.tuning.metalSkinRoughness), 0, 100),
      metalSkinReflection: clamp(num(tRaw.metalSkinReflection, b.tuning.metalSkinReflection), 0, 100),
      metalSkinDispersion: clamp(num(tRaw.metalSkinDispersion, b.tuning.metalSkinDispersion), 0, 100),
      metalSkinDeform: clamp(num(tRaw.metalSkinDeform, b.tuning.metalSkinDeform), 0, 100)
    }
    var primaryHex = typeof cRaw.primary === 'string' ? cRaw.primary : b.colors.primary
    var secondaryHex = typeof cRaw.secondary === 'string' ? cRaw.secondary : b.colors.secondary
    return {
      skin: SKIN_ID,
      theme: src.theme === 'light' ? 'light' : (src.theme === 'dark' ? 'dark' : b.theme),
      motion: typeof src.motion === 'boolean' ? src.motion : (src.motion === 0 ? false : (src.motion === 1 ? true : b.motion)),
      reducedMotion: typeof src.reducedMotion === 'boolean' ? src.reducedMotion : b.reducedMotion,
      strength: clamp(num(src.strength, b.strength), 0, 1),
      speed: clamp(num(src.speed, b.speed), 0, 1),
      density: clamp(num(src.density, b.density), 0, 1),
      glow: clamp(num(src.glow, b.glow), 0, 1),
      colors: {
        primary: primaryHex, secondary: secondaryHex,
        primaryRgb: parseColor(primaryHex, parseColor(DEFAULTS.colors.primary, [0.78, 0.8, 0.85])),
        secondaryRgb: parseColor(secondaryHex, parseColor(DEFAULTS.colors.secondary, [0.55, 0.49, 0.96]))
      },
      width: clamp(num(src.width, b.width), 1, 10000),
      height: clamp(num(src.height, b.height), 1, 10000),
      radius: clamp(num(src.radius, b.radius), 0, 400),
      tuning: tuning
    }
  }

  function create(container, rawOptions) {
    var doc = root.document
    var opts = normalizeOptions(rawOptions, DEFAULTS)
    var disposed = false
    var layer = doc.createElement('div')
    layer.className = 'orac-v2-layer orac-v2-metal-layer'
    layer.setAttribute('data-material', SKIN_ID)
    layer.setAttribute('aria-hidden', 'true')
    layer.style.cssText = 'position:absolute;inset:0;top:0;left:0;right:0;bottom:0;pointer-events:none;z-index:0;overflow:hidden;border-radius:inherit;'
    layer.style.position = 'absolute'
    layer.style.inset = '0'
    layer.style.pointerEvents = 'none'
    layer.style.zIndex = '0'
    layer.style.overflow = 'hidden'
    layer.style.borderRadius = 'inherit'
    var canvas = doc.createElement('canvas')
    canvas.className = 'orac-v2-metal-canvas'
    canvas.style.cssText = 'display:block;width:100%;height:100%;pointer-events:none;'
    canvas.style.display = 'block'
    canvas.style.width = '100%'
    canvas.style.height = '100%'
    layer.appendChild(canvas)
    if (container) {
      if (container.firstChild) container.insertBefore(layer, container.firstChild)
      else container.appendChild(layer)
    }

    var gl = null, glInfo = null, ctx2d = null
    var cssW = opts.width, cssH = opts.height, cssRadius = opts.radius
    var dpr = 1, time = 0, lastTs = 0, rafId = 0, lastDrawTs = 0, frameCount = 0
    var pointer = { x: 0.5, y: 0.5, active: false }
    var prefersReduced = false
    var mq = null

    function tryWebGL() {
      if (!canvas || typeof canvas.getContext !== 'function') return false
      var names = ['webgl', 'experimental-webgl', 'webgl2']
      var ctx = null
      for (var i = 0; i < names.length && !ctx; i++) {
        try { ctx = canvas.getContext(names[i], { antialias: false, alpha: true, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: true }) } catch (err) { ctx = null }
      }
      if (!ctx) return false
      try {
        var vs = ctx.createShader(ctx.VERTEX_SHADER)
        ctx.shaderSource(vs, VERT)
        ctx.compileShader(vs)
        if (!ctx.getShaderParameter(vs, ctx.COMPILE_STATUS)) return false
        var fs = ctx.createShader(ctx.FRAGMENT_SHADER)
        ctx.shaderSource(fs, FRAG)
        ctx.compileShader(fs)
        if (!ctx.getShaderParameter(fs, ctx.COMPILE_STATUS)) return false
        var prog = ctx.createProgram()
        ctx.attachShader(prog, vs)
        ctx.attachShader(prog, fs)
        ctx.linkProgram(prog)
        if (!ctx.getProgramParameter(prog, ctx.LINK_STATUS)) return false
        ctx.useProgram(prog)
        var buf = ctx.createBuffer()
        ctx.bindBuffer(ctx.ARRAY_BUFFER, buf)
        ctx.bufferData(ctx.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), ctx.STATIC_DRAW)
        var loc = ctx.getAttribLocation(prog, 'aPos')
        ctx.enableVertexAttribArray(loc)
        ctx.vertexAttribPointer(loc, 2, ctx.FLOAT, false, 0, 0)
        var namesU = ['uRes', 'uRadius', 'uTime', 'uPointer', 'uRough', 'uReflect', 'uDisp', 'uDeform', 'uStrength', 'uDensity', 'uGlow', 'uPrimary', 'uSecondary', 'uTheme']
        var u = {}
        for (var k = 0; k < namesU.length; k++) u[namesU[k]] = ctx.getUniformLocation(prog, namesU[k])
        ctx.disable(ctx.DEPTH_TEST)
        ctx.disable(ctx.BLEND)
        gl = ctx
        glInfo = { prog: prog, u: u }
        return true
      } catch (err2) {
        try { if (ctx && ctx.getExtension) { var lose = ctx.getExtension('WEBGL_lose_context'); if (lose && lose.loseContext) lose.loseContext() } } catch (e3) {}
        return false
      }
    }

    if (!tryWebGL()) {
      gl = null
      glInfo = null
      try {
        ctx2d = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null
      } catch (err) { ctx2d = null }
    }

    function measure() {
      var w = 0, h = 0, rad = 0
      try {
        if (container && typeof container.getBoundingClientRect === 'function') {
          var rect = container.getBoundingClientRect()
          if (rect) { w = num(rect.width, 0); h = num(rect.height, 0) }
        }
      } catch (err) {}
      if (!(w > 0)) w = opts.width
      if (!(h > 0)) h = opts.height
      try {
        if (container && typeof root.getComputedStyle === 'function') {
          var cs = root.getComputedStyle(container)
          var br = cs && cs.borderRadius ? parseFloat(cs.borderRadius) : NaN
          if (isFinite(br)) rad = br
        }
      } catch (err2) {}
      if (!(rad >= 0)) rad = opts.radius
      cssW = Math.max(1, w)
      cssH = Math.max(1, h)
      cssRadius = clamp(rad, 0, Math.min(cssW, cssH) / 2)
      var ndpr = num(root.devicePixelRatio, 1)
      dpr = clamp(ndpr, 1, 2)
      var tw = Math.max(1, Math.round(cssW * dpr))
      var th = Math.max(1, Math.round(cssH * dpr))
      if (canvas.width !== tw || canvas.height !== th) {
        canvas.width = tw
        canvas.height = th
      }
      return { w: tw, h: th, r: cssRadius * dpr }
    }

    function drawFallback(W, H, rad) {
      var c = ctx2d
      if (!c) return
      var T = clamp(0.034, 4.6 / H, 19.0 / H) * H
      var t = time, S = H
      var pc = opts.colors.primaryRgb, sc = opts.colors.secondaryRgb
      var bright = 0.70 + 0.60 * opts.strength
      function rgba(r, g, b, a) {
        return 'rgba(' + Math.round(clamp(r * bright, 0, 1) * 255) + ',' + Math.round(clamp(g * bright, 0, 1) * 255) + ',' + Math.round(clamp(b * bright, 0, 1) * 255) + ',' + a + ')'
      }
      try {
        if (opts.theme === 'light') {
          var lg = c.createLinearGradient(0, 0, W, H)
          lg.addColorStop(0, '#8f96a3'); lg.addColorStop(0.5, '#6d7380'); lg.addColorStop(1, '#565c69')
          c.fillStyle = lg
        } else {
          var bg = c.createLinearGradient(0, 0, W, H)
          bg.addColorStop(0, '#24272f'); bg.addColorStop(0.4, '#14161c'); bg.addColorStop(1, '#0a0b0e')
          c.fillStyle = bg
        }
        c.fillRect(0, 0, W, H)
        var pdx = (pointer.x - 0.5), pdy = (pointer.y - 0.5)
        // top-left graphite glow
        var tl = c.createRadialGradient(0.30 * S, 0.18 * S, 0, 0.30 * S, 0.18 * S, 0.8 * S)
        tl.addColorStop(0, rgba(0.42, 0.45, 0.52, 0.55)); tl.addColorStop(1, rgba(0.42, 0.45, 0.52, 0))
        c.fillStyle = tl; c.fillRect(0, 0, W, H)
        // top-right fold: valley shader band
        c.save()
        var rx = W - 0.78 * S, ry = 0.02 * S
        var ridge = c.createLinearGradient(W - 0.55 * S, 0.05 * S, W - 0.05 * S, 0.55 * S)
        ridge.addColorStop(0, rgba(0.55, 0.58, 0.66, 0.0)); ridge.addColorStop(0.45, rgba(0.62, 0.65, 0.74, 0.55)); ridge.addColorStop(1, rgba(0.25, 0.27, 0.33, 0.0))
        c.fillStyle = ridge
        c.beginPath()
        c.moveTo(rx, ry)
        c.bezierCurveTo(W - 0.40 * S, 0.10 * S, W - 0.18 * S, 0.26 * S, W + 0.02 * S, 0.62 * S)
        c.lineTo(W, 0.30 * S); c.lineTo(W - 0.15 * S, 0); c.closePath(); c.fill()
        // dark valley stroke
        c.strokeStyle = 'rgba(4,5,7,0.85)'
        c.lineWidth = 0.045 * S
        c.beginPath()
        c.moveTo(rx, ry + 0.03 * S)
        c.bezierCurveTo(W - 0.40 * S, 0.13 * S, W - 0.18 * S, 0.29 * S, W + 0.02 * S, 0.65 * S)
        c.stroke()
        // bright ridge line
        c.strokeStyle = rgba(0.95, 0.96, 1.0, 0.9)
        c.lineWidth = Math.max(1, 0.009 * S)
        c.beginPath()
        c.moveTo(rx, ry)
        c.bezierCurveTo(W - 0.40 * S, 0.10 * S, W - 0.18 * S, 0.26 * S, W + 0.02 * S, 0.62 * S)
        c.stroke()
        c.restore()
        // chrome lobe
        c.save()
        var lx = W - 0.205 * S + pdx * 0.01 * S, ly = 0.185 * S + pdy * 0.01 * S
        c.translate(lx, ly); c.rotate(0.38)
        c.scale(0.150 * S, 0.180 * S)
        var lobe = c.createRadialGradient(-0.32, -0.42, 0.02, 0, 0, 1.08)
        lobe.addColorStop(0, rgba(0.98, 0.99, 1.0, 1)); lobe.addColorStop(0.35, rgba(0.78, 0.80, 0.85, 1))
        lobe.addColorStop(0.72, rgba(0.42, 0.44, 0.50, 1)); lobe.addColorStop(1, rgba(0.10, 0.11, 0.14, 1))
        c.fillStyle = lobe
        c.beginPath(); c.arc(0, 0, 1, 0, Math.PI * 2); c.fill()
        c.restore()
        c.strokeStyle = 'rgba(3,4,6,0.9)'; c.lineWidth = 0.035 * S
        c.beginPath(); c.ellipse(lx, ly, 0.185 * S, 0.20 * S, 0.38, 0, Math.PI * 2); c.stroke()
        // bottom-left curl
        c.save()
        var Rc = 0.16 * S, cx = 0.03 * S, cy = H - 0.03 * S
        c.lineCap = 'round'
        c.strokeStyle = 'rgba(4,5,7,0.8)'; c.lineWidth = 0.06 * S
        c.beginPath(); c.arc(cx, cy, Rc - 0.04 * S, -Math.PI / 2, 0); c.stroke()
        var cg = c.createLinearGradient(0, cy - Rc, Rc, cy)
        cg.addColorStop(0, rgba(0.55, 0.58, 0.68, 0.25)); cg.addColorStop(0.5, rgba(0.96, 0.97, 1.0, 0.95)); cg.addColorStop(1, rgba(0.55, 0.58, 0.68, 0.25))
        c.strokeStyle = cg; c.lineWidth = 0.032 * S
        c.beginPath(); c.arc(cx, cy, Rc, -Math.PI / 2, 0); c.stroke()
        c.restore()
        // bevel rings
        function rrect(inset) {
          var x = inset, y = inset, w = W - inset * 2, h = H - inset * 2
          var r = Math.max(0, rad - inset)
          c.beginPath()
          if (r > 0 && typeof c.arcTo === 'function') {
            c.moveTo(x + r, y)
            c.lineTo(x + w - r, y); c.arcTo(x + w, y, x + w, y + r, r)
            c.lineTo(x + w, y + h - r); c.arcTo(x + w, y + h, x + w - r, y + h, r)
            c.lineTo(x + r, y + h); c.arcTo(x, y + h, x, y + h - r, r)
            c.lineTo(x, y + r); c.arcTo(x, y, x + r, y, r)
            c.closePath()
          } else {
            c.rect(x, y, w, h)
          }
        }
        var hot = c.createLinearGradient(0, 0, 0, H)
        hot.addColorStop(0, rgba(0.98, 0.99, 1.0, 0.95)); hot.addColorStop(0.5, rgba(0.72, 0.75, 0.84, 0.75)); hot.addColorStop(1, rgba(0.92, 0.94, 1.0, 0.8))
        c.strokeStyle = hot; c.lineWidth = Math.max(1.2, T * 0.34)
        rrect(T * 0.15); c.stroke()
        c.strokeStyle = 'rgba(4,5,8,0.9)'; c.lineWidth = Math.max(1, T * 0.2)
        rrect(T * 0.52); c.stroke()
        c.strokeStyle = rgba(0.82, 0.85, 0.93, 0.55); c.lineWidth = Math.max(1, T * 0.16)
        rrect(T * 0.80); c.stroke()
        // sweep glows
        var sx = (0.42 + pdx * 0.05 + 0.01 * Math.sin(t * 0.5)) * W
        var gt = c.createRadialGradient(sx, 0, 0, sx, 0, 0.22 * S)
        gt.addColorStop(0, rgba(1.0, 0.99, 0.97, 0.9)); gt.addColorStop(1, rgba(1.0, 0.99, 0.97, 0))
        c.save(); c.globalCompositeOperation = 'lighter'; c.fillStyle = gt; c.fillRect(sx - 0.25 * S, 0, 0.5 * S, 0.1 * S)
        var bx = (0.30 - pdx * 0.03) * W
        var gb = c.createRadialGradient(bx, H, 0, bx, H, 0.22 * S)
        gb.addColorStop(0, rgba(1.0, 0.99, 0.97, 0.8)); gb.addColorStop(1, rgba(1.0, 0.99, 0.97, 0))
        c.fillStyle = gb; c.fillRect(bx - 0.25 * S, H - 0.1 * S, 0.5 * S, 0.1 * S)
        var lyc = (0.60 + pdy * 0.1) * H
        var glf = c.createRadialGradient(0, lyc, 0, 0, lyc, 0.16 * S)
        glf.addColorStop(0, rgba(1.0, 0.99, 0.97, 0.75)); glf.addColorStop(1, rgba(1.0, 0.99, 0.97, 0))
        c.fillStyle = glf; c.fillRect(0, lyc - 0.2 * S, 0.09 * S, 0.4 * S)
        c.restore()
      } catch (err) {}
    }

    function draw() {
      if (disposed) return
      var m = measure()
      frameCount++
      if (gl && glInfo) {
        var u = glInfo.u
        gl.viewport(0, 0, m.w, m.h)
        var tn = opts.tuning
        if (u.uRes) gl.uniform2f(u.uRes, m.w, m.h)
        if (u.uRadius) gl.uniform1f(u.uRadius, m.r)
        if (u.uTime) gl.uniform1f(u.uTime, time)
        if (u.uPointer) gl.uniform2f(u.uPointer, pointer.x, pointer.y)
        if (u.uRough) gl.uniform1f(u.uRough, tn.metalSkinRoughness / 100)
        if (u.uReflect) gl.uniform1f(u.uReflect, tn.metalSkinReflection / 100)
        if (u.uDisp) gl.uniform1f(u.uDisp, tn.metalSkinDispersion / 100)
        if (u.uDeform) gl.uniform1f(u.uDeform, tn.metalSkinDeform / 100)
        if (u.uStrength) gl.uniform1f(u.uStrength, opts.strength)
        if (u.uDensity) gl.uniform1f(u.uDensity, opts.density)
        if (u.uGlow) gl.uniform1f(u.uGlow, opts.glow)
        var pc = opts.colors.primaryRgb, sc = opts.colors.secondaryRgb
        if (u.uPrimary) gl.uniform3f(u.uPrimary, pc[0], pc[1], pc[2])
        if (u.uSecondary) gl.uniform3f(u.uSecondary, sc[0], sc[1], sc[2])
        if (u.uTheme) gl.uniform1f(u.uTheme, opts.theme === 'light' ? 1 : 0)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
      } else {
        drawFallback(m.w, m.h, m.r)
      }
    }

    function shouldAnimate() {
      return !disposed && opts.motion !== false && opts.reducedMotion !== true && opts.speed > 0 && !prefersReduced
    }
    function schedule() {
      if (rafId || typeof root.requestAnimationFrame !== 'function') return
      rafId = root.requestAnimationFrame(tick)
    }
    function tick(ts) {
      rafId = 0
      if (disposed) return
      var now = typeof ts === 'number' && isFinite(ts) ? ts : (root.performance && root.performance.now ? root.performance.now() : Date.now())
      var dt = lastTs ? Math.min(0.12, Math.max(0, (now - lastTs) / 1000)) : 0.016
      lastTs = now
      if (shouldAnimate()) {
        time += dt * (0.2 + opts.speed * 1.8)
        if (!lastDrawTs || now - lastDrawTs >= 22 || now < lastDrawTs) {
          lastDrawTs = now
          draw()
        }
        schedule()
      } else {
        draw()
      }
    }
    function syncAnimation() {
      if (shouldAnimate()) schedule()
      else {
        if (rafId && typeof root.cancelAnimationFrame === 'function') root.cancelAnimationFrame(rafId)
        rafId = 0
        lastTs = 0
      }
    }

    var ro = null
    if (typeof root.ResizeObserver === 'function') {
      try {
        ro = new root.ResizeObserver(function () { if (!disposed) { draw(); } })
        ro.observe(container)
      } catch (err) { ro = null }
    }
    var onWinResize = function () { if (!disposed) draw() }
    if (typeof root.addEventListener === 'function') {
      try { root.addEventListener('resize', onWinResize) } catch (err2) {}
    }
    if (typeof root.matchMedia === 'function') {
      try {
        mq = root.matchMedia('(prefers-reduced-motion: reduce)')
        if (mq) {
          prefersReduced = !!mq.matches
          var onMq = function (ev) {
            prefersReduced = !!(ev && 'matches' in ev ? ev.matches : mq.matches)
            if (prefersReduced) { if (rafId && typeof root.cancelAnimationFrame === 'function') root.cancelAnimationFrame(rafId); rafId = 0; draw() }
            else syncAnimation()
          }
          if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onMq)
          else if (typeof mq.addListener === 'function') mq.addListener(onMq)
          layer.__oracMqCleanup = function () {
            try {
              if (typeof mq.removeEventListener === 'function') mq.removeEventListener('change', onMq)
              else if (typeof mq.removeListener === 'function') mq.removeListener(onMq)
            } catch (e) {}
          }
        }
      } catch (err3) {}
    }

    draw()
    syncAnimation()

    var controller = {
      update: function (next) {
        if (disposed) return controller
        opts = normalizeOptions(next, opts)
        if (gl && glInfo) { /* uniforms read fresh each draw */ }
        draw()
        syncAnimation()
        return controller
      },
      setPointer: function (nx, ny) {
        if (disposed) return controller
        var x = clamp(num(nx, 0.5), 0, 1), y = clamp(num(ny, 0.5), 0, 1)
        pointer.x = x; pointer.y = y; pointer.active = true
        if (!rafId) draw()
        return controller
      },
      clearPointer: function () {
        if (disposed) return controller
        pointer.x = 0.5; pointer.y = 0.5; pointer.active = false
        if (!rafId) draw()
        return controller
      },
      resize: function () {
        if (disposed) return controller
        draw()
        return controller
      },
      dispose: function () {
        if (disposed) return
        disposed = true
        if (rafId && typeof root.cancelAnimationFrame === 'function') { try { root.cancelAnimationFrame(rafId) } catch (e) {} }
        rafId = 0
        if (ro) { try { ro.disconnect() } catch (e2) {} ro = null }
        if (typeof root.removeEventListener === 'function') { try { root.removeEventListener('resize', onWinResize) } catch (e3) {} }
        if (layer.__oracMqCleanup) { layer.__oracMqCleanup(); layer.__oracMqCleanup = null }
        if (gl) {
          try {
            var ext = gl.getExtension && gl.getExtension('WEBGL_lose_context')
            if (ext && ext.loseContext) ext.loseContext()
          } catch (e4) {}
          gl = null; glInfo = null
        }
        ctx2d = null
        if (layer && layer.parentNode) { try { layer.parentNode.removeChild(layer) } catch (e5) {} }
      },
      diagnostics: function () {
        return {
          skin: SKIN_ID,
          webgl: !!(gl && glInfo),
          layers: gl && glInfo ? ['webgl-shader', 'scoped-layer'] : ['canvas-2d-fallback', 'scoped-layer'],
          animated: shouldAnimate(),
          pointerActive: pointer.active,
          frames: frameCount,
          size: [cssW, cssH],
          radius: cssRadius,
          dpr: dpr
        }
      }
    }
    return controller
  }

  var material = {
    id: SKIN_ID,
    version: 2,
    defaults: DEFAULTS,
    normalizeOptions: function (o) { return normalizeOptions(o, DEFAULTS) },
    create: create
  }
  root.OrcaSkinV2Materials = root.OrcaSkinV2Materials || {}
  root.OrcaSkinV2Materials[material.id] = material
})(typeof window !== 'undefined' ? window : globalThis)
