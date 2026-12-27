import { useSyncExternalStore } from 'react'
import { api } from '@/lib/api-client'
import { ws } from '@/lib/ws-client'
import type { TokenInfo } from '@/types/discord'
import type { ToolTask } from '@/types/tools'
import type { WSLogEntry, WSToolCompleted, WSToolError, WSToolProgress, WSToolWarning } from '@/types/websocket'

/**
 * Estado vivo do HUD. Tudo aqui nasce de eventos reais do servidor:
 * sem evento, o HUD fica parado.
 */

export type HudFase = 'offline' | 'idle' | 'working' | 'success' | 'error'
export type HudTom = 'info' | 'success' | 'warn' | 'error'

export interface HudEvento {
  id: number
  tom: HudTom
  titulo: string
  detalhe?: string
  hora: number
}

export interface HudTarefa {
  id: string
  tool: string
  progress: number
  total: number
  pausada: boolean
  mensagem?: string
  alvo?: string
}

export interface HudResultado {
  tom: 'success' | 'error' | 'info'
  titulo: string
  detalhe?: string
}

export interface HudEstado {
  conectado: boolean
  fase: HudFase
  tarefas: HudTarefa[]
  eventos: HudEvento[]
  resultado: HudResultado | null
  /** Aumenta a cada evento; os componentes usam como gatilho de animação. */
  pulso: number
  /** Aumenta quando uma tarefa termina; serve para recarregar os números. */
  concluidas: number
}

export const NOMES_FERRAMENTAS: Record<string, string> = {
  'limpar-dm': 'Limpar DM',
  'limpar-dms-abertas': 'Limpar DMs abertas',
  'limpar-dm-amigos': 'Limpar DM dos amigos',
  'limpar-package': 'Limpar package',
  'package-analytics': 'Análise de package',
  'abrir-dms': 'Abrir DMs',
  'fechar-dms': 'Fechar DMs',
  backup: 'Backup',
  'clonar-servidor': 'Clonar servidor',
  'remover-amigos': 'Remover amigos',
  'remover-servidores': 'Sair de servidores',
  'scraper-icons': 'Scraper de ícones',
  'call-utils': 'Ferramenta de call',
  'prefix-commands': 'Prefix commands',
  'carrapato': 'Carrapato',
  'ima': 'Ímã',
  'assombracao': 'Assombração',
}

export const ROTAS_FERRAMENTAS: Record<string, string> = {
  'limpar-dm': '/limpar-dm',
  'limpar-dms-abertas': '/limpar-dms',
  'limpar-dm-amigos': '/limpar-dm-amigos',
  'limpar-package': '/limpar-package',
  'package-analytics': '/analise-package',
  'abrir-dms': '/abrir-dms',
  'fechar-dms': '/fechar-dms',
  backup: '/backups',
  'clonar-servidor': '/clonar-servidor',
  'remover-amigos': '/remover-amigos',
  'remover-servidores': '/sair-servidores',
  'scraper-icons': '/scraper-icones',
  'prefix-commands': '/prefix-commands',
  'carrapato': '/carrapato',
  'ima': '/ima',
  'assombracao': '/assombracao',
}

export const nomeFerramenta = (tool: string) => NOMES_FERRAMENTAS[tool] ?? tool

const MONITORAMENTO: Record<string, string> = {
  'monitoring:voice_event': 'Movimento em call',
  'monitoring:session_start': 'Sessão de call iniciada',
  'monitoring:session_end': 'Sessão de call encerrada',
  'monitoring:user_added': 'Usuário adicionado ao monitoramento',
  'monitoring:user_removed': 'Usuário removido do monitoramento',
  'monitoring:message': 'Mensagem capturada',
  'monitoring:message_delete': 'Mensagem apagada detectada',
  'monitoring:message_mention': 'Menção capturada',
  'monitoring:media': 'Mídia capturada',
}

const DURACAO_RESULTADO = 5000
const MAX_EVENTOS = 40

let estado: HudEstado = {
  conectado: false,
  fase: 'offline',
  tarefas: [],
  eventos: [],
  resultado: null,
  pulso: 0,
  concluidas: 0,
}

const ouvintes = new Set<() => void>()
let proximoId = 1
let timerResultado: ReturnType<typeof setTimeout> | null = null
let iniciado = false

function atualizar(parcial: Partial<HudEstado>) {
  const novo = { ...estado, ...parcial }
  novo.fase = novo.resultado?.tom === 'error'
    ? 'error'
    : novo.resultado?.tom === 'success'
      ? 'success'
      : !novo.conectado
        ? 'offline'
        : novo.tarefas.some((t) => !t.pausada)
          ? 'working'
          : 'idle'
  estado = novo
  ouvintes.forEach((o) => o())
}

function comEvento(tom: HudTom, titulo: string, detalhe?: string): Partial<HudEstado> {
  const evento = { id: proximoId++, tom, titulo, detalhe, hora: Date.now() }
  return { eventos: [evento, ...estado.eventos].slice(0, MAX_EVENTOS), pulso: estado.pulso + 1 }
}

function mostrarResultado(resultado: HudResultado, parcial: Partial<HudEstado>) {
  if (timerResultado) clearTimeout(timerResultado)
  timerResultado = setTimeout(() => {
    timerResultado = null
    atualizar({ resultado: null })
  }, DURACAO_RESULTADO)
  atualizar({ ...parcial, resultado })
}

/** Tarefas sem progresso (ex.: farm de call) não avisam que começaram; a lista cobre esses casos. */
async function sincronizarTarefas() {
  if (!estado.conectado) return
  const antes = estado.pulso
  try {
    const res = await api.getTasks()
    // Chegou evento durante a busca: a lista já está velha e poderia apagar ou reviver uma tarefa.
    if (estado.pulso !== antes || !estado.conectado) return
    const ativas = ((res.data ?? []) as ToolTask[]).filter((t) => t.status === 'running' || t.status === 'paused')
    const tarefas = ativas.map((t) => {
      const atual = estado.tarefas.find((x) => x.id === t.id)
      return {
        id: t.id,
        tool: t.tool,
        progress: t.progress,
        total: t.total,
        pausada: t.status === 'paused',
        mensagem: atual?.mensagem,
        alvo: atual?.alvo,
      }
    })
    if (JSON.stringify(tarefas) !== JSON.stringify(estado.tarefas)) atualizar({ tarefas })
  } catch { /* servidor fora do ar: o WebSocket já sinaliza */ }
}

function receber(event: string, data: unknown) {
  switch (event) {
    case 'connection': {
      const { connected } = data as { connected: boolean }
      if (connected === estado.conectado) return
      atualizar({
        conectado: connected,
        ...(connected ? {} : { tarefas: [] }),
        ...comEvento(connected ? 'success' : 'warn', connected ? 'Painel conectado' : 'Conexão com o painel perdida'),
      })
      if (connected) void sincronizarTarefas()
      return
    }
    case 'tool:progress': {
      const p = data as WSToolProgress
      const nova = !estado.tarefas.some((t) => t.id === p.taskId)
      const tarefa: HudTarefa = {
        id: p.taskId,
        tool: p.tool,
        progress: p.progress,
        total: p.total,
        pausada: false,
        mensagem: p.message,
        alvo: p.currentUser?.username,
      }
      atualizar({
        tarefas: nova ? [...estado.tarefas, tarefa] : estado.tarefas.map((t) => (t.id === p.taskId ? tarefa : t)),
        ...(nova ? comEvento('info', `${nomeFerramenta(p.tool)} iniciada`) : { pulso: estado.pulso + 1 }),
      })
      return
    }
    case 'tool:completed': {
      const p = data as WSToolCompleted
      const detalhe = p.duration >= 1000 ? `em ${formatarDuracao(Math.round(p.duration / 1000))}` : undefined
      mostrarResultado({ tom: 'success', titulo: nomeFerramenta(p.tool), detalhe: detalhe ? `Concluída ${detalhe}` : 'Concluída' }, {
        tarefas: estado.tarefas.filter((t) => t.id !== p.taskId),
        concluidas: estado.concluidas + 1,
        ...comEvento('success', `${nomeFerramenta(p.tool)} concluída`, detalhe),
      })
      return
    }
    case 'tool:error': {
      const p = data as WSToolError
      const cancelada = /cancelad/i.test(p.error)
      mostrarResultado({ tom: cancelada ? 'info' : 'error', titulo: nomeFerramenta(p.tool), detalhe: cancelada ? 'Cancelada' : p.error }, {
        tarefas: estado.tarefas.filter((t) => t.id !== p.taskId),
        concluidas: estado.concluidas + 1,
        ...comEvento(cancelada ? 'warn' : 'error', `${nomeFerramenta(p.tool)} ${cancelada ? 'cancelada' : 'falhou'}`, cancelada ? undefined : p.error),
      })
      return
    }
    case 'tool:warning': {
      const p = data as WSToolWarning
      atualizar(comEvento('warn', nomeFerramenta(p.tool), p.message))
      return
    }
    case 'keyword-alert:match':
      atualizar(comEvento('warn', 'Palavra-chave encontrada', 'Veja em Alertas'))
      return
    case 'log:entry': {
      const l = data as WSLogEntry
      // TaskManager e WebSocket já chegam como eventos próprios.
      if (!l.source || l.source === 'TaskManager' || l.source === 'WebSocket') return
      if (l.level !== 'success' && l.level !== 'warn' && l.level !== 'error') return
      atualizar(comEvento(l.level, l.source, l.message))
      return
    }
    default:
      if (MONITORAMENTO[event]) atualizar(comEvento('info', MONITORAMENTO[event]))
  }
}

export function iniciarHud() {
  if (iniciado) return
  iniciado = true
  ws.on('*', (m) => {
    const { event, data } = m as { event: string; data: unknown }
    receber(event, data)
  })
  if (ws.getConnectionStatus()) receber('connection', { connected: true })
  else ws.connect()
  setInterval(sincronizarTarefas, 5000)
}

const assinar = (o: () => void) => {
  ouvintes.add(o)
  return () => { ouvintes.delete(o) }
}

export function useHud(): HudEstado {
  return useSyncExternalStore(assinar, () => estado, () => estado)
}

/** Porcentagem da tarefa, ou null quando ela não tem um total conhecido. */
export function porcentagem(t: Pick<HudTarefa, 'progress' | 'total'>): number | null {
  if (!t.total) return null
  return Math.min(100, Math.max(0, Math.round((t.progress / t.total) * 100)))
}

/** Nomes só com símbolos ("-", ".") parecem falha na tela; aí vale o usuário. */
export function nomeConta(t: { user?: { username: string; global_name?: string | null } | null; label?: string }): string {
  const exibicao = t.user?.global_name
  if (exibicao && /[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(exibicao)) return exibicao
  return t.user?.username || t.label || 'Conta'
}

export function formatarDuracao(segundos: number): string {
  if (segundos < 60) return `${segundos}s`
  const m = Math.floor(segundos / 60)
  if (m < 60) return `${m}m ${segundos % 60}s`
  return `${Math.floor(m / 60)}h ${m % 60}m`
}
