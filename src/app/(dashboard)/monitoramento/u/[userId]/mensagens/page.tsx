import { useState, useEffect, useCallback, useMemo } from "react"
import { useParams } from "react-router-dom"
import { api } from "@/lib/api-client"
import { useWSEvent } from "@/hooks/use-websocket"
import { Hash, MessageSquare } from "lucide-react"
import { Painel, Numeros, Vazio, Abas } from "@/components/hud/kit"
import { Busca, Ranking, Mensagem } from "@/components/hud/monitor"
import type { MonitoredMessage } from "@/types/monitoring"

export default function MensagensPage() {
  const { userId = "" } = useParams()
  const [loading, setLoading] = useState(true)
  const [messages, setMessages] = useState<MonitoredMessage[]>([])
  const [search, setSearch] = useState("")
  const [channelFilter, setChannelFilter] = useState<string | null>(null)

  const fetchData = useCallback(async () => {
    try {
      const res = await api.getUserMessages(userId, undefined, 500)
      setMessages((res.data || []) as MonitoredMessage[])
    } catch {
    } finally {
      setLoading(false)
    }
  }, [userId])

  useEffect(() => { fetchData() }, [fetchData])

  useWSEvent<MonitoredMessage>("monitoring:message", (msg) => {
    if (msg.userId === userId && msg.eventType === "create" && !msg.isMention) {
      setMessages(prev => [msg, ...prev].slice(0, 500))
    }
  })

  const sentMessages = useMemo(() =>
    messages.filter(m => !m.isMention && !m.deleted && m.eventType === "create"),
    [messages]
  )

  const channelStats = useMemo(() => {
    const map = new Map<string, { name: string; count: number; guildName: string; guildIcon: string | null }>()
    for (const m of sentMessages) {
      const entry = map.get(m.channelId) || { name: m.channelName, count: 0, guildName: m.guildName, guildIcon: m.guildIcon }
      entry.count++
      map.set(m.channelId, entry)
    }
    return Array.from(map.entries())
      .map(([id, v]) => ({ channelId: id, ...v }))
      .sort((a, b) => b.count - a.count)
  }, [sentMessages])

  if (loading) return <Vazio icone={MessageSquare} titulo="Carregando" />

  const termo = search.toLowerCase()
  const filtered = messages.filter((m) => (!channelFilter || m.channelId === channelFilter) && (!termo || m.content.toLowerCase().includes(termo) || m.channelName.toLowerCase().includes(termo)))
  const today = new Date().toISOString().split("T")[0]

  return (
    <div className="hud-tela">
      <Painel>
        <Numeros itens={[
          { rotulo: "Mensagens", valor: sentMessages.length },
          { rotulo: "Hoje", valor: sentMessages.filter((m) => m.timestamp.startsWith(today)).length },
          { rotulo: "Canais", valor: channelStats.length },
          { rotulo: "Com anexo", valor: sentMessages.filter((m) => m.attachments.length > 0).length },
          { rotulo: "De voz", valor: sentMessages.filter((m) => m.isVoiceMessage).length },
          { rotulo: "Figurinhas", valor: sentMessages.filter((m) => m.sticker).length },
        ]} />
      </Painel>

      {channelStats.length > 0 && (
        <Painel titulo="Canais mais usados">
          <Ranking itens={channelStats.slice(0, 6).map((c) => ({ id: c.channelId, nome: c.name, icone: Hash, detalhe: c.guildName, valor: c.count }))} />
        </Painel>
      )}

      <Painel>
        <div className="hud-barra-filtros">
          <Busca valor={search} onChange={setSearch} placeholder="Buscar por texto ou canal" />
          {channelStats.length > 1 && (
            <Abas rotulo="Canal" valor={channelFilter ?? ""} onChange={(v) => setChannelFilter(v || null)} opcoes={[{ id: "", titulo: "Todos" }, ...channelStats.slice(0, 4).map((c) => ({ id: c.channelId, titulo: `#${c.name}` }))]} />
          )}
        </div>
        {filtered.length === 0 ? <Vazio icone={MessageSquare} titulo="Nenhuma mensagem encontrada" /> : (
          <ul className="hud-mensagens">{filtered.map((m) => <Mensagem key={m.id} m={m} />)}</ul>
        )}
      </Painel>
    </div>
  )
}
