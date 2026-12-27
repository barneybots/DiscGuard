import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, User } from 'lucide-react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Ficha, Jornada, nomeNitro, Presenca } from './conta'
import { Contador } from './contador'
import { Disco } from './disco'
import { Emblema } from './emblema'
import { useTokens } from '@/hooks/use-tokens'
import { api } from '@/lib/api-client'
import { formatarDuracao, nomeConta, nomeFerramenta, porcentagem, useHud, type HudTom } from '@/lib/hud-store'
import { NIVEIS_BOOST, NIVEIS_NITRO } from '@/lib/niveis'
import type { ServerStatus } from '@/types/api'

interface Analytics {
  totalMessagesDeleted: number
  totalCleanups: number
  totalTimeSpent: number
  cleanups: Array<{ id: string; username: string; messagesDeleted: number; duration: number; date: string }>
  toolActions?: Array<{ id: string; type: string; date: string; duration: number }>
}

interface LinhaFeed {
  id: string
  tom: HudTom
  titulo: string
  detalhe?: string
  hora: number
}

function haQuanto(ms: number) {
  const min = Math.floor((Date.now() - ms) / 60_000)
  if (min < 1) return 'agora'
  if (min < 60) return `${min}min`
  const h = Math.floor(min / 60)
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`
}

/** Núcleo: a conta no centro; os anéis mostram o progresso e a cor mostra o estado. */
function Nucleo() {
  const { fase, tarefas, resultado, pulso } = useHud()
  const { activeToken: conta } = useTokens()
  const tarefa = tarefas.find((t) => !t.pausada) ?? tarefas[0]
  const pct = tarefa ? porcentagem(tarefa) : null
  const preenchido = fase === 'success' ? 100 : pct ?? 0
  const usuario = conta?.user?.username
  const nome = conta && nomeConta(conta)
  const { id, banner, accent_color: cor } = conta?.user ?? {}
  const fundo = banner
    ? `url(https://cdn.discordapp.com/banners/${id}/${banner}.${banner.startsWith('a_') ? 'gif' : 'png'}?size=600)`
    : cor ? `linear-gradient(#${cor.toString(16).padStart(6, '0')}, transparent)` : null

  const [titulo, detalhe] = resultado
    ? [resultado.titulo, resultado.detalhe]
    : tarefa
      ? [tarefa.pausada ? 'Pausada' : pct === null ? 'Em andamento' : `${pct}%`, nomeFerramenta(tarefa.tool)]
      : fase === 'offline'
        ? ['Painel offline', 'Tentando reconectar']
        : [nome ?? 'Nenhuma conta', !conta ? 'Escolha uma conta no menu ao lado' : usuario && nome !== usuario ? `@${usuario}` : 'Pronto para uso']

  return (
    <section className="hud-nucleo" data-fase={fase} data-indefinido={(tarefa && pct === null) || undefined} aria-label="Estado atual">
      {fundo && <div className="hud-nucleo-capa" style={{ backgroundImage: fundo }} aria-hidden="true" />}
      <Disco preenchido={preenchido} pulso={pulso}>
          {conta ? (
            <Avatar className="h-full w-full" style={{ viewTransitionName: 'conta-ativa' }}>
              <AvatarImage src={conta.avatarUrl} alt="" />
              <AvatarFallback className="text-3xl">{conta.label.charAt(0).toUpperCase()}</AvatarFallback>
            </Avatar>
          ) : <User size={44} />}
      </Disco>
      <div key={resultado ? 'r' : tarefa ? tarefa.id : fase} className="hud-nucleo-texto" role="status">
        <strong>{titulo}</strong>
        <span title={detalhe}>{detalhe}</span>
      </div>
      <div className="hud-nucleo-emblemas">
        {(conta?.profileData?.badges ?? conta?.badges ?? []).map((b) => <Emblema key={b.name} url={b.url} nome={b.tooltip} />)}
      </div>
    </section>
  )
}

const DIAS = 14

/** Quantas ações foram feitas em cada um dos últimos dias. */
function Ritmo({ datas }: { datas: string[] }) {
  const hoje = new Date().setHours(0, 0, 0, 0)
  const dias = Array.from({ length: DIAS }, (_, i) => {
    const d = new Date(hoje)
    d.setDate(d.getDate() - (DIAS - 1 - i))
    return { dia: d, total: 0 }
  })
  for (const data of datas) {
    const inicio = new Date(data).setHours(0, 0, 0, 0)
    const dia = dias.find((d) => d.dia.getTime() === inicio)
    if (dia) dia.total++
  }
  const maior = Math.max(1, ...dias.map((d) => d.total))
  return (
    <figure className="hud-ritmo">
      <figcaption>Ações nos últimos {DIAS} dias</figcaption>
      <div>
        {dias.map(({ dia, total }, i) => (
          <i key={i} data-vazio={total === 0 || undefined} style={{ height: `${total ? 12 + (total / maior) * 88 : 6}%`, animationDelay: `${300 + i * 30}ms` }}
            title={`${dia.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}: ${total} ${total === 1 ? 'ação' : 'ações'}`} />
        ))}
      </div>
    </figure>
  )
}

export function VisaoHud() {
  const { eventos, concluidas, conectado, tarefas } = useHud()
  const { activeToken: conta } = useTokens()
  const [analytics, setAnalytics] = useState<Analytics | null>(null)
  const [status, setStatus] = useState<ServerStatus | null>(null)

  useEffect(() => {
    api.getAnalytics().then((r) => setAnalytics(r.data as Analytics)).catch(() => {})
  }, [concluidas])

  useEffect(() => {
    if (!conectado) return
    const buscar = () => { api.getStatus().then((r) => setStatus(r.data as ServerStatus)).catch(() => {}) }
    buscar()
    const t = setInterval(buscar, 15_000)
    return () => clearInterval(t)
  }, [conectado])

  const acoes = analytics?.toolActions ?? []
  const tempo = Math.round((analytics?.totalTimeSpent ?? 0) + acoes.reduce((s, a) => s + a.duration, 0))

  const feed = useMemo<LinhaFeed[]>(() => {
    const historico: LinhaFeed[] = [
      ...(analytics?.cleanups ?? []).map((c) => ({
        id: `c${c.id}`, tom: 'info' as const, titulo: `Limpeza em ${c.username}`,
        detalhe: `${c.messagesDeleted.toLocaleString('pt-BR')} mensagens em ${formatarDuracao(c.duration)}`, hora: new Date(c.date).getTime(),
      })),
      ...(analytics?.toolActions ?? []).map((a) => ({
        id: `a${a.id}`, tom: 'info' as const, titulo: nomeFerramenta(a.type),
        detalhe: a.duration > 0 ? formatarDuracao(a.duration) : undefined, hora: new Date(a.date).getTime(),
      })),
    ].sort((a, b) => b.hora - a.hora)
    return [...eventos.map((e) => ({ ...e, id: `e${e.id}` })), ...historico].slice(0, 30)
  }, [eventos, analytics])

  const nitro = conta?.profileData?.premiumSince
  const boost = conta?.profileData?.premiumGuildSince

  return (
    <div className="hud-visao">
      <div className="hud-visao-topo">
        <section className="hud-painel hud-numeros" aria-label="Totais">
          <dl>
            <div><dt>Mensagens apagadas</dt><dd><Contador valor={analytics?.totalMessagesDeleted ?? 0} /></dd></div>
            <div><dt>Ações feitas</dt><dd><Contador valor={(analytics?.totalCleanups ?? 0) + acoes.length} /></dd></div>
            <div><dt>Tempo economizado</dt><dd><Contador valor={tempo} formatar={formatarDuracao} /></dd></div>
          </dl>
          <Ritmo datas={[...(analytics?.cleanups ?? []), ...acoes].map((a) => a.date)} />
          {status && <p className="hud-rodape-painel">v{status.version}<span>ligado há {formatarDuracao(Math.floor(status.uptime / 1000))}</span></p>}
        </section>

        <Nucleo />

        <section className="hud-painel hud-feed" aria-label="Atividade">
          <header><h2>Atividade</h2><Link to="/analytics">Ver tudo <ArrowUpRight size={12} /></Link></header>
          {feed.length === 0 ? (
            <p className="hud-vazio">O que você rodar aparece aqui na hora.</p>
          ) : (
            <ol>
              {feed.map((l) => (
                <li key={l.id} data-tom={l.tom}>
                  <i aria-hidden="true" />
                  <div><span title={l.titulo}>{l.titulo}</span>{l.detalhe && <small title={l.detalhe}>{l.detalhe}</small>}</div>
                  <time>{haQuanto(l.hora)}</time>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      {tarefas.length > 1 && (
        <section className="hud-painel hud-fila" aria-label="Tarefas em andamento">
          {tarefas.map((t) => {
            const pct = porcentagem(t)
            return (
              <div key={t.id} className="hud-assinatura">
                <div><span>{nomeFerramenta(t.tool)}</span><small>{t.pausada ? 'Pausada' : pct === null ? 'Em andamento' : `${pct}%`}</small></div>
                <div className="hud-barra" data-indefinido={pct === null || undefined}><i style={{ transform: `scaleX(${(pct ?? 30) / 100})` }} /></div>
              </div>
            )
          })}
        </section>
      )}

      {conta && (
        <>
          {(nitro || boost) && (
            <div className="hud-niveis">
              {nitro && <Jornada key={`n${conta.id}`} chave={`dg-nivel-nitro-${conta.id}`} titulo={nomeNitro(conta) ?? 'Nitro'} desde={nitro} niveis={NIVEIS_NITRO} />}
              {boost && <Jornada key={`b${conta.id}`} chave={`dg-nivel-boost-${conta.id}`} titulo="Boost de servidor" desde={boost} niveis={NIVEIS_BOOST} />}
            </div>
          )}
          <Presenca contaId={conta.id} />
          <Ficha key={`f${conta.id}`} conta={conta} />
        </>
      )}
    </div>
  )
}
