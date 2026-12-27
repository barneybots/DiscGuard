import { useState } from "react"
import { ChannelPicker } from "@/components/channel-picker"
import { useTokens } from "@/hooks/use-tokens"
import { api } from "@/lib/api-client"
import { PhoneOff } from "lucide-react"
import { Ferramenta, Partida, Execucao, CampoId } from "@/components/hud/kit"

type Phase = "idle" | "completed" | "error"

export default function PaginaDesconectarCall() {
  const { activeToken } = useTokens()
  const [channelId, setChannelId] = useState("")
  const [starting, setStarting] = useState(false)
  const [phase, setPhase] = useState<Phase>("idle")
  const [error, setError] = useState("")
  const [resultado, setResultado] = useState<{ desconectados: number; total: number } | null>(null)

  const handleStart = async () => {
    if (!activeToken || !channelId.trim()) return
    setStarting(true)
    setError("")
    try {
      const res = await api.runTool("call-utils", {
        tokenId: activeToken.id,
        action: "disconnect-all",
        channelId: channelId.trim(),
      })
      const data = res.data as { desconectados: number; total: number }
      setResultado(data)
      setPhase("completed")
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Erro")
      setPhase("error")
    } finally {
      setStarting(false)
    }
  }

  const handleReset = () => { setPhase("idle"); setError(""); setResultado(null) }

  if (phase === "idle") {
    return (
      <Ferramenta
        icone={PhoneOff}
        descricao="Tira todo mundo de um canal de voz"
        partida={<Partida perigo rotulo="Desconectar todos" rotuloCarregando="Desconectando..." icone={PhoneOff} onIniciar={handleStart} carregando={starting} desativado={!channelId.trim()} erro={error} />}
      >
        <CampoId rotulo="Canal de voz" valor={channelId} onChange={setChannelId} placeholder="ID do canal de voz" desativado={!activeToken}>
          <ChannelPicker onSelect={setChannelId} disabled={!activeToken} type="voice" />
        </CampoId>
      </Ferramenta>
    )
  }

  if (phase === "completed") {
    return (
      <Execucao estado="concluido" icone={PhoneOff} titulo={"Call esvaziada"} onReiniciar={handleReset}
        numeros={[{ rotulo: "Desconectados", valor: resultado?.desconectados ?? 0, sufixo: `/${resultado?.total ?? 0}`, tom: "success" }]} />
    )
  }

  return <Execucao estado="erro" icone={PhoneOff} titulo="Não foi possível desconectar" detalhe={error} onReiniciar={handleReset} />
}
