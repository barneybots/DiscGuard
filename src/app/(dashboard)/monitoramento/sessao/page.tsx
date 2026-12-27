import { useState, useEffect } from "react"
import { useSearchParams, useNavigate } from "react-router-dom"
import { Button } from "@/components/ui/button"
import { useWSEvent } from "@/hooks/use-websocket"
import { api } from "@/lib/api-client"
import { ArrowLeft, Phone, Users } from "lucide-react"
import { Painel, Numeros, Vazio } from "@/components/hud/kit"
import { tempo, hora, dia, duracaoSessao, tempoEntre, Foto, LinhaDoTempo, Participante } from "@/components/hud/monitor"
import type { CallSession, VoiceEvent } from "@/types/monitoring"

export default function PaginaSessao() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const userId = searchParams.get("userId")
  const sessionId = searchParams.get("sessionId")

  const [session, setSession] = useState<CallSession | null>(null)
  const [loading, setLoading] = useState(true)

  const [, forceUpdate] = useState(0)
  useEffect(() => {
    if (!session?.active) return
    const int = setInterval(() => forceUpdate(v => v + 1), 1000)
    return () => clearInterval(int)
  }, [session?.active])

  useEffect(() => {
    if (!userId || !sessionId) return
    setLoading(true)
    api.getSessionDetail(userId, sessionId).then(res => {
      setSession(res.data as CallSession)
    }).catch(() => {}).finally(() => setLoading(false))
  }, [userId, sessionId])

  useWSEvent<VoiceEvent>("monitoring:voice_event", (event) => {
    if (!session?.active) return
    if (event.guildId !== session.guildId) return

    setSession(prev => {
      if (!prev) return prev
      const updated = { ...prev, events: [...prev.events, event] }

      if (event.userId !== prev.userId) {
        const pIdx = updated.participants.findIndex(p => p.userId === event.userId)
        if (event.type === "join" && pIdx === -1) {
          updated.participants = [...updated.participants, {
            userId: event.userId,
            username: event.globalName || event.username,
            avatar: null,
            avatarUrl: event.avatarUrl || undefined,
            globalName: event.globalName || null,
            joinedAt: event.timestamp,
            totalTime: 0,
            events: [event],
          }]
        } else if (pIdx >= 0) {
          const p = { ...updated.participants[pIdx] }
          p.events = [...p.events, event]
          if (event.type === "leave") {
            p.leftAt = event.timestamp
            p.totalTime += new Date(event.timestamp).getTime() - new Date(p.joinedAt).getTime()
          }
          updated.participants = [...updated.participants]
          updated.participants[pIdx] = p
        }
      }

      updated.totalDuration = Date.now() - new Date(updated.startedAt).getTime()
      return updated
    })
  })

  useWSEvent<CallSession>("monitoring:session_end", (ended) => {
    if (ended.id === session?.id) {
      setSession(ended)
    }
  })

  if (loading) return <Vazio icone={Phone} titulo="Carregando" />

  const voltar = <Button variant="outline" onClick={() => navigate(-1)}><ArrowLeft size={16} />Voltar</Button>

  if (!session) return <Painel><Vazio icone={Phone} titulo="Call não encontrada" acao={voltar} /></Painel>

  const camera = tempoEntre("camera_on", "camera_off", session.events, session.userId)
  const tela = tempoEntre("screen_on", "screen_off", session.events, session.userId)
  const mutado = tempoEntre("mute", "unmute", session.events, session.userId)

  return (
    <div className="hud-tela">
      <Painel>
        <div className="hud-pessoa">
          <Foto nome={session.guildName} url={session.guildIcon} tam={56} online={session.active || undefined} />
          <div className="hud-lista-texto">
            <strong>{session.channelName}</strong>
            <small>{session.guildName}, com {session.username}</small>
            <small>{dia(session.startedAt)}, {hora(session.startedAt)} até {session.endedAt ? hora(session.endedAt) : "agora"}</small>
          </div>
          {voltar}
        </div>
        <Numeros className="mt-5" itens={[
          { rotulo: "Duração", valor: tempo(duracaoSessao(session)), tom: session.active ? "success" : undefined },
          { rotulo: "Câmera", valor: tempo(camera) },
          { rotulo: "Tela", valor: tempo(tela) },
          { rotulo: "Mutado", valor: tempo(mutado) },
          { rotulo: "Eventos", valor: session.events.length },
        ]} />
      </Painel>

      <div className="hud-lado" data-inverso>
        <Painel titulo="Linha do tempo"><LinhaDoTempo sessao={session} /></Painel>
        <Painel titulo="Participantes" descricao={`${session.participants.length} no total, ${session.participants.filter((p) => session.active && !p.leftAt).length} agora`}>
          {session.participants.length === 0 ? <Vazio icone={Users} titulo="Ninguém mais entrou" /> : (
            <ul className="hud-lista">{session.participants.map((p) => <Participante key={p.userId} p={p} aoVivo={session.active} />)}</ul>
          )}
        </Painel>
      </div>
    </div>
  )
}
