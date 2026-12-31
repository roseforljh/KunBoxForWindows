import { create } from 'zustand'
import type { LogEntry } from '@shared/types'

const MAX_LOGS = 500
const MAX_PENDING_LOGS = 1000

interface LogsState {
  logs: LogEntry[]
  logsEnabled: boolean
  appendLog: (entry: LogEntry) => void
  hydrateLogs: (entries: LogEntry[]) => void
  flushLogs: () => void
  clearLogs: () => void
  setLogsEnabled: (enabled: boolean) => void
}

export const useLogsStore = create<LogsState>((set, get) => {
  const pendingLogs: LogEntry[] = []

  return {
    logs: [],
    logsEnabled: true,
    appendLog: (entry) => {
      if (!get().logsEnabled) return
      pendingLogs.push(entry)
      if (pendingLogs.length > MAX_PENDING_LOGS) {
        pendingLogs.splice(0, pendingLogs.length - MAX_PENDING_LOGS)
      }
    },
    hydrateLogs: (entries) => {
      if (!entries.length) return
      set((state) => (state.logs.length > 0 ? state : { logs: entries.slice(-MAX_LOGS) }))
    },
    flushLogs: () => {
      if (pendingLogs.length === 0) return
      const chunk = pendingLogs.splice(0)
      set((state) => ({ logs: [...state.logs, ...chunk].slice(-MAX_LOGS) }))
    },
    clearLogs: () => {
      pendingLogs.length = 0
      set({ logs: [] })
      void globalThis.window?.api?.singbox?.clearLogs?.().catch(() => {})
    },
    setLogsEnabled: (logsEnabled) => {
      get().flushLogs()
      set({ logsEnabled })
    },
  }
})

// 事件驱动按需合批：仅在收到新日志时安排一次 150ms 延迟刷入，静默期间零定时器空转
export function subscribeRuntimeLogs(): () => void {
  const { appendLog, flushLogs, setLogsEnabled } = useLogsStore.getState()
  let active = true
  let settingChanged = false
  let flushTimer: number | null = null

  const scheduleFlush = () => {
    if (flushTimer !== null) return
    const setTimer = window.setTimeout ?? window.setInterval
    flushTimer = setTimer(() => {
      if (flushTimer !== null && !window.setTimeout && window.clearInterval) {
        window.clearInterval(flushTimer)
      }
      flushTimer = null
      flushLogs()
    }, 150)
  }

  const cancelScheduledFlush = () => {
    if (flushTimer === null) return
    if (window.clearTimeout) window.clearTimeout(flushTimer)
    else window.clearInterval?.(flushTimer)
    flushTimer = null
  }

  const onRuntimeLogsChange = (event: Event) => {
    const enabled = (event as CustomEvent<{ enabled: boolean }>).detail?.enabled
    if (typeof enabled !== 'boolean') return
    settingChanged = true
    cancelScheduledFlush()
    setLogsEnabled(enabled)
  }

  window.addEventListener('runtime-logs-change', onRuntimeLogsChange)
  const unsubscribe = window.api.singbox.onLog((entry) => {
    if (!active) return
    appendLog(entry)
    if (useLogsStore.getState().logsEnabled) {
      scheduleFlush()
    }
  })

  void window.api.settings.get().then((settings) => {
    if (active && !settingChanged) setLogsEnabled(settings.enableRuntimeLogs)
  }).catch((err) => {
    console.error('Failed to load runtime log setting:', err)
  })

  return () => {
    active = false
    unsubscribe()
    cancelScheduledFlush()
    window.removeEventListener('runtime-logs-change', onRuntimeLogsChange)
    flushLogs()
  }
}
