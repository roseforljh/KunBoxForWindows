import { createContext, useContext, useState, useCallback, useMemo, ReactNode } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Check, XCircle, AlertCircle, Info, RefreshCw } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { useConnectionStore } from '../../stores/connectionStore'
import { useManagedTimeouts } from '../../lib/useManagedTimeouts'

type ToastType = 'success' | 'error' | 'warning' | 'info'

interface ToastAction {
  label: string
  onClick: () => void
}

interface ToastMessage {
  id: number
  message: string
  type: ToastType
  action?: ToastAction
}

interface ToastContextValue {
  showToast: (message: string, type?: ToastType, action?: ToastAction) => void
  showRestartToast: (message: string) => void
  clear: () => void
  success: (message: string) => void
  error: (message: string) => void
  warning: (message: string) => void
  info: (message: string) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

export function useToast() {
  const context = useContext(ToastContext)
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider')
  }
  return context
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([])
  const { setManagedTimeout } = useManagedTimeouts()

  const showToast = useCallback((message: string, type: ToastType = 'info', action?: ToastAction) => {
    const id = Date.now()
    // Only keep the latest toast
    setToasts([{ id, message, type, action }])
    setManagedTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id))
    }, action ? 8000 : type === 'info' ? 6000 : 3000)
  }, [setManagedTimeout])

  const removeToast = useCallback((id: number) => {
    setToasts(prev => prev.filter(t => t.id !== id))
  }, [])

  const clearToasts = useCallback(() => {
    setToasts([])
  }, [])

  const getIcon = (type: ToastType) => {
    switch (type) {
      case 'success':
        return <Check className="w-4 h-4 text-emerald-400" />
      case 'error':
        return <XCircle className="w-4 h-4 text-red-400" />
      case 'warning':
        return <AlertCircle className="w-4 h-4 text-amber-400" />
      case 'info':
        return <Info className="w-4 h-4 text-blue-400" />
    }
  }

  const getBgColor = (type: ToastType) => {
    switch (type) {
      case 'success':
        return 'bg-emerald-500/10'
      case 'error':
        return 'bg-red-500/10'
      case 'warning':
        return 'bg-amber-500/10'
      case 'info':
        return 'bg-blue-500/10'
    }
  }

  return (
    <ToastProviderInner
      showToast={showToast}
      clearToasts={clearToasts}
    >
      {children}
      <div className="fixed bottom-6 left-[calc(50%+var(--sidebar-width,160px)/2)] -translate-x-1/2 z-[9999] w-max max-w-[calc(100%-var(--sidebar-width,160px)-2rem)] flex flex-col-reverse gap-2 pointer-events-none">
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.98 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="px-4 py-3 floating-surface rounded-xl flex items-center gap-3 pointer-events-auto"
            >
              <div className={`w-7 h-7 shrink-0 rounded-full ${getBgColor(toast.type)} flex items-center justify-center`}>
                {getIcon(toast.type)}
              </div>
              <p className="min-w-0 flex-1 text-sm font-medium text-[var(--text-primary)] break-words">
                {toast.message}
              </p>
              {toast.action && (
                <button
                  type="button"
                  onClick={() => {
                    const action = toast.action
                    removeToast(toast.id)
                    action?.onClick()
                  }}
                  className="ml-2 shrink-0 whitespace-nowrap px-3 py-1.5 text-xs font-medium rounded-lg bg-[var(--accent-primary)] text-white hover:bg-[var(--accent-primary)]/90 transition-colors inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3 shrink-0" />
                  {toast.action.label}
                </button>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastProviderInner>
  )
}

// 统一通过连接状态机重启内核，避免绕过 store 导致状态不同步或并发重入
export async function restartKernelWithFeedback(
  toast: Pick<ToastContextValue, 'success' | 'warning' | 'error'>
): Promise<boolean> {
  const { state, restart } = useConnectionStore.getState()
  if (state === 'connecting') return false

  try {
    const result = await restart()
    if (result.success) {
      if (result.warning) {
        toast.warning(result.warning)
      } else {
        toast.success('内核已重启')
      }
      return true
    }
    toast.error(result.error ? `重启失败: ${result.error}` : '重启失败')
    return false
  } catch (err) {
    toast.error(`重启失败: ${err instanceof Error ? err.message : String(err)}`)
    return false
  }
}

function ToastProviderInner({ 
  children, 
  showToast,
  clearToasts,
}: { 
  children: ReactNode
  showToast: (message: string, type?: ToastType, action?: ToastAction) => void
  clearToasts: () => void
}) {
  const { vpnState, setNeedsRestart } = useConnectionStore(
    useShallow((s) => ({
      vpnState: s.state,
      setNeedsRestart: s.setNeedsRestart
    }))
  )

  const success = useCallback((message: string) => showToast(message, 'success'), [showToast])
  const error = useCallback((message: string) => showToast(message, 'error'), [showToast])
  const warning = useCallback((message: string) => showToast(message, 'warning'), [showToast])
  const info = useCallback((message: string) => showToast(message, 'info'), [showToast])
  const clear = useCallback(() => clearToasts(), [clearToasts])

  const showRestartToast = useCallback((message: string) => {
    if (vpnState === 'connected' || vpnState === 'connecting') {
      setNeedsRestart(true)
      showToast(`${message}，重启内核后生效`, 'info', {
        label: '重启内核',
        onClick: () => {
          void restartKernelWithFeedback({ success, warning, error })
        }
      })
    } else {
      showToast(message, 'success')
    }
  }, [vpnState, setNeedsRestart, showToast, success, warning, error])

  const contextValue = useMemo(
    () => ({ showToast, showRestartToast, clear, success, error, warning, info }),
    [showToast, showRestartToast, clear, success, error, warning, info]
  )

  return (
    <ToastContext.Provider value={contextValue}>
      {children}
    </ToastContext.Provider>
  )
}
