import { useState, useEffect, useCallback } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useWSEvent } from "@/hooks/use-websocket"
import { api } from "@/lib/api-client"
import { Eye, Key, Loader2, Plus, Trash2, UserPlus, Users, Wifi, WifiOff, X } from "lucide-react"
import { Painel, Aviso, Numeros, Vazio } from "@/components/hud/kit"
import { Foto, Local } from "@/components/hud/monitor"
import type { MonitoringToken, MonitoredUser } from "@/types/monitoring"

export default function PaginaMonitoramentoConfig() {
  const [tokens, setTokens] = useState<MonitoringToken[]>([])
  const [users, setUsers] = useState<MonitoredUser[]>([])
  const [loading, setLoading] = useState(true)
  const [newToken, setNewToken] = useState("")
  const [newUserId, setNewUserId] = useState("")
  const [addingToken, setAddingToken] = useState(false)
  const [addingUser, setAddingUser] = useState(false)
  const [connectingAll, setConnectingAll] = useState(false)
  const [error, setError] = useState("")
  const [tokenErrors, setTokenErrors] = useState<Record<string, string>>({})
  const [connectingTokens, setConnectingTokens] = useState<Set<string>>(new Set())

  const fetchStatus = useCallback(async () => {
    try {
      const res = await api.getMonitoringStatus()
      const data = res.data as any
      setTokens(data.tokens || [])
      setUsers(data.users || [])
    } catch {
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchStatus() }, [fetchStatus])

  useWSEvent<any>("monitoring:token_status", (data) => {
    setTokens(prev => prev.map(t => t.id === data.id ? { ...t, status: data.status, guildCount: data.guildCount ?? t.guildCount } : t))
    setConnectingTokens(prev => { const n = new Set(prev); n.delete(data.id); return n })
  })

  useWSEvent<MonitoredUser>("monitoring:user_added", (user) => {
    setUsers(prev => prev.some(u => u.id === user.id) ? prev : [...prev, user])
  })

  useWSEvent<any>("monitoring:user_removed", (data) => {
    setUsers(prev => prev.filter(u => u.id !== data.id))
  })

  const handleAddToken = async () => {
    if (!newToken.trim()) return
    setAddingToken(true)
    setError("")
    try {
      const res = await api.addMonitoringToken(newToken.trim())
      const data = res.data as MonitoringToken
      setTokens(prev => [...prev, data])
      setNewToken("")
    } catch (err: any) {
      setError(err.message || "Falha ao adicionar token")
    } finally {
      setAddingToken(false)
    }
  }

  const handleRemoveToken = async (id: string) => {
    try {
      await api.removeMonitoringToken(id)
      setTokens(prev => prev.filter(t => t.id !== id))
    } catch {}
  }

  const handleConnectToken = async (id: string) => {
    setConnectingTokens(prev => new Set(prev).add(id))
    setTokenErrors(prev => { const n = { ...prev }; delete n[id]; return n })
    try {
      await api.connectMonitoringToken(id)
    } catch (err: any) {
      setTokenErrors(prev => ({ ...prev, [id]: err.message }))
      setConnectingTokens(prev => { const n = new Set(prev); n.delete(id); return n })
    }
  }

  const handleDisconnectToken = async (id: string) => {
    try {
      await api.disconnectMonitoringToken(id)
    } catch {}
  }

  const handleConnectAll = async () => {
    setConnectingAll(true)
    try {
      await api.connectAllMonitoringTokens()
    } catch {}
    setConnectingAll(false)
  }

  const handleAddUser = async () => {
    if (!newUserId.trim()) return
    setAddingUser(true)
    setError("")
    try {
      await api.addMonitoredUser(newUserId.trim())
      setNewUserId("")
    } catch (err: any) {
      setError(err.message || "Falha ao adicionar usuário")
    } finally {
      setAddingUser(false)
    }
  }

  const handleRemoveUser = async (id: string) => {
    try {
      await api.removeMonitoredUser(id)
      setUsers(prev => prev.filter(u => u.id !== id))
    } catch {}
  }

  const conectadas = tokens.filter((t) => t.status === "connected").length

  if (loading) return <Vazio icone={Eye} titulo="Carregando" />

  return (
    <div className="hud-tela">
      {error && <Aviso tom="erro" acao={<button className="hud-icone-botao" aria-label="Fechar aviso" onClick={() => setError("")}><X size={14} /></button>}>{error}</Aviso>}

      <Painel>
        <Numeros itens={[
          { rotulo: "Contas", valor: tokens.length },
          { rotulo: "Conectadas", valor: conectadas, tom: conectadas ? "success" : undefined },
          { rotulo: "Servidores alcançados", valor: tokens.reduce((acc, t) => acc + (t.guildCount || 0), 0) },
          { rotulo: "Monitorados", valor: users.length },
        ]} />
      </Painel>

      <div className="hud-colunas">
        <Painel icone={Key} titulo="Contas de monitoramento" descricao="Quanto mais servidores a conta tiver, mais ela enxerga"
          acoes={tokens.length > 0 && conectadas < tokens.length && (
            <Button variant="outline" onClick={handleConnectAll} disabled={connectingAll}>
              {connectingAll ? <Loader2 size={15} className="animate-spin" /> : <Wifi size={15} />}Conectar todas
            </Button>
          )}>
          <form className="hud-campo-linha" onSubmit={(e) => { e.preventDefault(); handleAddToken() }}>
            <Input type="password" placeholder="Token da conta" aria-label="Token da conta" value={newToken} onChange={(e) => setNewToken(e.target.value)} className="h-11 border-border bg-secondary/40 font-mono text-sm" />
            <Button type="submit" className="h-11" disabled={addingToken || !newToken.trim()}>{addingToken ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}Adicionar</Button>
          </form>
          <p className="hud-nota mt-2">Use uma conta diferente da que está ativa no painel.</p>
          {tokens.length === 0 ? <Vazio icone={Key} titulo="Nenhuma conta ainda" /> : (
            <ul className="hud-lista mt-4">
              {tokens.map((t) => {
                const ligando = connectingTokens.has(t.id) || t.status === "connecting"
                const estado = tokenErrors[t.id] || (ligando ? "Conectando" : t.status === "connected" ? `Conectada, ${t.guildCount ?? 0} servidores` : t.status === "error" ? "Erro ao conectar" : "Desconectada")
                return (
                  <li key={t.id}>
                    <Foto nome={t.username} url={t.avatarUrl} online={t.status === "connected"} />
                    <div className="hud-lista-texto"><strong>{t.username}</strong><small data-tom={tokenErrors[t.id] || t.status === "error" ? "error" : t.status === "connected" ? "success" : undefined}>{estado}</small></div>
                    {t.status === "connected" ? (
                      <button className="hud-icone-botao" title="Desconectar" aria-label={`Desconectar ${t.username}`} onClick={() => handleDisconnectToken(t.id)}><WifiOff size={15} /></button>
                    ) : (
                      <button className="hud-icone-botao" title="Conectar" aria-label={`Conectar ${t.username}`} disabled={ligando} onClick={() => handleConnectToken(t.id)}>{ligando ? <Loader2 size={15} className="animate-spin" /> : <Wifi size={15} />}</button>
                    )}
                    <button className="hud-icone-botao" title="Remover" aria-label={`Remover ${t.username}`} onClick={() => handleRemoveToken(t.id)}><Trash2 size={15} /></button>
                  </li>
                )
              })}
            </ul>
          )}
        </Painel>

        <Painel icone={Users} titulo="Quem acompanhar" descricao="Os registros ficam salvos neste computador">
          <form className="hud-campo-linha" onSubmit={(e) => { e.preventDefault(); handleAddUser() }}>
            <Input placeholder="ID do usuário" aria-label="ID do usuário" value={newUserId} onChange={(e) => setNewUserId(e.target.value)} className="h-11 border-border bg-secondary/40 font-mono text-sm" />
            <Button type="submit" className="h-11" disabled={addingUser || !newUserId.trim()}>{addingUser ? <Loader2 size={16} className="animate-spin" /> : <UserPlus size={16} />}Monitorar</Button>
          </form>
          {users.length === 0 ? <Vazio icone={Users} titulo="Ninguém na lista">Cole o ID de uma pessoa para começar.</Vazio> : (
            <ul className="hud-lista mt-4">
              {users.map((u) => (
                <li key={u.id}>
                  <Foto nome={u.globalName || u.username} url={u.avatarUrl} online={u.isOnline} />
                  <div className="hud-lista-texto">
                    <strong>{u.globalName || u.username}</strong>
                    {u.currentVoiceChannel ? <Local canal={u.currentVoiceChannel.channelName} servidor={u.currentVoiceChannel.guildName} icone={u.currentVoiceChannel.guildIcon} /> : <small className="font-mono">{u.userId}</small>}
                  </div>
                  <button className="hud-icone-botao" title="Remover" aria-label={`Remover ${u.globalName || u.username}`} onClick={() => handleRemoveUser(u.id)}><Trash2 size={15} /></button>
                </li>
              ))}
            </ul>
          )}
        </Painel>
      </div>
    </div>
  )
}
