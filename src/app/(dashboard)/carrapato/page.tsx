import { useState, useEffect, useRef } from "react"
import { GuildPicker } from "@/components/guild-picker"
import { UserSelect } from "@/components/user-select"
import { useTokens } from "@/hooks/use-tokens"
import { useWSEvent } from "@/hooks/use-websocket"
import { api } from "@/lib/api-client"
import { Bug } from "lucide-react"
import { Ferramenta, Partida, Campo, Execucao, CampoId } from "@/components/hud/kit"
import type { WSToolProgress, WSToolCompleted, WSToolError, WSToolWarning } from "@/types/websocket"

type Phase = "idle" | "running" | "completed" | "error"

export default function PaginaCarrapato() {
  const { activeToken } = useTokens()
  const [guildId, setGuildId] = useState("")
  const [userId, setUserId] = useState("")
  const [starting, setStarting] = useState(false)
  const [phase, setPhase] = useState<Phase>("idle")
  const [error, setError] = useState("")
  const [taskId, setTaskId] = useState<string | null>(null)
  const [status, setStatus] = useState("")
  const [username, setUsername] = useState("")
  const [guildName, setGuildName] = useState("")
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [guildIcon, setGuildIcon] = useState<string | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])

  const taskIdRef = useRef<string | null>(null)
  useEffect(() => { taskIdRef.current = taskId }, [taskId])

  useWSEvent<WSToolProgress>("tool:progress", (data) => {
    if (data.taskId !== taskIdRef.current) return
    setStatus(data.message)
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
        t.tool === 'carrapato'
      )
      if (running) {
        setTaskId(running.id)
        setGuildId(running.config?.guildId || '')
        setUserId(running.config?.userId || '')
        setUsername(running.config?.username || '')
        setGuildName(running.config?.guildName || '')
        setGuildIcon(running.config?.guildIcon || null)
        setAvatarUrl(running.config?.avatarUrl || null)
        if (running.results?.length > 0) {
          setStatus(running.results[running.results.length - 1].message)
        } else {
          setStatus(`Carrapato ativo seguindo ${running.config?.username || '...'}`)
        }
        setPhase('running')
      }
    }).catch(() => {})
  }, [])

  const handleStart = async () => {
    if (!activeToken || !guildId.trim() || !userId.trim()) return
    setStarting(true)
    setError("")
    setWarnings([])
    try {
      const res = await api.runTool("carrapato", {
        tokenId: activeToken.id,
        guildId: guildId.trim(),
        userId: userId.trim(),
      })
      const data = res.data as {
        taskId: string
        username: string
        guildName: string
        guildIcon: string | null
        avatarUrl: string | null
        channelId: string | null
      }
      setTaskId(data.taskId)
      setUsername(data.username)
      setGuildName(data.guildName || '')
      setGuildIcon(data.guildIcon || null)
      setAvatarUrl(data.avatarUrl || null)
      setStatus(data.channelId
        ? `Carrapato ativo seguindo ${data.username}`
        : `Carrapato aguardando — ${data.username} não está em call`)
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
      await api.delete(`/tools/carrapato/${taskId}`)
      setPhase("completed")
    } catch {}
  }

  const handleReset = () => {
    setPhase("idle"); setError(""); setTaskId(null); setStatus(""); setUsername("")
    setGuildName(""); setGuildIcon(null); setAvatarUrl(null); setWarnings([])
  }

  if (phase === "idle") {
    return (
      <Ferramenta
        icone={Bug}
        descricao="Entra na call do usuário e segue ele em cada troca de canal de voz"
        partida={<Partida rotulo="Soltar carrapato" icone={Bug} onIniciar={handleStart} carregando={starting} desativado={!guildId.trim() || !userId.trim()} erro={error} aviso="Roda até você clicar em Parar. Se a pessoa ainda não estiver em call, o carrapato espera ela entrar. Ao parar, a conta sai da call." />}
      >
        <CampoId rotulo="Servidor" valor={guildId} onChange={setGuildId} placeholder="ID do servidor" desativado={!activeToken}>
          <GuildPicker onSelect={(id) => { setGuildId(id); setUserId("") }} disabled={!activeToken} />
        </CampoId>
        <Campo rotulo="Usuário para seguir" dica="Só precisa de permissão de Conectar no canal de voz">
          <UserSelect guildId={guildId} value={userId} onSelect={(id) => setUserId(id)} disabled={!activeToken} />
        </Campo>
      </Ferramenta>
    )
  }

  if (phase === "running") {
    return (
      <Execucao estado="rodando" icone={Bug} titulo={username || "Carrapato"} detalhe={status} pct={null} avatar={{ nome: username || "?", url: avatarUrl || guildIcon }} avisos={warnings} onCancelar={handleStop} cancelar="Parar"
        numeros={[{ rotulo: "Servidor", valor: guildName || "Servidor" }]} />
    )
  }

  if (phase === "completed") {
    return <Execucao estado="concluido" icone={Bug} titulo="Carrapato solto" detalhe={username || undefined} onReiniciar={handleReset} />
  }

  return <Execucao estado="erro" icone={Bug} titulo="O carrapato parou" detalhe={error} onReiniciar={handleReset} />
}
