import { Fragment, useState, useEffect, useCallback } from "react"
import { useParams } from "react-router-dom"
import { api } from "@/lib/api-client"
import { useWSEvent } from "@/hooks/use-websocket"
import { ChevronDown, Phone, Radio } from "lucide-react"
import { Painel, Numeros, Vazio } from "@/components/hud/kit"
import { tempo, hora, dia,  duracaoSessao, tempoEntre, Foto, Rostos, Grafico, Ranking, LinhaDoTempo, Participante } from "@/components/hud/monitor"
import type { CallSession, DailyCallStat, VoiceEvent } from "@/types/monitoring"

export default function CallsPage() {
  const { userId = "" } = useParams()
  const [loading, setLoading] = useState(true)
  const [sessions, setSessions] = useState<CallSession[]>([])
  const [dailyStats, setDailyStats] = useState<DailyCallStat[]>([])
  const [expandedSession, setExpandedSession] = useState<string | null>(null)
  const [, setTick] = useState(0)

  const hasActive = sessions.some(s => s.active)
  useEffect(() => {
    if (!hasActive) return
    const id = setInterval(() => setTick(t => t + 1), 1000)
    return () => clearInterval(id)
  }, [hasActive])

  const fetchData = useCallback(async () => {
    try {
      const [sessionsRes, dailyRes] = await Promise.all([
        api.getUserSessions(userId, 200),
        api.getDailyCallStats(userId, 14),
      ])
      setSessions((sessionsRes.data || []) as CallSession[])
      setDailyStats((dailyRes.data || []) as DailyCallStat[])
    } catch {
    } finally {
      setLoading(false)
    }
  }, [userId])

  useEffect(() => { fetchData() }, [fetchData])

  useWSEvent<CallSession>("monitoring:session_start", (session) => {
    if (session.userId === userId) {
      setSessions(prev => {
        if (prev.some(s => s.id === session.id)) return prev
        return [session, ...prev]
      })
    }
  })

  useWSEvent<CallSession>("monitoring:session_end", (session) => {
    if (session.userId === userId) {
      setSessions(prev => prev.map(s => s.id === session.id ? session : s))
    }
  })

  useWSEvent<VoiceEvent>("monitoring:voice_event", (event) => {
    setSessions(prev => prev.map(s => {
      if (!s.active) return s

      const isMonitoredUser = event.userId === userId
      const isParticipant = s.participants.some(p => p.userId === event.userId)
      const isInSameChannel = s.channelId === event.channelId

      if (!isMonitoredUser && !isParticipant && !isInSameChannel) return s

      const now = event.timestamp
      const updatedEvents = [...s.events, event]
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
      } else if (isParticipant) {
        updatedParticipants = updatedParticipants.map(p =>
          p.userId === event.userId
            ? { ...p, events: [...p.events, event] }
            : p
        )
      }

      return {
        ...s,
        events: updatedEvents,
        participants: updatedParticipants,
        totalDuration: Date.now() - new Date(s.startedAt).getTime(),
      }
    }))
  })

  if (loading) return <Vazio icone={Phone} titulo="Carregando" />

  const activeSessions = sessions.filter(s => s.active)
  const completedSessions = sessions.filter(s => !s.active)
  const totalCalls = sessions.length
  const totalTime = sessions.reduce((acc, s) => acc + s.totalDuration, 0)
  const avgDuration = totalCalls > 0 ? totalTime / totalCalls : 0
  const allParticipants = sessions.flatMap(s => s.participants)
  const uniqueParticipantIds = new Set(allParticipants.map(p => p.userId))
  const uniqueParticipants = uniqueParticipantIds.size

  const allEvents = sessions.flatMap(s => s.events)
  const totalMutes = allEvents.filter(e => e.type === "mute").length
  const totalCamOn = allEvents.filter(e => e.type === "camera_on").length
  const totalScreenOn = allEvents.filter(e => e.type === "screen_on").length

  const longestSession = sessions.length > 0 ? sessions.reduce((a, b) => a.totalDuration > b.totalDuration ? a : b) : null

  const participantMap = new Map<string, {
    username: string
    avatar: string | null
    avatarUrl?: string
    globalName?: string | null
    totalTime: number
    cameraTime: number
    screenTime: number
    count: number
    lastSeen: string
  }>()
  for (const s of sessions) {
    for (const p of s.participants) {
      const entry = participantMap.get(p.userId) || {
        username: p.username,
        avatar: p.avatar,
        avatarUrl: p.avatarUrl,
        globalName: p.globalName,
        totalTime: 0,
        cameraTime: 0,
        screenTime: 0,
        count: 0,
        lastSeen: p.joinedAt,
      }
      entry.totalTime += p.totalTime
      entry.cameraTime += p.cameraTime ?? tempoEntre("camera_on", "camera_off", p.events)
      entry.screenTime += p.screenTime ?? tempoEntre("screen_on", "screen_off", p.events)
      entry.count++
      if (p.joinedAt > entry.lastSeen) entry.lastSeen = p.joinedAt
      if (p.avatarUrl) entry.avatarUrl = p.avatarUrl
      if (p.globalName) entry.globalName = p.globalName
      entry.username = p.username
      participantMap.set(p.userId, entry)
    }
  }
  const leaderboard = Array.from(participantMap.entries())
    .map(([uid, data]) => ({ userId: uid, ...data }))
    .sort((a, b) => b.totalTime - a.totalTime)
    .slice(0, 15)

  const guildMap = new Map<string, { name: string; icon: string | null; count: number; totalTime: number }>()
  for (const s of sessions) {
    const entry = guildMap.get(s.guildId) || { name: s.guildName, icon: s.guildIcon, count: 0, totalTime: 0 }
    entry.count++
    entry.totalTime += s.totalDuration
    guildMap.set(s.guildId, entry)
  }
  const distributionData = Array.from(guildMap.entries())
    .map(([, data]) => ({ name: data.name, icon: data.icon, value: data.count, totalTime: data.totalTime }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 7)

  const chartData = dailyStats.map(d => ({
    date: new Date(d.date).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
    minutos: Math.round(d.totalTime / 60000),
    calls: d.count,
  }))

  return (
    <div className="hud-tela">
      {activeSessions.map((s) => (
        <Painel key={s.id} icone={Radio} titulo={s.channelName} descricao={`${s.guildName}, desde ${hora(s.startedAt)}`} acoes={<output className="hud-ao-vivo">{tempo(duracaoSessao(s))}</output>}>
          <ul className="hud-lista">{s.participants.map((p) => <Participante key={p.userId} p={p} aoVivo />)}</ul>
        </Painel>
      ))}

      <Painel>
        <Numeros itens={[
          { rotulo: "Calls", valor: totalCalls },
          { rotulo: "Tempo total", valor: tempo(totalTime) },
          { rotulo: "Média por call", valor: tempo(avgDuration) },
          { rotulo: "Mais longa", valor: longestSession ? tempo(longestSession.totalDuration) : "0s" },
          { rotulo: "Pessoas", valor: uniqueParticipants },
          { rotulo: "Mutou", valor: totalMutes, sufixo: "x" },
          { rotulo: "Abriu a câmera", valor: totalCamOn, sufixo: "x" },
          { rotulo: "Compartilhou tela", valor: totalScreenOn, sufixo: "x" },
        ]} />
      </Painel>

      <div className="hud-colunas">
        <Painel titulo="Tempo em call por dia" descricao="Últimos 14 dias">
          <Grafico dados={chartData} x="date" y="minutos" rotulo="Minutos em call por dia" formato={(n) => `${n} min`} />
        </Painel>
        <Painel titulo="Calls por dia" descricao="Últimos 14 dias">
          <Grafico dados={chartData} x="date" y="calls" rotulo="Calls por dia" />
        </Painel>
        <Painel titulo="Com quem mais fica em call">
          <div className="hud-rola">
            <Ranking vazio="Ninguém ainda" itens={leaderboard.map((p) => ({ id: p.userId, nome: p.globalName || p.username, url: p.avatarUrl ?? null, valor: p.totalTime, texto: tempo(p.totalTime), detalhe: `${p.count} ${p.count === 1 ? "call" : "calls"}`, copiar: true }))} />
          </div>
        </Painel>
        <Painel titulo="Onde fica em call">
          <Ranking itens={distributionData.map((d) => ({ id: d.name, nome: d.name, url: d.icon, valor: d.value, texto: `${d.value} ${d.value === 1 ? "call" : "calls"}`, detalhe: tempo(d.totalTime) }))} />
        </Painel>
      </div>

      <Painel titulo="Histórico" descricao={`${completedSessions.length} ${completedSessions.length === 1 ? "call terminada" : "calls terminadas"}`}>
        {completedSessions.length === 0 ? <Vazio icone={Phone} titulo="Nenhuma call terminada" /> : (
          <div className="hud-lista">
            {completedSessions.slice(0, 50).map((s) => {
              const aberta = expandedSession === s.id
              return (
                <Fragment key={s.id}>
                  <button type="button" aria-expanded={aberta} data-atual={aberta || undefined} onClick={() => setExpandedSession(aberta ? null : s.id)}>
                    <Foto nome={s.guildName} url={s.guildIcon} />
                    <span className="hud-lista-texto"><strong>{s.channelName}</strong><small>{s.guildName}, {dia(s.startedAt)}, {hora(s.startedAt)} até {s.endedAt ? hora(s.endedAt) : "?"}</small></span>
                    <Rostos pessoas={s.participants} max={4} />
                    <span className="hud-lista-valor">{tempo(s.totalDuration)}</span>
                    <ChevronDown size={16} className={aberta ? "rotate-180 transition-transform" : "transition-transform"} />
                  </button>
                  {aberta && (
                    <div className="hud-lado hud-aberta" data-inverso>
                      <div className="hud-rola"><LinhaDoTempo sessao={s} /></div>
                      {s.participants.length > 0 && <ul className="hud-lista hud-rola">{s.participants.map((p) => <Participante key={p.userId} p={p} aoVivo={false} />)}</ul>}
                    </div>
                  )}
                </Fragment>
              )
            })}
          </div>
        )}
      </Painel>
    </div>
  )
}
