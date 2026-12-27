import { useState, useEffect, useRef } from "react"
import { ChannelPicker } from "@/components/channel-picker"
import { GuildPicker } from "@/components/guild-picker"
import { useTokens } from "@/hooks/use-tokens"
import { useWSEvent } from "@/hooks/use-websocket"
import { api } from "@/lib/api-client"
import { Magnet } from "lucide-react"
import { Ferramenta, Partida, CampoId, Execucao } from "@/components/hud/kit"
import type { WSToolProgress, WSToolCompleted, WSToolError, WSToolWarning } from "@/types/websocket"

type Phase = "idle" | "running" | "completed" | "error"

export default function PaginaIma() {
  const { activeToken } = useTokens()
  const [guildId, setGuildId] = useState("")
  const [targetChannelId, setTargetChannelId] = useState("")
  const [starting, setStarting] = useState(false)
  const [phase, setPhase] = useState<Phase>("idle")
  const [error, setError] = useState("")
  const [taskId, setTaskId] = useState<string | null>(null)
  const [status, setStatus] = useState("")
  const [channelName, setChannelName] = useState("")
  const [guildName, setGuildName] = useState("")
  const [moved, setMoved] = useState(0)
  const [total, setTotal] = useState(0)
  const [warnings, setWarnings] = useState<string[]>([])

  const taskIdRef = useRef<string | null>(null)
  useEffect(() => { taskIdRef.current = taskId }, [taskId])

  useWSEvent<WSToolProgress>("tool:progress", (data) => {
    if (data.taskId !== taskIdRef.current) return
    if (data.message) setStatus(data.message)
    if (typeof data.progress === "number") setMoved(data.progress)
    if (typeof data.total === "number" && data.total > 0) setTotal(data.total)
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
        t.tool === 'ima'
      )
      if (running) {
        setTaskId(running.id)
        setGuildId(running.config?.guildId || '')
        setTargetChannelId(running.config?.targetChannelId || '')
        setChannelName(running.config?.channelName || '')
        setGuildName(running.config?.guildName || '')
        setMoved(running.progress || 0)
        setTotal(running.total || running.config?.total || 0)
        if (running.results?.length > 0) {
          setStatus(running.results[running.results.length - 1].message)
        } else {
          setStatus(`Ímã: puxando membros para ${running.config?.channelName || '...'}`)
        }
        setPhase('running')
      }
    }).catch(() => {})
  }, [])

  const handleStart = async () => {
    if (!activeToken || !guildId.trim() || !targetChannelId.trim()) return
    setStarting(true)
    setError("")
    setWarnings([])
    setMoved(0)
    try {
      const res = await api.runTool("ima", {
        tokenId: activeToken.id,
        guildId: guildId.trim(),
        targetChannelId: targetChannelId.trim(),
      })
      const data = res.data as {
        taskId: string
        total: number
        channelName: string
        guildName: string
      }
      setTaskId(data.taskId)
      setChannelName(data.channelName)
      setGuildName(data.guildName || '')
      setTotal(data.total)
      setStatus(`Ímã: 0/${data.total} membros para ${data.channelName}`)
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
      await api.delete(`/tools/ima/${taskId}`)
      setPhase("completed")
    } catch {}
  }

  const handleReset = () => {
    setPhase("idle"); setError(""); setTaskId(null); setStatus(""); setChannelName("")
    setGuildName(""); setMoved(0); setTotal(0); setWarnings([])
  }

  if (phase === "idle") {
    return (
      <Ferramenta
        icone={Magnet}
        descricao="Puxa todo mundo que está em calls do servidor para um canal de voz só"
        partida={
          <Partida rotulo="Puxar todos" icone={Magnet} onIniciar={handleStart} carregando={starting} desativado={!guildId.trim() || !targetChannelId.trim()} erro={error} aviso="Movimentação única: cada membro é movido uma vez, com pausa entre um e outro. Precisa de Mover Membros no canal de destino.">
            <p className="hud-partida-linha"><span>Membros</span><strong>todos das calls</strong></p>
          </Partida>
        }
      >
        <CampoId rotulo="Servidor" valor={guildId} onChange={setGuildId} placeholder="ID do servidor" desativado={!activeToken}>
          <GuildPicker onSelect={(id) => { setGuildId(id); setTargetChannelId("") }} disabled={!activeToken} />
        </CampoId>
        <CampoId rotulo="Canal de voz de destino" dica="Todos serão movidos para cá" valor={targetChannelId} onChange={setTargetChannelId} placeholder="ID do canal de voz" desativado={!activeToken}>
          <ChannelPicker onSelect={setTargetChannelId} disabled={!activeToken || !guildId} type="voice" guildId={guildId || undefined} />
        </CampoId>
      </Ferramenta>
    )
  }

  if (phase === "running") {
    const pct = total > 0 ? Math.round((moved / total) * 100) : null
    return (
      <Execucao estado="rodando" icone={Magnet} titulo={`Ímã para ${channelName || "canal"}`} detalhe={status} pct={pct} avisos={warnings} onCancelar={handleStop} cancelar="Parar"
        numeros={[
          { rotulo: "Servidor", valor: guildName || "Servidor" },
          { rotulo: "Canal", valor: channelName ? `#${channelName}` : "Canal" },
          { rotulo: "Movidos", valor: moved, sufixo: `/${total}` },
        ]} />
    )
  }

  if (phase === "completed") {
    return (
      <Execucao estado="concluido" icone={Magnet} titulo="Ímã concluído" detalhe={channelName ? `${moved} de ${total} membros em #${channelName}` : undefined} onReiniciar={handleReset}
        numeros={[
          { rotulo: "Movidos", valor: moved, sufixo: `/${total}` },
          { rotulo: "Canal", valor: channelName ? `#${channelName}` : "Canal" },
        ]} />
    )
  }

  return <Execucao estado="erro" icone={Magnet} titulo="O ímã parou" detalhe={error} onReiniciar={handleReset} />
}
