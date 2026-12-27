import { useState, useEffect, useRef } from "react"
import { Input } from "@/components/ui/input"
import { ChannelPicker } from "@/components/channel-picker"
import { GuildPicker } from "@/components/guild-picker"
import { useTokens } from "@/hooks/use-tokens"
import { useWSEvent } from "@/hooks/use-websocket"
import { api } from "@/lib/api-client"
import { Ghost } from "lucide-react"
import { Ferramenta, Partida, Campo, CampoId, Escolhas, Execucao } from "@/components/hud/kit"
import type { WSToolProgress, WSToolCompleted, WSToolError, WSToolWarning } from "@/types/websocket"

type Phase = "idle" | "running" | "completed" | "error"
type Modo = "dm" | "channel"

const MODOS: ReadonlyArray<{ id: Modo; titulo: string; desc: string }> = [
  { id: "dm", titulo: "DM", desc: "Só o alvo vê o indicador" },
  { id: "channel", titulo: "Canal de texto", desc: "Todo o canal vê o indicador" },
]

export default function PaginaAssombracao() {
  const { activeToken } = useTokens()
  const [mode, setMode] = useState<Modo>("dm")
  const [userId, setUserId] = useState("")
  const [guildId, setGuildId] = useState("")
  const [channelId, setChannelId] = useState("")
  const [starting, setStarting] = useState(false)
  const [phase, setPhase] = useState<Phase>("idle")
  const [error, setError] = useState("")
  const [taskId, setTaskId] = useState<string | null>(null)
  const [status, setStatus] = useState("")
  const [targetName, setTargetName] = useState("")
  const [channelName, setChannelName] = useState("")
  const [guildName, setGuildName] = useState<string | null>(null)
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [signals, setSignals] = useState(0)
  const [warnings, setWarnings] = useState<string[]>([])

  const taskIdRef = useRef<string | null>(null)
  useEffect(() => { taskIdRef.current = taskId }, [taskId])

  useWSEvent<WSToolProgress>("tool:progress", (data) => {
    if (data.taskId !== taskIdRef.current) return
    if (data.message) setStatus(data.message)
    if (typeof data.progress === "number") setSignals(data.progress)
  })

  useWSEvent<WSToolCompleted>("tool:completed", (data) => {
    if (data.taskId !== taskIdRef.current) return
    setPhase("completed")
  })

  useWSEvent<WSToolError>("tool:error", (data) => {
    if (data.taskId !== taskIdRef.current) return
    setError((data as any).error || "Erro desconhecido")
    setPhase("error")
  })

  useWSEvent<WSToolWarning>("tool:warning", (data) => {
    if (data.taskId !== taskIdRef.current) return
    setWarnings((prev) => (prev.includes(data.message) ? prev : [...prev.slice(-3), data.message]))
  })

  useEffect(() => {
    api.getTasks().then(res => {
      const tasks = ((res as any).data || []) as any[]
      const running = tasks.find((t: any) =>
        (t.status === 'running' || t.status === 'paused') &&
        t.tool === 'assombracao'
      )
      if (running) {
        setTaskId(running.id)
        setMode(running.config?.mode === 'channel' ? 'channel' : 'dm')
        setUserId(running.config?.userId || '')
        setChannelId(running.config?.channelId || '')
        setGuildId(running.config?.guildId || '')
        setTargetName(running.config?.targetName || '')
        setChannelName(running.config?.channelName || '')
        setGuildName(running.config?.guildName || null)
        setAvatarUrl(running.config?.avatarUrl || null)
        setSignals(running.progress || 0)
        if (running.results?.length > 0) {
          setStatus(running.results[running.results.length - 1].message)
        } else {
          setStatus(`Assombração ativa em ${running.config?.targetName || '...'}`)
        }
        setPhase('running')
      }
    }).catch(() => {})
  }, [])

  const canStart = activeToken && (mode === "dm" ? !!userId.trim() : !!channelId.trim() && !!guildId.trim())

  const handleStart = async () => {
    if (!activeToken || !canStart) return
    setStarting(true)
    setError("")
    setWarnings([])
    setSignals(0)
    try {
      const res = await api.runTool("assombracao", {
        tokenId: activeToken.id,
        mode,
        userId: mode === "dm" ? userId.trim() : undefined,
        channelId: mode === "channel" ? channelId.trim() : undefined,
      })
      const data = res.data as {
        taskId: string
        targetName: string
        channelName: string
        guildName: string | null
        mode: Modo
        avatarUrl: string | null
      }
      setTaskId(data.taskId)
      setTargetName(data.targetName)
      setChannelName(data.channelName)
      setGuildName(data.guildName)
      setAvatarUrl(data.avatarUrl)
      setStatus(`Assombração ativa em ${data.targetName}`)
      setPhase("running")
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Erro")
      setPhase("error")
    } finally {
      setStarting(false)
    }
  }

  const handleStop = async () => {
    if (!taskId) return
    try {
      await api.delete(`/tools/assombracao/${taskId}`)
      setPhase("completed")
    } catch {}
  }

  const handleReset = () => {
    setPhase("idle"); setError(""); setTaskId(null); setStatus(""); setTargetName("")
    setChannelName(""); setGuildName(null); setAvatarUrl(null); setSignals(0); setWarnings([])
  }

  if (phase === "idle") {
    return (
      <Ferramenta
        icone={Ghost}
        descricao={"Acende o \"está digitando…\" em uma DM ou canal sem enviar mensagem nenhuma"}
        partida={<Partida rotulo="Assombrar" icone={Ghost} onIniciar={handleStart} carregando={starting} desativado={!canStart} erro={error} aviso="A cada 8 segundos a conta renova o indicador de digitação. Nada é enviado e não fica registro no histórico. Roda até você clicar em Parar." />}
      >
        <Campo rotulo="Onde assombrar">
          <Escolhas rotulo="Onde assombrar" valor={mode} onChange={(v) => setMode(v)} opcoes={MODOS} desativado={!activeToken} />
        </Campo>
        {mode === "dm" ? (
          <Campo rotulo="ID do usuário" dica="A conta precisa conseguir abrir DM com essa pessoa">
            <Input
              placeholder="Colar ID do usuário"
              aria-label="ID do usuário"
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              disabled={!activeToken}
              className="h-11 border-border bg-secondary/40 font-mono text-sm"
            />
          </Campo>
        ) : (
          <>
            <CampoId rotulo="Servidor" valor={guildId} onChange={setGuildId} placeholder="ID do servidor" desativado={!activeToken}>
              <GuildPicker onSelect={(id) => { setGuildId(id); setChannelId("") }} disabled={!activeToken} />
            </CampoId>
            <CampoId rotulo="Canal de texto" valor={channelId} onChange={setChannelId} placeholder="ID do canal de texto" desativado={!activeToken}>
              <ChannelPicker onSelect={setChannelId} disabled={!activeToken || !guildId} type="text" guildId={guildId || undefined} />
            </CampoId>
          </>
        )}
      </Ferramenta>
    )
  }

  if (phase === "running") {
    return (
      <Execucao estado="rodando" icone={Ghost} titulo={targetName || "Assombração"} detalhe={status} pct={null} avatar={{ nome: targetName || "?", url: avatarUrl }} avisos={warnings} onCancelar={handleStop} cancelar="Parar"
        numeros={[
          { rotulo: "Onde", valor: mode === "dm" ? "DM" : (channelName ? `#${channelName}` : "Canal") },
          guildName ? { rotulo: "Servidor", valor: guildName } : null,
          { rotulo: "Sinais", valor: signals },
        ]} />
    )
  }

  if (phase === "completed") {
    return <Execucao estado="concluido" icone={Ghost} titulo="Assombração dispersou" detalhe={targetName || undefined} onReiniciar={handleReset} />
  }

  return <Execucao estado="erro" icone={Ghost} titulo="A assombração parou" detalhe={error} onReiniciar={handleReset} />
}
