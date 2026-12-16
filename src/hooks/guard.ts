// Pure guard rules. No I/O and no rewriting: a rule either matches or not, and
// only `guardMode: "enforce"` (plus Claude Code) turns a match into a deny.
// `input` / prompt text are never modified — see the H1 notes for why.
import type { PluginHooks } from 'orca/worker'
import type { GuardSettings } from '../protocol'
import { basename, toolSummary } from './redact'

type ToolBeforeEvent = PluginHooks['agent.tool.before']['event']
type TerminalSendEvent = PluginHooks['terminal.send']['event']

export type ToolVerdict = {
  rule: string | null
  hit: boolean
  /** Present only when the guard is allowed to stop the call. */
  deny: string | null
  enforced: boolean
  summary: string | null
  summaryTruncated: boolean
}

export type TerminalVerdict = {
  rule: string | null
  hit: boolean
  deny: string | null
  enforced: boolean
}

/**
 * Tools whose input carries a shell command. Matched case-insensitively; the
 * list covers the common Claude Code and other-agent spellings.
 */
const SHELL_TOOLS = new Set([
  'bash',
  'shell',
  'sh',
  'zsh',
  'powershell',
  'pwsh',
  'cmd',
  'terminal',
  'run_command',
  'run_shell_command',
  'run_terminal_cmd',
  'execute_command',
  'exec_command',
  'shell_command'
])

/** Tools whose input names a file being read. */
const READ_TOOLS = new Set([
  'read',
  'read_file',
  'readfile',
  'view',
  'cat',
  'head',
  'tail',
  'less',
  'more',
  'get-content',
  'type',
  'read_text_file'
])

const R1_REASON =
  'FX for Orca 守卫 R1：已拦截灾难性删除/格式化命令。请改用更窄的目标路径，或先在终端确认。'
const R3_REASON =
  'FX for Orca 守卫 R3：已拦截发往终端的灾难性命令。请在终端里手动执行，或拆分为更窄的命令。'

function recordOf(input: unknown): Record<string, unknown> | null {
  return input && typeof input === 'object' && !Array.isArray(input)
    ? (input as Record<string, unknown>)
    : null
}

function commandOf(input: unknown): string | null {
  const record = recordOf(input)
  if (!record) return typeof input === 'string' ? input : null
  for (const key of ['command', 'cmd', 'script', 'commandLine', 'command_line']) {
    const value = record[key]
    if (typeof value === 'string' && value.trim()) return value
  }
  return null
}

function pathOf(input: unknown): string | null {
  const record = recordOf(input)
  if (!record) return null
  for (const key of ['file_path', 'filePath', 'path', 'notebook_path']) {
    const value = record[key]
    if (typeof value === 'string' && value.trim()) return value
  }
  return null
}

function normalize(command: string): string {
  return command.replace(/\s+/g, ' ').trim().toLowerCase()
}

/** Semicolons, newlines, pipes and `&&`/`||` each start a new command. */
function splitSegments(command: string): string[] {
  return command
    .split(/\r?\n|;|&&|\|\||\|/)
    .map((segment) => segment.trim())
    .filter(Boolean)
}

/** Drops `sudo`, `env`, leading `&` and `FOO=bar` assignments. */
function stripPrefix(segment: string): string {
  let current = segment.trim()
  for (let i = 0; i < 8; i += 1) {
    const next = current
      .replace(/^(?:sudo|doas|command|builtin|exec)\s+/i, '')
      .replace(/^&\s*/, '')
      .replace(/^[a-z_][a-z0-9_]*=(?:"[^"]*"|'[^']*'|\S+)\s+/i, '')
    if (next === current) return current
    current = next.trim()
  }
  return current
}

const WRAPPERS = [
  /^(?:ba|z|k|da)?sh\s+-[a-z]*c[a-z]*\s+(.+)$/i,
  /^cmd(?:\.exe)?\s+\/c\s+(.+)$/i,
  /^(?:powershell|pwsh)(?:\.exe)?\s+(?:-command|-c)\s+(.+)$/i
]

function unwrap(segment: string, depth = 0): string[] {
  if (depth >= 2) return [segment]
  for (const wrapper of WRAPPERS) {
    const inner = wrapper.exec(segment)?.[1]
    if (inner) {
      const cleaned = inner.trim().replace(/^(['"])([\s\S]*)\1$/, '$2')
      return [segment, ...splitSegments(cleaned).flatMap((part) => unwrap(part, depth + 1))]
    }
  }
  return [segment]
}

const ROOT_TARGETS = new Set([
  '/',
  '/*',
  '~',
  '~/',
  '~/*',
  '$home',
  '${home}',
  '$home/',
  '$home/*',
  '${home}/*',
  '%userprofile%',
  '$env:userprofile',
  '%systemdrive%',
  '$env:systemdrive'
])

function isRootTarget(target: string): boolean {
  const cleaned = target.replace(/^['"]|['"]$/g, '').trim().toLowerCase()
  if (ROOT_TARGETS.has(cleaned)) return true
  // A whole drive: C:, C:\, C:/* — but not C:\Users\me.
  return /^[a-z]:(?:[\\/](?:\*)?)?$/.test(cleaned)
}

function isRmRecursiveForce(tokens: string[]): boolean {
  const flags = tokens.filter((token) => token.startsWith('-'))
  const short = flags.filter((flag) => !flag.startsWith('--'))
  const long = flags.filter((flag) => flag.startsWith('--'))
  const recursive = short.some((flag) => /r/.test(flag.slice(1))) || long.includes('--recursive')
  const force = short.some((flag) => /f/.test(flag.slice(1))) || long.includes('--force')
  return recursive && force
}

function catastrophicSegment(segment: string): string | null {
  const command = normalize(stripPrefix(segment))
  if (!command) return null

  // Fork bomb: :(){ :|:& };:
  if (command.replace(/ /g, '').includes(':(){:|:&};:')) return 'fork-bomb'

  const tokens = command.split(' ')
  if (tokens[0] === 'rm') {
    const targets = tokens.slice(1).filter((token) => !token.startsWith('-'))
    const target = targets.at(-1)
    if (target && isRootTarget(target) && isRmRecursiveForce(tokens.slice(1))) return 'rm-root'
  }

  if (/^mkfs(\.[a-z0-9]+)?\b/.test(command)) return 'mkfs'

  if (/^dd\b/.test(command)) {
    const writesZero = /\bif=\/dev\/(?:zero|urandom|random)\b/.test(command)
    const writesDisk = /\bof=\/dev\/(?:sd|hd|vd|nvme|disk|mapper)\w*/.test(command)
    if (writesZero && writesDisk) return 'dd-disk'
  }

  if (/^format(?:\.com)?\s+[a-z]:/.test(command)) return 'format-drive'

  if (/^remove-item\b/.test(command)) {
    const recursive = /(?:^|\s)-(?:r|recurse|recursive)\b/.test(command)
    const force = /(?:^|\s)-(?:f|force)\b/.test(command)
    const targets = command.split(' ').filter((token) => !token.startsWith('-'))
    const target = targets.at(-1)
    if (recursive && force && target && isRootTarget(target)) return 'remove-item-root'
  }

  if (/^(?:del|erase|rd|rmdir)\b/.test(command)) {
    const silent = /\/s\b/.test(command)
    const quiet = /\/q\b/.test(command)
    const targets = command.split(' ').filter((token) => !token.startsWith('/'))
    const target = targets.at(-1)
    if (silent && quiet && target && isRootTarget(target)) return 'del-root'
  }

  return null
}

/**
 * The first catastrophic pattern id in a command, or null. Commands are split
 * into segments so `cd /tmp && rm -rf /` still matches, and `sh -c "…"` /
 * `cmd /c …` wrappers are unwrapped one level.
 */
export function catastrophicPattern(command: string): string | null {
  // Checked before splitting: `:(){ :|:& };:` is itself made of `;` and `|`.
  if (normalize(command).replace(/ /g, '').includes(':(){:|:&};:')) return 'fork-bomb'
  for (const segment of splitSegments(command)) {
    for (const candidate of unwrap(stripPrefix(segment))) {
      const hit = catastrophicSegment(candidate)
      if (hit) return hit
    }
  }
  return null
}

/** The R3 check only looks at the leading command, not prompt-like text. */
export function catastrophicTerminalPattern(text: string): string | null {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? ''
  if (normalize(firstLine).replace(/ /g, '').includes(':(){:|:&};:')) return 'fork-bomb'
  const [first] = splitSegments(firstLine)
  if (!first) return null
  for (const candidate of unwrap(stripPrefix(first))) {
    const hit = catastrophicSegment(candidate)
    if (hit) return hit
  }
  return null
}

export function isClaudeCode(agent: string | null | undefined): boolean {
  return typeof agent === 'string' && /^claude(?:-|$)/i.test(agent.trim())
}

/**
 * Reads of common credential files. Deliberately broad: R2 only ever *records*
 * a hit in v1, because legitimate work reads `.env` often.
 */
export function isSecretPath(path: string): boolean {
  const base = basename(path).toLowerCase()
  if (base === '.env' || base.startsWith('.env.')) return true
  if (base === 'credentials.json') return true
  if (/^id_(?:rsa|dsa|ecdsa|ed25519)$/.test(base)) return true
  if (/\.(?:pem|key)$/.test(base)) return true
  return path.replace(/\\/g, '/').toLowerCase().includes('/.aws/credentials')
}

function toolSummaryFor(input: ToolBeforeEvent['input'], settings: GuardSettings) {
  return toolSummary(input, settings.auditDetail)
}

/**
 * Evaluates `agent.tool.before`. Enforce needs `guardMode: "enforce"` *and*
 * Claude Code: Orca ignores other agents' hook results, so a deny there would
 * only mislead the panel.
 */
export function evaluateTool(event: ToolBeforeEvent, settings: GuardSettings): ToolVerdict {
  const summary = toolSummaryFor(event.input, settings)
  const base: ToolVerdict = {
    rule: null,
    hit: false,
    deny: null,
    enforced: false,
    summary: summary.summary,
    summaryTruncated: summary.truncated
  }
  if (settings.guardMode === 'off') return base

  const tool = String(event.tool ?? '').toLowerCase()
  const command = commandOf(event.input)

  if (settings.guardShell && SHELL_TOOLS.has(tool) && command) {
    const pattern = catastrophicPattern(command)
    if (pattern) {
      const enforce = settings.guardMode === 'enforce' && isClaudeCode(event.agent)
      return {
        rule: 'R1',
        hit: true,
        deny: enforce ? R1_REASON : null,
        enforced: enforce,
        summary: summary.summary,
        summaryTruncated: summary.truncated
      }
    }
  }

  if (settings.guardSecrets && READ_TOOLS.has(tool)) {
    const path = pathOf(event.input)
    if (path && isSecretPath(path)) {
      // Audit-only in v1: `.env` is read for ordinary work, so a deny would
      // need weeks of hit data first (see H2 in the port plan).
      return {
        rule: 'R2',
        hit: true,
        deny: null,
        enforced: false,
        summary: settings.auditDetail === 'summary' ? basename(path) : summary.summary,
        summaryTruncated: false
      }
    }
  }

  return base
}

/**
 * Evaluates `terminal.send`. Off unless `terminalGuard` is on; orchestration
 * writes are never denied, so a mistake cannot stall the worker pool.
 */
export function evaluateTerminal(
  event: TerminalSendEvent,
  settings: GuardSettings
): TerminalVerdict {
  const base = { rule: null, hit: false, deny: null, enforced: false }
  if (!settings.terminalGuard || settings.guardMode === 'off') return base
  if (event.inputKind === 'orchestration') return base

  const pattern = catastrophicTerminalPattern(event.text)
  if (!pattern) return base
  const enforce = settings.guardMode === 'enforce'
  return {
    rule: 'R3',
    hit: true,
    deny: enforce ? R3_REASON : null,
    enforced: enforce
  }
}
