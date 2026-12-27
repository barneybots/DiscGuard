import { useState, useEffect, useRef } from "react"
import { useTokens } from "@/hooks/use-tokens"
import { api } from "@/lib/api-client"
import { useWSEvent } from "@/hooks/use-websocket"
import { ws } from "@/lib/ws-client"
import { LogOut } from "lucide-react"
import { Ferramenta, Partida, Aviso, Execucao } from "@/components/hud/kit"
import { formatarDuracao } from "@/lib/hud-store"
import type { WSToolProgress, WSToolCompleted, WSToolError } from "@/types/websocket"
import type { AppSettings } from "@/types/api"

type Phase = "idle" | "running" | "completed" | "error"

export default function PaginaSairServidores() {
  const { activeToken } = useTokens()
  const [configDelay, setConfigDelay] = useState(1000)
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

  useEffect(() => {
    api.getTasks().then(res => {
      const tasks = ((res as any).data || []) as any[]
      const running = tasks.find((t: any) => t.status === 'running' && t.tool === 'remover-servidores')
      if (running) {
        setTaskId(running.id)
        setProgress(running.progress ?? 0)
        setTotal(running.total ?? 0)
        startTimeRef.current = new Date(running.startedAt).getTime()
        setElapsedSeconds(Math.floor((Date.now() - startTimeRef.current) / 1000))
        if (running.results?.length > 0) {
          setStatusMessage(running.results[running.results.length - 1].message)
        }
        setPhase('running')
      }
    }).catch(() => {})
  }, [])

  const handleStart = async () => {
    if (!activeToken) return
    setStarting(true)
    setError("")
    try {
      const res = await api.runTool("remover-servidores", {
        tokenId: activeToken.id,
        delay: configDelay,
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
        icone={LogOut}
        descricao="Sai de todos os servidores da sua conta"
        partida={<Partida confirmar={{ titulo: "Sair de todos os servidores?", texto: "Você sai de todos os servidores da conta. Para voltar, precisa de um convite de cada um.", acao: "Sair de todos" }} perigo rotulo="Sair de todos os servidores" icone={LogOut} onIniciar={handleStart} carregando={starting} delay={configDelay} erro={error} />}
      >
        <Aviso tom="erro"><strong>Não tem volta.</strong> Você sairá de todos os servidores. Para voltar a um deles, será preciso um convite.</Aviso>
      </Ferramenta>
    )
  }

  if (phase === "running") {
    return (
      <Execucao estado="rodando" icone={LogOut} titulo="Saindo dos servidores" detalhe={statusMessage || "Processando"} pct={total > 0 ? pct : null} onCancelar={handleCancel}
        numeros={[
          { rotulo: "Feito", valor: progress, sufixo: `/${total.toLocaleString("pt-BR")}` },
          { rotulo: "Restantes", valor: Math.max(0, total - progress) },
          { rotulo: "Tempo", valor: formatarDuracao(elapsedSeconds) },
        ]} />
    )
  }

  if (phase === "completed") {
    return (
      <Execucao estado="concluido" icone={LogOut} titulo="Você saiu dos servidores" onReiniciar={handleReset}
        numeros={[
          { rotulo: "Servidores", valor: progress, tom: "success" },
          { rotulo: "Duração", valor: formatarDuracao(elapsedSeconds) },
        ]} />
    )
  }

  return <Execucao estado="erro" icone={LogOut} titulo="A saída parou" detalhe={error} pct={pct} onReiniciar={handleReset} />
}
