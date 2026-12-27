import { useState, useEffect, useRef } from "react"
import { Input } from "@/components/ui/input"
import { ChannelPicker } from "@/components/channel-picker"
import { useTokens } from "@/hooks/use-tokens"
import { api } from "@/lib/api-client"
import { useWSEvent } from "@/hooks/use-websocket"
import { ws } from "@/lib/ws-client"
import { Hash, Images, Webhook } from "lucide-react"
import { Ferramenta, Partida, Campo, Escolhas, Execucao, CampoId } from "@/components/hud/kit"
import { formatarDuracao } from "@/lib/hud-store"
import type { WSToolProgress, WSToolCompleted, WSToolError } from "@/types/websocket"

type Phase = "idle" | "running" | "completed" | "error"

export default function PaginaScraperIcones() {
  const { activeToken } = useTokens()
  const [sourceChannelId, setSourceChannelId] = useState("")
  const [fileType, setFileType] = useState<"png/jpg" | "gif" | "todos">("todos")
  const [sendMethod, setSendMethod] = useState<"webhook" | "channel">("webhook")
  const [webhookUrl, setWebhookUrl] = useState("")
  const [targetChannelId, setTargetChannelId] = useState("")
  const [imagesPerMessage, setImagesPerMessage] = useState(5)
  const [delay, setDelay] = useState(1500)
  const [starting, setStarting] = useState(false)

  const [taskId, setTaskId] = useState<string | null>(null)
  const [phase, setPhase] = useState<Phase>("idle")
  const [progress, setProgress] = useState(0)
  const [total, setTotal] = useState(0)
  const [error, setError] = useState("")
  const [statusMessage, setStatusMessage] = useState("")
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const startTimeRef = useRef<number>(0)

  useEffect(() => {
    if (phase !== "running") return
    const interval = setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startTimeRef.current) / 1000))
    }, 1000)
    return () => clearInterval(interval)
  }, [phase])

  useWSEvent<WSToolProgress>("tool:progress", (data) => {
    if (!taskId || data.taskId !== taskId) return
    setProgress(data.progress)
    setTotal(data.total)
    if (data.message) setStatusMessage(data.message)
    setPhase("running")
  })

  useWSEvent<WSToolCompleted>("tool:completed", (data) => {
    if (!taskId || data.taskId !== taskId) return
    setPhase("completed")
  })

  useWSEvent<WSToolError>("tool:error", (data) => {
    if (!taskId || data.taskId !== taskId) return
    setPhase("error")
    setError(data.error || "Erro desconhecido")
  })

  useEffect(() => {
    api.getTasks().then(res => {
      const tasks = ((res as any).data || []) as any[]
      const running = tasks.find((t: any) => t.status === 'running' && t.tool === 'scraper-icons')
      if (running) {
        setTaskId(running.id)
        setProgress(running.progress ?? 0)
        setTotal(running.total ?? 0)
        startTimeRef.current = new Date(running.startedAt).getTime()
        setElapsedSeconds(Math.floor((Date.now() - startTimeRef.current) / 1000))
        if (running.results?.length > 0) {
          setStatusMessage(running.results[running.results.length - 1].message)
        }
        setPhase('running')
      }
    }).catch(() => {})
  }, [])

  const handleStart = async () => {
    if (!activeToken || !sourceChannelId.trim()) return
    if (sendMethod === "webhook" && !webhookUrl.trim()) return
    if (sendMethod === "channel" && !targetChannelId.trim()) return
    setStarting(true)
    setError("")
    try {
      const res = await api.runTool("scraper-icons", {
        tokenId: activeToken.id,
        sourceChannelId: sourceChannelId.trim(),
        fileType,
        sendMethod,
        webhookUrl: sendMethod === "webhook" ? webhookUrl.trim() : undefined,
        targetChannelId: sendMethod === "channel" ? targetChannelId.trim() : undefined,
        imagesPerMessage,
        delay,
      })
      const data = res.data as { taskId: string }
      setTaskId(data.taskId)
      setPhase("running")
      setProgress(0)
      setTotal(0)
      startTimeRef.current = Date.now()
      setElapsedSeconds(0)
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
  }

  const pct = total > 0 ? Math.round((progress / total) * 100) : 0

  if (phase === "idle") {
    return (
      <Ferramenta
        icone={Images}
        descricao="Copia as imagens de um canal para outro lugar"
        partida={<Partida rotulo="Copiar imagens" icone={Images} onIniciar={handleStart} carregando={starting} erro={error}
          desativado={!sourceChannelId.trim() || (sendMethod === "webhook" ? !webhookUrl.trim() : !targetChannelId.trim())} />}
      >
        <CampoId rotulo="Canal de origem" valor={sourceChannelId} onChange={setSourceChannelId} placeholder="ID do canal com as imagens" desativado={!activeToken}>
          <ChannelPicker onSelect={setSourceChannelId} disabled={!activeToken} type="text" />
        </CampoId>
        <Campo rotulo="Tipo de imagem">
          <Escolhas rotulo="Tipo de imagem" valor={fileType} onChange={setFileType} opcoes={[
            { id: "todos", titulo: "Todas" },
            { id: "png/jpg", titulo: "PNG e JPG" },
            { id: "gif", titulo: "GIF" },
          ]} />
        </Campo>
        <Campo rotulo="Enviar por">
          <Escolhas rotulo="Enviar por" valor={sendMethod} onChange={setSendMethod} opcoes={[
            { id: "webhook", titulo: "Webhook", desc: "Não aparece a sua conta", icone: <Webhook size={15} /> },
            { id: "channel", titulo: "Canal", desc: "Envia com a sua conta", icone: <Hash size={15} /> },
          ]} />
        </Campo>
        {sendMethod === "webhook" ? (
          <CampoId rotulo="URL do webhook" valor={webhookUrl} onChange={setWebhookUrl} placeholder="https://discord.com/api/webhooks/..." />
        ) : (
          <CampoId rotulo="Canal de destino" valor={targetChannelId} onChange={setTargetChannelId} placeholder="ID do canal que recebe as imagens">
            <ChannelPicker onSelect={setTargetChannelId} disabled={!activeToken} type="text" />
          </CampoId>
        )}
        <div className="hud-par">
          <Campo rotulo="Imagens por mensagem">
            <Input type="number" aria-label="Imagens por mensagem" min={1} max={10} value={imagesPerMessage} onChange={(e) => setImagesPerMessage(Number(e.target.value))} className="h-11 border-border bg-secondary/40 text-sm" />
          </Campo>
          <Campo rotulo="Delay (ms)">
            <Input type="number" aria-label="Delay em milissegundos" min={500} value={delay} onChange={(e) => setDelay(Number(e.target.value))} className="h-11 border-border bg-secondary/40 text-sm" />
          </Campo>
        </div>
      </Ferramenta>
    )
  }

  if (phase === "running") {
    return (
      <Execucao estado="rodando" icone={Images} titulo="Copiando imagens" detalhe={statusMessage || "Lendo o canal"} pct={total > 0 ? pct : null} onCancelar={handleCancel}
        numeros={[
          { rotulo: "Enviadas", valor: progress, sufixo: `/${total.toLocaleString("pt-BR")}` },
          { rotulo: "Restantes", valor: Math.max(0, total - progress) },
          { rotulo: "Tempo", valor: formatarDuracao(elapsedSeconds) },
        ]} />
    )
  }

  if (phase === "completed") {
    return (
      <Execucao estado="concluido" icone={Images} titulo="Imagens copiadas" onReiniciar={handleReset}
        numeros={[
          { rotulo: "Enviadas", valor: progress, tom: "success" },
          { rotulo: "Duração", valor: formatarDuracao(elapsedSeconds) },
        ]} />
    )
  }

  return <Execucao estado="erro" icone={Images} titulo="A cópia parou" detalhe={error} pct={pct} onReiniciar={handleReset} />
}
