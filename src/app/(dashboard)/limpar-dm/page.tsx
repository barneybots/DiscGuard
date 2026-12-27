import { useState, useEffect, useRef } from "react"
import { Input } from "@/components/ui/input"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { useTokens } from "@/hooks/use-tokens"
import { api } from "@/lib/api-client"
import { useWSEvent } from "@/hooks/use-websocket"
import { ws } from "@/lib/ws-client"
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip"
import { Archive, HardDrive, History, Search, Trash2 } from "lucide-react"
import { Painel, Ferramenta, Partida, Campo, Opcoes, Opcao, Execucao, velocidade } from "@/components/hud/kit"
import { formatarDuracao } from "@/lib/hud-store"
import type { WSToolProgress, WSToolCompleted, WSToolError } from "@/types/websocket"
import type { AppSettings } from "@/types/api"
import type { Badge } from "@/types/discord"

type Phase = "idle" | "fetching" | "deleting" | "completed" | "error" | "backup"

interface CleanupRecord {
  id: string
  username: string
  userId: string
  avatarUrl: string | null
  messagesDeleted: number
  messagesScanned: number
  duration: number
  date: string
  backup?: boolean
}

function notify(title: string, body: string) {
  try { window.electronAPI?.notification.show({ title, body }) } catch {}
}

function BadgeRow({ badges }: { badges: Badge[] }) {
  if (badges.length === 0) return null
  return (
    <div className="flex items-center gap-1 mt-0.5">
      {badges.map((badge) => (
        <Tooltip key={badge.name}>
          <TooltipTrigger asChild>
            <img src={badge.url} alt={badge.tooltip} className="h-5 w-5" />
          </TooltipTrigger>
          <TooltipContent side="top" className="text-xs">{badge.tooltip}</TooltipContent>
        </Tooltip>
      ))}
    </div>
  )
}

export default function PaginaLimparDm() {
  const { activeToken } = useTokens()
  const [targetId, setTargetId] = useState("")
  const [configDelay, setConfigDelay] = useState(700)
  const [fazerBackup, setFazerBackup] = useState(false)
  const [salvarMidiaLocal, setSalvarMidiaLocal] = useState(false)
  const [starting, setStarting] = useState(false)

  const [taskId, setTaskId] = useState<string | null>(null)
  const [phase, setPhase] = useState<Phase>("idle")
  const [username, setUsername] = useState("")
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [badges, setBadges] = useState<Badge[]>([])
  const [progress, setProgress] = useState(0)
  const [total, setTotal] = useState(0)
  const [error, setError] = useState("")
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [statusMessage, setStatusMessage] = useState("")
  const startTimeRef = useRef<number>(0)
  const notificationsRef = useRef(true)
  const notifiedTaskRef = useRef<string | null>(null)
  const [cleanupHistory, setCleanupHistory] = useState<CleanupRecord[]>([])

  useEffect(() => {
    api.getRunningTasks().then((res) => {
      const tasks = (res.data || []) as Array<{
        id: string; tool: string; status: string; progress: number; total: number;
        phase?: string; config: Record<string, unknown>; startedAt?: string; lastMessage?: string
      }>
      const running = tasks.find((t) => t.tool === "limpar-dm" && (t.status === "running" || t.status === "paused"))
      if (running) {
        setTaskId(running.id)
        setProgress(running.progress)
        setTotal(running.total)
        setUsername((running.config.username as string) || "")
        setAvatarUrl((running.config.avatarUrl as string) || null)
        setBadges((running.config.badges as Badge[]) || [])
        if (running.lastMessage) setStatusMessage(running.lastMessage)
        if (running.phase === "fetching" || running.phase === "deleting") setPhase(running.phase)
        else if (running.phase === "backup" || running.phase === "backup-media" || running.phase === "backup-saving") setPhase("backup")
        else setPhase("fetching")
        if (running.startedAt) startTimeRef.current = new Date(running.startedAt).getTime()
      }
    }).catch(() => {})
  }, [])

  useEffect(() => {
    api.getAnalytics().then((res) => {
      const data = res.data as { cleanups?: CleanupRecord[] }
      if (data?.cleanups) {
        setCleanupHistory([...data.cleanups].reverse().slice(0, 10))
      }
    }).catch(() => {})
  }, [])

  useEffect(() => {
    api.getSettings().then((res) => {
      const data = res.data as AppSettings
      notificationsRef.current = data?.general?.notifications ?? true
      if (data?.delay) setConfigDelay(data.delay)
    }).catch(() => {})
  }, [])

  useEffect(() => {
    if (phase !== "fetching" && phase !== "deleting" && phase !== "backup") return
    const interval = setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startTimeRef.current) / 1000))
    }, 1000)
    return () => clearInterval(interval)
  }, [phase])

  useWSEvent<WSToolProgress>("tool:progress", (data) => {
    if (!taskId || data.taskId !== taskId) return
    setProgress(data.progress)
    setTotal(data.total)
    if (data.message) setStatusMessage(data.message)
    if (data.phase === "fetching" || data.phase === "deleting") setPhase(data.phase)
    else if (data.phase === "backup" || data.phase === "backup-media" || data.phase === "backup-saving") setPhase("backup")
    else if (data.phase === "completed") setPhase("completed")
  })

  useWSEvent<WSToolCompleted>("tool:completed", (data) => {
    if (!taskId || data.taskId !== taskId) return
    setPhase("completed")
    if (notificationsRef.current && notifiedTaskRef.current !== taskId) {
      notifiedTaskRef.current = taskId
      notify("DiscGuard", `Limpeza concluída! ${progress} mensagens deletadas de ${username}`)
    }
    api.getAnalytics().then((res) => {
      const d = res.data as { cleanups?: CleanupRecord[] }
      if (d?.cleanups) setCleanupHistory([...d.cleanups].reverse().slice(0, 10))
    }).catch(() => {})
  })

  useWSEvent<WSToolError>("tool:error", (data) => {
    if (!taskId || data.taskId !== taskId) return
    setPhase("error")
    setError(data.error || "Erro desconhecido")
    if (notificationsRef.current && notifiedTaskRef.current !== taskId) {
      notifiedTaskRef.current = taskId
      notify("DiscGuard", `Erro na limpeza: ${data.error || "Erro desconhecido"}`)
    }
  })

  const handleStart = async () => {
    if (!activeToken || !targetId.trim()) return
    setStarting(true)
    setError("")
    try {
      const res = await api.runTool("limpar-dm", {
        tokenId: activeToken.id,
        targetId: targetId.trim(),
        delay: configDelay,
        aguardarFetch: true,
        fazerBackup,
        salvarMidiaLocal,
      })
      const data = res.data as { taskId: string; username: string; avatarUrl: string | null; userId: string; badges?: Badge[] }
      setTaskId(data.taskId)
      setUsername(data.username)
      setAvatarUrl(data.avatarUrl)
      setBadges(data.badges || [])
      setPhase("fetching")
      setProgress(0)
      setTotal(0)
      setError("")
      notifiedTaskRef.current = null
      startTimeRef.current = Date.now()
      setElapsedSeconds(0)
      if (notificationsRef.current) notify("DiscGuard", `Limpeza iniciada com ${data.username}`)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Erro ao iniciar")
      setPhase("error")
    } finally {
      setStarting(false)
    }
  }

  const handleCancel = () => { if (taskId) ws.cancelTask(taskId) }

  const handleReset = () => {
    setTaskId(null)
    setPhase("idle")
    setProgress(0)
    setTotal(0)
    setError("")
    setUsername("")
    setAvatarUrl(null)
    setBadges([])
    setElapsedSeconds(0)
  }

  const pct = total > 0 ? Math.round((progress / total) * 100) : 0
  const alvo = { nome: username, url: avatarUrl }

  if (phase === "idle") {
    return (
      <Ferramenta
        icone={Trash2}
        descricao="Apaga só as suas mensagens em uma conversa"
        partida={
          <Partida confirmar={{ titulo: "Apagar suas mensagens?", texto: "Suas mensagens nessa conversa serão apagadas para todos. Não dá para desfazer.", acao: "Apagar mensagens" }} rotulo="Iniciar limpeza" onIniciar={handleStart} carregando={starting}
            desativado={!targetId.trim()} delay={configDelay} erro={error} />
        }
        depois={cleanupHistory.length > 0 && (
          <Painel icone={History} titulo="Limpezas recentes">
            <div className="hud-lista max-h-[300px] overflow-y-auto">
              {cleanupHistory.map((r) => (
                <div key={r.id}>
                  <Avatar className="h-9 w-9">
                    <AvatarImage src={r.avatarUrl || undefined} alt="" />
                    <AvatarFallback>{r.username.charAt(0).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <div className="hud-lista-texto">
                    <strong>{r.username}</strong>
                    <small>
                      {new Date(r.date).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}, {formatarDuracao(r.duration)}{r.backup && ", com backup"}
                    </small>
                  </div>
                  <span className="hud-lista-valor">{r.messagesDeleted.toLocaleString("pt-BR")}<small>mensagens</small></span>
                </div>
              ))}
            </div>
          </Painel>
        )}
      >
        <Campo rotulo="ID do usuário ou canal">
          <Input
            placeholder="Cole o ID do usuário ou do canal de DM"
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
            className="h-12 font-mono text-sm"
            disabled={!activeToken}
          />
        </Campo>
        <Opcoes>
          <Opcao icone={Archive} titulo="Fazer backup antes de apagar" descricao="Salva todas as mensagens da conversa antes de apagar" ativo={fazerBackup} onChange={setFazerBackup} />
          {fazerBackup && (
            <Opcao dentro icone={HardDrive} titulo="Salvar mídia localmente" descricao="Baixa os arquivos para o disco. Sem isso, o backup guarda só links, que podem expirar." ativo={salvarMidiaLocal} onChange={setSalvarMidiaLocal} />
          )}
        </Opcoes>
      </Ferramenta>
    )
  }

  if (phase === "backup") {
    const baixando = statusMessage.includes("Baixando")
    return (
      <Execucao estado="rodando" icone={Archive} avatar={alvo} titulo={username} detalhe={statusMessage || "Preparando backup..."}
        pct={baixando && total > 0 ? pct : null} onCancelar={handleCancel}
        numeros={[
          { rotulo: baixando ? "Arquivos" : "Mensagens", valor: progress, sufixo: total > 0 && `/${total.toLocaleString("pt-BR")}` },
          { rotulo: "Tempo", valor: formatarDuracao(elapsedSeconds) },
        ]}>
        <BadgeRow badges={badges} />
      </Execucao>
    )
  }

  if (phase === "fetching") {
    return (
      <Execucao estado="rodando" icone={Search} avatar={alvo} titulo={username} detalhe="Buscando suas mensagens" pct={null} onCancelar={handleCancel}
        numeros={[
          { rotulo: "Suas mensagens", valor: progress },
          { rotulo: "Analisadas", valor: total },
          { rotulo: "Tempo", valor: formatarDuracao(elapsedSeconds) },
        ]}>
        <BadgeRow badges={badges} />
      </Execucao>
    )
  }

  if (phase === "deleting") {
    return (
      <Execucao estado="rodando" icone={Trash2} avatar={alvo} titulo={username} detalhe="Apagando mensagens" pct={pct} onCancelar={handleCancel}
        numeros={[
          { rotulo: "Apagadas", valor: progress },
          { rotulo: "Restantes", valor: total - progress },
          { rotulo: "Velocidade", valor: velocidade(progress, elapsedSeconds), sufixo: "/s" },
          { rotulo: "Tempo", valor: formatarDuracao(elapsedSeconds) },
        ]}>
        <BadgeRow badges={badges} />
      </Execucao>
    )
  }

  if (phase === "completed") {
    return (
      <Execucao estado="concluido" icone={Trash2} avatar={alvo} titulo="Limpeza concluída" detalhe={`Suas mensagens com ${username} foram removidas.`}
        onReiniciar={handleReset} reiniciar="Nova limpeza"
        numeros={[
          { rotulo: "Apagadas", valor: progress, tom: "success" },
          { rotulo: "Analisadas", valor: total },
          { rotulo: "Duração", valor: formatarDuracao(elapsedSeconds) },
          { rotulo: "Velocidade média", valor: velocidade(progress, elapsedSeconds), sufixo: "/s" },
        ]}>
        <BadgeRow badges={badges} />
      </Execucao>
    )
  }

  return (
    <Execucao estado="erro" icone={Trash2} avatar={avatarUrl ? alvo : null} titulo="A limpeza parou" detalhe={error} pct={pct} onReiniciar={handleReset}
      numeros={progress > 0 ? [
        { rotulo: "Apagadas", valor: progress, sufixo: `/${total.toLocaleString("pt-BR")}` },
        { rotulo: "Tempo", valor: formatarDuracao(elapsedSeconds) },
      ] : undefined} />
  )
}
