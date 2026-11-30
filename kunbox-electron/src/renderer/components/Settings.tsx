import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import * as Switch from '@radix-ui/react-switch'
import { Globe, Shield, Wifi, Monitor, RefreshCw, Settings2, Cpu, RotateCcw, Shuffle } from 'lucide-react'
import type { AppSettings } from '../../shared/types'
import { KernelSettings } from './KernelSettings'
import { AppSelect } from './ui/Select'
import { useToast } from './ui/Toast'
import { RestartNotice } from './RestartNotice'

type SettingsTab = 'proxy' | 'tun' | 'dns' | 'kernel' | 'system'

const TAB_ITEMS = [
  { id: 'proxy' as const, label: '代理', icon: Globe },
  { id: 'tun' as const, label: 'TUN', icon: Shield },
  { id: 'dns' as const, label: 'DNS', icon: Wifi },
  { id: 'kernel' as const, label: '内核', icon: Cpu },
  { id: 'system' as const, label: '系统', icon: Monitor },
]

export const HEALTH_SETTING_KEYS = {
  healthMonitorEnabled: 'healthMonitorEnabled',
  mainNodeAutoFailover: 'mainNodeAutoFailover',
} satisfies Record<'healthMonitorEnabled' | 'mainNodeAutoFailover', keyof AppSettings>

export const FIXED_NODE_HEALTH_NOTE = '固定节点分流失败时只提示，不会自动更换。'

export default function Settings() {
  const toast = useToast()
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [saving, setSaving] = useState(false)
  const [restartingAsAdmin, setRestartingAsAdmin] = useState(false)
  const [isAdmin, setIsAdmin] = useState(false)
  const [activeTab, setActiveTab] = useState<SettingsTab>(() => {
    const savedTab = localStorage.getItem('kunbox-settings-tab') as SettingsTab | null
    if (savedTab && ['proxy', 'tun', 'dns', 'kernel', 'system'].includes(savedTab)) {
      return savedTab
    }
    return 'proxy'
  })

  useEffect(() => {
    let cancelled = false
    const unsubscribe = window.api.settings.onChange(setSettings)
    window.api.settings.get().then((initial) => {
      if (!cancelled) setSettings((current) => current ?? initial)
    }).catch((e) => {
      console.error('Failed to load settings:', e)
    })
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    window.api.window.isAdmin().then(setIsAdmin).catch((e) => {
      console.error('Failed to check admin status:', e)
    })
  }, [])

  const restartAsAdmin = async () => {
    setRestartingAsAdmin(true)
    try {
      await window.api.window.restartAsAdmin()
      return true
    } catch (error) {
      console.error('Failed to restart as admin:', error)
      toast.error('管理员重启失败，请确认 Windows 权限提示后重试')
      setRestartingAsAdmin(false)
      return false
    }
  }

  const updateSetting = async <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    if (!settings) return
    setSaving(true)

    try {
      await window.api.settings.set({ [key]: value })

      // 仅真正依赖内核重建的配置项才提示重启；systemProxy / routingMode / bypassLan 均已支持热生效
      if (['tunEnabled', 'tunStack', 'tunStrictRoute',
        'localPort', 'socksPort', 'allowLan', 'localDns', 'remoteDns', 'fakeDns'].includes(key)) {
        toast.showRestartToast('网络设置已保存')
      } else if (key === 'systemProxy') {
        toast.success(value ? '系统代理已开启' : '系统代理已关闭')
      } else if (key === 'routingMode') {
        toast.success('路由模式已切换并生效')
      } else if (key === 'bypassLan') {
        toast.success(value ? '已开启绕过局域网' : '已关闭绕过局域网')
      }

      if (key === 'theme') {
        localStorage.setItem('kunbox-theme', value as string)
        window.dispatchEvent(new CustomEvent('theme-change'))
      }

      if (key === 'enableRuntimeLogs') {
        window.dispatchEvent(new CustomEvent('runtime-logs-change', { detail: { enabled: value } }))
      }

      if (key === 'requireAdmin' && value === true && !isAdmin && !(await restartAsAdmin())) {
        await window.api.settings.set({ requireAdmin: false })
      }
    } catch (e) {
      console.error(`Failed to save setting ${key}:`, e)
      toast.error(`保存设置失败: ${String(e)}`)
    } finally {
      setSaving(false)
    }
  }

  const randomizePorts = async () => {
    if (!settings) return
    setSaving(true)
    try {
      const [localPort, socksPort] = await window.api.settings.randomAvailablePorts()
      await window.api.settings.set({ localPort, socksPort })
      toast.showRestartToast('代理端口已保存')
    } catch (e) {
      console.error('Failed to randomize proxy ports:', e)
    } finally {
      setSaving(false)
    }
  }

  if (!settings) {
    return (
      <div className="h-full flex items-center justify-center">
        <RefreshCw className="w-6 h-6 text-text-faint animate-spin" />
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col px-6 pb-6">
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-gradient-to-br from-[var(--accent-primary)]/15 to-[var(--accent-primary)]/5 rounded-2xl border border-[var(--accent-primary)]/20">
            <Settings2 className="w-6 h-6 text-[var(--accent-primary)]" />
          </div>
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">设置</h2>
            <p className="text-[var(--text-muted)] text-sm">配置代理与系统选项</p>
          </div>
        </div>
        {saving && <span className="text-xs text-[var(--text-faint)]">保存中...</span>}
      </div>

      <RestartNotice />

      <div className="flex justify-center mb-8">
        <div className="relative inline-flex p-1.5 bg-[var(--glass-bg)]/60 backdrop-blur-2xl rounded-2xl border border-[var(--glass-border)]">
          {TAB_ITEMS.map((item) => (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`relative flex items-center gap-2.5 px-6 py-3 rounded-xl text-sm font-semibold transition-colors duration-300 z-10 ${
                activeTab === item.id
                  ? 'text-white'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <item.icon className={`w-4 h-4 transition-transform duration-300 ${activeTab === item.id ? 'scale-110' : 'scale-100'}`} />
              {item.label}
              {activeTab === item.id && (
                <motion.div
                  layoutId="settings-tab-bg"
                  className="absolute inset-0 bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-secondary,var(--accent-primary))] rounded-xl -z-10 shadow-lg shadow-[var(--accent-primary)]/25"
                  transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                />
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-hidden">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="h-full overflow-y-auto pr-1"
          >
            {activeTab === 'proxy' && (
              <div className="space-y-4">
                <SettingCard>
                  <SettingRow label="HTTP 端口">
                    <NumberInput key={settings.localPort} value={settings.localPort} onChange={(v) => updateSetting('localPort', v)} min={1} max={65535} />
                  </SettingRow>
                  <SettingRow label="SOCKS 端口">
                    <NumberInput key={settings.socksPort} value={settings.socksPort} onChange={(v) => updateSetting('socksPort', v)} min={1} max={65535} />
                  </SettingRow>
                  <SettingRow label="端口分配">
                    <button
                      type="button"
                      onClick={randomizePorts}
                      disabled={saving}
                      className="glass-input !py-2 px-4 rounded-xl text-sm font-medium flex items-center gap-2 disabled:opacity-50"
                    >
                      <Shuffle className="w-4 h-4" />
                      随机
                    </button>
                  </SettingRow>
                  <SettingRow label="允许局域网访问">
                    <Toggle checked={settings.allowLan} onChange={(v) => updateSetting('allowLan', v)} />
                  </SettingRow>
                  <SettingRow label="系统代理" isLast>
                    <Toggle checked={settings.systemProxy} onChange={(v) => updateSetting('systemProxy', v)} />
                  </SettingRow>
                </SettingCard>

                <SettingCard>
                  <SettingRow label="路由模式">
                    <Dropdown
                      value={settings.routingMode}
                      options={[
                        { value: 'rule', label: '规则模式' },
                        { value: 'global-proxy', label: '全局代理' },
                        { value: 'global-direct', label: '全局直连' }
                      ]}
                      onChange={(v) => updateSetting('routingMode', v as AppSettings['routingMode'])}
                    />
                  </SettingRow>
                  {settings.routingMode !== 'rule' && (
                    <p className="px-5 py-3 text-sm text-amber-500">
                      全局模式会忽略域名分流和规则集的指定节点。需要按网站分流时，请选择规则模式（切换后立即生效）。
                    </p>
                  )}
                  <SettingRow label="绕过局域网" isLast>
                    <Toggle checked={settings.bypassLan} onChange={(v) => updateSetting('bypassLan', v)} />
                  </SettingRow>
                </SettingCard>

                <SettingCard>
                  <SettingRow label="健康监控">
                    <Toggle checked={settings.healthMonitorEnabled} onChange={(v) => updateSetting(HEALTH_SETTING_KEYS.healthMonitorEnabled, v)} />
                  </SettingRow>
                  <SettingRow label="主节点故障自动切换" isLast>
                    <Toggle checked={settings.mainNodeAutoFailover} onChange={(v) => updateSetting(HEALTH_SETTING_KEYS.mainNodeAutoFailover, v)} />
                  </SettingRow>
                </SettingCard>

                <div className="glass-card rounded-2xl p-5">
                  <p className="text-sm text-[var(--text-muted)]">
                    {FIXED_NODE_HEALTH_NOTE}
                  </p>
                </div>

              </div>
            )}

            {activeTab === 'tun' && (
              <div className="space-y-4">
                <SettingCard>
                  <SettingRow label="启用 TUN 模式">
                    <Toggle checked={settings.tunEnabled} onChange={(v) => updateSetting('tunEnabled', v)} />
                  </SettingRow>
                  <SettingRow label="网络栈">
                    <Dropdown
                      value={settings.tunStack}
                      options={[
                        { value: 'system', label: 'System' },
                        { value: 'gvisor', label: 'gVisor' },
                        { value: 'mixed', label: 'Mixed' }
                      ]}
                      onChange={(v) => updateSetting('tunStack', v as AppSettings['tunStack'])}
                    />
                  </SettingRow>
                  <SettingRow label="严格路由" isLast>
                    <Toggle checked={settings.tunStrictRoute} onChange={(v) => updateSetting('tunStrictRoute', v)} />
                  </SettingRow>
                </SettingCard>

                {settings.tunEnabled && !isAdmin && (
                  <div className="rounded-2xl p-5 border-2 border-amber-500 bg-amber-500/20">
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex items-start gap-3">
                        <div className="w-8 h-8 rounded-lg bg-amber-500/30 flex items-center justify-center flex-shrink-0 mt-0.5">
                          <Shield className="w-4 h-4 text-amber-500" />
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-amber-500 mb-1">需要管理员权限</p>
                          <p className="text-sm text-[var(--text-secondary)]">
                            TUN 模式需要以管理员身份运行应用程序
                          </p>
                        </div>
                      </div>
                      <button
                        onClick={restartAsAdmin}
                        disabled={restartingAsAdmin}
                        className="flex-shrink-0 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-medium text-sm flex items-center gap-2 transition-colors disabled:opacity-50"
                      >
                        <RotateCcw className={`w-4 h-4 ${restartingAsAdmin ? 'animate-spin' : ''}`} />
                        {restartingAsAdmin ? '等待管理员确认…' : '以管理员身份重启'}
                      </button>
                    </div>
                  </div>
                )}

                <div className="glass-card rounded-2xl p-5 space-y-2">
                  <p className="text-sm text-[var(--text-muted)]">
                    TUN 模式可接管未使用系统代理的 IPv4 流量。建议使用 gVisor 或 Mixed 网络栈以获得更好的兼容性。
                  </p>
                  <p className="text-sm text-[var(--text-muted)]">
                    TUN 与系统代理可以同时开启：支持系统代理的应用走代理，其余 IPv4 流量由 TUN 接管，两者共用分流规则。严格路由默认关闭。
                  </p>
                  <p className="text-sm text-[var(--text-muted)]">
                    TUN 与路由模式独立。按网站使用指定节点，需要在「代理」页选择「规则模式」（切换后即时生效）。
                  </p>
                  <p className="text-sm text-[var(--text-muted)]">
                    TUN 网卡仅 IPv4，DNS 优先 IPv4 并启用乐观缓存（自动使用 Wintun 最优 MTU）。IPv6 不进隧道，由系统原生链路回退。
                  </p>
                </div>
              </div>
            )}

            {activeTab === 'dns' && (
              <div className="space-y-4">
                <SettingCard>
                  <SettingRow label="本地 DNS">
                    <TextInput value={settings.localDns} onChange={(v) => updateSetting('localDns', v)} placeholder="223.5.5.5" />
                  </SettingRow>
                  <SettingRow label="远程 DNS">
                    <TextInput value={settings.remoteDns} onChange={(v) => updateSetting('remoteDns', v)} placeholder="https://dns.google/dns-query" />
                  </SettingRow>
                  <SettingRow label="启用 FakeDNS" isLast>
                    <Toggle checked={settings.fakeDns} onChange={(v) => updateSetting('fakeDns', v)} />
                  </SettingRow>
                  <p className="px-5 py-3 text-sm text-[var(--text-muted)]">
                    FakeDNS 仅用于 TUN 流量。纯系统代理模式使用真实 DNS 解析。
                  </p>
                </SettingCard>

                <SettingCard>
                  <SettingRow label="测试 URL">
                    <TextInput value={settings.latencyTestUrl} onChange={(v) => updateSetting('latencyTestUrl', v)} placeholder="https://www.gstatic.com/generate_204" />
                  </SettingRow>
                  <SettingRow label="超时时间" isLast>
                    <NumberInput key={settings.latencyTestTimeout} value={settings.latencyTestTimeout} onChange={(v) => updateSetting('latencyTestTimeout', v)} min={1000} max={30000} step={1000} />
                  </SettingRow>
                </SettingCard>
              </div>
            )}

            {activeTab === 'system' && (
              <div className="space-y-4">
                {/* Admin Status Badge */}
                <div className={`rounded-2xl p-4 border-2 ${isAdmin ? 'border-emerald-500 bg-emerald-500/10' : 'border-amber-500 bg-amber-500/10'}`}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className={`w-8 h-8 rounded-lg ${isAdmin ? 'bg-emerald-500/30' : 'bg-amber-500/30'} flex items-center justify-center`}>
                        <Shield className={`w-4 h-4 ${isAdmin ? 'text-emerald-500' : 'text-amber-500'}`} />
                      </div>
                      <div>
                        <p className={`text-sm font-semibold ${isAdmin ? 'text-emerald-500' : 'text-amber-500'}`}>
                          {isAdmin ? '管理员模式' : '普通用户模式'}
                        </p>
                        <p className="text-xs text-[var(--text-muted)]">
                          {isAdmin ? 'TUN 模式可正常使用' : 'TUN 模式需要管理员权限'}
                        </p>
                      </div>
                    </div>
                    {!isAdmin && (
                      <button
                        onClick={restartAsAdmin}
                        disabled={restartingAsAdmin}
                        className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-medium transition-colors flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <RotateCcw className={`w-3 h-3 ${restartingAsAdmin ? 'animate-spin' : ''}`} />
                        {restartingAsAdmin ? '等待管理员确认…' : '以管理员身份重启'}
                      </button>
                    )}
                  </div>
                </div>

                <SettingCard>
                  <SettingRow label="主题">
                    <Dropdown
                      value={settings.theme}
                      options={[
                        { value: 'dark', label: '深色' },
                        { value: 'light', label: '浅色' },
                        { value: 'system', label: '跟随系统' }
                      ]}
                      onChange={(v) => updateSetting('theme', v as AppSettings['theme'])}
                      isTheme
                    />
                  </SettingRow>
                  <SettingRow label="始终以管理员运行">
                    <Toggle checked={settings.requireAdmin} onChange={(v) => updateSetting('requireAdmin', v)} />
                  </SettingRow>
                  <SettingRow label="启动时自动连接">
                    <Toggle checked={settings.autoConnect} onChange={(v) => updateSetting('autoConnect', v)} />
                  </SettingRow>
                  <SettingRow label="最小化到托盘">
                    <Toggle checked={settings.minimizeToTray} onChange={(v) => updateSetting('minimizeToTray', v)} />
                  </SettingRow>
                  <SettingRow label="开机自启">
                    <Toggle checked={settings.startWithWindows} onChange={(v) => updateSetting('startWithWindows', v)} />
                  </SettingRow>
                  <SettingRow label="静默启动（仅托盘）">
                    <Toggle checked={settings.silentStart} onChange={(v) => updateSetting('silentStart', v)} />
                  </SettingRow>
                  <SettingRow label="记录运行日志" isLast>
                    <Toggle checked={settings.enableRuntimeLogs} onChange={(v) => updateSetting('enableRuntimeLogs', v)} />
                  </SettingRow>
                </SettingCard>

                {/* Tip for requireAdmin */}
                {settings.requireAdmin && !isAdmin && (
                  <div className="glass-card rounded-2xl p-4">
                    <p className="text-sm text-[var(--text-muted)]">
                      已开启"始终以管理员运行"，下次启动应用时会自动请求管理员权限。
                    </p>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'kernel' && (
              <KernelSettings />
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  )
}

function SettingCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="glass-card rounded-2xl overflow-hidden divide-y divide-[var(--border-secondary)]">
      {children}
    </div>
  )
}

function SettingRow({ label, children, isLast }: { label: string; children: React.ReactNode; isLast?: boolean }) {
  return (
    <div className={`flex items-center justify-between px-6 py-4 ${isLast ? '' : ''}`}>
      <span className="text-sm font-medium text-[var(--text-secondary)]">{label}</span>
      {children}
    </div>
  )
}

function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <Switch.Root
      checked={checked}
      onCheckedChange={onChange}
      className="w-12 h-7 rounded-full bg-[var(--bg-tertiary)] data-[state=checked]:bg-[var(--accent-primary)] transition-colors"
    >
      <Switch.Thumb className="block w-5 h-5 bg-white rounded-full transition-transform translate-x-1 data-[state=checked]:translate-x-6" />
    </Switch.Root>
  )
}

function NumberInput({ value, onChange, min, max, step = 1 }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number }) {
  const [draft, setDraft] = useState<string | null>(null)

  const commit = () => {
    const next = Number(draft)
    if (draft && next !== value && Number.isInteger(next) && (min === undefined || next >= min) && (max === undefined || next <= max)) {
      onChange(next)
    }
    setDraft(null)
  }

  return (
    <input
      type="number"
      value={draft ?? value}
      min={min}
      max={max}
      step={step}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
      }}
      className="glass-input w-28 !py-2 rounded-xl text-center"
    />
  )
}

function TextInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    if (draft !== null && draft !== value) onChange(draft)
    setDraft(null)
  }
  return (
    <input
      type="text"
      value={draft ?? value}
      placeholder={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
      className="glass-input w-64 !py-2 rounded-xl"
    />
  )
}

function Dropdown({ value, options, onChange, isTheme }: { value: string; options: { value: string; label: string }[]; onChange: (v: string) => void; isTheme?: boolean }) {
  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (isTheme) {
      document.documentElement.style.setProperty('--x', event.clientX + 'px')
      document.documentElement.style.setProperty('--y', event.clientY + 'px')
    }
  }

  return (
    <div className="w-36" onPointerDown={handlePointerDown}>
      <AppSelect
        value={value}
        options={options}
        onValueChange={onChange}
        ariaLabel="选择设置值"
      />
    </div>
  )
}
