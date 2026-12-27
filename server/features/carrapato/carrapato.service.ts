import { discord } from '../../services/discord.service'
import { taskManager } from '../../services/task-manager.service'
import { wsManager } from '../../core/websocket'
import { logger } from '../../core/logger'
import { stats } from '../../services/stats.service'
import type { CarrapatoConfig } from '../../../src/types/tools'

interface ActiveCarrapatoTask {
  taskId: string
  cleanup: () => Promise<void>
}

const activeCarrapatoTasks = new Map<string, ActiveCarrapatoTask>()

export async function stopCarrapatoTask(taskId: string): Promise<boolean> {
  for (const [key, t] of activeCarrapatoTasks) {
    if (t.taskId === taskId) {
      await t.cleanup()
      activeCarrapatoTasks.delete(key)
      return true
    }
  }
  return false
}

/**
 * Carrapato: a conta selecionada entra no canal de voz em que o alvo está
 * e segue o alvo sempre que ele troca de canal (inverso da Coleira).
 * Só escuta eventos do gateway — nada de polling.
 */
export async function carrapato(cfg: CarrapatoConfig) {
  const client = discord.getActiveClient()
  const guild = client.guilds.cache.get(cfg.guildId)
  if (!guild) throw Object.assign(new Error('Servidor não encontrado'), { statusCode: 400 })

  const alvo = await guild.members.fetch(cfg.userId).catch(() => null)
  if (!alvo) throw Object.assign(new Error('Usuário não encontrado no servidor'), { statusCode: 400 })
  if (alvo.id === client.user.id) {
    throw Object.assign(new Error('Escolha outra pessoa — esta é a conta do painel'), { statusCode: 400 })
  }

  const guildIcon = guild.iconURL?.({ format: 'png', size: 128 }) || null
  const avatarUrl = alvo.user.displayAvatarURL?.({ format: 'png', size: 128 }) || null
  const chave = `carrapato-${cfg.guildId}-${cfg.userId}`
  const existente = activeCarrapatoTasks.get(chave)
  if (existente) await existente.cleanup()

  const task = taskManager.createTask('carrapato', {
    ...(cfg as unknown as Record<string, unknown>),
    guildName: guild.name,
    guildIcon,
    username: alvo.user.tag,
    avatarUrl,
  })
  const controller = taskManager.startTask(task.id)
  if (!controller) throw new Error('Falha ao iniciar task')

  let deveContinuar = true
  let canalAtual: string | null = guild.members.me?.voice?.channelId || null
  let ultimoJoin = 0
  let trocas = 0
  let tentativasReentrada = 0
  let avisouSemPermissao = false
  let pendingJoin: ReturnType<typeof setTimeout> | null = null
  let pendingRejoin: ReturnType<typeof setTimeout> | null = null
  const iniciou = Date.now()

  const nomeCanal = (id: string | null) => {
    if (!id) return 'fora de call'
    return client.channels.cache.get(id)?.name || 'call'
  }

  const canalDoAlvo = (): string | null => {
    const emCache = guild.members.cache.get(alvo.id)
    return emCache?.voice?.channelId || alvo.voice?.channelId || null
  }

  const reportar = () => {
    const onde = canalAtual ? `em ${nomeCanal(canalAtual)}` : 'fora de call'
    taskManager.updateProgress(task.id, trocas, 0, `Carrapato: seguindo ${alvo.user.tag} — você ${onde} (${trocas} ${trocas === 1 ? 'troca' : 'trocas'})`)
  }

  const avisar = (mensagem: string) => {
    wsManager.broadcast('tool:warning', { taskId: task.id, tool: 'carrapato', message: mensagem })
    logger.warn('Carrapato', mensagem)
  }

  const entrarNoCanal = (channelId: string): boolean => {
    const canal = client.channels.cache.get(channelId)
    if (!canal || canal.type !== 'GUILD_VOICE') return false

    const me = guild.members.me
    if (me && canal.permissionsFor && !canal.permissionsFor(me)?.has('CONNECT')) {
      if (!avisouSemPermissao) {
        avisouSemPermissao = true
        avisar('Sem permissão para entrar no canal de voz do alvo.')
      }
      return false
    }

    client.ws.broadcast({
      op: 4,
      d: {
        guild_id: guild.id,
        channel_id: channelId,
        self_mute: false,
        self_deaf: false,
        self_video: false,
      },
    })
    ultimoJoin = Date.now()
    canalAtual = channelId
    return true
  }

  // Se o alvo for arrastado por vários canais em sequência, entra só no último.
  const seguirAlvo = (channelId: string) => {
    if (pendingJoin) clearTimeout(pendingJoin)
    const espera = Math.max(700, 1500 - (Date.now() - ultimoJoin))
    pendingJoin = setTimeout(() => {
      pendingJoin = null
      if (!deveContinuar) return
      if (canalAtual === channelId) return
      if (entrarNoCanal(channelId)) {
        trocas++
        tentativasReentrada = 0
        reportar()
      }
    }, espera)
  }

  const voiceListener = (oldState: any, newState: any) => {
    if (!deveContinuar) return
    if (newState.guild?.id !== guild.id) return

    const quem = newState.member?.id || newState.id

    if (quem === client.user.id) {
      canalAtual = newState.channelId || null
      // Conta tirada da call com o alvo ainda em uma: tenta voltar, com limite.
      if (!newState.channelId && oldState.channelId) {
        const canalAlvo = canalDoAlvo()
        if (!canalAlvo) return
        if (tentativasReentrada >= 3) {
          if (tentativasReentrada === 3) {
            tentativasReentrada = 4
            avisar('A conta foi removida da call várias vezes — reentrada automática pausada até o alvo trocar de canal.')
          }
          return
        }
        tentativasReentrada++
        if (pendingRejoin) clearTimeout(pendingRejoin)
        pendingRejoin = setTimeout(() => {
          pendingRejoin = null
          if (!deveContinuar || canalAtual) return
          if (canalDoAlvo() !== canalAlvo) return
          if (entrarNoCanal(canalAlvo)) reportar()
        }, 4000)
      }
      return
    }

    if (quem !== alvo.id) return
    if (oldState.channelId === newState.channelId) return

    if (newState.channelId) {
      tentativasReentrada = 0
      seguirAlvo(newState.channelId)
    } else if (pendingJoin) {
      clearTimeout(pendingJoin)
      pendingJoin = null
    }
  }

  const cleanup = async () => {
    deveContinuar = false
    if (pendingJoin) clearTimeout(pendingJoin)
    if (pendingRejoin) clearTimeout(pendingRejoin)
    client.off('voiceStateUpdate', voiceListener)
    if (canalAtual) {
      client.ws.broadcast({
        op: 4,
        d: { guild_id: guild.id, channel_id: null, self_mute: false, self_deaf: false },
      })
      canalAtual = null
    }
    stats.recordAction('carrapato', Math.floor((Date.now() - iniciou) / 1000), {
      action: 'carrapato',
      target: alvo.user.tag,
      changes: trocas,
    })
    if (!taskManager.isAborted(task.id)) {
      taskManager.completeTask(task.id)
    }
    activeCarrapatoTasks.delete(chave)
    logger.info('Carrapato', `Carrapato encerrado para ${alvo.user.tag}`)
  }

  client.on('voiceStateUpdate', voiceListener)
  activeCarrapatoTasks.set(chave, { taskId: task.id, cleanup })

  const canalInicial = canalDoAlvo()
  if (canalInicial) {
    if (entrarNoCanal(canalInicial)) {
      trocas++
      reportar()
    }
  } else {
    taskManager.updateProgress(task.id, 0, 0, `Carrapato aguardando — ${alvo.user.tag} não está em call`)
  }

  logger.info('Carrapato', `Carrapato ativo em ${guild.name} seguindo ${alvo.user.tag}`)
  return {
    taskId: task.id,
    username: alvo.user.tag,
    userId: alvo.id,
    guildName: guild.name,
    guildIcon,
    avatarUrl,
    channelId: canalInicial,
  }
}
