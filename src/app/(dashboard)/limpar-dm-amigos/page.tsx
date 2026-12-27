import { useState, useEffect, useRef } from "react"
import { useTokens } from "@/hooks/use-tokens"
import { api } from "@/lib/api-client"
import { useWSEvent } from "@/hooks/use-websocket"
import { ws } from "@/lib/ws-client"
import { Archive, HardDrive, MessageSquareX, Search, Trash2, Users } from "lucide-react"
import { Ferramenta, Partida, Opcoes, Opcao, Execucao, velocidade } from "@/components/hud/kit"
import { formatarDuracao } from "@/lib/hud-store"
import type { WSToolProgress, WSToolCompleted, WSToolError } from "@/types/websocket"
import type { AppSettings } from "@/types/api"

type Phase = "idle" | "fetching" | "deleting" | "completed" | "error" | "backup"

function notify(title: string, body: string) {
  try { window.electronAPI?.notification.show({ title, body }) } catch {}
}

export default function PaginaLimparDmAmigos() {
  const { activeToken } = useTokens()
  const [configDelay, setConfigDelay] = useState(700)
  const [fazerBackup, setFazerBackup] = useState(false)
  const [salvarMidiaLocal, setSalvarMidiaLocal] = useState(false)
  const [fecharApos, setFecharApos] = useState(false)
  const [starting, setStarting] = useState(false)

  const [taskId, setTaskId] = useState<string | null>(null)
  const [phase, setPhase] = useState<Phase>("idle")
  const [progress, setProgress] = useState(0)
  const [total, setTotal] = useState(0)
  const [error, setError] = useState("")
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [statusMessage, setStatusMessage] = useState("")
  const [currentDm, setCurrentDm] = useState("")
  const [currentAvatarUrl, setCurrentAvatarUrl] = useState<string | null>(null)
  const [dmIndex, setDmIndex] = useState(0)
  const [totalDms, setTotalDms] = useState(0)
  const startTimeRef = useRef<number>(0)
  const notificationsRef = useRef(true)
  const notifiedTaskRef = useRef<string | null>(null)

  useEffect(() => {
    api.getRunningTasks().then((res) => {
      const tasks = (res.data || []) as Array<{
        id: string; tool: string; status: string; progress: number; total: number;
        phase?: string; config: Record<string, unknown>; startedAt?: string; lastMessage?: string;
        extra?: Record<string, unknown>
      }>
      const running = tasks.find((t) => t.tool === "limpar-dm-amigos" && (t.status === "running" || t.status === "paused"))
      if (running) {
        setTaskId(running.id)
        setProgress(running.progress)
        setTotal(running.total)
        if (running.lastMessage) setStatusMessage(running.lastMessage)
        if (running.phase === "fetching" || running.phase === "deleting") setPhase(running.phase)
        else if (running.phase === "backup" || running.phase === "backup-media" || running.phase === "backup-saving") setPhase("backup")
        else setPhase("fetching")
        if (running.startedAt) startTimeRef.current = new Date(running.startedAt).getTime()
        if (running.extra) {
          if (running.extra.currentDm) setCurrentDm(running.extra.currentDm as string)
          if (running.extra.currentAvatarUrl) setCurrentAvatarUrl(running.extra.currentAvatarUrl as string)
          if (running.extra.dmIndex != null) setDmIndex(running.extra.dmIndex as number)
          if (running.extra.totalDms) setTotalDms(running.extra.totalDms as number)
        }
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
    const d = data as any
    if (d.currentDm) setCurrentDm(d.currentDm)
    if (d.currentAvatarUrl !== undefined) setCurrentAvatarUrl(d.currentAvatarUrl)
    if (d.dmIndex != null) setDmIndex(d.dmIndex)
    if (d.totalDms) setTotalDms(d.totalDms)
  })

  useWSEvent<WSToolCompleted>("tool:completed", (data) => {
    if (!taskId || data.taskId !== taskId) return
    setPhase("completed")
    if (notificationsRef.current && notifiedTaskRef.current !== taskId) {
      notifiedTaskRef.current = taskId
      notify("DiscGuard", `Limpeza de DMs concluída! ${progress} mensagens deletadas`)
    }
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
    if (!activeToken) return
    setStarting(true)
    setError("")
    try {
      const res = await api.runTool("limpar-dm-amigos", {
        tokenId: activeToken.id,
        delay: configDelay,
        fazerBackup,
        salvarMidiaLocal,
        fecharApos,
      })
      const data = res.data as { taskId: string; totalAmigos: number }
      setTaskId(data.taskId)
      setPhase("fetching")
      setProgress(0)
      setTotal(0)
      setTotalDms(data.totalAmigos)
      setDmIndex(0)
      setError("")
      notifiedTaskRef.current = null
      startTimeRef.current = Date.now()
      setElapsedSeconds(0)
      if (notificationsRef.current) notify("DiscGuard", `Limpeza de DMs iniciada (${data.totalAmigos} amigos)`)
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
    setStatusMessage("")
    setCurrentDm("")
    setCurrentAvatarUrl(null)
    setDmIndex(0)
    setTotalDms(0)
    setElapsedSeconds(0)
  }

  const pct = total > 0 ? Math.round((progress / total) * 100) : 0
  const alvo = currentDm ? { nome: currentDm, url: currentAvatarUrl } : null
  const amigo = { rotulo: "Amigo", valor: Math.min(dmIndex + 1, totalDms || dmIndex + 1), sufixo: `/${totalDms}` }
  const tempo = { rotulo: "Tempo", valor: formatarDuracao(elapsedSeconds) }

  if (phase === "idle") {
    return (
      <Ferramenta
        icone={Users}
        descricao="Apaga suas mensagens nas DMs de todos os seus amigos"
        partida={
          <Partida confirmar={{ titulo: "Limpar as DMs de todos os amigos?", texto: "Suas mensagens nas DMs de todos os amigos serão apagadas para todos. Não dá para desfazer.", acao: "Limpar DMs" }} perigo rotulo="Limpar DMs dos amigos" onIniciar={handleStart} carregando={starting} delay={configDelay} erro={error}
            aviso={<><strong>Não tem volta.</strong> Suas mensagens nas DMs de todos os amigos serão apagadas.</>} />
        }
      >
        <Opcoes>
          <Opcao icone={Archive} titulo="Fazer backup antes de apagar" descricao="Salva as mensagens de cada DM antes de apagar" ativo={fazerBackup} onChange={setFazerBackup} />
          {fazerBackup && (
            <Opcao dentro icone={HardDrive} titulo="Salvar mídia localmente" descricao="Baixa imagens, vídeos e arquivos para o disco" ativo={salvarMidiaLocal} onChange={setSalvarMidiaLocal} />
          )}
          <Opcao icone={MessageSquareX} titulo="Fechar DM após limpar" descricao="Fecha cada DM automaticamente depois de apagar" ativo={fecharApos} onChange={setFecharApos} />
        </Opcoes>
      </Ferramenta>
    )
  }

  if (phase === "backup") {
    const baixando = statusMessage.includes("Baixando")
    return (
      <Execucao estado="rodando" icone={Archive} avatar={alvo} titulo={currentDm || "Criando backup"} detalhe={statusMessage || "Preparando backup..."}
        pct={baixando && total > 0 ? pct : null} onCancelar={handleCancel}
        numeros={[
          { rotulo: baixando ? "Arquivos" : "Mensagens", valor: progress, sufixo: total > 0 && `/${total.toLocaleString("pt-BR")}` },
          amigo, tempo,
        ]} />
    )
  }

  if (phase === "fetching") {
    return (
      <Execucao estado="rodando" icone={Search} avatar={alvo} titulo={currentDm || "Buscando mensagens"} detalhe="Procurando suas mensagens nesta DM" pct={null} onCancelar={handleCancel}
        numeros={[{ rotulo: "Suas mensagens", valor: progress }, amigo, tempo]} />
    )
  }

  if (phase === "deleting") {
    return (
      <Execucao estado="rodando" icone={Trash2} avatar={alvo} titulo={currentDm || "Apagando mensagens"} detalhe="Apagando mensagens" pct={pct} onCancelar={handleCancel}
        numeros={[
          { rotulo: "Apagadas", valor: progress },
          { rotulo: "Restantes", valor: total - progress },
          amigo,
          { rotulo: "Velocidade", valor: velocidade(progress, elapsedSeconds), sufixo: "/s" },
          tempo,
        ]} />
    )
  }

  if (phase === "completed") {
    return (
      <Execucao estado="concluido" icone={Trash2} titulo="Limpeza concluída" detalhe="Suas mensagens nas DMs dos amigos foram removidas." onReiniciar={handleReset} reiniciar="Nova limpeza"
        numeros={[
          { rotulo: "Apagadas", valor: progress, tom: "success" },
          { rotulo: "Amigos", valor: totalDms },
          { rotulo: "Duração", valor: formatarDuracao(elapsedSeconds) },
          { rotulo: "Velocidade média", valor: velocidade(progress, elapsedSeconds), sufixo: "/s" },
        ]} />
    )
  }

  return (
    <Execucao estado="erro" icone={Trash2} titulo="A limpeza parou" detalhe={error} pct={pct} onReiniciar={handleReset}
      numeros={progress > 0 ? [{ rotulo: "Apagadas", valor: progress, sufixo: `/${total.toLocaleString("pt-BR")}` }, tempo] : undefined} />
  )
}
