import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'
import type { SingBoxOutbound, NodeWithProfile, NodeLatencyResult, NodeLatencyStatus, HealthStatus } from '@shared/types'

// 批量测速期间每 80ms 会更新一次状态，对 localStorage 写入做 400ms 防抖并在页面卸载前即时刷盘，避免同步写盘阻塞主线程
function createDebouncedLocalStorage(delayMs = 400): StateStorage {
  const pending = new Map<string, string>()
  let timer: ReturnType<typeof setTimeout> | null = null

  const flush = () => {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
    const storage = globalThis.localStorage
    if (!storage || pending.size === 0) return
    for (const [key, value] of pending) {
      try {
        storage.setItem(key, value)
      } catch {
        // 忽略存储配额异常
      }
    }
    pending.clear()
  }

  if (typeof globalThis.addEventListener === 'function') {
    globalThis.addEventListener('pagehide', flush)
    globalThis.addEventListener('beforeunload', flush)
  }

  return {
    getItem: (name) => pending.get(name) ?? globalThis.localStorage?.getItem(name) ?? null,
    setItem: (name, value) => {
      pending.set(name, value)
      if (timer !== null) clearTimeout(timer)
      timer = setTimeout(flush, delayMs)
    },
    removeItem: (name) => {
      pending.delete(name)
      globalThis.localStorage?.removeItem(name)
    },
  }
}

interface NodeItem extends SingBoxOutbound {
  latencyMs?: number | null
  latencyStatus?: NodeLatencyStatus
  healthStatus?: HealthStatus
  isTimeout?: boolean
  isTesting?: boolean
}

interface AllNodeItem extends NodeWithProfile {
  latencyMs?: number | null
  latencyStatus?: NodeLatencyStatus
  healthStatus?: HealthStatus
  isTimeout?: boolean
}

export type FilterMode = 'none' | 'include' | 'exclude'

export interface NodeFilter {
  filterMode: FilterMode
  includeKeywords: string[]
  excludeKeywords: string[]
}

// Persisted latency data
interface LatencyCache {
  [tag: string]: {
    latencyMs: number | null
    latencyStatus?: NodeLatencyStatus
    isTimeout: boolean
  }
}

const MIN_VALID_CACHED_LATENCY_MS = 10

export function shouldCommitLatencyResult(requestGeneration: number, currentGeneration: number) {
  return requestGeneration === currentGeneration
}

function normalizeLatencyResult(result: NodeLatencyResult) {
  const latencyStatus = result.status
  return {
    latencyMs: result.latencyMs ?? null,
    latencyStatus,
    isTimeout: latencyStatus === 'timeout',
  }
}

function localFailureLatencyResult(): ReturnType<typeof normalizeLatencyResult> {
  return normalizeLatencyResult({
    status: 'local_test_failed',
    latencyMs: null,
  })
}

function isUsableCachedLatency(
  entry: LatencyCache[string] | null | undefined,
): entry is LatencyCache[string] {
  if (!entry) return false
  if (
    entry.latencyStatus === 'success' &&
    (!entry.latencyMs || entry.latencyMs < MIN_VALID_CACHED_LATENCY_MS)
  ) {
    return false
  }
  return true
}

let loadedProfileId: string | null = null
let nodeListVersion = 0
let testAllRunId = 0
let latencyCancelGeneration = 0
let activeNodeVersion = 0

interface NodesState {
  nodes: NodeItem[]
  allNodes: AllNodeItem[]
  activeNodeTag: string | null
  searchText: string
  sortMode: 'default' | 'latency' | 'name' | 'region'
  nodeFilter: NodeFilter
  isTesting: boolean
  testProgress: number
  testTotal: number
  latencyCache: LatencyCache
  nodeSelections: Record<string, string>
  nodeHealth: Record<string, HealthStatus>

  setNodes: (nodes: SingBoxOutbound[]) => Promise<void>
  setActiveNode: (tag: string | null) => void
  setNodeHealth: (tag: string, status: HealthStatus) => void
  setSearchText: (text: string) => void
  setSortMode: (mode: NodesState['sortMode']) => void
  setNodeFilter: (filter: NodeFilter) => void
  clearNodeFilter: () => void
  selectNode: (tag: string) => Promise<boolean>
  testAllLatency: () => Promise<void>
  cancelTestAllLatency: () => void
  testNodeLatency: (tag: string) => Promise<void>
  loadNodes: () => Promise<void>
  loadAllNodes: () => Promise<void>
  saveNodeSelection: (profileId: string, nodeTag: string) => void
  restoreNodeSelection: (profileId: string) => string | null
}

function restoreNodeLatency(nodes: SingBoxOutbound[], profileId: string | null, state: NodesState): NodeItem[] {
  const changed = loadedProfileId !== profileId
  const testing = new Set(state.nodes.filter(n => n.isTesting).map(n => n.tag))
  if (changed && (state.isTesting || testing.size)) state.cancelTestAllLatency()
  loadedProfileId = profileId
  return nodes.map(node => {
    const tag = node.tag
    const cached = profileId && tag ? state.latencyCache[profileId + '::' + tag] : null
    return {
      ...node,
      ...(isUsableCachedLatency(cached) && {
        latencyMs: cached.latencyMs, latencyStatus: cached.latencyStatus, isTimeout: cached.isTimeout
      }),
      healthStatus: tag ? state.nodeHealth[tag] : undefined,
      isTesting: !changed && testing.has(tag)
    }
  })
}

export const useNodesStore = create<NodesState>()(
  persist(
    (set, get) => ({
      nodes: [],
      allNodes: [],
      activeNodeTag: null,
      searchText: '',
      sortMode: 'default',
      nodeFilter: {
        filterMode: 'none',
        includeKeywords: [],
        excludeKeywords: []
      },
      isTesting: false,
      testProgress: 0,
      testTotal: 0,
      latencyCache: {},
      nodeSelections: {},
      nodeHealth: {},

      setNodes: async (nodes: SingBoxOutbound[]) => {
        const version = ++nodeListVersion
        const profileId = await window.api.profile.getActive()
        if (version === nodeListVersion) set({ nodes: restoreNodeLatency(nodes, profileId, get()) })
      },
      setActiveNode: (tag: string | null) => {
        activeNodeVersion += 1
        set({ activeNodeTag: tag })
      },
      setNodeHealth: (tag: string, status: HealthStatus) => {
        set((state: NodesState) => {
          if (state.nodeHealth[tag] === status) return state
          return {
            nodeHealth: {
              ...state.nodeHealth,
              [tag]: status
            },
            nodes: state.nodes.some((node) => node.tag === tag)
              ? state.nodes.map((node) => node.tag === tag ? { ...node, healthStatus: status } : node)
              : state.nodes,
            allNodes: state.allNodes.some((node) => node.tag === tag)
              ? state.allNodes.map((node) => node.tag === tag ? { ...node, healthStatus: status } : node)
              : state.allNodes
          }
        })
      },
      setSearchText: (text: string) => set({ searchText: text }),
      setSortMode: (mode: NodesState['sortMode']) => set({ sortMode: mode }),
      setNodeFilter: (filter: NodeFilter) => set({ nodeFilter: filter }),
      clearNodeFilter: () => set({ 
        nodeFilter: { filterMode: 'none', includeKeywords: [], excludeKeywords: [] } 
      }),

      selectNode: async (tag: string) => {
        const version = ++activeNodeVersion
        const result = await window.api.singbox.switchNode(tag)
        if (version !== activeNodeVersion || result.superseded) {
          return false
        }
        if (!result.success) {
          return false
        }

        // 主进程 switchNode 已串行落盘 activeNodeTag，避免双 IPC 乱序覆写
        set({ activeNodeTag: tag })
        return true
      },

      saveNodeSelection: (profileId: string, nodeTag: string) => {
        set((state: NodesState) => ({
          nodeSelections: {
            ...state.nodeSelections,
            [profileId]: nodeTag
          }
        }))
      },

      restoreNodeSelection: (profileId: string) => {
        return get().nodeSelections[profileId] || null
      },

      testAllLatency: async () => {
        const { nodes, isTesting } = get()
        const tags = new Set(nodes.flatMap(n => n.tag ? [n.tag] : []))
        if (isTesting || !tags.size) return
        const runId = ++testAllRunId
        latencyCancelGeneration++
        set({
          isTesting: true, testProgress: 0, testTotal: tags.size,
          nodes: nodes.map(n => n.tag ? { ...n, isTesting: true } : n)
        })
        const profileId = loadedProfileId
        try {
          if (!profileId || profileId !== await window.api.profile.getActive() || runId !== testAllRunId) return
          await window.api.node.testAll(runId, profileId, updates => {
            if (runId !== testAllRunId) return
            const changes = new Map<string, LatencyCache[string]>()
            const batchCache: LatencyCache = {}
            for (const result of updates) {
              if (result.status === 'cancelled' || !tags.delete(result.tag)) continue
              const normalized = normalizeLatencyResult(result)
              batchCache[profileId + '::' + result.tag] = normalized
              changes.set(result.tag, normalized)
            }
            if (!changes.size) return
            set(state => ({
              testProgress: state.testTotal - tags.size,
              latencyCache: { ...state.latencyCache, ...batchCache },
              nodes: state.nodes.map(node => {
                const change = node.tag && changes.get(node.tag)
                return change ? { ...node, ...change, isTesting: false } : node
              })
            }))
          })
        } catch {
          if (runId !== testAllRunId || !profileId) return
          const failure = localFailureLatencyResult()
          const failed = Object.fromEntries([...tags].map(tag => [`${profileId}::${tag}`, failure]))
          set(state => ({
            nodes: state.nodes.map(n => n.isTesting ? { ...n, ...failure, isTesting: false } : n),
            latencyCache: { ...state.latencyCache, ...failed }
          }))
        } finally {
          if (runId === testAllRunId) {
            set(state => ({
              isTesting: false, testProgress: 0,
              nodes: state.nodes.map(n => n.isTesting ? { ...n, isTesting: false } : n)
            }))
          }
        }
      },

      cancelTestAllLatency: () => {
        latencyCancelGeneration++
        testAllRunId++
        void window.api.node.cancelLatencyTests().catch(() => {})
        set(state => ({
          isTesting: false, testProgress: 0,
          nodes: state.nodes.map(n => n.isTesting ? { ...n, isTesting: false } : n)
        }))
      },

      testNodeLatency: async (tag) => {
        const requestGeneration = latencyCancelGeneration
        if (get().isTesting || get().nodes.find(n => n.tag === tag)?.isTesting) return
        const activeProfileId = await window.api.profile.getActive()
        if (!activeProfileId || requestGeneration !== latencyCancelGeneration ||
          (loadedProfileId && loadedProfileId !== activeProfileId) || get().nodes.find(n => n.tag === tag)?.isTesting) return

        set((state) => ({
          nodes: state.nodes.map(n => n.tag === tag ? { ...n, isTesting: true } : n)
        }))

        const cacheKey = `${activeProfileId}::${tag}`

        try {
          const result = await window.api.node.testLatency(tag, activeProfileId)
          if (!shouldCommitLatencyResult(requestGeneration, latencyCancelGeneration)) return
          if (result.status === 'cancelled') {
            set((state: NodesState) => ({
              nodes: state.nodes.map(n => n.tag === tag ? { ...n, isTesting: false } : n)
            }))
            return
          }
          const normalized = normalizeLatencyResult(result)
          
          set((state: NodesState) => ({
            nodes: state.nodes.map(n => n.tag === tag
              ? { ...n, ...normalized, isTesting: false }
              : n
            ),
            latencyCache: {
              ...state.latencyCache,
              [cacheKey]: normalized
            }
          }))
        } catch {
          if (!shouldCommitLatencyResult(requestGeneration, latencyCancelGeneration)) return
          const fallback = localFailureLatencyResult()
          set((state: NodesState) => ({
            nodes: state.nodes.map(n => n.tag === tag 
              ? { ...n, isTesting: false, ...fallback } 
              : n
            ),
            latencyCache: {
              ...state.latencyCache,
              [cacheKey]: fallback
            }
          }))
        }
      },

      loadNodes: async () => {
        const version = ++nodeListVersion
        const requestVersion = activeNodeVersion
        const [nodes, activeProfileId, backendActiveNodeTag] = await Promise.all([
          window.api.node.list(), window.api.profile.getActive(), window.api.node.getActive()
        ])
        if (version !== nodeListVersion) return
        set({ nodes: restoreNodeLatency(nodes, activeProfileId, get()) })
        if (requestVersion !== activeNodeVersion) return
        const { activeNodeTag } = get()
        const nodeTags = new Set(nodes.map((node) => node.tag).filter(Boolean))
        const validBackendTag = backendActiveNodeTag && nodeTags.has(backendActiveNodeTag)
          ? backendActiveNodeTag
          : null
        const validLocalTag = activeNodeTag && nodeTags.has(activeNodeTag)
          ? activeNodeTag
          : null
        const nextActiveTag = validBackendTag || validLocalTag || nodes[0]?.tag || null

        if (nextActiveTag && nextActiveTag !== backendActiveNodeTag) {
          await window.api.node.setActive(nextActiveTag)
          if (version !== nodeListVersion || requestVersion !== activeNodeVersion) return
        }
        set({ activeNodeTag: nextActiveTag })
      },

      loadAllNodes: async () => {
        const allNodes = await window.api.node.listAll()
        const { latencyCache, nodeHealth } = get()
        
        const nodesWithLatency = allNodes.map((n: NodeWithProfile) => {
          const cacheKey = n.sourceProfileId && n.tag ? `${n.sourceProfileId}::${n.tag}` : null
          const cached = cacheKey ? latencyCache[cacheKey] : null
          const healthStatus = n.tag ? nodeHealth[n.tag] : undefined
          if (isUsableCachedLatency(cached)) {
            return {
              ...n,
              latencyMs: cached.latencyMs,
              latencyStatus: cached.latencyStatus,
              healthStatus,
              isTimeout: cached.isTimeout,
            }
          }
          return { ...n, healthStatus }
        })
        
        set({ allNodes: nodesWithLatency })
      }
    }),
    {
      name: 'kunbox-nodes-store',
      storage: createJSONStorage(() => createDebouncedLocalStorage(400)),
      partialize: (state) => ({
        latencyCache: state.latencyCache,
        activeNodeTag: state.activeNodeTag,
        nodeSelections: state.nodeSelections
      })
    }
  )
)
