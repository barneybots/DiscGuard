import { useState, useEffect, useRef } from "react"
import { Button } from "@/components/ui/button"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { ChannelPicker } from "@/components/channel-picker"
import { useTokens } from "@/hooks/use-tokens"
import { useWSEvent } from "@/hooks/use-websocket"
import { api } from "@/lib/api-client"
import { Ear, EarOff, Mic, MicOff, Timer } from "lucide-react"
import { Ferramenta, Partida, Campo, Opcoes, Opcao, Execucao, CampoId } from "@/components/hud/kit"
import type { WSToolProgress, WSToolCompleted, WSToolError } from "@/types/websocket"
import type { ToolTask } from "@/types/tools"

type Phase = "idle" | "running" | "completed" | "error"

interface ChannelMember {
  userId: string
  username: string
  avatar: string | null
}

export default function PaginaFarmCall() {
  const { activeToken } = useTokens()
  const [channelId, setChannelId] = useState("")
  const [selfMute, setSelfMute] = useState(false)
  const [selfDeaf, setSelfDeaf] = useState(false)
  const [starting, setStarting] = useState(false)
  const [phase, setPhase] = useState<Phase>("idle")
  const [error, setError] = useState("")
  const [taskId, setTaskId] = useState<string | null>(null)
  const [status, setStatus] = useState("")
  const [elapsed, setElapsed] = useState(0)
  const [guildName, setGuildName] = useState("")
  const [guildIcon, setGuildIcon] = useState<string | null>(null)
  const [channelName, setChannelName] = useState("")
  const [isMuted, setIsMuted] = useState(false)
  const [isDeaf, setIsDeaf] = useState(false)
  const [members, setMembers] = useState<Map<string, ChannelMember>>(new Map())
  const startTime = useRef<number | null>(null)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    api.getTasks().then(res => {
      const tasks = ((res as any).data || []) as ToolTask[]
      const running = tasks.find(t =>
        (t.status === 'running' || t.status === 'paused') &&
        t.tool === 'call-utils' &&
        (t.config as any)?.subAction === 'farm-hours'
      )
      if (running) {
        setTaskId(running.id)
        setChannelName((running.config as any)?.channelName || '')
        setGuildName((running.config as any)?.guildName || '')
        setGuildIcon((running.config as any)?.guildIcon || null)
        setIsMuted((running.config as any)?.selfMute ?? false)
        setIsDeaf((running.config as any)?.selfDeaf ?? false)
        startTime.current = new Date(running.startedAt).getTime()
        setElapsed(Math.floor((Date.now() - startTime.current) / 1000))
        if (running.results?.length > 0) {
          setStatus(running.results[running.results.length - 1].message)
        }
        timerRef.current = setInterval(() => {
          setElapsed(Math.floor((Date.now() - (startTime.current ?? Date.now())) / 1000))
        }, 1000)
        setPhase('running')
      }
    }).catch(() => {})
  }, [])

  useWSEvent<{
    taskId: string
    userId: string
    username: string
    avatar: string | null
    speaking: boolean
  }>("audio:speaking", (data) => {
    if (data.taskId !== taskId) return
    setMembers(prev => {
      const next = new Map(prev)
      if (data.speaking) {
        next.set(data.userId, { userId: data.userId, username: data.username, avatar: data.avatar })
      } else {
        next.delete(data.userId)
      }
      return next
    })
  })

  useWSEvent<WSToolProgress>("tool:progress", (data) => {
    if (data.taskId !== taskId) return
    if (data.message) setStatus(data.message)
  })

  useWSEvent<WSToolCompleted>("tool:completed", (data) => {
    if (data.taskId !== taskId) return
    setPhase("completed")
    if (timerRef.current) clearInterval(timerRef.current)
  })

  useWSEvent<WSToolError>("tool:error", (data) => {
    if (data.taskId !== taskId) return
    setError((data as any).error || "Erro desconhecido")
    setPhase("error")
    if (timerRef.current) clearInterval(timerRef.current)
  })

  useEffect(() => {
    return () => { if (timerRef.current) clearInterval(timerRef.current) }
  }, [])

  const handleStart = async () => {
    if (!activeToken || !channelId.trim()) return
    setStarting(true)
    setError("")
    try {
      const res = await api.runTool("call-utils", {
        tokenId: activeToken.id,
        action: "farm-hours",
        channelId: channelId.trim(),
        selfMute,
        selfDeaf,
      })
      const data = res.data as { taskId: string; channel: string; guild: string; guildId: string; guildIcon: string | null; selfMute: boolean; selfDeaf: boolean }
      setTaskId(data.taskId)
      setChannelName(data.channel)
      setGuildName(data.guild || '')
      setGuildIcon(data.guildIcon || null)
      setIsMuted(data.selfMute)
      setIsDeaf(data.selfDeaf)
      setStatus(`Farmando em ${data.channel}...`)
      setPhase("running")
      startTime.current = Date.now()
      timerRef.current = setInterval(() => {
        setElapsed(Math.floor((Date.now() - (startTime.current ?? Date.now())) / 1000))
      }, 1000)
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
      await api.delete(`/tools/call-utils/${taskId}`)
      setPhase("completed")
      if (timerRef.current) clearInterval(timerRef.current)
    } catch {}
  }

  const handleToggleMute = async () => {
    if (!taskId) return
    const newMute = !isMuted
    try {
      await api.patch(`/tools/call-utils/${taskId}/mute`, { mute: newMute })
      setIsMuted(newMute)
    } catch {}
  }

  const handleToggleDeaf = async () => {
    if (!taskId) return
    const newDeaf = !isDeaf
    try {
      await api.patch(`/tools/call-utils/${taskId}/deaf`, { deaf: newDeaf })
      setIsDeaf(newDeaf)
    } catch {}
  }

  const handleReset = () => {
    setPhase("idle"); setError(""); setTaskId(null); setStatus(""); setElapsed(0)
    setGuildName(""); setGuildIcon(null); setChannelName(""); setMembers(new Map())
    startTime.current = null
  }

  const relogio = (s: number) => [s / 3600, (s % 3600) / 60, s % 60].map((n) => String(Math.floor(n)).padStart(2, "0")).join(":")
  const servidor = { nome: guildName || "Servidor", url: guildIcon }

  if (phase === "idle") {
    return (
      <Ferramenta
        icone={Timer}
        descricao="Entra em um canal de voz e fica lá contando horas"
        partida={<Partida rotulo="Entrar e contar horas" rotuloCarregando="Entrando..." icone={Timer} onIniciar={handleStart} carregando={starting} desativado={!channelId.trim()} />}
      >
        <CampoId rotulo="Canal de voz" valor={channelId} onChange={setChannelId} placeholder="ID do canal de voz" desativado={!activeToken}>
          <ChannelPicker onSelect={setChannelId} disabled={!activeToken} type="voice" />
        </CampoId>
        <Opcoes>
          <Opcao icone={selfMute ? MicOff : Mic} titulo="Entrar mutado" descricao="Seu microfone fica desligado" ativo={selfMute} onChange={setSelfMute} />
          <Opcao icone={selfDeaf ? EarOff : Ear} titulo="Entrar ensurdecido" descricao="Você não escuta a call" ativo={selfDeaf} onChange={setSelfDeaf} />
        </Opcoes>
      </Ferramenta>
    )
  }

  if (phase === "running") {
    return (
      <Execucao estado="rodando" icone={Timer} titulo={channelName || "Canal de voz"} detalhe={status || guildName} pct={null} avatar={servidor} onCancelar={handleStop} cancelar="Sair da call"
        acoes={<>
          <Button variant="outline" aria-pressed={isMuted} onClick={handleToggleMute}>{isMuted ? <MicOff size={16} /> : <Mic size={16} />}{isMuted ? "Desmutar" : "Mutar"}</Button>
          <Button variant="outline" aria-pressed={isDeaf} onClick={handleToggleDeaf}>{isDeaf ? <EarOff size={16} /> : <Ear size={16} />}{isDeaf ? "Voltar a ouvir" : "Ensurdecer"}</Button>
        </>}>
        <p className="hud-relogio">{relogio(elapsed)}</p>
        {members.size > 0 && (
          <Campo rotulo={`Falando agora (${members.size})`}>
            <ul className="hud-pessoas">
              {Array.from(members.values()).map((m) => (
                <li key={m.userId}>
                  <Avatar className="h-6 w-6">
                    <AvatarImage src={m.avatar || undefined} alt="" />
                    <AvatarFallback className="text-[10px]">{m.username.charAt(0).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  {m.username}
                </li>
              ))}
            </ul>
          </Campo>
        )}
      </Execucao>
    )
  }

  if (phase === "completed") {
    return (
      <Execucao estado="concluido" icone={Timer} titulo="Você saiu da call" detalhe={[guildName, channelName].filter(Boolean).join(", ")} onReiniciar={handleReset}
        numeros={[{ rotulo: "Tempo em call", valor: relogio(elapsed), tom: "success" }]} />
    )
  }

  return <Execucao estado="erro" icone={Timer} titulo="A contagem parou" detalhe={error} onReiniciar={handleReset} />
}
