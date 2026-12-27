import { useState, useEffect } from "react"
import { GuildPicker } from "@/components/guild-picker"
import { UserPicker, memberAvatar, memberName } from "@/components/user-picker"
import { UserSelect } from "@/components/user-select"
import { TargetProfileCard } from "@/components/target-profile-card"
import { useTokens } from "@/hooks/use-tokens"
import { useWSEvent } from "@/hooks/use-websocket"
import { api } from "@/lib/api-client"
import { Link2 } from "lucide-react"
import { Ferramenta, Partida, Campo, Execucao, CampoId } from "@/components/hud/kit"
import type { WSToolProgress, WSToolCompleted, WSToolError, WSToolWarning } from "@/types/websocket"
import type { DiscordMember } from "@/types/discord"

type Phase = "idle" | "running" | "completed" | "error"

export default function PaginaColeira() {
  const { activeToken } = useTokens()
  const [targets, setTargets] = useState<DiscordMember[]>([])
  const [anchorId, setAnchorId] = useState("")
  const [guildId, setGuildId] = useState("")
  const [starting, setStarting] = useState(false)
  const [phase, setPhase] = useState<Phase>("idle")
  const [error, setError] = useState("")
  const [taskId, setTaskId] = useState<string | null>(null)
  const [status, setStatus] = useState("")
  const [usernames, setUsernames] = useState<string[]>([])
  const [guildName, setGuildName] = useState("")
  const [guildIcon, setGuildIcon] = useState<string | null>(null)
  const [anchorName, setAnchorName] = useState("")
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
        t.config?.subAction === 'leash'
      )
      if (running) {
        setTaskId(running.id)
        setUsernames(running.config?.usernames || [])
        setGuildName(running.config?.guildName || '')
        setGuildIcon(running.config?.guildIcon || null)
        setAnchorName(running.config?.anchorName || '')
        if (running.results?.length > 0) {
          setStatus(running.results[running.results.length - 1].message)
        } else {
          setStatus(`Coleira ativa: ${(running.config?.usernames || []).length} usuários`)
        }
        setPhase('running')
      }
    }).catch(() => {})
  }, [])

  const addTarget = (m: DiscordMember) => {
    setTargets((prev) => (prev.some((t) => t.id === m.id) ? prev : [...prev, m]))
  }
  const removeTarget = (id: string) => setTargets((prev) => prev.filter((t) => t.id !== id))

  const handleStart = async () => {
    if (!activeToken || targets.length === 0 || !guildId.trim()) return
    setStarting(true)
    setError("")
    setWarnings([])
    try {
      const res = await api.runTool("call-utils", {
        tokenId: activeToken.id,
        action: "leash",
        userIds: targets.map((t) => t.id),
        guildId: guildId.trim(),
        anchorUserId: anchorId.trim() || undefined,
      })
      const data = res.data as { taskId: string; usernames: string[]; guildName: string; guildIcon: string | null; anchorName?: string }
      setTaskId(data.taskId)
      setUsernames(data.usernames)
      setGuildName(data.guildName || '')
      setGuildIcon(data.guildIcon || null)
      setAnchorName(data.anchorName || '')
      setStatus(`Coleira ativa: ${data.usernames.length} usuários`)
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

  const handleReset = () => {
    setPhase("idle"); setError(""); setTaskId(null); setStatus(""); setUsernames([])
    setGuildName(""); setGuildIcon(null); setAnchorName(""); setWarnings([])
  }

  if (phase === "idle") {
    return (
      <Ferramenta
        icone={Link2}
        descricao="Mantém usuários no mesmo canal de voz que você ou outra pessoa"
        partida={<Partida rotulo="Ativar coleira" icone={Link2} onIniciar={handleStart} carregando={starting} desativado={targets.length === 0 || !guildId.trim()} aviso="Quem é seguido precisa estar em um canal de voz." />}
      >
        <CampoId rotulo="Servidor" valor={guildId} onChange={setGuildId} placeholder="ID do servidor" desativado={!activeToken}>
          <GuildPicker onSelect={(id) => { setGuildId(id); setTargets([]); setAnchorId("") }} disabled={!activeToken} />
        </CampoId>
        <Campo rotulo="Usuários na coleira" dica="Se mudarem de canal, voltam para perto de quem é seguido.">
          <UserPicker guildId={guildId} onSelect={addTarget} excludeIds={targets.map((t) => t.id)} disabled={!activeToken} placeholder="Colar ID do usuário" />
          {targets.map((m) => (
            <TargetProfileCard key={m.id} userId={m.id} fallbackName={memberName(m)} fallbackAvatar={memberAvatar(m)} onRemove={() => removeTarget(m.id)} />
          ))}
        </Campo>
        <Campo rotulo="Quem eles seguem" dica="Deixe vazio para seguirem a sua conta.">
          <UserSelect guildId={guildId} value={anchorId} onSelect={(id) => setAnchorId(id)} disabled={!activeToken} placeholder="Você (conta do painel)" />
        </Campo>
      </Ferramenta>
    )
  }

  if (phase === "running") {
    return (
      <Execucao estado="rodando" icone={Link2} titulo={guildName || "Coleira ativa"} detalhe={status} pct={null} avatar={{ nome: guildName || "Servidor", url: guildIcon }} avisos={warnings} onCancelar={handleStop} cancelar="Parar"
        numeros={[
          { rotulo: "Na coleira", valor: usernames.length },
          { rotulo: "Seguindo", valor: anchorName || "Você" },
        ]}>
        {usernames.length > 0 && <p className="hud-nota">{usernames.join(", ")}</p>}
      </Execucao>
    )
  }

  if (phase === "completed") {
    return <Execucao estado="concluido" icone={Link2} titulo="Coleira desativada" detalhe={guildName || undefined} onReiniciar={handleReset} />
  }

  return <Execucao estado="erro" icone={Link2} titulo="A coleira parou" detalhe={error} onReiniciar={handleReset} />
}
