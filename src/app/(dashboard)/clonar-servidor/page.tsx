import { Fragment, useState, useEffect, useRef } from "react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { GuildPicker } from "@/components/guild-picker"
import { useTokens } from "@/hooks/use-tokens"
import { api } from "@/lib/api-client"
import { useWSEvent } from "@/hooks/use-websocket"
import { ws } from "@/lib/ws-client"
import { ArrowRight, Copy } from "lucide-react"
import { Ferramenta, Partida, Execucao, CampoId } from "@/components/hud/kit"
import { formatarDuracao } from "@/lib/hud-store"
import type { WSToolProgress, WSToolCompleted, WSToolError } from "@/types/websocket"

type Phase = "idle" | "running" | "completed" | "error"

export default function PaginaClonarServidor() {
  const { activeToken } = useTokens()
  const [sourceGuildId, setSourceGuildId] = useState("")
  const [targetGuildId, setTargetGuildId] = useState("")
  const [starting, setStarting] = useState(false)

  const [taskId, setTaskId] = useState<string | null>(null)
  const [phase, setPhase] = useState<Phase>("idle")
  const [progress, setProgress] = useState(0)
  const [total, setTotal] = useState(0)
  const [error, setError] = useState("")
  const [statusMessage, setStatusMessage] = useState("")
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const startTimeRef = useRef<number>(0)
  const [sourceGuildName, setSourceGuildName] = useState("")
  const [sourceGuildIcon, setSourceGuildIcon] = useState<string | null>(null)
  const [targetGuildName, setTargetGuildName] = useState("")
  const [targetGuildIcon, setTargetGuildIcon] = useState<string | null>(null)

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
      const running = tasks.find((t: any) => t.status === 'running' && t.tool === 'clonar-servidor')
      if (running) {
        setTaskId(running.id)
        setProgress(running.progress ?? 0)
        setTotal(running.total ?? 0)
        startTimeRef.current = new Date(running.startedAt).getTime()
        setElapsedSeconds(Math.floor((Date.now() - startTimeRef.current) / 1000))
        setSourceGuildName((running as any).config?.sourceGuildName || '')
        setSourceGuildIcon((running as any).config?.sourceGuildIcon || null)
        setTargetGuildName((running as any).config?.targetGuildName || '')
        setTargetGuildIcon((running as any).config?.targetGuildIcon || null)
        if (running.results?.length > 0) {
          setStatusMessage(running.results[running.results.length - 1].message)
        }
        setPhase('running')
      }
    }).catch(() => {})
  }, [])

  const handleStart = async () => {
    if (!activeToken || !sourceGuildId.trim() || !targetGuildId.trim()) return
    setStarting(true)
    setError("")
    try {
      const res = await api.runTool("clonar-servidor", {
        tokenId: activeToken.id,
        sourceGuildId: sourceGuildId.trim(),
        targetGuildId: targetGuildId.trim(),
      })
      const data = res.data as { taskId: string; sourceGuild: { id: string; name: string; icon: string | null }; targetGuild: { id: string; name: string; icon: string | null } }
      setTaskId(data.taskId)
      setSourceGuildName(data.sourceGuild.name)
      setSourceGuildIcon(data.sourceGuild.icon)
      setTargetGuildName(data.targetGuild.name)
      setTargetGuildIcon(data.targetGuild.icon)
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
    setSourceGuildName("")
    setSourceGuildIcon(null)
    setTargetGuildName("")
    setTargetGuildIcon(null)
  }

  const pct = total > 0 ? Math.round((progress / total) * 100) : 0

  const rota = (
    <div className="hud-rota">
      {[{ nome: sourceGuildName || "Origem", url: sourceGuildIcon }, { nome: targetGuildName || "Destino", url: targetGuildIcon }].map((g, i) => (
        <Fragment key={i}>
          {i === 1 && <ArrowRight size={18} />}
          <Avatar className="h-9 w-9">
            <AvatarImage src={g.url || undefined} alt="" />
            <AvatarFallback>{g.nome.charAt(0).toUpperCase()}</AvatarFallback>
          </Avatar>
          <strong>{g.nome}</strong>
        </Fragment>
      ))}
    </div>
  )

  if (phase === "idle") {
    return (
      <Ferramenta
        icone={Copy}
        descricao="Copia cargos, canais, emojis e figurinhas de um servidor para outro"
        partida={<Partida confirmar={{ titulo: "Substituir o servidor de destino?", texto: <>O servidor de ID <strong>{targetGuildId.trim()}</strong> perde os canais, cargos, emojis e figurinhas que tem hoje. Não dá para desfazer.</>, acao: "Substituir" }} perigo rotulo="Clonar servidor" icone={Copy} onIniciar={handleStart} carregando={starting} desativado={!sourceGuildId.trim() || !targetGuildId.trim()} erro={error} aviso={<>O destino perde os canais, cargos, emojis e figurinhas que tem hoje. <strong>Confira o ID.</strong></>} />}
      >
        <CampoId rotulo="Copiar de" valor={sourceGuildId} onChange={setSourceGuildId} placeholder="ID do servidor de origem" desativado={!activeToken}>
          <GuildPicker onSelect={setSourceGuildId} disabled={!activeToken} />
        </CampoId>
        <CampoId rotulo="Substituir" valor={targetGuildId} onChange={setTargetGuildId} placeholder="ID do servidor que recebe a cópia" desativado={!activeToken}>
          <GuildPicker onSelect={setTargetGuildId} disabled={!activeToken} />
        </CampoId>
      </Ferramenta>
    )
  }

  if (phase === "running") {
    return (
      <Execucao estado="rodando" icone={Copy} titulo="Clonando servidor" detalhe={statusMessage || "Lendo o servidor de origem"} pct={total > 0 ? pct : null} onCancelar={handleCancel}
        numeros={[
          { rotulo: "Etapas", valor: progress, sufixo: `/${total.toLocaleString("pt-BR")}` },
          { rotulo: "Restantes", valor: Math.max(0, total - progress) },
          { rotulo: "Tempo", valor: formatarDuracao(elapsedSeconds) },
        ]}>
        {rota}
      </Execucao>
    )
  }

  if (phase === "completed") {
    return (
      <Execucao estado="concluido" icone={Copy} titulo="Servidor clonado" onReiniciar={handleReset}
        numeros={[
          { rotulo: "Etapas", valor: progress, tom: "success" },
          { rotulo: "Duração", valor: formatarDuracao(elapsedSeconds) },
        ]}>
        {rota}
      </Execucao>
    )
  }

  return <Execucao estado="erro" icone={Copy} titulo="A clonagem parou" detalhe={error} pct={pct} onReiniciar={handleReset} />
}
