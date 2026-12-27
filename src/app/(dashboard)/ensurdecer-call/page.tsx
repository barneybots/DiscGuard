import { useState } from "react"
import { ChannelPicker } from "@/components/channel-picker"
import { useTokens } from "@/hooks/use-tokens"
import { api } from "@/lib/api-client"
import { Volume2, VolumeX } from "lucide-react"
import { Ferramenta, Partida, Campo, Escolhas, Execucao, CampoId } from "@/components/hud/kit"

type Phase = "idle" | "completed" | "error"

export default function PaginaEnsurdecerCall() {
  const { activeToken } = useTokens()
  const [channelId, setChannelId] = useState("")
  const [ensurdecer, setEnsurdecer] = useState(true)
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
        action: ensurdecer ? "deafen-all" : "undeafen-all",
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
        icone={VolumeX}
        descricao="Ensurdece ou libera o áudio de todo mundo em um canal de voz"
        partida={<Partida rotulo={ensurdecer ? "Ensurdecer todos" : "Liberar áudio de todos"} rotuloCarregando="Aplicando..." icone={ensurdecer ? VolumeX : Volume2} onIniciar={handleStart} carregando={starting} desativado={!channelId.trim()} erro={error} />}
      >
        <CampoId rotulo="Canal de voz" valor={channelId} onChange={setChannelId} placeholder="ID do canal de voz" desativado={!activeToken}>
          <ChannelPicker onSelect={setChannelId} disabled={!activeToken} type="voice" />
        </CampoId>
        <Campo rotulo="O que fazer">
          <Escolhas rotulo="O que fazer" valor={ensurdecer ? "sim" : "nao"} onChange={(v) => setEnsurdecer(v === "sim")} opcoes={[
            { id: "sim", titulo: "Ensurdecer", desc: "Ninguém escuta a call", icone: <VolumeX size={15} /> },
            { id: "nao", titulo: "Liberar áudio", desc: "Todos voltam a escutar", icone: <Volume2 size={15} /> },
          ]} />
        </Campo>
      </Ferramenta>
    )
  }

  if (phase === "completed") {
    return (
      <Execucao estado="concluido" icone={VolumeX} titulo={resultado?.action === "deafened" ? "Call ensurdecida" : "Áudio liberado"} onReiniciar={handleReset}
        numeros={[{ rotulo: "Membros", valor: resultado?.afetados ?? 0, tom: "success" }]} />
    )
  }

  return <Execucao estado="erro" icone={VolumeX} titulo="Não foi possível aplicar" detalhe={error} onReiniciar={handleReset} />
}
