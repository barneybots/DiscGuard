import { useState, useEffect } from "react"
import { ChannelPicker } from "@/components/channel-picker"
import { GuildPicker } from "@/components/guild-picker"
import { UserSelect } from "@/components/user-select"
import { useTokens } from "@/hooks/use-tokens"
import { useWSEvent } from "@/hooks/use-websocket"
import { api } from "@/lib/api-client"
import { Anchor } from "lucide-react"
import { Ferramenta, Partida, Campo, Execucao, CampoId } from "@/components/hud/kit"
import type { WSToolProgress, WSToolCompleted, WSToolError, WSToolWarning } from "@/types/websocket"

type Phase = "idle" | "running" | "completed" | "error"

export default function PaginaElevador() {
  const { activeToken } = useTokens()
  const [guildId, setGuildId] = useState("")
  const [userId, setUserId] = useState("")
  const [categoryId, setCategoryId] = useState("")
  const [starting, setStarting] = useState(false)
  const [phase, setPhase] = useState<Phase>("idle")
  const [error, setError] = useState("")
  const [taskId, setTaskId] = useState<string | null>(null)
  const [status, setStatus] = useState("")
  const [username, setUsername] = useState("")
  const [warnings, setWarnings] = useState<string[]>([])

  useWSEvent<WSToolProgress>("tool:progress", (data) => {
    if (data.taskId !== taskId) return
    setStatus(data.message)
  })

  useWSEvent<WSToolCompleted>("tool:completed", (data) => {
    if (data.taskId !== taskId) return
    setPhase("completed")
  })

  useWSEvent<WSToolError>("tool:error", (data) => {
    if (data.taskId !== taskId) return
    setError((data as any).error || "Erro desconhecido")
    setPhase("error")
  })

  useWSEvent<WSToolWarning>("tool:warning", (data) => {
    if (data.taskId !== taskId) return
    setWarnings((prev) => (prev.includes(data.message) ? prev : [...prev.slice(-3), data.message]))
  })

  useEffect(() => {
    api.getTasks().then(res => {
      const tasks = ((res as any).data || []) as any[]
      const running = tasks.find((t: any) =>
        (t.status === 'running' || t.status === 'paused') &&
        t.tool === 'call-utils' &&
        t.config?.subAction === 'elevator'
      )
      if (running) {
        setTaskId(running.id)
        setUsername(running.config?.username || '')
        if (running.results?.length > 0) {
          setStatus(running.results[running.results.length - 1].message)
        } else {
          setStatus(`Elevador ativo para ${running.config?.username || '...'}`)
        }
        setPhase('running')
      }
    }).catch(() => {})
  }, [])

  const handleStart = async () => {
    if (!activeToken || !userId.trim() || !categoryId.trim()) return
    setStarting(true)
    setError("")
    setWarnings([])
    try {
      const res = await api.runTool("call-utils", {
        tokenId: activeToken.id,
        action: "elevator",
        userIds: [userId.trim()],
        categoryId: categoryId.trim(),
      })
      const data = res.data as { taskId: string; username: string }
      setTaskId(data.taskId)
      setUsername(data.username)
      setStatus(`Elevador ativo para ${data.username}`)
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
      await api.delete(`/tools/call-utils/${taskId}`)
      setPhase("completed")
    } catch {}
  }

  const handleReset = () => { setPhase("idle"); setError(""); setTaskId(null); setStatus(""); setUsername(""); setWarnings([]) }

  if (phase === "idle") {
    return (
      <Ferramenta
        icone={Anchor}
        descricao="Move um usuário sem parar entre os canais de voz de uma categoria"
        partida={<Partida rotulo="Iniciar elevador" icone={Anchor} onIniciar={handleStart} carregando={starting} desativado={!userId.trim() || !categoryId.trim()} aviso="Roda até você clicar em Parar. Se a pessoa sair da call, o elevador espera e retoma quando ela voltar." />}
      >
        <CampoId rotulo="Servidor" valor={guildId} onChange={setGuildId} placeholder="ID do servidor" desativado={!activeToken}>
          <GuildPicker onSelect={(id) => { setGuildId(id); setUserId(""); setCategoryId("") }} disabled={!activeToken} />
        </CampoId>
        <Campo rotulo="Usuário">
          <UserSelect guildId={guildId} value={userId} onSelect={(id) => setUserId(id)} disabled={!activeToken} />
        </Campo>
        <CampoId rotulo="Categoria dos canais de voz" valor={categoryId} onChange={setCategoryId} placeholder="ID da categoria" desativado={!activeToken}>
          <ChannelPicker onSelect={setCategoryId} disabled={!activeToken || !guildId} type="category" guildId={guildId || undefined} />
        </CampoId>
      </Ferramenta>
    )
  }

  if (phase === "running") {
    return (
      <Execucao estado="rodando" icone={Anchor} titulo="Elevador ativo" detalhe={status} pct={null} avisos={warnings} onCancelar={handleStop} cancelar="Parar"
        numeros={[username ? { rotulo: "Usuário", valor: username } : null]} />
    )
  }

  if (phase === "completed") {
    return <Execucao estado="concluido" icone={Anchor} titulo="Elevador parado" onReiniciar={handleReset} />
  }

  return <Execucao estado="erro" icone={Anchor} titulo="O elevador parou" detalhe={error} onReiniciar={handleReset} />
}
