import { useState } from "react"
import { Button } from "@/components/ui/button"
import { ChannelPicker } from "@/components/channel-picker"
import { useTokens } from "@/hooks/use-tokens"
import { api } from "@/lib/api-client"
import { Mic, MicOff, MonitorPlay, RotateCcw, Users, Video, Volume2, VolumeX } from "lucide-react"
import { Painel, Ferramenta, Partida, Vazio, Execucao, CampoId } from "@/components/hud/kit"

interface MemberInfo {
  id: string
  username: string
  tag: string
  mute: boolean
  deaf: boolean
  streaming: boolean
  selfVideo: boolean
}

type Phase = "idle" | "results" | "error"

export default function PaginaListarCall() {
  const { activeToken } = useTokens()
  const [channelId, setChannelId] = useState("")
  const [loading, setLoading] = useState(false)
  const [phase, setPhase] = useState<Phase>("idle")
  const [error, setError] = useState("")
  const [channelName, setChannelName] = useState("")
  const [members, setMembers] = useState<MemberInfo[]>([])

  const handleSearch = async () => {
    if (!activeToken || !channelId.trim()) return
    setLoading(true)
    setError("")
    try {
      const res = await api.runTool("call-utils", {
        tokenId: activeToken.id,
        action: "list-members",
        channelId: channelId.trim(),
      })
      const data = res.data as { channel: string; totalMembers: number; members: MemberInfo[] }
      setChannelName(data.channel)
      setMembers(data.members)
      setPhase("results")
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Erro")
      setPhase("error")
    } finally {
      setLoading(false)
    }
  }

  const handleReset = () => { setPhase("idle"); setError(""); setMembers([]) }

  if (phase === "idle") {
    return (
      <Ferramenta
        icone={Users}
        descricao="Mostra quem está em um canal de voz e o estado de cada um"
        partida={<Partida rotulo="Listar membros" rotuloCarregando="Buscando..." icone={Users} onIniciar={handleSearch} carregando={loading} desativado={!channelId.trim()} />}
      >
        <CampoId rotulo="Canal de voz" valor={channelId} onChange={setChannelId} placeholder="ID do canal de voz" desativado={!activeToken}>
          <ChannelPicker onSelect={setChannelId} disabled={!activeToken} type="voice" />
        </CampoId>
      </Ferramenta>
    )
  }

  if (phase === "results") {
    return (
      <div className="hud-tela">
        <Painel icone={Volume2} titulo={channelName} descricao={`${members.length} ${members.length === 1 ? "membro" : "membros"} na call`}
          acoes={<Button variant="outline" onClick={handleReset}><RotateCcw size={16} />Outro canal</Button>}>
          {members.length === 0 ? <Vazio icone={Users} titulo="Ninguém na call" /> : (
            <ul className="hud-lista">
              {members.map((m) => (
                <li key={m.id}>
                  <div className="hud-lista-texto"><strong>{m.tag}</strong><small className="font-mono">{m.id}</small></div>
                  <div className="hud-estados">
                    {m.streaming && <span data-tom="info"><MonitorPlay size={14} />Transmitindo</span>}
                    {m.selfVideo && <span data-tom="info"><Video size={14} />Câmera</span>}
                    {m.mute && <span data-tom="error"><MicOff size={14} />Mutado</span>}
                    {m.deaf && <span data-tom="error"><VolumeX size={14} />Ensurdecido</span>}
                    {!m.mute && !m.deaf && <span data-tom="success"><Mic size={14} />Ouvindo e falando</span>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Painel>
      </div>
    )
  }

  return <Execucao estado="erro" icone={Users} titulo="Não foi possível listar" detalhe={error} onReiniciar={handleReset} />
}
