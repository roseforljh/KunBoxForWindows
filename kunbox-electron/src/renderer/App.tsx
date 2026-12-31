import { useState, useEffect, useCallback, forwardRef, useImperativeHandle, useRef, memo, lazy, Suspense } from 'react'
import { motion, AnimatePresence, useAnimation } from 'framer-motion'
import { Minus, Square, X, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { useConnectionStore } from './stores/connectionStore'
import { subscribeRuntimeLogs, useLogsStore } from './stores/logsStore'
import { ToastProvider, useToast } from './components/ui/Toast'
import Dashboard from './components/Dashboard'
import { Logo } from './components/Logo'
import { getMissingRuleNodeWarning } from './lib/ruleNodes'

// 非首屏页面按需懒加载，降低冷启动解析与初始内存占用
const Nodes = lazy(() => import('./components/Nodes'))
const Profiles = lazy(() => import('./components/Profiles'))
const SettingsPage = lazy(() => import('./components/Settings'))
const Logs = lazy(() => import('./components/Logs'))
const RuleSets = lazy(() => import('./components/RuleSets'))
const DomainRules = lazy(() => import('./components/DomainRules'))
const About = lazy(() => import('./components/About'))

type Page = 'dashboard' | 'nodes' | 'profiles' | 'settings' | 'logs' | 'rulesets' | 'domainrules' | 'about'
type Theme = 'dark' | 'light' | 'system'

interface IconHandle {
  startAnimation: () => void
  stopAnimation: () => void
}

interface AnimatedIconProps {
  size?: number
  className?: string
}

const defaultTransition = {
  type: "spring" as const,
  stiffness: 160,
  damping: 17,
  mass: 1,
}

const GaugeIcon = forwardRef<IconHandle, AnimatedIconProps>(({ size = 20, className }, ref) => {
  const controls = useAnimation()
  const isControlledRef = useRef(false)

  useImperativeHandle(ref, () => {
    isControlledRef.current = true
    return {
      startAnimation: () => controls.start("animate"),
      stopAnimation: () => controls.start("normal"),
    }
  })

  return (
    <div className={className}>
      <svg fill="none" height={size} width={size} viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <motion.path
          animate={controls}
          d="m12 14 4-4"
          transition={defaultTransition}
          variants={{
            animate: { translateX: 0.5, translateY: 3, rotate: 72 },
            normal: { translateX: 0, rotate: 0, translateY: 0 },
          }}
        />
        <path d="M3.34 19a10 10 0 1 1 17.32 0" />
      </svg>
    </div>
  )
})

const GlobeIcon = forwardRef<IconHandle, AnimatedIconProps>(({ size = 20, className }, ref) => {
  const controls = useAnimation()
  const isControlledRef = useRef(false)

  useImperativeHandle(ref, () => {
    isControlledRef.current = true
    return {
      startAnimation: () => controls.start("animate"),
      stopAnimation: () => controls.start("normal"),
    }
  })

  return (
    <div className={className}>
      <svg fill="none" height={size} width={size} viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10" />
        <motion.path
          animate={controls}
          d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"
          transition={defaultTransition}
          variants={{
            animate: { rotate: 20 },
            normal: { rotate: 0 },
          }}
          style={{ transformOrigin: "center" }}
        />
        <path d="M2 12h20" />
      </svg>
    </div>
  )
})

const FolderIcon = forwardRef<IconHandle, AnimatedIconProps>(({ size = 20, className }, ref) => {
  const controls = useAnimation()
  const isControlledRef = useRef(false)

  useImperativeHandle(ref, () => {
    isControlledRef.current = true
    return {
      startAnimation: () => controls.start("animate"),
      stopAnimation: () => controls.start("normal"),
    }
  })

  return (
    <div className={className}>
      <svg fill="none" height={size} width={size} viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <motion.path
          animate={controls}
          d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"
          transition={defaultTransition}
          variants={{
            animate: { y: -2 },
            normal: { y: 0 },
          }}
        />
      </svg>
    </div>
  )
})

const ShieldIcon = forwardRef<IconHandle, AnimatedIconProps>(({ size = 20, className }, ref) => {
  const controls = useAnimation()
  const isControlledRef = useRef(false)

  useImperativeHandle(ref, () => {
    isControlledRef.current = true
    return {
      startAnimation: () => controls.start("animate"),
      stopAnimation: () => controls.start("normal"),
    }
  })

  return (
    <div className={className}>
      <svg fill="none" height={size} width={size} viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <motion.path
          animate={controls}
          d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"
          transition={defaultTransition}
          variants={{
            animate: { scale: 1.1 },
            normal: { scale: 1 },
          }}
          style={{ transformOrigin: "center" }}
        />
      </svg>
    </div>
  )
})

const RouteIcon = forwardRef<IconHandle, AnimatedIconProps>(({ size = 20, className }, ref) => {
  const controls = useAnimation()
  const isControlledRef = useRef(false)

  useImperativeHandle(ref, () => {
    isControlledRef.current = true
    return {
      startAnimation: () => controls.start("animate"),
      stopAnimation: () => controls.start("normal"),
    }
  })

  return (
    <div className={className}>
      <svg fill="none" height={size} width={size} viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="6" cy="19" r="3" />
        <motion.path
          animate={controls}
          d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"
          transition={defaultTransition}
          variants={{
            animate: { pathLength: 1, opacity: 1 },
            normal: { pathLength: 0.8, opacity: 0.8 },
          }}
        />
        <circle cx="18" cy="5" r="3" />
      </svg>
    </div>
  )
})

const SettingsIcon = forwardRef<IconHandle, AnimatedIconProps>(({ size = 20, className }, ref) => {
  const controls = useAnimation()
  const isControlledRef = useRef(false)

  useImperativeHandle(ref, () => {
    isControlledRef.current = true
    return {
      startAnimation: () => controls.start("animate"),
      stopAnimation: () => controls.start("normal"),
    }
  })

  return (
    <div className={className}>
      <svg fill="none" height={size} width={size} viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <motion.g
          animate={controls}
          transition={{ ...defaultTransition, duration: 0.5 }}
          variants={{
            animate: { rotate: 90 },
            normal: { rotate: 0 },
          }}
          style={{ transformOrigin: "center" }}
        >
          <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
          <circle cx="12" cy="12" r="3" />
        </motion.g>
      </svg>
    </div>
  )
})

const FileTextIcon = forwardRef<IconHandle, AnimatedIconProps>(({ size = 20, className }, ref) => {
  const controls = useAnimation()
  const isControlledRef = useRef(false)

  useImperativeHandle(ref, () => {
    isControlledRef.current = true
    return {
      startAnimation: () => controls.start("animate"),
      stopAnimation: () => controls.start("normal"),
    }
  })

  return (
    <div className={className}>
      <svg fill="none" height={size} width={size} viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
        <path d="M14 2v4a2 2 0 0 0 2 2h4" />
        <motion.g
          animate={controls}
          transition={defaultTransition}
          variants={{
            animate: { opacity: 1, x: 0 },
            normal: { opacity: 0.7, x: -2 },
          }}
        >
          <path d="M10 9H8" />
          <path d="M16 13H8" />
          <path d="M16 17H8" />
        </motion.g>
      </svg>
    </div>
  )
})

const AboutIcon = forwardRef<IconHandle, AnimatedIconProps>(({ size = 20, className }, ref) => {
  const controls = useAnimation()
  const isControlledRef = useRef(false)

  useImperativeHandle(ref, () => {
    isControlledRef.current = true
    return {
      startAnimation: () => controls.start("animate"),
      stopAnimation: () => controls.start("normal"),
    }
  })

  return (
    <div className={className}>
      <svg fill="none" height={size} width={size} viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10" />
        <motion.path
          animate={controls}
          d="M12 16v-4"
          transition={defaultTransition}
          variants={{
            animate: { y: -1 },
            normal: { y: 0 },
          }}
        />
        <motion.path
          animate={controls}
          d="M12 8h.01"
          transition={defaultTransition}
          variants={{
            animate: { scale: 1.3 },
            normal: { scale: 1 },
          }}
          style={{ transformOrigin: "center" }}
        />
      </svg>
    </div>
  )
})

const navItems = [
  { id: 'dashboard' as Page, Icon: GaugeIcon, label: '仪表盘' },
  { id: 'nodes' as Page, Icon: GlobeIcon, label: '节点' },
  { id: 'profiles' as Page, Icon: FolderIcon, label: '订阅' },
  { id: 'rulesets' as Page, Icon: ShieldIcon, label: '规则集' },
  { id: 'domainrules' as Page, Icon: RouteIcon, label: '域名分流' }
]

const footerItems = [
  { id: 'settings' as Page, Icon: SettingsIcon, label: '设置' },
  { id: 'logs' as Page, Icon: FileTextIcon, label: '日志' },
  { id: 'about' as Page, Icon: AboutIcon, label: '关于' }
]

function BokehBackground() {
  return (
    <div className="bokeh-bg">
      <div className="bokeh-blob bokeh-blob-1" />
      <div className="bokeh-blob bokeh-blob-2" />
    </div>
  )
}

const TopBar = memo(function TopBar() {
  const [appVersion, setAppVersion] = useState(__APP_VERSION__)

  useEffect(() => {
    let mounted = true

    window.api.updater.getCurrentVersion()
      .then((version) => {
        if (mounted && version) setAppVersion(version)
      })
      .catch((error) => {
        console.error('Failed to get app version:', error)
      })

    return () => {
      mounted = false
    }
  }, [])

  return (
    <div
      className="glass-topbar h-12 flex items-center justify-between px-4"
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
    >
      <div className="flex items-center gap-3 ml-2" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
        <span className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
          KunBox
        </span>
        <span 
          className="text-xs px-2 py-0.5 rounded"
          style={{ color: 'var(--text-muted)', background: 'var(--bg-hover)' }}
        >
          v{appVersion}
        </span>
      </div>

      <div className="flex items-center gap-2" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
        <button
          onClick={() => window.api.window.minimize()}
          className="w-8 h-8 flex items-center justify-center rounded-lg transition-all duration-200 hover:bg-[var(--bg-hover)]"
          style={{ color: 'var(--text-muted)' }}
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          onClick={() => window.api.window.maximize()}
          className="w-8 h-8 flex items-center justify-center rounded-lg transition-all duration-200 hover:bg-[var(--bg-hover)]"
          style={{ color: 'var(--text-muted)' }}
        >
          <Square className="w-3 h-3" />
        </button>
        <button
          onClick={() => window.api.window.close()}
          className="w-8 h-8 flex items-center justify-center rounded-lg transition-all duration-200 hover:bg-[var(--error)] hover:text-white"
          style={{ color: 'var(--text-muted)' }}
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  )
})

function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => {
    const cached = localStorage.getItem('kunbox-theme') as Theme | null
    return cached || 'dark'
  })

  useEffect(() => {
    window.api.settings.get().then((settings: { theme?: Theme }) => {
      if (settings?.theme) {
        setTheme(settings.theme)
        localStorage.setItem('kunbox-theme', settings.theme)
      }
    }).catch((e) => {
      console.error('Failed to get settings for theme:', e)
    })
  }, [])

  // Listen for localStorage changes (from Settings page)
  useEffect(() => {
    const handleStorageChange = () => {
      const newTheme = localStorage.getItem('kunbox-theme') as Theme | null
      if (newTheme && newTheme !== theme) {
        setTheme(newTheme)
      }
    }

    // Custom event for same-window localStorage updates
    window.addEventListener('theme-change', handleStorageChange)
    // Storage event for cross-window updates
    window.addEventListener('storage', handleStorageChange)

    return () => {
      window.removeEventListener('theme-change', handleStorageChange)
      window.removeEventListener('storage', handleStorageChange)
    }
  }, [theme])

  useEffect(() => {
    const root = document.documentElement

    const applyTheme = (resolvedTheme: 'dark' | 'light') => {
      root.classList.remove('dark', 'light')
      root.classList.add(resolvedTheme)
    }

    if (theme === 'system') {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
      applyTheme(mediaQuery.matches ? 'dark' : 'light')

      const handler = (e: MediaQueryListEvent) => applyTheme(e.matches ? 'dark' : 'light')
      mediaQuery.addEventListener('change', handler)
      return () => mediaQuery.removeEventListener('change', handler)
    } else {
      applyTheme(theme)
    }
  }, [theme])

  return { theme, setTheme }
}

export default function App() {
  return (
    <ToastProvider>
      <AppContent />
    </ToastProvider>
  )
}

function AppContent() {
  const [currentPage, setCurrentPage] = useState<Page>('dashboard')
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const { state, setState, setTraffic, connect, disconnect, restart } = useConnectionStore(
    useShallow((s) => ({
      state: s.state,
      setState: s.setState,
      setTraffic: s.setTraffic,
      connect: s.connect,
      disconnect: s.disconnect,
      restart: s.restart
    }))
  )
  const stateRef = useRef(state)
  const connectRef = useRef(connect)
  const disconnectRef = useRef(disconnect)
  const restartRef = useRef(restart)
  const { warning, clear } = useToast()
  useTheme()

  useEffect(() => subscribeRuntimeLogs(), [])

  useEffect(() => {
    stateRef.current = state
  }, [state])

  useEffect(() => {
    connectRef.current = connect
    disconnectRef.current = disconnect
    restartRef.current = restart
  }, [connect, disconnect, restart])

  // Set sidebar width CSS variable on :root for fixed positioned elements
  useEffect(() => {
    document.documentElement.style.setProperty('--sidebar-width', sidebarCollapsed ? '72px' : '256px')
  }, [sidebarCollapsed])

  // 窗口首次打开或休眠重建时同步主进程状态与日志；仅首次冷启动执行自动连接和规则检查
  useEffect(() => {
    let cancelled = false

    const bootstrapFromMain = async () => {
      let isInitialStartup = true
      try {
        const snapshot = await window.api.singbox.getSnapshot?.()
        if (cancelled) return
        if (snapshot) {
          isInitialStartup = snapshot.isInitialStartup
          setState(snapshot.state)
          if (snapshot.traffic) setTraffic(snapshot.traffic)
          if (snapshot.logs?.length) useLogsStore.getState().hydrateLogs(snapshot.logs)
        }
      } catch (e) {
        console.error('Failed to sync runtime snapshot:', e)
      }

      if (!isInitialStartup || cancelled) return

      let startupWarning: string | undefined
      try {
        const [settings, autoStartLaunch] = await Promise.all([
          window.api.settings.get(),
          window.api.settings.isAutoStartLaunch()
        ])
        if (settings?.autoConnect) {
          // 仅在真正通过开机自启参数拉起时延迟 8 秒等待系统网络就绪，手动打开直接连接
          const startupDelay = autoStartLaunch ? 8000 : 1000
          if (autoStartLaunch) {
            warning('检测到开机自启，已延迟自动连接 8 秒以避免首启失败')
          }
          await new Promise(resolve => setTimeout(resolve, startupDelay))
          if (cancelled) return
          clear()

          const currentState = useConnectionStore.getState().state
          if (currentState === 'idle') {
            const result = await connect()
            startupWarning = result.warning
          }
        }
      } catch (e) {
        console.error('Auto connect failed:', e)
      }

      if (cancelled) return
      try {
        const [domainRules, ruleSets, nodes] = await Promise.all([
          window.api.customRules.getDomainRules(),
          window.api.ruleset.list(),
          window.api.node.listAll(),
        ])
        if (cancelled) return
        const nodeWarning = getMissingRuleNodeWarning([
          ...domainRules.map((rule) => ({ ...rule, label: rule.value })),
          ...ruleSets.map((rule) => ({ ...rule, label: rule.name || rule.tag })),
        ], nodes)
        const message = [startupWarning, nodeWarning].filter(Boolean).join('\n')
        if (message) warning(message)
      } catch (e) {
        console.error('Failed to check rule nodes:', e)
        if (!cancelled && startupWarning) warning(startupWarning)
      }
    }
    void bootstrapFromMain()

    return () => {
      cancelled = true
    }
  }, [clear, connect, setState, setTraffic, warning])

  // Listen for singbox state and traffic updates
  useEffect(() => {
    const unsubState = window.api.singbox.onStateChange((newState: string) => {
      setState(newState as any)
      // Sync tray status
      window.api.tray.updateStatus(newState === 'connected')
    })

    const unsubTraffic = window.api.singbox.onTraffic((stats: any) => {
      if (useConnectionStore.getState().state === 'idle') {
        setState('connected')
        window.api.tray.updateStatus(true)
      }
      setTraffic(stats)
    })

    return () => {
      unsubState()
      unsubTraffic()
    }
  }, [setState, setTraffic])

  // Listen for tray menu events
  useEffect(() => {
    const restartIfConnected = async () => {
      if (stateRef.current === 'connected') {
        await restartRef.current()
      }
    }

    const unsubVpnStart = window.api.tray.onVpnStart(async () => {
      if (stateRef.current === 'idle' || stateRef.current === 'error') {
        await connectRef.current()
      }
    })

    const unsubVpnStop = window.api.tray.onVpnStop(async () => {
      if (stateRef.current === 'connected') {
        await disconnectRef.current()
      }
    })

    const unsubVpnRestart = window.api.tray.onVpnRestart(async () => {
      await restartIfConnected()
    })

    const unsubProxyEnable = window.api.tray.onProxyEnable(async () => {
      try {
        await window.api.singbox.enableSystemProxy()
      } catch (e) {
        console.error('Failed to enable proxy:', e)
      }
    })

    const unsubProxyDisable = window.api.tray.onProxyDisable(async () => {
      try {
        await window.api.singbox.disableSystemProxy()
      } catch (e) {
        console.error('Failed to disable proxy:', e)
      }
    })

    const unsubTunEnable = window.api.tray.onTunEnable(async () => {
      try {
        const settings = await window.api.settings.get()
        if (settings.tunEnabled) return
        await window.api.settings.set({ tunEnabled: true })
        await restartIfConnected()
      } catch (e) {
        console.error('Failed to enable TUN:', e)
      }
    })

    const unsubTunDisable = window.api.tray.onTunDisable(async () => {
      try {
        const settings = await window.api.settings.get()
        if (!settings.tunEnabled) return
        await window.api.settings.set({ tunEnabled: false })
        await restartIfConnected()
      } catch (e) {
        console.error('Failed to disable TUN:', e)
      }
    })

    const unsubQuit = window.api.tray.onQuit(async () => {
      if (stateRef.current === 'connected') {
        await disconnectRef.current()
      }
    })

    return () => {
      unsubVpnStart()
      unsubVpnStop()
      unsubVpnRestart()
      unsubProxyEnable()
      unsubProxyDisable()
      unsubTunEnable()
      unsubTunDisable()
      unsubQuit()
    }
  }, [])

  const renderPage = () => {
    switch (currentPage) {
      case 'dashboard': return <Dashboard />
      case 'nodes': return <Nodes />
      case 'profiles': return <Profiles />
      case 'settings': return <SettingsPage />
      case 'logs': return <Logs />
      case 'rulesets': return <RuleSets />
      case 'domainrules': return <DomainRules />
      case 'about': return <About />
    }
  }

  return (
      <div 
        className="flex flex-col h-screen relative" 
        style={{ backgroundColor: 'var(--bg-primary)', '--sidebar-width': sidebarCollapsed ? '72px' : '256px' } as React.CSSProperties}
      >
        <BokehBackground />
        <TopBar />

      <div className="flex flex-1 overflow-hidden">
        <aside 
          className={`glass-sidebar flex-shrink-0 flex flex-col overflow-hidden transition-[width] duration-300 ease-in-out ${sidebarCollapsed ? 'w-[72px]' : 'w-64'}`}
        >
          <div className="flex items-center gap-3 p-4 min-h-[68px] overflow-hidden">
            <div className="flex-shrink-0"><Logo size={32} animated={false} /></div>
            <div className={`transition-all duration-300 overflow-hidden ${sidebarCollapsed ? 'w-0 opacity-0' : 'w-auto opacity-100'}`}>
              <div className="text-lg font-bold whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>KunBox</div>
              <div className="text-xs whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>Proxy Client</div>
            </div>
          </div>

          <div className={`border-b opacity-50 transition-all duration-300 ${sidebarCollapsed ? 'mx-2' : 'mx-4'}`} style={{ borderColor: 'var(--glass-border)' }} />

          <nav className="flex-1 p-3 space-y-1 overflow-x-hidden overflow-y-auto">
            {navItems.map((item) => (
              <NavButton
                key={item.id}
                Icon={item.Icon}
                label={item.label}
                isActive={currentPage === item.id}
                onClick={() => setCurrentPage(item.id)}
                collapsed={sidebarCollapsed}
              />
            ))}
          </nav>

          <div className={`border-t opacity-50 transition-all duration-300 ${sidebarCollapsed ? 'mx-2' : 'mx-4'}`} style={{ borderColor: 'var(--glass-border)' }} />

          <div className="p-3 space-y-1">
            {footerItems.map((item) => (
              <NavButton
                key={item.id}
                Icon={item.Icon}
                label={item.label}
                isActive={currentPage === item.id}
                onClick={() => setCurrentPage(item.id)}
                collapsed={sidebarCollapsed}
              />
            ))}
          </div>

          <div className={`border-t opacity-50 transition-all duration-300 ${sidebarCollapsed ? 'mx-2' : 'mx-4'}`} style={{ borderColor: 'var(--glass-border)' }} />

          <div className="p-3 overflow-hidden flex justify-center">
            <button
              className="w-8 h-8 flex items-center justify-center rounded-lg transition-all duration-300 hover:bg-[var(--bg-hover)]"
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              style={{ color: 'var(--text-muted)' }}
            >
              {sidebarCollapsed ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
            </button>
          </div>
        </aside>

        <main className="flex-1 overflow-hidden pt-6 flex flex-col">
          <AnimatePresence mode="wait">
            <motion.div
              key={currentPage}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className="flex-1 min-h-0 flex flex-col overflow-auto"
            >
              <Suspense fallback={null}>
                {renderPage()}
              </Suspense>
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  )
}

interface NavButtonProps {
  Icon: React.ForwardRefExoticComponent<AnimatedIconProps & React.RefAttributes<IconHandle>>
  label: string
  isActive: boolean
  onClick: () => void
  collapsed?: boolean
}

function NavButton({ Icon, label, isActive, onClick, collapsed = false }: NavButtonProps) {
  const iconRef = useRef<IconHandle>(null)

  const handleMouseEnter = useCallback(() => {
    iconRef.current?.startAnimation()
  }, [])

  const handleMouseLeave = useCallback(() => {
    if (!isActive) {
      iconRef.current?.stopAnimation()
    }
  }, [isActive])

  useEffect(() => {
    if (isActive) {
      iconRef.current?.startAnimation()
    } else {
      iconRef.current?.stopAnimation()
    }
  }, [isActive])

  return (
    <button
      onClick={onClick}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={`nav-item w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-300 ${
        isActive ? 'nav-item-active' : 'nav-item-inactive'
      }`}
    >
      <span 
        className={`flex-shrink-0 flex items-center justify-center w-5 h-5 ${
          isActive ? 'drop-shadow-[var(--glow-primary)]' : ''
        }`}
      >
        <Icon ref={iconRef} size={20} />
      </span>
      <span className={`whitespace-nowrap transition-all duration-300 overflow-hidden ${collapsed ? 'w-0 opacity-0' : 'w-auto opacity-100'}`}>{label}</span>
    </button>
  )
}
