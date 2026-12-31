import { EventEmitter } from 'events'
import http from 'http'
import type { TrafficSnapshot, ConnectionInfo } from './types'

export class TrafficMonitor extends EventEmitter {
  private apiUrl: string
  private parsedHost = '127.0.0.1'
  private parsedPort = 9090
  private uploadSpeed = 0
  private downloadSpeed = 0
  private uploadTotal = 0
  private downloadTotal = 0
  private running = false
  private paused = false
  private streamReq: http.ClientRequest | null = null
  private reconnectTimer: NodeJS.Timeout | null = null
  private reconnectDelay = 500
  private agent = new http.Agent({ keepAlive: true, maxSockets: 4 })
  private logger: (msg: string) => void

  constructor(apiUrl: string, logger?: (msg: string) => void) {
    super()
    this.apiUrl = apiUrl
    this.updateParsedUrl(apiUrl)
    this.logger = logger || console.log
  }

  private updateParsedUrl(url: string): void {
    try {
      const parsed = new URL(url)
      this.parsedHost = parsed.hostname || '127.0.0.1'
      this.parsedPort = parseInt(parsed.port, 10) || 9090
    } catch {
      this.parsedHost = '127.0.0.1'
      this.parsedPort = 9090
    }
  }

  setApiUrl(url: string): void {
    this.apiUrl = url
    this.updateParsedUrl(url)
  }

  start(): void {
    if (this.running) return
    this.running = true
    this.paused = false
    this.uploadSpeed = 0
    this.downloadSpeed = 0
    this.uploadTotal = 0
    this.downloadTotal = 0
    this.reconnectDelay = 500

    this.connectStream()
    this.log('Traffic monitor started (streaming /traffic)')
  }

  stop(): void {
    this.running = false
    this.paused = false
    this.teardownStream()
    this.log('Traffic monitor stopped')
  }

  pause(): void {
    if (!this.running || this.paused) return
    this.paused = true
    this.teardownStream()
  }

  resume(): void {
    if (!this.running || !this.paused) return
    this.paused = false
    this.reconnectDelay = 500
    // 窗口从托盘恢复可见时同步一次内核累计总流量，补齐隐藏期间的流量差额
    void this.syncTotalsFromKernel()
    this.connectStream()
  }

  private async syncTotalsFromKernel(): Promise<void> {
    try {
      const connData = await this.httpGet('/connections')
      if (!connData || !this.running) return
      const parsed = JSON.parse(connData) as { uploadTotal?: number; downloadTotal?: number }
      if (typeof parsed.uploadTotal === 'number' && parsed.uploadTotal > this.uploadTotal) {
        this.uploadTotal = parsed.uploadTotal
      }
      if (typeof parsed.downloadTotal === 'number' && parsed.downloadTotal > this.downloadTotal) {
        this.downloadTotal = parsed.downloadTotal
      }
    } catch {
      // 忽略一次性校准失败，继续按 /traffic 增量累计
    }
  }

  isRunning(): boolean {
    return this.running
  }

  getSnapshot(): TrafficSnapshot {
    return {
      uploadSpeed: this.uploadSpeed,
      downloadSpeed: this.downloadSpeed,
      uploadTotal: this.uploadTotal,
      downloadTotal: this.downloadTotal,
      connections: 0
    }
  }

  private teardownStream(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    if (this.streamReq) {
      const req = this.streamReq
      this.streamReq = null
      req.removeAllListeners()
      req.destroy()
    }
  }

  private scheduleReconnect(): void {
    if (!this.running || this.paused || this.reconnectTimer) return
    const delay = this.reconnectDelay
    this.reconnectDelay = Math.min(this.reconnectDelay * 2, 5000)
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      if (this.running && !this.paused) {
        this.connectStream()
      }
    }, delay)
  }

  // 订阅 RayBox 原生 /traffic 增量流（每秒 ~25 字节），避免每秒全量序列化 /connections
  private connectStream(): void {
    if (!this.running || this.paused || this.streamReq) return

    let buffer = ''
    const req = http.request({
      host: this.parsedHost,
      port: this.parsedPort,
      path: '/traffic',
      method: 'GET'
    }, (res) => {
      if (res.statusCode !== 200) {
        res.resume()
        if (this.streamReq === req) {
          this.streamReq = null
          this.scheduleReconnect()
        }
        return
      }

      this.reconnectDelay = 500
      res.setEncoding('utf8')

      res.on('data', (chunk: string) => {
        if (!this.running || this.paused || this.streamReq !== req) return
        buffer += chunk
        let newlineIdx: number
        while ((newlineIdx = buffer.indexOf('\n')) !== -1) {
          const line = buffer.slice(0, newlineIdx).trim()
          buffer = buffer.slice(newlineIdx + 1)
          if (!line) continue
          try {
            const parsed = JSON.parse(line) as { up?: number; down?: number }
            const up = typeof parsed.up === 'number' && parsed.up > 0 ? parsed.up : 0
            const down = typeof parsed.down === 'number' && parsed.down > 0 ? parsed.down : 0
            this.uploadSpeed = up
            this.downloadSpeed = down
            this.uploadTotal += up
            this.downloadTotal += down
            this.emit('traffic', {
              uploadSpeed: up,
              downloadSpeed: down,
              uploadTotal: this.uploadTotal,
              downloadTotal: this.downloadTotal,
              connections: 0
            } satisfies TrafficSnapshot)
          } catch {
            // 忽略异常片段
          }
        }
        if (buffer.length > 4096) {
          buffer = ''
        }
      })

      const handleDisconnect = () => {
        if (this.streamReq === req) {
          this.streamReq = null
          this.scheduleReconnect()
        }
      }
      res.on('end', handleDisconnect)
      res.on('error', handleDisconnect)
    })

    req.on('error', () => {
      if (this.streamReq === req) {
        this.streamReq = null
        this.scheduleReconnect()
      }
    })

    this.streamReq = req
    req.end()
  }

  private httpGet(path: string): Promise<string | null> {
    return new Promise((resolve) => {
      const req = http.request({
        host: this.parsedHost,
        port: this.parsedPort,
        path,
        method: 'GET',
        agent: this.agent,
        timeout: 2000
      }, (res) => {
        let data = ''
        res.setEncoding('utf8')
        res.on('data', chunk => { data += chunk })
        res.on('end', () => resolve(data))
      })
      req.on('error', () => resolve(null))
      req.on('timeout', () => {
        req.destroy()
        resolve(null)
      })
      req.end()
    })
  }

  async getConnections(): Promise<ConnectionInfo[]> {
    try {
      const data = await this.httpGet('/connections')
      if (!data) return []

      const parsed = JSON.parse(data)
      return (parsed.connections || []).map((c: any) => ({
        id: c.id,
        network: c.metadata?.network || '',
        type: c.metadata?.type || '',
        source: `${c.metadata?.sourceIP || ''}:${c.metadata?.sourcePort || ''}`,
        destination: `${c.metadata?.destinationIP || ''}:${c.metadata?.destinationPort || ''}`,
        host: c.metadata?.host || '',
        rule: c.rule || '',
        rulePayload: c.rulePayload || '',
        chains: c.chains || [],
        upload: c.upload || 0,
        download: c.download || 0,
        start: new Date(c.start).getTime()
      }))
    } catch {
      return []
    }
  }

  async closeConnection(id: string): Promise<boolean> {
    return new Promise((resolve) => {
      const req = http.request({
        host: this.parsedHost,
        port: this.parsedPort,
        path: `/connections/${encodeURIComponent(id)}`,
        method: 'DELETE',
        agent: this.agent,
        timeout: 2000
      }, (res) => {
        res.resume()
        resolve(res.statusCode === 204)
      })
      req.on('error', () => resolve(false))
      req.on('timeout', () => {
        req.destroy()
        resolve(false)
      })
      req.end()
    })
  }

  async closeAllConnections(): Promise<boolean> {
    return new Promise((resolve) => {
      const req = http.request({
        host: this.parsedHost,
        port: this.parsedPort,
        path: '/connections',
        method: 'DELETE',
        agent: this.agent,
        timeout: 2000
      }, (res) => {
        res.resume()
        resolve(res.statusCode === 204)
      })
      req.on('error', () => resolve(false))
      req.on('timeout', () => {
        req.destroy()
        resolve(false)
      })
      req.end()
    })
  }

  destroy(): void {
    this.stop()
    this.agent.destroy()
  }

  private log(msg: string): void {
    this.logger(`[TrafficMonitor] ${msg}`)
  }
}
