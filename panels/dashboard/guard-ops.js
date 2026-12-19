// Guard monitoring data layer: pure functions over real Orca payloads.
//
// Inputs (all optional, all defended against unknown shapes):
//   agents  `agents.list` result: `{ agents: [{ terminalId, title, agent, state,
//           stateStartedAt, sessionId?, task?, workspaceId?, workspaceName? }] }`
//           or the array itself. `agents.list` is scoped to one workspace, so a
//           caller may attach `workspaceId` / `workspaceName` to each row.
//   phases  `phases.snapshot`: `{ generatedAt, terminals: [{ terminal,
//           workspaceId, agent, current, since, events[] }] }` (or the array).
//   audit   `audit.list` page: `{ events, limit, dropped, ... }` (or the array).
//   guard   `guard.status`: `{ settings, audit, phases, hooks, coverage }`.
//   journal `guard.journal`: `{ available, sessions: [{ sessionId, events[] }],
//           coverage }`. Journal events carry a real session id; audit events
//           with the same 12-hex `callIdHash` join the journal tool call.
//   now     epoch milliseconds, used only for the working-session elapsed time.
//
// No audit/phase payload carries a real session id. `agents.list` has `sessionId`
// and `terminalId`; audit/phase events carry `terminal` = sha256(terminalId)
// sliced to 8 hex chars (see `src/hooks/redact.ts`). This module links those
// events by re-hashing `terminalId`, then by agent + workspace, and otherwise
// reports `unmapped` instead of inventing an id. When the journal ledger is on,
// journal events map exactly and audit tool events inherit that session id by
// `callIdHash`; `coverage` states both paths.
//
// Classic browser script: no DOM, network, timers, `node:crypto` or `Date.now`.
;(function (global) {
  'use strict'

  /** The phase tracker records the tool hook at the same instant as the audit
   *  sink; the two clocks are the same `Date.now()`. A small window tolerates
   *  the worker and panel being reloaded between the two writes. */
  var DEDUPE_WINDOW_MS = 2000

  /** R1 (catastrophic shell), R2 (secret reads) and R3 (terminal writes) are
   *  guard rules. R4/R5/R6 are audit categories on prompt/launch/save and are
   *  not counted as risk. */
  var RISK_RULE_IDS = { R1: true, R2: true, R3: true }

  var STATES = { working: true, blocked: true, waiting: true, done: true }
  var DECISIONS = { allow: true, deny: true, observe: true, error: true }
  var PHASES = {
    prompt: true,
    working: true,
    tool: true,
    blocked: true,
    waiting: true,
    done: true,
    'guard-deny': true
  }

  var READ_TOOLS =
    /^(read|read_file|readfile|view|cat|head|tail|less|more|get-content|type|read_text_file)$/i
  var WRITE_TOOLS =
    /^(write|write_file|writefile|edit|multiedit|multi_edit|notebookedit|notebook_edit|apply_patch|applypatch|str_replace_editor|create|create_file|delete|delete_file|remove|remove_file|move|rename)$/i
  var SEARCH_TOOLS =
    /^(grep|rg|glob|find|search|search_files|codebase_search|list_dir|ls|dir|tree|file_search)$/i
  var TERMINAL_TOOLS =
    /^(bash|shell|sh|zsh|powershell|pwsh|cmd|terminal|run_command|run_shell_command|run_terminal_cmd|execute_command|exec_command|shell_command)$/i
  var SUBAGENT_TOOLS = /^(task|subagent|agent|dispatch_agent|delegate)$/i

  // ---------------------------------------------------------------------------
  // Small, shape-safe helpers.
  // ---------------------------------------------------------------------------

  function asRecord(value) {
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null
  }

  function asArray(value) {
    return Array.isArray(value) ? value : []
  }

  /** A non-empty string, or null. Whitespace-only strings are null. */
  function text(value) {
    return typeof value === 'string' && value.trim() ? value : null
  }

  /** A finite number, or null. Numeric strings are accepted defensively. */
  function finite(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null
    if (typeof value === 'string' && value.trim()) {
      var number = Number(value)
      return Number.isFinite(number) ? number : null
    }
    return null
  }

  function nonNegative(value) {
    var number = finite(value)
    return number !== null && number >= 0 ? number : null
  }

  function firstText() {
    for (var index = 0; index < arguments.length; index += 1) {
      var value = text(arguments[index])
      if (value !== null) return value
    }
    return null
  }

  function unique(values) {
    var seen = Object.create(null)
    var result = []
    for (var index = 0; index < values.length; index += 1) {
      var value = values[index]
      if (!value || seen[value]) continue
      seen[value] = true
      result.push(value)
    }
    return result
  }

  function mostCommon(values) {
    var counts = new Map()
    var best = null
    var bestCount = 0
    for (var index = 0; index < values.length; index += 1) {
      var value = values[index]
      var count = (counts.get(value) || 0) + 1
      counts.set(value, count)
      if (count > bestCount) {
        best = value
        bestCount = count
      }
    }
    return best
  }

  function taskTitle(value) {
    if (typeof value === 'string') return text(value)
    var record = asRecord(value)
    return record ? text(record.title) : null
  }

  function basename(path) {
    var parts = String(path).split(/[\\/]+/).filter(Boolean)
    return parts.length ? parts[parts.length - 1] : String(path)
  }

  /** First token of a tool string, so `Edit C:\…` compares as `Edit`. */
  function toolKey(value) {
    if (!value) return null
    var first = String(value).trim().split(/\s+/, 1)[0] || ''
    return basename(first).toLowerCase()
  }

  /**
   * True when a redacted audit summary names a file rather than a command line.
   * Audit summaries are basenames for file tools (see `toolSummary`), so a
   * value with whitespace is a command and never becomes a file node.
   */
  function looksLikePath(value) {
    if (!value || value.length > 200) return false
    if (/\s/.test(value)) return false
    return value.indexOf('/') !== -1 || value.indexOf('\\') !== -1 || value.indexOf('.') !== -1
  }

  function isRisk(event) {
    var rule = event && event.rule
    if (!rule) return false
    return RISK_RULE_IDS[String(rule).toUpperCase()] === true
  }

  function isDenied(event) {
    if (!event) return false
    return event.decision === 'deny' || event.phase === 'guard-deny'
  }

  function isToolInvocation(event) {
    if (!event) return false
    if (event.source === 'journal') return event.journalKind === 'tool-call'
    if (event.source === 'phase') return event.phase === 'tool'
    return event.auditKind === 'tool.before' || event.auditKind === 'tool.after'
  }

  function toolCategory(tool) {
    if (!tool) return 'other'
    if (READ_TOOLS.test(tool)) return 'read'
    if (WRITE_TOOLS.test(tool)) return 'write'
    if (SEARCH_TOOLS.test(tool)) return 'search'
    if (TERMINAL_TOOLS.test(tool)) return 'terminal'
    if (SUBAGENT_TOOLS.test(tool)) return 'subagent'
    return 'other'
  }

  /**
   * Node type for a tool event. File and subagent nodes are emitted only when
   * the payload actually names one; otherwise the event stays a `tool` with the
   * category in `meta.category`.
   */
  function toolNodeKind(category, hasFile, hasSubagent) {
    if (hasSubagent) return 'subagent'
    if (category === 'read' && hasFile) return 'file-read'
    if (category === 'write' && hasFile) return 'file-write'
    if (category === 'search') return 'search'
    if (category === 'terminal') return 'terminal'
    return 'tool'
  }

  // ---------------------------------------------------------------------------
  // SHA-256, so a raw `terminalId` from `agents.list` can be compared with the
  // `terminal` hash in audit/phase events. Matches `hashId` in
  // `src/hooks/redact.ts`: sha256(utf8(value)).slice(0, 8).
  // ---------------------------------------------------------------------------

  var SHA256_K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4,
    0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe,
    0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f,
    0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
    0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc,
    0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
    0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116,
    0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
    0xc67178f2
  ]

  function utf8Bytes(value) {
    var input = String(value)
    var bytes = []
    for (var index = 0; index < input.length; index += 1) {
      var code = input.charCodeAt(index)
      if (code >= 0xd800 && code <= 0xdbff) {
        var next = index + 1 < input.length ? input.charCodeAt(index + 1) : 0
        if (next >= 0xdc00 && next <= 0xdfff) {
          code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00)
          index += 1
        } else {
          code = 0xfffd
        }
      } else if (code >= 0xdc00 && code <= 0xdfff) {
        code = 0xfffd
      }
      if (code < 0x80) {
        bytes.push(code)
      } else if (code < 0x800) {
        bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f))
      } else if (code < 0x10000) {
        bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f))
      } else {
        bytes.push(
          0xf0 | (code >> 18),
          0x80 | ((code >> 12) & 0x3f),
          0x80 | ((code >> 6) & 0x3f),
          0x80 | (code & 0x3f)
        )
      }
    }
    return bytes
  }

  function rotateRight(value, bits) {
    return (value >>> bits) | (value << (32 - bits))
  }

  function sha256Hex(bytes) {
    var hash = [
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab,
      0x5be0cd19
    ]
    var bitLength = bytes.length * 8
    var padded = bytes.slice()
    padded.push(0x80)
    while (padded.length % 64 !== 56) padded.push(0)
    var high = Math.floor(bitLength / 0x100000000)
    var low = bitLength >>> 0
    padded.push(
      (high >>> 24) & 0xff,
      (high >>> 16) & 0xff,
      (high >>> 8) & 0xff,
      high & 0xff,
      (low >>> 24) & 0xff,
      (low >>> 16) & 0xff,
      (low >>> 8) & 0xff,
      low & 0xff
    )

    var words = new Array(64)
    for (var offset = 0; offset < padded.length; offset += 64) {
      for (var index = 0; index < 16; index += 1) {
        var at = offset + index * 4
        words[index] =
          (padded[at] << 24) |
          (padded[at + 1] << 16) |
          (padded[at + 2] << 8) |
          padded[at + 3]
      }
      for (var word = 16; word < 64; word += 1) {
        var s0 =
          rotateRight(words[word - 15], 7) ^
          rotateRight(words[word - 15], 18) ^
          (words[word - 15] >>> 3)
        var s1 =
          rotateRight(words[word - 2], 17) ^
          rotateRight(words[word - 2], 19) ^
          (words[word - 2] >>> 10)
        words[word] = (words[word - 16] + s0 + words[word - 7] + s1) | 0
      }

      var a = hash[0]
      var b = hash[1]
      var c = hash[2]
      var d = hash[3]
      var e = hash[4]
      var f = hash[5]
      var g = hash[6]
      var h = hash[7]

      for (var round = 0; round < 64; round += 1) {
        var sum1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25)
        var choice = (e & f) ^ (~e & g)
        var temp1 = (h + sum1 + choice + SHA256_K[round] + words[round]) | 0
        var sum0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22)
        var majority = (a & b) ^ (a & c) ^ (b & c)
        var temp2 = (sum0 + majority) | 0
        h = g
        g = f
        f = e
        e = (d + temp1) | 0
        d = c
        c = b
        b = a
        a = (temp1 + temp2) | 0
      }

      hash[0] = (hash[0] + a) | 0
      hash[1] = (hash[1] + b) | 0
      hash[2] = (hash[2] + c) | 0
      hash[3] = (hash[3] + d) | 0
      hash[4] = (hash[4] + e) | 0
      hash[5] = (hash[5] + f) | 0
      hash[6] = (hash[6] + g) | 0
      hash[7] = (hash[7] + h) | 0
    }

    var hex = ''
    for (var part = 0; part < hash.length; part += 1) {
      hex += ('00000000' + (hash[part] >>> 0).toString(16)).slice(-8)
    }
    return hex
  }

  function hashTerminal(value) {
    return sha256Hex(utf8Bytes(value)).slice(0, 8)
  }

  // ---------------------------------------------------------------------------
  // Input normalization.
  // ---------------------------------------------------------------------------

  function normalizeAgents(input) {
    if (Array.isArray(input)) return input.filter(asRecord)
    var record = asRecord(input)
    if (!record) return []
    return asArray(record.agents).filter(asRecord)
  }

  function normalizePhases(input) {
    if (Array.isArray(input)) return input.filter(asRecord)
    var record = asRecord(input)
    if (!record) return []
    return asArray(record.terminals).filter(asRecord)
  }

  function normalizeAudit(input) {
    if (Array.isArray(input)) return { events: input.filter(asRecord), page: null }
    var record = asRecord(input)
    if (!record) return { events: [], page: null }
    return { events: asArray(record.events).filter(asRecord), page: record }
  }

  function normalizeJournal(input) {
    var record = asRecord(input)
    if (!record) {
      return { provided: false, available: false, reason: 'not-provided', sessions: [], coverage: null }
    }
    return {
      provided: true,
      available: record.available === true,
      reason: text(record.reason),
      sessions: asArray(record.sessions).filter(asRecord),
      coverage: asRecord(record.coverage)
    }
  }

  /** The injector's explicit focused session; never an activity guess. */
  function normalizeFocus(input) {
    var record = asRecord(input)
    if (!record || record.available !== true) return null
    var sessionId = text(record.sessionId)
    if (!sessionId) return null
    return {
      sessionId: sessionId,
      workspaceId: text(record.workspaceId),
      title: text(record.title),
      at: finite(record.at)
    }
  }

  /**
   * Bounded journal query ids. The focused chat is the real foreground
   * session and may be missing from `agents.list`, so it comes first; an
   * unavailable or malformed focus is ignored rather than replacing agents.
   * Agent ids follow, duplicates collapse, and the request keeps its existing
   * eight-session cap.
   */
  function journalSessionIds(agents, focus, limit, inspectedId) {
    var cap = finite(limit)
    if (cap === null || cap < 1) cap = 8
    var ids = []
    var seen = new Set()
    function add(value) {
      if (typeof value !== 'string') return
      var id = value.trim()
      if (!id || seen.has(id)) return
      seen.add(id)
      ids.push(id)
    }
    var focused = asRecord(focus)
    if (focused && focused.available === true) add(focused.sessionId)
    add(inspectedId)
    var list = normalizeAgents(agents)
    for (var index = 0; index < list.length; index += 1) {
      add(list[index].sessionId)
    }
    return ids.slice(0, cap)
  }

  /**
   * A bounded request-turn view for one session. Request rows are real usage
   * records, not tool calls; they are only used when no exact linked event
   * exists for the session.
   */
  function normalizeSessionView(input) {
    var record = asRecord(input)
    if (!record) return null
    var sessionId = text(record.sessionId)
    if (!sessionId) return null
    var workspaces = []
    var rawWorkspaces = asArray(record.workspaces)
    for (var index = 0; index < rawWorkspaces.length; index += 1) {
      var entry = asRecord(rawWorkspaces[index])
      var id = entry ? text(entry.id) : null
      if (!id) continue
      workspaces.push({ id: id, name: text(entry.name) || id })
    }
    return {
      sessionId: sessionId,
      available: record.available === true,
      reason: text(record.reason),
      turns: nonNegative(record.turns) || 0,
      requests: asArray(record.requests).filter(asRecord).slice(0, 200),
      firstAt: finite(record.firstAt),
      lastAt: finite(record.lastAt),
      models: asArray(record.models).map(text).filter(Boolean),
      workspaces: workspaces,
      truncated: record.truncated === true,
      loadedTurns: nonNegative(record.loadedTurns),
      turnLimit: nonNegative(record.turnLimit)
    }
  }

  // ---------------------------------------------------------------------------
  // Journal events. The worker never sends payload text; only these safe
  // fields are copied into the model.
  // ---------------------------------------------------------------------------

  var JOURNAL_KINDS = {
    'tool-call': true,
    question: true,
    approval: true,
    diff: true,
    status: true,
    'agent-start': true,
    'agent-handoff': true
  }

  function journalStatus(raw, question) {
    if (raw.kind === 'tool-call') {
      if (raw.state === 'failed') return 'error'
      if (raw.state === 'running') return 'working'
      return 'ok'
    }
    if (raw.kind === 'question' || raw.kind === 'approval') {
      return question && question.resolved === true ? 'ok' : 'waiting'
    }
    return 'ok'
  }

  function journalLabel(raw, tool, basename) {
    if (raw.kind === 'tool-call') return tool || basename || 'tool'
    if (raw.kind === 'question') return 'question'
    if (raw.kind === 'approval') return 'approval'
    if (raw.kind === 'diff') return basename || 'diff'
    if (raw.kind === 'status') return 'compaction'
    var agent = raw.agent && text(raw.agent.agent)
    if (raw.kind === 'agent-start') return agent ? 'agent-start · ' + agent : 'agent-start'
    if (raw.kind === 'agent-handoff') return agent ? 'handoff · ' + agent : 'handoff'
    return text(raw.kind) || 'journal'
  }

  function journalDetail(raw, question, compaction, basename, command) {
    if (raw.kind === 'tool-call') return basename || command || null
    if (raw.kind === 'question' || raw.kind === 'approval') {
      if (!question) return null
      var state = question.resolved === true ? 'resolved' : 'pending'
      return String(question.optionCount || 0) + ' options · ' + state
    }
    if (raw.kind === 'diff') return basename || null
    if (raw.kind === 'status') {
      if (!compaction) return null
      var before = finite(compaction.tokensBefore)
      var after = finite(compaction.tokensAfter)
      if (before === null && after === null) return null
      return String(before === null ? '—' : before) + ' → ' + String(after === null ? '—' : after)
    }
    return null
  }

  function buildJournalEvents(journal) {
    var events = []
    for (var sessionIndex = 0; sessionIndex < journal.sessions.length; sessionIndex += 1) {
      var session = journal.sessions[sessionIndex]
      var realSessionId = text(session.sessionId)
      var rawEvents = asArray(session.events)
      for (var index = 0; index < rawEvents.length; index += 1) {
        var raw = asRecord(rawEvents[index])
        if (!raw || !realSessionId) continue
        var kind = JOURNAL_KINDS[raw.kind] === true ? raw.kind : 'other'
        var tool = text(raw.tool)
        var basename = text(raw.basename)
        var command = text(raw.command)
        var question = asRecord(raw.question)
        var diff = asRecord(raw.diff)
        var compaction = asRecord(raw.compaction)
        var subagent = asRecord(raw.subagent)
        var at = finite(raw.at)
        var category = toolCategory(tool)
        var hasFile = Boolean(basename || (diff && text(diff.basename)))
        var hasSubagent = Boolean(
          subagent && (subagent.groupKeyHash || subagent.row === true)
        )
        var eventKind =
          kind === 'diff'
            ? 'file-write'
            : kind === 'question' || kind === 'approval'
              ? kind
              : kind === 'tool-call'
                ? toolNodeKind(category, hasFile, hasSubagent)
                : 'session'
        var label = journalLabel(raw, tool, basename)
        var detail = journalDetail(raw, question, compaction, basename, command)
        events.push({
          id: text(raw.id) || 'journal:' + realSessionId + ':' + index,
          source: 'journal',
          journalKind: kind,
          auditKind: null,
          at: at,
          decision: null,
          tool: tool,
          rule: null,
          summary: null,
          filePath: null,
          basename: basename || (diff ? text(diff.basename) : null),
          subagent: subagent && subagent.groupKeyHash ? subagent.groupKeyHash : null,
          rawSessionId: realSessionId,
          sessionId: null,
          mapping: 'unmapped',
          agent: text(raw.agent && raw.agent.agent),
          workspaceId: null,
          workspaceName: null,
          terminal: null,
          durationMs: nonNegative(raw.durationMs),
          bytes: null,
          callIdHash: text(raw.callIdHash),
          phase: null,
          kind: eventKind,
          label: label,
          detail: detail,
          status: journalStatus(raw, question),
          count: 1,
          endedAt: at,
          meta: {
            source: 'journal',
            journalKind: kind,
            state: text(raw.state),
            command: command,
            basename: basename,
            question: question,
            diff: diff,
            compaction: compaction,
            agent: raw.agent || null,
            subagent: subagent || null,
            turnIdHash: text(raw.turnIdHash),
            category: category,
            exact: true
          }
        })
      }
    }
    return events
  }

  function classifyJournalEvent(event) {
    if (event.kind === 'file-write' && event.basename) event.meta.fileBasename = event.basename
    event.meta.source = 'journal'
    event.meta.exact = true
  }

  // ---------------------------------------------------------------------------
  // Sessions and their indexes.
  // ---------------------------------------------------------------------------

  function createSession(entry, index) {
    var realSessionId = text(entry.sessionId)
    var terminalId = text(entry.terminalId)
    var terminalHash = terminalId ? hashTerminal(terminalId) : null
    var id = realSessionId || (terminalHash ? 'terminal:' + terminalHash : 'agent:' + index)
    var session = {
      id: id,
      realSessionId: realSessionId,
      agent: text(entry.agent),
      title: text(entry.title),
      task: taskTitle(entry.task),
      state: STATES[entry.state] === true ? entry.state : null,
      stateStartedAt: finite(entry.stateStartedAt),
      workspaceId: text(entry.workspaceId),
      workspaceName: text(entry.workspaceName),
      terminal: terminalHash,
      currentPhase: null,
      lastEventAt: null,
      recentAction: null,
      eventCount: 0,
      toolCount: 0,
      deniedCount: 0,
      riskCount: 0,
      journalEventCount: 0,
      journalToolCount: 0,
      journalTotal: 0,
      journalTruncated: false,
      mapping: 'unmapped',
      meta: {
        inputIndex: index,
        realSessionId: realSessionId,
        terminalId: terminalId,
        terminalHash: terminalHash,
        idSource: realSessionId ? 'sessionId' : terminalHash ? 'terminalHash' : 'index',
        stateKnown: entry.state != null
      }
    }
    // Internal only: keeps the public session objects free of event arrays.
    Object.defineProperty(session, 'events', {
      value: [],
      enumerable: false,
      writable: true,
      configurable: true
    })
    return session
  }

  /**
   * The focused session may not appear in `agents.list` at all (structured
   * pane, background handoff, done chat). Add it as a real session root so the
   * Guard center can select and describe it; no agent, title or state is
   * invented.
   */
  function ensureKnownSession(sessions, evidence, view, source) {
    if (!evidence || !evidence.sessionId) return null
    var match = null
    for (var index = 0; index < sessions.length; index += 1) {
      var session = sessions[index]
      if (
        session.realSessionId === evidence.sessionId ||
        session.id === evidence.sessionId
      ) {
        match = session
        break
      }
    }
    if (!match) {
      var workspaceName = null
      if (view && view.sessionId === evidence.sessionId && view.workspaces.length) {
        workspaceName = view.workspaces[0].name
      }
      match = createSession(
        {
          sessionId: evidence.sessionId,
          terminalId: null,
          agent: evidence.agent,
          title: evidence.title,
          task: null,
          state: null,
          stateStartedAt: null,
          workspaceId: evidence.workspaceId,
          workspaceName: workspaceName
        },
        sessions.length
      )
      match.meta.source = source
      match.meta.idSource = source
      sessions.push(match)
    }
    if (!match.workspaceId && evidence.workspaceId) match.workspaceId = evidence.workspaceId
    return match
  }

  function requestEventStatus(row) {
    // Request records are usage records, not Guard decisions. A failed request
    // keeps its real `requestState` in meta but never becomes a Guard risk or
    // error signal.
    return text(row.state) === 'running' ? 'working' : 'ok'
  }

  /**
   * Turn a session's real request rows into clearly-labelled `request` nodes.
   * They carry real timestamps, model, token and duration metadata, but never
   * pretend to be tool calls or tool relationships.
   */
  function buildRequestEvents(view, session) {
    var events = []
    for (var index = 0; index < view.requests.length; index += 1) {
      var row = view.requests[index]
      var at = finite(row.completedAt)
      if (at === null) at = finite(row.startedAt)
      var model = text(row.model)
      var durationMs = finite(row.durationMs)
      var totalTokens = nonNegative(row.totalTokens)
      if (totalTokens === null) {
        totalTokens =
          (nonNegative(row.inputTokens) || 0) +
          (nonNegative(row.cacheReadTokens) || 0) +
          (nonNegative(row.cacheCreationTokens) || 0) +
          (nonNegative(row.outputTokens) || 0)
      }
      var id = text(row.id) || String(index)
      events.push({
        id: 'request:' + session.id + ':' + id,
        source: 'request',
        requestId: id,
        auditKind: null,
        at: at,
        decision: null,
        tool: null,
        rule: null,
        summary: null,
        filePath: null,
        basename: null,
        subagent: null,
        rawSessionId: session.realSessionId,
        sessionId: session.id,
        mapping: 'exact',
        agent: session.agent,
        workspaceId: text(row.workspaceId) || session.workspaceId,
        workspaceName: text(row.workspaceName) || session.workspaceName,
        terminal: session.terminal,
        durationMs: durationMs,
        bytes: null,
        callIdHash: null,
        phase: null,
        kind: 'request',
        label: 'request',
        detail: null,
        status: requestEventStatus(row),
        count: 1,
        endedAt: at,
        meta: {
          source: 'request',
          requestId: id,
          model: model,
          provider: text(row.provider),
          inputTokens: nonNegative(row.inputTokens),
          cacheReadTokens: nonNegative(row.cacheReadTokens),
          outputTokens: nonNegative(row.outputTokens),
          totalTokens: totalTokens,
          durationMs: durationMs,
          tps: finite(row.tps),
          requestState: text(row.state)
        }
      })
    }
    return events
  }

  /**
   * Attach a bounded request view to its session. Exact linked events always
   * win; request records are a fallback only when the session has none.
   */
  function attachSessionView(sessions, view, events) {
    if (!view) return events
    var session = null
    for (var index = 0; index < sessions.length; index += 1) {
      if (
        sessions[index].realSessionId === view.sessionId ||
        sessions[index].id === view.sessionId
      ) {
        session = sessions[index]
        break
      }
    }
    if (!session) return events

    session.requestTurns = view.turns
    session.requestFirstAt = view.firstAt
    session.requestLastAt = view.lastAt
    session.requestTruncated = view.truncated === true
    session.requestModels = view.models.slice()
    session.meta.requestView = true
    session.meta.requestTurns = view.turns
    session.meta.requestFirstAt = view.firstAt
    session.meta.requestLastAt = view.lastAt
    session.meta.requestTruncated = view.truncated === true
    if (view.available !== true) {
      session.requestUnavailable = view.reason || 'request-view-unavailable'
      session.meta.requestUnavailable = session.requestUnavailable
      return events
    }
    if (!session.workspaceId && view.workspaces.length) {
      session.workspaceId = view.workspaces[0].id
      session.workspaceName = view.workspaces[0].name
    }
    if (session.events.length > 0) {
      session.requestFallback = false
      return events
    }
    var requestEvents = buildRequestEvents(view, session)
    if (!requestEvents.length) {
      session.requestEmpty = true
      session.meta.requestEmpty = true
      return events
    }
    session.requestFallback = true
    session.meta.requestFallback = true
    for (var eventIndex = 0; eventIndex < requestEvents.length; eventIndex += 1) {
      session.events.push(requestEvents[eventIndex])
    }
    return events.concat(requestEvents).sort(compareAt)
  }

  function buildIndexes(sessions) {
    var byRealId = new Map()
    var byTerminal = new Map()
    for (var index = 0; index < sessions.length; index += 1) {
      var session = sessions[index]
      if (session.realSessionId) byRealId.set(session.realSessionId, session)
      if (session.terminal) {
        if (!byTerminal.has(session.terminal)) byTerminal.set(session.terminal, [])
        byTerminal.get(session.terminal).push(session)
      }
    }
    return { byRealId: byRealId, byTerminal: byTerminal }
  }

  function buildAgentWorkspaceIndex(sessions) {
    var index = new Map()
    for (var position = 0; position < sessions.length; position += 1) {
      var session = sessions[position]
      if (!session.agent || !session.workspaceId) continue
      var key = session.agent + '\u0000' + session.workspaceId
      if (!index.has(key)) index.set(key, [])
      index.get(key).push(session)
    }
    return index
  }

  // ---------------------------------------------------------------------------
  // Event normalization.
  // ---------------------------------------------------------------------------

  function buildAuditEvents(rawEvents) {
    var events = []
    for (var index = 0; index < rawEvents.length; index += 1) {
      var raw = rawEvents[index]
      var summary = text(raw.summary)
      var filePath = firstText(raw.path, raw.filePath, raw.file, raw.notebook_path)
      var subagent = firstText(raw.subagent, raw.subagentId, raw.subagentName)
      var basenameFromSummary = !filePath && summary && looksLikePath(summary) ? basename(summary) : null
      events.push({
        id: 'audit:' + index,
        source: 'audit',
        auditKind: text(raw.kind),
        at: finite(raw.at),
        decision: DECISIONS[raw.decision] === true ? raw.decision : null,
        tool: text(raw.tool),
        rule: text(raw.rule),
        summary: summary,
        filePath: filePath,
        basename: filePath ? basename(filePath) : basenameFromSummary,
        subagent: subagent,
        rawSessionId: text(raw.sessionId),
        sessionId: null,
        mapping: 'unmapped',
        agent: text(raw.agent),
        workspaceId: text(raw.ws),
        workspaceName: text(raw.workspaceName),
        terminal: text(raw.terminal),
        durationMs: nonNegative(raw.durMs),
        bytes: nonNegative(raw.bytes),
        callIdHash: text(raw.callIdHash),
        phase: null,
        kind: 'tool',
        label: '',
        detail: summary,
        status: 'ok',
        count: 1,
        endedAt: finite(raw.at),
        meta: {
          source: 'audit',
          auditKind: text(raw.kind),
          terminalHash: text(raw.terminal),
          callIdHash: text(raw.callIdHash),
          bytes: nonNegative(raw.bytes),
          dropped: nonNegative(raw.dropped),
          host: text(raw.host),
          summaryTruncated: raw.summaryTruncated === true,
          // Raw audit rows absorbed by this event (a paired `tool.after`).
          // The panel filters the audit table by these exact references.
          auditRefs: []
        }
      })
    }
    return events
  }

  function buildPhaseEvents(terminals) {
    var events = []
    for (var terminalIndex = 0; terminalIndex < terminals.length; terminalIndex += 1) {
      var terminal = terminals[terminalIndex]
      var terminalHash = text(terminal.terminal)
      var terminalWorkspace = text(terminal.workspaceId)
      var terminalAgent = text(terminal.agent)
      var rawEvents = asArray(terminal.events)
      for (var eventIndex = 0; eventIndex < rawEvents.length; eventIndex += 1) {
        var raw = asRecord(rawEvents[eventIndex])
        if (!raw) continue
        var phase = PHASES[raw.phase] === true ? raw.phase : null
        var detail = text(raw.detail)
        var at = finite(raw.at)
        var duration = nonNegative(raw.durationMs)
        var eventTerminal = text(raw.terminal) || terminalHash
        events.push({
          id: 'phase:' + (terminalHash || 'unknown') + ':' + terminalIndex + ':' + eventIndex,
          source: 'phase',
          auditKind: null,
          at: at,
          decision: null,
          tool: phase === 'tool' ? detail : null,
          rule: phase === 'guard-deny' ? detail : null,
          summary: detail,
          filePath: null,
          basename: null,
          subagent: null,
          rawSessionId: text(raw.sessionId),
          sessionId: null,
          mapping: 'unmapped',
          agent: text(raw.agent) || terminalAgent,
          workspaceId: text(raw.workspaceId) || terminalWorkspace,
          workspaceName: text(raw.workspaceName),
          terminal: eventTerminal,
          durationMs: duration,
          bytes: null,
          callIdHash: null,
          phase: phase,
          kind: 'session',
          label: phase || 'phase',
          detail: detail,
          status: 'ok',
          count: 1,
          endedAt: at,
          meta: {
            source: 'phase',
            phase: phase,
            terminalHash: eventTerminal,
            durationMs: duration
          }
        })
      }
    }
    return events
  }

  function classifyEvent(event) {
    if (event.source === 'journal') {
      classifyJournalEvent(event)
    } else if (event.source === 'phase') {
      classifyPhaseEvent(event)
    } else {
      classifyAuditEvent(event)
    }
    if (event.source === 'journal') {
      // Journal state (running/failed, pending question) is status; a joined
      // audit event can still raise it to denied/risk.
      if (event.decision === 'deny') event.status = 'denied'
      else if (event.decision === 'error') event.status = 'error'
      else if (isRisk(event)) event.status = 'risk'
      return event
    }
    event.status =
      event.decision === 'deny' || event.phase === 'guard-deny'
        ? 'denied'
        : event.decision === 'error'
          ? 'error'
          : isRisk(event)
            ? 'risk'
            : event.phase === 'blocked' || event.phase === 'waiting'
              ? 'waiting'
              : event.phase === 'done'
                ? 'done'
                : event.phase === 'working'
                  ? 'working'
                  : 'ok'
    return event
  }

  function classifyPhaseEvent(event) {
    var phase = event.phase
    if (phase === 'prompt') {
      event.kind = 'prompt'
      event.label = 'prompt'
      event.detail = event.summary
      return
    }
    if (phase === 'tool') {
      var category = toolCategory(event.tool)
      event.kind = toolNodeKind(category, false, false)
      event.label = event.tool || 'tool'
      event.detail = null
      event.meta = { ...event.meta, category: category }
      return
    }
    if (phase === 'guard-deny') {
      event.kind = 'rule'
      event.label = event.rule || 'guard-deny'
      event.detail = event.summary
      return
    }
    if (phase === 'working' || phase === 'blocked' || phase === 'waiting') {
      event.kind = 'session'
      event.label = phase
      event.detail = event.summary
      return
    }
    if (phase === 'done') {
      event.kind = 'result'
      event.label = 'done'
      event.detail = event.summary
      return
    }
    event.kind = 'session'
    event.label = phase || 'phase'
    event.detail = event.summary
  }

  function classifyAuditEvent(event) {
    var category = toolCategory(event.tool)
    var hasFile = Boolean(event.basename || event.filePath)
    var hasSubagent = Boolean(event.subagent)
    event.meta = { ...event.meta, category: category }
    switch (event.auditKind) {
      case 'tool.before':
        event.kind = toolNodeKind(category, hasFile, hasSubagent)
        event.label = event.tool || event.basename || event.subagent || 'tool'
        event.detail = event.filePath || event.basename || event.subagent || event.summary
        if (event.filePath) event.meta.fullPath = event.filePath
        if (event.basename && !event.filePath) event.meta.fileBasename = event.basename
        if (event.subagent) event.meta.subagent = event.subagent
        return
      case 'tool.after':
        event.kind = 'result'
        event.label = event.tool ? event.tool + ' result' : 'tool result'
        event.detail = event.summary
        return
      case 'prompt.before':
        event.kind = 'prompt'
        event.label = 'prompt'
        event.detail = event.summary
        return
      case 'terminal.send':
        event.kind = 'terminal'
        event.label = event.tool || 'terminal'
        event.detail = event.summary
        return
      case 'launch.before':
        event.kind = 'session'
        event.label = event.tool ? 'launch ' + event.tool : 'launch'
        event.detail = event.summary
        return
      case 'save.before':
        event.kind = hasFile ? 'file-write' : 'tool'
        event.label = event.basename || event.tool || 'save'
        event.detail = event.filePath || event.basename || event.summary
        if (event.filePath) event.meta.fullPath = event.filePath
        if (event.basename && !event.filePath) event.meta.fileBasename = event.basename
        return
      case 'deny':
        event.kind = 'rule'
        event.label = event.rule || 'deny'
        event.detail = event.summary
        return
      case 'status':
        event.kind = 'session'
        event.label = event.tool || 'status'
        event.detail = event.summary
        return
      default:
        event.kind = 'tool'
        event.label = event.tool || event.auditKind || 'event'
        event.detail = event.summary
    }
  }

  // ---------------------------------------------------------------------------
  // Deduplication and pairing.
  // ---------------------------------------------------------------------------

  function pairKey(event) {
    return (
      (event.terminal || '') +
      '\u0000' +
      (event.callIdHash || '') +
      '\u0000' +
      String(event.tool || '').toLowerCase()
    )
  }

  function compareAt(left, right) {
    var a = left.at === null ? Infinity : left.at
    var b = right.at === null ? Infinity : right.at
    if (a !== b) return a - b
    return left.id < right.id ? -1 : left.id > right.id ? 1 : 0
  }

  /**
   * Pairs `tool.after` with its `tool.before` by `callIdHash` and folds the
   * duration into the before event. An after without a before stays a `result`
   * node (the ring buffer can truncate one side).
   */
  function pairAuditEvents(auditEvents) {
    var groups = new Map()
    var emitted = []
    for (var index = 0; index < auditEvents.length; index += 1) {
      var event = auditEvents[index]
      if (
        (event.auditKind === 'tool.before' || event.auditKind === 'tool.after') &&
        event.callIdHash
      ) {
        var key = pairKey(event)
        if (!groups.has(key)) groups.set(key, { before: [], after: [] })
        groups.get(key)[event.auditKind === 'tool.before' ? 'before' : 'after'].push(event)
      } else {
        emitted.push(event)
      }
    }

    var paired = Object.create(null)
    for (var group of groups.values()) {
      group.before.sort(compareAt)
      group.after.sort(compareAt)
      for (var beforeIndex = 0; beforeIndex < group.before.length; beforeIndex += 1) {
        var before = group.before[beforeIndex]
        var after = null
        for (var afterIndex = 0; afterIndex < group.after.length; afterIndex += 1) {
          var candidate = group.after[afterIndex]
          if (paired[candidate.id]) continue
          if (before.at !== null && candidate.at !== null && candidate.at < before.at) continue
          after = candidate
          break
        }
        if (!after) {
          for (var fallback = 0; fallback < group.after.length; fallback += 1) {
            if (!paired[group.after[fallback].id]) {
              after = group.after[fallback]
              break
            }
          }
        }
        if (after) {
          paired[after.id] = true
          if (after.durationMs !== null) before.durationMs = after.durationMs
          before.meta = {
            ...before.meta,
            afterAt: after.at,
            outputObserved: true,
            afterDecision: after.decision,
            // The paired row is not its own timeline node, but it is still a
            // raw audit record with the same session as its `tool.before`.
            auditRefs: (before.meta.auditRefs || []).concat(after.id)
          }
        }
        emitted.push(before)
      }
      for (var rest = 0; rest < group.after.length; rest += 1) {
        if (!paired[group.after[rest].id]) emitted.push(group.after[rest])
      }
    }
    return emitted
  }

  function isDuplicate(auditEvent, phaseEvent) {
    if (!phaseEvent.phase) return false
    if (auditEvent.at === null || phaseEvent.at === null) return false
    if (Math.abs(auditEvent.at - phaseEvent.at) > DEDUPE_WINDOW_MS) return false

    var sameTerminal =
      auditEvent.terminal && phaseEvent.terminal
        ? auditEvent.terminal === phaseEvent.terminal
        : auditEvent.terminal === phaseEvent.terminal &&
          auditEvent.agent &&
          phaseEvent.agent &&
          auditEvent.agent === phaseEvent.agent
    if (!sameTerminal) return false
    if (auditEvent.agent && phaseEvent.agent && auditEvent.agent !== phaseEvent.agent) return false

    if (phaseEvent.phase === 'prompt') return auditEvent.auditKind === 'prompt.before'
    if (phaseEvent.phase === 'guard-deny') {
      return (
        auditEvent.decision === 'deny' &&
        (!phaseEvent.rule || !auditEvent.rule || phaseEvent.rule === auditEvent.rule)
      )
    }
    if (phaseEvent.phase === 'tool') {
      if (auditEvent.auditKind !== 'tool.before' && auditEvent.auditKind !== 'tool.after') {
        return false
      }
      if (
        phaseEvent.tool &&
        auditEvent.tool &&
        phaseEvent.tool.toLowerCase() !== auditEvent.tool.toLowerCase()
      ) {
        return false
      }
      return true
    }
    if (
      phaseEvent.phase === 'working' ||
      phaseEvent.phase === 'blocked' ||
      phaseEvent.phase === 'waiting' ||
      phaseEvent.phase === 'done'
    ) {
      return (
        auditEvent.auditKind === 'status' &&
        (!phaseEvent.detail || !auditEvent.detail || phaseEvent.detail === auditEvent.detail)
      )
    }
    return false
  }

  /**
   * Drops a phase event when the matching audit event already carries it, and
   * copies a phase duration onto the audit event when the `tool.after` write
   * was lost. Audit wins because it has decision/rule/hash detail.
   */
  /**
   * Joins paired audit events to journal tool calls with the same 12-hex
   * `callIdHash`. The journal call is the timeline node (it has the real
   * session id and timestamps); the audit row contributes its decision, rule
   * and duration. Unmatched audit events stay in the fallback timeline.
   */
  function joinAuditToJournal(auditEvents, journalEvents) {
    var byHash = new Map()
    for (var journalIndex = 0; journalIndex < journalEvents.length; journalIndex += 1) {
      var journalEvent = journalEvents[journalIndex]
      if (journalEvent.journalKind !== 'tool-call' || !journalEvent.callIdHash) continue
      if (!byHash.has(journalEvent.callIdHash)) byHash.set(journalEvent.callIdHash, [])
      byHash.get(journalEvent.callIdHash).push(journalEvent)
    }

    var kept = []
    var joined = 0
    for (var index = 0; index < auditEvents.length; index += 1) {
      var auditEvent = auditEvents[index]
      var matches = auditEvent.callIdHash ? byHash.get(auditEvent.callIdHash) : null
      if (matches && matches.length === 1) {
        var target = matches[0]
        var sameTool =
          !auditEvent.tool ||
          !target.tool ||
          toolKey(auditEvent.tool) === toolKey(target.tool)
        if (sameTool) {
          if (auditEvent.decision) target.decision = auditEvent.decision
          if (auditEvent.rule) target.rule = auditEvent.rule
          if (auditEvent.durationMs !== null) {
            target.durationMs =
              target.durationMs === null
                ? auditEvent.durationMs
                : Math.max(target.durationMs, auditEvent.durationMs)
          }
          target.meta = {
            ...target.meta,
            joinedBy: 'callIdHash',
            joinedAudit: true,
            auditKind: auditEvent.auditKind,
            auditAt: auditEvent.at,
            terminalHash: auditEvent.terminal,
            auditDecision: auditEvent.decision,
            // The audit row no longer has its own timeline node. Keep the
            // exact raw reference (and any row it absorbed) on the journal
            // event so the audit table can filter it like the topology does.
            auditRefs: (target.meta.auditRefs || []).concat(
              [auditEvent.id],
              auditEvent.meta && Array.isArray(auditEvent.meta.auditRefs)
                ? auditEvent.meta.auditRefs
                : []
            )
          }
          joined += 1
          continue
        }
      }
      kept.push(auditEvent)
    }
    return { auditEvents: kept, joined: joined }
  }

  function isJournalDuplicate(phaseEvent, journalEvents) {
    if (phaseEvent.phase !== 'tool') return false
    if (phaseEvent.at === null) return false
    for (var index = 0; index < journalEvents.length; index += 1) {
      var journalEvent = journalEvents[index]
      if (journalEvent.journalKind !== 'tool-call') continue
      if (journalEvent.at === null) continue
      if (Math.abs(journalEvent.at - phaseEvent.at) > DEDUPE_WINDOW_MS) continue
      if (
        phaseEvent.tool &&
        journalEvent.tool &&
        toolKey(phaseEvent.tool) !== toolKey(journalEvent.tool)
      ) {
        continue
      }
      return true
    }
    return false
  }

  function dedupePhaseEvents(phaseEvents, auditEvents, journalEvents) {
    var used = Object.create(null)
    var kept = []
    for (var phaseIndex = 0; phaseIndex < phaseEvents.length; phaseIndex += 1) {
      var phaseEvent = phaseEvents[phaseIndex]
      var match = null
      for (var auditIndex = 0; auditIndex < auditEvents.length; auditIndex += 1) {
        var auditEvent = auditEvents[auditIndex]
        if (used[auditEvent.id]) continue
        if (!isDuplicate(auditEvent, phaseEvent)) continue
        match = auditEvent
        break
      }
      if (!match) {
        // The journal already has this tool call with an exact session id.
        if (journalEvents.length && isJournalDuplicate(phaseEvent, journalEvents)) continue
        kept.push(phaseEvent)
        continue
      }
      used[match.id] = true
      if (phaseEvent.durationMs !== null && match.durationMs === null) {
        match.durationMs = phaseEvent.durationMs
      }
      if (!match.rule && phaseEvent.rule) match.rule = phaseEvent.rule
      match.meta = { ...match.meta, phaseDeduped: true }
    }
    return auditEvents.concat(kept)
  }

  // ---------------------------------------------------------------------------
  // Linking events to sessions.
  // ---------------------------------------------------------------------------

  function applyLink(event, session, mode) {
    event.sessionId = session ? session.id : null
    event.mapping = session ? mode : 'unmapped'
    if (!session) return
    if (!session.workspaceId && event.workspaceId) session.workspaceId = event.workspaceId
    if (!session.workspaceName && event.workspaceName) session.workspaceName = event.workspaceName
    session.events.push(event)
  }

  function resolveExactOrTerminal(event, indexes) {
    if (event.rawSessionId) {
      var exact = indexes.byRealId.get(event.rawSessionId)
      if (exact) return { session: exact, mode: 'exact' }
    }
    if (event.terminal) {
      var matches = indexes.byTerminal.get(event.terminal)
      if (matches && matches.length === 1) return { session: matches[0], mode: 'terminal' }
      if (matches && matches.length > 1 && event.agent) {
        var filtered = matches.filter(function (session) {
          return session.agent === event.agent
        })
        if (filtered.length === 1) return { session: filtered[0], mode: 'terminal' }
      }
    }
    return null
  }

  function resolveAgentWorkspace(event, index) {
    if (!event.agent || !event.workspaceId) return null
    var matches = index.get(event.agent + '\u0000' + event.workspaceId)
    if (matches && matches.length === 1) return { session: matches[0], mode: 'agent-workspace' }
    return null
  }

  /**
   * `agents.list` is workspace-scoped and often lacks `terminalId`. Journal
   * events still identify a real session, so create a minimal session for any
   * journal session that `agents.list` did not return instead of dropping its
   * exact timeline.
   */
  function ensureJournalSessions(sessions, journalEvents) {
    var known = new Map()
    for (var index = 0; index < sessions.length; index += 1) {
      var session = sessions[index]
      if (session.realSessionId) known.set(session.realSessionId, session)
    }
    for (var eventIndex = 0; eventIndex < journalEvents.length; eventIndex += 1) {
      var sessionId = journalEvents[eventIndex].rawSessionId
      if (!sessionId || known.has(sessionId)) continue
      var created = createSession(
        {
          sessionId: sessionId,
          title: null,
          agent: null,
          state: null,
          stateStartedAt: null,
          workspaceId: null,
          workspaceName: null
        },
        sessions.length
      )
      created.meta.idSource = 'journal'
      created.meta.journalSource = true
      sessions.push(created)
      known.set(sessionId, created)
    }
  }

  function linkEvents(events, sessions) {
    var indexes = buildIndexes(sessions)
    var pending = []
    for (var index = 0; index < events.length; index += 1) {
      var event = events[index]
      classifyEvent(event)
      var link = resolveExactOrTerminal(event, indexes)
      if (link) {
        applyLink(event, link.session, link.mode)
      } else {
        pending.push(event)
      }
    }

    // Terminal links established each session's workspace; now the fallback can
    // use agent + workspace for events whose terminal was not listed.
    var workspaceIndex = buildAgentWorkspaceIndex(sessions)
    for (var pendingIndex = 0; pendingIndex < pending.length; pendingIndex += 1) {
      var pendingEvent = pending[pendingIndex]
      var fallback = resolveAgentWorkspace(pendingEvent, workspaceIndex)
      if (fallback) {
        applyLink(pendingEvent, fallback.session, fallback.mode)
      } else {
        applyLink(pendingEvent, null, 'unmapped')
      }
    }
  }

  function finalizeSession(session, terminalStates, now) {
    var events = session.events
    var terminal = session.terminal ? terminalStates.get(session.terminal) : null
    if (terminal && text(terminal.current)) {
      session.currentPhase = text(terminal.current)
    } else {
      var phaseEvents = events.filter(function (event) {
        return event.source === 'phase' && event.phase
      })
      if (phaseEvents.length) session.currentPhase = phaseEvents[phaseEvents.length - 1].phase
    }

    var latest = null
    for (var index = 0; index < events.length; index += 1) {
      var event = events[index]
      if (event.at !== null && (latest === null || event.at >= latest.at)) latest = event
    }
    session.lastEventAt = latest ? latest.at : null
    session.recentAction = latest ? latest.label || latest.detail || latest.tool || null : null
    session.eventCount = events.length
    session.toolCount = events.filter(isToolInvocation).length
    session.deniedCount = events.filter(isDenied).length
    session.riskCount = events.filter(isRisk).length
    session.journalEventCount = events.filter(function (event) {
      return event.source === 'journal'
    }).length
    session.journalToolCount = events.filter(function (event) {
      return event.source === 'journal' && event.journalKind === 'tool-call'
    }).length

    var rank = { exact: 3, terminal: 2, 'agent-workspace': 1, unmapped: 0 }
    var best = 'unmapped'
    for (var modeIndex = 0; modeIndex < events.length; modeIndex += 1) {
      if (rank[events[modeIndex].mapping] > rank[best]) best = events[modeIndex].mapping
    }
    session.mapping = best

    var workspaceIds = events
      .map(function (event) {
        return event.workspaceId
      })
      .filter(Boolean)
    if (!session.workspaceId && workspaceIds.length) session.workspaceId = mostCommon(workspaceIds)

    if (now !== null && session.state === 'working' && session.stateStartedAt !== null) {
      session.meta.runningMs = Math.max(0, now - session.stateStartedAt)
    }
  }

  // ---------------------------------------------------------------------------
  // Timeline and stats.
  // ---------------------------------------------------------------------------

  function publicTimelineEntry(event) {
    return {
      id: event.id,
      at: event.at,
      endedAt: event.endedAt,
      count: event.count,
      kind: event.kind,
      phase: event.phase,
      tool: event.tool,
      decision: event.decision,
      rule: event.rule,
      label: event.label,
      detail: event.detail,
      sessionId: event.sessionId,
      agent: event.agent,
      workspaceId: event.workspaceId,
      terminal: event.terminal,
      durationMs: event.durationMs,
      status: event.status,
      meta: {
        ...event.meta,
        realSessionId: event.rawSessionId,
        mapping: event.mapping
      }
    }
  }

  /**
   * Maps each raw audit record to the session the model linked it to. The key
   * is the exact `audit:<input index>` reference assigned before any sorting or
   * dedupe; display keys (time/terminal/tool/rule) are not used because they
   * can collide. Rows absorbed by pairing or by an exact journal join keep
   * their reference through `meta.auditRefs`, so the audit table and the
   * topology agree for the same raw record. An entry is present even when the
   * link is null (unmapped), which lets the panel exclude it from any session.
   */
  function auditAttribution(model) {
    var links = Object.create(null)
    var events = model && Array.isArray(model.rawTimeline) ? model.rawTimeline : []
    for (var index = 0; index < events.length; index += 1) {
      var event = events[index]
      if (!event || !event.meta) continue
      var refs = []
      if (event.meta.source === 'audit' && event.id) refs.push(String(event.id))
      if (Array.isArray(event.meta.auditRefs)) {
        for (var refIndex = 0; refIndex < event.meta.auditRefs.length; refIndex += 1) {
          if (event.meta.auditRefs[refIndex] != null) {
            refs.push(String(event.meta.auditRefs[refIndex]))
          }
        }
      }
      var sessionId = event.sessionId == null ? null : String(event.sessionId)
      for (var index2 = 0; index2 < refs.length; index2 += 1) {
        if (!(refs[index2] in links)) links[refs[index2]] = sessionId
      }
    }
    return links
  }

  /**
   * Collapses consecutive `working` phase events within one session. Start and
   * end stay visible as `at` / `endedAt`, with `durationMs` and `count`.
   */
  function collapseTimeline(events) {
    var groups = new Map()
    for (var index = 0; index < events.length; index += 1) {
      var event = events[index]
      var key = event.sessionId || 'unmapped:' + (event.terminal || event.agent || 'unknown')
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(event)
    }

    var collapsed = []
    for (var group of groups.values()) {
      group.sort(compareAt)
      var run = null
      for (var eventIndex = 0; eventIndex < group.length; eventIndex += 1) {
        var current = group[eventIndex]
        if (current.phase === 'working' && run) {
          run.count += 1
          run.endedAt = current.at
          if (run.at !== null && current.at !== null) {
            run.durationMs = Math.max(0, current.at - run.at)
          }
          run.detail = current.detail || run.detail
          run.meta = {
            ...run.meta,
            count: run.count,
            firstId: run.meta.firstId,
            lastId: current.id,
            ids: run.meta.ids.concat([current.id])
          }
          continue
        }
        run = current.phase === 'working' ? { ...current } : null
        collapsed.push({
          ...current,
          endedAt: current.at,
          count: 1,
          meta:
            current.phase === 'working'
              ? {
                  ...current.meta,
                  count: 1,
                  firstId: current.id,
                  lastId: current.id,
                  ids: [current.id]
                }
              : current.meta
        })
        if (run) run = collapsed[collapsed.length - 1]
      }
    }
    return collapsed.sort(compareAt)
  }

  function computeStats(sessions, events, auditInput, guard, dropped) {
    var working = 0
    var done = 0
    var waiting = 0
    for (var index = 0; index < sessions.length; index += 1) {
      var state = sessions[index].state
      if (state === 'working') working += 1
      else if (state === 'done') done += 1
      else if (state === 'waiting' || state === 'blocked') waiting += 1
    }

    var toolCalls = 0
    var riskEvents = 0
    var deniedEvents = 0
    for (var eventIndex = 0; eventIndex < events.length; eventIndex += 1) {
      var event = events[eventIndex]
      if (isToolInvocation(event)) toolCalls += 1
      if (isRisk(event)) riskEvents += 1
      if (isDenied(event)) deniedEvents += 1
    }

    return {
      sessions: sessions.length,
      working: working,
      done: done,
      waiting: waiting,
      toolCalls: toolCalls,
      auditEvents: auditInput.events.length,
      riskEvents: riskEvents,
      deniedEvents: deniedEvents,
      dropped: dropped
    }
  }

  function computeCoverage(events, sessions, auditInput, dropped, journalInput, joinedAudit) {
    var linkedEvents = events.filter(function (event) {
      // Request records share the exact session id but are not audit/phase/
      // journal linkage and must not claim exact event coverage.
      return event.source !== 'request'
    })
    var exactSessionLink = linkedEvents.some(function (event) {
      return Boolean(event.rawSessionId)
    })
    var filePaths = linkedEvents.some(function (event) {
      return Boolean(event.filePath)
    })
    var subAgents = linkedEvents.some(function (event) {
      return Boolean(event.subagent)
    })
    var unmapped = events.filter(function (event) {
      return !event.sessionId
    }).length
    var limit = finite(auditInput.page && auditInput.page.limit)
    var auditTruncated = limit !== null && limit > 0 && auditInput.events.length >= limit

    var journal = journalInput && journalInput.provided ? journalInput : null
    var journalEvents = events.filter(function (event) {
      return event.source === 'journal'
    })
    var journalToolCalls = journalEvents.filter(function (event) {
      return event.journalKind === 'tool-call'
    }).length
    var journalTruncated = Boolean(
      journal &&
        journal.sessions.some(function (session) {
          return session.truncated === true
        })
    )

    var notes = []
    if (journal) {
      if (journal.available) {
        notes.push(
          'Journal ledger is on: journal events carry a real sessionId (' +
            journalEvents.length +
            ' events, ' +
            journalToolCalls +
            ' tool calls), so those links are exact.'
        )
        if (joinedAudit > 0) {
          notes.push(
            joinedAudit +
              ' audit event(s) joined a journal tool call by the 12-hex callIdHash and inherited its session id; unmatched audit events keep the terminal / agent + workspace fallback.'
          )
        } else {
          notes.push(
            'No audit event matched a journal tool call by callIdHash in this view; unmatched audit events keep the existing fallback.'
          )
        }
        if (journalTruncated) {
          notes.push(
            'A journal session reached its per-session event cap; older events are not in the timeline.'
          )
        }
      } else {
        notes.push(
          'Journal ledger is on but the read was unavailable (' +
            (journal.reason || 'unknown') +
            '); the existing phase / audit fallback is unchanged.'
        )
      }
    }
    if (!exactSessionLink) {
      notes.push(
        'Audit and phase events carry no real session id; sessions link by SHA-256 terminal hash (first 8 hex chars), then agent + workspace, else unmapped.'
      )
      notes.push(
        'exactSessionLink is false: no loaded event carries a real sessionId, so every link is a transparent fallback.'
      )
    } else {
      notes.push(
        'At least one loaded event carries a real sessionId; those events link exactly, and all others use the terminal / agent + workspace fallback.'
      )
    }
    notes.push(
      'workspaceName is not exposed by agents.list, audit.list or phases.snapshot; it is null unless the caller supplies workspaceName.'
    )
    if (!filePaths) {
      notes.push(
        'Full file paths are never stored; file nodes use redacted basenames from audit summaries or the journal, never full paths or patches.'
      )
    } else {
      notes.push(
        'File paths come from explicit path fields; audit.list normally stores redacted basenames only.'
      )
    }
    if (!subAgents) {
      notes.push(
        'No loaded event identifies a subagent, so no subagent nodes are emitted; subagent tool calls stay tool nodes.'
      )
    } else if (journal) {
      notes.push(
        'Subagent grouping comes from hashed journal group keys; subagent agent names are not exposed.'
      )
    }
    notes.push(
      'replayHistory is false: audit.list is a newest-first tail capped by auditMaxEntries and phases keep at most 200 events per terminal, so older history is not recoverable.'
    )
    if (auditTruncated) {
      notes.push('audit.list returned its full limit; older audit events were not loaded.')
    }
    notes.push('riskEvents counts R1-R3 rule hits; R4-R6 are audit categories, not risks.')
    if (
      sessions.some(function (session) {
        return session.meta && session.meta.idSource === 'index'
      })
    ) {
      notes.push(
        'A session without sessionId or terminalId uses its agents.list position as a key; that key is not stable across refreshes.'
      )
    }
    if (dropped > 0) {
      notes.push(
        String(dropped) +
          ' audit events were dropped before reaching disk; all counts are a lower bound.'
      )
    }
    if (sessions.some(function (session) { return session.state === 'blocked' })) {
      notes.push(
        'waiting counts both waiting and blocked sessions; the per-session state keeps them distinct.'
      )
    }
    if (unmapped > 0) {
      notes.push(
        String(unmapped) + ' events could not be linked to a session and appear only in the global timeline.'
      )
    }
    if (sessions.length === 0) {
      notes.push('agents.list returned no sessions.')
    }
    if (events.length === 0) {
      notes.push('No phase, audit or journal events were loaded; the timeline and every topology are empty.')
    }

    return {
      exactSessionLink: exactSessionLink,
      filePaths: filePaths,
      subAgents: subAgents,
      replayHistory: false,
      journal: journal
        ? {
            provided: true,
            available: journal.available,
            reason: journal.reason,
            sessions: journal.sessions.length,
            events: journalEvents.length,
            toolCalls: journalToolCalls,
            joinedAudit: joinedAudit,
            truncated: journalTruncated,
            exact: journal.available && journalEvents.length > 0
          }
        : null,
      notes: unique(notes)
    }
  }

  function publicSession(session) {
    return {
      id: session.id,
      realSessionId: session.realSessionId || null,
      agent: session.agent,
      title: session.title,
      task: session.task,
      state: session.state,
      stateStartedAt: session.stateStartedAt,
      workspaceId: session.workspaceId,
      workspaceName: session.workspaceName,
      terminal: session.terminal,
      currentPhase: session.currentPhase,
      lastEventAt: session.lastEventAt,
      recentAction: session.recentAction,
      eventCount: session.eventCount,
      toolCount: session.toolCount,
      deniedCount: session.deniedCount,
      riskCount: session.riskCount,
      journalEventCount: session.journalEventCount,
      journalToolCount: session.journalToolCount,
      journalTotal: session.journalTotal,
      journalTruncated: session.journalTruncated,
      mapping: session.mapping,
      stateKnown: session.meta ? session.meta.stateKnown === true : false,
      requestTurns: session.requestTurns || 0,
      requestFirstAt: session.requestFirstAt === undefined ? null : session.requestFirstAt,
      requestLastAt: session.requestLastAt === undefined ? null : session.requestLastAt,
      requestFallback: session.requestFallback === true,
      requestEmpty: session.requestEmpty === true,
      requestUnavailable: session.requestUnavailable || null,
      requestTruncated: session.requestTruncated === true,
      requestModels: Array.isArray(session.requestModels) ? session.requestModels : [],
      focus: session.meta && session.meta.focus === true,
      meta: { ...session.meta }
    }
  }

  function compareSessions(left, right) {
    var leftFocus = Boolean(left.meta && left.meta.focus === true)
    var rightFocus = Boolean(right.meta && right.meta.focus === true)
    if (leftFocus !== rightFocus) return leftFocus ? -1 : 1
    var rank = { working: 0, blocked: 1, waiting: 2, done: 3 }
    var leftRank = rank[left.state] === undefined ? 4 : rank[left.state]
    var rightRank = rank[right.state] === undefined ? 4 : rank[right.state]
    if (leftRank !== rightRank) return leftRank - rightRank
    var leftAt = left.lastEventAt === null ? -Infinity : left.lastEventAt
    var rightAt = right.lastEventAt === null ? -Infinity : right.lastEventAt
    if (leftAt !== rightAt) return rightAt - leftAt
    return left.id < right.id ? -1 : left.id > right.id ? 1 : 0
  }

  // ---------------------------------------------------------------------------
  // Public API.
  // ---------------------------------------------------------------------------

  function buildModel(input) {
    var source = asRecord(input) || {}
    var now = finite(source.now)
    var agentEntries = normalizeAgents(source.agents)
    var phaseTerminals = normalizePhases(source.phases)
    var auditInput = normalizeAudit(source.audit)
    var journalInput = normalizeJournal(source.journal)
    var focus = normalizeFocus(source.focus)
    var sessionView = normalizeSessionView(source.sessionView)
    var guard = asRecord(source.guard) || {}

    var sessions = []
    for (var index = 0; index < agentEntries.length; index += 1) {
      sessions.push(createSession(agentEntries[index], index))
    }
    var inspected = asRecord(source.inspection)
    if (inspected && text(inspected.realSessionId)) {
      ensureKnownSession(sessions, {
        sessionId: text(inspected.realSessionId),
        workspaceId: text(inspected.workspaceId),
        title: text(inspected.title),
        agent: text(inspected.agent)
      }, sessionView, 'inspection')
    }
    var foreground = ensureKnownSession(sessions, focus, sessionView, 'focus')
    if (foreground) {
      if (focus.title) foreground.title = focus.title
      foreground.meta.focus = true
      foreground.meta.focusAt = focus.at
    }

    var terminalStates = new Map()
    for (var terminalIndex = 0; terminalIndex < phaseTerminals.length; terminalIndex += 1) {
      var terminalHash = text(phaseTerminals[terminalIndex].terminal)
      if (terminalHash && !terminalStates.has(terminalHash)) {
        terminalStates.set(terminalHash, phaseTerminals[terminalIndex])
      }
    }

    var journalEvents = buildJournalEvents(journalInput)
    var auditEvents = pairAuditEvents(buildAuditEvents(auditInput.events))
    var joined = joinAuditToJournal(auditEvents, journalEvents)
    auditEvents = joined.auditEvents
    var phaseEvents = buildPhaseEvents(phaseTerminals)
    var events = dedupePhaseEvents(phaseEvents, auditEvents, journalEvents)
      .concat(journalEvents)
      .sort(compareAt)

    ensureJournalSessions(sessions, journalEvents)
    linkEvents(events, sessions)
    events = attachSessionView(sessions, sessionView, events)
    for (var sessionIndex = 0; sessionIndex < sessions.length; sessionIndex += 1) {
      finalizeSession(sessions[sessionIndex], terminalStates, now)
    }

    var journalById = new Map()
    for (var journalSessionIndex = 0; journalSessionIndex < journalInput.sessions.length; journalSessionIndex += 1) {
      var journalSession = journalInput.sessions[journalSessionIndex]
      var journalSessionId = text(journalSession.sessionId)
      if (journalSessionId) journalById.set(journalSessionId, journalSession)
    }
    for (var countIndex = 0; countIndex < sessions.length; countIndex += 1) {
      var info = journalById.get(sessions[countIndex].id)
      if (!info) continue
      sessions[countIndex].journalTotal = nonNegative(info.total) || 0
      sessions[countIndex].journalTruncated = info.truncated === true
      sessions[countIndex].meta.journal = true
      sessions[countIndex].meta.journalTotal = sessions[countIndex].journalTotal
      sessions[countIndex].meta.journalTruncated = sessions[countIndex].journalTruncated
    }
    sessions.sort(compareSessions)

    var publicSessions = sessions.map(publicSession)
    var rawTimeline = events.map(publicTimelineEntry)
    var timeline = collapseTimeline(rawTimeline)

    var guardAudit = asRecord(guard.audit)
    var dropped = guardAudit ? nonNegative(guardAudit.dropped) : null
    if (dropped === null) {
      dropped = nonNegative(auditInput.page && auditInput.page.dropped)
    }
    if (dropped === null) dropped = 0

    var stats = computeStats(publicSessions, events, auditInput, guard, dropped)
    var coverage = computeCoverage(
      events,
      publicSessions,
      auditInput,
      dropped,
      journalInput,
      joined.joined
    )

    var journalTruncatedSessions = journalInput.sessions.filter(function (session) {
      return session.truncated === true
    }).length
    var journalEventCount = journalEvents.length
    var journalToolCalls = journalEvents.filter(function (event) {
      return event.journalKind === 'tool-call'
    }).length

    var model = {
      stats: stats,
      sessions: publicSessions,
      timeline: timeline,
      coverage: coverage,
      focus: focus
        ? { sessionId: focus.sessionId, workspaceId: focus.workspaceId, at: focus.at }
        : null,
      sessionView: sessionView
        ? {
            sessionId: sessionView.sessionId,
            available: sessionView.available,
            reason: sessionView.reason,
            turns: sessionView.turns,
            requests: sessionView.requests.length,
            truncated: sessionView.truncated
          }
        : null,
      journal: {
        provided: journalInput.provided,
        available: journalInput.available,
        reason: journalInput.reason,
        sessions: journalInput.sessions.length,
        events: journalEventCount,
        toolCalls: journalToolCalls,
        joinedAudit: joined.joined,
        truncatedSessions: journalTruncatedSessions,
        coverage: journalInput.coverage
      }
    }
    // Replay needs the uncollapsed events; keeping them on the model avoids
    // pretending a collapsed run ended before the cursor.
    Object.defineProperty(model, 'rawTimeline', {
      value: rawTimeline,
      enumerable: true,
      writable: false,
      configurable: true
    })
    Object.defineProperty(model, 'inputs', {
      value: {
        agentsProvided: source.agents !== undefined && source.agents !== null,
        phasesProvided: source.phases !== undefined && source.phases !== null,
        auditProvided: source.audit !== undefined && source.audit !== null,
        phaseTerminals: phaseTerminals.length,
        auditEvents: auditInput.events.length,
        auditLimit: finite(auditInput.page && auditInput.page.limit),
        auditTruncated:
          finite(auditInput.page && auditInput.page.limit) !== null &&
          auditInput.events.length >= finite(auditInput.page && auditInput.page.limit),
        journalProvided: journalInput.provided,
        journalAvailable: journalInput.available,
        journalReason: journalInput.reason,
        sessionViewProvided: sessionView !== null,
        sessionViewAvailable: sessionView ? sessionView.available : false,
        sessionViewTurns: sessionView ? sessionView.turns : 0
      },
      enumerable: false,
      writable: false,
      configurable: true
    })
    return model
  }

  function findSession(model, sessionId) {
    if (!model || !Array.isArray(model.sessions)) return null
    for (var index = 0; index < model.sessions.length; index += 1) {
      if (model.sessions[index] && model.sessions[index].id === sessionId) {
        return model.sessions[index]
      }
    }
    return null
  }

  function eventsFor(model, sessionId) {
    var raw = model && Array.isArray(model.rawTimeline) ? model.rawTimeline : []
    return raw.filter(function (event) {
      return event.sessionId === sessionId
    })
  }

  function unsupportedReasons(model, session, events) {
    var reasons = []
    var inputs = model.inputs || {}
    if (!inputs.phasesProvided) reasons.push('phase-stream-unavailable')
    if (!inputs.auditProvided) reasons.push('audit-stream-unavailable')
    if (!model.coverage || model.coverage.exactSessionLink !== true) {
      reasons.push('session-id-not-in-events')
    }
    if (!session.workspaceName) reasons.push('workspace-name-unavailable')
    if (!model.coverage || model.coverage.filePaths !== true) reasons.push('full-paths-unavailable')
    if (!model.coverage || model.coverage.subAgents !== true) {
      reasons.push('subagents-not-identified')
    }
    if (inputs.auditTruncated) reasons.push('audit-history-truncated')
    if (events.length === 0) reasons.push('no-events-for-session')
    return unique(reasons)
  }

  /** A fallback request graph stays readable; the timeline keeps every turn. */
  var REQUEST_GRAPH_LIMIT = 5

  function buildTopology(model, session, events) {
    var unsupported = unsupportedReasons(model, session, events)
    var graphEvents = events
    if (session.requestFallback && events.length > REQUEST_GRAPH_LIMIT) {
      graphEvents = events.slice(-REQUEST_GRAPH_LIMIT)
      unsupported.push('request-graph-recent-slice')
    }
    if (session.requestUnavailable) unsupported.push('request-view-unavailable')
    if (session.requestEmpty) unsupported.push('request-view-empty')
    if (session.requestFallback) unsupported.push('request-records-only')
    unsupported = unique(unsupported)

    var sessionNode = {
      id: 'session:' + session.id,
      type: 'session',
      label:
        session.title ||
        session.agent ||
        (session.realSessionId ? String(session.realSessionId).slice(0, 8) : 'session'),
      detail: session.state,
      status: session.state || 'unknown',
      at: session.stateStartedAt,
      meta: {
        sessionId: session.meta ? session.meta.realSessionId : null,
        modelSessionId: session.id,
        terminal: session.terminal,
        agent: session.agent,
        workspaceId: session.workspaceId,
        mapping: session.mapping,
        focus: session.meta && session.meta.focus === true,
        stateKnown: session.meta ? session.meta.stateKnown === true : false,
        requestTurns: session.requestTurns || 0,
        requestFallback: session.requestFallback === true,
        requestUnavailable: session.requestUnavailable || null,
        requestFirstAt: session.requestFirstAt === undefined ? null : session.requestFirstAt,
        requestLastAt: session.requestLastAt === undefined ? null : session.requestLastAt,
        eventCount: events.length,
        graphEventCount: graphEvents.length,
        requestGraphLimit: REQUEST_GRAPH_LIMIT
      }
    }
    var nodes = [sessionNode]
    var edges = []
    var previousId = sessionNode.id

    for (var index = 0; index < graphEvents.length; index += 1) {
      var event = graphEvents[index]
      nodes.push({
        id: event.id,
        type: event.kind,
        label: event.label,
        detail: event.detail,
        status: event.status,
        at: event.at,
        meta: {
          ...event.meta,
          sessionId: event.sessionId,
          agent: event.agent,
          workspaceId: event.workspaceId,
          terminal: event.terminal,
          tool: event.tool,
          decision: event.decision,
          rule: event.rule,
          durationMs: event.durationMs
        }
      })
      edges.push({
        from: previousId,
        to: event.id,
        type: edges.length === 0 ? 'starts' : 'next',
        active: false,
        status: event.status
      })
      previousId = event.id
    }
    if (edges.length) edges[edges.length - 1].active = true

    return {
      sessionId: session.id,
      mapping: session.mapping,
      nodes: nodes,
      edges: edges,
      unsupported: unsupported,
      graph: {
        total: events.length,
        shown: graphEvents.length,
        limit: REQUEST_GRAPH_LIMIT,
        requestFallback: session.requestFallback === true
      }
    }
  }

  function topologyFor(model, sessionId) {
    var session = findSession(model, sessionId)
    if (!session) {
      return {
        sessionId: sessionId,
        mapping: 'unmapped',
        nodes: [],
        edges: [],
        unsupported: ['unknown-session']
      }
    }
    return buildTopology(model, session, timelineFor(model, session.id))
  }

  function timelineFor(model, sessionId) {
    var session = findSession(model, sessionId)
    if (!session) return []
    var timeline = model && Array.isArray(model.timeline) ? model.timeline : []
    return timeline.filter(function (event) {
      return event.sessionId === session.id
    })
  }

  function replayAt(model, sessionId, cursor) {
    var limit = finite(cursor)
    if (limit === null || limit < 0) limit = 0
    var session = findSession(model, sessionId)
    if (!session) {
      return {
        session: null,
        topology: {
          sessionId: sessionId,
          mapping: 'unmapped',
          nodes: [],
          edges: [],
          unsupported: ['unknown-session']
        },
        timeline: [],
        cursor: limit
      }
    }
    var events = eventsFor(model, session.id).filter(function (event) {
      return event.at !== null && event.at <= limit
    })
    var timeline = collapseTimeline(events)
    return {
      session: publicSession(session),
      topology: buildTopology(model, session, timeline),
      timeline: timeline,
      cursor: limit
    }
  }

  var api = Object.freeze({
    buildModel: buildModel,
    topologyFor: topologyFor,
    timelineFor: timelineFor,
    replayAt: replayAt,
    journalSessionIds: journalSessionIds,
    auditAttribution: auditAttribution
  })

  global.OrcaFxGuardOps = api
})(typeof globalThis !== 'undefined' ? globalThis : this)
