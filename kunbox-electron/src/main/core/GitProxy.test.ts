import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'child_process'
import { mkdtempSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { GitProxy } from './GitProxy'

function setup(initial?: string) {
  const dir = mkdtempSync(join(tmpdir(), 'kunbox-git-proxy-'))
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(dir, 'gitconfig') }
  writeFileSync(env.GIT_CONFIG_GLOBAL, '')
  const git = (...args: string[]) => execFileSync('git', ['config', '--global', ...args], { env })
  if (initial) git('http.proxy', initial)
  const read = () => {
    try {
      return git('--get', 'http.proxy').toString().trim()
    } catch {
      return null
    }
  }
  return { proxy: new GitProxy(join(dir, 'snapshot.json'), () => {}, env), read, git }
}

test('sets git proxy and restores the unset state', async () => {
  const { proxy, read } = setup()
  await proxy.sync('127.0.0.1', 7897)
  assert.equal(read(), 'http://127.0.0.1:7897')
  await proxy.sync('127.0.0.1', 8000)
  assert.equal(read(), 'http://127.0.0.1:8000')
  await proxy.restore()
  assert.equal(read(), null)
})

test('replaces a stale loopback proxy and restores it', async () => {
  const { proxy, read } = setup('http://127.0.0.1:2581')
  await proxy.sync('127.0.0.1', 7897)
  assert.equal(read(), 'http://127.0.0.1:7897')
  await proxy.restore()
  assert.equal(read(), 'http://127.0.0.1:2581')
})

test('keeps external and user-changed proxies', async () => {
  const external = setup('http://corp.example:8080')
  await external.proxy.sync('127.0.0.1', 7897)
  assert.equal(external.read(), 'http://corp.example:8080')

  const changed = setup()
  await changed.proxy.sync('127.0.0.1', 7897)
  changed.git('http.proxy', 'http://127.0.0.1:1080')
  await changed.proxy.restore()
  assert.equal(changed.read(), 'http://127.0.0.1:1080')
})
