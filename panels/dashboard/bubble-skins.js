/*
 * FX for Orca — advanced user-bubble skin manifest.
 *
 * This file is the single source of truth for the 24 decorative user-bubble
 * skins: their id, Chinese name, category, colours and the per-skin tuning
 * sliders the dashboard renders. It is a plain classic script so the panel,
 * the CDP injector and the Node tests can all read the same object without a
 * build step (Node imports it for its `globalThis` side effect).
 */
;(function (root) {
  'use strict'

  const groups = [
    { id: 'cosmos', name: '宇宙幻想', nameEn: 'Cosmos', skins: ['whale', 'blackhole', 'nebula', 'galaxy'] },
    { id: 'crystal', name: '晶核能量', nameEn: 'Crystal core', skins: ['quantum', 'pulse', 'reactor', 'lattice'] },
    { id: 'fluid', name: '流体异质', nameEn: 'Fluid', skins: ['iridescent', 'gel', 'mercury', 'ink'] },
    { id: 'nature', name: '自然灵境', nameEn: 'Nature', skins: ['sakura', 'maple', 'rain', 'frost'] },
    { id: 'tech', name: '科技未来', nameEn: 'Tech', skins: ['grid', 'matrix', 'holo', 'neural'] },
    { id: 'magic', name: '神秘魔法', nameEn: 'Mystic', skins: ['magic', 'butterfly', 'rune', 'crystal'] }
  ]

  /** Slider definitions shared by the panel and the injector sanitiser. */
  const skins = {
    whale: {
      id: 'whale', name: '星海鲸歌', nameEn: 'Star-whale song', group: 'cosmos',
      base: '#181b45', edge: '#9a9cff', kind: 'whale',
      params: [
        { key: 'swimSpeed', name: '游动速度', nameEn: 'Swim speed', min: 0.2, max: 2.5, step: 0.05, default: 1 },
        { key: 'dust', name: '星尘密度', nameEn: 'Star dust', min: 0, max: 100, step: 1, default: 62 }
      ]
    },
    blackhole: {
      id: 'blackhole', name: '黑洞浩瀚', nameEn: 'Black hole', group: 'cosmos',
      base: '#211529', edge: '#ff9e60', kind: 'blackhole',
      params: [
        { key: 'diskSpeed', name: '吸积盘速度', nameEn: 'Disk speed', min: 0.2, max: 3, step: 0.05, default: 1.15 },
        { key: 'lensing', name: '光线扭曲', nameEn: 'Lensing', min: 0, max: 100, step: 1, default: 68 }
      ]
    },
    nebula: {
      id: 'nebula', name: '星云折叠', nameEn: 'Folded nebula', group: 'cosmos',
      base: '#1a2046', edge: '#b49bff', kind: 'nebula',
      params: [
        { key: 'driftSpeed', name: '云层漂移', nameEn: 'Cloud drift', min: 0.2, max: 2, step: 0.05, default: 0.8 },
        { key: 'density', name: '星云密度', nameEn: 'Cloud density', min: 20, max: 100, step: 1, default: 70 }
      ]
    },
    galaxy: {
      id: 'galaxy', name: '银河碎屑', nameEn: 'Galaxy debris', group: 'cosmos',
      base: '#171b3b', edge: '#8faaff', kind: 'galaxy',
      params: [
        { key: 'orbitSpeed', name: '星轨速度', nameEn: 'Orbit speed', min: 0.2, max: 2.5, step: 0.05, default: 1 },
        { key: 'starDensity', name: '碎屑密度', nameEn: 'Debris density', min: 10, max: 80, step: 1, default: 45 }
      ]
    },
    quantum: {
      id: 'quantum', name: '量子晶体', nameEn: 'Quantum crystal', group: 'crystal',
      base: '#20183e', edge: '#b898ff', kind: 'quantum',
      params: [
        { key: 'refraction', name: '折射强度', nameEn: 'Refraction', min: 0, max: 100, step: 1, default: 66 },
        { key: 'shimmer', name: '切面反光', nameEn: 'Facet shimmer', min: 0, max: 100, step: 1, default: 58 }
      ]
    },
    pulse: {
      id: 'pulse', name: '能量脉冲', nameEn: 'Energy pulse', group: 'crystal',
      base: '#152441', edge: '#64c7ff', kind: 'pulse',
      params: [
        { key: 'pulseRate', name: '脉冲频率', nameEn: 'Pulse rate', min: 0.3, max: 3, step: 0.05, default: 1 },
        { key: 'amplitude', name: '振幅', nameEn: 'Amplitude', min: 0, max: 100, step: 1, default: 56 }
      ]
    },
    reactor: {
      id: 'reactor', name: '核心反应堆', nameEn: 'Core reactor', group: 'crystal',
      base: '#29202a', edge: '#ffc378', kind: 'reactor',
      params: [
        { key: 'pulseRate', name: '脉冲频率', nameEn: 'Pulse rate', min: 0.2, max: 3, step: 0.05, default: 0.9 },
        { key: 'ringSpeed', name: '刻度转速', nameEn: 'Ring speed', min: 0.1, max: 2.5, step: 0.05, default: 0.8 }
      ]
    },
    lattice: {
      id: 'lattice', name: '晶格生长', nameEn: 'Lattice growth', group: 'crystal',
      base: '#162c43', edge: '#a7e6ff', kind: 'lattice',
      params: [
        { key: 'growSpeed', name: '生长速度', nameEn: 'Growth speed', min: 0.2, max: 2.5, step: 0.05, default: 0.9 },
        { key: 'facet', name: '晶面锐度', nameEn: 'Facet sharpness', min: 0, max: 100, step: 1, default: 60 }
      ]
    },
    iridescent: {
      id: 'iridescent', name: '液态虹彩', nameEn: 'Liquid iridescence', group: 'fluid',
      base: '#23223d', edge: '#b2b9ff', kind: 'iridescent',
      params: [
        { key: 'flowSpeed', name: '流动速度', nameEn: 'Flow speed', min: 0.2, max: 2.5, step: 0.05, default: 1 },
        { key: 'hueShift', name: '色相偏移', nameEn: 'Hue shift', min: 0, max: 100, step: 1, default: 42 }
      ]
    },
    gel: {
      id: 'gel', name: '玻色凝胶', nameEn: 'Bose gel', group: 'fluid',
      base: '#242047', edge: '#b2c2ff', kind: 'gel',
      params: [
        { key: 'wobble', name: '形变幅度', nameEn: 'Wobble', min: 0, max: 100, step: 1, default: 55 },
        { key: 'refract', name: '球面折射', nameEn: 'Refraction', min: 0, max: 100, step: 1, default: 66 }
      ]
    },
    mercury: {
      id: 'mercury', name: '水银环流', nameEn: 'Mercury flow', group: 'fluid',
      base: '#1c2638', edge: '#c2d5ef', kind: 'mercury',
      params: [
        { key: 'flow', name: '流动度', nameEn: 'Flow', min: 0, max: 100, step: 1, default: 60 },
        { key: 'metalness', name: '金属反射', nameEn: 'Metalness', min: 0, max: 100, step: 1, default: 80 }
      ]
    },
    ink: {
      id: 'ink', name: '流光油墨', nameEn: 'Glowing ink', group: 'fluid',
      base: '#251737', edge: '#ed96ff', kind: 'ink',
      params: [
        { key: 'inkSpeed', name: '墨流速度', nameEn: 'Ink speed', min: 0.2, max: 2.5, step: 0.05, default: 0.9 },
        { key: 'bloom', name: '晕染', nameEn: 'Bloom', min: 0, max: 100, step: 1, default: 55 }
      ]
    },
    sakura: {
      id: 'sakura', name: '繁樱流舞', nameEn: 'Sakura drift', group: 'nature',
      base: '#382335', edge: '#ffb0d4', kind: 'sakura',
      params: [
        { key: 'fallSpeed', name: '飘落速度', nameEn: 'Fall speed', min: 0.2, max: 2.5, step: 0.05, default: 1 },
        { key: 'petalDensity', name: '花瓣密度', nameEn: 'Petal density', min: 10, max: 70, step: 1, default: 32 }
      ]
    },
    maple: {
      id: 'maple', name: '枫焰秋境', nameEn: 'Maple blaze', group: 'nature',
      base: '#38241c', edge: '#ffad62', kind: 'maple',
      params: [
        { key: 'windSpeed', name: '风速', nameEn: 'Wind speed', min: 0.2, max: 3, step: 0.05, default: 1.1 },
        { key: 'leafDensity', name: '枫叶密度', nameEn: 'Leaf density', min: 8, max: 60, step: 1, default: 26 }
      ]
    },
    rain: {
      id: 'rain', name: '雨夜玻璃', nameEn: 'Rain glass', group: 'nature',
      base: '#112a3c', edge: '#81d7ed', kind: 'rain',
      params: [
        { key: 'rainSpeed', name: '雨速', nameEn: 'Rain speed', min: 0.3, max: 3, step: 0.05, default: 1.2 },
        { key: 'dropDensity', name: '雨滴密度', nameEn: 'Drop density', min: 10, max: 80, step: 1, default: 38 }
      ]
    },
    frost: {
      id: 'frost', name: '霜绒雪境', nameEn: 'Frost snow', group: 'nature',
      base: '#192e43', edge: '#c0e9ff', kind: 'frost',
      params: [
        { key: 'snowSpeed', name: '飘雪速度', nameEn: 'Snow speed', min: 0.2, max: 2.2, step: 0.05, default: 0.8 },
        { key: 'flakeDensity', name: '霜花密度', nameEn: 'Flake density', min: 10, max: 70, step: 1, default: 30 }
      ]
    },
    grid: {
      id: 'grid', name: '赛博格栅', nameEn: 'Cyber grid', group: 'tech',
      base: '#152344', edge: '#759bff', kind: 'grid',
      params: [
        { key: 'gridSpeed', name: '网格移动', nameEn: 'Grid speed', min: 0.1, max: 2.5, step: 0.05, default: 0.7 },
        { key: 'scanSpeed', name: '扫描速度', nameEn: 'Scan speed', min: 0.2, max: 3, step: 0.05, default: 1 }
      ]
    },
    matrix: {
      id: 'matrix', name: '数字矩阵', nameEn: 'Digital matrix', group: 'tech',
      base: '#211a48', edge: '#a38dff', kind: 'matrix',
      params: [
        { key: 'fallSpeed', name: '字符下落', nameEn: 'Glyph fall', min: 0.2, max: 3, step: 0.05, default: 1.1 },
        { key: 'glyphDensity', name: '字符密度', nameEn: 'Glyph density', min: 10, max: 80, step: 1, default: 45 }
      ]
    },
    holo: {
      id: 'holo', name: '全息投影', nameEn: 'Hologram', group: 'tech',
      base: '#142d47', edge: '#69dcff', kind: 'holo',
      params: [
        { key: 'scanSpeed', name: '扫描线速度', nameEn: 'Scan speed', min: 0.2, max: 3, step: 0.05, default: 1.1 },
        { key: 'layers', name: '光环层数', nameEn: 'Halo layers', min: 2, max: 8, step: 1, default: 5 }
      ]
    },
    neural: {
      id: 'neural', name: '神经网络', nameEn: 'Neural network', group: 'tech',
      base: '#152b42', edge: '#75baff', kind: 'neural',
      params: [
        { key: 'pulseSpeed', name: '传导速度', nameEn: 'Signal speed', min: 0.2, max: 3, step: 0.05, default: 1 },
        { key: 'nodeDensity', name: '节点密度', nameEn: 'Node density', min: 10, max: 60, step: 1, default: 30 }
      ]
    },
    magic: {
      id: 'magic', name: '魔法咒印', nameEn: 'Magic sigil', group: 'magic',
      base: '#271940', edge: '#c397ff', kind: 'sigil',
      params: [
        { key: 'sigilSpeed', name: '法阵转速', nameEn: 'Sigil speed', min: 0.1, max: 2.5, step: 0.05, default: 0.7 },
        { key: 'runeDensity', name: '符文密度', nameEn: 'Rune density', min: 10, max: 60, step: 1, default: 28 }
      ]
    },
    butterfly: {
      id: 'butterfly', name: '灵蝶幻境', nameEn: 'Spirit butterfly', group: 'magic',
      base: '#2a1c42', edge: '#eda8ff', kind: 'butterfly',
      params: [
        { key: 'flapSpeed', name: '振翅速度', nameEn: 'Flap speed', min: 0.3, max: 3.5, step: 0.05, default: 1.3 },
        { key: 'wingSize', name: '翅膀尺寸', nameEn: 'Wing size', min: 50, max: 140, step: 1, default: 100 }
      ]
    },
    rune: {
      id: 'rune', name: '符文流光', nameEn: 'Rune stream', group: 'magic',
      base: '#172c49', edge: '#a1d2ff', kind: 'rune',
      params: [
        { key: 'driftSpeed', name: '符文漂流', nameEn: 'Drift speed', min: 0.2, max: 2.5, step: 0.05, default: 0.8 },
        { key: 'runeDensity', name: '符文密度', nameEn: 'Rune density', min: 10, max: 70, step: 1, default: 30 }
      ]
    },
    crystal: {
      id: 'crystal', name: '秘境水晶', nameEn: 'Secret crystal', group: 'magic',
      base: '#241c40', edge: '#c4a0ff', kind: 'crystal',
      params: [
        { key: 'shimmer', name: '晶体闪光', nameEn: 'Shimmer', min: 0, max: 100, step: 1, default: 55 },
        { key: 'shardDensity', name: '碎晶密度', nameEn: 'Shard density', min: 8, max: 50, step: 1, default: 22 }
      ]
    }
  }

  root.OrcaBubbleSkinManifest = {
    engineVersion: 1,
    skinCount: Object.keys(skins).length,
    defaults: {
      skin: 'off',
      intensity: 0.8,
      opacity: 0.92,
      glow: 0.65,
      speed: 1,
      overflow: false,
      animated: true,
      border: true,
      theme: 'auto'
    },
    groups: groups,
    skins: skins
  }
  // A bundled worker may expose a `window` shim; keep the Node/globalThis copy
  // in sync so `src/ui/bubble-skins.ts` never sees an empty manifest.
  if (typeof globalThis !== 'undefined' && root !== globalThis) {
    globalThis.OrcaBubbleSkinManifest = root.OrcaBubbleSkinManifest
  }
})(typeof window !== 'undefined' ? window : globalThis)
