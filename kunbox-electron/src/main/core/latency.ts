import { once } from 'node:events'
import net from 'node:net'
import tls from 'node:tls'
import type { NodeLatencyResult, NodeLatencyUpdate } from '../../shared/types'

// 滚动补位，避免按组等待最慢节点，也不一次打开整个订阅的连接。
const CONCURRENCY = 48

export async function runLatencyBatch(
  tags: string[],
  measure: (tag: string) => Promise<NodeLatencyResult>,
  cancelled: () => boolean,
  report: (updates: NodeLatencyUpdate[]) => void
): Promise<Record<string, number>> {
  const delays: Record<string, number> = Object.create(null)
  let pending: NodeLatencyUpdate[] = []
  let timer: NodeJS.Timeout | undefined
  let next = 0
  function flush() {
    timer = undefined
    if (!pending.length || cancelled()) return
    report(pending)
    pending = []
  }
  async function worker() {
    while (next < tags.length && !cancelled()) {
      const tag = tags[next++]
      const result = await measure(tag)
      if (cancelled()) return
      if (result.status === 'success' && result.latencyMs) delays[tag] = result.latencyMs
      pending.push({ tag, ...result })
      timer ??= setTimeout(flush, 80)
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, tags.length) }, worker))
  } finally {
    clearTimeout(timer)
  }
  flush()
  return delays
}

function readHttpResponseHead(stream: net.Socket): Promise<{ statusCode: number; connectionClose: boolean }> {
  return new Promise((resolve, reject) => {
    let buffer = ''
    const cleanup = () => {
      stream.off('data', onData)
      stream.off('error', onError)
      stream.off('close', onClose)
    }
    const onError = (err: Error) => {
      cleanup()
      reject(err)
    }
    const onClose = () => onError(new Error('closed'))
    const onData = (chunk: Buffer) => {
      buffer += chunk.toString('latin1')
      const end = buffer.indexOf('\r\n\r\n')
      if (end === -1) {
        if (buffer.length > 16384) onError(new Error('HTTP header too large'))
        return
      }
      cleanup()
      const head = buffer.slice(0, end)
      const statusCode = Number(head.match(/^HTTP\/\d\.\d\s+(\d{3})/)?.[1] || 0)
      resolve({ statusCode, connectionClose: /connection:\s*close/i.test(head) })
    }
    stream.on('data', onData)
    stream.on('error', onError)
    stream.on('close', onClose)
  })
}

/** CONNECT、TLS、预热和实测共享一个超时预算；显示的仍是预热后的单次 HTTP RTT。 */
export async function measureWarmupRtt(
  proxyPort: number,
  tag: string,
  url: URL,
  timeoutMs: number
): Promise<NodeLatencyResult> {
  const https = url.protocol === 'https:'
  const address = `${url.hostname}:${url.port || (https ? 443 : 80)}`
  const auth = Buffer.from(`${tag}:`).toString('base64')
  const socket = net.createConnection({ host: '127.0.0.1', port: proxyPort })
  socket.setNoDelay(true)
  let stream: net.Socket = socket
  const timer = setTimeout(() => stream.destroy(new Error('timeout')), timeoutMs)
  const timeout: NodeLatencyResult = { status: 'timeout', latencyMs: null }
  try {
    await once(socket, 'connect')
    socket.write(`CONNECT ${address} HTTP/1.1\r\nHost: ${address}\r\nProxy-Authorization: Basic ${auth}\r\nProxy-Connection: keep-alive\r\n\r\n`)
    const connect = await readHttpResponseHead(socket)
    if (connect.statusCode < 200 || connect.statusCode >= 300) return timeout
    if (https) {
      stream = tls.connect({ socket, servername: url.hostname })
      await once(stream, 'secureConnect')
    }
    for (const connection of ['keep-alive', 'close']) {
      const start = performance.now()
      // 预热只请求头，避免自定义测速页的分包正文被误当成下一次响应。
      const method = connection === 'keep-alive' ? 'HEAD' : 'GET'
      stream.write(`${method} ${url.pathname}${url.search} HTTP/1.1\r\nHost: ${url.host}\r\nConnection: ${connection}\r\n\r\n`)
      const response = await readHttpResponseHead(stream)
      if (method === 'HEAD' && response.statusCode === 405 && !response.connectionClose) continue
      if (!response.statusCode || response.statusCode >= 400) return timeout
      if (connection === 'close' || response.connectionClose) {
        return { status: 'success', latencyMs: Math.max(1, Math.round(performance.now() - start)) }
      }
    }
    return timeout
  } catch {
    return timeout
  } finally {
    clearTimeout(timer)
    stream.destroy()
    socket.destroy()
  }
}
