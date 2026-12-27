import { useState, useEffect, useCallback, useMemo } from "react"
import { useParams } from "react-router-dom"
import { api } from "@/lib/api-client"
import { Hash, Server, Users } from "lucide-react"
import { Painel, Numeros, Vazio, Abas } from "@/components/hud/kit"
import { tempo,  Grafico, Ranking } from "@/components/hud/monitor"
import type { UserMonitoringStats, InteractionUser, ChannelActivity } from "@/types/monitoring"

export default function InteracoesPage() {
  const { userId = "" } = useParams()
  const [loading, setLoading] = useState(true)
  const [stats, setStats] = useState<UserMonitoringStats | null>(null)
  const [interactionUsers, setInteractionUsers] = useState<InteractionUser[]>([])
  const [channels, setChannels] = useState<ChannelActivity[]>([])
  const [dailyStats, setDailyStats] = useState<Array<{ date: string; totalTime: number; count: number }>>([])
  const [topTab, setTopTab] = useState<"chat" | "call">("call")
  const [favTab, setFavTab] = useState<"canais" | "servidores">("canais")

  const fetchData = useCallback(async () => {
    try {
      const [statsRes, interactionsRes, dailyRes] = await Promise.all([
        api.getUserMonitoringStats(userId),
        api.getUserInteractions(userId),
        api.getDailyCallStats(userId, 7),
      ])
      setStats(statsRes.data as UserMonitoringStats)
      const iData = interactionsRes.data as any
      setInteractionUsers(iData.users || [])
      setChannels(iData.channels || [])
      setDailyStats((dailyRes.data || []) as Array<{ date: string; totalTime: number; count: number }>)
    } catch {
    } finally {
      setLoading(false)
    }
  }, [userId])

  useEffect(() => { fetchData() }, [fetchData])

  const topByChat = useMemo(() => [...interactionUsers].sort((a, b) => b.messageCount - a.messageCount), [interactionUsers])
  const topByCall = useMemo(() => [...interactionUsers].sort((a, b) => b.callTime - a.callTime), [interactionUsers])

  const totalMentions = useMemo(() => interactionUsers.reduce((a, u) => a + u.mentionCount, 0), [interactionUsers])

  const serverMap = useMemo(() => {
    const map = new Map<string, { name: string; messageCount: number; callTime: number }>()
    for (const ch of channels) {
      const entry = map.get(ch.guildName) || { name: ch.guildName, messageCount: 0, callTime: 0 }
      entry.messageCount += ch.messageCount
      entry.callTime += ch.callTime
      map.set(ch.guildName, entry)
    }
    return map
  }, [channels])

  const topServers = useMemo(() =>
    Array.from(serverMap.values())
      .sort((a, b) => (b.messageCount + b.callTime / 60000) - (a.messageCount + a.callTime / 60000))
      .slice(0, 10),
    [serverMap]
  )

  const weeklyChart = useMemo(() => {
    const weekDays = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"]
    return dailyStats.map(d => ({
      day: weekDays[new Date(d.date).getDay()],
      minutos: Math.round(d.totalTime / 60000),
      calls: d.count,
    }))
  }, [dailyStats])

  if (loading) return <Vazio icone={Users} titulo="Carregando" />

  const pessoas = topTab === "call" ? topByCall : topByChat

  return (
    <div className="hud-tela">
      <Painel>
        <Numeros itens={[
          { rotulo: "Pessoas", valor: stats?.uniqueParticipants ?? 0 },
          { rotulo: "Mensagens", valor: stats?.totalMessages ?? 0 },
          { rotulo: "Tempo em call", valor: tempo(stats?.totalCallTime ?? 0) },
          { rotulo: "Menções", valor: totalMentions },
          { rotulo: "Servidores", valor: stats?.totalServers ?? 0 },
          { rotulo: "Canais", valor: channels.length },
        ]} />
      </Painel>

      <div className="hud-colunas">
        <Painel titulo="Tempo em call" descricao="Últimos 7 dias">
          <Grafico dados={weeklyChart} x="day" y="minutos" rotulo="Minutos em call por dia" formato={(n) => `${n} min`} />
        </Painel>
        <Painel titulo="Calls" descricao="Últimos 7 dias">
          <Grafico dados={weeklyChart} x="day" y="calls" rotulo="Calls por dia" />
        </Painel>

        <Painel titulo="Com quem mais fala" acoes={<Abas rotulo="Ordenar por" valor={topTab} onChange={setTopTab} opcoes={[{ id: "call", titulo: "Call" }, { id: "chat", titulo: "Chat" }]} />}>
          <Ranking itens={pessoas.slice(0, 15).map((u) => ({
            id: u.userId, nome: u.username, url: u.avatarUrl ?? null, copiar: true,
            valor: topTab === "call" ? u.callTime : u.messageCount,
            texto: topTab === "call" ? tempo(u.callTime) : `${u.messageCount} msgs`,
            detalhe: topTab === "call" ? `${u.messageCount} msgs` : tempo(u.callTime),
          }))} />
        </Painel>

        <Painel titulo="Onde mais aparece" acoes={<Abas rotulo="Agrupar por" valor={favTab} onChange={setFavTab} opcoes={[{ id: "canais", titulo: "Canais" }, { id: "servidores", titulo: "Servidores" }]} />}>
          <Ranking itens={favTab === "canais"
            ? channels.slice(0, 15).map((c) => ({ id: c.channelId, nome: c.channelName, icone: Hash, detalhe: c.guildName, valor: c.messageCount, texto: `${c.messageCount} msgs` }))
            : topServers.map((s) => ({ id: s.name, nome: s.name, icone: Server, detalhe: tempo(s.callTime), valor: s.messageCount, texto: `${s.messageCount} msgs` }))} />
        </Painel>
      </div>
    </div>
  )
}
