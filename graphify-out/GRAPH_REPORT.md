# Graph Report - KunBoxForWindows  (2026-12-31)

## Corpus Check
- 119 files · ~80,736 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 1183 nodes · 2182 edges · 92 communities (55 shown, 37 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 22 edges (avg confidence: 0.81)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `069524ac`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- KernelManager.ts
- SingBoxManager
- subscription.ts
- VpnService
- configGenerator.ts
- compilerOptions
- mock-api.ts
- NodeDetailModal.tsx
- shareLink.ts
- RuleSets.tsx
- Nodes.tsx
- main/index.ts
- Toast.tsx
- shared/types.ts
- GitProxy
- DomainRules.tsx
- logsStore.test.ts
- VPN 与测速并发协调计划
- manual-node.ts
- scripts
- KernelManager
- Issue #1 规则集仓库下载修复计划
- App.tsx
- build-release.mjs
- Health Failover Monitor Implementation Plan
- Dashboard.tsx
- 节点运行态污染修复计划
- proxyPorts.ts
- compilerOptions
- latency.ts
- profiles.ts
- nodesStore.ts
- singbox.ts
- EditProfileModal.tsx
- devDependencies
- @radix-ui/react-select
- eslint-plugin-react-hooks
- constants.ts
- electron-builder
- @electron-toolkit/tsconfig
- electron-vite
- @typescript/native
- framer-motion
- 阶段与依赖
- globals
- fetch-raybox.ps1
- KunBox for Windows
- electron.vite.config.ts
- lucide-react
- prettier
- 节点编辑与前置代理实施计划
- @radix-ui/react-dialog
- Ponytail
- compilerOptions
- 工件与配置共同契约
- main.tsx
- @radix-ui/react-slot
- @radix-ui/react-tabs
- 迁移现场基线（2026-11-05）
- @radix-ui/react-switch
- scripts
- global.d.ts
- electron
- RayBox 统一迁移总计划
- 迁移过程状态
- @vitejs/plugin-react
- react-dom
- @radix-ui/react-tooltip
- test.mjs
- tailwind-merge
- typescript
- vite
- tailwindcss
- @tailwindcss/vite
- @types/js-yaml
- @types/node
- @types/react
- @types/react-dom
- react
- typescript-eslint
- zustand
- KernelManager.test.ts
- Settings.tsx
- isLowerHex
- validateRayboxManifest
- .requestWithRedirects
- clsx

## God Nodes (most connected - your core abstractions)
1. `KernelManager` - 35 edges
2. `VpnService` - 33 edges
3. `SingBoxManager` - 30 edges
4. `Issue #1 规则集仓库下载修复计划` - 23 edges
5. `VPN 与测速并发协调计划` - 23 edges
6. `useToast()` - 21 edges
7. `节点运行态污染修复计划` - 21 edges
8. `startConfiguredVpn()` - 19 edges
9. `TrafficMonitor` - 18 edges
10. `initSingBoxHandlers()` - 18 edges

## Surprising Connections (you probably didn't know these)
- `SystemProxy` --references--> `GitProxy`  [EXTRACTED]
  kunbox-electron/src/main/core/SystemProxy.ts → kunbox-electron/src/main/core/GitProxy.ts
- `VpnService` --references--> `SingBoxManager`  [EXTRACTED]
  kunbox-electron/src/main/core/VpnService.ts → kunbox-electron/src/main/core/SingBoxManager.ts
- `VpnService` --references--> `SystemProxy`  [EXTRACTED]
  kunbox-electron/src/main/core/VpnService.ts → kunbox-electron/src/main/core/SystemProxy.ts
- `VpnService` --references--> `TrafficMonitor`  [EXTRACTED]
  kunbox-electron/src/main/core/VpnService.ts → kunbox-electron/src/main/core/TrafficMonitor.ts
- `initProfileHandlers()` --calls--> `runLatencyBatch()`  [EXTRACTED]
  kunbox-electron/src/main/ipc/profiles.ts → kunbox-electron/src/main/core/latency.ts

## Import Cycles
- None detected.

## Communities (92 total, 37 thin omitted)

### Community 0 - "KernelManager.ts"
Cohesion: 0.08
Nodes (25): ALLOWED_GITHUB_HOSTS, buildCompatibilityConfig(), DownloadProgress, GithubRelease, GithubReleaseAsset, InstalledKernel, KernelCapabilities, KernelLifecycleHooks (+17 more)

### Community 1 - "SingBoxManager"
Cohesion: 0.06
Nodes (20): formatCoreError(), SingBoxManager, stripAnsi(), execAsync, SystemProxy, TrafficMonitor, ConnectionInfo, CoreConfig (+12 more)

### Community 2 - "subscription.ts"
Cohesion: 0.35
Nodes (10): applyLocalSettings(), dedupeNodeTags(), filterProxyOutbounds(), hasLocalSettings(), mergePreservedNodeSettings(), nodeFingerprint(), parseClashProxies(), parseSubscriptionContent() (+2 more)

### Community 4 - "configGenerator.ts"
Cohesion: 0.06
Nodes (66): applyDomainRulesUpdate(), CUSTOM_RULES_FILE, DATA_DIR, initRulesHandlers(), loadCustomRules(), saveCustomRules(), DATA_DIR, defaultRuleSets (+58 more)

### Community 5 - "compilerOptions"
Cohesion: 0.09
Nodes (24): compilerOptions, allowImportingTsExtensions, allowSyntheticDefaultImports, esModuleInterop, jsx, lib, module, moduleResolution (+16 more)

### Community 6 - "mock-api.ts"
Cohesion: 0.13
Nodes (11): defaultSettings, kernelCompleteListeners, kernelErrorListeners, KernelProgress, kernelProgressListeners, mockApi, mockNodes, mockNodesWithProfile (+3 more)

### Community 7 - "NodeDetailModal.tsx"
Cohesion: 0.09
Nodes (38): applyNodePolicies(), DEFAULT_MULTIPLEX, durationMilliseconds(), enableMultiplex(), makeNodeReference(), NODE_POLICY_KEYS, NODE_RUNTIME_KEYS, nodePolicyState() (+30 more)

### Community 8 - "shareLink.ts"
Cohesion: 0.32
Nodes (10): buildQuery(), buildTransportQuery(), buildUserInfo(), extractTransportHost(), formatHost(), normalizeSsPlugin(), parseShareLink(), parseTransport() (+2 more)

### Community 9 - "RuleSets.tsx"
Cohesion: 0.12
Nodes (20): RoutingModeNotice(), builtInHubRules, defaultRuleSets, fastTransition, buildHubRuleSets(), HubRuleSet, HubTreeEntry, isHubFormatAvailable() (+12 more)

### Community 10 - "Nodes.tsx"
Cohesion: 0.22
Nodes (9): ProxyToggle(), NodeItem, Nodes(), SORT_OPTIONS, AddNodeModal(), AddNodeModalProps, AddNodeTarget, SUPPORTED_PROTOCOLS (+1 more)

### Community 11 - "main/index.ts"
Cohesion: 0.09
Nodes (40): activationPortFile, createWindow(), getIconPath(), gotTheLock, applyAutoStartSetting(), initSettingsHandlers(), store, cleanupBeforeQuit() (+32 more)

### Community 12 - "Toast.tsx"
Cohesion: 0.13
Nodes (21): AppContent(), useTheme(), Profiles(), RestartNotice(), RestartNoticeProps, AddProfileModal(), ConfirmModal(), EditProfileModal() (+13 more)

### Community 14 - "shared/types.ts"
Cohesion: 0.13
Nodes (17): ProfilesData, API, HealthToastType, CustomProfileNodeSelection, DomainRuleType, HealthEvent, LogLevel, NodeLatencyResult (+9 more)

### Community 15 - "GitProxy"
Cohesion: 0.28
Nodes (5): execFileAsync, GitProxy, isLoopbackProxy(), Snapshot, setup()

### Community 16 - "DomainRules.tsx"
Cohesion: 0.21
Nodes (14): DOMAIN_TYPE_OPTIONS, DomainRules(), isBuiltInDomainRule(), OUTBOUND_MODE_OPTIONS, RuleSets(), getMissingRuleNodeWarning(), getRuleNodeValue(), NodeRule (+6 more)

### Community 17 - "logsStore.test.ts"
Cohesion: 0.21
Nodes (9): Logs(), LogsState, subscribeRuntimeLogs(), emit(), entry(), originalWindow, start(), useLogsStore (+1 more)

### Community 18 - "VPN 与测速并发协调计划"
Cohesion: 0.06
Nodes (35): 1. AppState 增加测速生命周期闸门, 1. 连接操作先取消测速, 2. 单节点结果不覆盖新状态, 2. 统一取消入口, 3. VPN 启停统一抢占测速, 3. 连接后的自动测速, 4. RunId 与结果代际隔离, 5. 临时内核所有权 (+27 more)

### Community 19 - "manual-node.ts"
Cohesion: 0.07
Nodes (38): AddProfileModalProps, DNS_SERVERS, IMPORT_TYPES, ImportType, ProfileSettings, buildManualNodeLink(), createManualNodeDraft(), credentials() (+30 more)

### Community 20 - "scripts"
Cohesion: 0.17
Nodes (11): name, private, scripts, build, build:portable, build:release, build:win, dev (+3 more)

### Community 22 - "Issue #1 规则集仓库下载修复计划"
Cohesion: 0.06
Nodes (33): 1. 真实格式驱动, 2. 官方地址优先，备用地址受控, 3. TUN 和系统代理分流, 4. Source 旧地址明确拒绝, 5. 错误透传, 6. 仓库弹窗体验, 7. 下载文件安全写入, Failure mode review (+25 more)

### Community 23 - "App.tsx"
Cohesion: 0.09
Nodes (19): AboutIcon, AnimatedIconProps, defaultTransition, FileTextIcon, FolderIcon, footerItems, GaugeIcon, GlobeIcon (+11 more)

### Community 24 - "build-release.mjs"
Cohesion: 0.18
Nodes (8): builderArgs, builderCli, electronDir, releaseDir, rootDir, totalSec, totalStart, viteCli

### Community 25 - "Health Failover Monitor Implementation Plan"
Cohesion: 0.06
Nodes (32): Health Failover Monitor Implementation Plan, Task 1: 增加健康监控类型和设置, Task 2: 增加 Health Monitor 状态容器, Task 3: 抽取 selector 和固定节点监控目标, Task 4: 实现低开销探针引擎, Task 5: 实现 selector 备用池和切换决策, Task 6: 接入 sing-box 生命周期, Task 7: 添加前端事件和提示 (+24 more)

### Community 26 - "Dashboard.tsx"
Cohesion: 0.11
Nodes (16): About(), DownloadProgress, UpdateInfo, Dashboard(), formatHealthStatus(), formatSelectorNodeName(), HEALTH_EVENT_TOAST_TYPES, HEALTH_STATUS_LABELS (+8 more)

### Community 27 - "节点运行态污染修复计划"
Cohesion: 0.06
Nodes (31): 1. 建立唯一的运行态字段表, 2. 后端读取边界清洗, 3. 后端保存边界清洗, 4. 启动迁移历史数据, 5. 前端编辑器隔离, GSTACK REVIEW REPORT, Rust, TODO 处理 (+23 more)

### Community 28 - "proxyPorts.ts"
Cohesion: 0.61
Nodes (6): canListen(), findAvailablePort(), probePort(), proxyListenHost(), resolveApiPort(), resolveProxyPorts()

### Community 29 - "compilerOptions"
Cohesion: 0.15
Nodes (12): compilerOptions, allowSyntheticDefaultImports, composite, esModuleInterop, jsx, module, moduleResolution, resolveJsonModule (+4 more)

### Community 30 - "latency.ts"
Cohesion: 0.48
Nodes (5): measureWarmupRtt(), readHttpResponseHead(), runLatencyBatch(), flush(), worker()

### Community 31 - "profiles.ts"
Cohesion: 0.20
Nodes (23): getKernelManager(), initKernelHandlers(), acquireLatencySession(), CONFIGS_DIR, data, DATA_DIR, fetchSubscription(), initProfileHandlers() (+15 more)

### Community 32 - "nodesStore.ts"
Cohesion: 0.18
Nodes (15): FILTER_MODES, NodeFilterModal(), NodeFilterModalProps, AllNodeItem, FilterMode, isUsableCachedLatency(), LatencyCache, localFailureLatencyResult() (+7 more)

### Community 33 - "singbox.ts"
Cohesion: 0.22
Nodes (12): getActiveProfileState(), DATA_DIR, enqueueNodeOp(), getSingBoxPath(), getVpnService(), mapState(), nodeSwitchChain, sendToRenderer() (+4 more)

### Community 34 - "EditProfileModal.tsx"
Cohesion: 0.21
Nodes (9): ConfirmModalProps, DNS_SERVERS, EditProfileModalProps, ProfileSettings, Modal, ModalButton(), ModalButtonProps, ModalProps (+1 more)

### Community 35 - "devDependencies"
Cohesion: 0.22
Nodes (9): class-variance-authority, eslint, @eslint/js, devDependencies, class-variance-authority, eslint, @eslint/js, @radix-ui/react-dropdown-menu (+1 more)

### Community 38 - "constants.ts"
Cohesion: 0.29
Nodes (6): APP_NAME, APP_VERSION, CLASH_API_PORT, CLASH_API_URL, IPC_CHANNELS, SINGBOX_DOWNLOAD_URL

### Community 44 - "阶段与依赖"
Cohesion: 0.13
Nodes (14): Context, Phase 0：基线、工作树隔离与项目记录, Phase 1：RayBox 核心基线与补丁移植, Phase 2：统一产物、manifest 与发布门禁, Phase 3：KunBox Android 接入, Phase 4：SimpleNet 统一接入, Phase 5：KunBoxForWindows 接入, Phase 6：三客户端配置契约与功能矩阵统一 (+6 more)

### Community 47 - "KunBox for Windows"
Cohesion: 0.14
Nodes (13): Acknowledgments, Build, Configuration, Development, Features, Getting Started, Installation, KunBox for Windows (+5 more)

### Community 51 - "节点编辑与前置代理实施计划"
Cohesion: 0.17
Nodes (11): 后端更新, 安卓端对照, 数据模型, 文件范围, 目标, 编辑页, 自动验证, 节点编辑与前置代理实施计划 (+3 more)

### Community 53 - "Ponytail"
Cohesion: 0.12
Nodes (16): Boundaries, Intensity, KunBox-Windows 项目指南, Output, Persistence, Ponytail, Rules, The ladder (+8 more)

### Community 54 - "compilerOptions"
Cohesion: 0.10
Nodes (20): compilerOptions, allowImportingTsExtensions, allowSyntheticDefaultImports, esModuleInterop, module, moduleResolution, noEmit, paths (+12 more)

### Community 55 - "工件与配置共同契约"
Cohesion: 0.25
Nodes (7): Android, Windows, 发布, 工件与配置共同契约, 服务端, 来源与本地候选, 节点与配置

### Community 56 - "main.tsx"
Cohesion: 0.20
Nodes (5): App(), ErrorBoundary, ErrorBoundaryProps, ErrorBoundaryState, initApp()

### Community 59 - "迁移现场基线（2026-11-05）"
Cohesion: 0.29
Nodes (6): 写入协作, 初始验证, 接口复核, 旧 RayBox AAR 实检, 来源错配（主会话实证）, 迁移现场基线（2026-11-05）

### Community 61 - "scripts"
Cohesion: 0.06
Nodes (31): axios, electron-log, electron-store, @electron-toolkit/utils, js-yaml, author, dependencies, axios (+23 more)

### Community 62 - "global.d.ts"
Cohesion: 0.29
Nodes (6): API, *.css, *.jpg, *.png, *.svg, Window

### Community 64 - "RayBox 统一迁移总计划"
Cohesion: 0.40
Nodes (4): RayBox 统一迁移总计划, 不得丢失的现有行为, 必须建立, 硬阻塞

### Community 65 - "迁移过程状态"
Cohesion: 0.20
Nodes (9): 2026-11-05, 2026-11-05 的历史阻塞, 2026-11-08 HK 全协议真机巡检（Windows）, 2026-11-08 Windows UI 与 RayBox 语义版本更新, Windows 独立内核更新补齐（2026-11-08）, 下一阶段, 当前交付状态（2026-11-08）, 最新验证（2026-11-05） (+1 more)

### Community 86 - "KernelManager.test.ts"
Cohesion: 0.14
Nodes (8): RAYBOX_ASSET_NAME, RAYBOX_BACKUP_DIR, RAYBOX_INSTALL_DIR, RAYBOX_MANIFEST_FILENAME, RAYBOX_RECEIPT_FILENAME, BUNDLED_LOCK_PATH, BUNDLED_RAYBOX_DIR, REPO_ELECTRON_ROOT

### Community 90 - "Settings.tsx"
Cohesion: 0.10
Nodes (13): isNewerRelease(), off, phases, KernelCapabilities, KernelSettings(), KernelVersion, RemoteRelease, FIXED_NODE_HEALTH_NOTE (+5 more)

### Community 91 - "isLowerHex"
Cohesion: 0.31
Nodes (7): compareSemverDesc(), isLowerHex(), parseWindowsReleaseTag(), releaseAssetDigest(), strictSemverTriplet(), validateReleaseAssets(), validRayboxIdentity()

### Community 92 - "validateRayboxManifest"
Cohesion: 0.36
Nodes (6): isSafeAssetName(), rayboxRepositoryMatches(), sha256Buffer(), sha256File(), validatePeAmd64(), validateRayboxManifest()

## Knowledge Gaps
- **486 isolated node(s):** `define`, `name`, `version`, `type`, `description` (+481 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **37 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `KernelManager` connect `KernelManager` to `KernelManager.ts`, `KernelManager.test.ts`, `isLowerHex`, `validateRayboxManifest`, `.requestWithRedirects`, `profiles.ts`?**
  _High betweenness centrality (0.058) - this node is a cross-community bridge._
- **Why does `AppSelect()` connect `manual-node.ts` to `EditProfileModal.tsx`, `NodeDetailModal.tsx`, `RuleSets.tsx`, `DomainRules.tsx`, `Settings.tsx`?**
  _High betweenness centrality (0.038) - this node is a cross-community bridge._
- **Why does `VpnService` connect `VpnService` to `SingBoxManager`, `singbox.ts`?**
  _High betweenness centrality (0.028) - this node is a cross-community bridge._
- **What connects `define`, `name`, `version` to the rest of the system?**
  _486 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `KernelManager.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.07692307692307693 - nodes in this community are weakly interconnected._
- **Should `SingBoxManager` be split into smaller, more focused modules?**
  _Cohesion score 0.062342342342342344 - nodes in this community are weakly interconnected._
- **Should `VpnService` be split into smaller, more focused modules?**
  _Cohesion score 0.10461538461538461 - nodes in this community are weakly interconnected._