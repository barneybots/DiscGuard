import { discord } from '../../services/discord.service'
import { taskManager } from '../../services/task-manager.service'
import { wsManager } from '../../core/websocket'
import { sleep } from '../../utils/helpers'
import { logger } from '../../core/logger'
import { stats } from '../../services/stats.service'
import type { ImaConfig } from '../../../src/types/tools'

interface ActiveImaTask {
  stop: () => void
}

const activeImaTasks = new Map<string, ActiveImaTask>()

export function stopImaTask(taskId: string): boolean {
  const t = activeImaTasks.get(taskId)
  if (!t) return false
  t.stop()
  return true
}

function isPermissionError(err: any): boolean {
  if (!err) return false
  return err.code === 50013 || err.code === 50001 || /missing permissions|missing access/i.test(String(err.message || ''))
}

/**
 * Ímã: puxa todos os membros que estão em calls do servidor para um canal
 * de voz escolhido. Movimento único, com intervalo entre um membro e outro.
 */
export async function ima(cfg: ImaConfig) {
  const client = discord.getActiveClient()
  const guild = client.guilds.cache.get(cfg.guildId)
  if (!guild) throw Object.assign(new Error('Servidor não encontrado'), { statusCode: 400 })

  const destino = client.channels.cache.get(cfg.targetChannelId) || guild.channels.cache.get(cfg.targetChannelId)
  if (!destino || destino.type !== 'GUILD_VOICE') {
    throw Object.assign(new Error('Canal de voz de destino não encontrado'), { statusCode: 400 })
  }
  if (destino.guild?.id && destino.guild.id !== guild.id) {
    throw Object.assign(new Error('O canal de destino não pertence a esse servidor'), { statusCode: 400 })
  }

  const me = guild.members.me
  if (me && destino.permissionsFor && !destino.permissionsFor(me)?.has('MOVE_MEMBERS')) {
    throw Object.assign(new Error('Sem permissão para mover membros (Mover Membros) neste canal'), { statusCode: 403 })
  }

  const alvos: any[] = []
  for (const canal of guild.channels.cache.values()) {
    if (canal.type !== 'GUILD_VOICE') continue
    if (canal.id === destino.id) continue
    for (const membro of canal.members.values()) {
      if (membro.id === client.user.id) continue
      if (membro.user?.bot) continue
      alvos.push(membro)
    }
  }

  if (alvos.length === 0) {
    throw Object.assign(new Error('Nenhum membro em outras calls deste servidor'), { statusCode: 400 })
  }

  const guildIcon = guild.iconURL?.({ format: 'png', size: 128 }) || null

  const task = taskManager.createTask('ima', {
    ...(cfg as unknown as Record<string, unknown>),
    guildName: guild.name,
    guildIcon,
    channelName: destino.name,
    total: alvos.length,
  })
  const controller = taskManager.startTask(task.id)
  if (!controller) throw new Error('Falha ao iniciar task')

  const estado = { parado: false }
  activeImaTasks.set(task.id, { stop: () => { estado.parado = true } })

  void executarIma(guild, destino, task.id, alvos, estado).catch((err) => {
    activeImaTasks.delete(task.id)
    logger.error('Ima', `Erro: ${err}`)
    if (!estado.parado) taskManager.failTask(task.id, String(err))
  })

  logger.info('Ima', `Ímã iniciado: ${alvos.length} membros para ${destino.name}`)
  return { taskId: task.id, total: alvos.length, channelName: destino.name, guildName: guild.name, guildIcon }
}

async function executarIma(
  guild: any,
  destino: any,
  taskId: string,
  alvos: any[],
  estado: { parado: boolean },
) {
  // Deixa a resposta HTTP chegar no painel antes dos primeiros eventos.
  await sleep(50)
  const iniciou = Date.now()
  const total = alvos.length
  let movidos = 0
  let falhas = 0
  let avisouSemPermissao = false

  taskManager.updateProgress(taskId, 0, total, `Ímã: 0/${total} membros para ${destino.name}`)

  for (const membro of alvos) {
    if (estado.parado || taskManager.isAborted(taskId)) break
    try {
      const atual = guild.members.cache.get(membro.id) || membro
      if (atual.voice?.channelId && atual.voice.channelId !== destino.id) {
        await atual.voice.setChannel(destino.id)
        movidos++
      }
    } catch (err: any) {
      falhas++
      if (isPermissionError(err) && !avisouSemPermissao) {
        avisouSemPermissao = true
        wsManager.broadcast('tool:warning', {
          taskId,
          tool: 'ima',
          message: 'Sem permissão para mover alguns membros — o servidor recusou a movimentação.',
        })
      }
    }
    taskManager.updateProgress(
      taskId,
      movidos + falhas,
      total,
      `Ímã: ${movidos}/${total} movidos para ${destino.name}${falhas ? ` — ${falhas} falha(s)` : ''}`,
    )
    if (!estado.parado) await sleep(400)
  }

  activeImaTasks.delete(taskId)
  if (estado.parado || taskManager.isAborted(taskId)) {
    logger.info('Ima', `Ímã interrompido — ${movidos}/${total} movidos`)
    return
  }

  stats.recordAction('ima', Math.floor((Date.now() - iniciou) / 1000), {
    action: 'ima',
    moved: movidos,
    failed: falhas,
    target: destino.name,
  })
  taskManager.completeTask(taskId)
  logger.success('Ima', `${movidos} membros puxados para ${destino.name}${falhas ? ` (${falhas} falhas)` : ''}`)
}
