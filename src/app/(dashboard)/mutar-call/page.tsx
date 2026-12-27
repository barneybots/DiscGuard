import { useState } from "react"
import { ChannelPicker } from "@/components/channel-picker"
import { useTokens } from "@/hooks/use-tokens"
import { api } from "@/lib/api-client"
import { Mic, MicOff } from "lucide-react"
import { Ferramenta, Partida, Campo, Escolhas, Execucao, CampoId } from "@/components/hud/kit"

type Phase = "idle" | "completed" | "error"

export default function PaginaMutarCall() {
  const { activeToken } = useTokens()
  const [channelId, setChannelId] = useState("")
  const [mutar, setMutar] = useState(true)
  const [starting, setStarting] = useState(false)
  const [phase, setPhase] = useState<Phase>("idle")
  const [error, setError] = useState("")
  const [resultado, setResultado] = useState<{ afetados: number; action: string } | null>(null)

  const handleStart = async () => {
    if (!activeToken || !channelId.trim()) return
    setStarting(true)
    setError("")
    try {
      const res = await api.runTool("call-utils", {
        tokenId: activeToken.id,
        action: mutar ? "mute-all" : "unmute-all",
        channelId: channelId.trim(),
      })
      const data = res.data as { afetados: number; action: string }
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
        icone={MicOff}
        descricao="Muta ou desmuta todo mundo em um canal de voz"
        partida={<Partida rotulo={mutar ? "Mutar todos" : "Desmutar todos"} rotuloCarregando="Aplicando..." icone={mutar ? MicOff : Mic} onIniciar={handleStart} carregando={starting} desativado={!channelId.trim()} erro={error} />}
      >
        <CampoId rotulo="Canal de voz" valor={channelId} onChange={setChannelId} placeholder="ID do canal de voz" desativado={!activeToken}>
          <ChannelPicker onSelect={setChannelId} disabled={!activeToken} type="voice" />
        </CampoId>
        <Campo rotulo="O que fazer">
          <Escolhas rotulo="O que fazer" valor={mutar ? "sim" : "nao"} onChange={(v) => setMutar(v === "sim")} opcoes={[
            { id: "sim", titulo: "Mutar", desc: "Ninguém consegue falar", icone: <MicOff size={15} /> },
            { id: "nao", titulo: "Desmutar", desc: "Libera a fala de todos", icone: <Mic size={15} /> },
          ]} />
        </Campo>
      </Ferramenta>
    )
  }

  if (phase === "completed") {
    return (
      <Execucao estado="concluido" icone={MicOff} titulo={resultado?.action === "muted" ? "Call mutada" : "Call desmutada"} onReiniciar={handleReset}
        numeros={[{ rotulo: "Membros", valor: resultado?.afetados ?? 0, tom: "success" }]} />
    )
  }

  return <Execucao estado="erro" icone={MicOff} titulo="Não foi possível aplicar" detalhe={error} onReiniciar={handleReset} />
}
