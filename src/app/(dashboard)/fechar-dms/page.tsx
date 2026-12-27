import { useState, useEffect, useRef, type ReactNode } from "react"
import { useTokens } from "@/hooks/use-tokens"
import { api } from "@/lib/api-client"
import { useWSEvent } from "@/hooks/use-websocket"
import { ws } from "@/lib/ws-client"
import { Layers, MessageSquare, MessageSquareX, Users } from "lucide-react"
import { Ferramenta, Partida, Campo, Escolhas, Execucao } from "@/components/hud/kit"
import { formatarDuracao } from "@/lib/hud-store"
import type { WSToolProgress, WSToolCompleted, WSToolError } from "@/types/websocket"

type Phase = "idle" | "running" | "completed" | "error"
type Modo = "dms" | "grupos" | "ambos"

const MODOS: { id: Modo; titulo: string; desc: string; icone: ReactNode }[] = [
  { id: "dms", titulo: "Só DMs", desc: "Fecha apenas DMs 1-a-1", icone: <MessageSquare size={16} /> },
  { id: "grupos", titulo: "Só grupos", desc: "Sai apenas dos grupos", icone: <Users size={16} /> },
  { id: "ambos", titulo: "DMs + grupos", desc: "Fecha DMs e sai dos grupos", icone: <Layers size={16} /> },
]

export default function PaginaFecharDms() {
  const { activeToken } = useTokens()
  const [modo, setModo] = useState<Modo>("dms")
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
      const running = tasks.find((t: any) => t.status === 'running' && t.tool === 'fechar-dms')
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
      const res = await api.runTool("fechar-dms", {
        tokenId: activeToken.id,
        modo,
      })
      const data = res.data as { taskId: string }
      setTaskId(data.taskId)
      setPhase("running")
      setProgress(0)
      setTotal(0)
      startTimeRef.current = Date.now()
      setElapsedSeconds(0)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Erro ao fechar DMs")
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
  const labelAlvo = modo === "grupos" ? "grupos" : modo === "ambos" ? "DMs e grupos" : "DMs"

  if (phase === "idle") {
    return (
      <Ferramenta
        icone={MessageSquareX}
        descricao="Tira conversas da sua lista sem apagar mensagens"
        partida={
          <Partida
            rotulo={modo === "grupos" ? "Sair de todos os grupos" : modo === "ambos" ? "Fechar DMs e sair dos grupos" : "Fechar todas as DMs"}
            icone={MessageSquareX} onIniciar={handleStart} carregando={starting} erro={error}
            perigo={modo !== "dms"}
            confirmar={modo !== "dms" && { titulo: "Sair de todos os grupos?", texto: "Você sai de todos os grupos da conta. Para voltar, alguém precisa convidar você de novo.", acao: "Sair dos grupos" }}
            aviso={modo !== "dms" && "Sair de um grupo não tem volta: só com novo convite."}
          />
        }
      >
        <Campo rotulo="O que fechar">
          <Escolhas rotulo="O que fechar" valor={modo} onChange={setModo} opcoes={MODOS} />
        </Campo>
        <p className="hud-nota">
          {modo === "grupos"
            ? <>Você sairá de <strong>todos os grupos</strong>.</>
            : modo === "ambos"
              ? <>Fecha todas as DMs 1-a-1 e sai de <strong>todos os grupos</strong>. As mensagens não são apagadas.</>
              : <>Fecha todas as conversas privadas abertas. As mensagens <strong>não</strong> são apagadas, a DM só sai da lista.</>}
        </p>
      </Ferramenta>
    )
  }

  if (phase === "running") {
    return (
      <Execucao estado="rodando" icone={MessageSquareX} titulo={`Fechando ${labelAlvo}`} detalhe={statusMessage || "Processando"} pct={total > 0 ? pct : null} onCancelar={handleCancel}
        numeros={[
          { rotulo: "Feito", valor: progress, sufixo: `/${total.toLocaleString("pt-BR")}` },
          { rotulo: "Tempo", valor: formatarDuracao(elapsedSeconds) },
        ]} />
    )
  }

  if (phase === "completed") {
    return (
      <Execucao estado="concluido" icone={MessageSquareX} titulo="Tudo fechado" onReiniciar={handleReset}
        numeros={[
          { rotulo: "Processados", valor: progress, sufixo: `/${total.toLocaleString("pt-BR")}`, tom: "success" },
          { rotulo: "Duração", valor: formatarDuracao(elapsedSeconds) },
        ]} />
    )
  }

  return <Execucao estado="erro" icone={MessageSquareX} titulo="Não deu para fechar" detalhe={error} pct={pct} onReiniciar={handleReset} />
}
