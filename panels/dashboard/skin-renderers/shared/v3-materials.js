/*
 * Shared V3 material engine for the eight Orca FX composer skins.
 *
 * Classic script on purpose: it is concatenated into the injector's evaluated
 * source and loaded with a <script> tag by the dashboard panel. The eight
 * per-skin files only register their material metadata; this file owns the
 * shared WebGL context, the 30 fps scheduler and the high-detail Canvas 2D
 * fallback used when WebGL is unavailable.
 *
 * The GLSL materials were originally derived from the V3 material prototype
 * and are extended here with per-material tuning uniforms, pointer response,
 * theme-aware output and a slightly richer multi-octave noise stack.
 */
;(function (root) {
  'use strict'

  var VERSION = 2

  var SKINS = {
    nebula: {
      mode: 0,
      base: '#14172f',
      lightBase: '#eef0fa',
      edge: ['#a79aff', '#565dc0', '#d1a9ff'],
      accent: '#dedaff',
      tuning: { nebulaDensity: 55, nebulaGlow: 60, nebulaStars: 45, nebulaBand: 55 }
    },
    ripple: {
      mode: 1,
      base: '#122b43',
      lightBase: '#eaf5fb',
      edge: ['#c3edff', '#4a87b6', '#7bd3ff'],
      accent: '#d2edff',
      tuning: { rippleFrequency: 50, rippleCaustic: 55, rippleRefraction: 50, rippleFlow: 45 }
    },
    obsidian: {
      mode: 2,
      base: '#090d16',
      lightBase: '#eef1f7',
      edge: ['#c0cde8', '#353c4f', '#9db0ce'],
      accent: '#e0e7f8',
      tuning: { obsidianFacet: 55, obsidianWidth: 45, obsidianReflection: 60, obsidianSharpness: 55 }
    },
    dawn: {
      mode: 3,
      base: '#33354f',
      lightBase: '#f4edf2',
      edge: ['#d8d4ff', '#8585a8', '#ffd4c0'],
      accent: '#eee2ff',
      tuning: { dawnFog: 55, dawnSunGlow: 50, dawnHorizon: 50, dawnSunSize: 40 }
    },
    cyber: {
      mode: 4,
      base: '#101629',
      lightBase: '#eef2fa',
      edge: ['#29e9ff', '#766af0', '#ff89e0'],
      accent: '#ffd2f3',
      tuning: { cyberCircuit: 50, cyberMatrix: 55, cyberFlicker: 35, cyberEdgeGlow: 50 }
    },
    jade: {
      mode: 5,
      base: '#10312e',
      lightBase: '#edf6f1',
      edge: ['#e8dba8', '#6eb9a6', '#f2e0af'],
      accent: '#fff0cd',
      tuning: { jadeVein: 50, jadeMineral: 55, jadeGold: 45, jadeTranslucency: 55 }
    },
    silk: {
      mode: 6,
      base: '#292c49',
      lightBase: '#f4f2fa',
      edge: ['#dfdbff', '#7779b6', '#e0d1f4'],
      accent: '#e6e1ff',
      tuning: { silkFold: 55, silkFoldDepth: 50, silkSheen: 55, silkFlow: 45 }
    },
    lava: {
      mode: 7,
      base: '#20181c',
      lightBase: '#f6efec',
      edge: ['#ffca7b', '#ad573a', '#ff984c'],
      accent: '#ffddc4',
      tuning: { lavaCrack: 55, lavaHeat: 55, lavaCrystal: 50, lavaGlow: 55 }
    }
  }

  var SKIN_IDS = Object.keys(SKINS)

  /* -- options ------------------------------------------------------------ */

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

  function bool(value, fallback) {
    return value === undefined || value === null ? fallback : Boolean(value)
  }

  function normalizeHex(value, fallback) {
    if (typeof value !== 'string') return fallback
    var text = value.trim().toLowerCase()
    if (/^#[0-9a-f]{6}$/.test(text)) return text
    if (/^#[0-9a-f]{3}$/.test(text)) {
      return '#' + text[1] + text[1] + text[2] + text[2] + text[3] + text[3]
    }
    return fallback
  }

  function hexToRgb01(value) {
    var text = normalizeHex(value, '#ffffff').slice(1)
    return [
      parseInt(text.slice(0, 2), 16) / 255,
      parseInt(text.slice(2, 4), 16) / 255,
      parseInt(text.slice(4, 6), 16) / 255
    ]
  }

  function defaultColors(skin) {
    var spec = SKINS[skin]
    return { primary: spec.edge[0], secondary: spec.edge[2] }
  }

  function normalizeOptions(skin, raw) {
    var spec = SKINS[skin]
    var o = raw && typeof raw === 'object' ? raw : {}
    var colors = o.colors && typeof o.colors === 'object' ? o.colors : {}
    var tuning = o.tuning && typeof o.tuning === 'object' ? o.tuning : {}
    var baseTuning = spec.tuning
    var outTuning = {}
    for (var key in baseTuning) {
      if (!Object.prototype.hasOwnProperty.call(baseTuning, key)) continue
      outTuning[key] = clamp(num(tuning[key], baseTuning[key]), 0, 100)
    }
    if (skin === 'silk') outTuning.silkFold = Math.round(outTuning.silkFold)
    if (skin === 'jade') outTuning.jadeVein = Math.round(outTuning.jadeVein)
    var defaults = defaultColors(skin)
    return {
      skin: skin,
      theme: o.theme === 'light' ? 'light' : 'dark',
      motion: bool(o.motion, true),
      reducedMotion: bool(o.reducedMotion, false),
      strength: clamp01(num(o.strength, 0.6)),
      speed: clamp01(num(o.speed, 0.35)),
      density: clamp01(num(o.density, 0.55)),
      glow: clamp01(num(o.glow, 0.45)),
      colors: {
        primary: normalizeHex(colors.primary, defaults.primary),
        secondary: normalizeHex(colors.secondary, defaults.secondary)
      },
      width: Math.max(1, num(o.width, 736)),
      height: Math.max(1, num(o.height, 95)),
      radius: Math.max(0, num(o.radius, 14)),
      tuning: outTuning
    }
  }

  /* -- GLSL --------------------------------------------------------------- */

  var VERT_SRC = 'attribute vec2 aPos;void main(){gl_Position=vec4(aPos,0.0,1.0);}'

  var FRAG_SRC = [
    '#ifdef GL_FRAGMENT_PRECISION_HIGH',
    'precision highp float;',
    '#else',
    'precision mediump float;',
    '#endif',
    'uniform vec2 uSize;',
    'uniform float uTime;',
    'uniform float uIntensity;',
    'uniform float uMode;',
    'uniform float uDensity;',
    'uniform float uGlow;',
    'uniform float uTheme;',
    'uniform float uPointerAmt;',
    'uniform vec2 uPointer;',
    'uniform vec4 uTune;',
    'uniform vec3 uTint;',
    'uniform float uTintAmt;',
    'float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}',
    'float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x),mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),f.x),f.y);}',
    'float fbm(vec2 p){float v=0.0,a=0.5;mat2 m=mat2(0.8,0.6,-0.6,0.8);for(int i=0;i<5;i++){v+=a*noise(p);p=m*p*2.03+7.1;a*=0.5;}return v;}',
    'float fbm3(vec2 p){float v=0.0,a=0.5;mat2 m=mat2(0.8,0.6,-0.6,0.8);for(int i=0;i<3;i++){v+=a*noise(p);p=m*p*2.03+7.1;a*=0.5;}return v;}',
    'float ridge(float x,float k){return exp(-abs(x)*k);}',
    'vec2 warp(vec2 p){return vec2(fbm(p+vec2(7.1,2.3)),fbm(p+vec2(2.2,8.7)));}',
    'float lineSeg(vec2 p,vec2 a,vec2 b){vec2 pa=p-a,ba=b-a;return length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.0,1.0));}',
    'vec3 nebula(vec2 uv,vec2 p,float t){',
    ' vec3 col=mix(vec3(0.030,0.040,0.105),vec3(0.115,0.095,0.235),uv.y);',
    ' float dens=mix(0.78,1.24,uTune.x/100.0);',
    ' vec2 q=p*1.7*dens+vec2(t*0.020,0.0);vec2 w=warp(q*1.2);float n=fbm(q+3.5*w);float fine=fbm(q*6.0+w*3.0);',
    ' float core=uTune.y/100.0;float spread=mix(0.42,0.68,uTune.w/100.0);',
    ' float path=0.22+spread*smoothstep(0.30,1.0,uv.x)+0.10*sin(uv.x*13.0+0.4);',
    ' float d=uv.y-path+(n-0.48)*0.72;float cloud=exp(-d*d*7.2)*smoothstep(0.16,0.92,uv.x);',
    ' float fil=exp(-abs(d+(fine-0.5)*0.26)*14.0);float body=cloud*pow(max(n,0.01),1.65)*1.95;',
    ' col+=body*mix(vec3(0.15,0.21,0.72),vec3(0.58,0.15,0.56),smoothstep(0.34,0.74,n));',
    ' col+=fil*cloud*vec3(0.70,0.17,0.48)*(0.30+fine*0.88);',
    ' col+=pow(fil,2.3)*cloud*vec3(1.0,0.44,0.50)*(0.24+core*0.78);',
    ' col+=cloud*pow(fine,3.0)*vec3(0.24,0.30,0.88);',
    ' col+=vec3(0.30,0.18,0.64)*smoothstep(0.40,0.96,uv.x)*exp(-abs(d)*2.1)*cloud*0.22;',
    ' vec2 grid=p*47.0;vec2 cell=floor(grid),f=fract(grid)-vec2(hash(cell),hash(cell+19.0));',
    ' float st=hash(cell+37.0);float threshold=mix(0.995,0.942,uTune.z/100.0);',
    ' float star=exp(-dot(f,f)*95.0)*step(threshold,st);',
    ' col+=star*(0.38+0.62*noise(cell+t*0.13))*vec3(0.92,0.92,1.0);',
    ' vec2 s=(uv-vec2(0.52,0.60))*vec2(5.0,1.0);',
    ' col+=vec3(0.72,0.64,1.0)*(exp(-abs(s.x)*180.0-abs(s.y)*40.0)+exp(-abs(s.x)*30.0-abs(s.y)*210.0))*0.62;',
    ' return col;}',
    'vec3 ripple(vec2 uv,vec2 p,float t){',
    ' vec3 col=mix(vec3(0.042,0.112,0.190),vec3(0.072,0.180,0.278),uv.y);',
    ' float freq=mix(0.66,1.30,uTune.x/100.0);float flow=mix(0.35,1.60,uTune.w/100.0);',
    ' vec2 q=p*1.45*freq;vec2 w=warp(q*0.58+vec2(t*0.028*flow,-t*0.020*flow));',
    ' float b1=0.5+0.5*sin(q.x*1.75+q.y*0.45+2.30*w.x+t*0.070*flow);',
    ' float b2=0.5+0.5*sin(q.y*2.15-q.x*0.55+2.10*w.y-t*0.052*flow);',
    ' float b3=0.5+0.5*sin(q.x*1.05+q.y*2.55+1.70*w.x+1.25*w.y+t*0.040*flow);',
    ' float s1=pow(b1,mix(4.0,7.0,uTune.y/100.0));',
    ' float s2=pow(b2,mix(5.0,9.0,uTune.y/100.0));',
    ' float s3=pow(b3,mix(6.0,11.0,uTune.y/100.0));',
    ' float mask=smoothstep(0.16,1.0,uv.x)*(0.38+0.62*uv.y)+0.12;',
    ' float refr=(uTune.z/100.0-0.5);',
    ' col+=vec3(0.10,0.34,0.52)*(s1*0.72+s2*0.55+s3*0.34)*mask*0.62;',
    ' col+=vec3(0.48,0.76,0.96)*pow(max(s1*0.75+0.25*s2,0.0),3.0)*mask*0.30;',
    ' col+=vec3(0.72,0.90,1.0)*pow(max(s1,0.0),7.0)*mask*0.22;',
    ' col+=vec3(0.52,0.78,1.0)*refr*s2*mask*0.18;',
    ' float fine=0.5+0.5*sin(q.x*5.0+q.y*2.4+3.8*w.y+t*0.09*flow);',
    ' col+=vec3(0.42,0.70,0.92)*pow(fine,18.0)*mask*0.08;',
    ' col+=vec3(0.07,0.16,0.26)*exp(-pow((uv.y-(0.10+0.12*sin(uv.x*7.0)))*5.0,2.0))*0.45;',
    ' float arc=0.5+0.5*sin(q.y*1.15+q.x*0.35+t*0.035*flow);',
    ' col+=vec3(0.12,0.34,0.50)*pow(arc,8.0)*mask*0.20;',
    ' col+=vec3(0.32,0.58,0.78)*pow(arc,20.0)*mask*0.12;',
    ' return col;}',
    'vec3 obsidian(vec2 uv,vec2 p,float t){',
    ' vec3 col=mix(vec3(0.012,0.018,0.034),vec3(0.030,0.040,0.068),uv.y);',
    ' float x=uv.x;float facet=mix(1.35,2.55,uTune.y/100.0);',
    ' float path=0.08+0.90*pow(x,2.58)+0.07*sin(x*6.4+0.5)+0.014*sin(t*0.22);',
    ' float d=(uv.y-path)/facet;float sharp=mix(38.0,150.0,uTune.w/100.0);',
    ' float refl=mix(0.65,1.45,uTune.z/100.0);float cut=smoothstep(-0.012,0.012,d);',
    ' float body=smoothstep(-2.35,0.10,d)*smoothstep(2.75,-0.10,d);',
    ' col+=mix(vec3(0.032,0.047,0.080),vec3(0.092,0.126,0.188),smoothstep(0.0,1.0,x))*body*(0.82+0.18*x);',
    ' col+=vec3(0.040,0.058,0.096)*smoothstep(-0.10,-2.40,d)*(0.40+0.60*x);',
    ' col+=vec3(0.034,0.050,0.086)*smoothstep(0.85,0.0,d)*smoothstep(0.0,0.85,-d)*min(facet,2.2)*0.48;',
    ' col+=vec3(0.046,0.066,0.108)*cut*(0.36+0.64*x);',
    ' col+=vec3(0.045,0.070,0.120)*ridge(d,0.9)*refl*(0.22+0.78*x)*0.40;',
    ' col+=vec3(0.070,0.108,0.180)*ridge(d,3.4)*refl*(0.20+0.80*x)*0.48;',
    ' col+=vec3(0.28,0.40,0.68)*ridge(d,sharp)*refl*(0.20+0.80*x)*0.62;',
    ' for(int i=0;i<4;i++){float fi=float(i);float di=(uv.y-(path+(fi-1.5)*0.065))/facet;',
    '  float wdt=9.0+fi*5.0;float tone=0.10+0.08*fi;',
    '  col+=mix(vec3(0.06,0.10,0.18),vec3(0.28,0.40,0.68),fi/3.0)*ridge(di,wdt)*(0.10+0.035*fi)*smoothstep(0.05,0.95,x);}',
    ' float tip=exp(-pow((x-0.90)*8.0,2.0));',
    ' col+=vec3(0.68,0.82,1.0)*ridge(d+0.016,135.0)*tip*0.55;',
    ' float d2=(uv.y-(path-0.10-0.035*sin(x*4.0)))/facet;',
    ' col+=vec3(0.075,0.115,0.195)*ridge(d2,2.4)*smoothstep(0.10,0.95,x)*0.46;',
    ' col+=vec3(0.30,0.42,0.68)*ridge(d2,60.0)*smoothstep(0.20,0.95,x)*0.20;',
    ' col+=vec3(0.065,0.09,0.15)*exp(-pow((uv.y-0.98)*6.0,2.0))*(1.0-x)*0.70;',
    ' col+=vec3(0.03,0.04,0.07)*fbm3(p*2.4)*0.20;',
    ' return col;}',
    'vec3 dawn(vec2 uv,vec2 p,float t){',
    ' vec3 col=mix(vec3(0.225,0.235,0.365),vec3(0.185,0.185,0.315),uv.y);',
    ' float x=uv.x;float lift=(uTune.z/100.0-0.5)*0.20;',
    ' float horizon=0.26+0.14*sin(x*5.2-0.7)+0.11*sin(x*10.3+0.8)+(0.30+lift)*pow(x,4.0);',
    ' float d=uv.y-horizon;float fog=uTune.x/100.0;',
    ' float n=fbm(p*2.0+vec2(t*0.013,0.0));float n2=fbm(p*4.2-vec2(t*0.008,0.0));',
    ' float glow=exp(-pow((x-0.91)*4.6,2.0)-pow((uv.y-0.70)*2.8,2.0));',
    ' col+=vec3(0.30,0.17,0.20)*glow*(0.55+fog*0.65);',
    ' col+=vec3(0.10,0.10,0.17)*n*(0.35+fog*0.9);',
    ' col+=vec3(0.30,0.26,0.38)*n2*fog*0.22;',
    ' col+=vec3(0.49,0.22,0.15)*ridge(d,9.0)*glow*0.78;',
    ' col+=vec3(0.78,0.42,0.26)*ridge(d,60.0)*(0.10+0.90*glow);',
    ' col+=vec3(0.72,0.56,0.62)*exp(-abs(d)*2.6)*fog*0.16;',
    ' vec2 sun=(uv-vec2(0.887,0.655))*vec2(uSize.x/uSize.y,1.0);',
    ' float radius=mix(0.070,0.104,uTune.w/100.0);',
    ' float disk=1.0-smoothstep(radius,radius+0.018,length(sun));',
    ' float strength=uTune.y/100.0;',
    ' col=mix(col,vec3(1.0,0.86,0.64),disk*smoothstep(-0.01,0.025,d)*0.96);',
    ' col+=vec3(0.28,0.14,0.09)*exp(-dot(sun,sun)*14.0)*(0.45+strength*0.9);',
    ' col+=vec3(0.55,0.30,0.20)*exp(-dot(sun,sun)*3.2)*strength*0.22;',
    ' col*=.86+.14*smoothstep(-0.35,0.0,d);',
    ' return col;}',
    'vec3 cyber(vec2 uv,vec2 p,float t){',
    ' vec3 col=mix(vec3(0.038,0.075,0.150),vec3(0.085,0.052,0.168),uv.x);',
    ' float edge=mix(0.55,1.25,uTune.w/100.0);',
    ' float ar=uSize.x/uSize.y;vec2 v=uv*vec2(ar,1.0);',
    ' vec2 g=v*13.0;vec2 c=floor(g);float dotv=1.0-smoothstep(0.035,0.13,length(fract(g)-0.5));',
    ' float dotThreshold=mix(0.40,0.02,uTune.y/100.0);',
    ' float lit=step(1.0-dotThreshold,noise(c*0.7+vec2(3.1,1.7)));',
    ' float fade=smoothstep(0.30,0.98,uv.x)*(0.18+0.82*sin(uv.y*3.14159));',
    ' float blink=0.40+0.60*noise(c+t*(0.2+uTune.z*0.012));',
    ' col+=mix(vec3(0.13,0.55,1.0),vec3(0.70,0.20,0.96),uv.x)*dotv*fade*blink*1.45*lit;',
    ' float l=10.0;l=min(l,lineSeg(uv,vec2(0.51,0.02),vec2(0.54,0.11)));l=min(l,lineSeg(uv,vec2(0.54,0.11),vec2(0.72,0.11)));l=min(l,lineSeg(uv,vec2(0.72,0.11),vec2(0.75,0.02)));',
    ' float k=10.0;k=min(k,lineSeg(uv,vec2(0.70,0.98),vec2(0.725,0.87)));k=min(k,lineSeg(uv,vec2(0.725,0.87),vec2(0.86,0.87)));k=min(k,lineSeg(uv,vec2(0.86,0.87),vec2(0.89,0.98)));',
    ' float circuit=mix(0.45,1.0,uTune.x/100.0);',
    ' col+=vec3(0.08,0.47,1.0)*ridge(l,270.0)*1.55*circuit+vec3(0.84,0.18,0.71)*ridge(k,280.0)*1.22*circuit;',
    ' for(int i=0;i<4;i++){float fi=float(i);float yy=0.16+fi*0.23+0.03*sin(fi*2.7+t*0.05);',
    '  float seg=min(lineSeg(uv,vec2(0.42+fi*0.09,yy),vec2(0.60+fi*0.06,yy)),lineSeg(uv,vec2(0.60+fi*0.06,yy),vec2(0.62+fi*0.06,yy+0.06)));',
    '  float on=step(0.42,hash(vec2(fi,3.0)))+0.30;',
    '  col+=mix(vec3(0.20,0.62,1.0),vec3(0.85,0.30,0.95),fi*0.22)*ridge(seg,420.0)*smoothstep(0.35,0.95,uv.x)*0.50*on*circuit;}',
    ' col+=vec3(0.015,0.07,0.14)*ridge(uv.x,13.0)*edge+vec3(0.10,0.025,0.12)*ridge(1.0-uv.x,12.0)*edge;',
    ' col+=vec3(0.20,0.70,1.0)*edge*0.20*smoothstep(0.86,1.0,uv.x);',
    ' col+=vec3(0.14,0.36,0.62)*ridge(uv.y,11.0)*edge*0.16;',
    ' col+=vec3(0.30,0.10,0.42)*ridge(1.0-uv.y,12.0)*edge*0.13;',
    ' return col;}',
    'vec3 jade(vec2 uv,vec2 p,float t){',
    ' vec2 q=p*1.25;vec2 w=warp(q*0.7+vec2(t*0.007,0.0));',
    ' float mineral=mix(0.55,1.35,uTune.y/100.0);float n=fbm(q+4.5*w);float f=fbm(q*3.0+w*4.0);',
    ' float band=sin(q.x*2.2-q.y*5.0+6.0*n+sin(q.x*1.1)*1.5);',
    ' float m=smoothstep(0.22,0.96,uv.x);float marble=smoothstep(-0.65,0.82,band)*(0.28+0.72*n)*m;',
    ' vec3 col=mix(vec3(0.022,0.120,0.120),vec3(0.040,0.188,0.170),uv.y);',
    ' col+=marble*mix(vec3(0.06,0.16,0.13),vec3(0.28,0.50,0.38),smoothstep(0.26,0.74,n))*min(mineral,1.15);',
    ' col+=vec3(0.13,0.29,0.23)*pow(ridge(band,2.6),2.0)*m*(0.42+f)*mineral*0.36;',
    ' col+=vec3(0.30,0.25,0.14)*smoothstep(0.45,0.92,n)*m*0.14;',
    ' float vein=sin(q.x*3.4-q.y*6.3+5.0*n+2.0*f);float vein2=sin(q.x*6.1+q.y*2.9+7.0*n);',
    ' float vdensity=uTune.x/100.0;',
    ' float gold=ridge(vein,mix(38.0,96.0,vdensity))*smoothstep(0.40,0.78,n)*m;',
    ' float gold2=ridge(vein2,mix(70.0,150.0,vdensity))*smoothstep(0.55,0.88,f)*m;',
    ' col+=vec3(0.91,0.63,0.22)*(gold*0.85+gold2*0.45)*mix(0.55,1.15,uTune.z/100.0);',
    ' col+=vec3(0.78,0.94,0.72)*ridge(band,21.0)*pow(m,2.0)*0.32;',
    ' col+=vec3(0.10,0.21,0.12)*exp(-pow((uv.x-0.90)*5.0,2.0)-pow((uv.y-0.90)*3.0,2.0));',
    ' vec3 warm=vec3(0.92,0.86,0.58);col=mix(col,warm,0.06+0.12*uTune.w/100.0);',
    ' return col;}',
    'vec3 silk(vec2 uv,vec2 p,float t){',
    ' vec3 col=mix(vec3(0.160,0.170,0.305),vec3(0.230,0.240,0.405),uv.y);',
    ' float x=uv.x;float depth=mix(0.55,1.35,uTune.y/100.0);float fold=uTune.x/100.0;',
    ' float flow=0.04+uTune.w*0.0015;',
    ' float b1=0.28+0.55*pow(x,1.65)+0.16*sin(x*7.4+0.7+t*flow)*depth;',
    ' float b2=0.88-0.50*sin(x*2.9+0.2)+0.17*sin(x*7.0+t*flow*0.9)*depth;',
    ' float b3=0.03+0.72*pow(x,1.7)+0.08*sin(x*11.0-t*flow*0.8)*depth;',
    ' float b4=0.62+0.32*sin(x*3.7+2.1+t*flow*0.7)*depth;',
    ' float d1=uv.y-b1,d2=uv.y-b2,d3=uv.y-b3,d4=uv.y-b4;',
    ' col-=vec3(0.07,0.07,0.12)*ridge(d1+0.095,10.0)*x*0.75;',
    ' col+=vec3(0.36,0.33,0.52)*ridge(d1,8.0)*(0.28+0.72*x);',
    ' col+=vec3(0.65,0.57,0.77)*ridge(d1,32.0)*smoothstep(0.18,0.84,x)*0.75;',
    ' col+=vec3(0.33,0.31,0.54)*ridge(d2,12.0)*0.52;',
    ' col+=vec3(0.58,0.50,0.76)*ridge(d2,42.0)*smoothstep(0.30,0.95,x)*0.72;',
    ' col+=vec3(0.25,0.24,0.42)*ridge(d3,12.0)*0.52;',
    ' col+=vec3(0.44,0.42,0.66)*ridge(d3+0.05,26.0)*smoothstep(0.20,0.90,x)*0.42*fold;',
    ' col+=vec3(0.50,0.47,0.72)*ridge(d4,22.0)*smoothstep(0.35,0.95,x)*0.30;',
    ' float sheen=mix(0.55,1.35,uTune.z/100.0);',
    ' float band=sin((uv.x*8.0-uv.y*3.0)+t*0.10);',
    ' col+=vec3(0.62,0.60,0.82)*pow(max(band,0.0),8.0)*sheen*0.16;',
    ' col+=vec3(0.02,0.022,0.037)*(noise(vec2(p.x*28.0,p.y*190.0))-0.5)*0.9;',
    ' return col;}',
    'vec3 cells(vec2 p){',
    ' vec2 ip=floor(p),fp=fract(p),best=vec2(0.0),mr=vec2(0.0);float md=20.0;',
    ' for(int j=-1;j<=1;j++){for(int i=-1;i<=1;i++){vec2 g=vec2(float(i),float(j));',
    '  vec2 o=vec2(hash(ip+g),hash(ip+g+19.0));vec2 r=g+o-fp;float d=dot(r,r);',
    '  if(d<md){md=d;mr=r;best=g;}}}',
    ' float ed=20.0;',
    ' for(int j=-2;j<=2;j++){for(int i=-2;i<=2;i++){vec2 g=best+vec2(float(i),float(j));',
    '  vec2 o=vec2(hash(ip+g),hash(ip+g+19.0));vec2 r=g+o-fp;vec2 diff=r-mr;',
    '  if(dot(diff,diff)>0.00001)ed=min(ed,dot(0.5*(mr+r),normalize(diff)));}}',
    ' return vec3(ed,hash(ip+best+45.0),sqrt(md));}',
    'vec3 lava(vec2 uv,vec2 p,float t){',
    ' float scale=mix(1.05,1.85,uTune.x/100.0);vec2 q=p*1.42*scale;vec2 w=warp(q*0.72);',
    ' vec3 ce=cells(q+(w-0.5)*0.42);float n=fbm(q*3.0);',
    ' float m=smoothstep(0.26,0.95,uv.x);float d=ce.x;float heat=uTune.y/100.0;',
    ' vec3 col=mix(vec3(0.050,0.040,0.052),vec3(0.135,0.082,0.078),ce.y)*(0.78+0.38*n);',
    ' col+=vec3(0.075,0.034,0.024)*m;',
    ' float crack=exp(-d*45.0);float hot=crack*pow(m,0.7)*(0.30+0.70*noise(q*0.8+vec2(t*0.03,0.0)));',
    ' col+=vec3(0.58,0.12,0.015)*exp(-d*8.0)*m*0.62;',
    ' col+=vec3(1.0,0.29,0.025)*hot*1.35*heat;',
    ' col+=vec3(1.0,0.80,0.28)*pow(crack,3.0)*pow(m,1.6)*mix(0.85,1.35,uTune.w/100.0);',
    ' float seam=uv.y-(0.16+0.58*smoothstep(0.46,1.0,uv.x)+0.08*sin(uv.x*24.0));',
    ' col+=vec3(0.56,0.12,0.015)*ridge(seam,16.0)*m;',
    ' col+=vec3(1.0,0.49,0.07)*ridge(seam,100.0)*m*0.72*heat;',
    ' float micro=cells(q*2.2+vec2(0.37,0.81)).x;',
    ' col+=vec3(1.0,0.42,0.08)*ridge(micro,120.0)*m*mix(0.20,0.55,uTune.z/100.0);',
    ' col+=vec3(0.20,0.10,0.08)*fbm3(q*5.0)*m*0.18;',
    ' return col;}',
    'void main(){',
    ' vec2 uv=gl_FragCoord.xy/uSize;vec2 p=uv*vec2(uSize.x/uSize.y,1.0);float t=uTime;',
    ' vec3 col;vec3 base;',
    ' if(uMode<0.5){col=nebula(uv,p,t);base=vec3(0.07,0.08,0.17);}',
    ' else if(uMode<1.5){col=ripple(uv,p,t);base=vec3(0.055,0.12,0.20);}',
    ' else if(uMode<2.5){col=obsidian(uv,p,t);base=vec3(0.025,0.035,0.06);}',
    ' else if(uMode<3.5){col=dawn(uv,p,t);base=vec3(0.25,0.25,0.39);}',
    ' else if(uMode<4.5){col=cyber(uv,p,t);base=vec3(0.035,0.045,0.10);}',
    ' else if(uMode<5.5){col=jade(uv,p,t);base=vec3(0.035,0.14,0.13);}',
    ' else if(uMode<6.5){col=silk(uv,p,t);base=vec3(0.18,0.19,0.33);}',
    ' else {col=lava(uv,p,t);base=vec3(0.09,0.06,0.07);}',
    ' float readability=0.66+0.34*smoothstep(0.15,0.80,uv.x);',
    ' col=mix(base,col,clamp(uIntensity*readability,0.0,1.4));',
    ' col=base+(col-base)*uDensity;',
    ' col+=max(col-base,vec3(0.0))*(uGlow-1.0)*0.75;',
    ' if(uPointerAmt>0.001){',
    '  vec2 pd=(uv-uPointer)*vec2(1.0,2.4);',
    '  float ping=exp(-dot(pd,pd)*55.0)*uPointerAmt;',
    '  col+=vec3(0.42,0.52,0.72)*(0.06+0.12*uTune.w/100.0)*ping;}',
    ' if(uTheme>0.5){',
    '  float lum=dot(col,vec3(0.299,0.587,0.114));',
    '  vec3 paper=vec3(0.915,0.932,0.960);',
    '  col=mix(paper,col,0.40);',
    '  col=clamp(col+(col-vec3(lum))*0.30,0.0,1.0);',
    '  col*=0.985;}',
    ' if(uTintAmt>0.001){',
    '  float tintLum=dot(col,vec3(0.299,0.587,0.114));',
    '  vec3 tinted=mix(col,col*mix(vec3(1.0),uTint*2.1,0.55),0.55);',
    '  col=mix(col,tinted,uTintAmt);',
    '  col+=uTint*0.045*uTintAmt*smoothstep(0.25,1.0,uv.x)*(0.35+tintLum);}',
    ' col+=(hash(gl_FragCoord.xy)-0.5)*0.016;',
    ' gl_FragColor=vec4(clamp(col,0.0,1.0),1.0);',
    '}'
  ].join('\n')

  /* -- shared WebGL context ----------------------------------------------- */

  var surface = null
  var engine = null
  var engineFailed = false

  function createEngine() {
    if (typeof document === 'undefined') return null
    var canvas = document.createElement('canvas')
    var gl = null
    try {
      gl = canvas.getContext('webgl', { alpha: false, antialias: false, preserveDrawingBuffer: true })
    } catch (error) {
      gl = null
    }
    if (!gl) return null
    function compile(type, src) {
      var s = gl.createShader(type)
      gl.shaderSource(s, src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(s) || 'shader compile failed')
      }
      return s
    }
    var vs = compile(gl.VERTEX_SHADER, VERT_SRC)
    var fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC)
    var program = gl.createProgram()
    gl.attachShader(program, vs)
    gl.attachShader(program, fs)
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || 'program link failed')
    }
    gl.useProgram(program)
    gl.deleteShader(vs)
    gl.deleteShader(fs)
    var buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    var aPos = gl.getAttribLocation(program, 'aPos')
    gl.enableVertexAttribArray(aPos)
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)
    var loc = {}
    var names = ['uSize', 'uTime', 'uIntensity', 'uMode', 'uDensity', 'uGlow', 'uTheme', 'uPointerAmt', 'uPointer', 'uTune', 'uTint', 'uTintAmt']
    for (var i = 0; i < names.length; i += 1) {
      loc[names[i]] = gl.getUniformLocation(program, names[i])
    }
    surface = canvas
    return {
      render: function (target, mode, time, intensity, density, glow, theme, pointer, pointerAmt, tune, tint, tintAmt) {
        var w = target.width
        var h = target.height
        if (surface.width !== w || surface.height !== h) {
          surface.width = w
          surface.height = h
        }
        gl.viewport(0, 0, w, h)
        gl.uniform2f(loc.uSize, w, h)
        gl.uniform1f(loc.uTime, time)
        gl.uniform1f(loc.uIntensity, intensity)
        gl.uniform1f(loc.uMode, mode)
        gl.uniform1f(loc.uDensity, density)
        gl.uniform1f(loc.uGlow, glow)
        gl.uniform1f(loc.uTheme, theme === 'light' ? 1 : 0)
        gl.uniform2f(loc.uPointer, pointer.x, pointer.y)
        gl.uniform1f(loc.uPointerAmt, pointerAmt)
        gl.uniform4f(loc.uTune, tune[0], tune[1], tune[2], tune[3])
        gl.uniform3f(loc.uTint, tint[0], tint[1], tint[2])
        gl.uniform1f(loc.uTintAmt, tintAmt)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
        var ctx = target.getContext('2d')
        if (ctx) ctx.drawImage(surface, 0, 0, w, h)
      },
      lost: function () {
        return gl.isContextLost()
      },
      canvas: canvas,
      gl: gl
    }
  }

  /* -- items and shared scheduler ----------------------------------------- */

  var items = new Set()
  var raf = 0
  var lastTick = 0
  var reduced = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)') : null
  var textures = {}
  var textureImages = {}

  function contains(node) {
    if (!node) return false
    if (node.isConnected !== undefined) return node.isConnected
    return Boolean(node.parentNode)
  }

  function measure(item) {
    var rect = null
    try {
      rect = item.container.getBoundingClientRect ? item.container.getBoundingClientRect() : null
    } catch (error) {
      rect = null
    }
    var width = rect && rect.width > 0 ? rect.width : item.options.width
    var height = rect && rect.height > 0 ? rect.height : item.options.height
    var dpr = Math.min(2, root.devicePixelRatio || 1)
    if (width > 960) dpr = Math.min(dpr, 960 / width)
    return {
      width: Math.max(1, width),
      height: Math.max(1, height),
      dpr: Math.max(1, dpr)
    }
  }

  function ensureCanvasSize(item) {
    var size = measure(item)
    var w = Math.max(1, Math.round(size.width * size.dpr))
    var h = Math.max(1, Math.round(size.height * size.dpr))
    var changed = item.canvas.width !== w || item.canvas.height !== h
    if (changed) {
      item.canvas.width = w
      item.canvas.height = h
      item.dirty = true
    }
    item.width = size.width
    item.height = size.height
    return changed
  }

  function needsFrame(item) {
    if (!item || item.disposed || !contains(item.layer)) return false
    if (!item.visible) return false
    var moving = item.options.motion && !item.options.reducedMotion && item.options.speed > 0
    if (reduced && reduced.matches) moving = false
    return item.dirty || moving
  }

  function schedule() {
    if (raf || typeof root.requestAnimationFrame !== 'function') return
    if (typeof document !== 'undefined' && document.hidden) return
    raf = root.requestAnimationFrame(frame)
  }

  function frame(ms) {
    raf = 0
    if (typeof document !== 'undefined' && document.hidden) return
    if (ms - lastTick < 32) {
      schedule()
      return
    }
    var dt = lastTick ? Math.min((ms - lastTick) / 1000, 0.12) : 0
    lastTick = ms
    for (var item of items) {
      if (!needsFrame(item)) continue
      ensureCanvasSize(item)
      var moving = item.options.motion && !item.options.reducedMotion && item.options.speed > 0
      if (reduced && reduced.matches) moving = false
      if (moving) item.time += dt * (0.35 + item.options.speed * 1.65)
      var tune = [
        item.options.tuning[Object.keys(item.options.tuning)[0]] || 50,
        item.options.tuning[Object.keys(item.options.tuning)[1]] || 50,
        item.options.tuning[Object.keys(item.options.tuning)[2]] || 50,
        item.options.tuning[Object.keys(item.options.tuning)[3]] || 50
      ]
      var rendered = false
      if (!engine && !engineFailed) {
        try {
          engine = createEngine()
          if (!engine) engineFailed = true
        } catch (error) {
          engineFailed = true
          engine = null
          try {
            console.warn('[orca-fx] V3 material engine unavailable:', error && error.message)
          } catch (ignored) {}
        }
      }
      if (engine && !engine.lost()) {
        try {
          engine.render(
            item.canvas,
            item.spec.mode,
            item.time,
            0.40 + item.options.strength,
            item.options.density / 0.55,
            item.options.glow / 0.45,
            item.options.theme,
            item.pointer,
            item.pointerAmt,
            tune,
            item.tint,
            item.tintAmt
          )
          rendered = true
          item.fallback = false
        } catch (error) {
          engineFailed = true
          engine = null
          try {
            console.warn('[orca-fx] V3 material render fallback:', error && error.message)
          } catch (ignored) {}
        }
      }
      if (!rendered) paintFallback(item)
      item.dirty = false
      item.lastPaint = ms
    }
    for (var check of items) {
      if (needsFrame(check)) {
        schedule()
        break
      }
    }
  }

  function onVisibility() {
    if (typeof document !== 'undefined' && document.hidden) {
      if (raf && typeof root.cancelAnimationFrame === 'function') root.cancelAnimationFrame(raf)
      raf = 0
      return
    }
    lastTick = 0
    for (var item of items) item.dirty = true
    schedule()
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibility)
  }
  if (reduced && reduced.addEventListener) {
    reduced.addEventListener('change', function () {
      for (var item of items) item.dirty = true
      schedule()
    })
  }

  /* -- Canvas 2D fallback -------------------------------------------------- */

  function hash2(x, y) {
    var v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
    return v - Math.floor(v)
  }

  function valueNoise(x, y) {
    var ix = Math.floor(x)
    var iy = Math.floor(y)
    var fx = x - ix
    var fy = y - iy
    var sx = fx * fx * (3 - 2 * fx)
    var sy = fy * fy * (3 - 2 * fy)
    var a = hash2(ix, iy)
    var b = hash2(ix + 1, iy)
    var c = hash2(ix, iy + 1)
    var d = hash2(ix + 1, iy + 1)
    return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy
  }

  function fbm2(x, y, octaves) {
    var sum = 0
    var amp = 0.5
    for (var i = 0; i < (octaves || 4); i += 1) {
      sum += amp * valueNoise(x, y)
      x = x * 2.03 + 7.1
      y = y * 2.03 + 2.3
      amp *= 0.5
    }
    return sum
  }

  function clampByte(n) {
    return Math.max(0, Math.min(255, Math.round(n)))
  }

  function rgba(hex, alpha) {
    var text = normalizeHex(hex, '#ffffff').slice(1)
    return 'rgba(' + parseInt(text.slice(0, 2), 16) + ',' + parseInt(text.slice(2, 4), 16) + ',' + parseInt(text.slice(4, 6), 16) + ',' + clamp01(alpha).toFixed(3) + ')'
  }

  function roundedPath(ctx, w, h, radius) {
    var r = Math.max(0, Math.min(radius, w / 2, h / 2))
    ctx.beginPath()
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(0, 0, w, h, r)
      return
    }
    ctx.moveTo(r, 0)
    ctx.lineTo(w - r, 0)
    ctx.arcTo(w, 0, w, r, r)
    ctx.lineTo(w, h - r)
    ctx.arcTo(w, h, w - r, h, r)
    ctx.lineTo(r, h)
    ctx.arcTo(0, h, 0, h - r, r)
    ctx.lineTo(0, r)
    ctx.arcTo(0, 0, r, 0, r)
    ctx.closePath()
  }

  function fillGradient(ctx, w, h, stops) {
    if (typeof ctx.createLinearGradient !== 'function') {
      if (stops[0]) ctx.fillStyle = stops[0][1]
      ctx.fillRect(0, 0, w, h)
      return
    }
    var grad = ctx.createLinearGradient(0, 0, w, h)
    for (var i = 0; i < stops.length; i += 1) grad.addColorStop(stops[i][0], stops[i][1])
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
  }

  function radial(ctx, x, y, r, stops) {
    if (typeof ctx.createRadialGradient !== 'function') return
    var grad = ctx.createRadialGradient(x, y, 0, x, y, Math.max(1, r))
    for (var i = 0; i < stops.length; i += 1) grad.addColorStop(stops[i][0], stops[i][1])
    ctx.fillStyle = grad
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }

  function ensureTexture(skin) {
    if (textures[skin] !== undefined) return
    var map = root.OrcaMaterialTextures
    if (!map || typeof map[skin] !== 'string' || typeof Image !== 'function') {
      textures[skin] = null
      return
    }
    var img = new Image()
    imagesPending += 1
    img.onload = function () {
      imagesPending -= 1
      for (var item of items) {
        if (item.spec === SKINS[skin] || item.skin === skin) item.dirty = true
      }
      schedule()
    }
    img.onerror = function () {
      imagesPending -= 1
    }
    img.src = map[skin]
    textures[skin] = img
    textureImages[skin] = img
  }

  var imagesPending = 0

  function drawTextureBase(ctx, item, w, h) {
    var img = textures[item.skin]
    if (!img || !img.complete || !img.naturalWidth) return false
    var scale = Math.max(w / img.naturalWidth, h / img.naturalHeight)
    var dx = (w - img.naturalWidth * scale) * 0.5
    var dy = (h - img.naturalHeight * scale) * 0.5
    var shiftX = Math.sin(item.time * 0.14) * w * 0.012
    var shiftY = Math.cos(item.time * 0.11) * h * 0.02
    ctx.globalAlpha = 0.55 + item.options.strength * 0.4
    try {
      ctx.drawImage(img, dx - shiftX, dy - shiftY, img.naturalWidth * scale, img.naturalHeight * scale)
    } catch (error) {
      /* an unloaded image is not fatal */
    }
    ctx.globalAlpha = 1
    return true
  }

  function paintNebula(ctx, w, h, o, t) {
    fillGradient(ctx, w, h, [[0, '#0b0e22'], [0.55, '#121632'], [1, '#1c1536']])
    var rand = 0.5
    for (var i = 0; i < 7; i += 1) {
      var cx = w * (0.38 + 0.55 * hash2(i, 3))
      var cy = h * (0.2 + 0.62 * hash2(i, 8))
      var rr = Math.max(w, h) * (0.16 + 0.20 * hash2(i, 12))
      radial(ctx, cx, cy, rr, [
        [0, 'rgba(120,96,220,' + (0.14 + 0.10 * hash2(i, 5)) + ')'],
        [0.45, 'rgba(160,60,150,0.08)'],
        [1, 'rgba(32,24,70,0)']
      ])
    }
    // filamentary band flowing from the right edge
    var y0 = h * (0.32 + o.tuning.nebulaBand * 0.002)
    for (var line = 0; line < 5; line += 1) {
      ctx.beginPath()
      for (var x = 0; x <= w; x += Math.max(3, w / 90)) {
        var nx = x / w
        var bend = Math.sin(nx * 7 + line * 1.4 + t * 0.12) * h * (0.04 + line * 0.008)
        var y = y0 + bend + h * 0.05 * Math.sin(nx * 15 + line)
        if (x === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.strokeStyle = line % 2 ? 'rgba(216,96,190,0.20)' : 'rgba(120,110,240,0.22)'
      ctx.lineWidth = Math.max(1, h * (0.012 + line * 0.005))
      ctx.stroke()
    }
    // glow core
    radial(ctx, w * 0.72, y0, w * 0.20, [
      [0, 'rgba(255,140,210,' + (0.10 + o.tuning.nebulaGlow * 0.0016) + ')'],
      [1, 'rgba(190,90,220,0)']
    ])
    // stars on the right half
    var count = Math.round(40 + o.tuning.nebulaStars * 1.2)
    for (var s = 0; s < count; s += 1) {
      var sx = w * (0.20 + 0.80 * hash2(s, 21))
      var sy = h * hash2(s, 31)
      var a = 0.15 + 0.65 * hash2(s, 41)
      var size = hash2(s, 51) > 0.9 ? 1.7 : 0.8
      ctx.fillStyle = 'rgba(225,228,255,' + a.toFixed(3) + ')'
      ctx.fillRect(sx, sy, size, size)
    }
    // subtle violet bloom on the right edge
    radial(ctx, w, h * 0.5, w * 0.22, [[0, 'rgba(140,120,255,0.10)'], [1, 'rgba(140,120,255,0)']])
  }

  function paintRipple(ctx, w, h, o, t) {
    fillGradient(ctx, w, h, [[0, '#0a1e30'], [0.6, '#0d2940'], [1, '#123a56']])
    var freq = 0.7 + o.tuning.rippleFrequency * 0.012
    var sharp = 0.35 + o.tuning.rippleCaustic * 0.01
    for (var i = 0; i < 11; i += 1) {
      var phase = i * 1.7
      ctx.beginPath()
      for (var x = 0; x <= w; x += Math.max(3, w / 110)) {
        var nx = x / w
        var y = h * (0.18 + 0.68 * nx) + Math.sin(nx * (4.5 + freq * 2) + phase + t * 0.16) * h * 0.10 + Math.sin(nx * 9 + phase) * h * 0.035
        if (x === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.strokeStyle = 'rgba(150,220,255,' + (0.035 + (i % 4) * 0.02) + ')'
      ctx.lineWidth = h * (0.014 + (i % 3) * 0.012)
      ctx.stroke()
      ctx.strokeStyle = 'rgba(225,248,255,' + (0.05 + (i % 3) * 0.03) * sharp + ')'
      ctx.lineWidth = Math.max(1, h * 0.007)
      ctx.stroke()
    }
    radial(ctx, w * 0.78, h * 0.3, w * 0.28, [[0, 'rgba(110,190,255,0.14)'], [1, 'rgba(60,130,200,0)']])
    radial(ctx, w * 0.94, h * 0.72, w * 0.16, [[0, 'rgba(210,244,255,0.12)'], [1, 'rgba(210,244,255,0)']])
    ctx.fillStyle = 'rgba(4,20,34,0.20)'
    ctx.fillRect(0, 0, w * 0.30, h)
  }

  function paintObsidian(ctx, w, h, o, t) {
    fillGradient(ctx, w, h, [[0, '#090d16'], [0.6, '#0b101c'], [1, '#101726']])
    var pathY = function (x) {
      var nx = x / w
      return h * (0.92 - 0.86 * Math.pow(nx, 2.58) - 0.06 * Math.sin(nx * 6.4 + 0.5)) + Math.sin(t * 0.2) * 1.2
    }
    // broad facet body
    ctx.beginPath()
    ctx.moveTo(0, h)
    for (var x = 0; x <= w; x += Math.max(4, w / 80)) ctx.lineTo(x, pathY(x))
    ctx.lineTo(w, 0)
    ctx.lineTo(w, h)
    ctx.closePath()
    if (typeof ctx.createLinearGradient === 'function') {
      var g = ctx.createLinearGradient(w, 0, 0, h)
      g.addColorStop(0, 'rgba(58,74,104,0.32)')
      g.addColorStop(0.55, 'rgba(22,30,48,0.22)')
      g.addColorStop(1, 'rgba(8,12,20,0.05)')
      ctx.fillStyle = g
    } else {
      ctx.fillStyle = 'rgba(36,46,70,0.20)'
    }
    ctx.fill()
    // layered reflection facets
    for (var band = 0; band < 4; band += 1) {
      ctx.beginPath()
      for (var bx = 0; bx <= w; bx += Math.max(4, w / 80)) {
        var y = pathY(bx) - band * h * 0.055 * (1 + o.tuning.obsidianWidth * 0.004)
        if (bx === 0) ctx.moveTo(bx, y)
        else ctx.lineTo(bx, y)
      }
      ctx.strokeStyle = 'rgba(80,105,155,' + (0.09 + band * 0.02) + ')'
      ctx.lineWidth = Math.max(1, h * (0.03 - band * 0.005))
      ctx.stroke()
    }
    // sharp silver-blue rim
    ctx.beginPath()
    for (var rx = 0; rx <= w; rx += Math.max(3, w / 120)) {
      var ry = pathY(rx)
      if (rx === 0) ctx.moveTo(rx, ry)
      else ctx.lineTo(rx, ry)
    }
    ctx.strokeStyle = 'rgba(190,215,255,' + (0.40 + o.tuning.obsidianReflection * 0.004) + ')'
    ctx.lineWidth = Math.max(1, h * 0.008)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(110,145,210,0.20)'
    ctx.lineWidth = Math.max(2, h * 0.03)
    ctx.stroke()
    // bright tip flare near the upper-right end
    radial(ctx, w * 0.91, h * 0.10, w * 0.12, [[0, 'rgba(220,235,255,0.20)'], [1, 'rgba(160,190,255,0)']])
    // tiny speck grain
    for (var s = 0; s < 90; s += 1) {
      ctx.fillStyle = 'rgba(180,200,240,' + (0.02 + 0.05 * hash2(s, 3)) + ')'
      ctx.fillRect(w * hash2(s, 7), h * hash2(s, 11), 1, 1)
    }
  }

  function paintDawn(ctx, w, h, o, t) {
    fillGradient(ctx, w, h, [[0, '#3a3b55'], [0.5, '#34364f'], [1, '#2b2d44']])
    var horizon = function (x) {
      var nx = x / w
      return h * (0.74 - 0.30 * Math.pow(nx, 4) - 0.11 * Math.sin(nx * 5.2 - 0.7) - 0.06 * Math.sin(nx * 10.3 + 0.8))
    }
    // warm glow around the sun
    radial(ctx, w * 0.89, h * 0.34, w * 0.34, [
      [0, 'rgba(255,190,140,' + (0.24 + o.tuning.dawnSunGlow * 0.0032) + ')'],
      [0.4, 'rgba(220,130,110,0.10)'],
      [1, 'rgba(180,100,100,0)']
    ])
    radial(ctx, w * 0.89, h * 0.34, w * 0.13, [[0, 'rgba(255,226,180,0.55)'], [1, 'rgba(255,210,160,0)']])
    // the sun disc, clipped by the horizon curve so it is only half visible
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(0, h)
    for (var x = 0; x <= w; x += Math.max(3, w / 90)) ctx.lineTo(x, horizon(x))
    ctx.lineTo(w, h)
    ctx.closePath()
    ctx.clip()
    radial(
      ctx,
      w * 0.887,
      h * (0.26 + o.tuning.dawnSunSize * 0.001),
      Math.max(10, h * (0.14 + o.tuning.dawnSunSize * 0.002)),
      [[0, 'rgba(255,232,190,1)'], [0.55, 'rgba(255,200,150,0.95)'], [1, 'rgba(255,180,130,0)']]
    )
    ctx.restore()
    // fog layers
    for (var i = 0; i < 5; i += 1) {
      ctx.beginPath()
      var base = h * (0.55 + i * 0.08)
      for (var fx = 0; fx <= w; fx += Math.max(4, w / 70)) {
        var y = base + Math.sin(fx / w * (5 + i * 2.2) + i * 1.7 + t * 0.06) * h * 0.035
        if (fx === 0) ctx.moveTo(fx, y)
        else ctx.lineTo(fx, y)
      }
      ctx.strokeStyle = 'rgba(210,205,225,' + (0.035 + i * 0.018) * (0.4 + o.tuning.dawnFog * 0.012) + ')'
      ctx.lineWidth = h * (0.05 + i * 0.015)
      ctx.stroke()
    }
    // horizon line
    ctx.beginPath()
    for (var hx = 0; hx <= w; hx += Math.max(3, w / 100)) {
      var hy = horizon(hx)
      if (hx === 0) ctx.moveTo(hx, hy)
      else ctx.lineTo(hx, hy)
    }
    ctx.strokeStyle = 'rgba(255,196,150,0.30)'
    ctx.lineWidth = Math.max(1, h * 0.012)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(250,222,210,0.12)'
    ctx.lineWidth = Math.max(2, h * 0.05)
    ctx.stroke()
    // light shafts
    for (var k = 0; k < 4; k += 1) {
      ctx.beginPath()
      ctx.moveTo(w * 0.87, h * 0.28)
      ctx.lineTo(w * (0.35 + k * 0.13), h * 1.05)
      ctx.strokeStyle = 'rgba(255,215,180,' + (0.02 + k * 0.008) + ')'
      ctx.lineWidth = h * 0.03
      ctx.stroke()
    }
  }

  function paintCyber(ctx, w, h, o, t) {
    fillGradient(ctx, w, h, [[0, '#0a0e1d'], [0.55, '#11162b'], [1, '#161029']])
    var edge = 0.5 + o.tuning.cyberEdgeGlow * 0.008
    if (typeof ctx.createLinearGradient === 'function') {
      var g = ctx.createLinearGradient(w, 0, 0, 0)
      g.addColorStop(0, 'rgba(255,110,220,' + (0.10 * edge) + ')')
      g.addColorStop(0.45, 'rgba(120,80,230,' + (0.06 * edge) + ')')
      g.addColorStop(0.8, 'rgba(40,190,255,' + (0.04 * edge) + ')')
      g.addColorStop(1, 'rgba(40,190,255,0)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, w, h)
    }
    // dot matrix, denser on the right and fading toward the centre
    var step = Math.max(5, h * 0.11)
    for (var y = step * 0.5; y < h; y += step) {
      for (var x = w * 0.30; x < w; x += step) {
        var nx = x / w
        var fade = Math.pow(clamp01((nx - 0.30) / 0.7), 1.6)
        var seed = hash2(Math.floor(x / step), Math.floor(y / step))
        if (seed > 0.06 + (1 - o.tuning.cyberMatrix / 100) * 0.9) {
          var glow = 0.25 + 0.55 * hash2(seed * 100, 3)
          var now = 0.6 + 0.4 * Math.sin(t * (0.4 + o.tuning.cyberFlicker * 0.05) + seed * 8)
          ctx.fillStyle = 'rgba(' + clampByte(90 + 160 * (1 - nx)) + ',' + clampByte(150 + 80 * nx) + ',255,' + (glow * fade * now * 0.8).toFixed(3) + ')'
          ctx.fillRect(x, y, step * 0.42, step * 0.42)
        }
      }
    }
    // circuit traces
    for (var i = 0; i < 4; i += 1) {
      var baseY = h * (0.18 + i * 0.22)
      var x0 = w * (0.46 + i * 0.08)
      ctx.beginPath()
      ctx.moveTo(x0, baseY)
      ctx.lineTo(x0 + w * 0.11, baseY)
      ctx.lineTo(x0 + w * 0.11, baseY + h * 0.09)
      ctx.lineTo(x0 + w * 0.19, baseY + h * 0.09)
      ctx.strokeStyle = i % 2 ? 'rgba(255,110,220,0.30)' : 'rgba(70,190,255,0.34)'
      ctx.lineWidth = Math.max(1, h * 0.012)
      ctx.stroke()
      ctx.strokeStyle = i % 2 ? 'rgba(255,140,235,0.10)' : 'rgba(130,220,255,0.12)'
      ctx.lineWidth = Math.max(2, h * 0.04)
      ctx.stroke()
    }
    // bright cyan/purple edge line
    ctx.strokeStyle = 'rgba(120,225,255,0.28)'
    ctx.lineWidth = Math.max(1, h * 0.008)
    ctx.beginPath()
    ctx.moveTo(w * 0.92, 0)
    ctx.lineTo(w * 0.92, h)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(255,120,220,0.18)'
    ctx.beginPath()
    ctx.moveTo(w, 0)
    ctx.lineTo(w * 0.98, h)
    ctx.stroke()
  }

  function paintJade(ctx, w, h, o, t) {
    fillGradient(ctx, w, h, [[0, '#0d2f2b'], [0.55, '#124039'], [1, '#16483e']])
    var vd = o.tuning.jadeVein / 100
    for (var i = 0; i < 6; i += 1) {
      radial(ctx, w * (0.45 + 0.45 * hash2(i, 2)), h * (0.2 + 0.6 * hash2(i, 5)), Math.max(w, h) * (0.15 + 0.15 * hash2(i, 8)), [
        [0, 'rgba(120,200,170,' + (0.06 + 0.05 * hash2(i, 9)) + ')'],
        [1, 'rgba(30,90,70,0)']
      ])
    }
    // mineral bands
    for (var b = 0; b < 7; b += 1) {
      ctx.beginPath()
      for (var x = 0; x <= w; x += Math.max(4, w / 80)) {
        var nx = x / w
        var y = h * (0.10 + b * 0.13) + Math.sin(nx * (3.4 + b * 0.4) + b * 1.2 + t * 0.05) * h * 0.07
        if (x === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.strokeStyle = 'rgba(160,220,195,' + (0.03 + b * 0.012) + ')'
      ctx.lineWidth = h * (0.03 + (b % 3) * 0.02)
      ctx.stroke()
    }
    // fine gold veins, branching naturally
    var veins = Math.round(4 + vd * 5)
    for (var v = 0; v < veins; v += 1) {
      var sx = w * (0.35 + 0.6 * hash2(v, 12))
      var sy = h * (0.1 + 0.8 * hash2(v, 15))
      ctx.beginPath()
      ctx.moveTo(sx, sy)
      var px = sx
      var py = sy
      for (var s = 0; s < 6; s += 1) {
        px += w * (0.03 + 0.04 * hash2(v, 20 + s))
        py += h * (hash2(v, 30 + s) - 0.5) * 0.32
        ctx.lineTo(px, py)
      }
      ctx.strokeStyle = 'rgba(238,206,140,' + (0.10 + 0.16 * hash2(v, 40)) + ')'
      ctx.lineWidth = Math.max(0.7, h * (0.004 + 0.004 * hash2(v, 50)))
      ctx.stroke()
    }
    // champagne rim
    if (typeof ctx.createLinearGradient === 'function') {
      var rim = ctx.createLinearGradient(w, 0, 0, h)
      rim.addColorStop(0, 'rgba(245,228,178,0.26)')
      rim.addColorStop(0.5, 'rgba(180,220,200,0.10)')
      rim.addColorStop(1, 'rgba(245,228,178,0.16)')
      ctx.strokeStyle = rim
      ctx.lineWidth = Math.max(1, h * 0.01)
      ctx.strokeRect(1, 1, w - 2, h - 2)
    }
    radial(ctx, w * 0.86, h * 0.2, w * 0.20, [[0, 'rgba(240,225,180,0.10)'], [1, 'rgba(240,225,180,0)']])
  }

  function paintSilk(ctx, w, h, o, t) {
    fillGradient(ctx, w, h, [[0, '#33365a'], [0.5, '#3d3f63'], [1, '#47486b']])
    var depth = 0.6 + o.tuning.silkFoldDepth * 0.009
    for (var i = 0; i < 8; i += 1) {
      var base = h * (0.06 + i * 0.13)
      ctx.beginPath()
      for (var x = 0; x <= w; x += Math.max(4, w / 90)) {
        var nx = x / w
        var y = base + Math.sin(nx * (4.2 + i * 0.35) + i * 1.35 + t * 0.05) * h * 0.10 * depth + Math.sin(nx * 11 + i) * h * 0.02
        if (x === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      if (typeof ctx.createLinearGradient === 'function') {
        var g = ctx.createLinearGradient(0, base - h * 0.08, 0, base + h * 0.08)
        g.addColorStop(0, 'rgba(214,210,242,0.10)')
        g.addColorStop(0.5, 'rgba(150,148,195,0.05)')
        g.addColorStop(1, 'rgba(40,40,72,0.10)')
        ctx.strokeStyle = g
      } else {
        ctx.strokeStyle = 'rgba(205,202,232,0.08)'
      }
      ctx.lineWidth = h * (0.055 + (i % 3) * 0.02)
      ctx.stroke()
      ctx.strokeStyle = 'rgba(232,228,255,' + (0.05 + (i % 2) * 0.03) + ')'
      ctx.lineWidth = Math.max(1, h * 0.006)
      ctx.stroke()
    }
    // directional anisotropic sheen
    for (var s = 0; s < 3; s += 1) {
      ctx.beginPath()
      ctx.moveTo(w * (0.05 + s * 0.06), h)
      ctx.lineTo(w * (0.55 + s * 0.12), 0)
      ctx.strokeStyle = 'rgba(236,232,255,' + (0.035 + s * 0.014) + ')'
      ctx.lineWidth = h * 0.05
      ctx.stroke()
    }
    radial(ctx, w * 0.72, h * 0.28, w * 0.25, [[0, 'rgba(220,214,255,0.08)'], [1, 'rgba(220,214,255,0)']])
  }

  function paintLava(ctx, w, h, o, t) {
    fillGradient(ctx, w, h, [[0, '#1b1417'], [0.6, '#251a1b'], [1, '#2a1b1b']])
    var crackCount = Math.round(7 + o.tuning.lavaCrack * 0.07)
    // dark faceted cells
    for (var c = 0; c < 9; c += 1) {
      var cx = w * hash2(c, 4)
      var cy = h * hash2(c, 9)
      var rr = Math.max(w, h) * (0.05 + 0.08 * hash2(c, 14))
      radial(ctx, cx, cy, rr, [[0, 'rgba(70,44,44,0.30)'], [1, 'rgba(20,14,16,0)']])
    }
    // molten fissures with hot cores and outer heat bloom
    for (var i = 0; i < crackCount; i += 1) {
      var x = w * (0.08 + 0.9 * hash2(i, 21))
      var y = h * (0.1 + 0.8 * hash2(i, 31))
      ctx.beginPath()
      ctx.moveTo(x, y)
      var px = x
      var py = y
      var segments = 4 + Math.floor(hash2(i, 41) * 4)
      for (var s = 0; s < segments; s += 1) {
        px += (hash2(i, 50 + s) - 0.35) * w * 0.08
        py += (hash2(i, 70 + s) - 0.5) * h * 0.12
        ctx.lineTo(px, py)
      }
      ctx.strokeStyle = 'rgba(255,86,20,' + (0.10 + 0.10 * hash2(i, 60)) + ')'
      ctx.lineWidth = Math.max(3, h * 0.05)
      ctx.stroke()
      ctx.strokeStyle = 'rgba(255,170,60,' + (0.20 + 0.18 * hash2(i, 61)) + ')'
      ctx.lineWidth = Math.max(1, h * 0.016)
      ctx.stroke()
      ctx.strokeStyle = 'rgba(255,238,190,' + (0.35 + 0.30 * hash2(i, 62)) + ')'
      ctx.lineWidth = Math.max(0.7, h * 0.004)
      ctx.stroke()
    }
    // one broad crystal seam
    ctx.beginPath()
    for (var x2 = 0; x2 <= w; x2 += Math.max(4, w / 70)) {
      var y2 = h * (0.25 + 0.5 * (x2 / w) + Math.sin(x2 / w * 20) * 0.05)
      if (x2 === 0) ctx.moveTo(x2, y2)
      else ctx.lineTo(x2, y2)
    }
    ctx.strokeStyle = 'rgba(255,120,40,' + (0.18 + o.tuning.lavaGlow * 0.004) + ')'
    ctx.lineWidth = h * 0.035
    ctx.stroke()
    radial(ctx, w * 0.70, h * 0.62, w * 0.22, [[0, 'rgba(255,100,30,0.10)'], [1, 'rgba(255,100,30,0)']])
    radial(ctx, w * 0.30, h * 0.35, w * 0.16, [[0, 'rgba(255,150,60,0.07)'], [1, 'rgba(255,150,60,0)']])
    // rock grain
    for (var g = 0; g < 140; g += 1) {
      ctx.fillStyle = 'rgba(160,120,110,' + (0.02 + 0.03 * hash2(g, 3)) + ')'
      ctx.fillRect(w * hash2(g, 7), h * hash2(g, 11), 1, 1)
    }
  }

  var FALLBACK_PAINTERS = {
    nebula: paintNebula,
    ripple: paintRipple,
    obsidian: paintObsidian,
    dawn: paintDawn,
    cyber: paintCyber,
    jade: paintJade,
    silk: paintSilk,
    lava: paintLava
  }

  function paintFallback(item) {
    var ctx = null
    try {
      ctx = item.canvas.getContext('2d')
    } catch (error) {
      ctx = null
    }
    if (!ctx) return
    var w = item.canvas.width
    var h = item.canvas.height
    var dpr = w / Math.max(1, item.width)
    ctx.setTransform && ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect && ctx.clearRect(0, 0, item.width, item.height)
    ctx.save && ctx.save()
    roundedPath(ctx, item.width, item.height, item.options.radius)
    ctx.clip && ctx.clip()
    ensureTexture(item.skin)
    var painted = false
    try {
      painted = drawTextureBase(ctx, item, item.width, item.height)
    } catch (error) {
      painted = false
    }
    if (!painted) {
      var painter = FALLBACK_PAINTERS[item.skin]
      if (painter) painter(ctx, item.width, item.height, item.options, item.time)
    } else {
      // The seeded V3 texture already carries the material detail. Add only
      // non-opaque layers on top so the texture stays visible: a travelling
      // sheen, edge light and fine grain.
      var sheen = ctx.createLinearGradient
        ? ctx.createLinearGradient(0, 0, item.width, item.height)
        : null
      if (sheen) {
        var phase = (Math.sin(item.time * 0.22) + 1) * 0.5
        sheen.addColorStop(0, 'rgba(255,255,255,0)')
        sheen.addColorStop(clamp01(phase - 0.18), 'rgba(255,255,255,0)')
        sheen.addColorStop(clamp01(phase), 'rgba(255,255,255,' + (0.05 + item.options.glow * 0.06).toFixed(3) + ')')
        sheen.addColorStop(clamp01(phase + 0.18), 'rgba(255,255,255,0)')
        sheen.addColorStop(1, 'rgba(255,255,255,0)')
        ctx.fillStyle = sheen
        ctx.fillRect(0, 0, item.width, item.height)
      }
      var primary = item.options.colors.primary
      var secondary = item.options.colors.secondary
      if (typeof ctx.createLinearGradient === 'function') {
        var edgeGrad = ctx.createLinearGradient(0, 0, item.width, 0)
        edgeGrad.addColorStop(0, 'rgba(255,255,255,0)')
        edgeGrad.addColorStop(0.82, 'rgba(255,255,255,0)')
        edgeGrad.addColorStop(1, rgba(primary, 0.10 + item.options.glow * 0.08))
        ctx.fillStyle = edgeGrad
        ctx.fillRect(0, 0, item.width, item.height)
        var edgeGrad2 = ctx.createLinearGradient(0, 0, 0, item.height)
        edgeGrad2.addColorStop(0, rgba(secondary, 0.08))
        edgeGrad2.addColorStop(0.35, 'rgba(255,255,255,0)')
        edgeGrad2.addColorStop(1, rgba(primary, 0.05))
        ctx.fillStyle = edgeGrad2
        ctx.fillRect(0, 0, item.width, item.height)
      }
      for (var grain = 0; grain < 90; grain += 1) {
        ctx.fillStyle = 'rgba(255,255,255,' + (0.015 + 0.03 * hash2(grain, 6)) + ')'
        ctx.fillRect(item.width * hash2(grain, 2), item.height * hash2(grain, 4), 1, 1)
      }
    }
    if (item.pointerAmt > 0.01) {
      radial(ctx, item.pointer.x * item.width, (1 - item.pointer.y) * item.height, Math.max(w, h) * 0.16, [
        [0, 'rgba(190,215,255,' + (0.05 * item.pointerAmt).toFixed(3) + ')'],
        [1, 'rgba(190,215,255,0)']
      ])
    }
    ctx.restore && ctx.restore()
    item.fallback = true
  }

  /* -- renderer lifecycle -------------------------------------------------- */

  function setLayerStyle(layer) {
    var s = layer.style
    s.position = 'absolute'
    s.top = '0'
    s.right = '0'
    s.bottom = '0'
    s.left = '0'
    s.overflow = 'hidden'
    s.borderRadius = 'inherit'
    s.pointerEvents = 'none'
    s.zIndex = '0'
    s.background = 'transparent'
  }

  function applyRim(item) {
    var rim = item.rim
    if (!rim) return
    var spec = SKINS[item.skin]
    var primary = item.options.colors.primary || spec.edge[0]
    var secondary = item.options.colors.secondary || spec.edge[2]
    var light = item.options.theme === 'light'
    var glow = 0.14 + item.options.glow * 0.34
    var quiet = item.skin === 'obsidian'
    if (quiet) glow *= 0.45
    var borderAlpha = quiet ? (light ? 0.26 : 0.34) : light ? 0.42 : 0.58
    rim.style.position = 'absolute'
    rim.style.top = '0'
    rim.style.right = '0'
    rim.style.bottom = '0'
    rim.style.left = '0'
    rim.style.borderRadius = 'inherit'
    rim.style.pointerEvents = 'none'
    rim.style.zIndex = '2'
    rim.style.border = '1px solid ' + rgba(primary, borderAlpha)
    rim.style.boxShadow = [
      'inset 0 1px 6px ' + rgba(primary, quiet ? 0.18 : light ? 0.28 : 0.34),
      'inset 0 -2px 10px ' + rgba(secondary, quiet ? 0.10 : light ? 0.18 : 0.26),
      'inset 0 0 ' + Math.round(16 + glow * 22) + 'px ' + rgba(secondary, quiet ? 0.04 : 0.10 + glow * 0.10),
      '0 0 ' + Math.round(6 + glow * 14) + 'px ' + rgba(primary, quiet ? 0.04 : 0.10 + glow * 0.08)
    ].join(',')
  }

  function createMaterial(skin, container, rawOptions) {
    var spec = SKINS[skin]
    var options = normalizeOptions(skin, rawOptions)
    function stub() {
      return {
        update: function () {},
        setPointer: function () {},
        clearPointer: function () {},
        resize: function () {},
        dispose: function () {},
        diagnostics: function () {
          return { skin: skin, webgl: false, animated: false, layers: [], fallback: true, disposed: true }
        }
      }
    }
    if (!spec || typeof document === 'undefined' || !container) return stub()

    var layer = document.createElement('div')
    layer.className = 'orac-v2-layer'
    layer.setAttribute('data-material', skin)
    layer.setAttribute('aria-hidden', 'true')
    setLayerStyle(layer)
    var canvas = document.createElement('canvas')
    canvas.className = 'orac-v2-canvas'
    canvas.setAttribute('aria-hidden', 'true')
    canvas.style.position = 'absolute'
    canvas.style.top = '0'
    canvas.style.left = '0'
    canvas.style.width = '100%'
    canvas.style.height = '100%'
    canvas.style.pointerEvents = 'none'
    layer.appendChild(canvas)
    var rim = document.createElement('div')
    rim.className = 'orac-v2-rim'
    rim.setAttribute('aria-hidden', 'true')
    layer.appendChild(rim)
    try {
      if (container.firstChild) container.insertBefore(layer, container.firstChild)
      else container.appendChild(layer)
    } catch (error) {
      return stub()
    }

    var item = {
      skin: skin,
      spec: spec,
      container: container,
      layer: layer,
      canvas: canvas,
      rim: rim,
      options: options,
      time: 1.7,
      width: options.width,
      height: options.height,
      dirty: true,
      visible: true,
      disposed: false,
      fallback: false,
      pointer: { x: 0.5, y: 0.5 },
      pointerAmt: 0,
      tint: hexToRgb01(options.colors.primary),
      tintAmt: rawOptions && rawOptions.colors ? 1 : 0,
      lastPaint: 0
    }
    applyRim(item)
    items.add(item)
    ensureTexture(skin)

    var resizeObserver = null
    if (typeof ResizeObserver === 'function') {
      resizeObserver = new ResizeObserver(function () {
        item.dirty = true
        schedule()
      })
      try {
        resizeObserver.observe(container)
      } catch (error) {
        resizeObserver = null
      }
    }
    var intersectionObserver = null
    if (typeof IntersectionObserver === 'function') {
      intersectionObserver = new IntersectionObserver(function (entries) {
        item.visible = Boolean(entries[0] && entries[0].isIntersecting)
        item.dirty = true
        lastTick = 0
        schedule()
      })
      try {
        intersectionObserver.observe(container)
      } catch (error) {
        intersectionObserver = null
      }
    }
    var onWindowResize = function () {
      item.dirty = true
      schedule()
    }
    root.addEventListener('resize', onWindowResize)
    ensureCanvasSize(item)
    schedule()

    var controller = {
      version: VERSION,
      update: function (next) {
        if (item.disposed) return
        var merged = {}
        if (next && typeof next === 'object') {
          for (var key in next) merged[key] = next[key]
        }
        item.options = normalizeOptions(skin, merged)
        item.tint = hexToRgb01(item.options.colors.primary)
        item.tintAmt = merged.colors && typeof merged.colors === 'object' ? 1 : 0
        applyRim(item)
        item.dirty = true
        lastTick = 0
        schedule()
      },
      setPointer: function (nx, ny) {
        if (item.disposed) return
        var x = Number(nx)
        var y = Number(ny)
        if (!isFinite(x) || !isFinite(y)) return
        item.pointer.x = clamp01(x)
        item.pointer.y = clamp01(y)
        item.pointerAmt = 1
        item.dirty = true
        schedule()
      },
      clearPointer: function () {
        if (item.disposed) return
        item.pointerAmt = 0
        item.dirty = true
        schedule()
      },
      resize: function () {
        if (item.disposed) return
        item.dirty = true
        schedule()
      },
      dispose: function () {
        if (item.disposed) return
        item.disposed = true
        items.delete(item)
        if (resizeObserver) resizeObserver.disconnect()
        if (intersectionObserver) intersectionObserver.disconnect()
        root.removeEventListener('resize', onWindowResize)
        try {
          if (layer.parentNode) layer.parentNode.removeChild(layer)
        } catch (error) {
          /* already detached */
        }
        if (!items.size && raf && typeof root.cancelAnimationFrame === 'function') {
          root.cancelAnimationFrame(raf)
          raf = 0
        }
        if (!items.size && engine && engine.canvas && engine.canvas.parentNode) {
          engine.canvas.parentNode.removeChild(engine.canvas)
        }
      },
      diagnostics: function () {
        var moving = item.options.motion && !item.options.reducedMotion && item.options.speed > 0
        if (reduced && reduced.matches) moving = false
        return {
          skin: skin,
          webgl: Boolean(engine && !engineFailed && !engine.lost()),
          animated: moving && !item.disposed,
          fallback: item.fallback || engineFailed,
          theme: item.options.theme,
          width: item.width,
          height: item.height,
          dpr: item.canvas.width / Math.max(1, item.width),
          layers: item.disposed ? [] : ['material', 'rim'],
          disposed: item.disposed
        }
      }
    }
    return controller
  }

  function createFallbackMaterial(skin, container, rawOptions) {
    // Not used when this module loads, but keeps a defined API for tests and
    // for defensive callers that only have the registry.
    return createMaterial(skin, container, rawOptions)
  }

  root.OrcaSkinV3Shared = {
    version: VERSION,
    presets: SKINS,
    skinIds: SKIN_IDS,
    defaults: function (skin) {
      var spec = SKINS[skin]
      return {
        strength: 0.6,
        speed: 0.35,
        density: 0.55,
        glow: 0.45,
        tuning: spec ? Object.assign({}, spec.tuning) : {}
      }
    },
    normalizeOptions: normalizeOptions,
    createMaterial: createMaterial,
    createFallbackMaterial: createFallbackMaterial,
    fragmentShader: FRAG_SRC,
    schedule: schedule
  }
})(typeof window !== 'undefined' ? window : globalThis)
