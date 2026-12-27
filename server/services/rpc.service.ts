import https from 'https'
import { ConexaoDiscord, ErroRpc, type MotivoRpc } from './discord-ipc'
import { storage } from './storage.service'
import { taskManager } from './task-manager.service'
import { discord } from './discord.service'
import { logger } from '../core/logger'
import { config } from '../config'

let client: ConexaoDiscord | null = null
let idConectado = ''
let tentativa: { id: string; cancelar: AbortController; fim: Promise<boolean> } | null = null
let ultimaFalha = 0
let ultimoErro: MotivoRpc | null = null
let isActive = false
let appIconCache: string | null = null
let lastAppId: string | null = null
let startTimestamp: number | null = null

// App oficial do DiscGuard. Só vale enquanto o usuário não salvar outro ID em /rpc.
const DEFAULT_APP_ID = '1586588594569740360'
const DEFAULT_IMAGE = ''

/**
 * Busca o ícone da aplicação Discord pelo ID
 * @returns {Promise<string>} URL do ícone ou imagem padrão
 */
function fetchAppIcon(appId: string): Promise<string> {
  return new Promise((resolve) => {
    const url = `https://discord.com/api/v10/applications/${appId}/rpc`
    const req = https.get(url, { headers: { 'User-Agent': 'DiscGuard-RPC/1.0' }, timeout: 3000 }, (res) => {
      let data = ''
      res.on('data', (chunk) => (data += chunk))
      res.on('end', () => {
        try {
          if (res.statusCode === 200) {
            const appData = JSON.parse(data)
            if (appData.icon) {
              resolve(`https://cdn.discordapp.com/app-icons/${appId}/${appData.icon}.png`)
              return
            }
          }
        } catch {}
        resolve(DEFAULT_IMAGE)
      })
    })
    req.on('error', () => resolve(DEFAULT_IMAGE))
    req.on('timeout', () => { req.destroy(); resolve(DEFAULT_IMAGE) })
  })
}

export function fetchAppInfo(appId: string): Promise<{ name: string; icon: string | null }> {
  return new Promise((resolve) => {
    const url = `https://discord.com/api/v10/applications/${appId}/rpc`
    const req = https.get(url, { headers: { 'User-Agent': 'DiscGuard-RPC/1.0' }, timeout: 5000 }, (res) => {
      let data = ''
      res.on('data', (chunk) => (data += chunk))
      res.on('end', () => {
        try {
          if (res.statusCode === 200) {
            const appData = JSON.parse(data)
            resolve({
              name: appData.name || 'Unknown',
              icon: appData.icon ? `https://cdn.discordapp.com/app-icons/${appId}/${appData.icon}.png` : null,
            })
            return
          }
        } catch {}
        resolve({ name: 'Unknown', icon: null })
      })
    })
    req.on('error', () => resolve({ name: 'Unknown', icon: null }))
    req.on('timeout', () => { req.destroy(); resolve({ name: 'Unknown', icon: null }) })
  })
}

/** ID em uso: o que o usuário salvou ou, se estiver vazio, o do DiscGuard. */
export function idEmUso(): string {
  return storage.getSettings().rpc.applicationId?.trim() || DEFAULT_APP_ID
}

async function getTheme() {
  const settings = storage.getSettings()
  const rpc = settings.rpc
  const appId = idEmUso()

  let largeImage = rpc.imagemUrl
  if (!largeImage || largeImage.trim() === '') {
    if (lastAppId !== appId) {
      appIconCache = null
      lastAppId = appId
    }
    if (appIconCache) {
      largeImage = appIconCache
    } else {
      appIconCache = await fetchAppIcon(appId)
      largeImage = appIconCache
    }
  }

  const replaceVars = (text: string) => text.replace(/\{\{versao\}\}/gi, config.app.version)

  return {
    nome: rpc.nome || 'DiscGuard',
    estado: replaceVars(rpc.estado || ''),
    detalhes: replaceVars(rpc.detalhes || ''),
    imagemGrande: largeImage || DEFAULT_IMAGE,
    botoes: rpc.botoes || [],
  }
}

const MOTIVOS: Record<MotivoRpc, string> = {
  fechado: 'O Discord do computador está fechado',
  'id-invalido': 'O Discord não reconhece o ID da aplicação',
  'sem-conta': 'O Discord do computador está sem conta conectada',
  'sem-resposta': 'O Discord do computador não respondeu',
}

/**
 * Liga o Rich Presence. Reaproveita a conexão aberta e nunca faz duas ao mesmo tempo,
 * porque o Discord limita conexões novas.
 */
export function initRPC(): Promise<boolean> {
  if (storage.getSettings().rpc.desativado) return Promise.resolve(false)
  const id = idEmUso()
  if (client && idConectado === id) {
    if (!isActive) ativar()
    return Promise.resolve(true)
  }
  if (tentativa?.id === id) return tentativa.fim

  tentativa?.cancelar.abort()
  client?.fechar()
  client = null
  isActive = false
  const cancelar = new AbortController()
  const atual = { id, cancelar, fim: Promise.resolve(false) }
  tentativa = atual
  atual.fim = conectar(id, cancelar.signal).finally(() => { if (tentativa === atual) tentativa = null })
  return atual.fim
}

function ativar() {
  isActive = true
  startTimestamp = Date.now()
  updatePresence(lastPagePresence ?? {}).catch(() => {})
}

async function conectar(id: string, sinal: AbortSignal): Promise<boolean> {
  try {
    const nova = await ConexaoDiscord.abrir(id, sinal)
    if (sinal.aborted) {
      nova.fechar()
      return false
    }
    nova.aoFechar = () => {
      if (client !== nova) return
      logger.warn('RPC', 'O Discord encerrou o Rich Presence')
      client = null
      isActive = false
    }
    nova.aoErrar = (mensagem) => logger.warn('RPC', `O Discord recusou o status: ${mensagem}`)
    client = nova
    idConectado = id
    appIconCache = null
    ultimoErro = null
    logger.success('RPC', 'Rich Presence conectado')
    // Pode ter sido desligado enquanto esperava: guarda a conexão sem mostrar nada.
    if (storage.getSettings().rpc.desativado) return false
    ativar()
    return true
  } catch (e) {
    if (sinal.aborted) return false
    const motivo = e instanceof ErroRpc ? e.motivo : 'sem-resposta'
    if (motivo !== ultimoErro) logger.warn('RPC', MOTIVOS[motivo])
    ultimoErro = motivo
    ultimaFalha = Date.now()
    return false
  }
}

const PAUSA_APOS_FALHA = 60_000

/** Tentativa automática, ao trocar de tela. Não insiste no que só o usuário resolve. */
function tentarSozinho() {
  if (ultimoErro === 'id-invalido') return
  if (ultimoErro && ultimoErro !== 'fechado' && Date.now() - ultimaFalha < PAUSA_APOS_FALHA) return
  initRPC().catch(() => {})
}

export async function updatePresence(presence: {
  details?: string
  state?: string
  largeImageKey?: string
  largeImageText?: string
  smallImageKey?: string
  smallImageText?: string
} = {}): Promise<void> {
  const settings = storage.getSettings()
  if (settings.rpc.desativado) return

  if (!client || !isActive) {
    tentarSozinho()
    return
  }

  try {
    const theme = await getTheme()

    let smallImage: string | undefined = presence.smallImageKey
    let smallText: string | undefined = presence.smallImageText
    if (!smallImage) {
      try {
        const me = discord.getMe()
        if (me.avatar && me.id) {
          const ext = me.avatar.startsWith('a_') ? 'gif' : 'png'
          smallImage = `https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.${ext}?size=128`
          smallText = smallText || me.username
        }
      } catch {
        const tokens = storage.getTokens()
        const active = tokens.find(t => t.status === 'valid' && t.user?.avatar)
        if (active?.user) {
          const { id, avatar, username } = active.user
          if (avatar) {
            const ext = avatar.startsWith('a_') ? 'gif' : 'png'
            smallImage = `https://cdn.discordapp.com/avatars/${id}/${avatar}.${ext}?size=128`
            smallText = smallText || username
          }
        }
      }
    }

    const botoes = theme.botoes.filter(b => b.label && b.url).slice(0, 2)
    if (!isActive) return
    client?.mostrar({
      state: presence.state || theme.estado || undefined,
      details: presence.details || theme.detalhes || undefined,
      timestamps: startTimestamp ? { start: startTimestamp } : undefined,
      assets: {
        large_image: presence.largeImageKey || theme.imagemGrande || undefined,
        large_text: presence.largeImageText || theme.nome,
        small_image: smallImage || undefined,
        small_text: smallText || undefined,
      },
      buttons: botoes.length > 0 ? botoes.map(({ label, url }) => ({ label, url })) : undefined,
      instance: false,
    })
  } catch (e) {
    logger.warn('RPC', `Não deu para atualizar o status: ${e instanceof Error ? e.message : e}`)
  }
}

/** Apaga o status do perfil e mantém a conexão, para religar na hora. */
export function desligarRPC() {
  client?.mostrar(null)
  isActive = false
  startTimestamp = null
  ultimoErro = null
}

/** Reenvia o status; se a conexão caiu, conecta de novo. */
export function restartRPC(): Promise<boolean> {
  isActive = false
  ultimoErro = null
  return initRPC()
}

export function isRPCActive(): boolean {
  return isActive
}

export function getStatus() {
  return {
    active: isActive,
    conectando: !isActive && tentativa !== null && !storage.getSettings().rpc.desativado,
    erro: isActive || tentativa ? null : ultimoErro,
    startedAt: startTimestamp ? new Date(startTimestamp).toISOString() : null,
  }
}

const PAGE_PRESENCE: Record<string, { details: string; state?: string }> = {
  '/': { details: 'Início', state: 'No painel' },
  '/analytics': { details: 'Analytics', state: 'Analisando estatísticas' },
  '/limpar-dm': { details: 'Limpar DM', state: 'Gerenciando mensagens' },
  '/limpar-dm-amigos': { details: 'Limpar DM Amigos', state: 'Limpeza de DMs de amigos' },
  '/limpar-dms': { details: 'Limpar DMs', state: 'Limpeza em massa' },
  '/backups': { details: 'Backups', state: 'Visualizando backups' },
  '/configuracoes': { details: 'Configurações', state: 'Ajustando configurações' },
  '/rpc': { details: 'Rich Presence', state: 'Configurando RPC' },
  '/fechar-dms': { details: 'Fechar DMs', state: 'Gerenciando DMs' },
  '/remover-amigos': { details: 'Remover Amigos', state: 'Lista de amigos' },
  '/sair-servidores': { details: 'Sair Servidores', state: 'Gerenciando servidores' },
  '/clonar-servidor': { details: 'Clonar Servidor', state: 'Clonagem de servidor' },
  '/scraper-icones': { details: 'Scraper Ícones', state: 'Coletando imagens' },
  '/analise-package': { details: 'Análise de Package', state: 'Analisando pacote de dados' },
  '/limpar-package': { details: 'Limpar Package', state: 'Limpando dados exportados' },
  '/abrir-dms': { details: 'Abrir DMs', state: 'Abrindo conversas' },
  '/prefix-commands': { details: 'Comandos Prefix', state: 'Gerenciando comandos' },
  '/farm-call': { details: 'Farm Call', state: 'Preparando farm' },
  '/elevador': { details: 'Elevador', state: 'Ferramenta de call' },
  '/coleira': { details: 'Coleira', state: 'Ferramenta de call' },
  '/proteger-user': { details: 'Proteger User', state: 'Proteção anti-mute/deaf' },
  '/desconectar-call': { details: 'Desconectar Call', state: 'Ferramenta de call' },
  '/mutar-call': { details: 'Mutar Call', state: 'Ferramenta de call' },
  '/ensurdecer-call': { details: 'Ensurdecer Call', state: 'Ferramenta de call' },
  '/mover-call': { details: 'Mover Call', state: 'Ferramenta de call' },
  '/listar-call': { details: 'Listar Call', state: 'Visualizando membros' },
  '/tasks': { details: 'Gerenciador de Tasks', state: 'Monitorando tarefas' },
  '/monitoramento': { details: 'Monitoramento', state: 'Monitorando usuários' },
  '/monitoramento/config': { details: 'Config Monitoramento', state: 'Configurando tokens' },
}

const MONITORING_USER_PAGES: Record<string, { details: string; state: string }> = {
  '': { details: 'Monitoramento', state: 'Visão geral do usuário' },
  '/calls': { details: 'Monitoramento', state: 'Histórico de calls' },
  '/mensagens': { details: 'Monitoramento', state: 'Mensagens do usuário' },
  '/deletadas': { details: 'Monitoramento', state: 'Mensagens deletadas' },
  '/mencoes': { details: 'Monitoramento', state: 'Menções do usuário' },
  '/midia': { details: 'Monitoramento', state: 'Mídia do usuário' },
  '/interacoes': { details: 'Monitoramento', state: 'Interações do usuário' },
}

export async function updatePagePresence(page: string): Promise<void> {
  let mapped = PAGE_PRESENCE[page]

  if (!mapped && page.startsWith('/monitoramento/u/')) {
    const subPath = page.replace(/^\/monitoramento\/u\/[^/]+/, '')
    mapped = MONITORING_USER_PAGES[subPath] || { details: 'Monitoramento', state: 'Monitorando usuário' }
  }

  mapped = mapped || { details: 'Navegando Pelo Menu', state: undefined }
  lastPagePresence = mapped
  await updatePresence({ details: mapped.details, state: mapped.state })
}

let lastPagePresence: { details: string; state?: string } | null = null

export function getLastPagePresence() {
  return lastPagePresence
}

function setupTaskListeners() {
  taskManager.on('task:progress', async (data: { taskId: string; progress: number; total: number; message?: string; tool: string; phase?: string }) => {
    if (!client || !isActive) return
    const settings = storage.getSettings()
    if (settings.rpc.desativado) return

    const { tool, phase, progress, total, message } = data
    const pct = total > 0 ? Math.round((progress / total) * 100) : 0

    let details: string | undefined
    let state: string | undefined
    let largeImageKey: string | undefined
    let largeImageText: string | undefined
    let smallImageKey: string | undefined
    let smallImageText: string | undefined

    if (tool === 'limpar-dm') {
      if (phase === 'fetching') {
        details = `Buscando mensagens: ${progress}`
      } else if (phase === 'deleting') {
        details = `Apagando mensagens: ${progress}/${total}`
        state = `${pct}%`
      }
    } else if (tool === 'backup') {
      if (phase === 'backup') {
        details = `Buscando mensagens: ${progress}`
      } else if (phase === 'backup-media') {
        details = `Processando anexos: ${progress}/${total}`
      } else if (phase === 'backup-saving') {
        details = `Backup criado: ${progress} mensagens`
      }
    } else if (tool === 'fechar-dms') {
      details = `Fechando DMs ${progress}/${total} [${pct}%]`
    } else if (tool === 'remover-amigos') {
      details = `Removendo amigos ${progress}/${total} [${pct}%]`
    } else if (tool === 'limpar-dm-amigos') {
      const extra = (data as any).extra
      const friendName = extra?.currentDm || ''
      if (phase === 'backup' || phase === 'backup-media' || phase === 'backup-saving') {
        details = `Backup DM: ${friendName}`
        state = `Amigo ${(extra?.dmIndex ?? 0) + 1}/${extra?.totalDms ?? '?'}`
      } else if (phase === 'fetching') {
        details = `Buscando msgs: ${friendName}`
        state = `Amigo ${(extra?.dmIndex ?? 0) + 1}/${extra?.totalDms ?? '?'}`
      } else if (phase === 'deleting') {
        details = `Apagando: ${friendName} ${progress}/${total}`
        state = `${pct}% — Amigo ${(extra?.dmIndex ?? 0) + 1}/${extra?.totalDms ?? '?'}`
      }
    } else if (tool === 'remover-servidores') {
      details = `Removendo servidores ${progress}/${total} [${pct}%]`
    } else if (tool === 'clonar-servidor') {
      const task = taskManager.getTask(data.taskId)
      const sourceGuildIcon = (task?.config as any)?.sourceGuildIcon
      const sourceGuildName = (task?.config as any)?.sourceGuildName
      details = 'Clonando servidor'
      state = message || 'Preparando...'
      if (sourceGuildIcon) {
        smallImageKey = sourceGuildIcon
        smallImageText = sourceGuildName
      }
    } else if (tool === 'scraper-icons') {
      details = 'Scraper de Icons'
      if (phase === 'collecting') {
        state = `${progress} imagens coletadas`
      } else if (phase === 'sending') {
        state = `${progress}/${total} enviadas`
      } else {
        state = message || 'Coletando imagens...'
      }
    } else if (tool === 'limpar-dms-abertas') {
      details = `Apagando ${progress}/${total} [${pct}%]`
      state = `${progress}/${total}`
    } else if (tool === 'call-utils') {
      const task = taskManager.getTask(data.taskId)
      const subAction = (task?.config as any)?.subAction
      if (subAction === 'farm-hours') {
        const channelName = (task?.config as any)?.channelName || 'call'
        const guildName = (task?.config as any)?.guildName || 'servidor'
        const guildIcon = (task?.config as any)?.guildIcon
        details = `Farmando em: ${channelName}`
        state = guildName
        if (guildIcon) {
          largeImageKey = guildIcon
          largeImageText = guildName
        }
      } else if (subAction === 'elevator') {
        const username = (task?.config as any)?.username || 'user'
        details = `Elevador: ${progress} movimentos`
        state = `Movendo ${username}`
      } else if (subAction === 'leash') {
        const usernames = (task?.config as any)?.usernames || []
        const guildIcon = (task?.config as any)?.guildIcon
        const guildName = (task?.config as any)?.guildName
        details = `Coleira: ${progress} puxadas`
        state = `${usernames.length} usuário(s) na coleira`
        if (guildIcon) {
          smallImageKey = guildIcon
          smallImageText = guildName
        }
      } else if (subAction === 'protect') {
        const usernames = (task?.config as any)?.usernames || []
        const guildIcon = (task?.config as any)?.guildIcon
        const guildName = (task?.config as any)?.guildName
        details = `Proteções: ${progress}`
        state = `Protegendo ${usernames.length} usuário(s)`
        if (guildIcon) {
          smallImageKey = guildIcon
          smallImageText = guildName
        }
      } else {
        details = 'Call Utils'
        state = message || undefined
      }
    } else if (tool === 'prefix-commands') {
      details = message || 'Comandos Prefix'
      state = 'Comando executado'
    } else if (tool === 'limpar-package') {
      details = `Package - ${pct}%`
      state = `${progress}/${total} DMs processadas`
    } else if (tool === 'abrir-dms') {
      details = `Abrir DMs - ${pct}%`
      state = `${progress}/${total} DMs abertas`
    } else if (tool === 'package-analytics') {
      const phaseLabels: Record<string, string> = {
        starting: 'Preparando análise',
        account: 'Lendo conta',
        servers: 'Servidores',
        messages: 'Mensagens',
        activity: 'Atividade',
        finishing: 'Finalizando',
      }
      const msgs = Number((data as any).messagesParsed ?? 0)
      const label = phaseLabels[phase || ''] || 'Analisando'
      details = `Análise de Package - ${pct}%`
      state = msgs > 0 ? `${label} · ${msgs.toLocaleString('pt-BR')} msgs` : label
    }

    if (details) {
      await updatePresence({ details, state, largeImageKey, largeImageText, smallImageKey, smallImageText })
    }
  })

  const restorePresence = async () => {
    if (!client || !isActive) return
    setTimeout(async () => {
      const running = taskManager.getRunningTasks()
      if (running.length === 0) {
        await updatePresence({ details: 'No menu principal' })
      }
    }, 1500)
  }

  taskManager.on('task:completed', restorePresence)
  taskManager.on('task:error', restorePresence)
  taskManager.on('task:cancelled', restorePresence)
}

setupTaskListeners()
