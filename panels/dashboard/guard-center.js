/*
 * Orca Guard Center: the compact, sidebar-aware UI layer for the Guard view.
 *
 * This file is a classic script (no module syntax) because Orca loads HTML
 * panels from a file:// URL. It owns layout, robots, the topology canvas,
 * replay controls and the safety summary. It never invents agent sessions,
 * topology nodes, metrics or security scores: everything comes from the
 * `OrcaFxGuardOps` data model, which is built from the real
 * `agents.list` / `phases.snapshot` / `audit.list` / `guard.status` payloads.
 *
 * If that data layer is absent the view says so and leaves the classic Guard
 * content in place. Pan/zoom and replay only touch data that the loaded
 * events can prove.
 */
;(function (global) {
  'use strict'

  const VERSION = 1

  const METRIC_DEFS = [
    { id: 'working', aliases: ['working', 'active', 'running'] },
    { id: 'done', aliases: ['done', 'completed', 'finished'] },
    { id: 'risk', aliases: ['risk', 'riskEvents', 'deniedEvents', 'riskBlocked', 'blocked', 'denied', 'riskOrBlocked', 'riskCount'] },
    {
      id: 'auditEvents',
      aliases: ['auditEvents', 'audit', 'events', 'auditCount']
    },
    { id: 'sessions', aliases: ['sessions', 'total', 'agents', 'count'] },
    { id: 'waiting', aliases: ['waiting', 'pending', 'needsAttention'] },
    { id: 'toolCalls', aliases: ['toolCalls', 'tools', 'tool_calls', 'toolCount'] },
    { id: 'dropped', aliases: ['dropped', 'droppedEvents', 'drop'] }
  ]

  const MESSAGES = {
    'zh-CN': {
      animationsOff: '关闭动效',
      animationsOn: '开启动效',
      metricsLabel: '全局指标',
      metricSessions: '会话',
      metricWorking: '执行中',
      metricDone: '已完成',
      metricWaiting: '等待',
      metricToolCalls: '工具调用',
      metricAuditEvents: '审计事件',
      metricRisk: '风险/拦截',
      metricDropped: '丢弃',
      search: '搜索 Agent / 会话 / 工作区',
      stateLabel: '状态',
      stateAll: '全部状态',
      stateWorking: '执行中',
      stateWaiting: '等待',
      stateDone: '已完成',
      stateError: '错误',
      stateBlocked: '拦截',
      stateRisk: '风险',
      stateOffline: '离线',
      stateIdle: '空闲',
      stateUnknown: '状态未知',
      workspaceLabel: '工作区',
      workspaceAll: '全部工作区',
      workbench: '会话视图',
      command: '指挥中心',
      overviewGraph: '实时拓扑',
      sessionGraph: '会话轨迹',
      fit: '适应',
      zoomIn: '放大',
      zoomOut: '缩小',
      nodeDetail: '节点详情',
      nodePick: '点击拓扑节点查看真实事件。',
      locateAudit: '定位审计记录',
      safety: '守卫中心',
      modeOff: '关闭',
      modeAudit: '仅审计',
      modeEnforce: '审计并拦截',
      modeOffNote: '守卫关闭：只显示已加载的历史审计，不记录新事件。',
      modeAuditNote: '仅审计：记录风险命中，但不会实际拦截任何工具调用。',
      modeEnforceNote: '审计并拦截：仅对 Claude Code 的工具调用生效，其他 Agent 只记录。',
      auditOnly: '审计记录',
      auditOnlyNote: '已记录，未拦截',
      risk: '风险命中',
      riskNote: '命中规则但未拦截',
      actualBlock: '实际拦截',
      actualBlockNote: 'enforce + Claude Code',
      rules: '规则',
      ruleOn: '已启用',
      ruleOff: '已关闭',
      ruleR1: '阻断灾难性删除 / 格式化命令',
      ruleR2: '记录读取凭据文件',
      ruleR3: '阻断发往终端的灾难性命令',
      coverage: '覆盖范围',
      coverageDeny: '可拦截 Agent',
      coverageObserve: '其他 Agent 只记录，不拦截',
      coverageSsh: 'SSH / WSL 未被钩子覆盖',
      coverageManual: '手动输入不触发',
      coverageApprovals: '不操作原生审批按钮',
      coverageExact: '会话与事件精确关联',
      coverageLinkFallback: '会话按终端哈希 / Agent+工作区关联',
      coverageFilePaths: '文件路径仅保留脱敏名',
      coverageSubAgents: '未识别子 Agent',
      coverageJournal: 'Journal 事件按真实会话 ID 归属',
      coverageJournalOff: 'Journal 账本已开启但读取不可用',
      coverageReplay: '历史仅限已加载事件',
      coverageUnknown: '覆盖信息暂不可用',
      source: '来源',
      sourceJournal: 'Journal',
      sourceExact: '精确',
      sourceUnavailable: '不可用',
      journalCount: 'Journal {n}',
      attention: '需要关注',
      noAttention: '没有需要关注的事件',
      health: '运行健康',
      healthAttention: '{n} 项需关注',
      healthClear: '无需关注',
      healthUnknown: '审计不可用，风险未知',
      healthPartial: '审计读取达到上限，可能还有更多',
      healthAria: '运行健康：{working} 执行中，{waiting} 等待，{done} 已完成，{attention} 需关注',
      attentionScopeAll: '全局',
      attentionScopeSelected: '当前会话',
      attentionScopeMixed: '当前会话 + 全局',
      viewAudit: '查看审计',
      focusSession: '前台会话',
      focusUnavailable: '无法确定前台会话',
      followForeground: '跟随前台会话',
      viewingSession: '正在查看',
      unnamedSession: '未命名会话',
      viewRequest: '查看请求详情',
      requestRecords: '请求记录',
      requestRecord: '请求',
      requestRecordsNote: '来自本地用量数据的真实请求轮次；不是工具调用。',
      requestRecordsCount: '{n} 条请求记录',
      requestGraphSlice: '图中显示最近 {shown} 条；完整记录见“该会话请求”与时间线。',
      model: '模型',
      tokens: 'Token',
      requestState: '请求状态',
      exactEventsCount: '{n} 条已关联事件',
      requestViewLoading: '正在加载该会话的请求记录…',
      requestViewUnavailable: '请求记录暂不可用：{reason}',
      requestViewEmpty: '该会话暂无请求记录',
      requestViewLoad: '加载该会话请求记录',
      requestViewRetry: '重试',
      noLinkedEvents: '该会话暂无已关联的工具/审批事件',
      journalOffHint: 'Journal 账本已关闭；可在 Orca 设置 → 插件 → FX for Orca 中开启「Journal 会话账本」。',
      unlinkedAudit: '{n} 条审计未归属',
      selectSession: '定位会话',
      viewRequests: '该会话请求',
      filterSession: '仅筛选该会话',
      timeline: '执行时间线',
      play: '播放',
      pause: '暂停',
      prev: '上一步',
      next: '下一步',
      live: '回到最新',
      speed: '速度',
      timelineEmpty: '该会话没有可回放的已加载事件。',
      historyUnavailable: '更早的历史不在已加载事件中，无法回放。',
      replayPosition: '{index} / {total}',
      dataUnavailable: '数据层不可用',
      dataUnavailableHint:
        'guard-ops.js 尚未加载；下方保留原有守卫与审计内容，未生成任何虚构的机器人、拓扑或指标。',
      dataFailed: '数据层构建失败',
      dataLoading: '正在连接 Guard 数据层…',
      noSessions: '没有可见的 Agent 会话。',
      noTopology: '该会话没有真实的拓扑节点。',
      mappingExact: '精确会话映射',
      mappingAgentWs: '按 Agent/工作区关联',
      mappingNone: '暂不支持精确会话映射',
      selected: '已选择',
      agent: 'Agent',
      sessionTitle: '会话',
      workspace: '工作区',
      duration: '时长',
      recent: '最近动作',
      eventAt: '时间',
      eventDetail: '事件',
      kind: '类型',
      auditFilter: '仅显示该会话',
      clearFilter: '清除筛选',
      toolTip: '工具',
      unknownAgent: '未知 Agent'
    },
    en: {
      animationsOff: 'Animations off',
      animationsOn: 'Animations on',
      metricsLabel: 'Global metrics',
      metricSessions: 'Sessions',
      metricWorking: 'Working',
      metricDone: 'Done',
      metricWaiting: 'Waiting',
      metricToolCalls: 'Tool calls',
      metricAuditEvents: 'Audit events',
      metricRisk: 'Risk / blocked',
      metricDropped: 'Dropped',
      search: 'Search agent / session / workspace',
      stateLabel: 'State',
      stateAll: 'All states',
      stateWorking: 'Working',
      stateWaiting: 'Waiting',
      stateDone: 'Done',
      stateError: 'Error',
      stateBlocked: 'Blocked',
      stateRisk: 'Risk',
      stateOffline: 'Offline',
      stateIdle: 'Idle',
      stateUnknown: 'State unknown',
      workspaceLabel: 'Workspace',
      workspaceAll: 'All workspaces',
      workbench: 'Sessions',
      command: 'Command center',
      overviewGraph: 'Live topology',
      sessionGraph: 'Session trace',
      fit: 'Fit',
      zoomIn: 'Zoom in',
      zoomOut: 'Zoom out',
      nodeDetail: 'Node details',
      nodePick: 'Select a topology node to inspect its real event.',
      locateAudit: 'Locate audit record',
      safety: 'Guard center',
      modeOff: 'Off',
      modeAudit: 'Audit only',
      modeEnforce: 'Audit and enforce',
      modeOffNote: 'Guard is off: loaded history is shown; new events are not recorded.',
      modeAuditNote: 'Audit only: risks are recorded but no tool call is actually blocked.',
      modeEnforceNote:
        'Audit and enforce: only Claude Code tool calls can be blocked; other agents are observed.',
      auditOnly: 'Audit records',
      auditOnlyNote: 'Recorded, not blocked',
      risk: 'Risk hits',
      riskNote: 'Rule hit, not blocked',
      actualBlock: 'Actual blocks',
      actualBlockNote: 'enforce + Claude Code',
      rules: 'Rules',
      ruleOn: 'On',
      ruleOff: 'Off',
      ruleR1: 'Block catastrophic delete / format commands',
      ruleR2: 'Record credential-file reads',
      ruleR3: 'Block catastrophic terminal sends',
      coverage: 'Coverage',
      coverageDeny: 'Can deny',
      coverageObserve: 'Other agents are observed only',
      coverageSsh: 'SSH / WSL is not hooked',
      coverageManual: 'Manual input does not trigger',
      coverageApprovals: 'Native approval buttons are untouched',
      coverageExact: 'Sessions link to events exactly',
      coverageLinkFallback: 'Sessions link by terminal hash / agent + workspace',
      coverageFilePaths: 'File paths keep redacted basenames only',
      coverageSubAgents: 'Subagents are not identified',
      coverageJournal: 'Journal events map to the real session id',
      coverageJournalOff: 'Journal ledger is on but the read is unavailable',
      coverageReplay: 'History is limited to loaded events',
      coverageUnknown: 'Coverage is not available yet',
      source: 'Source',
      sourceJournal: 'Journal',
      sourceExact: 'exact',
      sourceUnavailable: 'unavailable',
      journalCount: 'Journal {n}',
      attention: 'Needs attention',
      noAttention: 'Nothing needs attention',
      health: 'Run health',
      healthAttention: '{n} need attention',
      healthClear: 'All clear',
      healthUnknown: 'Audit unavailable; risk unknown',
      healthPartial: 'Audit read reached its limit; more may exist',
      healthAria: 'Run health: {working} working, {waiting} waiting, {done} done, {attention} need attention',
      attentionScopeAll: 'global',
      attentionScopeSelected: 'selected session',
      attentionScopeMixed: 'selected session + global',
      viewAudit: 'View audit',
      focusSession: 'Focused session',
      focusUnavailable: 'Foreground session unavailable',
      followForeground: 'Follow foreground session',
      viewingSession: 'Viewing',
      unnamedSession: 'Unnamed session',
      viewRequest: 'View request details',
      requestRecords: 'Request records',
      requestRecord: 'Request',
      requestRecordsNote: 'Real request turns from local usage data; not tool calls.',
      requestRecordsCount: '{n} request records',
      requestGraphSlice: 'Showing the newest {shown} in the graph; see “Session requests” and the timeline for all records.',
      model: 'Model',
      tokens: 'Tokens',
      requestState: 'Request state',
      exactEventsCount: '{n} linked events',
      requestViewLoading: 'Loading this session’s request records…',
      requestViewUnavailable: 'Request records are unavailable: {reason}',
      requestViewEmpty: 'This session has no request records',
      requestViewLoad: 'Load this session’s request records',
      requestViewRetry: 'Retry',
      noLinkedEvents: 'No linked tool or approval events for this session yet',
      journalOffHint: 'The Journal ledger is off; enable “Journal session ledger” in Orca Settings → Plugins → FX for Orca.',
      unlinkedAudit: '{n} audit events are unattributed',
      selectSession: 'Show session',
      viewRequests: 'Session requests',
      filterSession: 'Filter audit to this session',
      timeline: 'Execution timeline',
      play: 'Play',
      pause: 'Pause',
      prev: 'Previous',
      next: 'Next',
      live: 'Back to live',
      speed: 'Speed',
      timelineEmpty: 'No loaded events can replay for this session.',
      historyUnavailable: 'History beyond the loaded events is unavailable.',
      replayPosition: '{index} / {total}',
      dataUnavailable: 'Data layer unavailable',
      dataUnavailableHint:
        'guard-ops.js has not loaded; the classic Guard and audit content stays below and no robots, topology or metrics were invented.',
      dataFailed: 'The data layer failed to build a model',
      dataLoading: 'Connecting to the Guard data layer…',
      noSessions: 'No visible agent sessions.',
      noTopology: 'This session has no real topology nodes.',
      mappingExact: 'Exact session mapping',
      mappingAgentWs: 'Related by agent / workspace',
      mappingNone: 'Exact session mapping is unavailable',
      selected: 'Selected',
      agent: 'Agent',
      sessionTitle: 'Session',
      workspace: 'Workspace',
      duration: 'Duration',
      recent: 'Recent action',
      eventAt: 'Time',
      eventDetail: 'Event',
      kind: 'Kind',
      auditFilter: 'Show this session only',
      clearFilter: 'Clear filter',
      toolTip: 'Tools',
      unknownAgent: 'Unknown agent'
    }
  }

  function normalizeLanguage(value) {
    return String(value || '').toLowerCase().indexOf('en') === 0 ? 'en' : 'zh-CN'
  }

  function message(language, key, vars) {
    const table = MESSAGES[normalizeLanguage(language)] || MESSAGES['zh-CN']
    let text = table[key] != null ? table[key] : MESSAGES['zh-CN'][key]
    if (text == null) return key
    if (vars) {
      for (const name of Object.keys(vars)) {
        text = text.replace('{' + name + '}', String(vars[name]))
      }
    }
    return text
  }

  function finite(value) {
    return typeof value === 'number' && Number.isFinite(value)
  }

  function countOf(value) {
    if (finite(value)) return Math.max(0, Math.round(value))
    if (typeof value === 'boolean') return value ? 1 : 0
    return 0
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value))
  }

  function pad2(value) {
    return value < 10 ? '0' + value : String(value)
  }

  function formatClock(value) {
    if (!finite(value) || value <= 0) return '—'
    const date = new Date(value)
    return pad2(date.getHours()) + ':' + pad2(date.getMinutes()) + ':' + pad2(date.getSeconds())
  }

  function formatDate(value) {
    if (!finite(value) || value <= 0) return '—'
    const date = new Date(value)
    return (
      date.getFullYear() +
      '-' +
      pad2(date.getMonth() + 1) +
      '-' +
      pad2(date.getDate()) +
      ' ' +
      formatClock(value)
    )
  }

  function formatDuration(ms) {
    if (!finite(ms) || ms < 0) return '—'
    const total = Math.floor(ms / 1000)
    const hours = Math.floor(total / 3600)
    const minutes = Math.floor((total % 3600) / 60)
    const seconds = total % 60
    if (hours > 0) return hours + 'h ' + pad2(minutes) + 'm'
    if (minutes > 0) return minutes + 'm ' + pad2(seconds) + 's'
    return seconds + 's'
  }

  function escapeAttr(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
  }

  function element(doc, tag, className, text) {
    const node = doc.createElement(tag)
    if (className) node.className = className
    if (text != null) node.textContent = String(text)
    return node
  }

  function svgElement(doc, tag, className) {
    const node = doc.createElementNS('http://www.w3.org/2000/svg', tag)
    if (className) node.setAttribute('class', className)
    return node
  }

  function normalizeState(value) {
    const raw = String(value == null ? '' : value).toLowerCase()
    if (!raw) return 'idle'
    if (
      raw === 'working' ||
      raw === 'tool' ||
      raw === 'running' ||
      raw === 'active' ||
      raw === 'busy'
    ) {
      return 'working'
    }
    if (raw === 'waiting' || raw === 'pending' || raw === 'permission' || raw === 'approval') {
      return 'waiting'
    }
    if (
      raw === 'done' ||
      raw === 'completed' ||
      raw === 'complete' ||
      raw === 'success' ||
      raw === 'ok'
    ) {
      return 'done'
    }
    if (
      raw === 'blocked' ||
      raw === 'guard-deny' ||
      raw === 'denied' ||
      raw === 'deny'
    ) {
      return 'blocked'
    }
    if (raw === 'risk' || raw === 'risky' || raw === 'rule-hit') return 'risk'
    if (raw === 'error' || raw === 'failed' || raw === 'failure') return 'error'
    if (raw === 'offline' || raw === 'disconnected' || raw === 'stopped') return 'offline'
    if (raw === 'prompt') return 'working'
    if (raw === 'idle' || raw === 'monitoring') return 'idle'
    return 'idle'
  }

  function stateLabel(language, value) {
    const state = normalizeState(value)
    const key = {
      working: 'stateWorking',
      waiting: 'stateWaiting',
      done: 'stateDone',
      error: 'stateError',
      risk: 'stateRisk',
      blocked: 'stateBlocked',
      offline: 'stateOffline',
      idle: 'stateIdle'
    }[state]
    return message(language, key)
  }

  function normalizeSession(raw, index, tools) {
    const source = raw && typeof raw === 'object' ? raw : {}
    const meta = source.meta && typeof source.meta === 'object' ? source.meta : {}
    const id =
      source.id != null
        ? String(source.id)
        : source.sessionId != null
          ? String(source.sessionId)
          : source.terminal != null
            ? String(source.terminal)
            : 'session-' + index
    const startedAt = finite(source.stateStartedAt)
      ? source.stateStartedAt
      : finite(source.startedAt)
        ? source.startedAt
        : finite(source.at)
          ? source.at
          : finite(source.since)
            ? source.since
            : null
    const toolNames = Array.isArray(source.tools)
      ? source.tools.filter((tool) => typeof tool === 'string' && tool)
      : Array.isArray(source.recentTools)
        ? source.recentTools.filter((tool) => typeof tool === 'string' && tool)
        : Array.isArray(tools)
          ? tools.filter((tool) => typeof tool === 'string' && tool)
          : []
    return {
      id,
      agent: source.agent != null ? String(source.agent) : null,
      title:
        source.title != null
          ? String(source.title)
          : source.sessionTitle != null
            ? String(source.sessionTitle)
            : source.name != null
              ? String(source.name)
              : null,
      workspace:
        source.workspaceName != null
          ? String(source.workspaceName)
          : source.workspace != null
            ? String(source.workspace)
            : source.ws != null
              ? String(source.ws)
              : source.workspaceId != null
                ? String(source.workspaceId)
                : null,
      workspaceId:
        source.workspaceId != null
          ? String(source.workspaceId)
          : source.ws != null
            ? String(source.ws)
            : null,
      state: normalizeState(
        source.state != null
          ? source.state
          : source.phase != null
            ? source.phase
            : source.current
      ),
      stateKnown:
        source.stateKnown === true ||
        (source.stateKnown === undefined && source.state != null && source.state !== ''),
      startedAt,
      durationMs: finite(source.durationMs)
        ? source.durationMs
        : finite(source.duration)
          ? source.duration
          : finite(meta.runningMs)
            ? meta.runningMs
            : null,
      recent:
        source.recentAction != null
          ? String(source.recentAction)
          : source.recent != null
            ? String(source.recent)
            : source.lastAction != null
              ? String(source.lastAction)
              : source.detail != null
                ? String(source.detail)
                : null,
      terminal: source.terminal != null ? String(source.terminal) : null,
      tools: toolNames,
      toolCalls: countOf(
        source.toolCount != null ? source.toolCount : source.toolCalls != null ? source.toolCalls : 0
      ),
      journalEvents: countOf(
        source.journalEventCount != null ? source.journalEventCount : meta.journalEventCount
      ),
      journalTotal: countOf(
        source.journalTotal != null ? source.journalTotal : meta.journalTotal
      ),
      journalTruncated:
        source.journalTruncated === true || meta.journalTruncated === true,
      requestTurns: countOf(source.requestTurns),
      requestFirstAt: finite(source.requestFirstAt) ? source.requestFirstAt : null,
      requestLastAt: finite(source.requestLastAt) ? source.requestLastAt : null,
      requestFallback: source.requestFallback === true,
      requestEmpty: source.requestEmpty === true,
      requestUnavailable:
        source.requestUnavailable != null ? String(source.requestUnavailable) : null,
      requestTruncated: source.requestTruncated === true,
      requestView: Boolean(meta.requestView === true || source.requestView === true),
      focus: source.focus === true || meta.focus === true,
      mapping: source.mapping != null ? String(source.mapping) : null,
      // Only `agents.list[].sessionId` (or a journal id with the same shape)
      // may be used to open that session's Requests. Terminal hashes and
      // `session-<index>` fallbacks are not real session ids.
      realSessionId:
        source.realSessionId != null
          ? String(source.realSessionId)
          : meta.realSessionId != null
            ? String(meta.realSessionId)
            : null,
      raw: source
    }
  }

  function auditEventsOf(payload) {
    if (Array.isArray(payload)) return payload
    if (!payload || typeof payload !== 'object') return []
    if (Array.isArray(payload.events)) return payload.events
    if (Array.isArray(payload.items)) return payload.items
    return []
  }

  function modelAuditEvents(model, payload) {
    if (model && Array.isArray(model.auditEvents)) return model.auditEvents
    const fromModel = auditEventsOf(model && model.audit)
    if (fromModel.length) return fromModel
    return auditEventsOf(payload && payload.audit)
  }

  function normalizeSessions(model) {
    const raw =
      model && Array.isArray(model.sessions)
        ? model.sessions
        : model && Array.isArray(model.agents)
          ? model.agents
          : []
    const toolMap = new Map()
    const events = []
    if (model && Array.isArray(model.rawTimeline)) events.push(...model.rawTimeline)
    if (model && Array.isArray(model.timeline)) events.push(...model.timeline)
    for (const event of events) {
      if (!event || !event.sessionId || !event.tool) continue
      const key = String(event.sessionId)
      const list = toolMap.get(key) || []
      if (list.indexOf(event.tool) === -1) list.push(event.tool)
      toolMap.set(key, list)
    }
    return raw.map((session, index) =>
      normalizeSession(session, index, toolMap.get(String(session && session.id)) || [])
    )
  }

  function metricValue(model, payload, sessions, def) {
    const sources = [model && model.metrics, model && model.stats]
    for (const metrics of sources) {
      if (Array.isArray(metrics)) {
        for (const item of metrics) {
          if (!item || typeof item !== 'object') continue
          const id = item.id != null ? item.id : item.key
          if (def.aliases.indexOf(id) === -1) continue
          return countOf(item.value != null ? item.value : item.count)
        }
      } else if (metrics && typeof metrics === 'object') {
        for (const key of def.aliases) {
          if (Object.prototype.hasOwnProperty.call(metrics, key)) {
            return countOf(metrics[key])
          }
        }
      }
    }

    /* Only real, already-loaded data is used as a fallback. Nothing is
     * estimated or scaled. */
    if (def.id === 'sessions') return sessions.length
    if (def.id === 'working') return sessions.filter((item) => item.state === 'working').length
    if (def.id === 'done') return sessions.filter((item) => item.state === 'done').length
    if (def.id === 'waiting') return sessions.filter((item) => item.state === 'waiting').length
    if (def.id === 'risk') {
      return sessions.filter((item) => item.state === 'blocked' || item.state === 'error').length
    }
    if (def.id === 'toolCalls') {
      return sessions.reduce((sum, item) => sum + (finite(item.toolCalls) ? item.toolCalls : 0), 0)
    }
    if (def.id === 'auditEvents') return modelAuditEvents(model, payload).length
    if (def.id === 'dropped') {
      const audit = model && model.audit && typeof model.audit === 'object' ? model.audit : null
      const payloadAudit =
        payload && payload.audit && !Array.isArray(payload.audit) ? payload.audit : null
      const guardAudit =
        payload && payload.guard && payload.guard.audit ? payload.guard.audit : null
      for (const source of [audit, payloadAudit, guardAudit]) {
        if (!source) continue
        if (finite(source.dropped)) return countOf(source.dropped)
      }
      return 0
    }
    return 0
  }

  function resolvedMode(guard, model) {
    if (model && model.safety && typeof model.safety.mode === 'string') {
      const value = model.safety.mode.toLowerCase()
      if (value === 'off' || value === 'audit' || value === 'enforce') return value
    }
    if (!guard || typeof guard !== 'object') return null
    const raw =
      guard.mode != null
        ? guard.mode
        : guard.guardMode != null
          ? guard.guardMode
          : guard.settings && guard.settings.guardMode != null
            ? guard.settings.guardMode
            : null
    if (raw === 'off' || raw === 'audit' || raw === 'enforce') return raw
    return null
  }

  function rulesFromGuard(guard, model) {
    if (model && model.safety && Array.isArray(model.safety.rules)) {
      return model.safety.rules
        .filter((rule) => rule && typeof rule === 'object')
        .map((rule) => ({
          id: String(rule.id != null ? rule.id : rule.rule != null ? rule.rule : 'R'),
          enabled: rule.enabled !== false,
          label: rule.label != null ? String(rule.label) : null
        }))
    }
    const status = guard && typeof guard === 'object' ? guard : {}
    const raw = status.rules || (status.settings && status.settings.rules) || null
    const entries = []
    if (Array.isArray(raw)) {
      for (const item of raw) {
        if (typeof item === 'string') {
          entries.push({ id: item, enabled: true, label: null })
          continue
        }
        if (!item || typeof item !== 'object') continue
        const id = item.id != null ? item.id : item.rule != null ? item.rule : item.name
        if (!id) continue
        entries.push({
          id: String(id),
          enabled: item.enabled !== false,
          label: item.label != null ? String(item.label) : null
        })
      }
    } else if (raw && typeof raw === 'object') {
      for (const id of Object.keys(raw)) {
        if (!/^R\d+$/i.test(id)) continue
        entries.push({ id, enabled: raw[id] !== false, label: null })
      }
    }
    if (entries.length) return entries
    const settings = (status.settings && status.settings) || {}
    const pairs = [
      ['R1', settings.guardShell],
      ['R2', settings.guardSecrets],
      ['R3', settings.terminalGuard]
    ]
    return pairs
      .filter((pair) => pair[1] !== undefined)
      .map((pair) => ({ id: pair[0], enabled: pair[1] !== false, label: null }))
  }

  function ruleText(language, rule) {
    if (rule.label) return rule.label
    const key = { R1: 'ruleR1', R2: 'ruleR2', R3: 'ruleR3' }[String(rule.id).toUpperCase()]
    return key ? message(language, key) : String(rule.id)
  }

  function coverageFrom(guard, model) {
    const merged = {}
    const sources = [
      guard && guard.coverage,
      model && model.coverage,
      model && model.safety && model.safety.coverage
    ]
    for (const source of sources) {
      if (!source || typeof source !== 'object') continue
      Object.assign(merged, source)
    }
    return Object.keys(merged).length ? merged : null
  }

  function safetyCounts(model, sessions, auditEvents) {
    const counts =
      model && model.safety && model.safety.counts && typeof model.safety.counts === 'object'
        ? model.safety.counts
        : {}
    const pick = (names, fallback) => {
      for (const name of names) {
        if (finite(counts[name])) return countOf(counts[name])
      }
      return fallback
    }
    const denied = auditEvents.filter((event) => event && event.decision === 'deny').length
    const risk = auditEvents.filter(
      (event) =>
        event &&
        event.decision !== 'deny' &&
        (event.rule != null || event.decision === 'error')
    ).length
    const observed = auditEvents.filter(
      (event) => event && (event.decision === 'observe' || event.decision === 'allow')
    ).length
    const stats =
      model && model.stats && typeof model.stats === 'object' ? model.stats : {}
    return {
      auditOnly: pick(
        ['auditOnly', 'observed', 'records'],
        finite(stats.auditEvents) ? countOf(stats.auditEvents) : observed
      ),
      risk: pick(
        ['risk', 'riskHits', 'ruleHits', 'riskEvents'],
        finite(stats.riskEvents) ? countOf(stats.riskEvents) : risk
      ),
      blocked: pick(
        ['blocked', 'blocks', 'denied', 'deniedEvents'],
        finite(stats.deniedEvents) ? countOf(stats.deniedEvents) : denied
      ),
      sessionsUnderRisk: sessions.filter(
        (session) => session.state === 'blocked' || session.state === 'error'
      ).length
    }
  }

  function mappingInfo(model, sessions, payload) {
    const mapping = model && model.mapping
    if (mapping && typeof mapping === 'object') {
      if (mapping.supported === false) return { kind: 'none', exact: false }
      if (mapping.exact === true) return { kind: 'exact', exact: true }
      return { kind: 'agent-ws', exact: false }
    }
    if (typeof mapping === 'string') {
      const value = mapping.toLowerCase()
      if (value === 'exact' || value === 'session') return { kind: 'exact', exact: true }
      if (value === 'none' || value === 'unsupported') return { kind: 'none', exact: false }
      return { kind: 'agent-ws', exact: false }
    }
    const coverage =
      model && model.coverage && typeof model.coverage === 'object'
        ? model.coverage
        : payload && payload.guard && payload.guard.coverage
          ? payload.guard.coverage
          : null
    if (coverage) {
      const note = Array.isArray(coverage.notes) && coverage.notes.length ? coverage.notes[0] : null
      if (coverage.sessionMapping === false) return { kind: 'none', exact: false, note }
      if (coverage.sessionMapping === true) return { kind: 'exact', exact: true, note }
      if (coverage.exactSessionLink === true) return { kind: 'exact', exact: true, note }
      if (coverage.exactSessionLink === false) {
        const anyMapped = sessions.some(
          (session) => session.mapping && session.mapping !== 'unmapped'
        )
        return { kind: anyMapped ? 'agent-ws' : 'none', exact: false, note }
      }
    }
    if (sessions.length && sessions.every((session) => session.terminal || session.title)) {
      return { kind: 'exact', exact: true }
    }
    return { kind: 'agent-ws', exact: false }
  }

  function mappingText(language, mapping) {
    if (mapping.kind === 'none') return message(language, 'mappingNone')
    if (mapping.kind === 'exact') return message(language, 'mappingExact')
    return message(language, 'mappingAgentWs')
  }
  function attentionFor(model, auditEvents, selected, sessions, language, options) {
    const limit =
      options && Number.isFinite(options.limit)
        ? Math.max(0, Math.floor(options.limit))
        : 6
    const capped = (list) => (limit <= 0 ? [] : list.slice(-limit))
    const sessionList = Array.isArray(sessions) ? sessions : []
    const linkedSessionId = (event) => {
      if (!event) return null
      if (event.sessionId != null) return String(event.sessionId)
      if (event.terminal) {
        const match = sessionList.find(
          (session) => session && session.terminal === event.terminal
        )
        if (match) return match.id
      }
      if (event.ws && event.agent) {
        const matches = sessionList.filter(
          (session) =>
            session &&
            session.workspaceId === event.ws &&
            session.agent === event.agent
        )
        if (matches.length === 1) return matches[0].id
      }
      return null
    }
    const source = model && Array.isArray(model.attention) ? model.attention : null
    if (source) {
      return source
        .filter((item) => item && typeof item === 'object')
        .filter((item) => {
          if (!selected) return true
          if (item.sessionId == null && item.terminal == null && item.ws == null) return true
          if (item.sessionId != null && String(item.sessionId) === selected.id) return true
          if (item.terminal != null && selected.terminal && String(item.terminal) === selected.terminal) {
            return true
          }
          if (
            item.ws != null &&
            selected.workspace &&
            String(item.ws) === selected.workspace &&
            (item.agent == null || item.agent === selected.agent)
          ) {
            return true
          }
          return false
        })
        .map((item, index) => ({
          id: item.id != null ? String(item.id) : 'attention-' + index,
          level:
            item.level === 'block' || item.level === 'blocked'
              ? 'block'
              : item.level === 'error' || item.level === 'risk'
                ? 'risk'
                : 'info',
          text:
            item.text != null
              ? String(item.text)
              : item.summary != null
                ? String(item.summary)
                : item.title != null
                  ? String(item.title)
                  : '—',
          at: finite(item.at) ? item.at : null,
          auditKey: item.auditKey != null ? String(item.auditKey) : null,
          sessionId: item.sessionId != null ? String(item.sessionId) : null
        }))
    }

    const modelEvents = model && Array.isArray(model.rawTimeline)
      ? model.rawTimeline
      : model && Array.isArray(model.timeline)
        ? model.timeline
        : null
    if (modelEvents) {
      const risky = (event) =>
        event &&
        !(event.meta && event.meta.source === 'request') &&
        (event.status === 'denied' ||
          event.status === 'risk' ||
          event.status === 'error' ||
          event.decision === 'deny' ||
          event.decision === 'error')
      // The list is global by default. When a session is selected its events
      // stay first-class, but deny/error events from other sessions (including
      // unmapped audit records) must stay visible and keep their audit link.
      const scopedModel = modelEvents.filter((event) => {
        if (!selected) return true
        if (event.sessionId != null && String(event.sessionId) === selected.id) return true
        return risky(event)
      })
      return capped(scopedModel.filter(risky))
        .reverse()
        .map((event, index) => ({
          id: 'model-attention-' + index,
          level: event.status === 'denied' || event.decision === 'deny' ? 'block' : 'risk',
          text:
            event.summary ||
            event.detail ||
            event.label ||
            event.tool ||
            event.rule ||
            message(language, 'risk'),
          at: finite(event.at) ? event.at : null,
          auditKey:
            finite(event.at) &&
            (event.decision != null ||
              (event.meta && event.meta.source === 'audit') ||
              (event.id && String(event.id).indexOf('audit:') === 0))
              ? String(event.at) +
                '|' +
                (event.terminal || '') +
                '|' +
                (event.tool || event.kind || '') +
                '|' +
                (event.rule || '')
              : null,
          sessionId: event.sessionId != null ? String(event.sessionId) : null
        }))
    }
    const scoped = auditEvents.filter((event) => {
      if (!selected) return true
      if (event.decision === 'deny' || event.decision === 'error') return true
      if (event.terminal && selected.terminal) return event.terminal === selected.terminal
      if (event.ws && selected.workspaceId) {
        return (
          event.ws === selected.workspaceId &&
          (!event.agent || event.agent === selected.agent)
        )
      }
      if (event.agent && selected.agent) return event.agent === selected.agent
      return false
    })
    return capped(
      scoped.filter(
        (event) =>
          event &&
          (event.decision === 'deny' ||
            event.decision === 'error' ||
            (event.rule != null && event.decision === 'observe'))
      )
    )
      .reverse()
      .map((event, index) => ({
        id: 'audit-attention-' + index,
        level: event.decision === 'deny' ? 'block' : 'risk',
        text:
          (event.summary != null && event.summary) ||
          (event.tool != null ? String(event.tool) : '') ||
          (event.rule != null ? String(event.rule) : message(language, 'risk')),
        at: finite(event.at) ? event.at : null,
        auditKey:
          event.at != null
            ? String(event.at) +
              '|' +
              (event.terminal || '') +
              '|' +
              (event.tool || '') +
              '|' +
              (event.rule || '')
            : null,
        // Audit records carry no real session id. Link only when the terminal
        // hash or a unique agent + workspace pair proves one; otherwise leave
        // it unmapped (the audit row itself is still navigable).
        sessionId: linkedSessionId(event)
      }))
  }

  function normalizeTopology(raw) {
    if (!raw || typeof raw !== 'object') return { nodes: [], edges: [] }
    const nodes = Array.isArray(raw.nodes)
      ? raw.nodes
          .filter((node) => node && typeof node === 'object')
          .map((node, index) => {
            const meta = node.meta && typeof node.meta === 'object' ? node.meta : {}
            const type = node.type != null ? String(node.type) : node.kind != null ? String(node.kind) : null
            const source =
              meta.source != null
                ? String(meta.source)
                : node.source != null
                  ? String(node.source)
                  : null
            const auditKey =
              meta.auditKey != null
                ? String(meta.auditKey)
                : node.auditKey != null
                  ? String(node.auditKey)
                  : node.auditId != null
                    ? String(node.auditId)
                    : source === 'audit' && finite(node.at)
                      ? String(node.at) +
                        '|' +
                        (meta.terminal || '') +
                        '|' +
                        (meta.tool || '') +
                        '|' +
                        (meta.rule || '')
                      : null
            return {
              id: node.id != null ? String(node.id) : 'node-' + index,
              label:
                node.label != null
                  ? String(node.label)
                  : node.title != null
                    ? String(node.title)
                    : node.name != null
                      ? String(node.name)
                      : node.id != null
                        ? String(node.id)
                        : 'node-' + index,
              kind: type,
              type,
              meta,
              state: normalizeState(
                node.status != null ? node.status : node.state != null ? node.state : node.current
              ),
              agent:
                meta.agent != null
                  ? String(meta.agent)
                  : node.agent != null
                    ? String(node.agent)
                    : null,
              at: finite(node.at) ? node.at : null,
              detail:
                node.detail != null
                  ? String(node.detail)
                  : node.summary != null
                    ? String(node.summary)
                    : null,
              eventId:
                type !== 'session'
                  ? node.id != null
                    ? String(node.id)
                    : null
                  : node.eventId != null
                    ? String(node.eventId)
                    : null,
              auditKey,
              terminal: meta.terminal != null ? String(meta.terminal) : null,
              rule: meta.rule != null ? String(meta.rule) : null,
              source,
              tool:
                meta.tool != null
                  ? String(meta.tool)
                  : node.tool != null
                    ? String(node.tool)
                    : null,
              x: finite(node.x) ? node.x : null,
              y: finite(node.y) ? node.y : null
            }
          })
      : []
    const ids = new Set(nodes.map((node) => node.id))
    const edges = Array.isArray(raw.edges)
      ? raw.edges
          .filter((edge) => edge && typeof edge === 'object')
          .map((edge, index) => ({
            id: edge.id != null ? String(edge.id) : 'edge-' + index,
            from:
              edge.from != null
                ? String(edge.from)
                : edge.source != null
                  ? String(edge.source)
                  : null,
            to:
              edge.to != null
                ? String(edge.to)
                : edge.target != null
                  ? String(edge.target)
                  : null,
            state: normalizeState(edge.state != null ? edge.state : edge.status),
            active: edge.active === true,
            label: edge.label != null ? String(edge.label) : null
          }))
          .filter((edge) => edge.from && edge.to && ids.has(edge.from) && ids.has(edge.to))
      : []
    return { nodes, edges, graph: raw.graph && typeof raw.graph === 'object' ? raw.graph : null }
  }

  const NODE_WIDTH = 132
  const NODE_HEIGHT = 38
  const LAYOUT_GAP_X = 20
  const LAYOUT_GAP_Y = 34
  const LAYOUT_MARGIN = 14

  function layoutTopology(topology, canvasWidth) {
    const nodes = topology.nodes.map((node) => Object.assign({}, node))
    if (!nodes.length) return { nodes, edges: topology.edges, width: 320, height: 180 }
    const positioned = nodes.every((node) => finite(node.x) && finite(node.y))
    if (positioned) {
      const xs = nodes.map((node) => node.x)
      const ys = nodes.map((node) => node.y)
      const normalized = Math.max.apply(null, xs) <= 1 && Math.max.apply(null, ys) <= 1
      const spanX = normalized ? 1 : Math.max.apply(null, xs) - Math.min.apply(null, xs)
      const spanY = normalized ? 1 : Math.max.apply(null, ys) - Math.min.apply(null, ys)
      const availableW = 640 - LAYOUT_MARGIN * 2 - NODE_WIDTH
      const availableH = 360 - LAYOUT_MARGIN * 2 - NODE_HEIGHT
      for (const node of nodes) {
        const rx = normalized ? node.x : spanX ? (node.x - Math.min.apply(null, xs)) / spanX : 0.5
        const ry = normalized ? node.y : spanY ? (node.y - Math.min.apply(null, ys)) / spanY : 0.5
        node.cx = LAYOUT_MARGIN + NODE_WIDTH / 2 + rx * availableW
        node.cy = LAYOUT_MARGIN + NODE_HEIGHT / 2 + ry * availableH
      }
      return { nodes, edges: topology.edges, width: 640, height: 360 }
    }

    // A small set of direct session relationships reads as a hub on wide panels.
    const session = nodes.find((node) => node.type === 'session')
    if (
      canvasWidth >= 480 && session && nodes.length >= 3 && nodes.length <= 7 &&
      topology.edges.length === nodes.length - 1 &&
      new Set(topology.edges.filter((edge) => edge.from === session.id).map((edge) => edge.to)).size === nodes.length - 1
    ) {
      const width = 560
      const height = 300
      session.cx = width / 2
      session.cy = height / 2
      const children = nodes.filter((node) => node !== session)
      const leftCount = Math.floor(children.length / 2)
      children.forEach((node, index) => {
        const left = index < leftCount
        const row = left ? index : index - leftCount
        const rows = left ? leftCount : children.length - leftCount
        node.cx = left ? 90 : width - 90
        node.cy = height / 2 + (row - (rows - 1) / 2) * (NODE_HEIGHT + LAYOUT_GAP_Y)
      })
      return { nodes, edges: topology.edges, width, height }
    }
    const depth = new Map(nodes.map((node) => [node.id, 0]))
    const incoming = new Map(nodes.map((node) => [node.id, 0]))
    for (const edge of topology.edges) {
      incoming.set(edge.to, (incoming.get(edge.to) || 0) + 1)
    }
    const hasEdges = topology.edges.length > 0
    if (hasEdges) {
      for (let pass = 0; pass < nodes.length; pass += 1) {
        let changed = false
        for (const edge of topology.edges) {
          const next = Math.min(nodes.length, (depth.get(edge.from) || 0) + 1)
          if (next > (depth.get(edge.to) || 0)) {
            depth.set(edge.to, next)
            changed = true
          }
        }
        if (!changed) break
      }
    }

    if (!hasEdges) {
      const columns = nodes.length <= 2 ? nodes.length : 2
      const rows = Math.ceil(nodes.length / columns)
      const width =
        LAYOUT_MARGIN * 2 + Math.max(1, columns) * NODE_WIDTH + Math.max(0, columns - 1) * LAYOUT_GAP_X
      nodes.forEach((node, index) => {
        const column = index % columns
        const row = Math.floor(index / columns)
        const rowCount = Math.min(columns, nodes.length - row * columns)
        const rowWidth =
          rowCount * NODE_WIDTH + Math.max(0, rowCount - 1) * LAYOUT_GAP_X
        const startX = (width - rowWidth) / 2
        node.cx = startX + NODE_WIDTH / 2 + column * (NODE_WIDTH + LAYOUT_GAP_X)
        node.cy = LAYOUT_MARGIN + NODE_HEIGHT / 2 + row * (NODE_HEIGHT + LAYOUT_GAP_Y)
      })
      const height =
        LAYOUT_MARGIN * 2 + Math.max(1, rows) * NODE_HEIGHT + Math.max(0, rows - 1) * LAYOUT_GAP_Y
      return { nodes, edges: topology.edges, width: Math.max(280, width), height: Math.max(160, height) }
    }

    /* Vertical execution flow: time runs downward, sibling branches spread
     * sideways. It fits a narrow sidebar far better than a left-to-right DAG. */
    const groups = new Map()
    for (const node of nodes) {
      const level = depth.get(node.id) || 0
      if (!groups.has(level)) groups.set(level, [])
      groups.get(level).push(node)
    }
    const levels = Array.from(groups.keys()).sort((a, b) => a - b)
    const maxColumns = Math.max.apply(null, levels.map((level) => groups.get(level).length))
    const width =
      LAYOUT_MARGIN * 2 + maxColumns * NODE_WIDTH + Math.max(0, maxColumns - 1) * LAYOUT_GAP_X
    const height =
      LAYOUT_MARGIN * 2 + levels.length * NODE_HEIGHT + Math.max(0, levels.length - 1) * LAYOUT_GAP_Y
    levels.forEach((level, levelIndex) => {
      const group = groups.get(level)
      const rowWidth =
        group.length * NODE_WIDTH + Math.max(0, group.length - 1) * LAYOUT_GAP_X
      const startX = (width - rowWidth) / 2
      group.forEach((node, columnIndex) => {
        node.cx = startX + NODE_WIDTH / 2 + columnIndex * (NODE_WIDTH + LAYOUT_GAP_X)
        node.cy = LAYOUT_MARGIN + NODE_HEIGHT / 2 + levelIndex * (NODE_HEIGHT + LAYOUT_GAP_Y)
      })
    })
    return {
      nodes,
      edges: topology.edges,
      width: Math.max(280, width),
      height: Math.max(160, height)
    }
  }

  function edgePath(from, to) {
    const x1 = from.cx
    const y1 = from.cy
    const x2 = to.cx
    const y2 = to.cy
    if (Math.abs(x2 - x1) > Math.abs(y2 - y1)) {
      const middle = (x1 + x2) / 2
      return (
        'M ' + x1 + ' ' + y1 +
        ' C ' + middle + ' ' + y1 + ', ' + middle + ' ' + y2 + ', ' + x2 + ' ' + y2
      )
    }
    const bend = Math.sign(y2 - y1) * Math.max(16, Math.abs(y2 - y1) / 2)
    return (
      'M ' + x1 + ' ' + y1 +
      ' C ' + x1 + ' ' + (y1 + bend) + ', ' + x2 + ' ' + (y2 - bend) + ', ' + x2 + ' ' + y2
    )
  }

  function normalizeTimeline(raw) {
    if (!raw) return { events: [], truncated: false }
    if (Array.isArray(raw)) return { events: raw.map(normalizeTimelineEvent), truncated: false }
    if (typeof raw !== 'object') return { events: [], truncated: false }
    const list = Array.isArray(raw.events)
      ? raw.events
      : Array.isArray(raw.items)
        ? raw.items
        : []
    return {
      events: list.map(normalizeTimelineEvent),
      truncated: raw.truncated === true || raw.hasMore === true,
      note: raw.note != null ? String(raw.note) : null
    }
  }

  function normalizeTimelineEvent(raw, index) {
    const source = raw && typeof raw === 'object' ? raw : {}
    const phase = normalizeState(source.phase != null ? source.phase : source.status)
    const clock = finite(source.at) ? source.at : null
    return {
      id:
        source.id != null
          ? String(source.id)
          : source.eventId != null
            ? String(source.eventId)
            : 'event-' + index,
      kind: source.kind != null ? String(source.kind) : null,
      sessionId: source.sessionId != null ? String(source.sessionId) : null,
      meta: source.meta && typeof source.meta === 'object' ? source.meta : {},
      at: clock,
      phase,
      label:
        source.label != null
          ? String(source.label)
          : source.detail != null
            ? String(source.detail)
            : stateLabel('en', phase),
      detail:
        source.detail != null
          ? String(source.detail)
          : source.summary != null
            ? String(source.summary)
            : null,
      nodeId:
        source.nodeId != null
          ? String(source.nodeId)
          : source.node != null
            ? String(source.node)
            : source.id != null
              ? String(source.id)
              : null,
      auditKey:
        source.auditKey != null
          ? String(source.auditKey)
          : source.auditId != null
            ? String(source.auditId)
            : clock != null
              ? String(clock) +
                '|' +
                (source.terminal || '') +
                '|' +
                (source.tool || source.kind || '') +
                '|' +
                (source.rule || '')
              : null,
      tool: source.tool != null ? String(source.tool) : null,
      auditSource:
        source.meta && source.meta.source != null
          ? String(source.meta.source)
          : source.source != null
            ? String(source.source)
            : null
    }
  }

  function timelinePayload(raw) {
    const timeline = normalizeTimeline(raw)
    timeline.events.forEach((event, index) => {
      if (event.phase === 'idle' && event.label === stateLabel('en', 'idle')) {
        event.label = event.detail || event.label
      }
      event.index = index
    })
    return timeline
  }

  function normalizeReplay(raw) {
    if (!raw || typeof raw !== 'object') return null
    if (raw.topology && typeof raw.topology === 'object') {
      const topology = raw.topology
      const active = new Set()
      const completed = new Set()
      const present = new Set()
      const nodes = Array.isArray(topology.nodes) ? topology.nodes : []
      const edges = Array.isArray(topology.edges) ? topology.edges : []
      for (const node of nodes) {
        if (!node || node.id == null) continue
        const id = String(node.id)
        present.add(id)
        const rawState = String(
          node.status != null ? node.status : node.state != null ? node.state : ''
        ).toLowerCase()
        const state = normalizeState(rawState)
        if (state === 'working') active.add(id)
        else if (rawState === 'done' || rawState === 'ok' || state === 'done') completed.add(id)
      }
      for (const edge of edges) {
        if (!edge || edge.active !== true || edge.to == null) continue
        active.add(String(edge.to))
      }
      if (!active.size && nodes.length) {
        const last = nodes[nodes.length - 1]
        if (last && last.id != null) active.add(String(last.id))
      }
      for (const id of active) completed.delete(id)
      return { active, completed, present }
    }
    const active = new Set()
    const completed = new Set()
    const add = (set, value) => {
      if (value == null) return
      if (Array.isArray(value)) {
        for (const item of value) if (item != null) set.add(String(item))
      } else {
        set.add(String(value))
      }
    }
    add(active, raw.activeNodeIds != null ? raw.activeNodeIds : raw.active)
    add(completed, raw.completedNodeIds != null ? raw.completedNodeIds : raw.completed != null ? raw.completed : raw.done)
    if (raw.nodes) {
      if (Array.isArray(raw.nodes)) {
        for (const item of raw.nodes) {
          if (!item || typeof item !== 'object') continue
          const id = item.id != null ? String(item.id) : null
          if (!id) continue
          if (item.state === 'active') active.add(id)
          else if (item.state === 'completed' || item.state === 'done') completed.add(id)
        }
      } else if (typeof raw.nodes === 'object') {
        for (const id of Object.keys(raw.nodes)) {
          const state = raw.nodes[id]
          if (state === 'active') active.add(id)
          else if (state === 'completed' || state === 'done') completed.add(id)
        }
      }
    }
    return { active, completed }
  }

  function loadOpsScript(win, doc) {
    return new Promise((resolve) => {
      if (!win || !doc) {
        resolve(null)
        return
      }
      if (win.OrcaFxGuardOps) {
        resolve(win.OrcaFxGuardOps)
        return
      }
      if (win.__orcaFxGuardOpsLoading) {
        win.__orcaFxGuardOpsLoading.then(resolve, () => resolve(null))
        return
      }
      let settled = false
      const done = (value) => {
        if (settled) return
        settled = true
        resolve(value || null)
      }
      const script = doc.createElement('script')
      script.src = 'guard-ops.js'
      script.async = true
      const promise = new Promise((innerResolve) => {
        const finish = (value) => {
          innerResolve(value || null)
          done(value)
        }
        script.onload = () => finish(win.OrcaFxGuardOps)
        script.onerror = () => finish(null)
      })
      win.__orcaFxGuardOpsLoading = promise
      const host = doc.head || doc.documentElement
      if (!host) {
        done(null)
        return
      }
      host.appendChild(script)
    })
  }

  function create(options) {
    const config = options && typeof options === 'object' ? options : {}
    const root = config.root
    if (!root) throw new Error('OrcaFxGuardCenter.create requires a root element')
    const doc = config.document || root.ownerDocument || global.document
    const win = config.window || (doc && doc.defaultView) || global
    const hasInjectedOps = Object.prototype.hasOwnProperty.call(config, 'ops')
    let ops = hasInjectedOps ? config.ops : win && win.OrcaFxGuardOps ? win.OrcaFxGuardOps : null
    const loadOps =
      typeof config.loadOps === 'function'
        ? config.loadOps
        : function () {
            return loadOpsScript(win, doc)
          }
    const nowOption = typeof config.now === 'function' ? config.now : null
    const reducedQuery =
      win && typeof win.matchMedia === 'function'
        ? win.matchMedia('(prefers-reduced-motion: reduce)')
        : null
    const palette = (win && win.OrcaFxAgentPalette) || global.OrcaFxAgentPalette || null

    /** The panel theme, as the palette sees it. */
    function agentTheme() {
      if (palette && typeof palette.themeFor === 'function') {
        return palette.themeFor(doc && doc.documentElement)
      }
      return doc && doc.documentElement && doc.documentElement.classList.contains('light')
        ? 'light'
        : 'dark'
    }

    /**
     * Publish the shared identity on a surface. `data-agent-key` keeps the raw
     * name so a theme change can repaint without re-hashing `unknown`.
     */
    function paintAgent(node, agent) {
      if (!node) return null
      const raw = agent == null ? '' : String(agent)
      const info =
        palette && typeof palette.describe === 'function'
          ? palette.describe(raw, agentTheme())
          : null
      node.dataset.agent = info ? info.id : 'unknown'
      node.dataset.agentKey = raw
      node.dataset.agentKnown = info && info.known ? 'true' : 'false'
      if (info) {
        node.style.setProperty('--agent-accent', info.accent)
        node.style.setProperty('--agent-accent-soft', info.soft)
        // Older guard styles read this alias; keep it in step with the shared map.
        node.style.setProperty('--gc-agent-accent', info.accent)
      }
      return info
    }

    const state = {
      built: false,
      builtLanguage: null,
      payload: null,
      model: null,
      opsPending: false,
      opsFailed: false,
      opsError: null,
      sessions: [],
      metrics: {},
      selectedId: null,
      /** A person's session choice wins over later focus updates. */
      inspectedSession: null,
      unnamedSessions: new Map(),
      /** The last session whose request view this view asked for. */
      lastRequestedViewId: null,
      selectedNodeId: null,
      metricFilter: null,
      stateFilter: 'all',
      workspaceFilter: 'all',
      search: '',
      topology: { nodes: [], edges: [], width: 640, height: 360 },
      graphView: config.initialGraphView === 'overview' ? 'overview' : 'session',
      graphSize: { width: 640, height: 360 },
      topologyEmpty: false,
      timeline: { events: [], truncated: false },
      timelineSessionId: null,
      replayIndex: null,
      /** Stable id of the event the cursor is on, not an array position. */
      replayEventId: null,
      /** Play was just started from live and the first tick has not run yet. */
      replayPending: false,
      replay: null,
      followLive: true,
      playing: false,
      playTimer: null,
      speed: 1,
      animationsOff: config.animationsOff === true,
      reduced: !!(reducedQuery && reducedQuery.matches),
      paused: false,
      view: { tx: 0, ty: 0, k: 1 },
      drag: null,
      countQueue: [],
      countRaf: 0,
      observer: null,
      sessionsSignature: '',
      adopted: [],
      hostsInstalled: false,
      lastSessionsNotified: null,
      destroyed: false
    }

    const refs = {}
    const bound = {}

    function lang() {
      const value = typeof config.language === 'function' ? config.language() : config.language
      return normalizeLanguage(value)
    }

    function msg(key, vars) {
      return message(lang(), key, vars)
    }

    function ref(name) {
      if (!refs[name]) refs[name] = root.querySelector('[data-gc="' + name + '"]')
      return refs[name]
    }

    function setText(name, value) {
      const node = ref(name)
      if (node) node.textContent = value == null ? '' : String(value)
    }

    function metricLabel(id) {
      const key = {
        sessions: 'metricSessions',
        working: 'metricWorking',
        done: 'metricDone',
        waiting: 'metricWaiting',
        toolCalls: 'metricToolCalls',
        auditEvents: 'metricAuditEvents',
        risk: 'metricRisk',
        dropped: 'metricDropped'
      }[id]
      return key ? msg(key) : id
    }

    function buildShell() {
      state.builtLanguage = lang()
      const language = state.builtLanguage
      const label = (key) => message(language, key)
      root.classList.add('gc-root')
      root.dataset.animations = state.animationsOff ? 'off' : 'on'
      root.dataset.reduced = state.reduced ? 'true' : 'false'
      root.dataset.paused = state.paused ? 'true' : 'false'
      for (const node of state.adopted) node.remove()
      root.innerHTML =
        '<div class="gc-head">' +
        '<div class="gc-head__title">' +
        '<span class="gc-mapping" data-gc="mapping"></span>' +
        '<span class="gc-source" data-gc="source" hidden></span>' +
        '</div>' +
        '<div class="gc-head__actions">' +
        '<button type="button" class="gc-toggle" data-gc-action="focus-audit">' +
        label('viewAudit') +
        '</button>' +
        '<button type="button" class="gc-toggle" data-gc-action="animations" data-gc="anim-toggle" aria-pressed="false">' +
        label('animationsOff') +
        '</button>' +
        '</div>' +
        '</div>' +
        '<div class="gc-unavailable" data-gc="unavailable" role="status" hidden>' +
        '<strong data-gc="unavailable-title"></strong>' +
        '<p data-gc="unavailable-hint"></p>' +
        '</div>' +
        '<div data-gc="metrics-slot"></div>' +
        '<div class="gc-main" data-gc="main">' +
        '<section class="gc-command" aria-labelledby="gc-command-title">' +
        '<div class="gc-section-head">' +
        '<h4 id="gc-command-title">' + label('command') + '</h4>' +
        '<span class="gc-count" data-gc="command-title"></span>' +
        '</div>' +
        '<div class="gc-foreground">' +
        '<span class="gc-source-chip" data-gc="foreground" role="status"></span>' +
        '<button type="button" class="gc-toggle" data-gc-action="follow-foreground" data-gc="follow-foreground" aria-pressed="true">' +
        label('followForeground') + '</button></div>' +
        '<div class="gc-graph-tabs">' +
        '<button type="button" data-gc-action="graph-overview">' + label('overviewGraph') + '</button>' +
        '<button type="button" data-gc-action="graph-session">' + label('sessionGraph') + '</button>' +
        '</div>' +
        '<p class="gc-source-state" data-gc="source-state" role="status"></p>' +
        '<div class="gc-session-actions" data-gc="session-actions"></div>' +
        '<div class="gc-canvas" data-gc="canvas">' +
        '<svg data-gc="svg" viewBox="0 0 640 360" preserveAspectRatio="xMidYMid meet" role="img" aria-label="' +
        label('command') +
        '">' +
        '<g data-gc="viewport"><g data-gc="edges"></g><g data-gc="nodes"></g></g>' +
        '</svg>' +
        '<div class="gc-canvas__tools">' +
        '<button type="button" data-gc-action="zoom-in" title="' + label('zoomIn') + '" aria-label="' + label('zoomIn') + '">+</button>' +
        '<button type="button" data-gc-action="zoom-out" title="' + label('zoomOut') + '" aria-label="' + label('zoomOut') + '">−</button>' +
        '<button type="button" data-gc-action="fit" title="' + label('fit') + '">' + label('fit') + '</button>' +
        '</div>' +
        '<p class="gc-canvas__empty" data-gc="topology-empty" hidden></p>' +
        '</div>' +
        '<div class="gc-node-detail" data-gc="node-detail"></div>' +
        '<details class="gc-workbench" data-gc="workbench">' +
        '<summary><span>' + label('workbench') + '</span>' +
        '<span class="gc-count" data-gc="session-count"></span></summary>' +
        '<div class="gc-filters">' +
        '<label class="gc-field gc-field--search"><span class="sr-only">' + label('search') + '</span>' +
        '<input type="search" data-gc="search" autocomplete="off" placeholder="' + label('search') + '" /></label>' +
        '<label class="gc-field"><span class="sr-only">' + label('stateLabel') + '</span>' +
        '<select data-gc="state" aria-label="' + label('stateLabel') + '"></select></label>' +
        '<label class="gc-field"><span class="sr-only">' + label('workspaceLabel') + '</span>' +
        '<select data-gc="workspace" aria-label="' + label('workspaceLabel') + '"></select></label>' +
        '</div>' +
        '<div class="gc-robots" data-gc="robots" role="list"></div>' +
        '</details>' +
        '</section>' +
        '<section class="gc-safety" data-gc="safety" aria-labelledby="gc-safety-title">' +
        '<div class="gc-section-head"><h4 id="gc-safety-title">' + label('safety') + '</h4></div>' +
        '<div data-gc="mode-slot"></div>' +
        '<div class="gc-safety__counts">' +
        '<div class="gc-sep" data-tone="audit"><span class="gc-sep__label">' + label('auditOnly') + '</span>' +
        '<strong class="gc-sep__value" data-gc="count-audit">0</strong>' +
        '<small>' + label('auditOnlyNote') + '</small></div>' +
        '<div class="gc-sep" data-tone="risk"><span class="gc-sep__label">' + label('risk') + '</span>' +
        '<strong class="gc-sep__value" data-gc="count-risk">0</strong>' +
        '<small>' + label('riskNote') + '</small></div>' +
        '<div class="gc-sep" data-tone="block"><span class="gc-sep__label">' + label('actualBlock') + '</span>' +
        '<strong class="gc-sep__value" data-gc="count-block">0</strong>' +
        '<small>' + label('actualBlockNote') + '</small></div>' +
        '</div>' +
        '<div class="gc-safety__lists">' +
        '<section class="gc-list"><h5>' + label('rules') + '</h5><ul data-gc="rules"></ul></section>' +
        '<section class="gc-list"><h5>' + label('coverage') + '</h5><ul data-gc="coverage"></ul></section>' +
        '<section class="gc-list gc-attention"><h5>' + label('attention') +
        ' <span class="gc-count" data-gc="attention-scope"></span></h5>' +
        '<div data-gc="attention-slot"></div></section>' +
        '</div>' +
        '<div class="gc-health" data-gc="health" role="status" aria-live="polite">' +
        '<span class="gc-health__label">' + label('health') + '</span>' +
        '<span class="gc-health__mode" data-gc="health-mode"></span>' +
        '<span class="gc-health__count" data-gc="health-count"></span>' +
        '<span class="gc-health__track" data-gc="health-track" role="img" aria-label=""></span>' +
        '</div>' +
        '</section>' +
        '</div>' +
        '<section class="gc-timeline" data-gc="timeline" aria-labelledby="gc-timeline-title">' +
        '<div class="gc-section-head"><h4 id="gc-timeline-title">' + label('timeline') + '</h4>' +
        '<span class="gc-count" data-gc="timeline-note"></span></div>' +
        '<div data-gc="timeline-slot"></div>' +
        '<div class="gc-timeline__controls">' +
        '<button type="button" data-gc-action="replay-prev" title="' + label('prev') + '" aria-label="' + label('prev') + '">‹</button>' +
        '<button type="button" class="gc-play" data-gc-action="replay-play" data-gc="play">' + label('play') + '</button>' +
        '<button type="button" data-gc-action="replay-next" title="' + label('next') + '" aria-label="' + label('next') + '">›</button>' +
        '<input type="range" class="gc-scrub" data-gc="scrub" min="0" max="0" value="0" aria-label="' + label('timeline') + '" />' +
        '<label class="gc-speed"><span>' + label('speed') + '</span>' +
        '<select data-gc="speed"><option value="0.5">0.5×</option><option value="1">1×</option>' +
        '<option value="2">2×</option><option value="4">4×</option></select></label>' +
        '<button type="button" data-gc-action="replay-live">' + label('live') + '</button>' +
        '<span class="gc-replay-pos" data-gc="replay-pos"></span>' +
        '</div>' +
        '<p class="gc-history" data-gc="history-note" hidden></p>' +
        '</section>'

      refs.length = 0
      for (const key of Object.keys(refs)) delete refs[key]
      state.hostsInstalled = false

      buildFilterOptions()
      if (ref('search')) ref('search').value = state.search
      if (ref('state')) ref('state').value = state.stateFilter
      if (ref('workspace')) ref('workspace').value = state.workspaceFilter
      if (ref('speed')) ref('speed').value = String(state.speed)
      ref('anim-toggle').setAttribute('aria-pressed', state.animationsOff ? 'true' : 'false')
      ref('anim-toggle').textContent = state.animationsOff ? label('animationsOn') : label('animationsOff')
      applyViewTransform()
      state.built = true
    }

    function installHosts() {
      if (state.hostsInstalled) return
      const mount = (selector, id, className, tag) => {
        const slot = root.querySelector(selector)
        if (!slot) return null
        let node = doc.getElementById(id)
        if (node && !root.contains(node)) {
          state.adopted.push(node)
        } else {
          node = null
        }
        if (!node) node = doc.createElement(tag || 'div')
        node.id = id
        node.className = className
        node.removeAttribute('hidden')
        slot.replaceWith(node)
        return node
      }

      const metrics = mount('[data-gc="metrics-slot"]', 'guardSummary', 'gc-metrics', 'section')
      if (metrics) {
        metrics.dataset.gc = 'metrics'
        metrics.setAttribute('aria-label', msg('metricsLabel'))
        buildMetrics()
      }

      const mode = mount('[data-gc="mode-slot"]', 'guardModeBanner', 'gc-mode')
      if (mode) {
        mode.dataset.gc = 'mode-banner'
        mode.dataset.mode = 'unknown'
        mode.innerHTML =
          '<span class="gc-mode__dot" aria-hidden="true"></span>' +
          '<strong data-gc="mode-label"></strong>' +
          '<span class="gc-mode__note" data-gc="mode-note"></span>'
      }

      const attention = mount(
        '[data-gc="attention-slot"]',
        'guardAttention',
        'gc-attention-list'
      )
      if (attention) {
        attention.dataset.gc = 'attention'
        attention.setAttribute('role', 'list')
      }

      const track = mount(
        '[data-gc="timeline-slot"]',
        'phaseTimeline',
        'gc-timeline__track'
      )
      if (track) {
        track.dataset.gc = 'timeline-track'
        track.setAttribute('role', 'list')
      }

      state.hostsInstalled = true
    }

    function buildMetrics() {
      const host = ref('metrics')
      if (!host) return
      host.replaceChildren()
      for (const def of METRIC_DEFS) {
        const button = element(doc, 'button', 'gc-metric')
        button.type = 'button'
        button.dataset.metric = def.id
        button.dataset.gcAction = 'select-metric'
        button.setAttribute('aria-pressed', 'false')
        button.append(
          element(doc, 'span', 'gc-metric__label', metricLabel(def.id)),
          element(doc, 'span', 'gc-metric__value', '0')
        )
        const value = button.querySelector('.gc-metric__value')
        value.dataset.value = '0'
        host.append(button)
      }
    }

    function buildFilterOptions() {
      const stateSelect = ref('state')
      if (stateSelect) {
        stateSelect.replaceChildren()
        const options = [
          ['all', msg('stateAll')],
          ['working', msg('stateWorking')],
          ['waiting', msg('stateWaiting')],
          ['done', msg('stateDone')],
          ['blocked', msg('stateBlocked')],
          ['error', msg('stateError')],
          ['offline', msg('stateOffline')],
          ['idle', msg('stateIdle')]
        ]
        for (const option of options) {
          const node = doc.createElement('option')
          node.value = option[0]
          node.textContent = option[1]
          stateSelect.append(node)
        }
        stateSelect.value = state.stateFilter
      }
      const workspaceSelect = ref('workspace')
      if (workspaceSelect) {
        const current = state.workspaceFilter
        workspaceSelect.replaceChildren()
        const all = doc.createElement('option')
        all.value = 'all'
        all.textContent = msg('workspaceAll')
        workspaceSelect.append(all)
        const workspaces = Array.from(
          new Set(state.sessions.map((session) => session.workspace).filter(Boolean))
        ).sort()
        for (const workspace of workspaces) {
          const node = doc.createElement('option')
          node.value = workspace
          node.textContent = workspace
          workspaceSelect.append(node)
        }
        workspaceSelect.value = workspaces.indexOf(current) >= 0 ? current : 'all'
        state.workspaceFilter = workspaceSelect.value
      }
    }

    function now() {
      return nowOption ? nowOption() : Date.now()
    }

    function metricsFor(payload, sessions) {
      const model = state.model
      const values = {}
      for (const def of METRIC_DEFS) {
        values[def.id] = metricValue(model, payload, sessions, def)
      }
      return values
    }

    function queueCount(node, target) {
      if (!node) return
      const from = Number(node.dataset.value || 0)
      node.dataset.value = String(target)
      if (state.reduced || state.animationsOff || from === target || !win.requestAnimationFrame) {
        node.textContent = String(target)
        return
      }
      state.countQueue.push({ node, from, to: target, start: 0 })
      if (!state.countRaf) state.countRaf = win.requestAnimationFrame(pumpCounts)
    }

    function pumpCounts(timestamp) {
      state.countRaf = 0
      const queue = state.countQueue
      state.countQueue = []
      const pending = []
      for (const item of queue) {
        if (!item.start) item.start = timestamp
        const progress = clamp((timestamp - item.start) / 320, 0, 1)
        const eased = 1 - Math.pow(1 - progress, 3)
        const value = Math.round(item.from + (item.to - item.from) * eased)
        item.node.textContent = String(value)
        if (progress < 1) pending.push(item)
      }
      state.countQueue = pending
      if (pending.length && !state.paused) {
        state.countRaf = win.requestAnimationFrame(pumpCounts)
      }
    }

    function updateMetrics(values) {
      state.metrics = values
      for (const def of METRIC_DEFS) {
        const button = root.querySelector('.gc-metric[data-metric="' + def.id + '"]')
        if (!button) continue
        queueCount(button.querySelector('.gc-metric__value'), values[def.id] || 0)
        button.setAttribute('aria-pressed', state.metricFilter === def.id ? 'true' : 'false')
        button.title = metricLabel(def.id) + ': ' + (values[def.id] || 0)
      }
    }

    function matchesFilters(session) {
      if (
        state.stateFilter !== 'all' &&
        session.state !== state.stateFilter
      ) {
        return false
      }
      if (state.workspaceFilter !== 'all' && session.workspace !== state.workspaceFilter) {
        return false
      }
      if (state.metricFilter === 'risk') {
        if (session.state !== 'blocked' && session.state !== 'error') return false
      }
      if (state.metricFilter === 'toolCalls' && !(session.toolCalls > 0 || session.tools.length)) {
        return false
      }
      const query = state.search.trim().toLowerCase()
      if (!query) return true
      return [session.agent, session.title, session.workspace, session.recent, session.id]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().indexOf(query) >= 0)
    }

    function visibleSessions() {
      return state.sessions.filter(matchesFilters)
    }

    function focusSessionId() {
      const focus = state.payload && state.payload.focus
      if (!focus || focus.available !== true) return null
      const id = focus.sessionId
      return typeof id === 'string' && id ? id : null
    }

    function foregroundSession() {
      const id = focusSessionId()
      if (!id) return null
      return (
        state.sessions.find((session) => session.id === id || session.realSessionId === id) || null
      )
    }

    /**
     * The focused tab is the default only until the person selects a session;
     * their choice then survives later guard refreshes.
     */
    function ensureSelection(visible) {
      const selectedVisible =
        state.selectedId && visible.some((session) => session.id === state.selectedId)
      if (state.inspectedSession) {
        if (selectedSession()) return
        state.inspectedSession = null
      }
      const preferred = foregroundSession()
      if (preferred) {
        if (preferred.id !== state.selectedId) {
          state.selectedId = preferred.id
          state.selectedNodeId = null
          state.replayIndex = null
          state.replayEventId = null
          state.replayPending = false
          state.timelineSessionId = null
        }
        return
      }
      if (selectedVisible) return
      state.selectedId = visible.length ? visible[0].id : null
      state.selectedNodeId = null
      state.replayIndex = null
      state.replayEventId = null
      state.replayPending = false
      state.timelineSessionId = null
    }

    function selectedSession() {
      if (!state.selectedId) return null
      return state.sessions.find((session) => session.id === state.selectedId) || null
    }

    function sessionLabel(session) {
      if (!session) return '—'
      if (session.title || session.agent) return session.title || session.agent
      const names = state.unnamedSessions
      if (!names.has(session.id)) names.set(session.id, names.size + 1)
      return msg('unnamedSession') + ' ' + names.get(session.id)
    }

    function renderForeground() {
      const session = foregroundSession()
      setText('foreground', session ? msg('focusSession') + ' · ' + sessionLabel(session) : msg('focusUnavailable'))
      const status = ref('foreground')
      if (status) status.title = session ? [sessionLabel(session), session.realSessionId].filter(Boolean).join(' · ') : ''
      const follow = ref('follow-foreground')
      if (follow) {
        follow.setAttribute('aria-pressed', String(!state.inspectedSession))
        follow.disabled = !state.inspectedSession
      }
    }

    function inspectSession(session) {
      if (!session) return
      state.inspectedSession = publicSession(session)
      renderForeground()
    }

    function sessionStateLabel(session) {
      if (session && session.stateKnown === false) return msg('stateUnknown')
      return stateLabel(lang(), session ? session.state : 'idle')
    }

    /** Request records are labelled separately from tool/approval events. */
    function requestRecordLabel(label) {
      const suffix = label && label !== 'request' ? ' · ' + label : ''
      return msg('requestRecords') + suffix
    }

    function nodeLabel(node) {
      if (!node) return '—'
      if (node.type === 'session' && node.meta?.modelSessionId) {
        const session = state.sessions.find((item) => item.id === node.meta.modelSessionId)
        if (session) return sessionLabel(session)
      }
      return node.type === 'request' ? requestRecordLabel(node.label) : node.label
    }

    function timelineLabel(event) {
      if (!event) return '—'
      return event.kind === 'request' ? requestRecordLabel(event.label) : event.label
    }

    function robotSvg() {
      return (
        '<svg class="gc-robot__svg" viewBox="0 0 96 76" aria-hidden="true" focusable="false">' +
        '<line class="gc-robot__antenna" x1="48" y1="4" x2="48" y2="15" />' +
        '<circle class="gc-robot__beacon" cx="48" cy="4" r="3.1" />' +
        '<rect class="gc-robot__ear" x="4" y="29" width="7" height="18" rx="3" />' +
        '<rect class="gc-robot__ear" x="85" y="29" width="7" height="18" rx="3" />' +
        '<rect class="gc-robot__shell" x="10" y="15" width="76" height="50" rx="13" />' +
        '<rect class="gc-robot__highlight" x="14" y="18" width="68" height="12" rx="7" />' +
        '<rect class="gc-robot__visor" x="19" y="27" width="58" height="23" rx="8" />' +
        '<circle class="gc-eye" cx="36" cy="38" r="3.4" />' +
        '<circle class="gc-eye" cx="60" cy="38" r="3.4" />' +
        '<rect class="gc-robot__grille" x="33" y="56" width="30" height="2.6" rx="1.3" />' +
        '<rect class="gc-robot__grille" x="38" y="60" width="20" height="2.2" rx="1.1" />' +
        '<rect class="gc-robot__scan" x="21" y="28" width="54" height="2" rx="1" />' +
        '<g class="gc-robot__shield"><path d="M48 30l12 4v8c0 7-5 11-12 14-7-3-12-7-12-14v-8z" /></g>' +
        '<circle class="gc-robot__led" cx="80" cy="20" r="3" />' +
        '</svg>'
      )
    }

    function buildRobot(session) {
      const button = element(doc, 'button', 'gc-robot')
      button.type = 'button'
      button.dataset.sessionId = session.id
      button.dataset.state = session.state
      button.setAttribute('role', 'listitem')
      paintAgent(button, session.agent || session.id)
      button.classList.toggle('is-selected', session.id === state.selectedId)
      button.setAttribute(
        'aria-label',
        sessionLabel(session) + ' · ' + sessionStateLabel(session)
      )

      const figure = element(doc, 'span', 'gc-robot__figure')
      figure.innerHTML = robotSvg()
      const body = element(doc, 'span', 'gc-robot__body')
      const top = element(doc, 'span', 'gc-robot__top')
      top.append(
        element(doc, 'span', 'gc-robot__agent', session.agent || msg('unknownAgent')),
        element(doc, 'span', 'gc-robot__state', sessionStateLabel(session))
      )
      const title = element(doc, 'span', 'gc-robot__title', sessionLabel(session))
      title.title = session.title || session.id
      const started = session.startedAt
      const elapsed =
        session.durationMs != null
          ? formatDuration(session.durationMs)
          : started != null
            ? formatDuration(Math.max(0, now() - started))
            : '—'
      const meta = element(doc, 'span', 'gc-robot__meta')
      meta.append(
        element(doc, 'span', 'gc-robot__workspace', session.workspace || '—'),
        element(doc, 'span', 'gc-robot__duration', elapsed)
      )
      // Exact event count from the journal, when that ledger is active for
      // this session. No journal data means no count, not a zero placeholder.
      if (session.journalEvents > 0) {
        const journal = element(
          doc,
          'span',
          'gc-robot__journal',
          msg('journalCount', { n: session.journalEvents })
        )
        journal.title =
          msg('coverageJournal') +
          (session.journalTruncated ? ' · ' + msg('historyUnavailable') : '')
        meta.append(journal)
      }
      body.append(top, title, meta)
      if (session.recent) {
        const recentText =
          session.requestFallback && session.recent === 'request'
            ? msg('requestRecord')
            : session.recent
        const recent = element(doc, 'span', 'gc-robot__recent', recentText)
        recent.title = recentText
        body.append(recent)
      }
      if (session.tools.length) {
        const tools = element(doc, 'span', 'gc-robot__tools')
        for (const tool of session.tools.slice(0, 3)) {
          tools.append(element(doc, 'span', 'gc-tool', tool))
        }
        body.append(tools)
      }
      button.append(figure, body)
      return button
    }

    function renderRobots() {
      const host = ref('robots')
      if (!host) return
      const visible = visibleSessions()
      host.replaceChildren()
      if (!visible.length) {
        host.append(element(doc, 'p', 'gc-empty', msg('noSessions')))
      } else {
        for (const session of visible) host.append(buildRobot(session))
      }
      const count = ref('session-count')
      if (count) {
        count.textContent = String(visible.length) + ' / ' + String(state.sessions.length)
      }
    }

    /**
     * Compact provenance badge: `journal · exact` when exact journal events
     * are loaded, `journal · unavailable` when the flag is on but the read
     * failed, and hidden when the journal was never requested.
     */
    function renderSourceBadge(model) {
      const source = ref('source')
      if (!source) return
      const journal = model && model.coverage && model.coverage.journal
      if (!journal || journal.provided !== true) {
        source.hidden = true
        source.textContent = ''
        source.removeAttribute('data-state')
        return
      }
      source.hidden = false
      if (journal.available === true) {
        source.dataset.state = 'on'
        source.textContent = msg('sourceJournal') + ' · ' + msg('sourceExact')
        source.title =
          msg('coverageJournal') +
          (journal.joinedAudit
            ? ' · ' + String(journal.joinedAudit) + ' audit → callIdHash'
            : '')
      } else {
        source.dataset.state = 'off'
        source.textContent = msg('sourceJournal') + ' · ' + msg('sourceUnavailable')
        source.title = journal.reason ? String(journal.reason) : msg('coverageJournalOff')
      }
    }

    /**
     * One-line mode + health summary built only from real sessions/events.
     * The track is a proportional bar, not an animation or a synthetic trend.
     */
    function renderHealth() {
      const host = ref('health')
      if (!host) return
      const sessions = state.sessions
      const counts = { working: 0, waiting: 0, blocked: 0, error: 0, done: 0, idle: 0 }
      for (const session of sessions) {
        const key = counts[session.state] == null ? 'idle' : session.state
        counts[key] += 1
      }
      const guard = state.payload && state.payload.guard ? state.payload.guard : null
      const mode = resolvedMode(guard, state.model)
      const auditEvents = modelAuditEvents(state.model, state.payload)
      // Health is global: count every loaded deny/error event, including ones
      // whose session is not selected and unmapped audit records.
      const attentionItems = attentionFor(
        state.model,
        auditEvents,
        null,
        state.sessions,
        lang(),
        { limit: Number.MAX_SAFE_INTEGER }
      )
      const attention = attentionItems.length
      const page = state.payload && state.payload.audit ? state.payload.audit : null
      const auditUnavailable = !page || page.available === false
      const auditLimit = page ? finite(page.limit) : null
      const auditEventsLoaded = page && Array.isArray(page.events) ? page.events.length : 0
      const auditPartial =
        !auditUnavailable && auditLimit !== null && auditLimit > 0 && auditEventsLoaded >= auditLimit
      const modeText = mode
        ? msg(mode === 'enforce' ? 'modeEnforce' : mode === 'audit' ? 'modeAudit' : 'modeOff')
        : '—'
      host.dataset.mode = mode || 'unknown'
      host.dataset.tone = attention
        ? 'attention'
        : auditUnavailable || auditPartial
          ? 'unknown'
          : 'clear'
      setText('health-mode', modeText)
      setText(
        'health-count',
        attention
          ? msg('healthAttention', { n: attention })
          : auditUnavailable
            ? msg('healthUnknown')
            : auditPartial
              ? msg('healthPartial')
              : msg('healthClear', { n: sessions.length })
      )
      host.title = auditUnavailable
        ? msg('healthUnknown')
        : auditPartial
          ? msg('healthPartial')
          : ''
      const aria = msg('healthAria', {
        working: counts.working,
        waiting: counts.waiting,
        done: counts.done,
        attention
      })
      host.setAttribute(
        'aria-label',
        auditUnavailable
          ? msg('healthUnknown') + ' · ' + aria
          : auditPartial
            ? msg('healthPartial') + ' · ' + aria
            : aria
      )
      const track = ref('health-track')
      if (!track) return
      track.replaceChildren()
      track.hidden = sessions.length === 0
      if (!sessions.length) return
      for (const stateKey of ['working', 'waiting', 'blocked', 'error', 'done', 'idle']) {
        if (!counts[stateKey]) continue
        const segment = element(doc, 'span', 'gc-health__seg')
        segment.dataset.state = stateKey
        segment.style.flexGrow = String(counts[stateKey])
        segment.title = `${stateKey} · ${counts[stateKey]}`
        track.append(segment)
      }
      track.setAttribute(
        'aria-label',
        msg('healthAria', {
          working: counts.working,
          waiting: counts.waiting,
          done: counts.done,
          attention
        })
      )
    }

    /**
     * State the real data source for the selected session. Request records are
     * labelled separately from exact tool/approval events.
     */
    function renderSessionSource() {
      const host = ref('source-state')
      if (!host) return
      host.replaceChildren()
      const session = selectedSession()
      if (!session) {
        host.textContent = msg('noSessions')
        return
      }
      const parts = []
      const payload = state.payload || {}
      const loading =
        payload.sessionViewLoading === true &&
        payload.sessionViewSessionId === session.id &&
        !session.requestView
      const failed =
        Boolean(payload.sessionViewError) &&
        payload.sessionViewSessionId === session.id &&
        !session.requestView
      if (session.requestFallback) {
        parts.push(
          element(
            doc,
            'span',
            'gc-source-chip',
            msg('requestRecordsCount', { n: session.requestTurns })
          )
        )
        parts.push(element(doc, 'span', 'gc-source-note', msg('requestRecordsNote')))
        const graph = state.topology && state.topology.graph
        if (graph && graph.requestFallback && graph.shown < graph.total) {
          parts.push(
            element(
              doc,
              'span',
              'gc-source-note',
              msg('requestGraphSlice', { shown: graph.shown, total: graph.total })
            )
          )
        }
      } else if (session.eventCount > 0) {
        parts.push(
          element(doc, 'span', 'gc-source-chip', msg('exactEventsCount', { n: session.eventCount }))
        )
      } else if (loading) {
        parts.push(element(doc, 'span', 'gc-source-note', msg('requestViewLoading')))
      } else if (failed) {
        parts.push(
          element(
            doc,
            'span',
            'gc-source-note',
            msg('requestViewUnavailable', { reason: payload.sessionViewError })
          )
        )
      } else if (session.requestUnavailable) {
        const reason =
          session.requestUnavailable === 'disabled'
            ? msg('journalOffHint')
            : msg('requestViewUnavailable', { reason: session.requestUnavailable })
        parts.push(element(doc, 'span', 'gc-source-note', reason))
      } else if (session.requestEmpty) {
        parts.push(element(doc, 'span', 'gc-source-note', msg('requestViewEmpty')))
      } else {
        parts.push(element(doc, 'span', 'gc-source-note', msg('noLinkedEvents')))
      }

      if (
        session.realSessionId &&
        !loading &&
        (!session.requestView || session.requestUnavailable || failed)
      ) {
        const load = element(
          doc,
          'button',
          'gc-link',
          session.requestUnavailable || failed
            ? msg('requestViewRetry')
            : msg('requestViewLoad')
        )
        load.type = 'button'
        load.dataset.gcAction = 'load-session-view'
        load.dataset.sessionId = session.id
        parts.push(load)
      }

      if (session.requestFallback) {
        const journalOff =
          state.payload &&
          state.payload.guard &&
          state.payload.guard.settings &&
          state.payload.guard.settings.journalLedger === false
        if (journalOff) {
          parts.push(element(doc, 'span', 'gc-source-note', msg('journalOffHint')))
        }
      }

      const raw = state.model && Array.isArray(state.model.rawTimeline)
        ? state.model.rawTimeline
        : []
      let unlinked = 0
      for (const event of raw) {
        if (
          event &&
          event.meta &&
          event.meta.source === 'audit' &&
          event.sessionId == null
        ) {
          unlinked += 1
        }
      }
      if (unlinked > 0) {
        const chip = element(doc, 'span', 'gc-source-chip is-muted', msg('unlinkedAudit', { n: unlinked }))
        chip.title = msg('coverageLinkFallback')
        parts.push(chip)
        const locate = element(doc, 'button', 'gc-link', msg('viewAudit'))
        locate.type = 'button'
        locate.dataset.gcAction = 'focus-audit'
        parts.push(locate)
      }

      for (const part of parts) host.append(part)
      maybeRequestSessionView()
    }

    /**
     * Ask the panel for a selected real session's bounded request view once.
     * The panel decides whether to call the worker; explicit load buttons call
     * the same path. Exact event sessions do not need a request fallback, but
     * the view is still useful for source/count context.
     */
    function maybeRequestSessionView() {
      if (typeof config.onLoadSessionView !== 'function') return
      const session = selectedSession()
      if (!session || !session.realSessionId) return
      const stored = state.payload && state.payload.sessionView
      const storedForSelected = stored && stored.sessionId === session.id
      // A single stored view means A -> B -> A must request A again once B
      // replaced it; the last-requested id prevents duplicate in-flight calls.
      if (session.requestView || storedForSelected) return
      if (state.lastRequestedViewId === session.id) return
      state.lastRequestedViewId = session.id
      config.onLoadSessionView(publicSession(session))
    }

    /** Only an exact `agents.list` session id may open Requests. */
    function renderSessionActions() {
      const host = ref('session-actions')
      if (!host) return
      host.replaceChildren()
      const session = selectedSession()
      if (!session) return
      const summary = element(doc, 'span', 'gc-session-actions__summary')
      summary.textContent =
        sessionLabel(session) + ' · ' + sessionStateLabel(session)
      host.append(summary)
      if (session.realSessionId) {
        const requests = element(doc, 'button', 'gc-link', msg('viewRequests'))
        requests.type = 'button'
        requests.dataset.gcAction = 'open-requests'
        requests.title = msg('viewRequests') + ' · ' + session.realSessionId
        host.append(requests)
      }
      if (typeof config.onSelectSession === 'function') {
        const filter = element(doc, 'button', 'gc-link', msg('filterSession'))
        filter.type = 'button'
        filter.dataset.gcAction = 'filter-session'
        host.append(filter)
      }
    }

    function renderSafety() {
      const session = selectedSession()
      const guard = state.payload && state.payload.guard ? state.payload.guard : null
      const mode = resolvedMode(guard, state.model)
      const banner = ref('mode-banner')
      if (banner) {
        banner.dataset.mode = mode || 'unknown'
        setText('mode-label', mode ? msg(mode === 'enforce' ? 'modeEnforce' : mode === 'audit' ? 'modeAudit' : 'modeOff') : '—')
        setText(
          'mode-note',
          mode === 'enforce'
            ? msg('modeEnforceNote')
            : mode === 'audit'
              ? msg('modeAuditNote')
              : mode === 'off'
                ? msg('modeOffNote')
                : msg('coverageUnknown')
        )
      }

      const auditEvents = modelAuditEvents(state.model, state.payload)
      const counts = safetyCounts(state.model, state.sessions, auditEvents)
      setCount('count-audit', counts.auditOnly)
      setCount('count-risk', counts.risk)
      setCount('count-block', counts.blocked)

      const rules = rulesFromGuard(guard, state.model)
      const rulesHost = ref('rules')
      if (rulesHost) {
        rulesHost.replaceChildren()
        if (!rules.length) {
          rulesHost.append(element(doc, 'li', 'gc-empty', msg('coverageUnknown')))
        } else {
          for (const rule of rules) {
            const item = element(doc, 'li', rule.enabled ? 'is-on' : 'is-off')
            item.append(
              element(doc, 'span', 'gc-rule__id', String(rule.id)),
              element(doc, 'span', 'gc-rule__text', ruleText(lang(), rule)),
              element(doc, 'span', 'gc-rule__state', msg(rule.enabled ? 'ruleOn' : 'ruleOff'))
            )
            rulesHost.append(item)
          }
        }
      }

      const coverage = coverageFrom(guard, state.model)
      const coverageHost = ref('coverage')
      if (coverageHost) {
        coverageHost.replaceChildren()
        const lines = []
        if (coverage) {
          if (Array.isArray(coverage.denyAgents) && coverage.denyAgents.length) {
            lines.push({ key: 'coverageDeny', value: coverage.denyAgents.join(', '), ok: true })
          }
          if (coverage.observeOnlyAgents === true) {
            lines.push({ key: 'coverageObserve', ok: true })
          }
          if (coverage.sshWslHooked === false) {
            lines.push({ key: 'coverageSsh', ok: false })
          }
          if (coverage.manualInputHooked === false) {
            lines.push({ key: 'coverageManual', ok: false })
          }
          if (coverage.nativeApprovals === false) {
            lines.push({ key: 'coverageApprovals', ok: false })
          }
          if (coverage.exactSessionLink === true) {
            lines.push({ key: 'coverageExact', ok: true })
          } else if (coverage.exactSessionLink === false) {
            lines.push({ key: 'coverageLinkFallback', ok: false })
          }
          if (coverage.filePaths === false) {
            lines.push({ key: 'coverageFilePaths', ok: false })
          }
          if (coverage.subAgents === false) {
            lines.push({ key: 'coverageSubAgents', ok: false })
          }
          if (coverage.journal && typeof coverage.journal === 'object') {
            lines.push({
              key: coverage.journal.available === true ? 'coverageJournal' : 'coverageJournalOff',
              ok: coverage.journal.available === true
            })
          }
          if (coverage.replayHistory === false) {
            lines.push({ key: 'coverageReplay', ok: false })
          }
        }
        if (!lines.length) {
          coverageHost.append(element(doc, 'li', 'gc-empty', msg('coverageUnknown')))
        } else {
          for (const line of lines) {
            const item = element(doc, 'li', line.ok ? 'is-on' : 'is-off')
            const text = msg(line.key) + (line.value ? ': ' + line.value : '')
            item.append(element(doc, 'span', 'gc-cov__mark', line.ok ? '✓' : '—'))
            item.append(element(doc, 'span', 'gc-cov__text', text))
            coverageHost.append(item)
          }
        }
      }

      const attention = attentionFor(
        state.model,
        auditEvents,
        session,
        state.sessions,
        lang()
      )
      const attentionScope = !session
        ? 'attentionScopeAll'
        : attention.some((item) => item.sessionId !== session.id)
          ? 'attentionScopeMixed'
          : 'attentionScopeSelected'
      setText('attention-scope', msg(attentionScope))
      const attentionHost = ref('attention')
      if (attentionHost) {
        attentionHost.replaceChildren()
        if (!attention.length) {
          attentionHost.append(element(doc, 'div', 'gc-empty', msg('noAttention')))
        } else {
          for (const item of attention.slice(0, 8)) {
            const row = element(doc, 'div', 'gc-attention__item')
            row.dataset.level = item.level
            const text = element(doc, 'span', 'gc-attention__text', item.text)
            if (item.at != null) text.title = formatDate(item.at)
            row.append(text)
            const linked = item.sessionId
              ? state.sessions.find((candidate) => candidate.id === item.sessionId)
              : null
            if (linked) {
              const select = element(doc, 'button', 'gc-link', msg('selectSession'))
              select.type = 'button'
              select.dataset.gcAction = 'select-session'
              select.dataset.sessionId = linked.id
              row.append(select)
              if (linked.realSessionId) {
                const requests = element(doc, 'button', 'gc-link', msg('viewRequests'))
                requests.type = 'button'
                requests.dataset.gcAction = 'open-requests'
                requests.dataset.sessionId = linked.id
                requests.title = msg('viewRequests') + ' · ' + linked.realSessionId
                row.append(requests)
              }
            }
            if (item.auditKey) {
              const locate = element(doc, 'button', 'gc-link', msg('locateAudit'))
              locate.type = 'button'
              locate.dataset.gcAction = 'locate-audit'
              locate.dataset.auditKey = item.auditKey
              row.append(locate)
            }
            attentionHost.append(row)
          }
        }
      }

      renderHealth()
      renderSessionActions()
      renderSessionSource()
    }

    function setCount(name, value) {
      const node = ref(name)
      if (!node) return
      const target = countOf(value)
      const from = Number(node.dataset.value || 0)
      node.dataset.value = String(target)
      if (state.reduced || state.animationsOff || from === target) {
        node.textContent = String(target)
        return
      }
      state.countQueue.push({ node, from, to: target, start: 0 })
      if (!state.countRaf) state.countRaf = win.requestAnimationFrame(pumpCounts)
    }

    function applyViewTransform() {
      const viewport = ref('viewport')
      if (!viewport) return
      const view = state.view
      viewport.setAttribute(
        'transform',
        'translate(' + view.tx.toFixed(1) + ' ' + view.ty.toFixed(1) + ') scale(' + view.k.toFixed(3) + ')'
      )
    }

    function nodeStateOf(node) {
      if (state.graphView === 'session' && state.replay) {
        if (state.replay.present && !state.replay.present.has(node.id)) return 'future'
        if (state.replay.active.has(node.id)) {
          if (
            node.state === 'blocked' ||
            node.state === 'risk' ||
            node.state === 'error' ||
            node.state === 'waiting'
          ) {
            return node.state
          }
          return 'active'
        }
        if (state.replay.completed.has(node.id)) return 'completed'
      }
      if (node.state === 'working') return 'active'
      if (node.state === 'done') return 'completed'
      return node.state
    }

    function overviewTopology(canvasWidth) {
      const visible = visibleSessions()
      const selected = selectedSession()
      const sessionIds = new Set()
      const sessions = [selected, foregroundSession(), ...visible].filter((session) => {
        if (!session || sessionIds.has(session.id)) return false
        sessionIds.add(session.id)
        return true
      }).slice(0, 4)
      const wide = canvasWidth >= 550
      const width = wide ? 830 : 350
      const height = wide ? 360 : 465
      const hub = { id: 'overview:orca', type: 'hub', label: 'Orca', state: 'active', cx: width / 2, cy: wide ? 180 : 192 }
      const nodes = sessions.length ? [hub] : []
      const edges = []
      sessions.forEach((session, index) => {
        const left = index % 2 === 0
        const direction = left ? -1 : 1
        const upper = sessions.length === 2 ? index === 0 : index < 2
        const agent = {
          id: 'overview:session:' + session.id,
          type: 'agent',
          openSessionId: session.id,
          agent: session.agent,
          label: sessionLabel(session),
          detail: sessionLabel(session),
          foreground: session.focus,
          state: session.state,
          cx: hub.cx + direction * (wide ? 163 : 87),
          cy: wide ? (upper ? 103 : 257) : (upper ? 89 : 298)
        }
        nodes.push(agent)
        edges.push({ from: hub.id, to: agent.id, active: session.state === 'working' })
        const trace = normalizeTopology(callData('topologyFor', [session.id]))
        const recent = trace.nodes.filter((node) => node.type !== 'session').slice(wide && sessions.length <= 2 ? -2 : -1)
        recent.forEach((event, eventIndex) => {
          const node = {
            ...event,
            id: agent.id + ':event:' + event.id,
            openSessionId: session.id,
            openEventId: event.id,
            openRequestId: event.type === 'request' ? event.meta?.requestId : null,
            cx: wide ? hub.cx + direction * 333 : agent.cx,
            cy: wide
              ? agent.cy + (eventIndex - (recent.length - 1) / 2) * 70
              : agent.cy + (upper ? -57 : 63)
          }
          nodes.push(node)
          edges.push({ from: agent.id, to: node.id })
        })
      })
      return { nodes, edges, width, height }
    }

    function setGraphView(view) {
      if (state.graphView === view) return
      state.graphView = view
      state.selectedNodeId = null
      state.view = { tx: 0, ty: 0, k: 1 }
      renderTopology()
    }

    function renderTopology() {
      const edgesHost = ref('edges')
      const nodesHost = ref('nodes')
      const svg = ref('svg')
      const empty = ref('topology-empty')
      if (!edgesHost || !nodesHost || !svg) return
      edgesHost.replaceChildren()
      nodesHost.replaceChildren()
      const overview = state.graphView === 'overview'
      const canvas = ref('canvas')
      const topology = overview ? overviewTopology(canvas.clientWidth) : state.topology
      state.graphSize = topology
      canvas.dataset.graphView = state.graphView
      for (const button of root.querySelectorAll('[data-gc-action^="graph-"]')) {
        button.setAttribute('aria-pressed', String(button.dataset.gcAction === 'graph-' + state.graphView))
      }
      if (!topology.nodes.length) {
        svg.setAttribute('viewBox', '0 0 640 360')
        if (empty) {
          empty.hidden = false
          empty.textContent = msg('noTopology')
        }
        applyViewTransform()
        return
      }
      if (empty) empty.hidden = true
      svg.setAttribute('viewBox', '0 0 ' + topology.width + ' ' + topology.height)
      const byId = new Map(topology.nodes.map((node) => [node.id, node]))

      for (const edge of topology.edges) {
        const from = byId.get(edge.from)
        const to = byId.get(edge.to)
        if (!from || !to) continue
        const path = svgElement(doc, 'path', 'gc-edge')
        path.setAttribute('d', edgePath(from, to))
        const targetState = nodeStateOf(to)
        const sourceState = nodeStateOf(from)
        const edgeState =
          targetState === 'blocked' || edge.state === 'blocked'
            ? 'blocked'
            : edge.active || targetState === 'active'
              ? 'active'
              : sourceState === 'active'
                ? 'active'
                : targetState === 'completed' || sourceState === 'completed'
                  ? 'completed'
                  : 'idle'
        path.setAttribute('data-state', edgeState)
        if (overview) {
          const agent = to.agent || from.agent
          if (agent) paintAgent(path, agent)
        }
        const title = svgElement(doc, 'title')
        title.textContent = (edge.label || from.label + ' → ' + to.label) + ' · ' + edgeState
        path.append(title)
        edgesHost.append(path)
        if (edgeState === 'active') {
          /* A short dash that rides the same real edge: data flow, not a
           * decorative loop detached from the model. */
          const spark = svgElement(doc, 'path', 'gc-edge gc-edge--spark')
          spark.setAttribute('d', path.getAttribute('d'))
          spark.setAttribute('data-state', 'active')
          edgesHost.append(spark)
        }
      }

      for (const node of topology.nodes) {
        const group = svgElement(doc, 'g', 'gc-node')
        group.setAttribute('data-node-id', node.id)
        group.setAttribute('data-kind', node.type || 'event')
        const nodeState = nodeStateOf(node)
        group.setAttribute('data-state', nodeState)
        group.setAttribute('tabindex', '0')
        group.setAttribute('role', 'button')
        group.setAttribute('aria-label', nodeLabel(node) + ' · ' + stateLabel(lang(), nodeState))
        if (node.openSessionId) group.dataset.openSession = node.openSessionId
        if (node.foreground) group.dataset.foreground = 'true'
        if (node.openEventId) group.dataset.openEvent = node.openEventId
        if (node.openRequestId) group.dataset.openRequest = node.openRequestId
        if (node.agent && node.type === 'agent') paintAgent(group, node.agent)
        if (node.type === 'hub') {
          group.removeAttribute('tabindex')
          group.removeAttribute('role')
          group.innerHTML = '<ellipse class="gc-hub__orbit" rx="116" ry="92"/><ellipse class="gc-hub__orbit" rx="131" ry="108"/>' +
            '<ellipse class="gc-hub__body" rx="63" ry="44"/><ellipse class="gc-hub__mark" cx="0" cy="-19" rx="14" ry="10"/>' +
            '<text class="gc-hub__label" y="8">Orca</text>'
          const subtitle = svgElement(doc, 'text', 'gc-hub__subtitle')
          subtitle.setAttribute('y', '25')
          subtitle.textContent = msg('command')
          group.append(subtitle)
          group.setAttribute('transform', 'translate(' + node.cx + ' ' + node.cy + ')')
          nodesHost.append(group)
          continue
        }
        const rect = svgElement(doc, 'rect', 'gc-node__box')
        rect.setAttribute('x', String(node.cx - NODE_WIDTH / 2))
        rect.setAttribute('y', String(node.cy - NODE_HEIGHT / 2))
        rect.setAttribute('width', String(NODE_WIDTH))
        rect.setAttribute('height', String(NODE_HEIGHT))
        rect.setAttribute('rx', '9')
        const marker = svgElement(doc, 'circle', 'gc-node__marker')
        marker.setAttribute('cx', String(node.cx - NODE_WIDTH / 2 + 13))
        marker.setAttribute('cy', String(node.cy))
        marker.setAttribute('r', '4')
        const label = svgElement(doc, 'text', 'gc-node__label')
        label.setAttribute('x', String(node.cx - NODE_WIDTH / 2 + 22))
        label.setAttribute('y', String(node.cy - 1))
        label.textContent =
          nodeLabel(node).length > 18
            ? nodeLabel(node).slice(0, 17) + '…'
            : nodeLabel(node)
        const kind = svgElement(doc, 'text', 'gc-node__kind')
        kind.setAttribute('x', String(node.cx - NODE_WIDTH / 2 + 22))
        kind.setAttribute('y', String(node.cy + 10))
        const kindText =
          node.type === 'agent'
            ? stateLabel(lang(), node.state)
            : node.type === 'request'
            ? msg('requestRecord')
            : node.kind || stateLabel(lang(), node.state)
        kind.textContent = node.type === 'agent' ? kindText : kindText + ' · ' + stateLabel(lang(), nodeState)
        group.append(rect, marker, label, kind)
        if (node.id === state.selectedNodeId) group.classList.add('is-selected')
        nodesHost.append(group)
      }
      applyViewTransform()
      renderNodeDetail()
    }

    function findTimelineIndexForNode(node) {
      if (!node) return -1
      const events = state.timeline.events
      for (let index = events.length - 1; index >= 0; index -= 1) {
        const event = events[index]
        if (event.nodeId === node.id || event.id === node.id || event.id === node.eventId) {
          return index
        }
      }
      return -1
    }

    function nodeAuditRef(node) {
      if (!node || node.kind === 'session') return null
      const event = state.timeline.events.find(
        (item) =>
          (node.eventId && item.id === node.eventId) ||
          (item.id === node.id && (item.auditKey || item.tool))
      )
      const isAudit =
        node.auditKey != null ||
        node.source === 'audit' ||
        (event && event.auditSource === 'audit') ||
        (node.id && String(node.id).indexOf('audit:') === 0)
      if (!isAudit) return null
      const auditKey =
        node.auditKey ||
        (event && event.auditKey) ||
        (node.at != null
          ? String(node.at) +
            '|' +
            (node.terminal || '') +
            '|' +
            (node.tool || '') +
            '|' +
            (node.rule || '')
          : null)
      const at = node.at != null ? node.at : event && event.at
      const tool = node.tool || (event && event.tool)
      if (!auditKey && at == null) return null
      return {
        auditKey,
        at: at != null ? at : null,
        tool: tool || null,
        eventId: node.eventId || (event && event.id) || null
      }
    }

    function renderNodeDetail() {
      const host = ref('node-detail')
      if (!host) return
      host.replaceChildren()
      const session = selectedSession()
      if (!state.selectedNodeId) {
        host.append(element(doc, 'p', 'gc-empty', msg('nodePick')))
        return
      }
      const node = state.topology.nodes.find((item) => item.id === state.selectedNodeId)
      if (!node) {
        host.append(element(doc, 'p', 'gc-empty', msg('nodePick')))
        return
      }
      const head = element(doc, 'div', 'gc-detail__head')
      head.append(
        element(doc, 'strong', 'gc-detail__title', nodeLabel(node)),
        element(doc, 'span', 'gc-badge', stateLabel(lang(), nodeStateOf(node)))
      )
      host.append(head)
      const grid = element(doc, 'dl', 'gc-detail__grid')
      const rows = []
      if (node.type === 'request') {
        rows.push([msg('kind'), msg('requestRecord')])
        rows.push([msg('model'), node.meta && node.meta.model ? node.meta.model : '—'])
        if (node.meta && node.meta.totalTokens != null) {
          rows.push([msg('tokens'), String(node.meta.totalTokens)])
        }
        if (node.meta && node.meta.durationMs != null) {
          rows.push([msg('duration'), formatDuration(node.meta.durationMs)])
        }
        if (node.meta && node.meta.requestState) {
          rows.push([msg('requestState'), String(node.meta.requestState)])
        }
      } else if (node.kind) {
        rows.push([msg('kind'), node.kind])
      }
      if (node.source) rows.push([msg('source'), node.source])
      rows.push([msg('agent'), node.agent || (session && session.agent) || '—'])
      if (node.at != null) rows.push([msg('eventAt'), formatDate(node.at)])
      if (node.detail) rows.push([msg('eventDetail'), node.detail])
      for (const [key, value] of rows) {
        grid.append(element(doc, 'dt', null, key), element(doc, 'dd', null, value))
      }
      host.append(grid)
      if (session?.realSessionId && node.type === 'request' && node.meta?.requestId) {
        const request = element(doc, 'button', 'gc-link', msg('viewRequest'))
        request.type = 'button'
        request.dataset.gcAction = 'open-requests'
        request.dataset.requestId = node.meta.requestId
        host.append(request)
      }
      const auditRef = nodeAuditRef(node)
      if (auditRef) {
        const locate = element(doc, 'button', 'gc-link', msg('locateAudit'))
        locate.type = 'button'
        locate.dataset.gcAction = 'locate-audit'
        if (auditRef.auditKey) locate.dataset.auditKey = auditRef.auditKey
        if (auditRef.at != null) locate.dataset.auditAt = String(auditRef.at)
        if (auditRef.tool) locate.dataset.auditTool = auditRef.tool
        host.append(locate)
      }
    }

    function renderTimeline() {
      const host = ref('timeline-track')
      const scrub = ref('scrub')
      const note = ref('timeline-note')
      const history = ref('history-note')
      if (!host) return
      const events = state.timeline.events
      host.replaceChildren()
      const index = state.replayIndex == null ? events.length - 1 : state.replayIndex
      if (!events.length) {
        host.append(element(doc, 'p', 'gc-empty', msg('timelineEmpty')))
        if (note) note.textContent = ''
        if (scrub) {
          scrub.max = '0'
          scrub.value = '0'
          scrub.disabled = true
        }
        if (history) history.hidden = true
        setPlayLabel(false)
        return
      }
      events.forEach((event, eventIndex) => {
        const chip = element(doc, 'button', 'gc-step')
        chip.type = 'button'
        chip.dataset.timelineIndex = String(eventIndex)
        chip.dataset.phase = event.phase
        if (event.auditSource) chip.dataset.source = event.auditSource
        chip.setAttribute('role', 'listitem')
        chip.classList.toggle('is-current', eventIndex === index)
        chip.classList.toggle('is-future', eventIndex > index)
        const time = element(doc, 'span', 'gc-step__time', formatClock(event.at))
        const label = element(doc, 'span', 'gc-step__label', timelineLabel(event))
        const dot = element(doc, 'span', 'gc-step__dot')
        chip.append(dot, time, label)
        chip.title =
          formatDate(event.at) +
          ' · ' +
          timelineLabel(event) +
          (event.detail ? ' · ' + event.detail : '') +
          (event.auditSource ? ' · ' + event.auditSource : '')
        host.append(chip)
      })
      const position = msg('replayPosition', {
        index: String(index + 1),
        total: String(events.length)
      })
      if (note) note.textContent = position
      setText('replay-pos', position)
      if (scrub) {
        scrub.disabled = false
        scrub.max = String(Math.max(0, events.length - 1))
        scrub.value = String(Math.max(0, index))
      }
      if (history) {
        history.hidden = !state.timeline.truncated
        history.textContent = state.timeline.truncated
          ? state.timeline.note || msg('historyUnavailable')
          : ''
      }
      setPlayLabel(state.playing)
    }

    function setPlayLabel(playing) {
      const play = ref('play')
      if (!play) return
      play.textContent = msg(playing ? 'pause' : 'play')
      play.setAttribute('aria-pressed', playing ? 'true' : 'false')
    }

    function callData(name, args) {
      for (const source of [ops, state.model]) {
        if (!source || typeof source[name] !== 'function') continue
        try {
          return source[name].apply(source, [state.model].concat(args))
        } catch (error) {
          /* try the next source */
        }
      }
      return null
    }

    function currentReplayRaw(index, session) {
      if (!session) return null
      const event = state.timeline.events[index]
      const cursor = event && finite(event.at) ? event.at : null
      if (cursor == null) return null
      return callData('replayAt', [session.id, cursor])
    }

    function derivedReplay(index) {
      const active = new Set()
      const completed = new Set()
      const events = state.timeline.events
      for (let eventIndex = 0; eventIndex <= index && eventIndex < events.length; eventIndex += 1) {
        const event = events[eventIndex]
        const nodeId = event.nodeId
        if (!nodeId) continue
        if (eventIndex === index) active.add(nodeId)
        else completed.add(nodeId)
      }
      return { active, completed }
    }

    function setReplay(index, options) {
      if (state.graphView === 'overview') setGraphView('session')
      const events = state.timeline.events
      if (!events.length) {
        state.replayIndex = null
        state.replayEventId = null
        state.replayPending = false
        state.replay = null
        renderTopology()
        renderTimeline()
        return
      }
      const clamped = clamp(index, 0, events.length - 1)
      state.replayIndex = clamped
      state.replayEventId = events[clamped] && events[clamped].id != null
        ? String(events[clamped].id)
        : null
      state.replayPending = false
      state.followLive = clamped >= events.length - 1
      const session = selectedSession()
      const normalized = normalizeReplay(currentReplayRaw(clamped, session))
      state.replay = normalized || derivedReplay(clamped)
      renderTopology()
      renderTimeline()
      if (options && options.stop) stopPlay()
    }

    function stopPlay() {
      if (state.playTimer) {
        win.clearInterval(state.playTimer)
        state.playTimer = null
      }
      state.playing = false
      setPlayLabel(false)
    }

    function startPlay() {
      const events = state.timeline.events
      if (!events.length) return
      if (state.replayIndex == null || state.replayIndex >= events.length - 1) {
        state.replayIndex = -1
        // The first tick reveals event 0. Record that intent so a refresh
        // between the click and the tick cannot treat the old live cursor as
        // "follow the newest" and end playback.
        state.replayPending = true
        state.replayEventId = events[0] && events[0].id != null ? String(events[0].id) : null
        state.followLive = false
      } else {
        state.replayPending = false
      }
      state.playing = true
      setPlayLabel(true)
      const interval = Math.max(160, 900 / state.speed)
      if (state.playTimer) win.clearInterval(state.playTimer)
      state.playTimer = win.setInterval(() => {
        const total = state.timeline.events.length
        if (state.replayIndex == null || state.replayIndex >= total - 1) {
          stopPlay()
          return
        }
        setReplay(state.replayIndex + 1)
      }, interval)
    }

    function togglePlay() {
      if (state.playing) stopPlay()
      else startPlay()
    }

    function refreshSelection() {
      renderForeground()
      const session = selectedSession()
      setText('command-title', session ? msg('viewingSession') + ' · ' + sessionLabel(session) : '')
      if (!session) {
        state.topology = { nodes: [], edges: [], width: 640, height: 360 }
        state.timeline = { events: [], truncated: false }
        state.replay = null
        state.replayIndex = null
        state.replayEventId = null
        state.replayPending = false
        state.selectedNodeId = null
        state.timelineSessionId = null
        stopPlay()
        renderTopology()
        renderTimeline()
        renderNodeDetail()
        return
      }

      const previousSessionId = state.timelineSessionId
      const previousLength = state.timeline.events.length
      const previousIndex = state.replayIndex
      const previousEventId = state.replayEventId
      const sameSession = previousSessionId === session.id
      const pendingStart = sameSession && state.replayPending
      // Live means "show the newest event", so a later refresh stays live even
      // when events are appended. A pending play start is not live.
      const wasLive =
        sameSession &&
        !pendingStart &&
        (state.followLive ||
          previousIndex == null ||
          previousIndex >= previousLength - 1)
      const wasPlaying = state.playing
      let targetEventId = sameSession ? previousEventId : null
      if (!targetEventId && sameSession && !pendingStart && previousIndex != null) {
        const previous = state.timeline.events[previousIndex]
        targetEventId = previous && previous.id != null ? String(previous.id) : null
      }

      let topologyRaw = callData('topologyFor', [session.id])
      if (!topologyRaw && session.raw && session.raw.topology) topologyRaw = session.raw.topology
      const normalizedTopology = normalizeTopology(topologyRaw)
      state.topology = {
        ...layoutTopology(normalizedTopology, ref('canvas')?.clientWidth || 0),
        graph: normalizedTopology.graph
      }

      let timelineRaw = callData('timelineFor', [session.id])
      if (!timelineRaw && session.raw && session.raw.events) {
        timelineRaw = { events: session.raw.events, truncated: session.raw.eventsTruncated === true }
      }
      state.timeline = timelinePayload(timelineRaw)
      const modelCoverage = state.model && state.model.coverage
      const modelInputs = state.model && state.model.inputs
      if (
        (modelCoverage && modelCoverage.replayHistory === false) ||
        (modelInputs && modelInputs.auditTruncated === true)
      ) {
        state.timeline.truncated = true
      }
      state.timelineSessionId = session.id

      const events = state.timeline.events
      let nextIndex = events.length - 1
      let restored = false
      if (sameSession && pendingStart && events.length) {
        // Materialize the first tick's target without touching the interval,
        // so playback keeps its original cadence.
        nextIndex = 0
        restored = true
      } else if (sameSession && !wasLive && targetEventId) {
        const found = events.findIndex((event) => event.id != null && String(event.id) === targetEventId)
        if (found >= 0) {
          nextIndex = found
          restored = true
        }
      }
      // Resume only while there is still a future event to show. Otherwise the
      // session switch / vanished cursor / live fallback ends playback.
      if (!(sameSession && wasPlaying && restored && nextIndex < events.length - 1)) {
        stopPlay()
      }
      // A switched session, a live cursor, or a target that dropped out of the
      // loaded history all fall back to the newest event.
      state.replayIndex = events.length ? Math.max(0, nextIndex) : null
      state.replayEventId =
        state.replayIndex == null || !events[state.replayIndex]
          ? null
          : events[state.replayIndex].id != null
            ? String(events[state.replayIndex].id)
            : null
      state.replayPending = false
      state.followLive = state.replayIndex != null && state.replayIndex >= events.length - 1
      state.replay = state.replayIndex == null
        ? null
        : normalizeReplay(currentReplayRaw(state.replayIndex, session)) ||
          derivedReplay(state.replayIndex)
      if (
        state.selectedNodeId &&
        !state.topology.nodes.some((node) => node.id === state.selectedNodeId)
      ) {
        state.selectedNodeId = null
      }
      renderTopology()
      renderTimeline()
      renderNodeDetail()
    }

    function selectSession(id, notify) {
      const session = state.sessions.find((item) => item.id === id) || null
      if (!session) return
      inspectSession(session)
      state.selectedId = session.id
      state.selectedNodeId = null
      state.replayIndex = null
      state.replayEventId = null
      state.replayPending = false
      state.timelineSessionId = null
      if (ref('search')) ref('search').value = state.search
      renderRobots()
      refreshSelection()
      renderSafety()
      if (notify && typeof config.onSelectSession === 'function') {
        config.onSelectSession(publicSession(session))
      }
    }

    function publicSession(session) {
      return {
        id: session.id,
        realSessionId: session.realSessionId || null,
        agent: session.agent,
        title: session.title,
        workspace: session.workspace,
        workspaceId: session.workspaceId,
        state: session.state,
        stateKnown: session.stateKnown === true,
        terminal: session.terminal,
        focus: session.focus === true,
        requestTurns: session.requestTurns || 0,
        requestFallback: session.requestFallback === true,
        requestView: session.requestView === true,
        requestUnavailable: session.requestUnavailable || null
      }
    }

    function notifySessions() {
      if (typeof config.onSessions !== 'function') return
      const signature = JSON.stringify(
        state.sessions.map((session) => [
          session.id,
          session.realSessionId,
          session.agent,
          session.title,
          session.workspace,
          session.state,
          session.terminal
        ])
      )
      if (signature === state.sessionsSignature) return
      state.sessionsSignature = signature
      config.onSessions(state.sessions.map(publicSession))
    }

    /**
     * Hand the panel the model's exact raw-audit references for the audit
     * array it is showing. The array identity travels with the links so the
     * panel can refuse a mapping once the rows have been replaced.
     */
    function notifyAuditAttribution(model) {
      if (typeof config.onAuditAttribution !== 'function') return
      const audit = state.payload && state.payload.audit
      const events = Array.isArray(audit)
        ? audit
        : audit && Array.isArray(audit.events)
          ? audit.events
          : null
      if (!events || !ops || typeof ops.auditAttribution !== 'function') {
        config.onAuditAttribution(null)
        return
      }
      let links = null
      try {
        links = ops.auditAttribution(model)
      } catch (error) {
        links = null
      }
      config.onAuditAttribution(links ? { events: events, links: links } : null)
    }

    function setUnavailable(kind, detail) {
      const box = ref('unavailable')
      const main = ref('main')
      const metrics = ref('metrics')
      const safety = ref('safety')
      const timeline = ref('timeline')
      if (box) {
        box.hidden = false
        setText(
          'unavailable-title',
          kind === 'failed' ? msg('dataFailed') : msg(kind === 'loading' ? 'dataLoading' : 'dataUnavailable')
        )
        setText(
          'unavailable-hint',
          kind === 'loading' ? '' : detail || msg('dataUnavailableHint')
        )
      }
      for (const node of [main, metrics, safety, timeline]) {
        if (node) node.hidden = true
      }
      root.dataset.state = kind === 'failed' ? 'failed' : kind === 'loading' ? 'loading' : 'unavailable'
      notifySessions()
      if (typeof config.onAuditAttribution === 'function') config.onAuditAttribution(null)
      const result = { active: false, pending: kind === 'loading', sessions: [] }
      notifyState(result)
      return result
    }

    function notifyState(result) {
      if (typeof config.onStateChange === 'function') config.onStateChange(result)
    }

    function ensureOps() {
      if (ops) return
      if (state.opsPending || state.opsFailed) return
      state.opsPending = true
      Promise.resolve()
        .then(() => loadOps())
        .then((loaded) => {
          state.opsPending = false
          if (loaded && typeof loaded.buildModel === 'function') {
            ops = loaded
            render(state.payload)
          } else {
            state.opsFailed = true
            render(state.payload)
          }
        })
        .catch((error) => {
          state.opsPending = false
          state.opsFailed = true
          state.opsError = error && error.message ? error.message : String(error)
          render(state.payload)
        })
    }

    function render(payload) {
      if (state.destroyed) return { active: false, pending: false, sessions: [] }
      state.payload = payload && typeof payload === 'object' ? payload : {}
      if (state.builtLanguage !== lang()) buildShell()

      if (!ops || typeof ops.buildModel !== 'function') {
        ensureOps()
        state.sessions = []
        state.sessionsSignature = ''
        return setUnavailable(state.opsPending ? 'loading' : 'unavailable')
      }

      let model = null
      try {
        model = ops.buildModel({
          agents: state.payload.agents || null,
          focus: state.payload.focus || null,
          inspection: state.inspectedSession,
          sessionView: state.payload.sessionView || null,
          phases: state.payload.phases || null,
          audit: state.payload.audit || null,
          guard: state.payload.guard || null,
          journal: state.payload.journal || null,
          now: now()
        })
      } catch (error) {
        state.opsError = error && error.message ? error.message : String(error)
        state.sessions = []
        state.sessionsSignature = ''
        return setUnavailable('failed', state.opsError)
      }
      if (!model || typeof model !== 'object') {
        state.sessions = []
        state.sessionsSignature = ''
        return setUnavailable('failed')
      }

      state.model = model
      state.sessions = normalizeSessions(model)
      state.built = true
      notifyAuditAttribution(model)
      root.dataset.state = 'ready'
      const box = ref('unavailable')
      if (box) box.hidden = true
      for (const name of ['main', 'metrics', 'safety', 'timeline']) {
        const node = ref(name)
        if (node) node.hidden = false
      }

      const mapping = mappingInfo(model, state.sessions, state.payload)
      setText('mapping', mappingText(lang(), mapping))
      const mappingNode = ref('mapping')
      if (mappingNode) {
        mappingNode.dataset.kind = mapping.kind
        mappingNode.title = mapping.note || mappingText(lang(), mapping)
      }
      renderSourceBadge(model)

      installHosts()
      buildFilterOptions()
      updateMetrics(metricsFor(state.payload, state.sessions))

      const visible = visibleSessions()
      ensureSelection(visible)

      renderRobots()
      refreshSelection()
      renderSafety()
      notifySessions()
      const result = { active: true, sessions: state.sessions.map(publicSession) }
      notifyState(result)
      return result
    }

    function locateAuditFrom(target) {
      if (typeof config.onLocateAudit !== 'function') return
      config.onLocateAudit({
        auditKey: target.dataset.auditKey || null,
        at: target.dataset.auditAt != null ? Number(target.dataset.auditAt) : null,
        tool: target.dataset.auditTool || null
      })
    }

    function onAction(name, target) {
      if (name === 'follow-foreground') {
        if (!state.inspectedSession) return
        stopPlay()
        state.inspectedSession = null
        render(state.payload)
        return
      }
      if (name === 'graph-overview' || name === 'graph-session') {
        stopPlay()
        setGraphView(name === 'graph-overview' ? 'overview' : 'session')
        return
      }
      if (name === 'animations') {
        state.animationsOff = !state.animationsOff
        root.dataset.animations = state.animationsOff ? 'off' : 'on'
        if (state.animationsOff) {
          if (state.countRaf && win.cancelAnimationFrame) win.cancelAnimationFrame(state.countRaf)
          state.countRaf = 0
          for (const item of state.countQueue) item.node.textContent = String(item.to)
          state.countQueue = []
        }
        const toggle = ref('anim-toggle')
        if (toggle) {
          toggle.setAttribute('aria-pressed', state.animationsOff ? 'true' : 'false')
          toggle.textContent = state.animationsOff ? msg('animationsOn') : msg('animationsOff')
        }
        return
      }
      if (name === 'load-session-view') {
        const id = target.dataset.sessionId
        const session = id
          ? state.sessions.find((candidate) => candidate.id === id)
          : selectedSession()
        if (
          session &&
          session.realSessionId &&
          typeof config.onLoadSessionView === 'function'
        ) {
          config.onLoadSessionView(publicSession(session))
        }
        return
      }
      if (name === 'focus-audit') {
        if (typeof config.onFocusAudit === 'function') config.onFocusAudit(null)
        return
      }
      if (name === 'locate-audit') {
        locateAuditFrom(target)
        return
      }
      if (name === 'select-session') {
        selectSession(target.dataset.sessionId, true)
        return
      }
      if (name === 'filter-session') {
        const session = selectedSession()
        if (session && typeof config.onSelectSession === 'function') {
          config.onSelectSession(publicSession(session))
        }
        return
      }
      if (name === 'open-requests') {
        const id = target.dataset.sessionId
        const session = id
          ? state.sessions.find((candidate) => candidate.id === id)
          : selectedSession()
        openSessionRequests(session, target.dataset.requestId)
        return
      }
      if (name === 'zoom-in') {
        zoomBy(1.25)
        return
      }
      if (name === 'zoom-out') {
        zoomBy(0.8)
        return
      }
      if (name === 'fit') {
        state.view = { tx: 0, ty: 0, k: 1 }
        applyViewTransform()
        return
      }
      if (name === 'replay-prev') {
        inspectSession(selectedSession())
        stopPlay()
        const index = state.replayIndex == null ? 0 : state.replayIndex
        setReplay(index - 1)
        return
      }
      if (name === 'replay-next') {
        inspectSession(selectedSession())
        stopPlay()
        const index = state.replayIndex == null ? -1 : state.replayIndex
        setReplay(index + 1)
        return
      }
      if (name === 'replay-play') {
        inspectSession(selectedSession())
        togglePlay()
        return
      }
      if (name === 'replay-live') {
        stopPlay()
        setReplay(state.timeline.events.length - 1)
        return
      }
      if (name === 'select-metric') {
        selectMetric(target.dataset.metric)
        return
      }
    }

    function zoomBy(factor) {
      const next = clamp(state.view.k * factor, 0.4, 2.6)
      const ratio = next / state.view.k
      const centerX = state.graphSize.width / 2
      const centerY = state.graphSize.height / 2
      state.view.tx = centerX - (centerX - state.view.tx) * ratio
      state.view.ty = centerY - (centerY - state.view.ty) * ratio
      state.view.k = next
      applyViewTransform()
    }

    function selectMetric(id) {
      const def = METRIC_DEFS.find((item) => item.id === id)
      if (!def) return
      if (state.metricFilter === id) {
        state.metricFilter = null
        state.stateFilter = 'all'
      } else {
        state.metricFilter = id
        const stateForMetric = { working: 'working', done: 'done', waiting: 'waiting' }[id]
        state.stateFilter = stateForMetric || 'all'
      }
      if (id === 'auditEvents' || id === 'dropped') {
        if (typeof config.onFocusAudit === 'function') config.onFocusAudit(null)
      } else {
        const workbench = ref('workbench')
        if (workbench) workbench.open = true
      }
      if (ref('state')) ref('state').value = state.stateFilter
      const visible = visibleSessions()
      ensureSelection(visible)
      updateMetrics(state.metrics)
      renderRobots()
      refreshSelection()
      renderSafety()
    }

    function openSessionRequests(session, requestId) {
      if (!session?.realSessionId || typeof config.onOpenRequests !== 'function') return false
      config.onOpenRequests({
        ...publicSession(session),
        title: sessionLabel(session),
        requestId: requestId || null
      })
      return true
    }

    function activateGraphNode(target) {
      if (target.dataset.openSession) {
        if (target.dataset.openRequest) {
          const session = state.sessions.find((item) => item.id === target.dataset.openSession)
          if (openSessionRequests(session, target.dataset.openRequest)) return
        }
        const eventId = target.dataset.openEvent
        setGraphView('session')
        selectSession(target.dataset.openSession, true)
        if (!eventId) return
        const event = state.topology.nodes.find((node) => node.id === eventId)
        if (!event) return
        state.selectedNodeId = event.id
        const index = findTimelineIndexForNode(event)
        if (index >= 0) setReplay(index, { stop: true })
        else renderTopology()
        return
      }
      if (state.graphView === 'overview') return
      const id = target.getAttribute('data-node-id')
      state.selectedNodeId = id
      const node = state.topology.nodes.find((item) => item.id === id)
      const index = findTimelineIndexForNode(node)
      if (index >= 0) {
        inspectSession(selectedSession())
        setReplay(index, { stop: true })
      }
      else renderTopology()
    }

    function onClick(event) {
      const target = event.target && event.target.closest ? event.target : null
      if (!target) return
      const action = target.closest('[data-gc-action]')
      if (action) {
        onAction(action.dataset.gcAction, action)
        return
      }
      const card = target.closest('[data-session-id]')
      if (card) {
        selectSession(card.dataset.sessionId, true)
        return
      }
      const node = target.closest('[data-node-id]')
      if (node) {
        activateGraphNode(node)
        return
      }
      const step = target.closest('[data-timeline-index]')
      if (step) {
        inspectSession(selectedSession())
        setReplay(Number(step.dataset.timelineIndex), { stop: true })
      }
    }

    function onKeydown(event) {
      if (event.key !== 'Enter' && event.key !== ' ') return
      const target = event.target
      if (!target || !target.getAttribute) return
      if (target.getAttribute('data-node-id')) {
        event.preventDefault()
        activateGraphNode(target)
      }
    }

    function onInput(event) {
      const target = event.target
      if (!target || !target.dataset) return
      if (target === ref('search')) {
        state.search = target.value || ''
        state.metricFilter = null
        const visible = visibleSessions()
        ensureSelection(visible)
        renderRobots()
        refreshSelection()
        renderSafety()
      }
      if (target === ref('scrub') && !state.playing) {
        const value = Number(target.value)
        if (Number.isFinite(value)) {
          inspectSession(selectedSession())
          setReplay(value, { stop: true })
        }
      }
    }

    function onChange(event) {
      const target = event.target
      if (!target || !target.dataset) return
      if (target === ref('state')) {
        state.stateFilter = target.value || 'all'
        state.metricFilter = null
        const visible = visibleSessions()
        ensureSelection(visible)
        updateMetrics(state.metrics)
        renderRobots()
        refreshSelection()
        renderSafety()
      }
      if (target === ref('workspace')) {
        state.workspaceFilter = target.value || 'all'
        state.metricFilter = null
        const visible = visibleSessions()
        ensureSelection(visible)
        renderRobots()
        refreshSelection()
        renderSafety()
      }
      if (target === ref('speed')) {
        state.speed = Number(target.value) || 1
        if (state.playing) {
          stopPlay()
          startPlay()
        }
      }
    }

    function onWheel(event) {
      if (!event.ctrlKey || !event.deltaY || !event.cancelable) return
      const svg = ref('svg')
      if (!svg || !svg.contains(event.target) || !ref('nodes')?.childElementCount) return
      event.preventDefault()
      const rect = svg.getBoundingClientRect ? svg.getBoundingClientRect() : null
      const { width, height } = state.graphSize
      const scale = rect ? Math.min(rect.width / width, rect.height / height) : 0
      const pointerX = scale ? (event.clientX - rect.left - (rect.width - width * scale) / 2) / scale : width / 2
      const pointerY = scale ? (event.clientY - rect.top - (rect.height - height * scale) / 2) / scale : height / 2
      const factor = event.deltaY < 0 ? 1.12 : 0.89
      const next = clamp(state.view.k * factor, 0.4, 2.6)
      const ratio = next / state.view.k
      state.view.tx = pointerX - (pointerX - state.view.tx) * ratio
      state.view.ty = pointerY - (pointerY - state.view.ty) * ratio
      state.view.k = next
      applyViewTransform()
    }

    function onPointerDown(event) {
      if (event.button != null && event.button !== 0) return
      const target = event.target
      if (target && target.closest && target.closest('[data-node-id]')) return
      if (!state.topology.nodes.length) return
      state.drag = {
        x: event.clientX,
        y: event.clientY,
        tx: state.view.tx,
        ty: state.view.ty
      }
      const svg = ref('svg')
      if (svg && svg.setPointerCapture && event.pointerId != null) {
        try {
          svg.setPointerCapture(event.pointerId)
        } catch (error) {
          /* jsdom and old engines have no pointer capture */
        }
      }
    }

    function onPointerMove(event) {
      if (!state.drag) return
      state.view.tx = state.drag.tx + (event.clientX - state.drag.x)
      state.view.ty = state.drag.ty + (event.clientY - state.drag.y)
      applyViewTransform()
    }

    function onPointerUp() {
      state.drag = null
    }

    function setPaused(paused) {
      state.paused = !!paused
      root.dataset.paused = paused ? 'true' : 'false'
      if (paused) {
        stopPlay()
        if (state.countRaf && win.cancelAnimationFrame) win.cancelAnimationFrame(state.countRaf)
        state.countRaf = 0
        for (const item of state.countQueue) item.node.textContent = String(item.to)
        state.countQueue = []
      }
    }

    function onVisibility() {
      setPaused(doc.visibilityState === 'hidden')
    }

    function onResize() {
      const canvas = ref('canvas')
      if (state.graphView !== 'overview' || !canvas?.clientWidth) return
      const wide = canvas.clientWidth >= 550
      if (wide !== (state.graphSize.width === 830)) {
        state.view = { tx: 0, ty: 0, k: 1 }
        renderTopology()
      }
    }

    win.addEventListener('resize', onResize)
    root.addEventListener('click', onClick)
    root.addEventListener('keydown', onKeydown)
    root.addEventListener('input', onInput)
    root.addEventListener('change', onChange)
    root.addEventListener('wheel', onWheel, { passive: false })
    root.addEventListener('pointerdown', onPointerDown)
    root.addEventListener('pointermove', onPointerMove)
    root.addEventListener('pointerup', onPointerUp)
    root.addEventListener('pointercancel', onPointerUp)
    if (doc && doc.addEventListener) {
      doc.addEventListener('visibilitychange', onVisibility)
    }
    if (reducedQuery && reducedQuery.addEventListener) {
      reducedQuery.addEventListener('change', function (event) {
        state.reduced = !!event.matches
        root.dataset.reduced = state.reduced ? 'true' : 'false'
      })
    }
    if (typeof win.IntersectionObserver === 'function') {
      state.observer = new win.IntersectionObserver(function (entries) {
        const visible = entries.some((entry) => entry.isIntersecting)
        setPaused(!visible)
      })
      state.observer.observe(root)
    }

    buildShell()

    const handle = {
      version: VERSION,
      render,
      getInspectedSessionId: () => state.inspectedSession?.realSessionId || null,
      destroy: function () {
        state.destroyed = true
        stopPlay()
        if (state.countRaf && win.cancelAnimationFrame) win.cancelAnimationFrame(state.countRaf)
        state.countRaf = 0
        if (state.observer) state.observer.disconnect()
        if (doc && doc.removeEventListener) {
          doc.removeEventListener('visibilitychange', onVisibility)
        }
        root.removeEventListener('click', onClick)
        root.removeEventListener('keydown', onKeydown)
        root.removeEventListener('input', onInput)
        root.removeEventListener('change', onChange)
        root.removeEventListener('wheel', onWheel)
        win.removeEventListener('resize', onResize)
        root.removeEventListener('pointerdown', onPointerDown)
        root.removeEventListener('pointermove', onPointerMove)
        root.removeEventListener('pointerup', onPointerUp)
        root.removeEventListener('pointercancel', onPointerUp)
      },
      setAnimationsOff: function (off) {
        state.animationsOff = !!off
        root.dataset.animations = state.animationsOff ? 'off' : 'on'
        const toggle = ref('anim-toggle')
        if (toggle) {
          toggle.setAttribute('aria-pressed', state.animationsOff ? 'true' : 'false')
          toggle.textContent = state.animationsOff ? msg('animationsOn') : msg('animationsOff')
        }
      },
      getState: function () {
        return {
          selectedId: state.selectedId,
          selectedNodeId: state.selectedNodeId,
          replayIndex: state.replayIndex,
          replayEventId: state.replayEventId,
          replayPending: state.replayPending,
          timelineSessionId: state.timelineSessionId,
          followLive: state.followLive,
          playing: state.playing,
          timerActive: state.playTimer != null,
          animationsOff: state.animationsOff,
          reduced: state.reduced,
          paused: state.paused
        }
      }
    }
    return handle
  }

  global.OrcaFxGuardCenter = {
    version: VERSION,
    create: create,
    messages: MESSAGES
  }
})(typeof window !== 'undefined' ? window : this)
