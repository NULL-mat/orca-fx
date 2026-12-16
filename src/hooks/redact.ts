// Privacy helpers for the audit log: everything written to `audit.jsonl` goes
// through here. Hook payloads can carry commands, prompts, file text and
// credentials, so the log keeps hashes, basenames and first lines only.
import type { JsonValue } from 'orca/worker'
import { createHash } from 'node:crypto'
import type { AuditDetail } from '../protocol'

/** Longest redacted summary the log stores. */
export const MAX_SUMMARY_CHARS = 160

type Redaction = { pattern: RegExp; replacement: (match: string) => string }

/**
 * Token shapes that must never reach disk. Kept deliberately close to the
 * upstream audit list; `***` keeps the line readable without the secret.
 */
const REDACTIONS: Redaction[] = [
  { pattern: /sk-[A-Za-z0-9_-]{16,}/g, replacement: () => '***' },
  { pattern: /ghp_[A-Za-z0-9]{20,}/g, replacement: () => '***' },
  { pattern: /github_pat_[A-Za-z0-9_]{20,}/g, replacement: () => '***' },
  { pattern: /AKIA[0-9A-Z]{16}/g, replacement: () => '***' },
  { pattern: /xox[baprs]-[A-Za-z0-9-]{10,}/g, replacement: () => '***' },
  { pattern: /Bearer\s+\S+/gi, replacement: () => 'Bearer ***' },
  {
    pattern:
      /-----BEGIN [A-Z ]+PRIVATE KEY-----[\s\S]+?END [A-Z ]+PRIVATE KEY-----/g,
    replacement: () => '***'
  },
  // `api_key=…`, `password: …`, `access-token = …`; keeps the key name so the
  // summary still says what kind of value it was.
  {
    pattern:
      /\b(api[_-]?key|access[_-]?token|auth[_-]?token|secret|password|passwd|pwd)\b(\s*[:=]\s*)["']?[^\s"']{6,}/gi,
    replacement: (match) => {
      const key = /^[^:=]*/.exec(match)?.[0]?.trim() ?? 'secret'
      return `${key}=***`
    }
  }
]

export function hashId(value: string, chars = 8): string {
  return hashText(value, chars)
}

export function hashText(value: string, chars = 12): string {
  const digest = createHash('sha256').update(value, 'utf8').digest('hex')
  return digest.slice(0, Math.max(1, Math.min(64, chars)))
}

/** Replaces known credential shapes with `***`. */
export function redactSecrets(text: string): string {
  let result = text
  for (const { pattern, replacement } of REDACTIONS) {
    result = result.replace(pattern, replacement)
  }
  return result
}

/** Drops control characters and newlines, collapses whitespace, then truncates. */
export function scrubText(
  text: string,
  maxLength = MAX_SUMMARY_CHARS
): { text: string; truncated: boolean } {
  const clean = text.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (clean.length <= maxLength) return { text: clean, truncated: false }
  return { text: clean.slice(0, maxLength), truncated: true }
}

/** Redact, scrub and truncate in one pass. */
export function safeSummary(
  text: string,
  maxLength = MAX_SUMMARY_CHARS
): { text: string; truncated: boolean } {
  return scrubText(redactSecrets(text), maxLength)
}

/** Last path segment only; an absolute path never reaches the log. */
export function basename(path: string): string {
  const parts = path.split(/[\\/]+/).filter(Boolean)
  return parts.at(-1) ?? path
}

/** The program name of a shell command, arguments dropped. */
export function commandName(command: string): string {
  const firstLine = command.split(/\r?\n/, 1)[0]?.trim() ?? ''
  if (!firstLine) return ''
  // Windows command lines are often quoted: `"C:\…\claude.cmd" --flag`.
  const quoted = /^"([^"]+)"/.exec(firstLine)?.[1]
  const token = quoted ?? firstLine.split(/\s+/, 1)[0] ?? ''
  return basename(token.replace(/^['"]|['"]$/g, ''))
}

const SAFE_URL = /^([a-z][a-z0-9+.-]*:\/\/[^/?#]+)/i

/** URLs keep scheme and host; path and query can carry tokens. */
function safeUrl(value: string): string {
  const trimmed = value.trim()
  const origin = SAFE_URL.exec(trimmed)?.[1]
  return origin ? `${origin}/…` : basename(trimmed)
}

function asRecord(input: JsonValue): Record<string, JsonValue> | null {
  return input && typeof input === 'object' && !Array.isArray(input)
    ? (input as Record<string, JsonValue>)
    : null
}

/** Keys whose values are worth a redacted summary; everything else is counted. */
const SUMMARY_KEYS = [
  'command',
  'cmd',
  'script',
  'file_path',
  'filePath',
  'path',
  'notebook_path',
  'pattern',
  'query',
  'url',
  'description'
]

/**
 * A one-line, redacted description of a tool call. `meta` returns null (tool
 * name and hashes only). File contents, edit text, prompts and env values are
 * never read, even when present in `input`.
 */
export function toolSummary(
  input: JsonValue | undefined,
  detail: AuditDetail
): { summary: string | null; truncated: boolean } {
  if (detail !== 'summary' || input === undefined || input === null) {
    return { summary: null, truncated: false }
  }

  if (typeof input === 'string') {
    const scrubbed = safeSummary(input)
    return { summary: scrubbed.text, truncated: scrubbed.truncated }
  }

  const record = asRecord(input)
  if (!record) {
    if (Array.isArray(input)) return { summary: `[${input.length} items]`, truncated: false }
    return { summary: String(input), truncated: false }
  }

  const keys = Object.keys(record)
  for (const key of SUMMARY_KEYS) {
    const value = record[key]
    if (typeof value !== 'string' || !value.trim()) continue
    if (key === 'file_path' || key === 'filePath' || key === 'path' || key === 'notebook_path') {
      const scrubbed = safeSummary(basename(value))
      return { summary: scrubbed.text, truncated: scrubbed.truncated }
    }
    if (key === 'url') {
      const scrubbed = safeSummary(safeUrl(value))
      return { summary: scrubbed.text, truncated: scrubbed.truncated }
    }
    // Command-like values: first line only.
    const firstLine = value.split(/\r?\n/, 1)[0] ?? value
    const scrubbed = safeSummary(firstLine)
    return { summary: scrubbed.text, truncated: scrubbed.truncated }
  }

  return { summary: `keys: ${keys.slice(0, 12).join(', ')}`, truncated: keys.length > 12 }
}

/**
 * A prompt is never stored: only its length and a short hash, so before/after
 * correlation stays possible without keeping conversation text.
 */
export function promptSummary(prompt: string): { summary: string; bytes: number } {
  return {
    summary: `${prompt.length} chars · sha256:${hashText(prompt, 8)}`,
    bytes: Buffer.byteLength(prompt, 'utf8')
  }
}
