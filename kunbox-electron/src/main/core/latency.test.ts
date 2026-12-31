import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer, type AddressInfo } from 'node:net'
import test from 'node:test'
import { measureWarmupRtt, runLatencyBatch } from './latency'

test('批量测速限制并发、分批上报且取消后不补位', async () => {
  const tags = Array.from({ length: 141 }, (_, i) => `node-${i}`)
  let active = 0
  let peak = 0
  const chunks: string[][] = []
  const delays = await runLatencyBatch(tags, async tag => {
    peak = Math.max(peak, ++active)
    await Promise.resolve()
    active--
    return tag === tags[0] ? { status: 'timeout' } : { status: 'success', latencyMs: 42 }
  }, () => false, updates => chunks.push(updates.map(n => n.tag)))
  assert.ok(peak > 6 && peak <= 48)
  assert.ok(chunks.length < tags.length)
  assert.deepEqual(chunks.flat(), tags)
  assert.equal(Object.keys(delays).length, tags.length - 1)
  assert.equal(delays[tags[0]], undefined)

  let started = 0
  let cancelled = false
  await runLatencyBatch(tags, async () => {
    started++
    await Promise.resolve()
    cancelled = true
    return { status: 'success', latencyMs: 22 }
  }, () => cancelled, () => assert.fail('取消后不应回写'))
  assert.equal(started, peak)
})

test('单节点经 CONNECT 预热并复用隧道，超时后销毁挂起的连接', async () => {
  const methods: string[] = []
  const server = createServer(socket => {
    socket.on('data', data => {
      const method = data.toString().split(' ')[0]
      methods.push(method)
      if (methods.length > 3) return
      socket.write(method === 'CONNECT' ? 'HTTP/1.1 200 OK\r\n\r\n' : 'HTTP/1.1 204 No Content\r\n\r\n')
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const port = (server.address() as AddressInfo).port
  const url = new URL('http://example.invalid/generate_204')
  try {
    const result = await measureWarmupRtt(port, 'demo', url, 1000)
    assert.equal(result.status, 'success')
    assert.deepEqual(methods, ['CONNECT', 'HEAD', 'GET'])
    assert.equal((await measureWarmupRtt(port, 'demo', url, 100)).status, 'timeout')
  } finally {
    server.close()
  }
})
