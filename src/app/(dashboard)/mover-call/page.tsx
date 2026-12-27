import { useState } from "react"
import { ChannelPicker } from "@/components/channel-picker"
import { useTokens } from "@/hooks/use-tokens"
import { api } from "@/lib/api-client"
import { MoveRight } from "lucide-react"
import { Ferramenta, Partida, Execucao, CampoId } from "@/components/hud/kit"

type Phase = "idle" | "completed" | "error"

export default function PaginaMoverCall() {
  const { activeToken } = useTokens()
  const [sourceChannelId, setSourceChannelId] = useState("")
  const [targetChannelId, setTargetChannelId] = useState("")
  const [starting, setStarting] = useState(false)
  const [phase, setPhase] = useState<Phase>("idle")
  const [error, setError] = useState("")
  const [resultado, setResultado] = useState<{ movidos: number; total: number } | null>(null)

  const handleStart = async () => {
    if (!activeToken || !sourceChannelId.trim() || !targetChannelId.trim()) return
    setStarting(true)
    setError("")
    try {
      const res = await api.runTool("call-utils", {
        tokenId: activeToken.id,
        action: "move-members",
        sourceChannelId: sourceChannelId.trim(),
        targetChannelId: targetChannelId.trim(),
      })
      const data = res.data as { movidos: number; total: number }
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
        icone={MoveRight}
        descricao="Move todo mundo de um canal de voz para outro"
        partida={<Partida rotulo="Mover todos" rotuloCarregando="Movendo..." icone={MoveRight} onIniciar={handleStart} carregando={starting} desativado={!sourceChannelId.trim() || !targetChannelId.trim()} erro={error} />}
      >
        <CampoId rotulo="De" valor={sourceChannelId} onChange={setSourceChannelId} placeholder="ID do canal de origem" desativado={!activeToken}>
          <ChannelPicker onSelect={setSourceChannelId} disabled={!activeToken} type="voice" />
        </CampoId>
        <CampoId rotulo="Para" valor={targetChannelId} onChange={setTargetChannelId} placeholder="ID do canal de destino" desativado={!activeToken}>
          <ChannelPicker onSelect={setTargetChannelId} disabled={!activeToken} type="voice" />
        </CampoId>
      </Ferramenta>
    )
  }

  if (phase === "completed") {
    return (
      <Execucao estado="concluido" icone={MoveRight} titulo={"Membros movidos"} onReiniciar={handleReset}
        numeros={[{ rotulo: "Movidos", valor: resultado?.movidos ?? 0, sufixo: `/${resultado?.total ?? 0}`, tom: "success" }]} />
    )
  }

  return <Execucao estado="erro" icone={MoveRight} titulo="Não foi possível mover" detalhe={error} onReiniciar={handleReset} />
}
