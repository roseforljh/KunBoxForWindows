import { ipcMain } from 'electron'
import { join } from 'path'
import { existsSync, readFileSync, writeFileSync, mkdirSync, unlinkSync, statSync } from 'fs'
import { randomUUID } from 'crypto'
import { spawn, type ChildProcess } from 'child_process'
import { isIP } from 'net'
import { measureWarmupRtt, runLatencyBatch } from '../core/latency'
import { DEFAULT_SETTINGS } from '../../shared/types'
import { resolve4 } from 'dns/promises'
import http from 'http'
import axios from 'axios'
import log from 'electron-log'
import { CLASH_API_PORT, IPC_CHANNELS } from '../../shared/constants'
import type { Profile, SingBoxOutbound, NodeWithProfile, CustomProfileNodeSelection, NodeLatencyResult } from '../../shared/types'
import { parseShareLink, serializeShareLink } from './shareLink'
import { dedupeNodeTags, mergePreservedNodeSettings, parseSubscriptionContent } from './subscription'
import { getDataDir } from '../utils/paths'
import { generateLatencyTestConfig } from '../utils/configGenerator'
import { findAvailablePort } from '../utils/proxyPorts'
import { getKernelManager } from './kernel'
import { getServiceInstance } from './singbox'
import { settingsStore } from './settings'
import { loadRuleSetsFromFile } from '../utils/ruleSetManager'

const DATA_DIR = getDataDir()
const PROFILES_FILE = join(DATA_DIR, 'profiles.json')
const CONFIGS_DIR = join(DATA_DIR, 'configs')

interface LatencySession {
  profileId: string
  dependencies: Set<string>
  tags: Set<string>
  ready: Promise<number>
  process?: ChildProcess
  active: number
  idleTimer?: NodeJS.Timeout
}

let latencySession: LatencySession | null = null
let autoUpdateTimer: NodeJS.Timeout | null = null

// 订阅开启 DNS 预解析时，将节点域名预先解析为 IP，并保留原域名作为 TLS SNI 避免证书校验失败
// 缓存 Promise 而不是结果，防止多节点共享同一 CDN 域名时并发重复查询 DNS
async function preResolveNodesDns(nodes: SingBoxOutbound[]): Promise<SingBoxOutbound[]> {
  const cache = new Map<string, Promise<string | null>>()
  return Promise.all(nodes.map(async (node) => {
    const host = node.server?.trim()
    if (!host || isIP(host)) return node
    let pending = cache.get(host)
    if (!pending) {
      pending = resolve4(host).then((ips) => ips[0] || null).catch(() => null)
      cache.set(host, pending)
    }
    const ip = await pending
    if (!ip) return node
    const tls = node.tls?.enabled && !node.tls.server_name
      ? { ...node.tls, server_name: host }
      : node.tls
    return { ...node, server: ip, ...(tls ? { tls } : {}) }
  }))
}

interface ProfilesData {
  profiles: Profile[]
  activeProfileId: string | null
  activeNodeTag: string | null
}

let data: ProfilesData = {
  profiles: [],
  activeProfileId: null,
  activeNodeTag: null
}

// 按文件 mtime + size 缓存已解析的 JSON，避免每次 IPC 都同步读盘与 JSON.parse
let profilesFileStamp: string | null = null
const profileNodesCache = new Map<string, { stamp: string; nodes: SingBoxOutbound[] }>()

function getFileStamp(filePath: string): string | null {
  try {
    const st = statSync(filePath)
    return `${st.size}:${st.mtimeMs}`
  } catch {
    return null
  }
}

function load() {
  try {
    const stamp = getFileStamp(PROFILES_FILE)
    if (!stamp) {
      profilesFileStamp = null
      return
    }
    if (stamp === profilesFileStamp) return
    const json = readFileSync(PROFILES_FILE, 'utf-8')
    data = JSON.parse(json)
    profilesFileStamp = stamp
  } catch (error) {
    log.error('Failed to load profiles:', error)
  }
}

function save() {
  try {
    mkdirSync(DATA_DIR, { recursive: true })
    writeFileSync(PROFILES_FILE, JSON.stringify(data, null, 2))
    profilesFileStamp = getFileStamp(PROFILES_FILE)
  } catch (error) {
    log.error('Failed to save profiles:', error)
  }
}

export function getActiveProfileState(): { activeProfileId: string | null; activeNodeTag: string | null } {
  load()
  return {
    activeProfileId: data.activeProfileId,
    activeNodeTag: data.activeNodeTag
  }
}

export function setActiveNodeTag(tag: string | null): void {
  load()
  data.activeNodeTag = tag
  save()
}

export function loadProfileNodes(profileId: string): SingBoxOutbound[] {
  try {
    const configFile = join(CONFIGS_DIR, `${profileId}.json`)
    const stamp = getFileStamp(configFile)
    if (!stamp) {
      profileNodesCache.delete(profileId)
      return []
    }
    const cached = profileNodesCache.get(profileId)
    if (cached && cached.stamp === stamp) {
      return cached.nodes
    }
    const json = readFileSync(configFile, 'utf-8')
    const parsed = JSON.parse(json) as SingBoxOutbound[]
    if (profileNodesCache.size >= 32) profileNodesCache.clear()
    profileNodesCache.set(profileId, { stamp, nodes: parsed })
    return parsed
  } catch {
    return []
  }
}

export function saveProfileNodes(profileId: string, nodes: SingBoxOutbound[]): SingBoxOutbound[] {
  const deduped = dedupeNodeTags(nodes)
  try {
    mkdirSync(CONFIGS_DIR, { recursive: true })
    const configFile = join(CONFIGS_DIR, `${profileId}.json`)
    writeFileSync(configFile, JSON.stringify(deduped, null, 2))
    const stamp = getFileStamp(configFile)
    if (stamp) {
      profileNodesCache.set(profileId, { stamp, nodes: deduped })
    } else {
      profileNodesCache.delete(profileId)
    }
    if (latencySession?.dependencies.has(profileId)) stopTempSingbox()
  } catch (error) {
    log.error(`Failed to save nodes for profile ${profileId}:`, error)
  }
  return deduped
}

async function fetchSubscription(url: string): Promise<SingBoxOutbound[]> {
  const response = await axios.get(url, {
    timeout: 30000,
    headers: {
      'User-Agent': 'KunBox/0.0.24 clash.meta sing-box'
    }
  })
  return parseSubscriptionContent(response.data)
}

async function updateProfileFromUrl(profile: Profile): Promise<SingBoxOutbound[]> {
  const rawNodes = await fetchSubscription(profile.url)
  const resolvedNodes = profile.dnsPreResolve ? await preResolveNodesDns(rawNodes) : rawNodes
  const existingNodes = loadProfileNodes(profile.id)
  const mergedNodes = mergePreservedNodeSettings(existingNodes, resolvedNodes)
  const savedNodes = saveProfileNodes(profile.id, mergedNodes)
  // 网络拉取完成后重新加载最新 profiles.json，避免覆盖并发期间用户切换的激活节点或订阅
  load()
  const latestProfile = data.profiles.find(p => p.id === profile.id)
  const now = Date.now()
  if (latestProfile) {
    latestProfile.nodeCount = savedNodes.length
    latestProfile.lastUpdate = now
  }
  profile.nodeCount = savedNodes.length
  profile.lastUpdate = now
  if (data.activeProfileId === profile.id && data.activeNodeTag && !savedNodes.some(n => n.tag === data.activeNodeTag)) {
    data.activeNodeTag = savedNodes[0]?.tag || null
  }
  save()
  return savedNodes
}

export function hasActiveLatencySession(): boolean {
  return Boolean(latencySession && latencySession.active > 0)
}

export function stopTempSingbox(): void {
  const session = latencySession
  latencySession = null
  if (!session) return
  clearTimeout(session.idleTimer)
  session.process?.kill()
}

function pingClashApi(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.request({
      host: '127.0.0.1',
      port,
      path: '/version',
      method: 'GET',
      timeout: 500
    }, (res) => {
      res.resume()
      resolve((res.statusCode ?? 0) >= 200 && (res.statusCode ?? 0) < 500)
    })
    req.on('error', () => resolve(false))
    req.on('timeout', () => {
      req.destroy()
      resolve(false)
    })
    req.end()
  })
}

async function startLatencyKernel(session: LatencySession, nodes: SingBoxOutbound[]): Promise<number> {
  const execPath = await getKernelManager().resolveKernelPath()
  const excluded = [CLASH_API_PORT, getServiceInstance()?.getApiPort() || CLASH_API_PORT]
  const apiPort = await findAvailablePort('127.0.0.1', excluded)
  const proxyPort = await findAvailablePort('127.0.0.1', [...excluded, apiPort])
  if (latencySession !== session) throw new Error('测速已取消')

  const config = generateLatencyTestConfig(nodes, apiPort, proxyPort)
  const proc = spawn(execPath, ['run', '-c', 'stdin'], {
    cwd: DATA_DIR,
    windowsHide: true,
    stdio: ['pipe', 'ignore', 'pipe'],
    env: {
      ...process.env,
      GOGC: process.env.GOGC || '25',
      GOMEMLIMIT: process.env.GOMEMLIMIT || '64MiB'
    }
  })
  session.process = proc
  let failed = false
  const onExit = () => {
    clearTimeout(session.idleTimer)
    failed = true
    if (latencySession === session) latencySession = null
  }
  proc.once('exit', onExit)
  proc.once('error', onExit)
  proc.stderr.resume()
  proc.stdin.on('error', () => proc.kill())
  proc.stdin.end(JSON.stringify(config))

  const deadline = Date.now() + 5000
  while (!failed && latencySession === session && Date.now() < deadline) {
    if (await pingClashApi(apiPort)) return proxyPort
    await new Promise((resolve) => setTimeout(resolve, 40))
  }
  throw new Error(failed ? '临时测速内核启动失败' : '临时测速内核启动超时或已取消')
}

/** 一个订阅快照只启动一次测速内核；保存、切换、取消时立即作废，旧请求不能操作新进程。 */
function acquireLatencySession() {
  load()
  const profileId = data.activeProfileId
  if (!profileId) throw new Error('没有活动配置')
  if (!latencySession || latencySession.profileId !== profileId) {
    stopTempSingbox()
    const nodes = loadProfileNodes(profileId)
    const tags = new Set(nodes.flatMap(node => node.tag ? [node.tag] : []))
    if (!tags.size) throw new Error('没有可测速节点')
    const dependencies = new Set([profileId])
    for (const { detour } of nodes) {
      if (detour?.includes('::')) dependencies.add(detour.split('::')[0])
    }
    const session: LatencySession = { profileId, dependencies, tags, active: 0, ready: Promise.resolve(0) }
    latencySession = session
    session.ready = startLatencyKernel(session, nodes).catch(error => {
      if (latencySession === session) stopTempSingbox()
      throw error
    })
  }
  const session = latencySession
  clearTimeout(session.idleTimer)
  session.active++
  return session
}

async function withLatencySession<T>(
  run: (session: LatencySession, measure: (tag: string) => Promise<NodeLatencyResult>) => Promise<T>
): Promise<T> {
  const settings = settingsStore.get('settings')
  const target = URL.parse(settings.latencyTestUrl) ?? new URL(DEFAULT_SETTINGS.latencyTestUrl)
  const timeout = settings.latencyTestTimeout || DEFAULT_SETTINGS.latencyTestTimeout
  const session = acquireLatencySession()
  try {
    const port = await session.ready
    return await run(session, async tag => {
      if (session !== latencySession) return { status: 'cancelled' }
      if (!session.tags.has(tag)) return { status: 'local_test_failed' }
      const result = await measureWarmupRtt(port, tag, target, timeout)
      return session === latencySession ? result : { status: 'cancelled' }
    })
  } finally {
    if (--session.active === 0 && session === latencySession) {
      session.idleTimer = setTimeout(() => {
        if (latencySession === session && !session.active) stopTempSingbox()
      }, 15000)
    }
  }
}

export function initProfileHandlers(): void {
  load()

  ipcMain.handle(IPC_CHANNELS.PROFILE_LIST, () => {
    load()
    return data.profiles
  })

  ipcMain.handle('profile:get-active', () => {
    load()
    return data.activeProfileId
  })

  ipcMain.handle('profile:set-active', (_, id: string) => {
    load()
    data.activeProfileId = id
    stopTempSingbox()
    const nodes = loadProfileNodes(id)
    if (!data.activeNodeTag || !nodes.some(n => n.tag === data.activeNodeTag)) {
      data.activeNodeTag = nodes[0]?.tag || null
    }
    save()
  })

  ipcMain.handle('profile:add', async (_, url: string, name?: string, settings?: any) => {
    const id = randomUUID()
    const rawNodes = await fetchSubscription(url)
    const nodes = settings?.dnsPreResolve ? await preResolveNodesDns(rawNodes) : rawNodes
    const savedNodes = saveProfileNodes(id, nodes)
    load()
    const profile: Profile = {
      id,
      name: name || `订阅 ${data.profiles.length + 1}`,
      url,
      lastUpdate: Date.now(),
      nodeCount: savedNodes.length,
      enabled: true,
      autoUpdateInterval: settings?.autoUpdateInterval || 0,
      dnsPreResolve: !!settings?.dnsPreResolve,
      dnsServer: settings?.dnsServer || null
    }

    data.profiles.push(profile)
    if (!data.activeProfileId) {
      data.activeProfileId = id
      if (savedNodes.length > 0) data.activeNodeTag = savedNodes[0].tag || null
    }
    save()
    return profile
  })

  ipcMain.handle('profile:import-content', async (_, name: string, content: string, settings?: any) => {
    const id = randomUUID()
    const rawNodes = parseSubscriptionContent(content)
    const nodes = settings?.dnsPreResolve ? await preResolveNodesDns(rawNodes) : rawNodes
    const savedNodes = saveProfileNodes(id, nodes)
    load()
    const profile: Profile = {
      id,
      name: name || `导入 ${data.profiles.length + 1}`,
      url: '',
      lastUpdate: Date.now(),
      nodeCount: savedNodes.length,
      enabled: true,
      autoUpdateInterval: 0,
      dnsPreResolve: !!settings?.dnsPreResolve,
      dnsServer: settings?.dnsServer || null
    }

    data.profiles.push(profile)
    if (!data.activeProfileId) {
      data.activeProfileId = id
      if (savedNodes.length > 0) data.activeNodeTag = savedNodes[0].tag || null
    }
    save()
    return profile
  })

  ipcMain.handle('profile:create-custom', async (_, name: string, selections: CustomProfileNodeSelection[], newNodeLinks: string[] = []) => {
    load()
    const id = randomUUID()
    const combinedNodes: SingBoxOutbound[] = []

    for (const sel of selections) {
      const nodes = loadProfileNodes(sel.sourceProfileId)
      const found = nodes.find(n => n.tag === sel.tag)
      if (found) {
        combinedNodes.push({ ...found })
      }
    }

    for (const link of newNodeLinks) {
      const parsed = parseShareLink(link)
      if (parsed) combinedNodes.push(parsed)
    }

    const profile: Profile = {
      id,
      name: name || `自定义订阅 ${data.profiles.length + 1}`,
      url: '',
      lastUpdate: Date.now(),
      nodeCount: combinedNodes.length,
      enabled: true,
      autoUpdateInterval: 0,
      dnsPreResolve: false,
      dnsServer: null
    }

    saveProfileNodes(id, combinedNodes)
    data.profiles.push(profile)
    save()
    return profile
  })

  ipcMain.handle('profile:update', async (_, id: string) => {
    load()
    const profile = data.profiles.find(p => p.id === id)
    if (!profile) throw new Error('Profile not found')
    if (profile.url) {
      await updateProfileFromUrl(profile)
    }
    return profile
  })

  ipcMain.handle('profile:delete', (_, id: string) => {
    load()
    data.profiles = data.profiles.filter(p => p.id !== id)
    if (data.activeProfileId === id) {
      data.activeProfileId = data.profiles[0]?.id || null
      data.activeNodeTag = null
    }
    save()
    if (latencySession?.dependencies.has(id)) stopTempSingbox()
    profileNodesCache.delete(id)
    try {
      const configFile = join(CONFIGS_DIR, `${id}.json`)
      if (existsSync(configFile)) unlinkSync(configFile)
    } catch {
      // 忽略孤立文件删除失败
    }
  })

  ipcMain.handle('profile:edit', (_, id: string, updates: any) => {
    load()
    const profile = data.profiles.find(p => p.id === id)
    if (!profile) throw new Error('Profile not found')
    Object.assign(profile, updates)
    save()
    return profile
  })

  ipcMain.handle('profile:set-enabled', (_, id: string, enabled: boolean) => {
    load()
    const profile = data.profiles.find(p => p.id === id)
    if (profile) {
      profile.enabled = enabled
      save()
    }
  })

  ipcMain.handle('profile:affects-running-core', (_, id: string) => {
    if (!getServiceInstance()?.isRunning()) return false
    load()
    if (data.activeProfileId === id) return true

    // 检查当前激活订阅的节点是否通过 detour 引用了该订阅
    if (data.activeProfileId) {
      const activeNodes = loadProfileNodes(data.activeProfileId)
      if (activeNodes.some((n) => typeof n.detour === 'string' && n.detour.startsWith(`${id}::`))) {
        return true
      }
    }

    // 检查已启用的规则集是否引用了该订阅或其节点
    const ruleSets = loadRuleSetsFromFile()
    if (ruleSets.some((rs) => rs.enabled && (
      (rs.outboundMode === 'profile' && rs.outboundValue === id) ||
      (rs.outboundMode === 'node' && rs.outboundValue?.startsWith(`${id}::`))
    ))) {
      return true
    }

    // 检查已启用的自定义域名规则是否引用了该订阅或其节点
    try {
      const customRulesPath = join(DATA_DIR, 'custom_rules.json')
      if (existsSync(customRulesPath)) {
        const parsed = JSON.parse(readFileSync(customRulesPath, 'utf-8'))
        const domainRules = Array.isArray(parsed.domainRules) ? parsed.domainRules : []
        if (domainRules.some((r: any) => r.enabled && (
          (r.outboundMode === 'profile' && r.outboundValue === id) ||
          (r.outboundMode === 'node' && typeof r.outboundValue === 'string' && r.outboundValue.startsWith(`${id}::`))
        ))) {
          return true
        }
      }
    } catch {
      // ignore
    }

    return false
  })

  // Nodes
  ipcMain.handle(IPC_CHANNELS.NODE_LIST, () => {
    load()
    if (!data.activeProfileId) return []
    return loadProfileNodes(data.activeProfileId)
  })

  ipcMain.handle('node:get-active', () => {
    load()
    return data.activeNodeTag
  })

  ipcMain.handle('node:set-active', (_, tag: string) => {
    load()
    data.activeNodeTag = tag
    save()
  })

  ipcMain.handle('node:add', (_, link: string, target?: any) => {
    load()
    const node = parseShareLink(link)
    if (!node) throw new Error('Invalid node link')

    let profileId = data.activeProfileId
    if (target?.type === 'existing' && target.profileId) {
      profileId = target.profileId
    } else if (target?.type === 'new' && target.profileName) {
      const newProf: Profile = {
        id: randomUUID(),
        name: target.profileName,
        url: '',
        nodeCount: 0,
        enabled: true,
        autoUpdateInterval: 0,
        dnsPreResolve: false,
        dnsServer: null
      }
      data.profiles.push(newProf)
      profileId = newProf.id
    }

    if (!profileId) {
      const defaultProf: Profile = {
        id: randomUUID(),
        name: '手动添加',
        url: '',
        nodeCount: 0,
        enabled: true,
        autoUpdateInterval: 0,
        dnsPreResolve: false,
        dnsServer: null
      }
      data.profiles.push(defaultProf)
      profileId = defaultProf.id
      data.activeProfileId = profileId
    }

    const nodes = [...loadProfileNodes(profileId)]
    const manualNode: SingBoxOutbound = { ...node, x_kunbox_manual: true }
    nodes.push(manualNode)
    const savedNodes = saveProfileNodes(profileId, nodes)

    const prof = data.profiles.find(p => p.id === profileId)
    if (prof) prof.nodeCount = savedNodes.length
    save()
    return savedNodes.at(-1) ?? manualNode
  })

  ipcMain.handle('node:delete', (_, tag: string) => {
    load()
    if (!data.activeProfileId) return
    let nodes = loadProfileNodes(data.activeProfileId)
    nodes = nodes.filter(n => n.tag !== tag)
    saveProfileNodes(data.activeProfileId, nodes)
    const prof = data.profiles.find(p => p.id === data.activeProfileId)
    if (prof) prof.nodeCount = nodes.length
    if (data.activeNodeTag === tag) {
      data.activeNodeTag = nodes[0]?.tag || null
    }
    save()
  })

  ipcMain.handle('node:update', (_, profileId: string, originalTag: string, updatedNode: SingBoxOutbound) => {
    load()
    const nodes = [...loadProfileNodes(profileId)]
    const index = nodes.findIndex(n => n.tag === originalTag)
    if (index !== -1) {
      nodes[index] = updatedNode
      const savedNodes = saveProfileNodes(profileId, nodes)
      const persistedNode = savedNodes[index] ?? updatedNode
      if (data.activeProfileId === profileId && data.activeNodeTag === originalTag) {
        data.activeNodeTag = persistedNode.tag || originalTag
        save()
      }
      return persistedNode
    }
    return updatedNode
  })

  ipcMain.handle('node:list-all', (_, includeDisabled = false): NodeWithProfile[] => {
    load()
    const result: NodeWithProfile[] = []
    for (const p of data.profiles) {
      if (!includeDisabled && !p.enabled) continue
      const nodes = loadProfileNodes(p.id)
      for (const n of nodes) {
        result.push({
          ...n,
          sourceProfileId: p.id,
          sourceProfileName: p.name
        })
      }
    }
    return result
  })

  ipcMain.handle('node:cancel-latency-tests', () => stopTempSingbox())

  ipcMain.handle(IPC_CHANNELS.NODE_TEST_LATENCY, async (_, tag: string, profileId?: string): Promise<NodeLatencyResult> => {
    try {
      return await withLatencySession<NodeLatencyResult>(async (session, measure) => {
        if (profileId && session.profileId !== profileId) return { status: 'cancelled' }
        return measure(tag)
      })
    } catch (error) {
      log.warn('Node latency test failed:', error)
      return { status: 'local_test_failed', latencyMs: null }
    }
  })

  ipcMain.handle(IPC_CHANNELS.NODE_TEST_ALL, (event, runId?: number, profileId?: string) =>
    withLatencySession(async (session, measure) => {
      if (profileId && session.profileId !== profileId) return {}
      return runLatencyBatch(
        [...session.tags], measure,
        () => latencySession !== session || event.sender.isDestroyed(),
        updates => {
          if (runId !== undefined) event.sender.send('node:latency-progress', { runId, updates })
        }
      )
    })
  )

  // 启动订阅定时自动更新检查（每分钟检查一次到达 autoUpdateInterval 的订阅）
  if (!autoUpdateTimer) {
    autoUpdateTimer = setInterval(async () => {
      load()
      const now = Date.now()
      for (const profile of data.profiles) {
        if (!profile.enabled || !profile.url || !profile.autoUpdateInterval || profile.autoUpdateInterval < 15) {
          continue
        }
        const elapsedMinutes = (now - (profile.lastUpdate || 0)) / 60000
        if (elapsedMinutes >= profile.autoUpdateInterval) {
          try {
            const nodes = await updateProfileFromUrl(profile)
            log.info(`[AutoUpdate] Updated profile "${profile.name}" (${nodes.length} nodes)`)
          } catch (error) {
            log.warn(`[AutoUpdate] Failed to update profile "${profile.name}":`, error)
          }
        }
      }
    }, 60_000)
  }

  ipcMain.handle('node:export', (_, tag: string, rawNode?: SingBoxOutbound) => {
    let target = rawNode
    if (!target) {
      load()
      if (!data.activeProfileId) throw new Error('当前没有活动配置')
      const nodes = loadProfileNodes(data.activeProfileId)
      target = nodes.find(n => n.tag === tag)
    }
    if (!target) throw new Error('未找到要导出的节点')
    return serializeShareLink(target)
  })
}
