import { useState, useEffect, useCallback } from "react"
import { Link, useParams, useLocation, Outlet } from "react-router-dom"
import { api } from "@/lib/api-client"
import { useWSEvent } from "@/hooks/use-websocket"
import { ArrowLeft, AtSign, Eye, Home, ImageIcon, MessageSquare, Phone, Trash2, Users } from "lucide-react"
import { Painel, Vazio } from "@/components/hud/kit"
import { Foto, Local, CopiarId } from "@/components/hud/monitor"
import type { MonitoredUser, VoiceEvent } from "@/types/monitoring"

const SECOES = [
  { label: "Resumo", icon: Home, caminho: "" },
  { label: "Calls", icon: Phone, caminho: "/calls" },
  { label: "Mensagens", icon: MessageSquare, caminho: "/mensagens" },
  { label: "Apagadas", icon: Trash2, caminho: "/deletadas" },
  { label: "Menções", icon: AtSign, caminho: "/mencoes" },
  { label: "Mídia", icon: ImageIcon, caminho: "/midia" },
  { label: "Interações", icon: Users, caminho: "/interacoes" },
]

export default function MonitoramentoUserLayout() {
  const params = useParams()
  const { pathname } = useLocation()
  const userId = params.userId as string
  const [user, setUser] = useState<MonitoredUser | null>(null)
  const [loading, setLoading] = useState(true)

  const nav = SECOES.map((s) => ({ ...s, href: `/monitoramento/u/${userId}${s.caminho}` }))

  const fetchUser = useCallback(async () => {
    try {
      const res = await api.getMonitoredUsers()
      const users = (res.data || []) as MonitoredUser[]
      const found = users.find(u => u.userId === userId)
      setUser(found || null)
    } catch {
    } finally {
      setLoading(false)
    }
  }, [userId])

  useEffect(() => { fetchUser() }, [fetchUser])

  useWSEvent<VoiceEvent>("monitoring:voice_event", (event) => {
    if (event.userId !== userId) return
    setUser(prev => {
      if (!prev) return prev
      if (event.type === "join" || event.type === "move") {
        return {
          ...prev,
          isOnline: true,
          currentVoiceChannel: {
            channelId: event.channelId,
            channelName: event.channelName,
            guildId: event.guildId,
            guildName: event.guildName,
            guildIcon: event.guildIcon,
          },
        }
      }
      if (event.type === "leave") {
        return { ...prev, isOnline: false, currentVoiceChannel: null }
      }
      return prev
    })
  })

  if (loading) return <Vazio icone={Eye} titulo="Carregando" />

  return (
    <div className="hud-tela">
      <Painel className="hud-pessoa-topo">
        <div className="hud-pessoa">
          <Link to="/monitoramento" className="hud-icone-botao" aria-label="Voltar ao monitoramento" title="Voltar"><ArrowLeft size={18} /></Link>
          <Foto nome={user?.globalName || user?.username} url={user?.avatarUrl} tam={56} online={user?.isOnline ?? false} />
          <div className="hud-lista-texto">
            <strong>{user?.globalName || user?.username || "Pessoa fora da lista"}</strong>
            {user?.currentVoiceChannel
              ? <Local canal={user.currentVoiceChannel.channelName} servidor={user.currentVoiceChannel.guildName} icone={user.currentVoiceChannel.guildIcon} />
              : <small>{user?.isOnline ? "Online" : "Offline"}, {userId}</small>}
          </div>
          <CopiarId id={userId} />
        </div>
        <nav className="hud-abas" aria-label="Seções da pessoa">
          {nav.map(({ href, label, icon: I }) => <Link key={href} to={href} aria-current={pathname === href ? "page" : undefined}><I size={15} />{label}</Link>)}
        </nav>
      </Painel>
      <Outlet />
    </div>
  )
}
