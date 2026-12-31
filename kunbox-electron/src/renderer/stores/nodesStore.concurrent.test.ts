import assert from 'node:assert/strict'
import test from 'node:test'
import type { NodeLatencyUpdate } from '../../shared/types'

Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
  },
})

test('测速代际判断丢弃旧批次结果', async () => {
  const { shouldCommitLatencyResult } = await import('./nodesStore.ts')
  assert.equal(shouldCommitLatencyResult(10, 10), true)
  assert.equal(shouldCommitLatencyResult(10, 11), false)
})

test('并发切换节点与 loadNodes 乱序返回时，UI 始终保持最后一次选中结果', async () => {
  let activeTagOnBackend = 'Node2'
  let setActiveCalls: string[] = []

  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      api: {
        profile: { getActive: async () => 'profile-1' },
        singbox: {
          switchNode: async (tag: string) => {
            const delay = tag === 'Node2' ? 35 : 5
            await new Promise((r) => setTimeout(r, delay))
            activeTagOnBackend = tag
            return { success: true }
          },
        },
        node: {
          list: async () => [
            { tag: 'Node1', type: 'socks' },
            { tag: 'Node2', type: 'socks' },
          ],
          getActive: async () => {
            await new Promise((r) => setTimeout(r, 35))
            return 'Node2'
          },
          setActive: async (tag: string) => {
            setActiveCalls.push(tag)
            activeTagOnBackend = tag
          },
        },
      },
    },
  })

  const { useNodesStore } = await import('./nodesStore.ts')

  // 1. 先点 Node2（慢返回）再点 Node1（快返回），最终必须停留在 Node1
  const [resOld, resNew] = await Promise.all([
    useNodesStore.getState().selectNode('Node2'),
    useNodesStore.getState().selectNode('Node1'),
  ])
  assert.equal(resOld, false)
  assert.equal(resNew, true)
  assert.equal(useNodesStore.getState().activeNodeTag, 'Node1')

  // 2. loadNodes 正在异步拉取旧 backendActiveNodeTag='Node2' 期间用户选中 Node1，
  //    loadNodes 完成后不能将 activeNodeTag 覆盖回 Node2
  setActiveCalls = []
  const loading = useNodesStore.getState().loadNodes()
  const switched = await useNodesStore.getState().selectNode('Node1')
  await loading

  assert.equal(switched, true)
  assert.equal(useNodesStore.getState().activeNodeTag, 'Node1')
  assert.deepEqual(setActiveCalls, [])
  assert.equal(activeTagOnBackend, 'Node1')
})

test('批测只调一次，刷新保留进度，切订阅和取消后丢弃迟到结果', async () => {
  const { useNodesStore: store } = await import('./nodesStore.ts')
  let profile = 'A'
  const nodes = ['same', 'other'].map(tag => ({ tag, type: 'socks' }))
  let calls = 0
  const pending = Promise.withResolvers<void>()
  const started = Promise.withResolvers<void>()
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { api: {
      profile: { getActive: async () => profile },
      node: {
        list: async () => nodes,
        getActive: async () => 'same',
        cancelLatencyTests: async () => {},
        testAll: async (_id: number, id: string, report: (updates: NodeLatencyUpdate[]) => void) => {
          calls++
          assert.equal(id, 'A')
          report([{ tag: 'same', status: 'success', latencyMs: 42 }])
          started.resolve()
          await pending.promise
          report([{ tag: 'other', status: 'success', latencyMs: 88 }])
        }
      }
    } }
  })
  await store.getState().setNodes(nodes)
  const run = store.getState().testAllLatency()
  await started.promise
  await store.getState().testAllLatency()
  await store.getState().loadNodes()
  assert.equal(store.getState().testProgress, 1)
  assert.equal(store.getState().nodes[0].latencyMs, 42)
  assert.equal(store.getState().nodes[1].isTesting, true)
  profile = 'B'
  await store.getState().setNodes(nodes)
  pending.resolve()
  await run
  assert.equal(store.getState().isTesting, false)
  assert.equal(store.getState().latencyCache['A::same'].latencyMs, 42)
  assert.ok(store.getState().nodes.every(n => !n.isTesting && n.latencyMs === undefined))
  const cancelled = store.getState().testAllLatency()
  store.getState().cancelTestAllLatency()
  await cancelled
  assert.equal(calls, 1)
})
