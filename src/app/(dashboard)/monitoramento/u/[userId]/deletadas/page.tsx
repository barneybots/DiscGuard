import { useState, useEffect, useCallback, useMemo } from "react"
import { useParams } from "react-router-dom"
import { api } from "@/lib/api-client"
import { useWSEvent } from "@/hooks/use-websocket"
import { Hash, Trash2 } from "lucide-react"
import { Painel, Numeros, Vazio } from "@/components/hud/kit"
import { tempo,  Busca, Grafico, Ranking, Mensagem } from "@/components/hud/monitor"
import type { MonitoredMessage } from "@/types/monitoring"

export default function DeletadasPage() {
  const { userId = "" } = useParams()
  const [loading, setLoading] = useState(true)
  const [messages, setMessages] = useState<MonitoredMessage[]>([])
  const [search, setSearch] = useState("")

  const fetchData = useCallback(async () => {
    try {
      const res = await api.getDeletedMessages(userId, 500)
      setMessages((res.data || []) as MonitoredMessage[])
    } catch {
    } finally {
      setLoading(false)
    }
  }, [userId])

  useEffect(() => { fetchData() }, [fetchData])

  useWSEvent<MonitoredMessage>("monitoring:message_delete", (msg) => {
    if (msg.userId === userId) {
      setMessages(prev => {
        if (prev.some(m => m.id === msg.id && m.deletedAt === msg.deletedAt)) return prev
        return [msg, ...prev].slice(0, 500)
      })
    }
  })

  const withTimeDiffs = useMemo(() =>
    messages.filter(m => m.deletedAt).map(m => ({
      msg: m,
      diff: new Date(m.deletedAt!).getTime() - new Date(m.timestamp).getTime()
    })),
    [messages]
  )

  const avgDeleteTime = useMemo(() =>
    withTimeDiffs.length > 0 ? withTimeDiffs.reduce((a, b) => a + b.diff, 0) / withTimeDiffs.length : 0,
    [withTimeDiffs]
  )

  const fastestDelete = useMemo(() => {
    if (withTimeDiffs.length === 0) return null
    return withTimeDiffs.reduce((min, curr) => curr.diff < min.diff ? curr : min)
  }, [withTimeDiffs])

  const channelBreakdown = useMemo(() => {
    const map = new Map<string, { name: string; count: number; guildName: string }>()
    for (const m of messages) {
      const entry = map.get(m.channelId) || { name: m.channelName, count: 0, guildName: m.guildName }
      entry.count++
      map.set(m.channelId, entry)
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count).slice(0, 8)
  }, [messages])

  const hourlyPattern = useMemo(() => {
    const hours = Array.from({ length: 24 }, (_, i) => ({ hour: `${i}h`, deletadas: 0 }))
    for (const m of messages) {
      if (m.deletedAt) {
        const h = new Date(m.deletedAt).getHours()
        hours[h].deletadas++
      }
    }
    return hours
  }, [messages])

  if (loading) return <Vazio icone={Trash2} titulo="Carregando" />

  const filtered = messages.filter((m) => m.content.toLowerCase().includes(search.toLowerCase()))
  const today = new Date().toISOString().split("T")[0]
  const semana = Date.now() - 7 * 86_400_000

  return (
    <div className="hud-tela">
      <Painel>
        <Numeros itens={[
          { rotulo: "Apagadas", valor: messages.length },
          { rotulo: "Hoje", valor: messages.filter((m) => m.deletedAt?.startsWith(today)).length },
          { rotulo: "Na semana", valor: messages.filter((m) => m.deletedAt && new Date(m.deletedAt).getTime() >= semana).length },
          { rotulo: "Tempo médio até apagar", valor: tempo(avgDeleteTime) },
          { rotulo: "Mais rápida", valor: fastestDelete ? tempo(fastestDelete.diff) : "0s" },
          { rotulo: "Com anexo", valor: messages.filter((m) => m.attachments.length > 0).length },
        ]} />
      </Painel>

      <div className="hud-colunas">
        <Painel titulo="Quando apaga" descricao="Por hora do dia">
          <Grafico dados={hourlyPattern} x="hour" y="deletadas" rotulo="Mensagens apagadas por hora do dia" />
        </Painel>
        {channelBreakdown.length > 0 && (
          <Painel titulo="Onde apaga">
            <Ranking itens={channelBreakdown.map((c, i) => ({ id: String(i), nome: c.name, icone: Hash, detalhe: c.guildName, valor: c.count }))} />
          </Painel>
        )}
      </div>

      <Painel>
        <Busca valor={search} onChange={setSearch} placeholder="Buscar nas apagadas" />
        {filtered.length === 0 ? <Vazio icone={Trash2} titulo="Nenhuma mensagem apagada encontrada" /> : (
          <ul className="hud-mensagens">{filtered.map((m, i) => <Mensagem key={`${m.id}_${m.deletedAt || i}`} m={m} apagada />)}</ul>
        )}
      </Painel>
    </div>
  )
}
