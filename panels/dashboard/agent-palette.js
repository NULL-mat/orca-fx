/**
 * Stable, accessible agent identity colours.
 *
 * This file is a classic script because the panel loads it with `<script src>`
 * and the injector imports it for its side effect, exactly like
 * `liquid-metal.js`. It is the single source for the agent colour map: the
 * panel, the guard center and the main-UI injector all read
 * `window.OrcaFxAgentPalette` instead of carrying their own copies.
 *
 * Known agents get a fixed accent with a light and a dark variant, chosen so
 * the accent stays readable on the panel's card surfaces (contrast >= 4.5:1
 * against `#f6f8fa` in light and `#11141c` in dark). Unknown agents get a
 * deterministic hue from the FNV-1a hash of their name, restricted to a cool
 * 190–260 degree band and low saturation so it reads as a generic identity
 * rather than a state colour. Nothing here is random.
 *
 * Identity only: status colours (working / waiting / blocked / done) keep
 * their own meaning. Do not use an agent accent for state semantics.
 */
;(function (global) {
  'use strict'

  const VERSION = 1

  /**
   * Known agents, by canonical id. Both variants have been contrast-checked
   * against the panel card surface for their theme.
   */
  const PALETTE = Object.freeze({
    claude: Object.freeze({ light: '#b4532a', dark: '#e08b6d' }),
    codex: Object.freeze({ light: '#047857', dark: '#34d399' }),
    antigravity: Object.freeze({ light: '#6d28d9', dark: '#c4b5fd' }),
    gemini: Object.freeze({ light: '#1d4ed8', dark: '#6ea8fe' }),
    qoder: Object.freeze({ light: '#a21caf', dark: '#e879f9' }),
    cursor: Object.freeze({ light: '#0e7490', dark: '#67e8f9' }),
    opencode: Object.freeze({ light: '#4d7c0f', dark: '#bef264' }),
    kimi: Object.freeze({ light: '#be185d', dark: '#f9a8d4' })
  })

  /**
   * Names Orca or the plugin may report for the same agent. Keys are already
   * normalised by `normalize` (lowercase, spaces/underscores -> hyphen).
   */
  const ALIASES = Object.freeze({
    claude: 'claude',
    'claude-code': 'claude',
    claudecode: 'claude',
    'claude-ai': 'claude',
    anthropic: 'claude',
    codex: 'codex',
    'codex-cli': 'codex',
    'openai-codex': 'codex',
    antigravity: 'antigravity',
    'anti-gravity': 'antigravity',
    'antigravity-ide': 'antigravity',
    'google-antigravity': 'antigravity',
    gemini: 'gemini',
    'gemini-cli': 'gemini',
    'google-gemini': 'gemini',
    qoder: 'qoder',
    'qoder-cn': 'qoder',
    'qoder-cli': 'qoder',
    cursor: 'cursor',
    'cursor-agent': 'cursor',
    'cursor-cli': 'cursor',
    opencode: 'opencode',
    'open-code': 'opencode',
    'opencode-ai': 'opencode',
    kimi: 'kimi',
    'kimi-cli': 'kimi',
    'kimi-k2': 'kimi',
    moonshot: 'kimi'
  })

  /** The panel's card surface in each theme; used by contrast helpers/tests. */
  const SURFACES = Object.freeze({ light: '#f6f8fa', dark: '#11141c' })

  /** Cool, generic band for unknown agent hues. */
  const FALLBACK_HUE_MIN = 190
  const FALLBACK_HUE_SPAN = 71

  function asText(value) {
    if (value === null || value === undefined) return ''
    return typeof value === 'string' ? value.trim() : String(value).trim()
  }

  function normalize(agent) {
    return asText(agent)
      .toLowerCase()
      .replace(/[\s_]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
  }

  /** Stable canonical id, or `unknown` when the name is not in the map. */
  function idFor(agent) {
    const key = normalize(agent)
    if (!key) return 'unknown'
    return ALIASES[key] || (PALETTE[key] ? key : 'unknown')
  }

  function isKnown(agent) {
    return idFor(agent) !== 'unknown'
  }

  /** FNV-1a, 32-bit: stable across runs and browsers, no crypto needed. */
  function hashText(text) {
    let hash = 2166136261
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index)
      hash = Math.imul(hash, 16777619)
    }
    return hash >>> 0
  }

  function hslToHex(hue, saturation, lightness) {
    const s = saturation / 100
    const l = lightness / 100
    const k = (n) => (n + hue / 30) % 12
    const a = s * Math.min(l, 1 - l)
    const channel = (n) =>
      Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))))
    const hex = (value) => value.toString(16).padStart(2, '0')
    return `#${hex(channel(0))}${hex(channel(8))}${hex(channel(4))}`
  }

  /**
   * Unknown agents: a stable low-saturation cool hue. Light uses L=34% and
   * dark uses L=68%; the worst case in the 190–260 band still clears 4.5:1 on
   * the matching card surface.
   */
  function fallbackAccent(agent, theme) {
    const key = normalize(agent) || 'unknown'
    const hue = FALLBACK_HUE_MIN + (hashText(key) % FALLBACK_HUE_SPAN)
    return theme === 'light' ? hslToHex(hue, 30, 34) : hslToHex(hue, 26, 68)
  }

  function themeName(theme) {
    return theme === 'light' ? 'light' : 'dark'
  }

  function colorFor(agent, theme) {
    const mode = themeName(theme)
    const id = idFor(agent)
    const entry = id === 'unknown' ? null : PALETTE[id]
    return entry ? entry[mode] : fallbackAccent(agent, mode)
  }

  function parseHex(value) {
    const text = asText(value).replace(/^#/, '')
    if (!/^[0-9a-f]{6}$/i.test(text)) return null
    return [
      parseInt(text.slice(0, 2), 16),
      parseInt(text.slice(2, 4), 16),
      parseInt(text.slice(4, 6), 16)
    ]
  }

  function toRgba(hex, alpha) {
    const rgb = parseHex(hex)
    if (!rgb) return null
    return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`
  }

  /** A translucent identity wash, safe as a CSS background over either theme. */
  function softFor(agent, theme) {
    const mode = themeName(theme)
    const alpha = mode === 'light' ? 0.14 : 0.18
    return toRgba(colorFor(agent, mode), alpha)
  }

  function describe(agent, theme) {
    const mode = themeName(theme)
    const id = idFor(agent)
    return {
      id,
      known: id !== 'unknown',
      name: normalize(agent) || 'unknown',
      theme: mode,
      accent: colorFor(agent, mode),
      soft: softFor(agent, mode)
    }
  }

  /** Resolve the theme from a document element, for panel scripts. */
  function themeFor(root) {
    if (root && root.classList) {
      if (root.classList.contains('light')) return 'light'
      if (root.classList.contains('dark')) return 'dark'
    }
    try {
      if (typeof global.matchMedia === 'function') {
        return global.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
      }
    } catch {
      /* No media query support; the app default is dark. */
    }
    return 'dark'
  }

  function relativeLuminance(value) {
    const rgb = parseHex(value)
    if (!rgb) return null
    const channel = (byte) => {
      const c = byte / 255
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
    }
    return (
      0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2])
    )
  }

  /** WCAG contrast ratio, or null for an invalid colour. */
  function contrastRatio(foreground, background) {
    const first = relativeLuminance(foreground)
    const second = relativeLuminance(background)
    if (first === null || second === null) return null
    return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
  }

  function knownAgents() {
    return Object.keys(PALETTE)
  }

  global.OrcaFxAgentPalette = Object.freeze({
    version: VERSION,
    palette: PALETTE,
    surfaces: SURFACES,
    normalize,
    idFor,
    isKnown,
    knownAgents,
    colorFor,
    softFor,
    describe,
    themeFor,
    relativeLuminance,
    contrastRatio
  })
})(typeof globalThis !== 'undefined' ? globalThis : this)
