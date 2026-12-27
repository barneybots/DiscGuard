import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, User } from 'lucide-react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Disco } from './disco'
import { secoesMenu } from '@/components/layout/menu'
import { useTokens } from '@/hooks/use-tokens'
import { api } from '@/lib/api-client'
import { formatarDuracao, nomeConta, nomeFerramenta, porcentagem, useHud, type HudTom } from '@/lib/hud-store'
import { NIVEIS_BOOST, NIVEIS_NITRO, progressoNivel, type Nivel } from '@/lib/niveis'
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

/** Número que corre do valor anterior até o novo. */
function Numero({ valor, formatar = (n) => n.toLocaleString('pt-BR') }: { valor: number; formatar?: (n: number) => string }) {
  const [visivel, setVisivel] = useState(0)
  const atual = useRef(0)
  useEffect(() => {
    const de = atual.current
    if (de === valor) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      atual.current = valor
      setVisivel(valor)
      return
    }
    const inicio = performance.now()
    let quadro = requestAnimationFrame(function passo(t) {
      const p = Math.min(1, Math.max(0, (t - inicio) / 900))
      atual.current = Math.round(de + (valor - de) * (1 - (1 - p) ** 4))
      setVisivel(atual.current)
      if (p < 1) quadro = requestAnimationFrame(passo)
    })
    return () => cancelAnimationFrame(quadro)
  }, [valor])
  return <>{formatar(visivel)}</>
}

/** Núcleo: a conta no centro; os anéis mostram o progresso e a cor mostra o estado. */
function Nucleo() {
  const { fase, tarefas, resultado, pulso } = useHud()
  const { activeToken, tokens } = useTokens()
  const conta = activeToken ?? tokens[0]
  const tarefa = tarefas.find((t) => !t.pausada) ?? tarefas[0]
  const pct = tarefa ? porcentagem(tarefa) : null
  const preenchido = fase === 'success' ? 100 : pct ?? 0
  const usuario = conta?.user?.username
  const nome = conta && nomeConta(conta)

  const [titulo, detalhe] = resultado
    ? [resultado.titulo, resultado.detalhe]
    : tarefa
      ? [tarefa.pausada ? 'Pausada' : pct === null ? 'Em andamento' : `${pct}%`, nomeFerramenta(tarefa.tool)]
      : fase === 'offline'
        ? ['Painel offline', 'Tentando reconectar']
        : [nome ?? 'Nenhuma conta', !conta ? 'Adicione uma conta no trilho ao lado' : usuario && nome !== usuario ? `@${usuario}` : 'Pronto para uso']

  return (
    <section className="hud-nucleo" data-fase={fase} data-indefinido={(tarefa && pct === null) || undefined} aria-label="Estado atual">
      <Disco preenchido={preenchido} pulso={pulso}>
          {conta ? (
            <Avatar className="h-full w-full">
              <AvatarImage src={conta.avatarUrl} alt="" />
              <AvatarFallback className="text-3xl">{conta.label.charAt(0).toUpperCase()}</AvatarFallback>
            </Avatar>
          ) : <User size={44} />}
      </Disco>
      <div key={resultado ? 'r' : tarefa ? tarefa.id : fase} className="hud-nucleo-texto" role="status">
        <strong>{titulo}</strong>
        <span title={detalhe}>{detalhe}</span>
      </div>
    </section>
  )
}

function Assinatura({ nome, desde, niveis }: { nome: string; desde: string; niveis: Nivel[] }) {
  const n = progressoNivel(desde, niveis)
  return (
    <div className="hud-assinatura">
      <div><span>{nome}</span><small>{n.proximo ? `${n.faltam} ${n.faltam === 1 ? 'dia' : 'dias'} para ${n.proximo.nome}` : 'Nível máximo'}</small></div>
      <div className="hud-barra"><i style={{ transform: `scaleX(${n.progresso})` }} /></div>
    </div>
  )
}

export function VisaoHud() {
  const { eventos, concluidas, conectado, tarefas } = useHud()
  const { activeToken } = useTokens()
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

  const nitro = activeToken?.profileData?.premiumSince
  const boost = activeToken?.profileData?.premiumGuildSince

  return (
    <div className="hud-visao">
      <div className="hud-visao-topo">
        <section className="hud-painel hud-numeros" aria-label="Totais">
          <dl>
            <div><dt>Mensagens apagadas</dt><dd><Numero valor={analytics?.totalMessagesDeleted ?? 0} /></dd></div>
            <div><dt>Ações feitas</dt><dd><Numero valor={(analytics?.totalCleanups ?? 0) + acoes.length} /></dd></div>
            <div><dt>Tempo economizado</dt><dd><Numero valor={tempo} formatar={formatarDuracao} /></dd></div>
          </dl>
          {(nitro || boost) && (
            <div className="hud-assinaturas">
              {nitro && <Assinatura nome="Nitro" desde={nitro} niveis={NIVEIS_NITRO} />}
              {boost && <Assinatura nome="Boost" desde={boost} niveis={NIVEIS_BOOST} />}
            </div>
          )}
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

      <nav className="hud-modulos" aria-label="Ferramentas">
        {secoesMenu.filter((s) => s.titulo !== 'Geral' && s.titulo !== 'Sistema').map((s) => (
          <section key={s.titulo} className="hud-painel hud-modulo">
            <h2>{s.icone}{s.titulo}</h2>
            <ul>
              {s.itens.map((i) => <li key={i.href}><Link to={i.href}>{i.titulo}</Link></li>)}
            </ul>
          </section>
        ))}
      </nav>
    </div>
  )
}
