import { AlertTriangle, RefreshCw } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { useConnectionStore } from '../stores/connectionStore'
import { restartKernelWithFeedback, useToast } from './ui/Toast'

interface RestartNoticeProps {
  message?: string
  className?: string
}

export function RestartNotice({
  message = '配置已保存，重启内核后生效（会短暂断线）。',
  className = 'mb-4'
}: RestartNoticeProps) {
  const toast = useToast()
  const { needsRestart, vpnState } = useConnectionStore(
    useShallow((s) => ({
      needsRestart: s.needsRestart,
      vpnState: s.state
    }))
  )

  const isRestarting = vpnState === 'connecting'
  if (!needsRestart || (vpnState !== 'connected' && !isRestarting)) return null

  const handleRestart = () => {
    void restartKernelWithFeedback(toast)
  }

  return (
    <div
      role="status"
      className={`${className} flex items-center justify-between gap-3 p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-500`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <AlertTriangle className="w-4 h-4 shrink-0 text-amber-500" />
        <p className="text-sm">{message}</p>
      </div>
      <button
        type="button"
        onClick={handleRestart}
        disabled={isRestarting}
        className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-amber-500/20 text-amber-500 hover:bg-amber-500/30 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
      >
        <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isRestarting ? 'animate-spin' : ''}`} />
        {isRestarting ? '重启中…' : '重启内核'}
      </button>
    </div>
  )
}
