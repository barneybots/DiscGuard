import { useState, useEffect, useCallback } from "react"
import { useNavigate } from "react-router-dom"
import { Button } from "@/components/ui/button"
import { useWSEvent } from "@/hooks/use-websocket"
import { api } from "@/lib/api-client"
import { Eye, History, Settings, Signal } from "lucide-react"
import { Link } from "react-router-dom"
import { Painel, Numeros, Vazio } from "@/components/hud/kit"
import { tempo, hora, dia,  duracaoSessao, Foto, Rostos, Local, LinhaEvento } from "@/components/hud/monitor"
import type { MonitoredUser, VoiceEvent, CallSession } from "@/types/monitoring"

export default function PaginaMonitoramento() {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [users, setUsers] = useState<MonitoredUser[]>([])
  const [activeSessions, setActiveSessions] = useState<CallSession[]>([])
  const [liveEvents, setLiveEvents] = useState<VoiceEvent[]>([])
  const [selectedUser, setSelectedUser] = useState<string | null>(null)
  const [userSessions, setUserSessions] = useState<CallSession[]>([])
  const [loadingSessions, setLoadingSessions] = useState(false)
  const [connectedTokens, setConnectedTokens] = useState(0)
  const [totalTokens, setTotalTokens] = useState(0)

  const fetchData = useCallback(async () => {
    try {
      const res = await api.getMonitoringStatus()
      const data = res.data as any
      setUsers(data.users || [])
      setActiveSessions(data.activeSessions || [])
      setConnectedTokens(data.connectedTokens || 0)
      setTotalTokens(data.totalTokens || 0)
    } catch {
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchData() }, [fetchData])

  useWSEvent<VoiceEvent>("monitoring:voice_event", (event) => {
    setLiveEvents(prev => [event, ...prev].slice(0, 200))

    setUsers(prev => prev.map(u => {
      if (u.userId !== event.userId) return u
      if (event.type === "join" || event.type === "move") {
        return {
          ...u,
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
        return { ...u, isOnline: false, currentVoiceChannel: null }
      }
      return u
    }))
  })

  useWSEvent<CallSession>("monitoring:session_start", (session) => {
    setActiveSessions(prev => [...prev, session])
  })

  useWSEvent<CallSession>("monitoring:session_end", (session) => {
    setActiveSessions(prev => prev.filter(s => s.id !== session.id))
    if (selectedUser === session.userId) {
      loadUserSessions(session.userId)
    }
  })

  const loadUserSessions = async (userId: string) => {
    setLoadingSessions(true)
    try {
      const res = await api.getUserSessions(userId, 20)
      setUserSessions((res.data || []) as CallSession[])
    } catch {
      setUserSessions([])
    } finally {
      setLoadingSessions(false)
    }
  }

  const handleSelectUser = (userId: string) => {
    if (selectedUser === userId) {
      setSelectedUser(null)
      setUserSessions([])
    } else {
      setSelectedUser(userId)
      loadUserSessions(userId)
    }
  }

  const [, forceUpdate] = useState(0)
  useEffect(() => {
    const int = setInterval(() => forceUpdate(v => v + 1), 1000)
    return () => clearInterval(int)
  }, [])

  if (loading) return <Vazio icone={Eye} titulo="Carregando" />

  const configurar = <Button asChild><Link to="/monitoramento/config"><Settings size={16} />Configurar</Link></Button>

  if (users.length === 0) {
    return (
      <Painel>
        <Vazio icone={Eye} titulo="Ninguém monitorado ainda" acao={configurar}>Adicione uma conta de monitoramento e os IDs de quem você quer acompanhar.</Vazio>
      </Painel>
    )
  }

  const user = users.find((u) => u.userId === selectedUser)
  const eventos = user ? liveEvents.filter((e) => e.userId === user.userId) : liveEvents
  const sessaoAtual = user && activeSessions.find((s) => s.userId === user.userId && s.active)

  return (
    <div className="hud-tela">
      <Painel>
        <div className="hud-faixa">
          <Numeros itens={[
            { rotulo: "Contas conectadas", valor: connectedTokens, sufixo: `/${totalTokens}`, tom: connectedTokens ? "success" : "warn" },
            { rotulo: "Monitorados", valor: users.length },
            { rotulo: "Online", valor: users.filter((u) => u.isOnline).length },
            { rotulo: "Em call agora", valor: activeSessions.length, tom: activeSessions.length ? "success" : undefined },
          ]} />
          {configurar}
        </div>
      </Painel>

      <div className="hud-lado">
        <Painel titulo="Pessoas">
          <div className="hud-lista">
            {users.map((u) => {
              const call = activeSessions.find((s) => s.userId === u.userId && s.active)
              return (
                <button key={u.id} type="button" aria-pressed={u.userId === selectedUser} onClick={() => handleSelectUser(u.userId)}>
                  <Foto nome={u.globalName || u.username} url={u.avatarUrl} online={u.isOnline} />
                  <span className="hud-lista-texto">
                    <strong>{u.globalName || u.username}</strong>
                    {call ? <small data-tom="success">{call.channelName}, {tempo(duracaoSessao(call))}</small> : <small>{u.lastSeen ? `Visto às ${hora(u.lastSeen)}` : "Sem atividade ainda"}</small>}
                  </span>
                </button>
              )
            })}
          </div>
        </Painel>

        <div className="hud-tela">
          {user && (
            <Painel>
              <div className="hud-pessoa">
                <Foto nome={user.globalName || user.username} url={user.avatarUrl} tam={56} online={user.isOnline} />
                <div className="hud-lista-texto">
                  <strong>{user.globalName || user.username}</strong>
                  {sessaoAtual ? <Local canal={sessaoAtual.channelName} servidor={sessaoAtual.guildName} icone={sessaoAtual.guildIcon} /> : <small>Fora de call</small>}
                </div>
                <Button variant="outline" onClick={() => navigate(`/monitoramento/u/${user.userId}`)}>Ver tudo</Button>
              </div>
            </Painel>
          )}

          <Painel titulo={user ? "Eventos desta sessão" : "Ao vivo"} descricao={eventos.length ? `${eventos.length} ${eventos.length === 1 ? "evento" : "eventos"} desde que você abriu a tela` : undefined}>
            {eventos.length === 0 ? (
              <Vazio icone={Signal} titulo="Aguardando eventos">Entradas, saídas e mudanças de voz aparecem aqui na hora.</Vazio>
            ) : (
              <ul className="hud-rola">{eventos.map((e) => <LinhaEvento key={e.id} evento={e} />)}</ul>
            )}
          </Painel>

          {user && (
            <Painel titulo="Calls anteriores">
              {loadingSessions ? <Vazio icone={History} titulo="Carregando" /> : userSessions.length === 0 ? <Vazio icone={History} titulo="Nenhuma call registrada" /> : (
                <div className="hud-lista hud-rola">
                  {userSessions.map((s) => (
                    <button key={s.id} type="button" onClick={() => navigate(`/monitoramento/sessao?userId=${s.userId}&sessionId=${s.id}`)}>
                      <Foto nome={s.guildName} url={s.guildIcon} online={s.active || undefined} />
                      <span className="hud-lista-texto"><strong>{s.channelName}</strong><small>{s.guildName}, {dia(s.startedAt)} às {hora(s.startedAt)}</small></span>
                      <Rostos pessoas={s.participants} max={4} />
                      <span className="hud-lista-valor">{tempo(duracaoSessao(s))}</span>
                    </button>
                  ))}
                </div>
              )}
            </Painel>
          )}
        </div>
      </div>
    </div>
  )
}
