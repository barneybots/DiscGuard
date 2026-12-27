import { useState, useEffect, useCallback, useMemo } from "react"
import { Link, useParams } from "react-router-dom"
import { api } from "@/lib/api-client"
import { useWSEvent } from "@/hooks/use-websocket"
import { Activity, Eye, MessageSquare, Phone, Radio } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Painel, Numeros, Vazio } from "@/components/hud/kit"
import { tempo,  dia, duracaoSessao, Foto, Rostos, Grafico, LinhaEvento, Mensagem } from "@/components/hud/monitor"
import type { UserMonitoringStats, CallSession, VoiceEvent, MonitoredMessage } from "@/types/monitoring"

export default function MonitoramentoUserHome() {
  const { userId = "" } = useParams()
  const [loading, setLoading] = useState(true)
  const [stats, setStats] = useState<UserMonitoringStats | null>(null)
  const [recentSessions, setRecentSessions] = useState<CallSession[]>([])
  const [recentEvents, setRecentEvents] = useState<VoiceEvent[]>([])
  const [recentMessages, setRecentMessages] = useState<MonitoredMessage[]>([])
  const [, setTick] = useState(0)

  const fetchData = useCallback(async () => {
    try {
      const [statsRes, sessionsRes, logsRes, msgsRes] = await Promise.all([
        api.getUserMonitoringStats(userId),
        api.getUserSessions(userId, 10),
        api.getUserMonitoringLogs(userId),
        api.getUserMessages(userId, undefined, 20),
      ])
      setStats(statsRes.data as UserMonitoringStats)
      setRecentSessions((sessionsRes.data || []) as CallSession[])
      setRecentEvents((logsRes.data || []) as VoiceEvent[])
      setRecentMessages((msgsRes.data || []) as MonitoredMessage[])
    } catch {
    } finally {
      setLoading(false)
    }
  }, [userId])

  useEffect(() => { fetchData() }, [fetchData])

  useWSEvent<VoiceEvent>("monitoring:voice_event", (event) => {
    if (event.userId === userId) {
      setRecentEvents(prev => [event, ...prev].slice(0, 50))
    }

    setRecentSessions(prev => prev.map(s => {
      if (!s.active) return s

      const isParticipant = s.participants.some(p => p.userId === event.userId)
      const isInSameChannel = s.channelId === event.channelId

      if (event.userId !== userId && !isParticipant && !isInSameChannel) return s

      const now = event.timestamp
      let updatedParticipants = [...s.participants]

      if (event.type === "join" && event.userId !== userId && isInSameChannel) {
        const existing = updatedParticipants.find(p => p.userId === event.userId)
        if (existing) {
          updatedParticipants = updatedParticipants.map(p =>
            p.userId === event.userId
              ? { ...p, joinedAt: now, leftAt: undefined, avatarUrl: event.avatarUrl || p.avatarUrl, globalName: event.globalName || p.globalName, events: [...p.events, event] }
              : p
          )
        } else {
          updatedParticipants.push({
            userId: event.userId,
            username: event.globalName || event.username,
            avatar: null,
            avatarUrl: event.avatarUrl || undefined,
            globalName: event.globalName || null,
            joinedAt: now,
            totalTime: 0,
            events: [event],
          })
        }
      } else if (event.type === "leave" && event.userId !== userId && isParticipant) {
        updatedParticipants = updatedParticipants.map(p =>
          p.userId === event.userId && !p.leftAt
            ? { ...p, leftAt: now, totalTime: p.totalTime + (Date.now() - new Date(p.joinedAt).getTime()), events: [...p.events, event] }
            : p
        )
      }

      return {
        ...s,
        events: [...s.events, event],
        participants: updatedParticipants,
        totalDuration: Date.now() - new Date(s.startedAt).getTime(),
      }
    }))
  })

  useWSEvent<CallSession>("monitoring:session_start", (session) => {
    if (session.userId === userId) {
      setRecentSessions(prev => [session, ...prev.filter(s => s.id !== session.id)].slice(0, 10))
    }
  })

  useWSEvent<CallSession>("monitoring:session_end", (session) => {
    if (session.userId === userId) {
      setRecentSessions(prev => prev.map(s => s.id === session.id ? session : s))
    }
  })

  useWSEvent<MonitoredMessage>("monitoring:message", (msg) => {
    if (msg.userId === userId && msg.eventType === "create") {
      setRecentMessages(prev => [msg, ...prev].slice(0, 20))
    }
  })

  const activeSessions = useMemo(() =>
    recentSessions.filter(s => s.active), [recentSessions]
  )

  useEffect(() => {
    if (activeSessions.length === 0) return
    const id = setInterval(() => setTick(t => t + 1), 1000)
    return () => clearInterval(id)
  }, [activeSessions.length])

  const hourlyActivity = useMemo(() => {
    const hours = Array.from({ length: 24 }, (_, i) => ({ hour: `${i}h`, msgs: 0 }))
    for (const msg of recentMessages) {
      const h = new Date(msg.timestamp).getHours()
      hours[h].msgs++
    }
    return hours
  }, [recentMessages])

  if (loading) return <Vazio icone={Eye} titulo="Carregando" />

  return (
    <div className="hud-tela">
      {activeSessions.map((s) => (
        <Painel key={s.id} icone={Radio} titulo={`Em call há ${tempo(duracaoSessao(s))}`} descricao={`${s.channelName}, ${s.guildName}`}
          acoes={<><Rostos pessoas={s.participants} /><Button variant="outline" asChild><Link to={`/monitoramento/sessao?userId=${s.userId}&sessionId=${s.id}`}>Ver call</Link></Button></>} />
      ))}

      <Painel>
        <Numeros itens={[
          { rotulo: "Mensagens", valor: stats?.totalMessages ?? 0 },
          { rotulo: "Apagadas", valor: stats?.totalDeleted ?? 0 },
          { rotulo: "Menções", valor: stats?.totalMentions ?? 0 },
          { rotulo: "Mídias", valor: stats?.totalMedia ?? 0 },
          { rotulo: "Calls", valor: stats?.totalCalls ?? 0 },
          { rotulo: "Tempo em call", valor: tempo(stats?.totalCallTime ?? 0) },
          { rotulo: "Pessoas", valor: stats?.uniqueParticipants ?? 0 },
          { rotulo: "Servidores", valor: stats?.totalServers ?? 0 },
        ]} />
      </Painel>

      <div className="hud-colunas">
        <Painel icone={Phone} titulo="Calls recentes">
          {recentSessions.length === 0 ? <Vazio icone={Phone} titulo="Nenhuma call registrada" /> : (
            <div className="hud-lista hud-rola">
              {recentSessions.map((s) => (
                <Link key={s.id} to={`/monitoramento/sessao?userId=${s.userId}&sessionId=${s.id}`}>
                  <Foto nome={s.guildName} url={s.guildIcon} online={s.active || undefined} />
                  <span className="hud-lista-texto"><strong>{s.channelName}</strong><small>{s.guildName}, {dia(s.startedAt)}</small></span>
                  <Rostos pessoas={s.participants} max={3} />
                  <span className="hud-lista-valor">{tempo(duracaoSessao(s))}</span>
                </Link>
              ))}
            </div>
          )}
        </Painel>

        <Painel icone={Activity} titulo="Eventos de voz">
          {recentEvents.length === 0 ? <Vazio icone={Activity} titulo="Nenhum evento ainda" /> : (
            <ul className="hud-rola">{recentEvents.slice(0, 25).map((e, i) => <LinhaEvento key={`${e.id}_${i}`} evento={e} semNome />)}</ul>
          )}
        </Painel>
      </div>

      <Painel icone={MessageSquare} titulo="Mensagens recentes">
        {recentMessages.length > 0 && <Grafico dados={hourlyActivity} x="hour" y="msgs" rotulo="Mensagens recentes por hora do dia" altura={150} />}
        {recentMessages.length === 0 ? <Vazio icone={MessageSquare} titulo="Nenhuma mensagem ainda" /> : (
          <ul className="hud-mensagens">{recentMessages.slice(0, 15).map((m) => <Mensagem key={m.id} m={m} />)}</ul>
        )}
      </Painel>
    </div>
  )
}
