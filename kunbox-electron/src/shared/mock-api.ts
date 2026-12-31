// Mock API for browser-only environments (dev/QA testing without Electron)
import type { AppSettings, Profile, SingBoxOutbound, TrafficStats, LogEntry, DomainRule, CustomRules, NodeWithProfile, NodeLatencyResult, NodeLatencyUpdate, HealthEvent, CustomProfileNodeSelection } from './types'

import { DEFAULT_SETTINGS } from './types'

const noop = () => {}
const noopUnlisten = () => noop

const defaultSettings: AppSettings = {
  localPort: 7890,
  socksPort: 7891,
  allowLan: false,
  systemProxy: false,
  tunEnabled: false,
  tunStack: 'mixed',
  tunStrictRoute: false,
  localDns: '223.5.5.5',
  remoteDns: 'https://dns.google/dns-query',
  fakeDns: false,
  bypassLan: true,
  routingMode: 'rule',
  defaultRule: 'proxy',
  latencyTestUrl: DEFAULT_SETTINGS.latencyTestUrl,
  latencyTestTimeout: DEFAULT_SETTINGS.latencyTestTimeout,
  healthMonitorEnabled: true,
  mainNodeAutoFailover: false,
  healthProbeIntervalSec: 15,
  autoConnect: false,
  minimizeToTray: true,
  startWithWindows: false,
  startMinimized: false,
  silentStart: false,
  exitOnClose: false,
  theme: 'dark',
  requireAdmin: false,
  enableRuntimeLogs: true,
}

const mockProfiles: Profile[] = [
  {
    id: 'mock-profile-1',
    name: '示例订阅',
    url: 'https://example.com/subscribe',
    lastUpdate: Date.now() - 3600000,
    nodeCount: 5,
    enabled: true,
    autoUpdateInterval: 60,
    dnsPreResolve: false,
    dnsServer: null,
  },
]

const mockNodes: SingBoxOutbound[] = [
  { tag: '🇭🇰 香港 01', type: 'shadowsocks', server: 'hk1.example.com', server_port: 443 },
  { tag: '🇯🇵 日本 01', type: 'vmess', server: 'jp1.example.com', server_port: 443 },
  { tag: '🇺🇸 美国 01', type: 'trojan', server: 'us1.example.com', server_port: 443 },
  { tag: '🇸🇬 新加坡 01', type: 'vless', server: 'sg1.example.com', server_port: 443 },
  { tag: '🇹🇼 台湾 01', type: 'shadowsocks', server: 'tw1.example.com', server_port: 443 },
]

let mockActiveProfileId: string | null = 'mock-profile-1'
let mockActiveNodeTag: string | null = mockNodes[0]?.tag ?? null
let mockSettings: AppSettings = { ...defaultSettings }
const settingsListeners = new Set<(settings: AppSettings) => void>()
let mockKernelVersion = '0.0.1'
let mockKernelBackup: string | null = null
type KernelProgress = { phase?: 'downloading' | 'verifying' | 'installing'; downloaded: number; total: number; percent: number }
const kernelProgressListeners = new Set<(progress: KernelProgress) => void>()
const kernelCompleteListeners = new Set<() => void>()
const kernelErrorListeners = new Set<(error: string) => void>()

const mockNodesWithProfile: NodeWithProfile[] = mockNodes.map((n) => ({
  ...n,
  sourceProfileId: 'mock-profile-1',
  sourceProfileName: '示例订阅',
}))

export const mockApi = {
  singbox: {
    start: () => Promise.resolve({ success: true }),
    stop: () => Promise.resolve({ success: true }),
    restart: () => Promise.resolve({ success: true }),
    switchNode: (_nodeTag: string): Promise<{ success: boolean; error?: string; superseded?: boolean }> => Promise.resolve({ success: true }),
    enableSystemProxy: (_port?: number) => Promise.resolve({ success: true }),
    disableSystemProxy: () => Promise.resolve({ success: true }),
    getSnapshot: () => Promise.resolve({
      state: 'idle' as const,
      traffic: null,
      logs: [] as LogEntry[],
      isInitialStartup: true,
    }),
    clearLogs: () => Promise.resolve(),
    onStateChange: (_callback: (state: any) => void) => noopUnlisten(),
    onTraffic: (_callback: (stats: TrafficStats) => void) => noopUnlisten(),
    onLog: (_callback: (entry: LogEntry) => void) => noopUnlisten(),
    testSelectorLatency: (_selectorTag: string, _testUrl?: string) =>
      Promise.resolve({ success: true, selector: _selectorTag, total: 5, tested: 5, timeout: 0 }),
    onSelectorSwitch: (_callback: (data: any) => void) => noopUnlisten(),
    onHealthEvent: (_callback: (data: HealthEvent) => void) => noopUnlisten(),
  },

  tray: {
    updateStatus: (_connected: boolean) => {},
    onVpnStart: (_callback: () => void) => noopUnlisten(),
    onVpnStop: (_callback: () => void) => noopUnlisten(),
    onVpnRestart: (_callback: () => void) => noopUnlisten(),
    onProxyEnable: (_callback: () => void) => noopUnlisten(),
    onProxyDisable: (_callback: () => void) => noopUnlisten(),
    onTunEnable: (_callback: () => void) => noopUnlisten(),
    onTunDisable: (_callback: () => void) => noopUnlisten(),
    onQuit: (_callback: () => void) => noopUnlisten(),
  },

  profile: {
    list: (): Promise<Profile[]> => Promise.resolve([...mockProfiles]),
    add: (_url: string, _name?: string, _settings?: any): Promise<Profile> =>
      Promise.resolve({
        id: `mock-profile-${Date.now()}`,
        name: _name || '新订阅',
        url: _url,
        lastUpdate: Date.now(),
        nodeCount: 0,
        enabled: true,
        autoUpdateInterval: 0,
        dnsPreResolve: false,
        dnsServer: null,
      }),
    importContent: (_name: string, _content: string, _settings?: any): Promise<Profile> =>
      Promise.resolve({
        id: `mock-profile-${Date.now()}`,
        name: _name,
        url: '',
        lastUpdate: Date.now(),
        nodeCount: 0,
        enabled: true,
        autoUpdateInterval: 0,
        dnsPreResolve: false,
        dnsServer: null,
      }),
    createCustom: (_name: string, _selections: CustomProfileNodeSelection[], _newNodeLinks: string[] = []): Promise<Profile> =>
      Promise.resolve({
        id: `mock-profile-${Date.now()}`,
        name: _name,
        url: '',
        lastUpdate: Date.now(),
        nodeCount: _selections.length + _newNodeLinks.length,
        enabled: true,
        autoUpdateInterval: 0,
        dnsPreResolve: false,
        dnsServer: null,
      }),
    update: (_id: string): Promise<Profile> =>
      Promise.resolve(mockProfiles[0]),
    delete: (_id: string): Promise<void> => Promise.resolve(),
    getActive: (): Promise<string | null> => Promise.resolve(mockActiveProfileId),
    setActive: (_id: string): Promise<void> => {
      mockActiveProfileId = _id
      return Promise.resolve()
    },
    refresh: (_id: string): Promise<Profile> => Promise.resolve(mockProfiles[0]),
    edit: (_id: string, _data: any): Promise<Profile> => Promise.resolve(mockProfiles[0]),
    setEnabled: (_id: string, _enabled: boolean): Promise<void> => Promise.resolve(),
    affectsRunningCore: (_id: string): Promise<boolean> => Promise.resolve(false),
  },

  node: {
    list: (): Promise<SingBoxOutbound[]> => Promise.resolve([...mockNodes]),
    getActive: (): Promise<string | null> => Promise.resolve(mockActiveNodeTag),
    setActive: (_tag: string): Promise<void> => {
      mockActiveNodeTag = _tag
      return Promise.resolve()
    },
    add: (_link: string, _target?: any): Promise<SingBoxOutbound> =>
      Promise.resolve({ tag: '新节点', type: 'shadowsocks', server: 'new.example.com', server_port: 443 }),
    testLatency: (_tag: string): Promise<NodeLatencyResult> => Promise.resolve({
      status: 'success',
      latencyMs: Math.floor(Math.random() * 200) + 50,
    }),
    testAll: async (_runId?: number, _profileId?: string, onProgress?: (updates: NodeLatencyUpdate[]) => void) => {
      const updates = mockNodes.map(n => ({ tag: n.tag!, status: 'success' as const, latencyMs: Math.floor(Math.random() * 300) + 30 }))
      onProgress?.(updates)
      return Object.fromEntries(updates.map(n => [n.tag, n.latencyMs]))
    },
    cancelLatencyTests: async () => {},
    delete: (_tag: string): Promise<void> => Promise.resolve(),
    update: (_profileId: string, originalTag: string, node: SingBoxOutbound): Promise<SingBoxOutbound> => {
      const index = mockNodes.findIndex((item) => item.tag === originalTag)
      if (index >= 0) mockNodes[index] = { ...node }
      return Promise.resolve({ ...node })
    },
    export: (_tag: string, _node?: SingBoxOutbound): Promise<string> => Promise.resolve('ss://mock-exported-link'),
    listAll: (_includeDisabled?: boolean): Promise<NodeWithProfile[]> => Promise.resolve([...mockNodesWithProfile]),
  },

  settings: {
    get: (): Promise<AppSettings> => Promise.resolve({ ...mockSettings }),
    set: (_settings: Partial<AppSettings>): Promise<void> => {
      mockSettings = { ...mockSettings, ..._settings }
      settingsListeners.forEach((callback) => callback({ ...mockSettings }))
      return Promise.resolve()
    },
    onChange: (callback: (settings: AppSettings) => void) => {
      settingsListeners.add(callback)
      return () => { settingsListeners.delete(callback) }
    },
    isAutoStartLaunch: (): Promise<boolean> => Promise.resolve(false),
    randomAvailablePorts: (): Promise<[number, number]> => Promise.resolve([49152, 49153]),
  },

  kernel: {
    getLocalVersion: async () => ({
      version: mockKernelVersion,
      versionDetail: `RayBox version ${mockKernelVersion} (mock)`,
      isAlpha: false,
    }),
    getInstalledVersions: () =>
      Promise.resolve([
        { version: mockKernelVersion, versionDetail: `RayBox version ${mockKernelVersion}`, isBackup: false, path: '/mock/path' },
        ...(mockKernelBackup ? [{ version: mockKernelBackup, versionDetail: `RayBox version ${mockKernelBackup}`, isBackup: true, path: '/mock/backup' }] : []),
      ]),
    getCapabilities: () =>
      Promise.resolve({
        version: mockKernelVersion,
        supportsNaive: false,
        supportsIcmpProxy: true,
        supportsBypassAction: true,
      }),
    getOperation: async () => null,
    getRemoteReleases: async (_includePrerelease?: boolean) => [
      {
        version: '0.0.2',
        tagName: 'windows-v0.0.2',
        publishedAt: new Date().toISOString(),
        isPrerelease: false,
        downloadUrl: 'https://github.com/roseforljh/RayBox-rx/releases/download/windows-v0.0.2/raybox-windows-amd64.exe',
        assetName: 'raybox-windows-amd64.exe',
      },
    ],
    download: async (tagName: string) => {
      if (tagName !== 'windows-v0.0.2') {
        kernelErrorListeners.forEach(callback => callback('版本不存在'))
        throw new Error('版本不存在')
      }
      for (const phase of ['downloading', 'verifying', 'installing'] as const) {
        kernelProgressListeners.forEach(callback => callback({ phase, downloaded: 100, total: 100, percent: 100 }))
        await new Promise(resolve => setTimeout(resolve, 100))
      }
      mockKernelBackup = mockKernelVersion
      mockKernelVersion = '0.0.2'
      kernelCompleteListeners.forEach(callback => callback())
      return { success: true }
    },
    rollback: async (_isAlpha?: boolean) => {
      if (!mockKernelBackup) return { success: false }
      mockKernelVersion = mockKernelBackup
      mockKernelBackup = null
      return { success: true }
    },
    canRollback: (_isAlpha?: boolean) => Promise.resolve(mockKernelBackup !== null),
    clearCache: () => Promise.resolve({ success: true, freedBytes: 0 }),
    openReleasesPage: () => Promise.resolve(),
    openDirectory: () => Promise.resolve(),
    onDownloadProgress: (callback: (progress: KernelProgress) => void) => {
      kernelProgressListeners.add(callback)
      return () => { kernelProgressListeners.delete(callback) }
    },
    onDownloadComplete: (callback: () => void) => {
      kernelCompleteListeners.add(callback)
      return () => { kernelCompleteListeners.delete(callback) }
    },
    onDownloadError: (callback: (error: string) => void) => {
      kernelErrorListeners.add(callback)
      return () => { kernelErrorListeners.delete(callback) }
    },
  },

  ruleset: {
    list: () => Promise.resolve([]),
    save: (_ruleSets: any[]) => Promise.resolve({ success: true, needsRestart: false }),
    download: (_ruleSet: any, _force = false) => Promise.resolve({ success: true }),
    isCached: (_tag: string) => Promise.resolve(false),
    fetchHub: () => Promise.resolve({ tree: [] }),
  },

  customRules: {
    get: (): Promise<CustomRules> => Promise.resolve({ domainRules: [] }),
    save: (_rules: CustomRules): Promise<{ success: boolean; needsRestart?: boolean }> =>
      Promise.resolve({ success: true, needsRestart: false }),
    getDomainRules: (): Promise<DomainRule[]> => Promise.resolve([]),
    saveDomainRules: (_rules: DomainRule[]): Promise<{ success: boolean; needsRestart?: boolean }> =>
      Promise.resolve({ success: true, needsRestart: false }),
  },

  updater: {
    getCurrentVersion: (): Promise<string> => Promise.resolve('0.1.0-dev'),
    check: () =>
      Promise.resolve({ currentVersion: '0.1.0-dev', hasUpdate: false }),
    downloadAndInstall: () =>
      Promise.resolve({ currentVersion: '0.1.0-dev', hasUpdate: false }),
    onDownloadProgress: (_callback: (progress: { downloaded: number; contentLength: number }) => void) => noopUnlisten(),
    onDownloadFinished: (_callback: () => void) => noopUnlisten(),
  },

  window: {
    minimize: () => Promise.resolve(),
    maximize: () => Promise.resolve(),
    close: () => Promise.resolve(),
    restartAsAdmin: () => Promise.resolve(),
    isAdmin: (): Promise<boolean> => Promise.resolve(false),
  },
}

export function initMockApi() {
  (window as any).api = mockApi
}
