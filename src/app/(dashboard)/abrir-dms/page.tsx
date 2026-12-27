import { useState, useEffect, useRef } from "react"
import { Input } from "@/components/ui/input"
import { useTokens } from "@/hooks/use-tokens"
import { api } from "@/lib/api-client"
import { useWSEvent } from "@/hooks/use-websocket"
import { ws } from "@/lib/ws-client"
import { MessagesSquare, Package, Search, User } from "lucide-react"
import { Painel, Ferramenta, Partida, Campo, Escolhas, SoltarZip, ComoObterPackage, Numeros, Execucao, velocidade } from "@/components/hud/kit"
import { formatarDuracao } from "@/lib/hud-store"
import type { WSToolProgress, WSToolCompleted, WSToolError } from "@/types/websocket"
import type { AppSettings } from "@/types/api"

type Mode = "especifico" | "package"
type Phase = "idle" | "analyzing" | "ready" | "opening" | "completed" | "error"

const MODOS = [
  { id: "especifico", titulo: "Usuários específicos", desc: "Você cola os IDs", icone: <User size={16} /> },
  { id: "package", titulo: "Package", desc: "Todos do seu ZIP de dados", icone: <Package size={16} /> },
] as const

interface PackageAnalysis {
  totalUsers: number
  totalChannels: number
  totalDMs: number
  userIds: string[]
}

function notify(title: string, body: string) {
  try { window.electronAPI?.notification.show({ title, body }) } catch {}
}

export default function PaginaAbrirDms() {
  const { activeToken } = useTokens()

  const [mode, setMode] = useState<Mode>("especifico")
  const [targetIds, setTargetIds] = useState("")
  const [zipPath, setZipPath] = useState("")
  const [whitelist, setWhitelist] = useState("")
  const [configDelay, setConfigDelay] = useState(700)

  const [phase, setPhase] = useState<Phase>("idle")
  const [analysis, setAnalysis] = useState<PackageAnalysis | null>(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [starting, setStarting] = useState(false)

  const [taskId, setTaskId] = useState<string | null>(null)
  const taskIdRef = useRef<string | null>(null)
  const [progress, setProgress] = useState(0)
  const [total, setTotal] = useState(0)
  const [abertas, setAbertas] = useState(0)
  const [falhas, setFalhas] = useState(0)
  const [statusMessage, setStatusMessage] = useState("")
  const [error, setError] = useState("")
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const startTimeRef = useRef<number>(0)
  const notificationsRef = useRef(true)
  const notifiedTaskRef = useRef<string | null>(null)

  const [currentUser, setCurrentUser] = useState<{ username: string; avatarUrl: string | null } | null>(null)

  useEffect(() => { taskIdRef.current = taskId }, [taskId])

  useEffect(() => {
    api.getSettings().then((res) => {
      const data = res.data as AppSettings
      notificationsRef.current = data?.general?.notifications ?? true
      if (data?.delay) setConfigDelay(data.delay)
    }).catch(() => {})
  }, [])

  useEffect(() => {
    api.getRunningTasks().then((res) => {
      const tasks = (res.data || []) as Array<{
        id: string
        tool: string
        progress: number
        total: number
        startedAt: string
      }>
      const running = tasks.find((t) => t.tool === 'abrir-dms')
      if (running) {
        setTaskId(running.id)
        setProgress(running.progress)
        setTotal(running.total)
        startTimeRef.current = new Date(running.startedAt).getTime()
        setElapsedSeconds(Math.floor((Date.now() - startTimeRef.current) / 1000))
        setPhase('opening')
      }
    }).catch(() => {})
  }, [])

  useEffect(() => {
    if (phase !== "opening") return
    const interval = setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startTimeRef.current) / 1000))
    }, 1000)
    return () => clearInterval(interval)
  }, [phase])

  useWSEvent<WSToolProgress>("tool:progress", (data) => {
    if (!taskIdRef.current || data.taskId !== taskIdRef.current) return
    setProgress(data.progress)
    setTotal(data.total)
    if (data.message) setStatusMessage(data.message)
    if (data.currentUser) setCurrentUser(data.currentUser)
    const extra = data as unknown as { abertas?: number; falhas?: number }
    if (typeof extra.abertas === "number") setAbertas(extra.abertas)
    if (typeof extra.falhas === "number") setFalhas(extra.falhas)
  })

  useWSEvent<WSToolCompleted>("tool:completed", (data) => {
    if (!taskIdRef.current || data.taskId !== taskIdRef.current) return
    setPhase("completed")
    if (notificationsRef.current && notifiedTaskRef.current !== taskIdRef.current) {
      notifiedTaskRef.current = taskIdRef.current
      notify("DiscGuard", `DMs abertas! ${abertas} conversas`)
    }
  })

  useWSEvent<WSToolError>("tool:error", (data) => {
    if (!taskIdRef.current || data.taskId !== taskIdRef.current) return
    setPhase("error")
    setError(data.error || "Erro desconhecido")
    if (notificationsRef.current && notifiedTaskRef.current !== taskIdRef.current) {
      notifiedTaskRef.current = taskIdRef.current
      notify("DiscGuard", `Erro ao abrir DMs: ${data.error || "Erro desconhecido"}`)
    }
  })

  const parseIds = (raw: string) =>
    raw.split(/[\s,]+/).map((id) => id.trim()).filter(Boolean)

  const handleAnalyze = async () => {
    if (!activeToken || !zipPath.trim()) return
    setAnalyzing(true)
    setError("")
    setPhase("analyzing")
    try {
      const whitelistArray = parseIds(whitelist)
      const res = await api.post<PackageAnalysis>("/tools/abrir-dms/analisar", {
        tokenId: activeToken.id,
        zipPath: zipPath.trim(),
        whitelist: whitelistArray,
      })
      setAnalysis(res.data as PackageAnalysis)
      setPhase("ready")
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Erro ao analisar package")
      setPhase("error")
    } finally {
      setAnalyzing(false)
    }
  }

  const startTask = async (payload: Record<string, unknown>, totalUsersHint: number) => {
    setStarting(true)
    setError("")
    try {
      const res = await api.runTool("abrir-dms", {
        tokenId: activeToken!.id,
        delay: configDelay,
        ...payload,
      })
      const data = res.data as { taskId: string; totalUsers: number }
      setTaskId(data.taskId)
      setTotal(data.totalUsers || totalUsersHint)
      setProgress(0)
      setAbertas(0)
      setFalhas(0)
      setCurrentUser(null)
      setPhase("opening")
      notifiedTaskRef.current = null
      startTimeRef.current = Date.now()
      setElapsedSeconds(0)
      if (notificationsRef.current) {
        notify("DiscGuard", `Abrindo ${data.totalUsers} DM(s)`)
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Erro ao iniciar")
      setPhase("error")
    } finally {
      setStarting(false)
    }
  }

  const handleStartEspecifico = () => {
    if (!activeToken) return
    const ids = parseIds(targetIds)
    if (ids.length === 0) { setError("Informe pelo menos um ID de usuário"); return }
    startTask({ modo: "especifico", targetIds: ids }, ids.length)
  }

  const handleStartPackage = () => {
    if (!activeToken || !analysis) return
    startTask(
      { modo: "package", zipPath: zipPath.trim(), whitelist: parseIds(whitelist) },
      analysis.totalUsers,
    )
  }

  const handleCancel = () => { if (taskId) ws.cancelTask(taskId) }

  const handleReset = () => {
    setTaskId(null)
    setPhase("idle")
    setProgress(0)
    setTotal(0)
    setAbertas(0)
    setFalhas(0)
    setError("")
    setStatusMessage("")
    setElapsedSeconds(0)
    setAnalysis(null)
    setCurrentUser(null)
  }

  const pct = total > 0 ? Math.round((progress / total) * 100) : 0
  const trocarModo = (m: Mode) => { setMode(m); setAnalysis(null); setPhase("idle") }
  const trocarZip = (p: string) => { setZipPath(p); setAnalysis(null); setPhase("idle") }

  if (phase === "idle" || phase === "analyzing" || phase === "ready") {
    const pronta = mode === "package" && phase === "ready" ? analysis : null
    return (
      <Ferramenta
        icone={MessagesSquare}
        descricao="Abre conversas com quem você escolher ou com todos do seu pacote de dados"
        partida={mode === "especifico" ? (
          <Partida rotulo="Abrir DMs" rotuloCarregando="Abrindo..." onIniciar={handleStartEspecifico} carregando={starting}
            desativado={!targetIds.trim()} delay={configDelay} erro={error} />
        ) : pronta ? (
          <Partida rotulo={`Abrir ${pronta.totalUsers} DMs`} onIniciar={handleStartPackage} carregando={starting}
            desativado={pronta.totalUsers === 0} delay={configDelay} erro={error} />
        ) : (
          <Partida rotulo="Analisar package" rotuloCarregando="Analisando..." icone={Search} onIniciar={handleAnalyze} carregando={analyzing}
            desativado={!zipPath.trim()} delay={configDelay} erro={error} />
        )}
        depois={pronta && (
          <Painel icone={Package} titulo="O que tem no package">
            <Numeros itens={[
              { rotulo: "Usuários", valor: pronta.totalUsers, tom: "info" },
              { rotulo: "Canais", valor: pronta.totalChannels },
              { rotulo: "DMs", valor: pronta.totalDMs },
            ]} />
          </Painel>
        )}
      >
        <Campo rotulo="Abrir com">
          <Escolhas rotulo="Abrir com" valor={mode} onChange={trocarModo} opcoes={MODOS} />
        </Campo>
        {mode === "especifico" ? (
          <Campo rotulo="IDs dos usuários" dica="Separe por vírgula, espaço ou linha">
            <textarea placeholder="123456789, 987654321" value={targetIds} onChange={(e) => setTargetIds(e.target.value)} disabled={!activeToken} rows={4} />
          </Campo>
        ) : (
          <>
            <SoltarZip caminho={zipPath} onChange={trocarZip} />
            <ComoObterPackage />
            <Campo rotulo="IDs para ignorar" dica="Deixe vazio para abrir DM com todos">
              <Input placeholder="123456789, 987654321" value={whitelist} onChange={(e) => setWhitelist(e.target.value)} className="h-12 font-mono text-sm" disabled={!activeToken} />
            </Campo>
          </>
        )}
      </Ferramenta>
    )
  }

  if (phase === "opening") {
    return (
      <Execucao estado="rodando" icone={MessagesSquare} avatar={currentUser && { nome: currentUser.username, url: currentUser.avatarUrl }}
        titulo={currentUser?.username || "Abrindo DMs"} detalhe={statusMessage || "Iniciando"} pct={pct} onCancelar={handleCancel}
        numeros={[
          { rotulo: "Abertas", valor: abertas },
          { rotulo: "Falhas", valor: falhas, tom: falhas > 0 ? "error" : undefined },
          { rotulo: "Restantes", valor: total - progress },
          { rotulo: "Velocidade", valor: velocidade(progress, elapsedSeconds), sufixo: "/s" },
          { rotulo: "Tempo", valor: formatarDuracao(elapsedSeconds) },
        ]} />
    )
  }

  if (phase === "completed") {
    return (
      <Execucao estado="concluido" icone={MessagesSquare} titulo="DMs abertas" onReiniciar={handleReset} reiniciar="Abrir mais DMs"
        numeros={[
          { rotulo: "Abertas", valor: abertas, tom: "success" },
          { rotulo: "Falhas", valor: falhas, tom: falhas > 0 ? "error" : undefined },
          { rotulo: "Duração", valor: formatarDuracao(elapsedSeconds) },
        ]} />
    )
  }

  return (
    <Execucao estado="erro" icone={MessagesSquare} titulo="Não deu para abrir as DMs" detalhe={error} pct={pct} onReiniciar={handleReset}
      numeros={progress > 0 ? [
        { rotulo: "Abertas", valor: abertas, sufixo: `/${total.toLocaleString("pt-BR")}` },
        { rotulo: "Tempo", valor: formatarDuracao(elapsedSeconds) },
      ] : undefined} />
  )
}
