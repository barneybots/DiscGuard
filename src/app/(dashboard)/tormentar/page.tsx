import { Fragment, useState, useEffect, useRef, type ComponentType } from "react"
import { Input } from "@/components/ui/input"
import { GuildPicker } from "@/components/guild-picker"
import { UserSelect } from "@/components/user-select"
import { useTokens } from "@/hooks/use-tokens"
import { useWSEvent } from "@/hooks/use-websocket"
import { api } from "@/lib/api-client"
import { Crosshair, Headphones, MessageSquareX, MicOff, PhoneOff, Play, Tag } from "lucide-react"
import { Ferramenta, Partida, Campo, Opcoes, Opcao, Execucao, CampoId } from "@/components/hud/kit"
import type { WSToolProgress, WSToolCompleted, WSToolError, WSToolWarning } from "@/types/websocket"

type Phase = "idle" | "running" | "completed" | "error"

interface TormentFlags {
  persistentMute: boolean
  persistentDeaf: boolean
  autoDisconnect: boolean
  persistentNick: boolean
  blacklistChat: boolean
}

const DEFAULT_FLAGS: TormentFlags = {
  persistentMute: false,
  persistentDeaf: false,
  autoDisconnect: false,
  persistentNick: false,
  blacklistChat: false,
}

interface ToggleDef {
  key: keyof TormentFlags
  icon: ComponentType<{ size?: number | string; className?: string }>
  title: string
  desc: string
}

const TOGGLES: ToggleDef[] = [
  {
    key: "persistentMute",
    icon: MicOff,
    title: "Manter mutado",
    desc: "Muta de novo sempre que a pessoa for desmutada",
  },
  {
    key: "persistentDeaf",
    icon: Headphones,
    title: "Manter ensurdecido",
    desc: "Ensurdece de novo sempre que o áudio for liberado",
  },
  {
    key: "autoDisconnect",
    icon: PhoneOff,
    title: "Desconectar da call",
    desc: "Tira a pessoa sempre que ela entrar em uma call",
  },
  {
    key: "persistentNick",
    icon: Tag,
    title: "Travar apelido",
    desc: "Volta para o apelido definido abaixo",
  },
  {
    key: "blacklistChat",
    icon: MessageSquareX,
    title: "Apagar mensagens",
    desc: "Apaga tudo que a pessoa enviar neste servidor",
  },
]

export default function PaginaTormentar() {
  const { activeToken } = useTokens()
  const [guildId, setGuildId] = useState("")
  const [userId, setUserId] = useState("")
  const [nickname, setNickname] = useState("")
  const [flags, setFlags] = useState<TormentFlags>(DEFAULT_FLAGS)

  const [starting, setStarting] = useState(false)
  const [phase, setPhase] = useState<Phase>("idle")
  const [error, setError] = useState("")
  const [taskId, setTaskId] = useState<string | null>(null)
  const [status, setStatus] = useState("")
  const [username, setUsername] = useState("")
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [guildName, setGuildName] = useState("")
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
    if (data.flag) {
      setFlags((prev) => ({ ...prev, [data.flag as keyof TormentFlags]: false }))
    }
    setWarnings((prev) => (prev.includes(data.message) ? prev : [...prev.slice(-3), data.message]))
  })

  useEffect(() => {
    api.getTasks().then(res => {
      const tasks = ((res as any).data || []) as any[]
      const running = tasks.find((t: any) =>
        (t.status === 'running' || t.status === 'paused') &&
        t.tool === 'call-utils' &&
        t.config?.subAction === 'torment'
      )
      if (running) {
        setTaskId(running.id)
        setUsername(running.config?.username || '')
        setGuildName(running.config?.guildName || '')
        setGuildIcon(running.config?.guildIcon || null)
        setUserId(running.config?.userId || '')
        setGuildId(running.config?.guildId || '')
        setFlags({ ...DEFAULT_FLAGS, ...(running.config?.flags || {}) })
        setNickname(running.config?.nickname || '')
        if (running.results?.length > 0) {
          setStatus(running.results[running.results.length - 1].message)
        } else {
          setStatus(`Tormento ativo em ${running.config?.username || 'usuário'}`)
        }
        setPhase('running')
      }
    }).catch(() => {})
  }, [])

  const activeCount = Object.values(flags).filter(Boolean).length

  const handleStart = async () => {
    if (!activeToken || !userId.trim() || !guildId.trim()) return
    if (activeCount === 0) {
      setError("Ative ao menos uma ação")
      return
    }
    setStarting(true)
    setError("")
    setWarnings([])
    try {
      const res = await api.runTool("call-utils", {
        tokenId: activeToken.id,
        action: "torment",
        userIds: [userId.trim()],
        guildId: guildId.trim(),
        flags,
        nickname: nickname.trim(),
      })
      const data = res.data as {
        taskId: string
        username: string
        userId: string
        guildName: string
        guildIcon: string | null
        avatarUrl: string | null
        flags: TormentFlags
        nickname: string
      }
      setTaskId(data.taskId)
      setUsername(data.username)
      setGuildName(data.guildName || '')
      setGuildIcon(data.guildIcon || null)
      setAvatarUrl(data.avatarUrl || null)
      setStatus(`Tormento ativo em ${data.username}`)
      setPhase("running")
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Erro")
      setPhase("error")
    } finally {
      setStarting(false)
    }
  }

  const pushUpdate = async (nextFlags: TormentFlags, nextNick: string) => {
    if (!taskId) return
    try {
      await api.patch(`/tools/call-utils/${taskId}/torment`, {
        flags: nextFlags,
        nickname: nextNick,
      })
    } catch {}
  }

  const toggleFlag = (key: keyof TormentFlags) => {
    setFlags((prev) => {
      const next = { ...prev, [key]: !prev[key] }
      if (phase === "running") pushUpdate(next, nickname)
      return next
    })
  }

  const handleNicknameBlur = () => {
    if (phase === "running") pushUpdate(flags, nickname)
  }

  const handleStop = async () => {
    if (!taskId) return
    try {
      await api.delete(`/tools/call-utils/${taskId}`)
      setPhase("completed")
    } catch {}
  }

  const handleReset = () => {
    setPhase("idle")
    setError("")
    setTaskId(null)
    setStatus("")
    setUsername("")
    setAvatarUrl(null)
    setGuildName("")
    setGuildIcon(null)
    setFlags(DEFAULT_FLAGS)
    setNickname("")
    setWarnings([])
  }

  const acoes = (disabled: boolean) => (
    <Opcoes>
      {TOGGLES.map((t) => (
        <Fragment key={t.key}>
          <Opcao icone={t.icon} titulo={t.title} descricao={t.desc} ativo={flags[t.key]} onChange={() => toggleFlag(t.key)} desativado={disabled} />
          {t.key === "persistentNick" && flags.persistentNick && (
            <Input
              placeholder="Apelido a manter (vazio remove)"
              aria-label="Apelido a manter"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              onBlur={handleNicknameBlur}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleNicknameBlur() } }}
              disabled={disabled}
              className="mb-3 h-10 border-border bg-secondary/40 text-sm"
            />
          )}
        </Fragment>
      ))}
    </Opcoes>
  )

  if (phase === "idle") {
    return (
      <Ferramenta
        icone={Crosshair}
        descricao="Mantém ações aplicadas em um usuário do servidor até você parar"
        partida={
          <Partida rotulo="Iniciar" icone={Play} onIniciar={handleStart} carregando={starting} desativado={!userId.trim() || !guildId.trim() || activeCount === 0} erro={error} aviso="Sua conta precisa ter as permissões no servidor. Dá para ligar e desligar cada ação sem parar.">
            <p className="hud-partida-linha"><span>Ações ligadas</span><strong>{activeCount}</strong></p>
          </Partida>
        }
      >
        <CampoId rotulo="Servidor" valor={guildId} onChange={setGuildId} placeholder="ID do servidor" desativado={!activeToken}>
          <GuildPicker onSelect={(id) => { setGuildId(id); setUserId("") }} disabled={!activeToken} />
        </CampoId>
        <Campo rotulo="Usuário">
          <UserSelect guildId={guildId} value={userId} onSelect={(id) => setUserId(id)} disabled={!activeToken} />
        </Campo>
        {acoes(!activeToken)}
      </Ferramenta>
    )
  }

  if (phase === "running") {
    return (
      <Execucao estado="rodando" icone={Crosshair} titulo={username || "Usuário"} detalhe={status} pct={null} avatar={{ nome: username || "?", url: avatarUrl || guildIcon }} avisos={warnings} onCancelar={handleStop} cancelar="Parar"
        numeros={[
          { rotulo: "Servidor", valor: guildName || "Servidor" },
          { rotulo: "Ações ligadas", valor: activeCount },
        ]}>
        {acoes(false)}
      </Execucao>
    )
  }

  if (phase === "completed") {
    return <Execucao estado="concluido" icone={Crosshair} titulo="Ações desligadas" detalhe={username || undefined} onReiniciar={handleReset} />
  }

  return <Execucao estado="erro" icone={Crosshair} titulo="As ações pararam" detalhe={error} onReiniciar={handleReset} />
}
