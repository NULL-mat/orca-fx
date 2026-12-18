import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  basename,
  commandName,
  hashId,
  hashText,
  promptSummary,
  redactSecrets,
  safeSummary,
  scrubText,
  toolSummary
} from './redact'

test('redacts token shapes and keeps the key name', () => {
  const text = [
    'OPENAI_API_KEY=sk-abcdefghijklmnopqrstuvwx',
    'Authorization: Bearer abc.def.ghi',
    'aws AKIAIOSFODNN7EXAMPLE',
    'password: hunter2hunter2'
  ].join('\n')
  const redacted = redactSecrets(text)
  assert.equal(redacted.includes('sk-abcdefghijklmnopqrstuvwx'), false)
  assert.equal(redacted.includes('abc.def.ghi'), false)
  assert.equal(redacted.includes('AKIAIOSFODNN7EXAMPLE'), false)
  assert.equal(redacted.includes('hunter2hunter2'), false)
  assert.match(redacted, /OPENAI_API_KEY=\*\*\*/)
  assert.match(redacted, /Bearer \*\*\*/)
  assert.match(redacted, /password=\*\*\*/)
})

test('redacts a private key block', () => {
  const text = '-----BEGIN RSA PRIVATE KEY-----\nMIIEow\n-----END RSA PRIVATE KEY-----'
  assert.equal(redactSecrets(text), '***')
})

test('scrubs control characters and truncates', () => {
  const scrubbed = scrubText('line one\nline\ttwo\u0000', 8)
  assert.equal(scrubbed.text, 'line one')
  assert.equal(scrubbed.truncated, true)

  const short = safeSummary('a\nb')
  assert.equal(short.text, 'a b')
  assert.equal(short.truncated, false)
})

test('basename drops every directory segment', () => {
  assert.equal(basename('C:\\Users\\me\\project\\src\\index.ts'), 'index.ts')
  assert.equal(basename('/home/me/.env'), '.env')
})

test('commandName keeps the program only', () => {
  assert.equal(commandName('"C:\\Program Files\\nodejs\\node.exe" --version'), 'node.exe')
  assert.equal(commandName('/usr/local/bin/claude -p "hi"'), 'claude')
  assert.equal(commandName('rm -rf /'), 'rm')
  assert.equal(commandName(''), '')
})

test('meta keeps only hashes, summary keeps a redacted first line', () => {
  const input = { command: 'git log --token=sk-abcdefghijklmnop --oneline', content: 'secret' }
  assert.deepEqual(toolSummary(input, 'meta'), { summary: null, truncated: false })

  const summary = toolSummary(input, 'summary')
  assert.equal(summary.summary?.includes('sk-abcdefghijklmnop'), false)
  assert.match(summary.summary ?? '', /^git log/)
  assert.equal(summary.summary?.includes('secret'), false)
})

test('summary never exposes file contents or absolute paths', () => {
  assert.deepEqual(toolSummary({ file_path: 'C:\\repo\\src\\app.ts', content: 'body' }, 'summary'), {
    summary: 'app.ts',
    truncated: false
  })
  assert.deepEqual(
    toolSummary({ content: 'password = hunter2', new_string: 'x' }, 'summary'),
    { summary: 'keys: content, new_string', truncated: false }
  )
  assert.deepEqual(toolSummary({ url: 'https://x.test/path?token=abc' }, 'summary'), {
    summary: 'https://x.test/…',
    truncated: false
  })
})

test('promptSummary stores length and hash, never the prompt', () => {
  const prompt = 'please refactor the thing'
  const info = promptSummary(prompt)
  assert.equal(info.summary.includes(prompt), false)
  assert.match(info.summary, new RegExp(`^${prompt.length} chars · sha256:[0-9a-f]{8}$`))
  assert.equal(info.bytes, prompt.length)
})

test('hashes are stable and short', () => {
  assert.equal(hashText('abc', 8), hashText('abc', 8))
  assert.equal(hashText('abc', 8).length, 8)
  assert.notEqual(hashId('terminal-a'), hashId('terminal-b'))
})
