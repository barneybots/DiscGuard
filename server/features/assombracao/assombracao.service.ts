import { discord } from '../../services/discord.service'
import { taskManager } from '../../services/task-manager.service'
import { wsManager } from '../../core/websocket'
import { logger } from '../../core/logger'
import { stats } from '../../services/stats.service'
import type { AssombracaoConfig } from '../../../src/types/tools'

interface ActiveAssombracaoTask {
  taskId: string
  cleanup: () => Promise<void>
}

const activeAssombracaoTasks = new Map<string, ActiveAssombracaoTask>()

export async function stopAssombracaoTask(taskId: string): Promise<boolean> {
  for (const [key, t] of activeAssombracaoTasks) {
    if (t.taskId === taskId) {
      await t.cleanup()
      activeAssombracaoTasks.delete(key)
      return true
    }
  }
  return false
}

/** O indicador de digitação dura ~10s no Discord; 8s renova sem lacuna nem excesso. */
const INTERVALO_TYPING_MS = 8000

/**
 * Assombração: acende o "está digitando…" em uma DM ou canal de texto,
 * sem enviar mensagem nenhuma. A cada 8s renova o indicador.
 */
export async function assombracao(cfg: AssombracaoConfig) {
  const client = discord.getActiveClient()

  let canalId: string
  let alvoNome: string
  let canalNome: string
  let guildName: string | null = null
  let avatarUrl: string | null = null

  if (cfg.mode === 'dm') {
    const userId = cfg.userId?.trim()
    if (!userId) throw Object.assign(new Error('Informe o ID do usuário'), { statusCode: 400 })

    const user = await client.users.fetch(userId).catch(() => null)
    if (!user) throw Object.assign(new Error('Usuário não encontrado'), { statusCode: 400 })
    if (user.id === client.user.id) {
      throw Object.assign(new Error('Escolha outra pessoa — esta é a conta do painel'), { statusCode: 400 })
    }

    let dmData: any
    try {
      dmData = await client.api.users(client.user.id).channels.post({
        data: { recipients: [user.id] },
      })
    } catch (err: any) {
      const status = err?.httpStatus || err?.status || 0
      if (status === 403 || /cannot send messages|50007/i.test(String(err?.message || ''))) {
        throw Object.assign(new Error('Não foi possível abrir DM com esse usuário (DMs fechadas ou bloqueado)'), { statusCode: 403 })
      }
      throw Object.assign(new Error(`Falha ao abrir a DM: ${err?.message || err}`), { statusCode: 400 })
    }

    canalId = dmData.id
    alvoNome = user.tag || user.globalName || user.username || userId
    canalNome = 'DM'
    avatarUrl = user.displayAvatarURL?.({ format: 'png', size: 128 }) || null
  } else {
    const channel = client.channels.cache.get(cfg.channelId || '')
    if (!channel) throw Object.assign(new Error('Canal de texto não encontrado'), { statusCode: 400 })
    if (channel.type !== 'GUILD_TEXT' && channel.type !== 'GUILD_NEWS') {
      throw Object.assign(new Error('Escolha um canal de texto (não voz, categoria ou DM)'), { statusCode: 400 })
    }
    const me = channel.guild?.members?.me
    if (me && channel.permissionsFor && !channel.permissionsFor(me)?.has('SEND_MESSAGES')) {
      throw Object.assign(new Error('Sem permissão para enviar mensagens nesse canal'), { statusCode: 403 })
    }

    canalId = channel.id
    canalNome = channel.name || 'canal'
    guildName = channel.guild?.name || null
    alvoNome = `#${canalNome}`
  }

  const task = taskManager.createTask('assombracao', {
    ...(cfg as unknown as Record<string, unknown>),
    channelId: canalId,
    channelName: canalNome,
    guildName,
    targetName: alvoNome,
    avatarUrl,
  })
  const controller = taskManager.startTask(task.id)
  if (!controller) throw new Error('Falha ao iniciar task')

  let deveContinuar = true
  let envios = 0
  let falhasSeguidas = 0
  let avisouErro = false
  let intervalId: ReturnType<typeof setInterval> | null = null
  const iniciou = Date.now()

  const reportar = () => {
    taskManager.updateProgress(
      task.id,
      envios,
      0,
      `Assombração: digitando em ${alvoNome} — ${envios} ${envios === 1 ? 'vez' : 'vezes'}`,
    )
  }

  const cleanup = async () => {
    deveContinuar = false
    if (intervalId) clearInterval(intervalId)
    stats.recordAction('assombracao', Math.floor((Date.now() - iniciou) / 1000), {
      action: 'assombracao',
      mode: cfg.mode,
      target: alvoNome,
      signals: envios,
    })
    if (!taskManager.isAborted(task.id)) {
      taskManager.completeTask(task.id)
    }
    activeAssombracaoTasks.delete(task.id)
    logger.info('Assombracao', `Assombração encerrada em ${alvoNome}`)
  }

  const enviarTyping = async () => {
    if (!deveContinuar) return
    try {
      await client.api.channels(canalId).typing.post()
      envios++
      falhasSeguidas = 0
      reportar()
    } catch (err: any) {
      falhasSeguidas++
      const msg = String(err?.message || err)
      if (!avisouErro) {
        avisouErro = true
        wsManager.broadcast('tool:warning', {
          taskId: task.id,
          tool: 'assombracao',
          message: `O Discord recusou o indicador de digitação (${msg}).`,
        })
      }
      if (falhasSeguidas >= 3) {
        deveContinuar = false
        if (intervalId) clearInterval(intervalId)
        activeAssombracaoTasks.delete(task.id)
        const semAcesso = /403|50001|50013|missing access|missing permissions/i.test(msg)
        const final = semAcesso
          ? 'Sem acesso para digitar nesse canal — a assombração parou.'
          : `O Discord recusou o indicador 3 vezes seguidas (${msg}) — a assombração parou.`
        stats.recordAction('assombracao', Math.floor((Date.now() - iniciou) / 1000), {
          action: 'assombracao',
          mode: cfg.mode,
          target: alvoNome,
          signals: envios,
        })
        taskManager.failTask(task.id, final)
        logger.warn('Assombracao', final)
      }
    }
  }

  activeAssombracaoTasks.set(task.id, { taskId: task.id, cleanup })

  void enviarTyping()
  intervalId = setInterval(() => { void enviarTyping() }, INTERVALO_TYPING_MS)

  logger.info('Assombracao', `Assombração ativa em ${alvoNome} (a cada ${INTERVALO_TYPING_MS}ms)`)
  return { taskId: task.id, targetName: alvoNome, channelName: canalNome, guildName, mode: cfg.mode, avatarUrl }
}
