export const FOCUS_FILE_NAME: string
export const FOCUS_TTL_MS: number
export const FOCUS_SOURCE: 'active-tab'
export const ACTIVE_CHAT_PROBE: string

export type ActiveChatProbe = {
  sessionId?: string | null
  workspaceId?: string | null
  title?: string | null
  reason?: string | null
}

export type FocusRecord = {
  version: 1
  sessionId: string | null
  workspaceId: string | null
  title?: string
  at: number
  source: 'active-tab' | null
  reason: string
}

export type ActiveChatFocus = {
  available: boolean
  sessionId: string | null
  workspaceId: string | null
  title?: string
  at: number | null
  source: string | null
  reason: string
  generatedAt: number
}

export function normalizeProbeResult(value: ActiveChatProbe | null | undefined, now?: number): FocusRecord
export function focusKey(state: FocusRecord | ActiveChatProbe | null | undefined): string
export function writeActiveChatFocus(
  path: string,
  state: ActiveChatProbe | FocusRecord | null | undefined,
  now?: number
): FocusRecord
export function readActiveChatFocus(path: string, now?: number): ActiveChatFocus
