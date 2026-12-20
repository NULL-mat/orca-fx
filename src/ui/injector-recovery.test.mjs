// End-to-end recovery checks for the standalone injector against a fake CDP
// endpoint. Each test uses a temporary ORCA_USER_DATA_PATH and a localhost
// server, so it never touches the running Orca instance or its debug port.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { WebSocketServer } from 'ws'

const INJECTOR = fileURLToPath(new URL('../../tools/ui-inject.mjs', import.meta.url))
const CONFIG_BODY = JSON.stringify({
  version: 1,
  compact: true,
  customCss: '/* injector-recovery-test */',
  updatedAt: 123
})

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function waitFor(predicate, label, timeoutMs = 9000) {
  const started = Date.now()
  for (;;) {
    let value
    try {
      value = predicate()
    } catch {
      value = undefined
    }
    if (value) return value
    if (Date.now() - started > timeoutMs) {
      throw new Error(`timed out waiting for ${label}`)
    }
    await delay(80)
  }
}

function createDataRoot() {
  const root = mkdtempSync(join(tmpdir(), 'orca-fx-injector-'))
  mkdirSync(join(root, 'orca-fx'), { recursive: true })
  writeFileSync(join(root, 'orca-fx', 'ui-config.json'), CONFIG_BODY)
  return root
}

function writePort(root, port) {
  writeFileSync(
    join(root, 'DevToolsActivePort'),
    `${port}\n/devtools/browser/fake-browser\n`
  )
}

function readStatus(root) {
  try {
    return JSON.parse(readFileSync(join(root, 'orca-fx', 'ui-status.json'), 'utf8'))
  } catch {
    return null
  }
}

async function createFakeCdp() {
  const state = {
    applies: [],
    removes: [],
    connections: 0,
    activeSockets: new Set(),
    maxConcurrent: 0
  }
  let port = 0
  const server = createServer((request, response) => {
    if (request.url === '/json/list') {
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(
        JSON.stringify([
          {
            id: 'page-1',
            type: 'page',
            title: 'Orca',
            url: 'http://localhost/renderer/index.html',
            webSocketDebuggerUrl: `ws://127.0.0.1:${port}/devtools/page/page-1`
          }
        ])
      )
      return
    }
    response.writeHead(404)
    response.end()
  })
  const wss = new WebSocketServer({ server })
  const reply = (ws, id, result) => {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify({ id, result }))
    }
  }
  wss.on('connection', (ws) => {
    state.connections += 1
    state.activeSockets.add(ws)
    state.maxConcurrent = Math.max(state.maxConcurrent, state.activeSockets.size)
    ws.on('close', () => state.activeSockets.delete(ws))
    ws.on('message', (data) => {
      let message
      try {
        message = JSON.parse(String(data))
      } catch {
        return
      }
      if (message.method === 'Runtime.evaluate') {
        const expression = String(message.params?.expression ?? '')
        if (expression.includes("localStorage.setItem('powertools-ui-css'")) {
          state.applies.push(expression)
          reply(ws, message.id, { result: { type: 'boolean', value: true } })
          return
        }
        if (
          expression.includes("localStorage.removeItem('powertools-ui-css')") &&
          expression.includes("document.getElementById('powertools-ui-style')?.remove")
        ) {
          state.removes.push(expression)
          reply(ws, message.id, { result: { type: 'boolean', value: true } })
          return
        }
        if (expression.includes('checkedAt')) {
          reply(ws, message.id, {
            result: {
              type: 'object',
              value: {
                checkedAt: Date.now(),
                editor: true,
                editorFallback: false,
                transcript: true,
                transcriptFallback: false,
                userMessage: true,
                worktreeCard: true,
                working: false,
                statusGlyph: false,
                style: true,
                observer: null,
                orb: null,
                orbHost: false,
                metal: null,
                missing: []
              }
            }
          })
          return
        }
        if (expression.includes('stored: Boolean')) {
          reply(ws, message.id, {
            result: { type: 'object', value: { style: true, stored: true } }
          })
          return
        }
        reply(ws, message.id, { result: { type: 'boolean', value: true } })
        return
      }
      if (message.method === 'Page.addScriptToEvaluateOnNewDocument') {
        reply(ws, message.id, { identifier: '1' })
        return
      }
      reply(ws, message.id, {})
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  port = server.address().port
  return {
    port,
    state,
    closeSockets() {
      for (const ws of [...state.activeSockets]) ws.terminate()
    },
    async close() {
      for (const ws of [...state.activeSockets]) ws.terminate()
      await new Promise((resolve) => {
        wss.close(() => {
          server.closeAllConnections?.()
          server.close(() => resolve())
        })
      })
    }
  }
}

function spawnInjector(root, args) {
  const child = spawn(process.execPath, [INJECTOR, ...args], {
    env: { ...process.env, ORCA_USER_DATA_PATH: root },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  let output = ''
  child.stdout.on('data', (chunk) => {
    output += String(chunk)
  })
  child.stderr.on('data', (chunk) => {
    output += String(chunk)
  })
  const exit = new Promise((resolve) => {
    child.on('exit', (code, signal) => resolve({ code, signal }))
  })
  return { child, exit, output: () => output }
}

async function stopInjector(handle) {
  if (handle.child.exitCode === null && handle.child.signalCode === null) {
    handle.child.kill()
  }
  await Promise.race([handle.exit, delay(4000)])
}

test('stale lock and status files are replaced on startup after an update kill', async (t) => {
  const root = createDataRoot()
  const server = await createFakeCdp()
  t.after(async () => {
    await server.close()
    rmSync(root, { recursive: true, force: true })
  })

  // Valid JSON lock whose owner PID is gone, plus a stale disconnected status
  // left behind by the previous Orca plugin host.
  writeFileSync(
    join(root, 'orca-fx', 'ui-inject.lock'),
    JSON.stringify({
      token: 'dead-owner',
      pid: 2147480000,
      threadId: 2,
      role: 'worker',
      startedAt: Date.now() - 60_000
    })
  )
  writeFileSync(
    join(root, 'orca-fx', 'ui-status.json'),
    JSON.stringify({
      connected: false,
      appliedAt: null,
      targets: 0,
      error: 'stale previous process failure',
      version: null,
      diagnostics: { selectors: null }
    })
  )
  writePort(root, server.port)

  const handle = spawnInjector(root, ['--watch'])
  t.after(async () => {
    await stopInjector(handle)
  })

  const status = await waitFor(
    () => {
      const current = readStatus(root)
      return current && current.connected === true && current.targets === 1 ? current : null
    },
    'injector to take over the stale lock and connect'
  )
  assert.equal(status.reconnecting, false)
  assert.equal(status.error, null)
  const lock = JSON.parse(readFileSync(join(root, 'orca-fx', 'ui-inject.lock'), 'utf8'))
  assert.equal(lock.pid, handle.child.pid)
  assert.notEqual(lock.token, 'dead-owner')
  assert.equal(server.state.applies.length, 1)
  assert.match(server.state.applies[0], /injector-recovery-test/)
  // User config is never rewritten by the injector.
  assert.equal(readFileSync(join(root, 'orca-fx', 'ui-config.json'), 'utf8'), CONFIG_BODY)
})

test('a malformed old lock is reclaimed after a short grace period', async (t) => {
  const root = createDataRoot()
  const server = await createFakeCdp()
  t.after(async () => {
    await server.close()
    rmSync(root, { recursive: true, force: true })
  })
  const lockPath = join(root, 'orca-fx', 'ui-inject.lock')
  writeFileSync(lockPath, '{"token":')
  const old = new Date(Date.now() - 10_000)
  utimesSync(lockPath, old, old)
  writePort(root, server.port)

  const handle = spawnInjector(root, ['--watch'])
  t.after(async () => {
    await stopInjector(handle)
  })
  await waitFor(
    () => readStatus(root)?.connected === true,
    'injector to reclaim the malformed lock'
  )
})

test('port rotation and a closed CDP client reconnect without duplicate injection', async (t) => {
  const root = createDataRoot()
  const serverOne = await createFakeCdp()
  const serverTwo = await createFakeCdp()
  t.after(async () => {
    await serverOne.close()
    await serverTwo.close()
    rmSync(root, { recursive: true, force: true })
  })
  writePort(root, serverOne.port)

  const handle = spawnInjector(root, ['--watch'])
  let second = null
  t.after(async () => {
    if (second) await stopInjector(second)
    await stopInjector(handle)
  })

  await waitFor(
    () => readStatus(root)?.connected === true && serverOne.state.applies.length === 1,
    'initial injection'
  )
  // A second standalone injector must exit when the first one owns the lock.
  second = spawnInjector(root, ['--watch'])
  await waitFor(
    () => second.child.exitCode !== null,
    'second injector to exit after lock contention'
  )
  assert.equal(second.child.exitCode, 1, second.output())
  const lock = JSON.parse(readFileSync(join(root, 'orca-fx', 'ui-inject.lock'), 'utf8'))
  assert.equal(lock.pid, handle.child.pid)
  assert.equal(serverOne.state.connections, 1)
  assert.equal(
    serverOne.state.applies.length,
    1,
    `injector log:\n${handle.output()}\napplies:\n${serverOne.state.applies
      .map((item) => item.slice(0, 80))
      .join('\n---\n')}`
  )
  await stopInjector(second)

  // Orca update relaunch: new debug port, old target closes.
  writePort(root, serverTwo.port)
  serverOne.closeSockets()
  await waitFor(
    () => readStatus(root)?.connected === true && serverTwo.state.applies.length === 1,
    'reconnect to the rotated port'
  )
  await delay(600)
  assert.equal(serverOne.state.applies.length, 1, 'old port is not re-injected')
  assert.equal(serverOne.state.connections, 1, 'old port is not reconnected')
  assert.equal(serverTwo.state.connections, 1)
  assert.equal(serverTwo.state.applies.length, 1)
  assert.equal(serverTwo.state.maxConcurrent, 1)
  assert.match(serverTwo.state.applies[0], /injector-recovery-test/)

  // Renderer target reload / CDP client closed while the port is unchanged:
  // reconnect re-applies once on a single fresh client.
  serverTwo.closeSockets()
  await waitFor(
    () => serverTwo.state.applies.length === 2 && serverTwo.state.connections === 2,
    'reconnect after target close'
  )
  await delay(600)
  assert.equal(serverTwo.state.applies.length, 2, 'no duplicate re-injection')
  assert.equal(serverTwo.state.maxConcurrent, 1, 'one live client per target')
  assert.equal(readStatus(root)?.connected, true)
})

test('--once releases its lock and --remove still clears the injected state', async (t) => {
  const root = createDataRoot()
  const server = await createFakeCdp()
  t.after(async () => {
    await server.close()
    rmSync(root, { recursive: true, force: true })
  })
  writePort(root, server.port)

  const once = spawnInjector(root, ['--once'])
  const onceResult = await once.exit
  assert.equal(onceResult.code, 0, once.output())
  assert.equal(existsSync(join(root, 'orca-fx', 'ui-inject.lock')), false)
  const injected = readStatus(root)
  assert.equal(injected.connected, true)
  assert.equal(injected.targets, 1)
  assert.equal(server.state.applies.length, 1)

  const remove = spawnInjector(root, ['--remove'])
  const removeResult = await remove.exit
  assert.equal(removeResult.code, 0, remove.output())
  assert.equal(server.state.removes.length, 1)
  const removed = readStatus(root)
  assert.equal(removed.connected, false)
  assert.match(removed.error, /已手动移除界面注入/)
  assert.equal(existsSync(join(root, 'orca-fx', 'ui-inject.lock')), false)
  assert.equal(readFileSync(join(root, 'orca-fx', 'ui-config.json'), 'utf8'), CONFIG_BODY)
})
