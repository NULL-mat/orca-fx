// The panel <-> worker contract, declared once. Both sides read these types.
import type {
  MetalConfig,
  MetalMaterial,
  MetalParamKey
} from './ui/liquid-metal'
import type { CrystalMode, CrystalPlacement } from './ui/frosted-crystal'
import type {
  PixelNeonDecoration,
  SkinStudioConfig,
  SkinStudioMotion,
  SkinStudioPlacement,
  SkinStudioTrigger
} from './ui/skin-studio'
import type {
  FrostSnowForm,
  FrostSnowMotion,
  FrostSnowPlacement,
  FrostSnowTheme,
  FrostSnowTrigger
} from './ui/frost-snow'
import type {
  CaretGlowForm,
  CaretGlowStyle,
  CaretGlowTheme,
  CaretGlowTrigger
} from './ui/caret-glow'
import type {
  AmbientColorMode,
  AmbientEffect,
  AmbientPlacement,
  AmbientProfiles,
  AmbientTrigger
} from './ui/ambient-fx'
import type { QuietBackgroundEntry } from './ui/quiet-bg'
import type {
  CornerCharmAnimation,
  CornerCharmCorner,
  CornerCharmStyle,
  CornerCharmTrigger,
  CornerCharmTriggerBehavior
} from './ui/corner-charms'

export type RangeKey = 'today' | '24h' | '7d' | '30d' | 'all'

export type SnapshotFilters = {
  range?: RangeKey
  provider?: string
  model?: string
  workspace?: string
  search?: string
  /**
   * Scope to one real Orca session before the request limit is applied. The
   * Requests view uses this for the current chat so a busy background session
   * cannot fill the 200 newest rows and make the focused chat look empty.
   */
  sessionId?: string
  limit?: number
}

/** How a request's TPS was measured. Ported from lib/dashboard.mjs. */
export type TpsMode = 'stream' | 'whole'

export type TokenTotals = {
  requests: number
  inputTokens: number
  cacheReadTokens: number
  cacheCreationTokens: number
  outputTokens: number
  totalTokens: number
  /** Null when no request in the view has a known price. */
  costUsd: number | null
  knownCostRequests: number
  cacheHitRate: number | null
  /**
   * Robust average decode TPS over the filtered turns: streaming decode time is
   * used when a request streamed, otherwise the whole request duration. Outlier
   * fences follow `summarizeRequestSpeed` in lib/dashboard.mjs.
   */
  avgTps: number | null
  /** Highest per-request TPS after the same outlier filtering. */
  peakTps: number | null
  /** Requests whose TPS came from streaming duration rather than whole duration. */
  streamedRequests: number
  /** TTFT statistics; only Antigravity generation times supply TTFT. */
  avgTtftMs: number | null
  p50TtftMs: number | null
  p90TtftMs: number | null
  lastTtftMs: number | null
  ttftCount: number
  genuineTtftCount: number
  /** TTFT samples excluded as buffered-tail flushes (see `isBufferedTailFlush`). */
  bufferedTtftCount: number
}

/** Context-window occupancy for the filtered turn set. */
export type ContextSummary = {
  /** Context size reported by the newest turn that carried context usage. */
  usedTokens: number | null
  /** Context window size reported for that turn. */
  windowTokens: number | null
  /**
   * usedTokens / windowTokens. Null when the window is unknown. Values above 1
   * are kept (Orca reports over-capacity usage, e.g. 105%) instead of hidden.
   */
  occupancy: number | null
  /** Occupancy-drop compactions detected inside the filtered turn set. */
  compactions: number
  /** Turns that carried context usage (report or estimate). */
  samples: number
  /** Timestamp of the newest context sample, in epoch milliseconds. */
  updatedAt: number | null
}

export type ProviderStat = {
  provider: string
  requests: number
  tokens: number
  costUsd: number | null
}

export type ModelStat = {
  model: string
  requests: number
  tokens: number
  costUsd: number | null
  /** Full filtered cache hit inputs, so the panel never samples the last page. */
  cacheReadTokens: number
  /** inputTokens + cacheReadTokens for the same filtered set. */
  cacheBaseTokens: number
  cacheHitRate: number | null
  avgTps: number | null
  peakTps: number | null
  avgTtftMs: number | null
  p50TtftMs: number | null
  /** Newest context sample for this model. */
  contextUsedTokens: number | null
  contextWindowTokens: number | null
  contextOccupancy: number | null
  compactions: number
}

export type WorkspaceStat = {
  workspaceId: string
  workspaceName: string
  requests: number
  tokens: number
  costUsd: number | null
}

export type DayStat = {
  day: string
  requests: number
  tokens: number
  costUsd: number | null
  cacheHitRate: number | null
  avgTps: number | null
  peakTps: number | null
}

export type RequestRow = {
  id: string
  sessionId: string
  turnId: string | null
  provider: string | null
  model: string | null
  workspaceId: string | null
  workspaceName: string | null
  startedAt: number | null
  completedAt: number | null
  /** Whole-request wall time: TTFT + streaming, or completedAt - startedAt. */
  durationMs: number | null
  /** Decode TPS: streaming TPS when the request streamed, whole-request TPS otherwise. */
  tps: number | null
  /** Output tokens over the whole request duration, for comparison with `tps`. */
  wholeTps: number | null
  tpsMode: TpsMode | null
  /** Duration divisor used for `tps` (streaming window or whole request). */
  tpsDurationMs: number | null
  /** Time to first token. Journal turns do not record it; Antigravity does. */
  ttftMs: number | null
  /** Streaming (decode) duration. Journal turns do not record it. */
  streamingMs: number | null
  /** True when this turn was detected as the first turn after a compaction. */
  compaction: boolean
  /**
   * False for journal `report` turns that carry context but no token usage;
   * their token fields are zero placeholders rather than measured zeros.
   */
  hasUsage: boolean
  inputTokens: number
  cacheReadTokens: number
  cacheCreationTokens: number
  outputTokens: number
  totalTokens: number
  cacheHitRate: number | null
  costUsd: number | null
  contextUsedTokens: number | null
  contextWindowTokens: number | null
  contextOccupancy: number | null
  state: string | null
  outcome: string | null
}

/** Per-request speed point for the recent-request speed series. */
export type SpeedPoint = {
  at: number
  tps: number | null
  ttftMs: number | null
  outputTokens: number
}

export type DashboardSnapshot = {
  available: boolean
  reason?: string
  dbPath: string
  generatedAt: number
  /** Filtered session count (unique session ids in the filtered turns). */
  sessions: number
  /** Total journal item count in the database, for diagnostics only. */
  items: number
  /** Filtered turn count. */
  turns: number
  /** Filtered workspace count (unique non-empty workspace ids). */
  workspaceCount: number
  /** Turns loaded into memory from the journal, before filtering. */
  loadedTurns: number
  /** Journal turns loaded before the Antigravity replacement. */
  journalTurns: number
  /** Maximum journal turns this reader loads. */
  turnLimit: number
  /** True when the journal hit `turnLimit` and older turns were not loaded. */
  truncated: boolean
  range: { key: RangeKey; from: number | null; to: number | null }
  totals: TokenTotals
  context: ContextSummary
  byProvider: ProviderStat[]
  byModel: ModelStat[]
  byWorkspace: WorkspaceStat[]
  byDay: DayStat[]
  /** Recent request-level TPS/TTFT points, oldest first, capped at 120. */
  speedSeries: SpeedPoint[]
  requests: RequestRow[]
  options: {
    providers: string[]
    models: string[]
    workspaces: { id: string; name: string }[]
  }
}

/** One bounded read of a real session's request turns, for the Guard view. */
export type SessionRequestView = {
  available: boolean
  /** `unavailable` | `session-id-missing` | … */
  reason?: string
  sessionId: string
  generatedAt: number
  /** Turns for this exact session in the loaded dataset. */
  turns: number
  /** Newest first, capped by the request limit. */
  requests: RequestRow[]
  firstAt: number | null
  lastAt: number | null
  models: string[]
  workspaces: { id: string; name: string }[]
  /** Dataset-wide diagnostics; not a global aggregate. */
  loadedTurns: number
  turnLimit: number
  truncated: boolean
}

/** Lightweight totals for the status bar and the summary command. */
export type StatusTotals = {
  available: boolean
  reason?: string
  dbPath: string
  generatedAt: number
  requests: number
  sessions: number
  turns: number
  workspaceCount: number
  totalTokens: number
  costUsd: number | null
  cacheHitRate: number | null
  loadedTurns: number
  turnLimit: number
  truncated: boolean
}

/**
 * Which chat is in front, written by the injector's read-only DOM probe.
 * `available: false` is a real answer: the panel then says the current chat
 * cannot be determined instead of picking the newest active session.
 */
export type ActiveChatFocus = {
  available: boolean
  sessionId: string | null
  workspaceId: string | null
  /** Optional display title from Orca's foreground tab. Identity remains sessionId. */
  title?: string
  at: number | null
  /** `active-tab` when a focused tab reported a session; null when unavailable. */
  source: 'active-tab' | null
  /** `active-tab`, `focus-missing`, `focus-stale`, `not-agent-tab`, … */
  reason: string
  generatedAt: number
}

export type BeamPalette = 'gemini' | 'aurora' | 'colorful' | 'neon' | 'accent' | 'quota'
export type ComposerBeamTrigger = 'content' | 'focus' | 'always' | 'working'
/** How the beam travels along the composer border. */
export type BeamMotion = 'rotate' | 'alternate' | 'breathe' | 'wave' | 'sparkle' | 'static'
/** The shape of the moving highlight. */
export type BeamForm = 'wide' | 'thin' | 'short' | 'multi'
/** Rendering quality; `particle`, `pixel` and `mixed` also use the canvas overlay. */
export type BeamQuality = 'smooth' | 'glow' | 'particle' | 'pixel' | 'mixed'
/** Colour ramp for the beam, independent from its motion and quality. */
export type BeamTheme =
  | 'rainbow'
  | 'aurora'
  | 'ocean'
  | 'sunset'
  | 'forest'
  | 'cyber'
  | 'silver'
  | 'mono'
  | 'custom'
/** How the beam leaves after its trigger stops. */
export type BeamEnd = 'off' | 'fade' | 'sweep' | 'dissipate'
export type BeamDirection = 'cw' | 'ccw'
export type SendEffectStyle = 'pulse' | 'sweep' | 'burst'
/** How the approval and question cards ask for attention. */
export type ApprovalEffectStyle = 'pulse' | 'sweep' | 'glow' | 'off'
/**
 * How the status bar draws the agent activity signal. The first twelve are the
 * independent Canvas motifs; `static`, `activity` and `history` are the three
 * data modes. `sweep`/`glow` are legacy values migrated on read, and `off`
 * keeps the status bar native.
 */
export type StatusFxMotif =
  | 'fiber'
  | 'pulse'
  | 'soft'
  | 'digital'
  | 'spectrum'
  | 'pixel'
  | 'gather'
  | 'particle'
  | 'aurora'
  | 'neural'
  | 'lattice'
  | 'comet'
export type StatusFxExtra = 'static' | 'activity' | 'history'
export type StatusFxStateKey =
  | 'working'
  | 'waiting'
  | 'approval'
  | 'completed'
  | 'failed'
  | 'idle'
export type StatusFxMode = 'uniform' | 'perState'
export type StatusFxPosition = 'top' | 'bottom' | 'both' | 'local' | 'dots' | 'wave'
export type StatusEffectStyle =
  | StatusFxMotif
  | StatusFxExtra
  | 'sweep'
  | 'glow'
  | 'off'
/** A mapping entry is either a style id or `{style,color}`. */
export type StatusFxBinding = string | { style?: StatusEffectStyle; color?: string }
export type StatusFxMapping = Record<StatusFxStateKey, StatusFxBinding>
/** The sidebar uses the same twelve motifs; legacy values migrate on read. */
export type SidebarBeamStyle =
  | StatusFxMotif
  | StatusFxExtra
  | 'sweep'
  | 'pulse-inner'
  | 'pulse-outside'
export type SidebarBeamPalette = 'sync' | 'gemini' | 'aurora' | 'colorful' | 'neon' | 'accent'
export type BubblePreset = 'accent' | 'slate' | 'ocean' | 'sage' | 'sand' | 'plum' | 'custom'
/** How an advanced decorative bubble skin resolves its light/dark material. */
export type BubbleSkinTheme = 'auto' | 'dark' | 'light'
/** A library id from `skins.json`, `none`, or `custom`. */
export type ComposerSkinPreset = string
/** Which native Orca surfaces the background image is painted on. */
export type AppBackgroundScope = 'both' | 'chat' | 'sidebar'

/** The nine orb behaviours; each one has a distinct particle geometry. */
export type OrbStyle =
  | 'working'
  | 'searching'
  | 'solving'
  | 'listening'
  | 'connecting'
  | 'composing'
  | 'breathing'
  | 'weaving'
  | 'shaping'
/** Fixed orb sizes; particle counts and stroke widths change with the size. */
export type OrbSize = 20 | 32 | 64
export type OrbColor = 'coolWhite' | 'silver' | 'ice' | 'aurora' | 'rainbow' | 'custom'

/** Read-only state reported by the injected orb or the preview instance. */
export type OrbDiagnostics = {
  version: number
  style: string
  size: number
  color?: string
  family?: string
  particles: number
  pool?: number
  links?: number
  points?: number
  gravity?: boolean
  reducedMotion?: boolean
  /** Palette actually in use, resolved from the host theme. */
  theme?: string
  paused: boolean
  reason: string | null
  dpr?: number
  fpsCap?: number
  drawn?: number
  mount?: string | null
  host?: boolean
  working?: boolean
  enabled?: boolean
}

/** One entry in `skins.json`; the image is always a data URL. */
export type SkinEntry = {
  id: string
  name: string
  nameEn?: string
  /** One-line description shown under the gallery preview. */
  description?: string
  descriptionEn?: string
  tone?: 'light' | 'dark'
  /** Recommended veil strength when the skin is picked. */
  veil?: number
  image: string
}

export type DatasetReadMode =
  | 'idle'
  | 'cache'
  | 'refresh'
  | 'incremental'
  | 'full'
  | 'unavailable'

/** Read-only diagnostics for the Orca session database reader. */
export type DatasetDiagnostics = {
  dbPath: string
  mode: DatasetReadMode
  /** True when the result came from the in-process cache (no journal scan). */
  cacheHit: boolean
  cacheHits: number
  cacheMisses: number
  incrementalReads: number
  fullReads: number
  antigravityRefresh: number
  lastReadAt: number | null
  /** Time spent inside SQLite for the last read, in milliseconds. */
  lastQueryMs: number | null
  /** Time spent for the whole read including JSON parsing, in milliseconds. */
  lastTotalMs: number | null
  lastRowsRead: number
  newRows: number
  maxRowId: number | null
  dbBytes: number | null
  walBytes: number | null
  turns: number
  items: number
  sessions: number
  /** Journal turns loaded before the Antigravity replacement. */
  turnsLoaded: number
  /** Maximum journal turns a full read loads. */
  turnLimit: number
  /** True when `turnsLoaded` reached `turnLimit`; older turns were not read. */
  truncated: boolean
  error: string | null
}

export type ComposerObserverDiagnostics = {
  version: number
  bound: boolean
  scoped: boolean
  container: string | null
  containerFallback: boolean
  editorFallback: boolean
  typing: boolean
  idle: boolean
  lastSyncAt: number | null
  lastReason: string | null
}

/** Feature detection for the renderer selectors the injector depends on. */
export type SelectorDiagnostics = {
  checkedAt: number
  editor: boolean
  editorFallback: boolean
  transcript: boolean
  transcriptFallback: boolean
  userMessage: boolean
  worktreeCard: boolean
  working: boolean
  statusGlyph: boolean
  style: boolean
  observer: ComposerObserverDiagnostics | null
  /** State of the injected Thinking Orb, when this renderer has one. */
  orb: OrbDiagnostics | null
  /** True when an orb host element is attached to the chat DOM. */
  orbHost: boolean
  /** Names of required renderer features that were not found. */
  missing: string[]
}

export type UiStatusDiagnostics = {
  db?: DatasetDiagnostics
  selectors?: SelectorDiagnostics | null
}

export type UiConfig = {
  version: 1
  compact: boolean
  userBubble: boolean
  composerBeam: boolean
  /** Play a short one-shot effect when a message is sent. */
  sendEffect: boolean
  sendEffectStyle: SendEffectStyle
  sendEffectDuration: number
  /** Attention effect for the approval and question cards. */
  approvalEffect: ApprovalEffectStyle
  /** Drawing used by the status bar workflow line; `off` draws nothing. */
  statusEffect: StatusEffectStyle
  /** Uniform style versus the per-state mapping below. Neither overwrites the other. */
  statusFxMode: StatusFxMode
  /** Per-state style/colour bindings, merged over the shipped defaults on read. */
  statusFxMapping: StatusFxMapping
  statusFxPosition: StatusFxPosition
  /** 1–8 px canvas band; never changes the host's layout box. */
  statusFxThickness: number
  /** 0–100; canvas brightness. */
  statusFxBrightness: number
  /** 0–100; maps to the engine's 0–2× clock. */
  statusFxSpeed: number
  /** 20–200; particle/segment density. */
  statusFxDensity: number
  /** 25–200; moving trail length. */
  statusFxTrail: number
  /** 0–100; halo intensity. */
  statusFxGlow: number
  /** Empty uses the state colour; otherwise a `#RRGGBB` override. */
  statusFxColor: string
  /** 10–60; shared RAF cap for every status canvas. */
  statusFxFps: number
  statusFxAnimated: boolean
  /** Show the `Token <total>` native status bar item. */
  statusBarToken: boolean
  /** Show the `界面` native status bar item. */
  statusBarUi: boolean
  sidebarBeam: boolean
  /** Position of the sidebar track inside each session surface. */
  sidebarPosition: StatusFxPosition
  customCss: string
  /** Legacy colour palette, kept so existing `ui-config.json` files keep working. */
  beamPalette: BeamPalette
  beamSpeed: number
  beamWidth: number
  beamIdleFade: boolean
  /** What makes the composer beam appear. */
  beamTrigger: ComposerBeamTrigger
  /** Decoupled beam system. Every field is independent from the others. */
  beamMotion: BeamMotion
  beamForm: BeamForm
  beamQuality: BeamQuality
  beamTheme: BeamTheme
  beamEnd: BeamEnd
  beamDirection: BeamDirection
  /** Angular length of the moving highlight, in degrees. */
  beamLength: number
  /** 0–100; maps to the ring brightness. */
  beamBrightness: number
  /** 0–100; how far the neon glow spreads. */
  beamGlow: number
  /** 0–100; length of the fading tail behind the highlight. */
  beamTrail: number
  /** 0–100; overall beam opacity. */
  beamOpacity: number
  /** 0–100; sparkle spawn rate for the particle quality. */
  beamParticleDensity: number
  /** 1–3 px pixel blocks for the pixel quality. */
  beamPixelSize: number
  /** 0–100; number of lit pixel clusters. */
  beamPixelDensity: number
  /** 0–10 Hz; sparkle/pixel flicker speed. */
  beamFlickerRate: number
  /** Standalone green/teal sweep that loops while enabled; not tied to any app state. */
  beamSuccess: boolean
  sidebarStyle: SidebarBeamStyle
  sidebarPalette: SidebarBeamPalette
  compactFontSize: number
  compactLineHeight: number
  compactFontWeight: number
  compactCodeFontSize: number
  compactGap: number
  compactParagraphGap: number
  bubblePreset: BubblePreset
  bubbleColor: string
  bubbleOpacity: number
  bubbleBorder: boolean
  /**
   * One of the 24 advanced bubble skins from `panels/dashboard/bubble-skins.js`,
   * or `off` to keep only the legacy colour preset above. The legacy preset
   * stays readable and keeps working while an advanced skin is selected.
   */
  bubbleSkin: string
  /** 0–100; material strength (motif and ornament opacity). */
  bubbleSkinIntensity: number
  /** 0–100; overlay opacity of the whole decorative stack. */
  bubbleSkinOpacity: number
  /** 0–100; edge and halo glow strength. */
  bubbleSkinGlow: number
  /** 0.1–4× animation speed multiplier. */
  bubbleSkinSpeed: number
  /** Let whale/butterfly/crystal ornaments extend beyond the bubble. */
  bubbleSkinOverflow: boolean
  /** Master switch for canvas and CSS motion. */
  bubbleSkinAnimated: boolean
  /** Draw the advanced skin's edge outline (replaces the legacy border). */
  bubbleSkinBorder: boolean
  bubbleSkinTheme: BubbleSkinTheme
  /** Per-skin slider values, keyed by skin id then param key. */
  bubbleSkinParams: Record<string, Record<string, number>>
  /** Paints a texture or uploaded image behind the composer card. */
  composerSkin: boolean
  composerSkinPreset: ComposerSkinPreset
  /** Data URL for the `custom` preset; empty for built-in presets. */
  composerSkinImage: string
  /** How much of the theme canvas is laid over the image, 0–90%. */
  composerSkinVeil: number
  /**
   * Procedural `frosted-crystal` skin. These fields persist even while another
   * skin is selected, so switching back restores the person's crystal.
   */
  crystalColor: string
  /** 0–100; branch, micro-net and grain count. */
  crystalDensity: number
  /** 0–100; overall frost opacity. */
  crystalOpacity: number
  /** 0–100; how far the frost reaches inward from its corners. */
  crystalReach: number
  /** 0–100; grain size and line thickness. */
  crystalGrain: number
  /** 0–100; branch depth and side-branch probability. */
  crystalComplexity: number
  /** Which corners carry frost. */
  crystalPlacement: CrystalPlacement
  /** Static, slow growth, or static plus subtle shimmer. */
  crystalMode: CrystalMode
  /** 0–100; crystal branch/grain/ornament scale. */
  crystalSize: number
  /** 0–100; clear-ice edge and refraction strength. */
  crystalRefraction: number
  /**
   * Procedural skin studio. The four presets (`frosted-crystal`,
   * `aurora-glass`, `liquid-metal-skin`, `pixel-neon`) share these keys; they
   * persist while another skin is selected so switching back restores the
   * person's tuning.
   */
  skinPrimaryColor: string
  skinSecondaryColor: string
  /** 0–100; translucent body strength. */
  skinBackgroundOpacity: number
  /** 0–100; branch/ribbon/blob/block material strength. */
  skinMaterialStrength: number
  /** 0–100; texture/grain/band/pixel density. */
  skinTextureDensity: number
  /** 0–6 px; painted material border. */
  skinBorderWidth: number
  /** 0 follows the native composer radius; 1–40 overrides it. */
  skinCornerRadius: number
  /** 0–100; how far corner ornaments reach inward. */
  skinDecorationCoverage: number
  /** 0–100; halo/glow/brightness. */
  skinGlow: number
  skinPlacement: SkinStudioPlacement
  skinMotion: SkinStudioMotion
  skinTrigger: SkinStudioTrigger
  /** Starred library ids, persisted with the rest of the config. */
  skinFavorites: string[]
  /** Per-preset snapshots saved from the studio. */
  skinCustomProfiles: Record<string, Partial<SkinStudioConfig>>
  /** 1–10 aurora ribbons. */
  auroraBandCount: number
  /** 0–100; aurora drift speed. */
  auroraFlowSpeed: number
  /** 0–100; aurora colour blend softness. */
  auroraColorBlend: number
  /** 0–100; aurora wave deformation. */
  auroraWaveAmplitude: number
  /** 0–100; liquid-metal skin roughness (0 polished). */
  metalSkinRoughness: number
  /** 0–100; liquid-metal skin mirror highlight. */
  metalSkinReflection: number
  /** 0–100; liquid-metal skin chromatic dispersion. */
  metalSkinDispersion: number
  /** 0–100; liquid-metal skin surface deformation. */
  metalSkinDeform: number
  /** 4–16 px; crisp pixel-neon cell size. */
  pixelNeonSize: number
  /** 0–100; lit pixel density. */
  pixelNeonDensity: number
  /** 0–10 Hz; pixel lighting/extinguishing cadence. */
  pixelNeonFlicker: number
  /** none / cat / planet / star. */
  pixelNeonDecoration: PixelNeonDecoration
  /**
   * Procedural `Frost & Snow` composer effect. Persisted independently from
   * the composer skin, so switching the effect off keeps the person's tuning.
   */
  frostSnow: boolean
  /** 飘落 / 上浮 / 悬浮 / 闪烁. */
  frostSnowMotion: FrostSnowMotion
  /** 薄霜 / 积雪 / 冰晶. */
  frostSnowForm: FrostSnowForm
  /** 顶部 / 底部 / 四周 / 边角. */
  frostSnowPlacement: FrostSnowPlacement
  /** 冰蓝 / 银白 / 淡紫 / 自定义. */
  frostSnowTheme: FrostSnowTheme
  /** #rrggbb, only used by `frostSnowTheme: 'custom'`. */
  frostSnowColor: string
  /** 0–60; micro-snow particles above the composer. */
  frostSnowCount: number
  /** 0–100; particle radius. */
  frostSnowSize: number
  /** 0–100; particle travel speed. */
  frostSnowSpeed: number
  /** 0–100; particle opacity. */
  frostSnowParticleOpacity: number
  /** 0–100; how far the frost reaches inward from the edge. */
  frostSnowThickness: number
  /** 0–100; edge relief and irregular bumpiness. */
  frostSnowRelief: number
  /** 0–100; how quickly the frost deposits from the edge inward. */
  frostSnowDepositSpeed: number
  /** 输入内容时 / 聚焦输入框时 / 一直显示 / Agent 工作时. */
  frostSnowTrigger: FrostSnowTrigger
  /**
   * Unified environment effect layer: 18 presets grouped as 自然 / 能量 / 科技 /
   * 流体. It shares one Canvas 2D scheduler but every effect owns its particle
   * model, palette and edge interaction. `ambientProfiles` keeps each effect's
   * last tuning so switching never discards it.
   */
  ambientFx: boolean
  ambientEffect: AmbientEffect
  ambientPlacement: AmbientPlacement
  ambientDensity: number
  ambientSize: number
  ambientSpeed: number
  ambientOpacity: number
  ambientGlow: number
  ambientWind: number
  ambientColorMode: AmbientColorMode
  ambientColor: string
  ambientExtent: number
  ambientInteraction: boolean
  ambientCaretGravity: boolean
  ambientAnimated: boolean
  ambientTrigger: AmbientTrigger
  ambientProfiles: AmbientProfiles
  /**
   * Spatial light effect anchored to the real text caret in the chat composer.
   * Persisted independently so switching the effect off keeps the tuning.
   */
  caretGlow: boolean
  /** 柔光 / 能量拖尾 / 星尘 / 呼吸 / 极光 / 像素 / 液态光. */
  caretGlowStyle: CaretGlowStyle
  /** 冷白 / 蓝紫 / 冰蓝 / 极光 / 日落 / 彩虹 / 自定义. */
  caretGlowTheme: CaretGlowTheme
  /** #rrggbb, only used by `caretGlowTheme: 'custom'`. */
  caretGlowColor: string
  /** 对称扩散 / 单向扩散 / 双向拖尾 / 局部聚焦. */
  caretGlowForm: CaretGlowForm
  /** 输入内容时 / 聚焦输入框时. */
  caretGlowTrigger: CaretGlowTrigger
  /** 1–5 px; crisp core line width. */
  caretGlowWidth: number
  /** 0–100; core line brightness. */
  caretGlowBrightness: number
  /** 0–100; inner halo strength. */
  caretGlowInnerGlow: number
  /** 0–100; outer halo reach. */
  caretGlowOuterGlow: number
  /** 0–100; movement trail length. */
  caretGlowTrailLength: number
  /** 0–100; how quickly the movement trail dissipates. */
  caretGlowTrailDecay: number
  /** 0–100; stardust particle density. */
  caretGlowParticleDensity: number
  /** 0.2–2 Hz; breathing/pulse frequency. */
  caretGlowBreathRate: number
  /** 0–100; overall effect opacity. */
  caretGlowOpacity: number
  /** 0–100; caret smoothing amount (0 snaps, 100 glides). */
  caretGlowSmoothing: number
  /**
   * Independent transparent corner charm attached to the composer edge.
   * Persisted with the rest of the UI config; the six materials are local
   * WebP files and never touch the composer's layout or hit area.
   */
  cornerCharm: boolean
  /** One of the six built-in materials. */
  cornerCharmStyle: CornerCharmStyle
  /** Which composer corner the charm hangs on. */
  cornerCharmCorner: CornerCharmCorner
  /** Longest artwork edge, 32–160 CSS px; aspect ratio is preserved. */
  cornerCharmSize: number
  /** Horizontal offset in CSS px, -100–100. */
  cornerCharmOffsetX: number
  /** Vertical offset in CSS px, -100–100. */
  cornerCharmOffsetY: number
  /** 0.25–3×; durations are divided by this value. */
  cornerCharmSpeed: number
  /** `auto` follows each material's low-amplitude motion. */
  cornerCharmAnimation: CornerCharmAnimation
  /** Real state or interaction that activates the charm. */
  cornerCharmTrigger: CornerCharmTrigger
  /** `animate` keeps a static charm while idle; `show` hides it. */
  cornerCharmTriggerBehavior: CornerCharmTriggerBehavior
  /** Mirror the artwork horizontally on the left corners. */
  cornerCharmMirrorLeft: boolean
  /** Pause animation when the system requests reduced motion. */
  cornerCharmRespectReducedMotion: boolean
  /** Paints a background image behind the chat canvas and/or the sidebar. */
  appBackground: boolean
  appBackgroundScope: AppBackgroundScope
  /** A built-in id from `skins.json`, `custom`, or `none`. */
  appBackgroundPreset: string
  /** Data URL for the `custom` preset; empty for built-in presets. */
  appBackgroundImage: string
  /** How much of the theme canvas is laid over the image, 0–90%. */
  appBackgroundVeil: number
  /** How much of the quiet texture shows through its base colour, 0–100%. */
  appBackgroundTexture: number
  /** Optional slow light drift on the quiet background layer. */
  appBackgroundMotion: boolean
  /** Draw the Thinking Orb in the chat while an agent works. */
  orbEnabled: boolean
  /** One of nine particle behaviours. */
  orbStyle: OrbStyle
  /** 20 / 32 / 64 px; particle counts follow this, not just the bitmap scale. */
  orbSize: OrbSize
  /** Local pointer attraction with elastic recovery. */
  orbGravity: boolean
  orbColor: OrbColor
  /** #rrggbb, only used by `orbColor: 'custom'`. */
  orbCustomColor: string
  /** Simulation speed multiplier, 0.25–2.5. */
  orbSpeed: number
  /** Halo strength, 0–100; the core stays sharp at any value. */
  orbGlow: number
  /** Hide a chat-local native working spinner while the orb is visible. */
  orbReplaceSpinner: boolean
  /** Liquid metal rendering options for the preview and the composer send button. */
  metal: MetalConfig
  updatedAt: number
}

export type UiPatch = Partial<Omit<UiConfig, 'version' | 'updatedAt' | 'metal'>> & {
  /** A partial nested metal patch is merged by the worker; `null` restores defaults. */
  metal?: Partial<MetalConfig> | null
}

export type UiStatus = {
  connected: boolean
  /**
   * True while the injector is retrying a transient disconnect (for example
   * while Orca is restarting after an update). Distinct from a permanent
   * failure such as a long-running Orca without a debug port.
   */
  reconnecting?: boolean
  appliedAt: number | null
  targets: number
  error: string | null
  version?: string | null
  /** Read-only diagnostics reported by the worker and the injector. */
  diagnostics?: UiStatusDiagnostics
}

export type UiState = {
  config: UiConfig
  status: UiStatus
  /** Built-in skins from `skins.json`, with data-URL previews. */
  skins: SkinEntry[]
  /** Six quiet background presets with their real dark/light texture URLs. */
  quietBackgrounds: QuietBackgroundEntry[]
  /** Liquid metal material presets, so the panel preview needs no copy. */
  metalMaterials: MetalMaterial[]
  /** Parameter sliders that apply to the current metal configuration. */
  metalParams: MetalParamKey[]
  /** Absolute path to the standalone injector, for the panel's fallback command. */
  injectorPath: string
  /** Command that launches Orca with the debug port the worker thread needs. */
  launchCommand: string
}

// ---------------------------------------------------------------------------
// Guard & audit (hooks) contract. See the H1 notes in docs/ORCA_PORT_PLAN.md.
// Every hook event is observed; `deny` only happens in enforce mode, only for
// Claude Code tool calls, and only for terminal writes when the person opted in.
// ---------------------------------------------------------------------------

export type GuardMode = 'off' | 'audit' | 'enforce'
export type AuditDetail = 'meta' | 'summary'

/** The plugin's guard/audit settings, mirrored from `contributes.settings`. */
export type GuardSettings = {
  /** `audit` observes and records; `enforce` lets the guard deny (Claude Code only). */
  guardMode: GuardMode
  /** R1: catastrophic shell commands. */
  guardShell: boolean
  /** R2: reads of common credential files. Audit-only in v1. */
  guardSecrets: boolean
  /** R3: catastrophic writes Orca itself sends to a terminal. Off by default. */
  terminalGuard: boolean
  /** Whether hook events are written to `audit.jsonl`. */
  auditEnabled: boolean
  /** `meta` omits the redacted summary; `summary` stores the first line / basename. */
  auditDetail: AuditDetail
  /** Read-side cap for `audit.list`. */
  auditMaxEntries: number
  /** Rotate `audit.jsonl` to `audit.1.jsonl` past this many MiB. */
  auditRotateMiB: number
  /**
   * Experimental read-only journal ledger. When on, `guard.journal` reads the
   * internal `journal_items` table (`agent-session-domain.db`) and joins audit
   * events by `callIdHash`. Default off: the schema is internal and not public.
   */
  journalLedger: boolean
}

/**
 * One JSONL audit record. Prompt text, tool output, editor text, env values and
 * credential values are never stored; `terminal` and `callIdHash` are hashes.
 */
export type AuditEvent = {
  v: 1
  at: number
  kind:
    | 'tool.before'
    | 'tool.after'
    | 'terminal.send'
    | 'prompt.before'
    | 'launch.before'
    | 'save.before'
    | 'deny'
    | 'status'
  agent: string | null
  /** Always `local` today; remote hosts are not hooked by Orca yet. */
  host: string
  ws: string | null
  /** `sha256(terminalId)` prefix, never the raw id. */
  terminal: string | null
  /** Tool name, terminal `inputKind`, or launch command name. */
  tool: string | null
  decision: 'allow' | 'deny' | 'observe' | 'error'
  /** Rule id (`R1`…`R6`) when a rule matched. */
  rule: string | null
  /** Redacted, ≤160 chars; null in `meta` detail. */
  summary: string | null
  summaryTruncated: boolean
  /** `sha256(callId)` prefix, used to pair before/after. */
  callIdHash: string | null
  /** Tool duration from its paired `tool.after`, milliseconds. */
  durMs: number | null
  /** Editor save size or prompt length, in bytes/characters. */
  bytes: number | null
  /** Events dropped because the in-memory queue overflowed, as of this write. */
  dropped: number
}

export type AuditQuery = {
  /** Defaults to the `auditMaxEntries` setting, clamped to 1…20000. */
  limit?: number
  kind?: AuditEvent['kind']
  decision?: AuditEvent['decision']
}

export type AuditPage = {
  available: boolean
  /** `audit-not-found` | `audit-unreadable` | `audit-empty`. */
  reason?: string
  path: string
  /** Current `audit.jsonl` size in bytes. */
  bytes: number
  /** `audit.1.jsonl` size in bytes; 0 when absent. */
  rotatedBytes: number
  /** Effective read limit. */
  limit: number
  /** Newest first. */
  events: AuditEvent[]
  /** Total dropped by queue overflow since the last successful write. */
  dropped: number
  /** Set when the last write failed; the page may still show older entries. */
  writeError: string | null
}

export type AuditClearResult = {
  cleared: true
  path: string
  removedFiles: number
}

export type PhaseName =
  | 'prompt'
  | 'working'
  | 'tool'
  | 'blocked'
  | 'waiting'
  | 'done'
  | 'guard-deny'

/** One inferred phase step. Memory only; never persisted. */
export type PhaseEvent = {
  at: number
  /** `sha256(terminalId)` prefix. */
  terminal: string
  workspaceId: string | null
  agent: string | null
  phase: PhaseName
  /** Tool name or status/outcome detail. */
  detail?: string
  /** Present on a tool step once its matching `tool.after` arrived. */
  durationMs?: number
}

export type PhaseTerminal = {
  terminal: string
  workspaceId: string | null
  agent: string | null
  current: PhaseName
  since: number
  /** Oldest first, at most 200. */
  events: PhaseEvent[]
}

export type PhasesSnapshot = {
  generatedAt: number
  terminals: PhaseTerminal[]
}

// ---------------------------------------------------------------------------
// Journal ledger (experimental). The journal is an internal Orca schema; this
// contract exposes only metadata that is safe to render: tool names, call
// state, timestamps, hashed ids, redacted basenames/first command tokens, and
// counts. Message bodies, prompts, tool input/output, diff patches, question
// text and credentials are never read into the response.
// ---------------------------------------------------------------------------

/** A safe, per-session journal event. No free text from the payload is kept. */
export type JournalEvent = {
  /** Stable within one response; the raw item id is hashed. */
  id: string
  /** Real Orca session id (same value as `agents.list[].sessionId`). */
  sessionId: string
  sequence: number
  /** `payload.observedAt` or the optional `observedAt` column. */
  at: number | null
  kind:
    | 'tool-call'
    | 'question'
    | 'approval'
    | 'diff'
    | 'status'
    | 'agent-start'
    | 'agent-handoff'
  /** Sanitized tool name (first token, basename only, ≤64 chars). */
  tool: string | null
  /** `sha256(callId)` first 12 hex chars; matches `AuditEvent.callIdHash`. */
  callIdHash: string | null
  /** Raw tool-call state (`running` / `completed` / `failed`). */
  state: string | null
  durationMs: number | null
  /** Redacted file basename for read/write/diff events. */
  basename: string | null
  /** First command token only (never arguments or full command line). */
  command: string | null
  /** Question/approval shape only: counts and resolution state, never text. */
  question: {
    questionCount: number
    optionCount: number
    resolved: boolean
    state: string | null
  } | null
  /** Diff shape only: a redacted basename and file count, never the patch. */
  diff: { basename: string | null; fileCount: number } | null
  /** Compaction token counts and the presentation label. */
  compaction: { tokensBefore: number | null; tokensAfter: number | null; presentation: string | null } | null
  /** Agent-start / handoff metadata: agent name and hashed ids only. */
  agent: {
    event: 'agent-start' | 'agent-handoff'
    agent: string | null
    dispatchIdHash: string | null
    workerSessionIdHash: string | null
    launchIdHash: string | null
  } | null
  /** Subagent grouping metadata, hashed so internal keys cannot leak ids. */
  subagent: {
    row: boolean
    groupKeyHash: string | null
    producerAgentIdHash: string | null
    parentRefHash: string | null
  } | null
  /** Hashed `turn_id`, for grouping without exposing the provider turn id. */
  turnIdHash: string | null
}

export type JournalSession = {
  sessionId: string
  /** Oldest first, at most `limit` events. */
  events: JournalEvent[]
  /** Rows of the queried kinds for this session before the cap. */
  total: number
  limit: number
  truncated: boolean
}

/** Schema probe result; always returned, even when the read fails. */
export type JournalSchema = {
  ok: boolean
  checkedAt: number
  /** `PRAGMA user_version` of the Orca database. */
  schemaVersion: number | null
  /** Required tables/columns that are absent or unreadable. */
  missing: string[]
  /** Non-fatal observations, e.g. `observedAt` lives in `payload_json`. */
  notes: string[]
}

export type JournalResponse = {
  available: boolean
  /** `disabled` | `database-not-found` | `sqlite-unavailable` | `schema-mismatch` | … */
  reason?: string
  dbPath: string
  generatedAt: number
  schema: JournalSchema
  sessions: JournalSession[]
  coverage: {
    /** Session ids the panel asked for. */
    requested: number
    /** Session ids actually queried (after dedupe and caps). */
    queried: number
    /** Session ids dropped by the session cap. */
    capped: number
    maxSessions: number
    maxEventsPerSession: number
    eventLimit: number
    /** Response-wide event budget, so 8 sessions cannot approach 1 MiB. */
    eventBudget: number
    /** True when the response-wide budget cut a session's page. */
    budgetCapped: boolean
    totalEvents: number
    truncatedSessions: number
    /** Events whose `payload_json` was not valid JSON and were skipped. */
    skippedEvents: number
    cache: { hits: number; misses: number; ttlMs: number }
    notes: string[]
  }
}

export type GuardHookStat = {
  event: string
  handled: number
  errors: number
  lastAt: number | null
}

/** What the guard currently does, for the panel's settings/guard tab. */
export type GuardStatus = {
  settings: GuardSettings
  audit: {
    path: string
    bytes: number
    rotatedBytes: number
    dropped: number
    queued: number
    writeError: string | null
    lastWrittenAt: number | null
  }
  phases: { terminals: number; events: number }
  hooks: GuardHookStat[]
  /** Hard limits, stated so the UI can avoid implying coverage it lacks. */
  coverage: {
    /** Agents whose `agent.tool.before` result Orca honours. */
    denyAgents: string[]
    /** Other agents' tool hooks only report; results are ignored. */
    observeOnlyAgents: true
    /** Agents on SSH/WSL hosts are not hooked by Orca yet. */
    sshWslHooked: false
    /** A person typing in a terminal, or submitting a prompt by hand, is not hooked. */
    manualInputHooked: false
    /** Orca's native approval buttons cannot be pressed or auto-allowed. */
    nativeApprovals: false
    /** No workspace root API, so path fencing is not implemented. */
    pathFencing: false
    /** Tool input and prompt text are never rewritten. */
    inputRewrite: false
    /** The manifest never declares `onError: "deny"`. */
    onErrorDeny: false
  }
}

export {}

declare module 'orca' {
  interface PluginRequests {
    /** Read the local Orca session database and return a filtered, aggregated snapshot. */
    'dashboard.snapshot': { input?: SnapshotFilters; output: DashboardSnapshot }
    /**
     * The agent session in Orca's focused tab, read from the injector's
     * read-only `ui-focus.json` bridge. Never inferred from request activity.
     */
    'dashboard.focus': { output: ActiveChatFocus }
    /**
     * A bounded request-turn view for one real session. Used by the Guard
     * center when the journal ledger is off and no hook event links to the
     * session; it does not build global report distributions.
     */
    'dashboard.session': {
      input: { sessionId: string; limit?: number }
      output: SessionRequestView
    }
    /** Lightweight totals for the status bar; skips request rows and distributions. */
    'dashboard.totals': { output: StatusTotals }
    /**
     * A one-line summary for the command palette and status bar. `language`
     * lets a panel pass the host locale it resolved from `orca.env.locale`;
     * without it the worker follows the plugin `language` setting, where
     * `auto` falls back to Chinese because workers have no host-locale API.
     */
    'dashboard.summary': { input?: { language?: string }; output: string }
    /** Read the UI tweak configuration and the injector's last status. */
    'ui.get': { output: UiState }
    /** Read only the injector's status for prompt panel refresh. */
    'ui.status.get': { output: UiStatus }
    /** Merge a UI tweak configuration and tell open panels. */
    'ui.set': { input: UiPatch; output: UiState }
    /** Toggle compact mode from the status bar. */
    'ui.toggleCompact': { output: UiState }
    /** Read the tail of the plugin's audit log, newest first. */
    'audit.list': { input?: AuditQuery; output: AuditPage }
    /** Delete `audit.jsonl` and `audit.1.jsonl`. */
    'audit.clear': { output: AuditClearResult }
    /** In-memory phase timeline inferred from hooks and `agent.status.changed`. */
    'phases.snapshot': { output: PhasesSnapshot }
    /** Effective guard settings, audit file status, hook coverage and limits. */
    'guard.status': { output: GuardStatus }
    /**
     * Experimental, read-only session ledger from Orca's internal
     * `journal_items` table (requires the `journalLedger` setting). Queries
     * only the given sessions, caps events, and returns no payload text.
     */
    'guard.journal': { input?: { sessionIds?: string[] }; output: JournalResponse }
  }
  interface PluginPanelEvents {
    'ui.changed': UiState
    /** The injector's status file changed; lighter than a full `ui.changed`. */
    'ui.status': UiStatus
  }
}
