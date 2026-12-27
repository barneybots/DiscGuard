import { useState, useEffect, useCallback } from "react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api-client"
import { useWSEvent } from "@/hooks/use-websocket"
import { AlertTriangle, CheckCircle2, Clock, ListTodo, Loader2, Pause, RefreshCw, StopCircle, Trash2, XCircle } from "lucide-react"
import { Painel, Vazio, Abas } from "@/components/hud/kit"
import { formatarDuracao, nomeFerramenta } from "@/lib/hud-store"
import type { ToolTask } from "@/types/tools"
import type { WSToolProgress, WSToolCompleted, WSToolError } from "@/types/websocket"

const NOMES_CALL: Record<string, string> = {
  "farm-hours": "Farm call",
  "elevator": "Elevador",
  "leash": "Coleira",
  "protect": "Proteger usuário",
  "disconnect-all": "Desconectar call",
  "move-members": "Mover call",
  "mute-all": "Mutar call",
  "unmute-all": "Desmutar call",
  "deafen-all": "Ensurdecer call",
  "undeafen-all": "Voltar o áudio da call",
  "list-members": "Listar call",
}

interface ConfigTask {
  subAction?: string
  action?: string
  guildName?: string
  guildIcon?: string | null
  sourceGuildName?: string
  sourceGuildIcon?: string | null
  usernames?: string[]
  channelName?: string
}

const ESTADOS: Record<string, { rotulo: string; tom?: string; icone: typeof Clock }> = {
  running: { rotulo: "Rodando", tom: "info", icone: Loader2 },
  paused: { rotulo: "Pausada", tom: "warn", icone: Pause },
  completed: { rotulo: "Concluída", tom: "success", icone: CheckCircle2 },
  error: { rotulo: "Erro", tom: "error", icone: AlertTriangle },
  cancelled: { rotulo: "Cancelada", icone: XCircle },
  idle: { rotulo: "Na fila", icone: Clock },
}

type Filter = "all" | "running" | "completed" | "error"

export default function PaginaTasks() {
  const [tasks, setTasks] = useState<ToolTask[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<Filter>("all")
  const [cancelling, setCancelling] = useState<Set<string>>(new Set())

  const fetchTasks = useCallback(async () => {
    try {
      const res = await api.getTasks()
      setTasks(((res as any).data || []) as ToolTask[])
    } catch {
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchTasks() }, [fetchTasks])

  const [, setTick] = useState(0)
  useEffect(() => {
    const interval = setInterval(() => setTick((t) => t + 1), 1000)
    return () => clearInterval(interval)
  }, [])

  useWSEvent<WSToolProgress>("tool:progress", (data) => {
    setTasks((prev) => {
      const exists = prev.find((t) => t.id === data.taskId)
      if (!exists) {
        fetchTasks()
        return prev
      }
      return prev.map((t) =>
        t.id === data.taskId
          ? {
              ...t,
              progress: data.progress,
              total: data.total,
              status: "running" as const,
              results: data.message
                ? [...(t.results || []), { timestamp: new Date().toISOString(), success: true, message: data.message }]
                : t.results,
            }
          : t
      )
    })
  })

  useWSEvent<WSToolCompleted>("tool:completed", (data) => {
    setTasks((prev) =>
      prev.map((t) =>
        t.id === data.taskId
          ? { ...t, status: "completed" as const, completedAt: new Date().toISOString(), results: data.results || t.results }
          : t
      )
    )
  })

  useWSEvent<WSToolError>("tool:error", (data) => {
    setTasks((prev) =>
      prev.map((t) =>
        t.id === data.taskId
          ? { ...t, status: "error" as const, error: data.error, completedAt: new Date().toISOString() }
          : t
      )
    )
  })

  const handleCancel = async (taskId: string) => {
    setCancelling((prev) => new Set(prev).add(taskId))
    try {
      await api.cancelTask(taskId)
      setTasks((prev) => prev.map((t) => t.id === taskId ? { ...t, status: "cancelled" as const, completedAt: new Date().toISOString() } : t))
    } catch {}
    setCancelling((prev) => { const n = new Set(prev); n.delete(taskId); return n })
  }

  const handleClearCompleted = async () => {
    try {
      await api.clearCompletedTasks()
      setTasks((prev) => prev.filter((t) => t.status === "running" || t.status === "paused" || t.status === "idle"))
    } catch {}
  }

  const filtered = tasks
    .filter((t) => {
      if (filter === "running") return t.status === "running" || t.status === "paused"
      if (filter === "completed") return t.status === "completed"
      if (filter === "error") return t.status === "error" || t.status === "cancelled"
      return true
    })
    .sort((a, b) => {
      const order: Record<string, number> = { running: 0, paused: 1, idle: 2, error: 3, cancelled: 4, completed: 5 }
      const diff = (order[a.status] ?? 9) - (order[b.status] ?? 9)
      if (diff !== 0) return diff
      return new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime()
    })

  const runningCount = tasks.filter((t) => t.status === "running" || t.status === "paused").length
  const completedCount = tasks.filter((t) => t.status === "completed").length
  const errorCount = tasks.filter((t) => t.status === "error" || t.status === "cancelled").length

  if (loading) return <Vazio icone={ListTodo} titulo="Carregando" />

  return (
    <div className="hud-tela">
      <div className="hud-faixa hud-faixa-abas">
        <Abas rotulo="Mostrar" valor={filter} onChange={setFilter} opcoes={[
          { id: "all", titulo: "Todas", total: tasks.length },
          { id: "running", titulo: "Rodando", total: runningCount },
          { id: "completed", titulo: "Concluídas", total: completedCount },
          { id: "error", titulo: "Com problema", total: errorCount },
        ]} />
        <button type="button" className="hud-icone-botao" onClick={fetchTasks} title="Atualizar" aria-label="Atualizar"><RefreshCw size={16} /></button>
        {completedCount + errorCount > 0 && <Button variant="outline" onClick={handleClearCompleted}><Trash2 size={15} />Limpar finalizadas</Button>}
      </div>

      <Painel>
        {filtered.length === 0 ? (
          <Vazio icone={ListTodo} titulo={filter === "all" ? "Nenhuma tarefa por aqui" : "Nada neste filtro"}>Tudo que você iniciar nas ferramentas aparece aqui.</Vazio>
        ) : (
          <ul className="hud-mensagens">
            {filtered.map((task) => {
              const cfg = (task.config ?? {}) as ConfigTask
              const nome = task.tool === "call-utils" ? NOMES_CALL[cfg.subAction ?? cfg.action ?? ""] ?? nomeFerramenta(task.tool) : nomeFerramenta(task.tool)
              const servidor = cfg.guildName ?? cfg.sourceGuildName
              const estado = ESTADOS[task.status] ?? ESTADOS.idle
              const ativa = task.status === "running" || task.status === "paused"
              const alvo = [servidor, cfg.channelName && `#${cfg.channelName}`, cfg.usernames?.join(", ")].filter(Boolean).join(", ")
              const mensagem = task.error || task.results?.at(-1)?.message
              const segundos = ((task.completedAt ? new Date(task.completedAt).getTime() : Date.now()) - new Date(task.startedAt).getTime()) / 1000
              return (
                <li key={task.id} className="hud-tarefa" data-tom={estado.tom}>
                  <i><estado.icone size={17} className={task.status === "running" ? "animate-spin" : undefined} /></i>
                  <div className="hud-tarefa-corpo">
                    <div><strong>{nome}</strong><span>{estado.rotulo}</span></div>
                    {alvo && <p>{alvo}</p>}
                    {ativa && task.total > 0 && <div className="hud-barra"><i style={{ transform: `scaleX(${Math.min(1, task.progress / task.total)})` }} /></div>}
                    {mensagem && mensagem !== alvo && <p data-tom={task.error ? "error" : undefined}>{mensagem}</p>}
                  </div>
                  <div className="hud-tarefa-lado">
                    <b>{formatarDuracao(Math.max(0, Math.floor(segundos)))}</b>
                    {task.total > 0 && <small>{task.progress.toLocaleString("pt-BR")} de {task.total.toLocaleString("pt-BR")}</small>}
                  </div>
                  {ativa && <Button variant="outline" onClick={() => handleCancel(task.id)} disabled={cancelling.has(task.id)}>{cancelling.has(task.id) ? <Loader2 size={15} className="animate-spin" /> : <StopCircle size={15} />}Cancelar</Button>}
                </li>
              )
            })}
          </ul>
        )}
      </Painel>
    </div>
  )
}
