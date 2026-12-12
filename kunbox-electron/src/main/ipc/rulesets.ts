import { ipcMain, net } from 'electron'
import { join } from 'path'
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs'
import log from 'electron-log'
import { IPC_CHANNELS } from '../../shared/constants'
import { downloadRuleSet, isRuleSetLocal, ruleSetsNeedRestart, type RuleSetItem } from '../utils/ruleSetManager'
import { getServiceInstance } from './singbox'

import { getDataDir } from '../utils/paths'

const DATA_DIR = getDataDir()
const RULESETS_FILE = join(DATA_DIR, 'rulesets.json')

const defaultRuleSets: RuleSetItem[] = [
  {
    id: '1',
    tag: 'geosite-cn',
    name: '中国网站',
    url: 'https://raw.githubusercontent.com/SagerNet/sing-geosite/rule-set/geosite-cn.srs',
    type: 'remote',
    format: 'binary',
    outboundMode: 'direct',
    enabled: false,
    isBuiltIn: true
  },
  {
    id: '2',
    tag: 'geoip-cn',
    name: '中国 IP',
    url: 'https://raw.githubusercontent.com/SagerNet/sing-geoip/rule-set/geoip-cn.srs',
    type: 'remote',
    format: 'binary',
    outboundMode: 'direct',
    enabled: false,
    isBuiltIn: true
  },
  {
    id: '3',
    tag: 'geosite-private',
    name: '私有地址',
    url: 'https://raw.githubusercontent.com/SagerNet/sing-geosite/rule-set/geosite-private.srs',
    type: 'remote',
    format: 'binary',
    outboundMode: 'direct',
    enabled: false,
    isBuiltIn: true
  },
  {
    id: '4',
    tag: 'geosite-category-ads-all',
    name: '广告拦截',
    url: 'https://raw.githubusercontent.com/SagerNet/sing-geosite/rule-set/geosite-category-ads-all.srs',
    type: 'remote',
    format: 'binary',
    outboundMode: 'block',
    enabled: false,
    isBuiltIn: true
  }
]

export function loadRuleSets(): RuleSetItem[] {
  try {
    mkdirSync(DATA_DIR, { recursive: true })
    if (existsSync(RULESETS_FILE)) {
      const data = readFileSync(RULESETS_FILE, 'utf-8')
      return JSON.parse(data)
    }
  } catch {
    // ignore
  }
  return defaultRuleSets
}

export function saveRuleSets(ruleSets: RuleSetItem[]): void {
  mkdirSync(DATA_DIR, { recursive: true })
  writeFileSync(RULESETS_FILE, JSON.stringify(ruleSets, null, 2))
}

export function initRuleSetsHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.RULESET_LIST, () => {
    return loadRuleSets()
  })

  ipcMain.handle(IPC_CHANNELS.RULESET_SAVE, (_, ruleSets: RuleSetItem[]) => {
    const prev = loadRuleSets()
    saveRuleSets(ruleSets)
    return { success: true, needsRestart: ruleSetsNeedRestart(prev, ruleSets) }
  })

  ipcMain.handle(IPC_CHANNELS.RULESET_DOWNLOAD, async (_, ruleSet: RuleSetItem, force = false) => {
    if (ruleSet.type !== 'remote') {
      return { success: true, cached: true }
    }

    if (!force && isRuleSetLocal(ruleSet.tag)) {
      return { success: true, cached: true }
    }

    log.info(`[RuleSet] Downloading ${ruleSet.tag}...`)
    const success = await downloadRuleSet(ruleSet)
    if (success) {
      // 已启用规则集覆写 .srs 后，RayBox fswatch 会自动热重载，清空 DNS 缓存使其立即按新规则解析
      const service = getServiceInstance()
      if (ruleSet.enabled && service?.isRunning()) {
        await service.flushDnsCache()
      }
      return { success: true, cached: false }
    } else {
      return { success: false, error: `Failed to download ${ruleSet.tag}` }
    }
  })

  ipcMain.handle(IPC_CHANNELS.RULESET_IS_CACHED, (_, tag: string) => {
    return isRuleSetLocal(tag)
  })

  // 仓库列表与 rulesets-model 生成的下载地址一致：SagerNet sing-geosite / sing-geoip 的 rule-set 分支。
  // net.fetch 走 Chromium 网络栈，跟随系统代理。
  ipcMain.handle('ruleset:fetch-hub', async () => {
    const trees = await Promise.all(['sing-geosite', 'sing-geoip'].map(async (repo) => {
      const res = await net.fetch(`https://api.github.com/repos/SagerNet/${repo}/git/trees/rule-set`, {
        headers: { 'User-Agent': 'KunBox', Accept: 'application/vnd.github+json' }
      })
      if (!res.ok) throw new Error(`${repo}: HTTP ${res.status}`)
      return ((await res.json()) as { tree: { type: string; path: string }[] }).tree
    }))
    return { tree: trees.flat() }
  })
}
