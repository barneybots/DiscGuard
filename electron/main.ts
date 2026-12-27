import { app, BrowserWindow, ipcMain, dialog, Notification, nativeImage, shell, Tray, screen, clipboard, session } from 'electron'
import path from 'path'
import { alturaBandeja, htmlBandeja, LARGURA, nomeTarefa, porcentagemTarefa, type DadosBandeja } from './bandeja'

let mainWindow: BrowserWindow | null = null
let apiServer: any = null
let tray: Tray | null = null
let trayPopup: BrowserWindow | null = null
let isQuitting = false
let minimizeToTray = false
let trayTaskData: DadosBandeja = { tasks: [], monitoredUsers: 0, activeSessions: 0, connectedTokens: 0, totalTokens: 0 }

const isDev = !app.isPackaged
if (app.isPackaged && !process.env.NODE_ENV) {
  process.env.NODE_ENV = 'production'
}
const ENDERECO = isDev ? 'http://localhost:3000' : 'http://127.0.0.1:3777'
const publicPath = path.join(app.getAppPath(), 'public')
const appIcon = path.join(publicPath, 'icon.ico')
const notifIcon = path.join(publicPath, 'icon.png')

app.setName('DiscGuard')
if (process.platform === 'win32') {
  app.setAppUserModelId('DiscGuard')
}

const gotTheLock = app.requestSingleInstanceLock()
if (!gotTheLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (!mainWindow.isVisible()) mainWindow.show()
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })
}

/**
 * Cria a janela principal do Electron com preload, CSP e loading screen
 */
async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    frame: false,
    backgroundColor: '#07080a',
    icon: appIcon,
    show: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })

  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: ['https://*.imgur.com/*', 'https://*.discord.com/*', 'https://*.discordapp.com/*'] },
    (details, callback) => {
      details.requestHeaders['Referer'] = 'https://discord.com/'
      callback({ requestHeaders: details.requestHeaders })
    },
  )

  if (!isDev) {
    mainWindow.webContents.on('before-input-event', (_e, input) => {
      const blocked =
        input.key === 'F12' ||
        (input.control && input.shift && ['I', 'i', 'J', 'j', 'C', 'c'].includes(input.key)) ||
        (input.control && ['U', 'u'].includes(input.key)) ||
        (input.control && input.shift && ['R', 'r'].includes(input.key))
      if (blocked) _e.preventDefault()
    })
  }

  if (isDev) mainWindow.webContents.openDevTools({ mode: 'detach' })
  else session.defaultSession.clearCache()
  mainWindow.loadFile(path.join(publicPath, 'loading.html')).catch(() => {})

  const allowedOrigins = ['http://localhost:3000', 'http://127.0.0.1:3000', 'http://127.0.0.1:3777', 'http://localhost:3777']
  mainWindow.webContents.on('will-navigate', (e, url) => {
    const parsed = new URL(url)
    if (!allowedOrigins.includes(parsed.origin)) {
      e.preventDefault()
      shell.openExternal(url)
    }
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://localhost:') || url.startsWith('http://127.0.0.1:')) {
      return { action: 'allow' }
    }
    shell.openExternal(url)
    return { action: 'deny' }
  })

  // Sem isto, uma falha de carregamento deixava a janela preta para sempre.
  mainWindow.webContents.on('did-fail-load', (_e, codigo, descricao, url, principal) => {
    const cancelado = codigo === -3
    if (principal && !cancelado && url.startsWith('http')) mostrarFalha(descricao)
  })
  mainWindow.webContents.on('did-navigate', (_e, url) => {
    if (vigia && url.startsWith(ENDERECO)) clearTimeout(vigia)
  })
  mainWindow.webContents.on('render-process-gone', (_e, detalhes) => {
    if (detalhes.reason !== 'clean-exit') mostrarFalha(detalhes.reason)
  })

  mainWindow.on('close', (e) => {
    if (!isQuitting && minimizeToTray) {
      e.preventDefault()
      mainWindow?.hide()
    }
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

const TENTATIVAS = 5
const ESPERA_TENTATIVA = 10_000
let vigia: ReturnType<typeof setTimeout> | null = null

/**
 * Abre o painel e confere se ele respondeu. Quando a rede do Electron trava ao ligar,
 * a página fica pendurada sem dar erro; aí tenta de novo e, no fim, mostra o aviso.
 */
function carregarPainel(tentativa = 1) {
  if (vigia) clearTimeout(vigia)
  mainWindow?.loadURL(ENDERECO).catch(() => {})
  vigia = setTimeout(() => {
    if (tentativa < TENTATIVAS) carregarPainel(tentativa + 1)
    else mostrarFalha('O painel demorou demais para responder')
  }, ESPERA_TENTATIVA)
}

function mostrarFalha(motivo: string) {
  if (vigia) clearTimeout(vigia)
  mainWindow?.loadFile(path.join(publicPath, 'falha.html'), { query: { motivo } }).catch(() => {})
}

/**
 * Inicia o servidor Express embutido (API + WebSocket)
 */
async function startServer() {
  await new Promise(resolve => setTimeout(resolve, 100))
  const { createApiServer } = require('../server')
  const novo = createApiServer()
  await novo.start()
  apiServer = novo
  subscribeToServerEvents()
}

/**
 * Aguarda o servidor ficar saudável e carrega a URL principal na janela
 */
async function waitForServerAndLoad() {
  const url = 'http://127.0.0.1:3777/health'
  const maxAttempts = 20
  for (let i = 0; i < maxAttempts; i++) {
    try {
      const { net } = await import('electron')
      const response = await net.fetch(url, { signal: AbortSignal.timeout(2000) })
      if (response.ok) break
    } catch {}
    await new Promise((r) => setTimeout(r, 100))
  }
  carregarPainel()
}

/** Liga o servidor, se ainda não estiver ligado, e abre o painel. */
async function abrirPainel() {
  try {
    if (!apiServer) await startServer()
  } catch (e) {
    mostrarFalha(e instanceof Error ? e.message : String(e))
    return
  }
  if (isDev) carregarPainel()
  else await waitForServerAndLoad()
}

ipcMain.handle('window:minimize', () => mainWindow?.minimize())
ipcMain.handle('window:maximize', () => {
  if (mainWindow?.isMaximized()) {
    mainWindow.unmaximize()
  } else {
    mainWindow?.maximize()
  }
})
ipcMain.handle('window:close', () => {
  if (minimizeToTray) {
    mainWindow?.hide()
  } else {
    app.quit()
  }
})
ipcMain.handle('window:tentarDeNovo', abrirPainel)
ipcMain.handle('window:isMaximized', () => mainWindow?.isMaximized())

ipcMain.handle('app:getVersion', () => app.getVersion())
ipcMain.handle('app:getPath', (_e, name: string) => app.getPath(name as Parameters<typeof app.getPath>[0]))
ipcMain.handle('app:quit', () => app.quit())
ipcMain.handle('app:getDataPath', () => app.getPath('userData'))

ipcMain.handle('dialog:openDirectory', async () => {
  if (!mainWindow) return null
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory', 'createDirectory'],
  })
  if (result.canceled || result.filePaths.length === 0) return null
  return result.filePaths[0]
})

ipcMain.handle('dialog:openFile', async (_e, filters?: Array<{ name: string; extensions: string[] }>) => {
  if (!mainWindow) return null
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    filters: filters || [],
  })
  if (result.canceled || result.filePaths.length === 0) return null
  return result.filePaths[0]
})

ipcMain.handle('notification:show', async (_e, opts: { title: string; body: string; icon?: string }) => {
  if (!Notification.isSupported()) return

  let icon: Electron.NativeImage | string = notifIcon
  if (opts.icon) {
    try {
      const { net } = await import('electron')
      const response = await net.fetch(opts.icon)
      const buffer = Buffer.from(await response.arrayBuffer())
      const img = nativeImage.createFromBuffer(buffer)
      if (!img.isEmpty()) icon = img
    } catch {}
  }

  new Notification({ title: opts.title, body: opts.body, icon }).show()
})

ipcMain.handle('shell:openPath', (_e, filePath: string) => shell.openPath(filePath))
ipcMain.handle('shell:showItemInFolder', (_e, filePath: string) => shell.showItemInFolder(filePath))
ipcMain.handle('shell:openExternal', (_e, url: string) => shell.openExternal(url))
ipcMain.handle('clipboard:writeText', (_e, text: string) => clipboard.writeText(text))

function carregarBandeja(animar: boolean) {
  const icone = nativeImage.createFromPath(notifIcon).resize({ width: 56, height: 56, quality: 'best' }).toDataURL()
  trayPopup?.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(htmlBandeja(trayTaskData, icone, app.getVersion(), animar))}`)
}

function refreshTrayPopup() {
  if (!trayPopup?.isVisible()) return
  // A lista muda de altura: mantém o lado encostado na barra de tarefas.
  const { x, y, width, height } = trayPopup.getBounds()
  const nova = alturaBandeja(trayTaskData)
  const noTopo = y < screen.getDisplayNearestPoint({ x, y }).workArea.height / 2
  if (nova !== height) trayPopup.setBounds({ x, y: noTopo ? y : y + height - nova, width, height: nova })
  carregarBandeja(false)
}

function updateTrayTooltip() {
  if (!tray) return
  const d = trayTaskData
  const running = d.tasks.filter(t => t.status === 'running')
  const parts = ['DiscGuard']
  if (d.monitoredUsers > 0) parts.push(`Monitorados: ${d.monitoredUsers}`)
  if (d.activeSessions > 0) parts.push(`Em call: ${d.activeSessions}`)
  for (const t of running) parts.push(`${nomeTarefa(t)}: ${t.total > 0 ? `${porcentagemTarefa(t)}%` : 'rodando'}`)
  tray.setToolTip(parts.join('\n'))
}

function showTrayPopup(trayBounds: Electron.Rectangle) {
  const popupW = LARGURA
  const popupH = alturaBandeja(trayTaskData)

  const display = screen.getDisplayNearestPoint({ x: trayBounds.x, y: trayBounds.y })
  const taskbarAtTop = trayBounds.y < display.workArea.y + display.workArea.height / 2

  const x = Math.round(trayBounds.x + trayBounds.width / 2 - popupW / 2)
  const y = taskbarAtTop
    ? Math.round(trayBounds.y + trayBounds.height + 4)
    : Math.round(trayBounds.y - popupH - 4)

  if (!trayPopup) {
    trayPopup = new BrowserWindow({
      width: popupW,
      height: popupH,
      x, y,
      frame: false,
      transparent: true,
      resizable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      show: false,
      webPreferences: {
        contextIsolation: false,
        nodeIntegration: true,
      },
    })

    carregarBandeja(true)
    trayPopup.on('blur', () => trayPopup?.hide())
    trayPopup.on('closed', () => { trayPopup = null })
  } else {
    trayPopup.setSize(popupW, popupH)
    trayPopup.setPosition(x, y)
    carregarBandeja(true)
  }

  trayPopup.show()
  trayPopup.focus()
}

ipcMain.on('tray-action', (_e, action: string) => {
  trayPopup?.hide()
  if (action === 'show') {
    mainWindow?.show()
    mainWindow?.focus()
  } else if (action === 'quit') {
    isQuitting = true
    app.quit()
  }
})

function createTray() {
  tray = new Tray(appIcon)
  tray.setToolTip('DiscGuard')

  tray.on('click', () => {
    mainWindow?.show()
    mainWindow?.focus()
  })

  tray.on('right-click', (_e, bounds) => {
    if (trayPopup?.isVisible()) {
      trayPopup.hide()
      return
    }
    showTrayPopup(bounds)
  })
}

function syncMinimizeToTray() {
  const fetchSetting = async () => {
    try {
      const { net } = await import('electron')
      const res = await net.fetch('http://127.0.0.1:3777/api/settings')
      if (res.ok) {
        const json = (await res.json()) as any
        const newValue = !!json?.data?.general?.minimizeToTray
        if (newValue !== minimizeToTray) {
          minimizeToTray = newValue
          if (minimizeToTray && !tray) {
            createTray()
          } else if (!minimizeToTray && tray) {
            tray.destroy()
            tray = null
          }
        }
      }
    } catch {}
  }
  fetchSetting()
  setInterval(fetchSetting, 5000)
}

app.whenReady().then(async () => {
  await createWindow()

  await new Promise<void>((resolve) => {
    if (mainWindow?.webContents) {
      mainWindow.webContents.once('did-finish-load', () => resolve())
    }
    setTimeout(resolve, 300)
  })

  await abrirPainel()
  syncMinimizeToTray()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

function subscribeToServerEvents() {
  if (!apiServer) return

  const tm = apiServer.taskManager
  const ms = apiServer.monitoringService

  function syncTasks() {
    trayTaskData.tasks = tm.getAllTasks().map((t: any) => {
      const lastResult = t.results.length > 0 ? t.results[t.results.length - 1] : null
      return {
        id: t.id,
        tool: t.tool,
        status: t.status,
        progress: t.progress,
        total: t.total,
        phase: (t as any).phase,
        lastMessage: lastResult?.message,
        subAction: (t.config as any)?.subAction,
      }
    })
    updateTrayTooltip()
    refreshTrayPopup()
  }

  function syncMonitoring() {
    try {
      const status = ms.getStatus()
      trayTaskData.monitoredUsers = status.monitoredUsers
      trayTaskData.activeSessions = status.activeSessions
      trayTaskData.connectedTokens = status.connectedTokens
      trayTaskData.totalTokens = status.totalTokens
    } catch {}
    updateTrayTooltip()
    refreshTrayPopup()
  }

  tm.on('task:created', syncTasks)
  tm.on('task:started', syncTasks)
  tm.on('task:progress', syncTasks)
  tm.on('task:completed', syncTasks)
  tm.on('task:error', syncTasks)
  tm.on('task:cancelled', syncTasks)
  tm.on('task:paused', syncTasks)
  tm.on('task:resumed', syncTasks)

  ms.on('session:start', syncMonitoring)
  ms.on('session:end', syncMonitoring)
  ms.on('token:status', syncMonitoring)
  ms.on('user:added', syncMonitoring)
  ms.on('user:removed', syncMonitoring)

  setTimeout(syncMonitoring, 3000)
}

app.on('before-quit', async (e) => {
  if (isQuitting) return
  e.preventDefault()
  isQuitting = true
  if (tray) {
    tray.destroy()
    tray = null
  }
  try {
    if (apiServer) await apiServer.stop()
  } catch {}
  app.exit(0)
})

app.on('window-all-closed', () => {
  if (!minimizeToTray) {
    app.quit()
  }
})
