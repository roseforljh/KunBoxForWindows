import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Trash2, FileText, Search } from 'lucide-react'
import type { LogEntry } from '@shared/types'
import { useLogsStore } from '../stores/logsStore'

// 复用单一 Intl.DateTimeFormat 实例，避免每次渲染数百条日志反复构造本地化格式化器
const timeFormatter = new Intl.DateTimeFormat('zh-CN', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit'
})

function getLevelColor(level: string): string {
  switch (level) {
    case 'error': return 'text-status-error'
    case 'warn': return 'text-status-warning'
    case 'info': return 'text-status-success'
    default: return 'text-text-muted'
  }
}

const LogRow = memo(function LogRow({ log }: { log: LogEntry }) {
  return (
    <div className="py-1.5 flex gap-3 hover:bg-[var(--bg-hover)] rounded px-2 -mx-2">
      <span className="text-[var(--text-faint)] shrink-0">{timeFormatter.format(log.timestamp)}</span>
      <span className={`shrink-0 uppercase font-bold ${getLevelColor(log.level)}`}>
        [{log.level.padEnd(5)}]
      </span>
      <span className="text-[var(--text-secondary)] shrink-0">[{log.tag}]</span>
      <span className="text-[var(--text-primary)] break-all">{log.message}</span>
    </div>
  )
})

export default function Logs() {
  const { logs, logsEnabled, clearLogs } = useLogsStore()
  const [searchQuery, setSearchQuery] = useState('')
  const containerRef = useRef<HTMLDivElement>(null)
  const shouldAutoScrollRef = useRef(true)

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return logs
    return logs.filter((log) =>
      log.message.toLowerCase().includes(q) ||
      log.tag.toLowerCase().includes(q) ||
      log.level.toLowerCase().includes(q)
    )
  }, [logs, searchQuery])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const handleScroll = () => {
      const threshold = 32
      shouldAutoScrollRef.current = container.scrollHeight - container.scrollTop - container.clientHeight <= threshold
    }

    container.addEventListener('scroll', handleScroll)
    return () => container.removeEventListener('scroll', handleScroll)
  }, [])

  useEffect(() => {
    if (containerRef.current && shouldAutoScrollRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight
    }
  }, [logs])

  return (
    <div className="h-full flex flex-col px-6 pb-6">
      <div className="flex items-center justify-between mb-10">
        <div className="space-y-1">
          <h2 className="text-3xl font-bold tracking-tight text-[var(--text-primary)]">日志</h2>
          <p className="text-[var(--text-muted)] text-sm font-medium">
            {logsEnabled ? '查看代理核心运行日志' : '日志记录已关闭，已保留现有日志'}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="glass-card flex items-center gap-2 px-4 py-2.5 rounded-xl">
            <Search className="w-4 h-4 text-[var(--text-muted)]" />
            <input
              type="text"
              placeholder="搜索日志..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-transparent border-none outline-none text-sm text-[var(--text-primary)] placeholder:text-[var(--text-faint)] w-44"
            />
          </div>
          <button
            onClick={clearLogs}
            className="glass-btn h-11 px-5 rounded-xl text-sm font-medium flex items-center gap-2"
          >
            <Trash2 className="w-4 h-4" />
            清空
          </button>
        </div>
      </div>

      <div
        ref={containerRef}
        className="flex-1 glass-card p-5 rounded-2xl overflow-auto font-mono text-xs"
      >
        {!logsEnabled && logs.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center">
            <div className="w-16 h-16 rounded-2xl bg-[var(--bg-elevated)] flex items-center justify-center mb-3">
              <FileText className="w-7 h-7 text-[var(--text-faint)]" />
            </div>
            <p className="text-[var(--text-faint)] font-sans text-sm">日志记录已关闭（可在设置 {'>'} 系统中开启）</p>
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center">
            <div className="w-16 h-16 rounded-2xl bg-[var(--bg-elevated)] flex items-center justify-center mb-3">
              <FileText className="w-7 h-7 text-[var(--text-faint)]" />
            </div>
            <p className="text-[var(--text-faint)] font-sans text-sm">{searchQuery.trim() ? '未找到匹配日志' : '暂无日志'}</p>
          </div>
        ) : (
          filteredLogs.map((log, index) => (
            <LogRow key={`${log.timestamp}-${index}-${log.tag}`} log={log} />
          ))
        )}
      </div>
    </div>
  )
}
