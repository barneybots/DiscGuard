import { useState, useEffect } from "react"
import { GuildPicker } from "@/components/guild-picker"
import { UserPicker, memberAvatar, memberName } from "@/components/user-picker"
import { TargetProfileCard } from "@/components/target-profile-card"
import { useTokens } from "@/hooks/use-tokens"
import { useWSEvent } from "@/hooks/use-websocket"
import { api } from "@/lib/api-client"
import { Shield } from "lucide-react"
import { Ferramenta, Partida, Campo, Execucao, CampoId } from "@/components/hud/kit"
import type { WSToolProgress, WSToolCompleted, WSToolError, WSToolWarning } from "@/types/websocket"
import type { DiscordMember } from "@/types/discord"

type Phase = "idle" | "running" | "completed" | "error"

export default function PaginaProtegerUser() {
  const { activeToken } = useTokens()
  const [targets, setTargets] = useState<DiscordMember[]>([])
  const [guildId, setGuildId] = useState("")
  const [starting, setStarting] = useState(false)
  const [phase, setPhase] = useState<Phase>("idle")
  const [error, setError] = useState("")
  const [taskId, setTaskId] = useState<string | null>(null)
  const [status, setStatus] = useState("")
  const [usernames, setUsernames] = useState<string[]>([])
  const [guildName, setGuildName] = useState("")
  const [guildIcon, setGuildIcon] = useState<string | null>(null)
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
        t.config?.subAction === 'protect'
      )
      if (running) {
        setTaskId(running.id)
        setUsernames(running.config?.usernames || [])
        setGuildName(running.config?.guildName || '')
        setGuildIcon(running.config?.guildIcon || null)
        if (running.results?.length > 0) {
          setStatus(running.results[running.results.length - 1].message)
        } else {
          setStatus(`Proteção ativa: ${(running.config?.usernames || []).length} usuários`)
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
        action: "protect",
        userIds: targets.map((t) => t.id),
        guildId: guildId.trim(),
      })
      const data = res.data as { taskId: string; usernames: string[]; guildName: string; guildIcon: string | null }
      setTaskId(data.taskId)
      setUsernames(data.usernames)
      setGuildName(data.guildName || '')
      setGuildIcon(data.guildIcon || null)
      setStatus(`Proteção ativa: ${data.usernames.length} usuários`)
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
    setGuildName(""); setGuildIcon(null); setWarnings([])
  }

  if (phase === "idle") {
    return (
      <Ferramenta
        icone={Shield}
        descricao="Desfaz na hora quando alguém muta ou ensurdece quem você protege"
        partida={<Partida rotulo="Ativar proteção" icone={Shield} onIniciar={handleStart} carregando={starting} desativado={targets.length === 0 || !guildId.trim()} />}
      >
        <CampoId rotulo="Servidor" valor={guildId} onChange={setGuildId} placeholder="ID do servidor" desativado={!activeToken}>
          <GuildPicker onSelect={(id) => { setGuildId(id); setTargets([]) }} disabled={!activeToken} />
        </CampoId>
        <Campo rotulo="Quem proteger">
          <UserPicker guildId={guildId} onSelect={addTarget} excludeIds={targets.map((t) => t.id)} disabled={!activeToken} placeholder="Colar ID do usuário" />
          {targets.map((m) => (
            <TargetProfileCard key={m.id} userId={m.id} fallbackName={memberName(m)} fallbackAvatar={memberAvatar(m)} onRemove={() => removeTarget(m.id)} />
          ))}
        </Campo>
      </Ferramenta>
    )
  }

  if (phase === "running") {
    return (
      <Execucao estado="rodando" icone={Shield} titulo={guildName || "Proteção ativa"} detalhe={status} pct={null} avatar={{ nome: guildName || "Servidor", url: guildIcon }} avisos={warnings} onCancelar={handleStop} cancelar="Parar"
        numeros={[{ rotulo: "Protegidos", valor: usernames.length, tom: "success" }]}>
        {usernames.length > 0 && <p className="hud-nota">{usernames.join(", ")}</p>}
      </Execucao>
    )
  }

  if (phase === "completed") {
    return <Execucao estado="concluido" icone={Shield} titulo="Proteção desativada" detalhe={guildName || undefined} onReiniciar={handleReset} />
  }

  return <Execucao estado="erro" icone={Shield} titulo="A proteção parou" detalhe={error} onReiniciar={handleReset} />
}
