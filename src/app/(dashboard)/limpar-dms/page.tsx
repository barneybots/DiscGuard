import { useState, useEffect, useRef } from "react"
import { useTokens } from "@/hooks/use-tokens"
import { api } from "@/lib/api-client"
import { useWSEvent } from "@/hooks/use-websocket"
import { ws } from "@/lib/ws-client"
import { Archive, HardDrive, MessageSquareX, Trash2 } from "lucide-react"
import { Ferramenta, Partida, Opcoes, Opcao, Execucao } from "@/components/hud/kit"
import { formatarDuracao } from "@/lib/hud-store"
import type { WSToolProgress, WSToolCompleted, WSToolError } from "@/types/websocket"
import type { AppSettings } from "@/types/api"

type Phase = "idle" | "running" | "completed" | "error"

export default function PaginaLimparDmsAbertas() {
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
  const [statusMessage, setStatusMessage] = useState("")
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const startTimeRef = useRef<number>(0)

  useEffect(() => {
    api.getRunningTasks().then((res) => {
      const tasks = (res.data || []) as Array<{
        id: string; tool: string; status: string; progress: number; total: number;
        startedAt?: string; lastMessage?: string
      }>
      const running = tasks.find((t) => t.tool === "limpar-dms-abertas" && (t.status === "running" || t.status === "paused"))
      if (running) {
        setTaskId(running.id)
        setProgress(running.progress)
        setTotal(running.total)
        if (running.lastMessage) setStatusMessage(running.lastMessage)
        setPhase("running")
        if (running.startedAt) startTimeRef.current = new Date(running.startedAt).getTime()
      }
    }).catch(() => {})
  }, [])

  useEffect(() => {
    api.getSettings().then((res) => {
      const data = res.data as AppSettings
      if (data?.delay) setConfigDelay(data.delay)
    }).catch(() => {})
  }, [])

  useEffect(() => {
    if (phase !== "running") return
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
    setPhase("running")
  })

  useWSEvent<WSToolCompleted>("tool:completed", (data) => {
    if (!taskId || data.taskId !== taskId) return
    setPhase("completed")
  })

  useWSEvent<WSToolError>("tool:error", (data) => {
    if (!taskId || data.taskId !== taskId) return
    setPhase("error")
    setError(data.error || "Erro desconhecido")
  })

  const handleStart = async () => {
    if (!activeToken) return
    setStarting(true)
    setError("")
    try {
      const res = await api.runTool("limpar-dms-abertas", {
        tokenId: activeToken.id,
        delay: configDelay,
        fazerBackup,
        salvarMidiaLocal,
        fecharApos,
      })
      const data = res.data as { taskId: string }
      setTaskId(data.taskId)
      setPhase("running")
      setProgress(0)
      setTotal(0)
      startTimeRef.current = Date.now()
      setElapsedSeconds(0)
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
    setElapsedSeconds(0)
  }

  const pct = total > 0 ? Math.round((progress / total) * 100) : 0

  if (phase === "idle") {
    return (
      <Ferramenta
        icone={Trash2}
        descricao="Apaga suas mensagens em todas as DMs abertas"
        partida={<Partida confirmar={{ titulo: "Limpar todas as DMs abertas?", texto: "Suas mensagens em todas as DMs abertas serão apagadas para todos. Não dá para desfazer.", acao: "Limpar todas" }} rotulo="Limpar todas as DMs abertas" onIniciar={handleStart} carregando={starting} delay={configDelay} erro={error} />}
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

  if (phase === "running") {
    return (
      <Execucao estado="rodando" icone={Trash2} titulo="Limpando DMs abertas" detalhe={statusMessage || "Processando as conversas"} pct={total > 0 ? pct : null} onCancelar={handleCancel}
        numeros={[
          { rotulo: "Feito", valor: progress, sufixo: `/${total.toLocaleString("pt-BR")}` },
          { rotulo: "Tempo", valor: formatarDuracao(elapsedSeconds) },
        ]} />
    )
  }

  if (phase === "completed") {
    return (
      <Execucao estado="concluido" icone={Trash2} titulo="Limpeza concluída" onReiniciar={handleReset}
        numeros={[
          { rotulo: "Mensagens apagadas", valor: progress, tom: "success" },
          { rotulo: "Duração", valor: formatarDuracao(elapsedSeconds) },
        ]} />
    )
  }

  return <Execucao estado="erro" icone={Trash2} titulo="A limpeza parou" detalhe={error} pct={pct} onReiniciar={handleReset} />
}
