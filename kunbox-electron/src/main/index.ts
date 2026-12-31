import { app, BrowserWindow, dialog, shell, ipcMain, session } from 'electron'
import { join } from 'path'
import { existsSync } from 'fs'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import log from 'electron-log'
import { getDataDir } from './utils/paths'
import { notifyRunningInstance, requestStartupElevation, startActivationServer, waitForAdminRestart } from './utils/windowsAdmin'

// 将 Electron userData 统一指向 D:\KunBoxData（无 D 盘时回退 %APPDATA%\KunBox）
app.setPath('userData', getDataDir())
// 限制 Chromium 磁盘缓存与 V8 老生代堆上限，并关闭无用的媒体路由后台扫描与重量级 GPU 合成进程，大幅压低常驻内存
app.disableHardwareAcceleration()
app.commandLine.appendSwitch('disable-features', 'MediaRouter,CalculateNativeWinOcclusion')
app.commandLine.appendSwitch('disk-cache-size', '10485760')
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=128')

import { initSingBoxHandlers, cleanupBeforeQuit, getServiceInstance } from './ipc/singbox'
import { initProfileHandlers, stopTempSingbox, hasActiveLatencySession } from './ipc/profiles'
import { applyAutoStartSetting, initSettingsHandlers, settingsStore } from './ipc/settings'
import { initKernelHandlers, getKernelManager } from './ipc/kernel'
import { initRuleSetsHandlers } from './ipc/rulesets'
import { initRulesHandlers } from './ipc/rules'
import { initWindowHandlers, launchCurrentAppAsAdmin } from './ipc/window'
import { initUpdaterHandlers } from './ipc/updater'
import { createTray, destroyTray, updateTrayStatus } from './tray'

const HIBERNATE_DELAY_MS = 15_000

let mainWindow: BrowserWindow | null = null
let hibernationTimer: NodeJS.Timeout | null = null
let stopActivationServer: (() => void) | null = null
const activationPortFile = join(getDataDir(), 'instance.port')

function clearHibernationTimer(): void {
  if (hibernationTimer) {
    clearTimeout(hibernationTimer)
    hibernationTimer = null
  }
}

// 窗口隐藏到托盘一段时间后销毁渲染进程以释放全部 Chromium Renderer 内存，再次打开时秒级重建
function scheduleWindowHibernation(): void {
  clearHibernationTimer()
  if (is.dev) return
  hibernationTimer = setTimeout(() => {
    hibernationTimer = null
    if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isVisible() || (app as any).isQuitting) return
    // 有在途测速或内核安装/回滚任务时延后休眠，避免中断前台进度订阅
    if (hasActiveLatencySession() || getKernelManager().getOperationState()) {
      scheduleWindowHibernation()
      return
    }
    const target = mainWindow
    mainWindow = null
    target.destroy()
    void session.defaultSession.clearCache().catch(() => {})
    log.info('Main window hibernated to reclaim renderer memory')
  }, HIBERNATE_DELAY_MS)
}

function showMainWindow(): void {
  clearHibernationTimer()
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow(true)
    return
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  if (!mainWindow.isVisible()) mainWindow.show()
  mainWindow.focus()
}

function getIconPath(): string {
  // Windows 优先使用多尺寸 icon.ico（含 16/24/32/48/64/256），高分屏下由系统原生匹配清晰尺寸
  const iconFile = process.platform === 'win32' ? 'icon.ico' : 'icon.png'
  const devPath = join(__dirname, '../../build', iconFile)
  if (is.dev && existsSync(devPath)) {
    return devPath
  }
  const prodPath = join(process.resourcesPath || '', iconFile)
  if (existsSync(prodPath)) {
    return prodPath
  }
  const fallbackProdPng = join(process.resourcesPath || '', 'icon.png')
  if (existsSync(fallbackProdPng)) {
    return fallbackProdPng
  }
  return devPath
}

function createWindow(forceShow = false): void {
  clearHibernationTimer()
  const iconPath = getIconPath()

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    show: false,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#050505',
    icon: iconPath,
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: true
    }
  })

  const shouldStartSilently = !forceShow && Boolean(settingsStore.get('settings').silentStart)
  mainWindow.on('ready-to-show', () => {
    if (!shouldStartSilently) {
      mainWindow?.show()
    } else {
      scheduleWindowHibernation()
    }
  })

  mainWindow.on('close', (event) => {
    if (!(app as any).isQuitting) {
      event.preventDefault()
      mainWindow?.hide()
    }
  })

  // 窗口隐藏或最小化时暂停后台流量流并安排休眠释放渲染进程；恢复可见时立即继续
  mainWindow.on('hide', () => {
    getServiceInstance()?.pauseTrafficMonitor()
    scheduleWindowHibernation()
  })
  mainWindow.on('minimize', () => getServiceInstance()?.pauseTrafficMonitor())
  mainWindow.on('show', () => {
    clearHibernationTimer()
    getServiceInstance()?.resumeTrafficMonitor()
  })
  mainWindow.on('restore', () => {
    clearHibernationTimer()
    getServiceInstance()?.resumeTrafficMonitor()
  })
  mainWindow.on('closed', () => {
    mainWindow = null
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  createTray(showMainWindow, iconPath)
}

try {
  await waitForAdminRestart()
} catch (error) {
  log.error('等待旧 KunBox 进程退出失败', error)
  dialog.showErrorBox('KunBox', '旧进程未退出，请先从托盘退出 KunBox，再以管理员身份打开。')
  app.exit(1)
}

const gotTheLock = app.requestSingleInstanceLock()

if (!gotTheLock) {
  await notifyRunningInstance(activationPortFile)
  app.quit()
} else {
  app.on('second-instance', () => {
    showMainWindow()
  })

  app.whenReady().then(async () => {
    try {
      if (await requestStartupElevation(settingsStore.get('settings').requireAdmin, launchCurrentAppAsAdmin)) {
        app.quit()
        return
      }
    } catch (error) {
      log.warn('启动时未取得管理员权限，继续以普通权限运行', error)
    }

    stopActivationServer = startActivationServer(activationPortFile, showMainWindow)
    if (settingsStore.get('settings').startWithWindows) {
      void applyAutoStartSetting(true)
    }
    electronApp.setAppUserModelId('com.kunbox')

    app.on('browser-window-created', (_, window) => {
      optimizer.watchWindowShortcuts(window)
    })

    initSingBoxHandlers()
    initProfileHandlers()
    initSettingsHandlers()
    initKernelHandlers()
    initRuleSetsHandlers()
    initRulesHandlers()
    initWindowHandlers(() => mainWindow)
    initUpdaterHandlers()

    ipcMain.on('tray:status-update', (_, data: any) => {
      updateTrayStatus(data?.connected ?? false)
    })

    createWindow()

    app.on('activate', function () {
      showMainWindow()
    })
  })

  app.on('window-all-closed', () => {
    // Keep running in tray
  })

  app.on('before-quit', async (event) => {
    if (!(app as any).cleanupDone) {
      event.preventDefault()
      ;(app as any).isQuitting = true

      log.info('App quitting, performing cleanup...')
      clearHibernationTimer()
      stopActivationServer?.()
      stopActivationServer = null
      stopTempSingbox()
      await cleanupBeforeQuit()
      destroyTray()

      ;(app as any).cleanupDone = true
      app.quit()
    }
  })
}

log.initialize()
log.info('KunBox (Electron) started')
