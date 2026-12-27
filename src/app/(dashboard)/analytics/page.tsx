import { useEffect, useState } from "react"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { api } from "@/lib/api-client"
import { Activity, BarChart3, ChevronDown, Hash, Loader2, MessageSquare, Package, Phone, Server, Shield, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Painel, Numeros, Vazio, Abas } from "@/components/hud/kit"
import { tempo, hora, dia, Foto, Grafico, Ranking } from "@/components/hud/monitor"
import { formatarDuracao, nomeFerramenta } from "@/lib/hud-store"

interface CleanupRecord {
  id: string
  username: string
  userId: string
  avatarUrl: string | null
  messagesDeleted: number
  messagesScanned: number
  duration: number
  date: string
  source?: string
  accountId?: string
  accountUsername?: string
  accountAvatar?: string | null
}

interface ToolActionRecord {
  id: string
  type: string
  date: string
  duration: number
  details: Record<string, number | string>
  accountId?: string
  accountUsername?: string
  accountAvatar?: string | null
}

interface AccountSummary {
  id: string
  username: string
  avatar: string | null
  cleanups: number
  actions: number
  messagesDeleted: number
}

interface AnalyticsData {
  totalMessagesDeleted: number
  totalUsersCleanedUnique: number
  totalCleanups: number
  totalTimeSpent: number
  cleanups: CleanupRecord[]
  toolActions: ToolActionRecord[]
  accounts: AccountSummary[]
  scope: string
}

interface AccountOption {
  id: string
  username: string
  avatarUrl: string | null
  connected: boolean
  cleanups: number
  actions: number
}

interface MonitoringAggregate {
  totalCallSessions: number
  totalCallTime: number
  totalMessages: number
  totalDeleted: number
  totalMentions: number
  totalMedia: number
  uniqueParticipants: number
  totalServers: number
  dailyCalls: Array<{ date: string; totalTime: number; count: number }>
  topChannels: Array<{ channelId: string; channelName: string; guildName: string; messageCount: number; callTime: number }>
  topParticipants: Array<{ userId: string; username: string; avatar: string | null; avatarUrl?: string; callTime: number; messageCount: number }>
}

const CALL_ACTION_LABELS: Record<string, string> = {
  'farm-hours': 'Farm Horas',
  'elevator': 'Elevador',
  'leash': 'Coleira',
  'protect': 'Proteger',
  'disconnect-all': 'Desconectar Todos',
  'move-members': 'Mover Membros',
  'mute-all': 'Mutar Todos',
  'unmute-all': 'Desmutar Todos',
  'deafen-all': 'Ensurdecer Todos',
  'undeafen-all': 'Desensurdecer Todos',
}

function toolDetailsSummary(action: ToolActionRecord): string {
  const d = action.details
  switch (action.type) {
    case 'backup':
      return `${d.messagesBackedUp ?? 0} msgs, ${d.attachmentsDownloaded ?? 0} anexos`
    case 'clonar-servidor':
      return `${d.sourceGuild} → ${d.targetGuild} (${d.errors ?? 0} erros)`
    case 'fechar-dms':
      return `${d.dmsClosed ?? 0}/${d.totalDms ?? 0} DMs`
    case 'remover-amigos':
      return `${d.friendsRemoved ?? 0}/${d.totalFriends ?? 0} amigos`
    case 'remover-servidores':
      return `${d.serversLeft ?? 0}/${d.totalServers ?? 0} servidores`
    case 'scraper-icons':
      return `${d.imagesSent ?? 0}/${d.imagesCollected ?? 0} imagens${Number(d.errors) > 0 ? ` (${d.errors} erros)` : ''}`
    case 'call-utils': {
      const a = CALL_ACTION_LABELS[String(d.action)] || String(d.action || '').replace(/-/g, ' ')
      const val = d.membersAffected ?? d.movements ?? d.pulls ?? d.protections ?? ''
      return val ? `${a}: ${val}` : a
    }
    case 'prefix-commands': {
      const a = String(d.action || '')
      if (a === 'cl') return `${d.messagesDeleted ?? 0} msgs deletadas em ${d.channel ?? '?'}`
      return a
    }
    default:
      return Object.entries(d).map(([k, v]) => `${k}: ${v}`).join(', ')
  }
}

function AccountSelector({ accounts, selected, onSelect, busy }: {
  accounts: AccountOption[]
  selected: string
  onSelect: (id: string) => void
  busy: boolean
}) {
  const [open, setOpen] = useState(false)
  const current = accounts.find((a) => a.id === selected)
  const escolher = (id: string) => { onSelect(id); setOpen(false) }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" aria-label="Escolher conta">
          {current ? <Foto nome={current.username} url={current.avatarUrl} tam={22} /> : <Users size={16} />}
          {current?.username ?? "Todas as contas"}
          {busy ? <Loader2 size={15} className="animate-spin" /> : <ChevronDown size={15} />}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-2">
        <div className="hud-lista hud-rola">
          <button type="button" aria-pressed={selected === "all"} onClick={() => escolher("all")}>
            <Users size={18} className="mx-2 flex-none" />
            <span className="hud-lista-texto"><strong>Todas as contas</strong></span>
          </button>
          {accounts.map((a) => (
            <button key={a.id} type="button" aria-pressed={selected === a.id} onClick={() => escolher(a.id)}>
              <Foto nome={a.username} url={a.avatarUrl} tam={34} online={a.connected || undefined} />
              <span className="hud-lista-texto"><strong>{a.username}</strong><small>{a.cleanups} limpezas, {a.actions} ações</small></span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}

const plural = (n: number, um: string, varios: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`
const quando = (iso: string) => `${dia(iso)} ${hora(iso)}`

function Historico({ acoes, titulo, vazio }: { acoes: ToolActionRecord[]; titulo: string; vazio: string }) {
  const recentes = [...acoes].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20)
  return (
    <Painel titulo={titulo} descricao={acoes.length > 20 ? `As 20 últimas de ${acoes.length}` : undefined}>
      {recentes.length === 0 ? <Vazio icone={Activity} titulo={vazio} /> : (
        <ul className="hud-lista hud-rola">
          {recentes.map((a) => (
            <li key={a.id}>
              <div className="hud-lista-texto"><strong>{nomeFerramenta(a.type)}</strong><small>{toolDetailsSummary(a)}</small></div>
              <small className="flex-none text-xs text-muted-foreground">{quando(a.date)}</small>
              <span className="hud-lista-valor">{formatarDuracao(a.duration)}</span>
            </li>
          ))}
        </ul>
      )}
    </Painel>
  )
}

const ABAS = [
  { id: "geral", titulo: "Geral", icone: BarChart3 },
  { id: "limpezas", titulo: "Limpezas", icone: MessageSquare },
  { id: "calls", titulo: "Calls", icone: Phone },
  { id: "servidores", titulo: "Servidores", icone: Server },
  { id: "conta", titulo: "Conta", icone: Shield },
] as const

export default function PaginaAnalytics() {
  const [data, setData] = useState<AnalyticsData | null>(null)
  const [monitoring, setMonitoring] = useState<MonitoringAggregate | null>(null)
  const [tokenAccounts, setTokenAccounts] = useState<AccountOption[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [refetching, setRefetching] = useState(false)
  const [aba, setAba] = useState<(typeof ABAS)[number]["id"]>("geral")

  useEffect(() => {
    let cancelled = false
    async function init() {
      let connectedId: string | null = null
      let tokenList: Array<{ id: string; label?: string; user?: { id: string; username?: string }; avatarUrl?: string }> = []
      try {
        const [tokensRes, activeRes] = await Promise.all([api.getTokens(), api.getActiveToken()])
        tokenList = (tokensRes.data as typeof tokenList) || []
        const active = activeRes.data
        if (active?.connected && active.tokenId) {
          connectedId = tokenList.find((t) => t.id === active.tokenId)?.user?.id || null
        }
      } catch { /* ignora */ }
      if (cancelled) return

      setTokenAccounts(
        tokenList
          .filter((t) => t.user?.id)
          .map((t) => ({
            id: t.user!.id,
            username: t.user!.username || t.label || "Conta",
            avatarUrl: t.avatarUrl || null,
            connected: t.user!.id === connectedId,
            cleanups: 0,
            actions: 0,
          })),
      )
      setSelected(connectedId || "all")

      api.getMonitoringAggregate()
        .then((res) => { if (!cancelled) setMonitoring(res.data as MonitoringAggregate) })
        .catch(() => {})
    }
    init()
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (selected === null) return
    let cancelled = false
    setRefetching(true)
    api.getAnalytics(selected)
      .then((res) => { if (!cancelled) setData(res.data as AnalyticsData) })
      .catch(() => {})
      .finally(() => { if (!cancelled) { setLoading(false); setRefetching(false) } })
    return () => { cancelled = true }
  }, [selected])

  const accountMap = new Map<string, AccountOption>()
  for (const o of tokenAccounts) accountMap.set(o.id, { ...o })
  for (const a of data?.accounts || []) {
    const ex = accountMap.get(a.id)
    if (ex) { ex.cleanups = a.cleanups; ex.actions = a.actions; if (!ex.avatarUrl) ex.avatarUrl = a.avatar }
    else accountMap.set(a.id, { id: a.id, username: a.username, avatarUrl: a.avatar, connected: false, cleanups: a.cleanups, actions: a.actions })
  }
  const accountList = [...accountMap.values()].sort((x, y) => (y.cleanups + y.actions) - (x.cleanups + x.actions))

  if (loading) return <Vazio icone={BarChart3} titulo="Carregando" />
  if (!data) return <Painel><Vazio icone={BarChart3} titulo="Não deu para carregar os números">Volte aqui em instantes.</Vazio></Painel>

  const toolActions = data.toolActions || []
  const totalToolTime = toolActions.reduce((sum, a) => sum + a.duration, 0)
  const totalAllTime = data.totalTimeSpent + totalToolTime
  const totalActions = data.totalCleanups + toolActions.length

  const callActions = toolActions.filter(a => a.type === 'call-utils')
  const prefixCallActions = toolActions.filter(a => a.type === 'prefix-commands' && ['farm', 'coleira', 'elevador', 'proteger'].includes(String(a.details.action || '')))
  const allCallActions = [...callActions, ...prefixCallActions].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())

  const serverActions = toolActions.filter(a => ['clonar-servidor', 'remover-servidores', 'scraper-icons'].includes(a.type))
  const accountActions = toolActions.filter(a => ['fechar-dms', 'remover-amigos', 'backup'].includes(a.type))

  const prefixOtherActions = toolActions.filter(a => a.type === 'prefix-commands' && !['farm', 'coleira', 'elevador', 'proteger'].includes(String(a.details.action || '')))

  const toolCounts = new Map<string, { count: number; totalDuration: number }>()
  for (const a of toolActions) {
    const existing = toolCounts.get(a.type)
    if (existing) { existing.count++; existing.totalDuration += a.duration }
    else toolCounts.set(a.type, { count: 1, totalDuration: a.duration })
  }

  const farmActions = [...callActions.filter(a => String(a.details.action) === 'farm-hours'), ...prefixCallActions.filter(a => String(a.details.action) === 'farm')]
  const totalFarmTime = farmActions.reduce((sum, a) => sum + a.duration, 0)
  const elevatorCount = callActions.filter(a => String(a.details.action) === 'elevator').length + prefixCallActions.filter(a => String(a.details.action) === 'elevador').length
  const leashCount = callActions.filter(a => String(a.details.action) === 'leash').length + prefixCallActions.filter(a => String(a.details.action) === 'coleira').length
  const protectCount = callActions.filter(a => String(a.details.action) === 'protect').length + prefixCallActions.filter(a => String(a.details.action) === 'proteger').length

  const clonarCount = serverActions.filter(a => a.type === 'clonar-servidor').length
  const serversLeft = serverActions.filter(a => a.type === 'remover-servidores').reduce((s, a) => s + Number(a.details.serversLeft || 0), 0)
  const iconsScraped = serverActions.filter(a => a.type === 'scraper-icons').reduce((s, a) => s + Number(a.details.imagesSent || a.details.imagesCollected || 0), 0)

  const dmsClosed = accountActions.filter(a => a.type === 'fechar-dms').reduce((s, a) => s + Number(a.details.dmsClosed || 0), 0)
  const friendsRemoved = accountActions.filter(a => a.type === 'remover-amigos').reduce((s, a) => s + Number(a.details.friendsRemoved || 0), 0)
  const backupCount = accountActions.filter(a => a.type === 'backup').length
  const backupMsgs = accountActions.filter(a => a.type === 'backup').reduce((s, a) => s + Number(a.details.messagesBackedUp || 0), 0)

  const now = new Date()
  const days14 = Array.from({ length: 14 }, (_, idx) => {
    const d = new Date(now)
    d.setDate(d.getDate() - (13 - idx))
    const dateStr = d.toISOString().slice(0, 10)
    const dayCleanups = data.cleanups.filter(c => c.date.slice(0, 10) === dateStr)
    const dayActions = toolActions.filter(a => a.date.slice(0, 10) === dateStr)
    return {
      label: d.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", ""),
      fullLabel: d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
      count: dayCleanups.reduce((sum, c) => sum + c.messagesDeleted, 0),
      cleanups: dayCleanups.length,
      actions: dayActions.length,
    }
  })

  const deUsuarios = data.cleanups.filter((c) => c.source !== "package")
  const lidas = deUsuarios.reduce((t, c) => t + c.messagesScanned, 0)
  const apagadas = deUsuarios.reduce((t, c) => t + c.messagesDeleted, 0)
  const limpos = new Map<string, { nome: string; url: string | null; total: number; vezes: number }>()
  for (const c of deUsuarios) {
    const u = limpos.get(c.userId) ?? { nome: c.username, url: c.avatarUrl, total: 0, vezes: 0 }
    u.total += c.messagesDeleted
    u.vezes++
    u.url = c.avatarUrl || u.url
    limpos.set(c.userId, u)
  }
  const maisLimpos = [...limpos].map(([id, u]) => ({ id, nome: u.nome, url: u.url, valor: u.total, detalhe: plural(u.vezes, "limpeza", "limpezas") })).sort((a, b) => b.valor - a.valor).slice(0, 10)
  const limpezas = [...data.cleanups].reverse().slice(0, 20)
  const graficoLimpezas = (
    <Painel titulo="Mensagens apagadas" descricao="Últimos 14 dias">
      <Grafico dados={days14} x="fullLabel" y="count" rotulo="Mensagens apagadas por dia" />
    </Painel>
  )

  return (
    <div className="hud-tela" aria-busy={refetching}>
      <div className="hud-faixa hud-faixa-abas">
        <Abas rotulo="Seção" valor={aba} onChange={setAba} opcoes={ABAS} />
        <AccountSelector accounts={accountList} selected={selected ?? "all"} onSelect={setSelected} busy={refetching} />
      </div>

      {aba === "geral" && <>
        <Painel>
          <Numeros itens={[
            { rotulo: "Ações", valor: totalActions },
            { rotulo: "Mensagens apagadas", valor: data.totalMessagesDeleted },
            { rotulo: "Tempo trabalhando", valor: formatarDuracao(totalAllTime) },
            { rotulo: "Ferramentas usadas", valor: toolCounts.size },
          ]} />
        </Painel>
        {graficoLimpezas}
        <div className="hud-colunas">
          <Painel titulo="Ferramentas mais usadas">
            <Ranking vazio="Nenhuma ferramenta usada ainda" itens={[...toolCounts].map(([id, d]) => ({ id, nome: nomeFerramenta(id), valor: d.count, texto: `${d.count}x`, detalhe: formatarDuracao(d.totalDuration) })).sort((a, b) => b.valor - a.valor)} />
          </Painel>
          <Historico acoes={toolActions} titulo="Últimas ações" vazio="Nenhuma ação registrada" />
        </div>
      </>}

      {aba === "limpezas" && <>
        <Painel>
          <Numeros itens={[
            { rotulo: "Apagadas", valor: data.totalMessagesDeleted },
            { rotulo: "Limpezas", valor: data.totalCleanups },
            { rotulo: "Pessoas", valor: data.totalUsersCleanedUnique },
            { rotulo: "Velocidade média", valor: data.totalTimeSpent > 0 ? (data.totalMessagesDeleted / data.totalTimeSpent).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : 0, sufixo: "/s" },
            { rotulo: "Duração média", valor: formatarDuracao(data.totalCleanups > 0 ? Math.round(data.totalTimeSpent / data.totalCleanups) : 0) },
            { rotulo: "Suas entre as lidas", valor: lidas > 0 ? Math.round((apagadas / lidas) * 100) : 0, sufixo: "%" },
          ]} />
        </Painel>
        {graficoLimpezas}
        <div className="hud-colunas">
          <Painel titulo="Conversas mais limpas"><Ranking itens={maisLimpos} vazio="Nenhuma limpeza ainda" /></Painel>
          <Painel titulo="Últimas limpezas" descricao={data.cleanups.length > 20 ? `As 20 últimas de ${data.cleanups.length}` : undefined}>
            {limpezas.length === 0 ? <Vazio icone={MessageSquare} titulo="Nenhuma limpeza registrada" /> : (
              <ul className="hud-lista hud-rola">
                {limpezas.map((c) => (
                  <li key={c.id}>
                    {c.source === "package" ? <Package size={18} className="mx-2 flex-none text-muted-foreground" /> : <Foto nome={c.username} url={c.avatarUrl} tam={34} />}
                    <div className="hud-lista-texto"><strong>{c.username}</strong><small>{quando(c.date)}, em {formatarDuracao(c.duration)}</small></div>
                    <span className="hud-lista-valor">{c.messagesDeleted.toLocaleString("pt-BR")}</span>
                  </li>
                ))}
              </ul>
            )}
          </Painel>
        </div>
      </>}

      {aba === "calls" && <>
        <Painel>
          <Numeros itens={[
            { rotulo: "Tempo de farm", valor: formatarDuracao(totalFarmTime) },
            { rotulo: "Sessões de farm", valor: farmActions.length },
            { rotulo: "Elevador", valor: elevatorCount, sufixo: "x" },
            { rotulo: "Coleira", valor: leashCount, sufixo: "x" },
            { rotulo: "Proteger", valor: protectCount, sufixo: "x" },
          ]} />
        </Painel>
        {monitoring && monitoring.totalCallSessions > 0 && <>
          <Painel titulo="Calls monitoradas" descricao="Soma de todas as pessoas acompanhadas">
            <Numeros itens={[
              { rotulo: "Calls", valor: monitoring.totalCallSessions },
              { rotulo: "Tempo total", valor: tempo(monitoring.totalCallTime) },
              { rotulo: "Participantes", valor: monitoring.uniqueParticipants },
              { rotulo: "Servidores", valor: monitoring.totalServers },
            ]} />
            <div className="mt-5">
              <Grafico dados={monitoring.dailyCalls.map((d) => ({ dia: d.date.slice(5).split("-").reverse().join("/"), calls: d.count }))} x="dia" y="calls" rotulo="Calls monitoradas por dia" />
            </div>
          </Painel>
          <div className="hud-colunas">
            <Painel titulo="Quem mais aparece"><Ranking itens={monitoring.topParticipants.map((p) => ({ id: p.userId, nome: p.username, url: p.avatarUrl ?? null, valor: p.callTime, texto: tempo(p.callTime) }))} /></Painel>
            <Painel titulo="Canais mais usados"><Ranking itens={monitoring.topChannels.map((c) => ({ id: c.channelId, nome: c.channelName, icone: Hash, detalhe: c.guildName, valor: c.callTime, texto: tempo(c.callTime) }))} /></Painel>
          </div>
        </>}
        <Historico acoes={allCallActions} titulo="Ações em call" vazio="Nenhuma ação de call registrada" />
      </>}

      {aba === "servidores" && <>
        <Painel>
          <Numeros itens={[
            { rotulo: "Servidores clonados", valor: clonarCount },
            { rotulo: "Servidores deixados", valor: serversLeft },
            { rotulo: "Ícones coletados", valor: iconsScraped },
          ]} />
        </Painel>
        <Historico acoes={serverActions} titulo="Ações em servidores" vazio="Nenhuma ação de servidor registrada" />
      </>}

      {aba === "conta" && <>
        <Painel>
          <Numeros itens={[
            { rotulo: "DMs fechadas", valor: dmsClosed },
            { rotulo: "Amigos removidos", valor: friendsRemoved },
            { rotulo: "Backups", valor: backupCount },
            { rotulo: "Mensagens salvas", valor: backupMsgs },
            { rotulo: "Comandos no chat", valor: prefixOtherActions.length },
          ]} />
        </Painel>
        <Historico acoes={[...accountActions, ...prefixOtherActions]} titulo="Ações na conta" vazio="Nenhuma ação de conta registrada" />
      </>}
    </div>
  )
}
