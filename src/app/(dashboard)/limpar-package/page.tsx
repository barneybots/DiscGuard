import { useState, useEffect, useRef } from "react"
import { Input } from "@/components/ui/input"
import { useTokens } from "@/hooks/use-tokens"
import { api } from "@/lib/api-client"
import { useWSEvent } from "@/hooks/use-websocket"
import { ws } from "@/lib/ws-client"
import { Archive, HardDrive, Package, Search, SkipForward, Trash2 } from "lucide-react"
import { Painel, Ferramenta, Partida, Campo, Opcoes, Opcao, SoltarZip, ComoObterPackage, Numeros, Execucao, velocidade } from "@/components/hud/kit"
import { formatarDuracao } from "@/lib/hud-store"
import type { WSToolProgress, WSToolCompleted, WSToolError } from "@/types/websocket"
import type { AppSettings } from "@/types/api"

type Phase =
  | "idle"
  | "analyzing"
  | "ready"
  | "deleting"
  | "backup"
  | "completed"
  | "error"

interface PackageAnalysis {
  totalUsers: number
  totalChannels: number
  totalDMs: number
  userIds: string[]
  progress: {
    hasProgress: boolean
    idsProcessados: number
    idsRestantes: number
    totalMensagensApagadas: number
  } | null
}

function notify(title: string, body: string) {
  try { window.electronAPI?.notification.show({ title, body }) } catch {}
}

export default function PaginaLimparPackage() {
  const { activeToken } = useTokens()
  const [zipPath, setZipPath] = useState("")
  const [whitelist, setWhitelist] = useState("")
  const [configDelay, setConfigDelay] = useState(700)
  const [fazerBackup, setFazerBackup] = useState(false)
  const [salvarMidiaLocal, setSalvarMidiaLocal] = useState(false)
  const [continuar, setContinuar] = useState(false)

  const [phase, setPhase] = useState<Phase>("idle")
  const [analysis, setAnalysis] = useState<PackageAnalysis | null>(null)
  const [starting, setStarting] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)

  const [taskId, setTaskId] = useState<string | null>(null)
  const taskIdRef = useRef<string | null>(null)
  const [progress, setProgress] = useState(0)
  const [total, setTotal] = useState(0)
  const [statusMessage, setStatusMessage] = useState("")
  const [error, setError] = useState("")
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const startTimeRef = useRef<number>(0)
  const notificationsRef = useRef(true)
  const notifiedTaskRef = useRef<string | null>(null)

  const [currentUser, setCurrentUser] = useState<{ username: string; avatarUrl: string | null } | null>(null)
  const [dmStatus, setDmStatus] = useState<'searching' | 'deleting' | 'no-messages' | null>(null)
  const [dmProgress, setDmProgress] = useState<{ deleted: number; total: number } | null>(null)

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
        status: string
        progress: number
        total: number
        phase?: string
        startedAt: string
      }>
      const running = tasks.find((t) => t.tool === 'limpar-package')
      if (running) {
        setTaskId(running.id)
        setProgress(running.progress)
        setTotal(running.total)
        startTimeRef.current = new Date(running.startedAt).getTime()
        setElapsedSeconds(Math.floor((Date.now() - startTimeRef.current) / 1000))
        if (running.phase === 'backup') setPhase('backup')
        else setPhase('deleting')
      }
    }).catch(() => {})
  }, [])

  useEffect(() => {
    if (phase !== "deleting" && phase !== "backup") return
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
    if (data.dmStatus) setDmStatus(data.dmStatus)
    if (data.dmProgress) setDmProgress(data.dmProgress)
    else if (data.dmStatus === 'searching' || data.dmStatus === 'no-messages') setDmProgress(null)
    if (data.phase === "fetching" || data.phase === "deleting") setPhase("deleting")
    else if (data.phase === "backup" || data.phase === "backup-media" || data.phase === "backup-saving") setPhase("backup")
    else if (data.phase === "completed") setPhase("completed")
  })

  useWSEvent<WSToolCompleted>("tool:completed", (data) => {
    if (!taskIdRef.current || data.taskId !== taskIdRef.current) return
    setPhase("completed")
    if (notificationsRef.current && notifiedTaskRef.current !== taskIdRef.current) {
      notifiedTaskRef.current = taskIdRef.current
      notify("DiscGuard", `Package limpo! ${progress} usuários processados`)
    }
  })

  useWSEvent<WSToolError>("tool:error", (data) => {
    if (!taskIdRef.current || data.taskId !== taskIdRef.current) return
    setPhase("error")
    setError(data.error || "Erro desconhecido")
    if (notificationsRef.current && notifiedTaskRef.current !== taskIdRef.current) {
      notifiedTaskRef.current = taskIdRef.current
      notify("DiscGuard", `Erro no package: ${data.error || "Erro desconhecido"}`)
    }
  })

  const handleAnalyze = async () => {
    if (!activeToken || !zipPath.trim()) return
    setAnalyzing(true)
    setError("")
    setPhase("analyzing")

    try {
      const whitelistArray = whitelist
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean)

      const res = await api.post<PackageAnalysis>("/tools/limpar-package/analisar", {
        tokenId: activeToken.id,
        zipPath: zipPath.trim(),
        whitelist: whitelistArray,
      })

      const data = res.data as PackageAnalysis
      setAnalysis(data)
      setPhase("ready")

      if (data.progress?.hasProgress) {
        setContinuar(true)
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Erro ao analisar package")
      setPhase("error")
    } finally {
      setAnalyzing(false)
    }
  }

  const handleStart = async () => {
    if (!activeToken || !zipPath.trim()) return
    setStarting(true)
    setError("")

    try {
      const whitelistArray = whitelist
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean)

      const res = await api.runTool("limpar-package", {
        tokenId: activeToken.id,
        zipPath: zipPath.trim(),
        whitelist: whitelistArray,
        delay: configDelay,
        fazerBackup,
        salvarMidiaLocal,
        continuar,
      })

      const data = res.data as {
        taskId: string
        totalUsers: number
        resumed: boolean
      }

      setTaskId(data.taskId)
      setTotal(data.totalUsers)
      setProgress(0)
      setPhase("deleting")
      setDmStatus(null)
      setDmProgress(null)
      setCurrentUser(null)
      notifiedTaskRef.current = null
      startTimeRef.current = Date.now()
      setElapsedSeconds(0)

      if (notificationsRef.current) {
        notify("DiscGuard", `Limpeza de package iniciada (${data.totalUsers} usuários)`)
      }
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
    setAnalysis(null)
    setCurrentUser(null)
    setDmStatus(null)
    setDmProgress(null)
  }

  const pct = total > 0 ? Math.round((progress / total) * 100) : 0
  const dmPct = dmProgress && dmProgress.total > 0 ? Math.round((dmProgress.deleted / dmProgress.total) * 100) : 0
  const alvo = currentUser && { nome: currentUser.username, url: currentUser.avatarUrl }
  const trocarZip = (p: string) => { setZipPath(p); setAnalysis(null); setPhase("idle") }

  if (phase === "idle" || phase === "analyzing" || phase === "ready") {
    const pronta = phase === "ready" ? analysis : null
    return (
      <Ferramenta
        icone={Package}
        descricao="Apaga suas mensagens em todas as DMs do seu pacote de dados"
        partida={pronta ? (
          <Partida confirmar={{ titulo: `Limpar ${pronta.totalUsers} DMs?`, texto: "Suas mensagens nessas conversas serão apagadas para todos. Não dá para desfazer.", acao: "Limpar DMs" }}
            perigo onIniciar={handleStart} carregando={starting} desativado={pronta.totalUsers === 0} delay={configDelay} erro={error}
            rotulo={continuar && pronta.progress ? `Continuar (${pronta.progress.idsRestantes} restantes)` : `Limpar ${pronta.totalUsers} DMs`}
            aviso="As mensagens apagadas não voltam." />
        ) : (
          <Partida rotulo="Analisar package" rotuloCarregando="Analisando..." icone={Search} onIniciar={handleAnalyze} carregando={analyzing}
            desativado={!zipPath.trim()} delay={configDelay} erro={error}>
            <p className="hud-nota">A análise só lê o arquivo. Se a limpeza for interrompida, dá para continuar de onde parou.</p>
          </Partida>
        )}
        depois={pronta && (
          <Painel icone={Package} titulo="O que tem no package">
            <Numeros itens={[
              { rotulo: "Usuários", valor: pronta.totalUsers, tom: "info" },
              { rotulo: "Canais", valor: pronta.totalChannels },
              { rotulo: "DMs", valor: pronta.totalDMs },
              pronta.progress && { rotulo: "Já processados", valor: pronta.progress.idsProcessados },
              pronta.progress && { rotulo: "Já apagadas", valor: pronta.progress.totalMensagensApagadas },
            ]} />
            {pronta.progress && (
              <div className="mt-5">
                <Opcoes>
                  <Opcao icone={SkipForward} titulo="Continuar de onde parou" descricao="Pula os usuários já processados" ativo={continuar} onChange={setContinuar} />
                </Opcoes>
              </div>
            )}
          </Painel>
        )}
      >
        <SoltarZip caminho={zipPath} onChange={trocarZip} />
        <ComoObterPackage />
        <Campo rotulo="IDs para ignorar" dica="Separe por vírgula. Deixe vazio para processar todas as DMs">
          <Input placeholder="123456789, 987654321" value={whitelist} onChange={(e) => setWhitelist(e.target.value)} className="h-12 font-mono text-sm" disabled={!activeToken} />
        </Campo>
        <Opcoes>
          <Opcao icone={Archive} titulo="Fazer backup antes de apagar" descricao="Salva todas as mensagens de cada DM antes de apagar" ativo={fazerBackup} onChange={setFazerBackup} />
          {fazerBackup && (
            <Opcao dentro icone={HardDrive} titulo="Salvar mídia localmente" descricao="Baixa imagens, vídeos e arquivos para o disco" ativo={salvarMidiaLocal} onChange={setSalvarMidiaLocal} />
          )}
        </Opcoes>
      </Ferramenta>
    )
  }

  if (phase === "backup") {
    return (
      <Execucao estado="rodando" icone={Archive} avatar={alvo} titulo={currentUser?.username || "Criando backups"} detalhe={statusMessage || "Preparando backup..."}
        pct={total > 0 ? pct : null} onCancelar={handleCancel}
        numeros={[
          { rotulo: "Usuários", valor: progress, sufixo: `/${total.toLocaleString("pt-BR")}` },
          { rotulo: "Tempo", valor: formatarDuracao(elapsedSeconds) },
        ]} />
    )
  }

  if (phase === "deleting") {
    return (
      <Execucao estado="rodando" icone={Trash2} avatar={alvo} titulo={currentUser?.username || "Limpando package"} detalhe={statusMessage || "Iniciando"} pct={pct} onCancelar={handleCancel}
        numeros={[
          { rotulo: "Processados", valor: progress },
          { rotulo: "Restantes", valor: total - progress },
          { rotulo: "Velocidade", valor: velocidade(progress, elapsedSeconds), sufixo: "/s" },
          { rotulo: "Tempo", valor: formatarDuracao(elapsedSeconds) },
        ]}>
        <div className="hud-assinatura">
          <div>
            <span>Nesta DM</span>
            <small>
              {dmStatus === "searching" ? "Buscando mensagens"
                : dmStatus === "deleting" && dmProgress ? `${dmProgress.deleted} de ${dmProgress.total}`
                  : dmStatus === "no-messages" ? "Sem mensagens" : "Preparando"}
            </small>
          </div>
          <div className="hud-barra" data-indefinido={dmStatus === "searching" || undefined}>
            <i style={{ transform: `scaleX(${dmStatus === "searching" ? 0.3 : dmStatus === "no-messages" ? 1 : dmPct / 100})` }} />
          </div>
        </div>
      </Execucao>
    )
  }

  if (phase === "completed") {
    return (
      <Execucao estado="concluido" icone={Package} titulo="Package limpo" detalhe="Todas as DMs do package foram processadas." onReiniciar={handleReset} reiniciar="Nova limpeza"
        numeros={[
          { rotulo: "Usuários", valor: progress, tom: "success" },
          { rotulo: "Duração", valor: formatarDuracao(elapsedSeconds) },
          { rotulo: "Velocidade média", valor: velocidade(progress, elapsedSeconds), sufixo: "/s" },
        ]} />
    )
  }

  return (
    <Execucao estado="erro" icone={Package} titulo="A limpeza parou" detalhe={error} pct={pct} onReiniciar={handleReset}
      numeros={progress > 0 ? [
        { rotulo: "Usuários", valor: progress, sufixo: `/${total.toLocaleString("pt-BR")}` },
        { rotulo: "Tempo", valor: formatarDuracao(elapsedSeconds) },
      ] : undefined} />
  )
}
