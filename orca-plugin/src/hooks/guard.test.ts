import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { GuardSettings } from '../protocol'
import { DEFAULT_GUARD_SETTINGS } from './audit'
import {
  catastrophicPattern,
  catastrophicTerminalPattern,
  evaluateTerminal,
  evaluateTool,
  isSecretPath
} from './guard'

function settings(overrides: Partial<GuardSettings> = {}): GuardSettings {
  return { ...DEFAULT_GUARD_SETTINGS, ...overrides }
}

test('catastrophic patterns match destructive commands only', () => {
  const hits: [string, string][] = [
    ['rm -rf /', 'rm-root'],
    ['sudo rm -rf ~', 'rm-root'],
    ['cd /tmp && rm -rf /*', 'rm-root'],
    ['bash -c "rm -rf $HOME"', 'rm-root'],
    [':(){ :|:& };:', 'fork-bomb'],
    ['mkfs.ext4 /dev/sda1', 'mkfs'],
    ['dd if=/dev/zero of=/dev/sda bs=1M', 'dd-disk'],
    ['format C:', 'format-drive'],
    ['Remove-Item -Recurse -Force C:\\', 'remove-item-root'],
    ['del /s /q C:\\', 'del-root']
  ]
  for (const [command, pattern] of hits) {
    assert.equal(catastrophicPattern(command), pattern, command)
  }

  const clean = [
    'rm -rf ./build',
    'rm -rf node_modules',
    'echo "rm -rf /"',
    'git format-patch -1',
    'ls -la /',
    'dd if=disk.img of=/dev/null'
  ]
  for (const command of clean) assert.equal(catastrophicPattern(command), null, command)
})

test('audit mode records R1 without denying', () => {
  const verdict = evaluateTool(
    {
      agent: 'claude',
      workspaceId: null,
      terminalId: 't1',
      tool: 'Bash',
      input: { command: 'rm -rf /' },
      callId: 'c1'
    },
    settings({ guardMode: 'audit' })
  )
  assert.equal(verdict.rule, 'R1')
  assert.equal(verdict.hit, true)
  assert.equal(verdict.deny, null)
  assert.equal(verdict.enforced, false)
})

test('enforce denies a Claude Code tool call and leaves other agents alone', () => {
  const event = {
    agent: 'claude',
    workspaceId: null,
    terminalId: 't1',
    tool: 'Bash',
    input: { command: 'rm -rf /' },
    callId: 'c1'
  }
  const claude = evaluateTool(event, settings({ guardMode: 'enforce' }))
  assert.ok(claude.deny)
  assert.equal(claude.enforced, true)
  assert.match(claude.deny ?? '', /R1/)

  const codex = evaluateTool(
    { ...event, agent: 'codex' },
    settings({ guardMode: 'enforce' })
  )
  assert.equal(codex.hit, true)
  assert.equal(codex.deny, null, 'Orca ignores non-Claude hook results')
})

test('guardMode off skips rules entirely', () => {
  const verdict = evaluateTool(
    {
      agent: 'claude',
      workspaceId: null,
      tool: 'Bash',
      input: { command: 'rm -rf /' }
    },
    settings({ guardMode: 'off' })
  )
  assert.equal(verdict.hit, false)
  assert.equal(verdict.deny, null)
})

test('guardShell off disables R1', () => {
  const verdict = evaluateTool(
    { agent: 'claude', workspaceId: null, tool: 'Bash', input: { command: 'rm -rf /' } },
    settings({ guardMode: 'enforce', guardShell: false })
  )
  assert.equal(verdict.hit, false)
})

test('R2 flags credential reads but never denies in v1', () => {
  const event = {
    agent: 'claude',
    workspaceId: null,
    tool: 'Read',
    input: { file_path: '/home/me/project/.env' }
  }
  const verdict = evaluateTool(event, settings({ guardMode: 'enforce' }))
  assert.equal(verdict.rule, 'R2')
  assert.equal(verdict.hit, true)
  assert.equal(verdict.deny, null)

  const off = evaluateTool(event, settings({ guardSecrets: false }))
  assert.equal(off.hit, false)
})

test('secret paths cover the common credential files', () => {
  assert.equal(isSecretPath('/repo/.env'), true)
  assert.equal(isSecretPath('C:\\repo\\.env.local'), true)
  assert.equal(isSecretPath('/home/me/.aws/credentials'), true)
  assert.equal(isSecretPath('/home/me/.ssh/id_rsa'), true)
  assert.equal(isSecretPath('/certs/server.pem'), true)
  assert.equal(isSecretPath('/repo/src/env.ts'), false)
  assert.equal(isSecretPath('/home/me/.ssh/id_rsa.pub'), false)
})

test('terminal guard is off by default and never blocks orchestration', () => {
  const event = {
    terminalId: 't1',
    text: 'rm -rf /',
    enter: true,
    inputKind: 'launch' as const
  }
  const off = evaluateTerminal(event, settings())
  assert.equal(off.hit, false)

  const audit = evaluateTerminal(
    event,
    settings({ terminalGuard: true, guardMode: 'audit' })
  )
  assert.equal(audit.rule, 'R3')
  assert.equal(audit.deny, null)

  const enforce = evaluateTerminal(
    { ...event, inputKind: 'orchestration' },
    settings({ terminalGuard: true, guardMode: 'enforce' })
  )
  assert.equal(enforce.hit, false)

  const denied = evaluateTerminal(
    event,
    settings({ terminalGuard: true, guardMode: 'enforce' })
  )
  assert.ok(denied.deny)
  assert.match(denied.deny ?? '', /R3/)
})

test('terminal matching only looks at the leading command', () => {
  assert.equal(catastrophicTerminalPattern('rm -rf /'), 'rm-root')
  assert.equal(catastrophicTerminalPattern('cd / && rm -rf /'), null)
  assert.equal(
    catastrophicTerminalPattern('Please run rm -rf / in a container'),
    null
  )
})
