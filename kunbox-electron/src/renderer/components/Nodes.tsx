import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Search, RefreshCw, Check, Loader2, Zap, MoreVertical, Edit3, Share2, Trash2, Filter, Plus, X } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { useNodesStore } from '../stores/nodesStore'
import { cn } from '../lib/utils'
import { ConfirmModal } from './ui/ConfirmModal'
import { NodeDetailModal } from './ui/NodeDetailModal'
import { NodeFilterModal } from './ui/NodeFilterModal'
import { AddNodeModal } from './ui/AddNodeModal'
import { useToast } from './ui/Toast'
import { RestartNotice } from './RestartNotice'
import type { NodeLatencyStatus, SingBoxOutbound } from '@shared/types'
import { useProfiles } from '../lib/useProfiles'

interface NodeItem extends SingBoxOutbound {
  latencyMs?: number | null
  latencyStatus?: NodeLatencyStatus
  isTimeout?: boolean
  isTesting?: boolean
}

const SORT_OPTIONS = [
  { id: 'default', label: '默认' },
  { id: 'region', label: '地区' },
  { id: 'latency', label: '延迟' },
  { id: 'name', label: '名称' }
] as const

const PROTOCOL_DISPLAY_MAP: Record<string, string> = {
  shadowsocks: 'SS',
  vmess: 'VMess',
  vless: 'VLESS',
  trojan: 'Trojan',
  hysteria: 'Hysteria',
  hysteria2: 'Hy2',
  tuic: 'TUIC',
  http: 'HTTP',
  socks: 'SOCKS5'
}

const GRID_COLUMNS = 4
const VIRTUALIZE_THRESHOLD = 48
const DEFAULT_CARD_ROW_HEIGHT = 173
const GRID_ROW_GAP = 20
const VIRTUAL_OVERSCAN_ROWS = 2

function getProtocolDisplay(type?: string): string {
  return PROTOCOL_DISPLAY_MAP[type?.toLowerCase() || ''] || type?.toUpperCase() || 'Unknown'
}

function getLatencyColor(latency?: number | null, status?: NodeLatencyStatus, isTimeout?: boolean): string {
  const effectiveStatus = status ?? (isTimeout ? 'timeout' : undefined)
  if (effectiveStatus === 'timeout') return 'text-red-400'
  if (effectiveStatus === 'controller_unavailable') return 'text-orange-400'
  if (effectiveStatus === 'proxy_failed') return 'text-red-400'
  if (effectiveStatus === 'local_test_failed') return 'text-purple-400'
  if (!latency || latency < 0) return 'text-text-muted'
  if (latency < 500) return 'text-green-400'
  if (latency < 1500) return 'text-yellow-400'
  return 'text-red-400'
}

function getLatencyDisplay(node: NodeItem): string {
  const effectiveStatus = node.latencyStatus ?? (node.isTimeout ? 'timeout' : undefined)
  if (effectiveStatus === 'timeout') return '超时'
  if (effectiveStatus === 'controller_unavailable') return '控制器异常'
  if (effectiveStatus === 'proxy_failed') return '节点失败'
  if (effectiveStatus === 'local_test_failed') return '本地失败'
  if (node.latencyMs && node.latencyMs > 0) return `${node.latencyMs}ms`
  return '延迟'
}

interface NodeCardProps {
  node: NodeItem
  isActive: boolean
  isMenuOpen: boolean
  onSelect: (tag: string) => void
  onTestLatency: (tag: string) => void
  onToggleMenu: (tag: string | null) => void
  onEdit: (node: NodeItem) => void
  onExport: (node: NodeItem) => void
  onDelete: (node: NodeItem) => void
}

// 单张节点卡片独立 memo，仅在自身节点/激活/菜单状态变化时重绘，避免批量测速期间整表重渲染
const NodeCard = memo(function NodeCard({
  node,
  isActive,
  isMenuOpen,
  onSelect,
  onTestLatency,
  onToggleMenu,
  onEdit,
  onExport,
  onDelete
}: NodeCardProps) {
  const protocolLabel = getProtocolDisplay(node.type)
  return (
    <div
      onClick={() => node.tag && onSelect(node.tag)}
      className={cn(
        'group/card node-card p-5 cursor-pointer relative active:scale-[0.99]',
        isActive && 'border-[var(--accent-primary)]/50 bg-[var(--accent-muted)]',
        isMenuOpen ? 'z-50' : 'z-0'
      )}
    >
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 relative">
            {isActive && (
              <div className="absolute inset-0 rounded-full bg-[var(--accent-primary)] flex items-center justify-center">
                <Check className="w-3 h-3 text-white" />
              </div>
            )}
          </div>
          <span className="px-2.5 py-1 bg-[var(--bg-elevated)] rounded-lg text-xs font-bold text-[var(--text-primary)]">
            {protocolLabel}
          </span>
        </div>
        {node.isTesting ? (
          <Loader2 className="w-4 h-4 text-[var(--accent-primary)] animate-spin" />
        ) : (
          <button
            onClick={(e) => {
              e.stopPropagation()
              if (node.tag) onTestLatency(node.tag)
            }}
            className={cn(
              'text-xs font-bold font-mono flex items-center gap-1 px-2 py-1 rounded-lg transition-all duration-150',
              'hover:bg-[var(--bg-elevated)] active:scale-95',
              getLatencyColor(node.latencyMs, node.latencyStatus, node.isTimeout)
            )}
          >
            <Zap className="w-3 h-3" />
            {getLatencyDisplay(node)}
          </button>
        )}
      </div>

      <p className="text-sm font-semibold text-[var(--text-primary)] truncate mb-3 transition-colors duration-150 group-hover/card:text-[var(--accent-primary)]" title={node.tag}>
        {node.tag}
      </p>

      <div className="flex items-center justify-between pt-3 border-t border-[var(--border-secondary)]">
        <div className="flex items-center gap-2">
          <span className="px-1.5 py-0.5 bg-[var(--bg-elevated)] rounded text-[10px] font-mono text-[var(--text-muted)]">
            {protocolLabel}
          </span>
          <span className="text-[10px] text-[var(--text-faint)] truncate max-w-[80px]">
            {node.server}
          </span>
        </div>

        <div
          className="relative"
          data-menu-container
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onClick={() => onToggleMenu(isMenuOpen ? null : (node.tag ?? null))}
            className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-[var(--bg-elevated)] transition-colors"
          >
            <MoreVertical className="w-4 h-4 text-[var(--text-muted)]" />
          </button>

          {isMenuOpen && (
            <div className="floating-surface absolute right-0 top-9 z-[100] w-24 p-1.5">
              <button
                onClick={() => onEdit(node)}
                className="w-full rounded-lg px-3 py-2 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] flex items-center gap-2 transition-colors"
              >
                <Edit3 className="w-3.5 h-3.5 shrink-0" />
                <span>编辑</span>
              </button>
              <button
                onClick={() => onExport(node)}
                className="w-full rounded-lg px-3 py-2 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] flex items-center gap-2 transition-colors"
              >
                <Share2 className="w-3.5 h-3.5 shrink-0" />
                <span>导出</span>
              </button>
              <button
                onClick={() => node.tag && onTestLatency(node.tag)}
                className="w-full rounded-lg px-3 py-2 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] flex items-center gap-2 transition-colors"
              >
                <Zap className="w-3.5 h-3.5 shrink-0" />
                <span>延迟</span>
              </button>
              <div className="my-1 mx-2 border-t border-[var(--border-secondary)]" />
              <button
                onClick={() => onDelete(node)}
                className="w-full rounded-lg px-3 py-2 text-xs text-[var(--status-error)] hover:bg-[var(--status-error)]/10 flex items-center gap-2 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>删除</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
})

export default function Nodes() {
  const {
    nodes,
    activeNodeTag,
    searchText,
    sortMode,
    nodeFilter,
    isTesting,
    setSearchText,
    setSortMode,
    setNodeFilter,
    selectNode,
    testAllLatency,
    cancelTestAllLatency,
    testNodeLatency,
    loadNodes
  } = useNodesStore(
    useShallow((s) => ({
      nodes: s.nodes,
      activeNodeTag: s.activeNodeTag,
      searchText: s.searchText,
      sortMode: s.sortMode,
      nodeFilter: s.nodeFilter,
      isTesting: s.isTesting,
      setSearchText: s.setSearchText,
      setSortMode: s.setSortMode,
      setNodeFilter: s.setNodeFilter,
      selectNode: s.selectNode,
      testAllLatency: s.testAllLatency,
      cancelTestAllLatency: s.cancelTestAllLatency,
      testNodeLatency: s.testNodeLatency,
      loadNodes: s.loadNodes
    }))
  )

  const [openMenuTag, setOpenMenuTag] = useState<string | null>(null)

  const [deleteModalOpen, setDeleteModalOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<NodeItem | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const [detailModalOpen, setDetailModalOpen] = useState(false)
  const [detailTarget, setDetailTarget] = useState<NodeItem | null>(null)

  const [filterModalOpen, setFilterModalOpen] = useState(false)

  const [addNodeModalOpen, setAddNodeModalOpen] = useState(false)

  const { profiles, loadProfiles } = useProfiles()
  const [activeProfileId, setActiveProfileId] = useState<string | null>(null)
  const toast = useToast()
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const [rowHeight, setRowHeight] = useState(DEFAULT_CARD_ROW_HEIGHT)
  const [scrollState, setScrollState] = useState({ scrollTop: 0, viewportHeight: 640 })

  const loadProfilesSafe = useCallback(async () => {
    try {
      await loadProfiles()
      setActiveProfileId(await window.api.profile.getActive())
    } catch (error) {
      console.error('Failed to load profiles:', error)
      setActiveProfileId(null)
    }
  }, [loadProfiles])

  useEffect(() => {
    loadNodes()
    void loadProfilesSafe()
  }, [loadNodes, loadProfilesSafe])

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement
      if (!target.closest('[data-menu-container]')) {
        setOpenMenuTag(null)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const filteredNodes = useMemo(() => {
    let result = [...nodes]

    if (nodeFilter.filterMode === 'include' && nodeFilter.includeKeywords.length > 0) {
      result = result.filter(n =>
        nodeFilter.includeKeywords.some(keyword =>
          n.tag?.toLowerCase().includes(keyword.toLowerCase())
        )
      )
    } else if (nodeFilter.filterMode === 'exclude' && nodeFilter.excludeKeywords.length > 0) {
      result = result.filter(n =>
        !nodeFilter.excludeKeywords.some(keyword =>
          n.tag?.toLowerCase().includes(keyword.toLowerCase())
        )
      )
    }

    if (searchText) {
      const search = searchText.toLowerCase()
      result = result.filter(n =>
        n.tag?.toLowerCase().includes(search) ||
        n.type?.toLowerCase().includes(search)
      )
    }

    switch (sortMode) {
      case 'latency':
        result.sort((a, b) => (a.latencyMs ?? Infinity) - (b.latencyMs ?? Infinity))
        break
      case 'name':
        result.sort((a, b) => (a.tag || '').localeCompare(b.tag || ''))
        break
    }

    return result
  }, [nodes, searchText, sortMode, nodeFilter])

  const handleSelectNode = useCallback((tag: string) => {
    void selectNode(tag)
  }, [selectNode])

  const handleTestSingleNode = useCallback((tag: string) => {
    setOpenMenuTag(null)
    void testNodeLatency(tag)
  }, [testNodeLatency])

  const openDeleteModal = useCallback((node: NodeItem) => {
    setOpenMenuTag(null)
    setDeleteTarget(node)
    setDeleteModalOpen(true)
  }, [])

  const handleConfirmDelete = async () => {
    if (!deleteTarget?.tag) return
    setIsDeleting(true)
    try {
      await window.api.node.delete(deleteTarget.tag)
      await Promise.all([loadNodes(), useNodesStore.getState().loadAllNodes()])
      setDeleteModalOpen(false)
      toast.showRestartToast('节点已删除')
      setDeleteTarget(null)
    } catch (err) {
      toast.error(`删除失败: ${err}`)
    } finally {
      setIsDeleting(false)
    }
  }

  const handleEdit = useCallback((node: NodeItem) => {
    setOpenMenuTag(null)
    setDetailTarget(node)
    setDetailModalOpen(true)
  }, [])

  const handleSaveNode = async (originalTag: string, node: SingBoxOutbound) => {
    if (!activeProfileId) throw new Error('当前没有活动配置')
    await window.api.node.update(activeProfileId, originalTag, node)
    await Promise.all([loadNodes(), useNodesStore.getState().loadAllNodes(), loadProfilesSafe()])
    toast.showRestartToast('节点已更新')
  }

  const handleExport = useCallback(async (node: NodeItem) => {
    setOpenMenuTag(null)
    if (!node.tag) return

    try {
      const link = await window.api.node.export(node.tag, node)
      await navigator.clipboard.writeText(link)
      toast.success(`已复制「${node.tag}」的分享链接`)
    } catch (error) {
      toast.error(`导出失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }, [toast])

  // 大节点列表虚拟滚动窗口计算，实测首张卡片高度避免任意 DPI 下滚动偏移或裁切
  const shouldVirtualize = filteredNodes.length > VIRTUALIZE_THRESHOLD
  useEffect(() => {
    if (!shouldVirtualize) return
    const firstCard = gridRef.current?.firstElementChild as HTMLElement | null
    if (!firstCard) return
    const measured = Math.round(firstCard.getBoundingClientRect().height) + GRID_ROW_GAP
    if (measured > 60 && Math.abs(measured - rowHeight) > 1) {
      setRowHeight(measured)
    }
  }, [shouldVirtualize, filteredNodes.length, rowHeight])

  useEffect(() => {
    const el = scrollContainerRef.current
    if (!el || !shouldVirtualize) return
    let rafId = 0
    const syncViewport = () => {
      rafId = 0
      setScrollState((prev) => (
        prev.scrollTop === el.scrollTop && prev.viewportHeight === el.clientHeight
          ? prev
          : { scrollTop: el.scrollTop, viewportHeight: el.clientHeight || 640 }
      ))
    }
    syncViewport()
    const onScroll = () => {
      if (!rafId) rafId = requestAnimationFrame(syncViewport)
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })
    return () => {
      if (rafId) cancelAnimationFrame(rafId)
      el.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [shouldVirtualize])

  const virtualWindow = useMemo(() => {
    if (!shouldVirtualize) {
      return { visibleNodes: filteredNodes, topSpacer: 0, bottomSpacer: 0 }
    }
    const totalRows = Math.ceil(filteredNodes.length / GRID_COLUMNS)
    const startRow = Math.max(0, Math.floor(scrollState.scrollTop / rowHeight) - VIRTUAL_OVERSCAN_ROWS)
    const visibleRowCount = Math.ceil(scrollState.viewportHeight / rowHeight) + VIRTUAL_OVERSCAN_ROWS * 2
    const endRow = Math.min(totalRows, startRow + visibleRowCount)
    return {
      visibleNodes: filteredNodes.slice(startRow * GRID_COLUMNS, endRow * GRID_COLUMNS),
      topSpacer: startRow * rowHeight,
      bottomSpacer: Math.max(0, (totalRows - endRow) * rowHeight)
    }
  }, [filteredNodes, shouldVirtualize, scrollState, rowHeight])

  const handleAddNode = async (link: string, target: { type: 'existing'; profileId: string } | { type: 'new'; profileName: string }) => {
    try {
      await window.api.node.add(link, target)
      await Promise.all([loadNodes(), useNodesStore.getState().loadAllNodes(), loadProfilesSafe()])
      const affectsCore = target.type === 'existing'
        ? await window.api.profile.affectsRunningCore(target.profileId)
        : false
      if (affectsCore) {
        toast.showRestartToast('节点添加成功')
      } else {
        toast.success('节点添加成功')
      }
    } catch (err) {
      toast.error(`添加失败: ${err}`)
    }
  }

  return (
    <div className="h-full flex flex-col px-6 pb-6 relative">
      <div className="flex items-center justify-between mb-10">
        <div className="space-y-1">
          <h2 className="text-3xl font-bold tracking-tight text-[var(--text-primary)]">节点选择</h2>
          <p className="text-[var(--text-muted)] text-sm font-medium">选择代理节点并测试延迟</p>
        </div>

        <div className="flex items-center gap-3">
          <div className="glass-card flex items-center gap-2 px-4 py-2.5 rounded-xl">
            <Search className="w-4 h-4 text-[var(--text-muted)]" />
            <input
              type="text"
              placeholder="搜索节点..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              className="bg-transparent border-none outline-none text-sm text-[var(--text-primary)] placeholder:text-[var(--text-faint)] w-36"
            />
          </div>

          <button
            onClick={() => setAddNodeModalOpen(true)}
            className="glass-btn h-11 w-11 !p-0 flex items-center justify-center rounded-xl"
            title="添加节点"
          >
            <Plus className="w-4 h-4 text-[var(--text-primary)]" />
          </button>

          <button
            onClick={() => setFilterModalOpen(true)}
            className={cn(
              'glass-btn h-11 w-11 !p-0 flex items-center justify-center rounded-xl',
              nodeFilter.filterMode !== 'none' && 'border-[var(--accent-primary)] bg-[var(--accent-muted)]'
            )}
            title="节点过滤"
          >
            <Filter className={cn(
              'w-4 h-4',
              nodeFilter.filterMode !== 'none' ? 'text-[var(--accent-primary)]' : 'text-[var(--text-primary)]'
            )} />
          </button>

          <button
            onClick={isTesting ? cancelTestAllLatency : testAllLatency}
            className={cn(
              "glass-btn h-11 w-11 !p-0 flex items-center justify-center rounded-xl",
              isTesting && "!bg-red-500/20 !border-red-500/30 hover:!bg-red-500/30"
            )}
          >
            {isTesting ? (
              <X className="w-4 h-4 text-red-400" />
            ) : (
              <RefreshCw className="w-4 h-4 text-[var(--text-primary)]" />
            )}
          </button>
        </div>
      </div>

      <RestartNotice />

      <div className="relative inline-flex p-1.5 bg-[var(--glass-bg)]/60 backdrop-blur-2xl rounded-2xl border border-[var(--glass-border)] mb-6">
        {SORT_OPTIONS.map((option) => (
          <button
            key={option.id}
            onClick={() => setSortMode(option.id)}
            className={cn(
              'relative px-5 py-2.5 rounded-xl text-sm font-semibold transition-colors duration-300 z-10',
              sortMode === option.id
                ? 'text-white'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            )}
          >
            {option.label}
            {sortMode === option.id && (
              <motion.div
                layoutId="sort-tab-bg"
                className="absolute inset-0 bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-secondary,var(--accent-primary))] rounded-xl -z-10 shadow-lg shadow-[var(--accent-primary)]/25"
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              />
            )}
          </button>
        ))}
      </div>

      <div ref={scrollContainerRef} className="flex-1 overflow-auto">
        {filteredNodes.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center">
            <div className="w-20 h-20 rounded-3xl bg-[var(--bg-elevated)] flex items-center justify-center mb-4">
              <Zap className="w-9 h-9 text-[var(--text-faint)]" />
            </div>
            <p className="text-xl font-semibold text-[var(--text-primary)]">暂无节点</p>
            <p className="text-sm text-[var(--text-faint)] mt-1">导入订阅以开始使用</p>
          </div>
        ) : (
          <div style={shouldVirtualize ? { paddingTop: virtualWindow.topSpacer, paddingBottom: virtualWindow.bottomSpacer } : undefined}>
            <div ref={gridRef} className="grid grid-cols-4 gap-5">
              {virtualWindow.visibleNodes.map((node) => (
                <NodeCard
                  key={node.tag}
                  node={node}
                  isActive={activeNodeTag === node.tag}
                  isMenuOpen={openMenuTag === node.tag}
                  onSelect={handleSelectNode}
                  onTestLatency={handleTestSingleNode}
                  onToggleMenu={setOpenMenuTag}
                  onEdit={handleEdit}
                  onExport={handleExport}
                  onDelete={openDeleteModal}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      <ConfirmModal
        isOpen={deleteModalOpen}
        onClose={() => {
          setDeleteModalOpen(false)
          setDeleteTarget(null)
        }}
        onConfirm={handleConfirmDelete}
        title="删除节点"
        description={`确定要删除「${deleteTarget?.tag || ''}」吗？此操作不可撤销。`}
        confirmText="删除"
        cancelText="取消"
        variant="danger"
        isLoading={isDeleting}
      />

      <NodeDetailModal
        isOpen={detailModalOpen}
        onClose={() => {
          setDetailModalOpen(false)
          setDetailTarget(null)
        }}
        node={detailTarget}
        profileId={activeProfileId}
        onSave={handleSaveNode}
        onExport={async (node) => {
          const link = await window.api.node.export(node.tag ?? '', node)
          await navigator.clipboard.writeText(link)
          toast.success('已复制分享链接')
        }}
      />

      <NodeFilterModal
        key={`${filterModalOpen ? 'open' : 'closed'}-${nodeFilter.filterMode}-${nodeFilter.includeKeywords.join(',')}-${nodeFilter.excludeKeywords.join(',')}`}
        isOpen={filterModalOpen}
        onClose={() => setFilterModalOpen(false)}
        currentFilter={nodeFilter}
        onApply={setNodeFilter}
      />

      <AddNodeModal
        isOpen={addNodeModalOpen}
        onClose={() => setAddNodeModalOpen(false)}
        onAdd={handleAddNode}
        profiles={profiles}
        currentProfileId={activeProfileId}
      />


    </div>
  )
}
