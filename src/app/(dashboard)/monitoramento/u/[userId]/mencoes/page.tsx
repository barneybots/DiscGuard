import { useState, useEffect, useCallback, useMemo } from "react"
import { useParams } from "react-router-dom"
import { api } from "@/lib/api-client"
import { useWSEvent } from "@/hooks/use-websocket"
import { AtSign } from "lucide-react"
import { Painel, Numeros, Vazio } from "@/components/hud/kit"
import { Busca, Grafico, Ranking, Mensagem } from "@/components/hud/monitor"
import type { MonitoredMessage } from "@/types/monitoring"

export default function MencoesPage() {
  const { userId = "" } = useParams()
  const [loading, setLoading] = useState(true)
  const [mentions, setMentions] = useState<MonitoredMessage[]>([])
  const [search, setSearch] = useState("")

  const fetchData = useCallback(async () => {
    try {
      const res = await api.getMentions(userId, 500)
      setMentions((res.data || []) as MonitoredMessage[])
    } catch {
    } finally {
      setLoading(false)
    }
  }, [userId])

  useEffect(() => { fetchData() }, [fetchData])

  useWSEvent<MonitoredMessage>("monitoring:message_mention", (msg) => {
    if (msg.userId === userId) {
      setMentions(prev => [msg, ...prev].slice(0, 500))
    }
  })

  const topMentioners = useMemo(() => {
    const map = new Map<string, { username: string; userId: string; count: number }>()
    for (const m of mentions) {
      if (m.mentionedBy) {
        const entry = map.get(m.mentionedBy) || { username: m.mentionedByUsername || "desconhecido", userId: m.mentionedBy, count: 0 }
        entry.count++
        map.set(m.mentionedBy, entry)
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count)
  }, [mentions])

  const serverMentions = useMemo(() => {
    const map = new Map<string, { name: string; icon: string | null; count: number }>()
    for (const m of mentions) {
      const entry = map.get(m.guildId) || { name: m.guildName, icon: m.guildIcon, count: 0 }
      entry.count++
      map.set(m.guildId, entry)
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count)
  }, [mentions])

  const hourlyMentions = useMemo(() => {
    const hours = Array.from({ length: 24 }, (_, i) => ({ hour: `${i}h`, mencoes: 0 }))
    for (const m of mentions) {
      const h = new Date(m.timestamp).getHours()
      hours[h].mencoes++
    }
    return hours
  }, [mentions])

  if (loading) return <Vazio icone={AtSign} titulo="Carregando" />

  const termo = search.toLowerCase()
  const filtered = mentions.filter((m) => !termo || m.content.toLowerCase().includes(termo) || m.mentionedByUsername?.toLowerCase().includes(termo))
  const today = new Date().toISOString().split("T")[0]

  return (
    <div className="hud-tela">
      <Painel>
        <Numeros itens={[
          { rotulo: "Menções", valor: mentions.length },
          { rotulo: "Hoje", valor: mentions.filter((m) => m.timestamp.startsWith(today)).length },
          { rotulo: "Pessoas", valor: topMentioners.length },
          { rotulo: "Servidores", valor: serverMentions.length },
          { rotulo: "Canais", valor: new Set(mentions.map((m) => m.channelId)).size },
        ]} />
      </Painel>

      <Painel titulo="Menções por hora do dia">
        <Grafico dados={hourlyMentions} x="hour" y="mencoes" rotulo="Menções por hora do dia" />
      </Painel>

      {mentions.length > 0 && (
        <div className="hud-colunas">
          <Painel titulo="Quem mais menciona">
            <Ranking itens={topMentioners.slice(0, 8).map((u) => ({ id: u.userId, nome: u.username, valor: u.count, copiar: true }))} />
          </Painel>
          <Painel titulo="Onde é mencionado">
            <Ranking itens={serverMentions.slice(0, 8).map((s) => ({ id: s.name, nome: s.name, url: s.icon, valor: s.count }))} />
          </Painel>
        </div>
      )}

      <Painel>
        <Busca valor={search} onChange={setSearch} placeholder="Buscar por texto ou pessoa" />
        {filtered.length === 0 ? <Vazio icone={AtSign} titulo="Nenhuma menção encontrada" /> : (
          <ul className="hud-mensagens">{filtered.map((m) => <Mensagem key={m.id} m={m} autor />)}</ul>
        )}
      </Painel>
    </div>
  )
}
