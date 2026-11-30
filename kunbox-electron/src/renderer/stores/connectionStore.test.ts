import { describe, it, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {}
  }
})

const { useConnectionStore } = await import('./connectionStore')

describe('useConnectionStore trafficHistory', () => {
  beforeEach(() => {
    useConnectionStore.setState({
      state: 'idle',
      traffic: null,
      trafficHistory: [],
      lastError: null,
      needsRestart: false
    })
  })

  it('retains up to 40 traffic samples continuously and resets only when idle or error', () => {
    const store = useConnectionStore.getState()
    store.setState('connected')

    for (let i = 1; i <= 45; i += 1) {
      useConnectionStore.getState().setTraffic({
        downloadSpeed: i * 100,
        uploadSpeed: i * 10,
        downloadTotal: i * 1000,
        uploadTotal: i * 100,
        duration: i
      })
    }

    const { trafficHistory } = useConnectionStore.getState()
    assert.equal(trafficHistory.length, 40)
    assert.deepEqual(trafficHistory[0], { download: 600, upload: 60 })
    assert.deepEqual(trafficHistory[39], { download: 4500, upload: 450 })

    useConnectionStore.getState().setState('connected')
    assert.equal(useConnectionStore.getState().trafficHistory.length, 40)

    useConnectionStore.getState().setState('idle')
    assert.equal(useConnectionStore.getState().trafficHistory.length, 0)
    assert.equal(useConnectionStore.getState().traffic, null)
  })
})

describe('useConnectionStore restart', () => {
  beforeEach(() => {
    useConnectionStore.setState({
      state: 'idle',
      traffic: null,
      trafficHistory: [],
      lastError: null,
      needsRestart: false
    })
  })

  it('clears needsRestart after successful restart and blocks re-entry while connecting', async () => {
    let restartCalls = 0
    let resolveRestart: (v: { success: boolean; warning?: string }) => void = () => {}
    const restartPromise = new Promise<{ success: boolean; warning?: string }>((resolve) => {
      resolveRestart = resolve
    })
    ;(globalThis as unknown as { window: unknown }).window = {
      api: {
        node: {
          cancelLatencyTests: () => Promise.resolve()
        },
        singbox: {
          restart: () => {
            restartCalls += 1
            return restartPromise
          }
        }
      }
    }

    useConnectionStore.setState({ state: 'connected', needsRestart: true })

    const first = useConnectionStore.getState().restart()
    assert.equal(useConnectionStore.getState().state, 'connecting')

    // 重启进行中再次触发时拒绝重入
    const second = await useConnectionStore.getState().restart()
    assert.equal(second.success, false)
    assert.equal(restartCalls, 1)

    resolveRestart({ success: true })
    const firstResult = await first
    assert.equal(firstResult.success, true)
    assert.equal(useConnectionStore.getState().state, 'connected')
    assert.equal(useConnectionStore.getState().needsRestart, false)
  })
})
