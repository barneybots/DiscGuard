import { Link, useLocation } from 'react-router-dom'
import { Check, Minus, Pause, Search, Square, X } from 'lucide-react'
import { mapaRotas } from '@/components/layout/navegacao-superior'
import { useTokens } from '@/hooks/use-tokens'
import { nomeFerramenta, porcentagem, ROTAS_FERRAMENTAS, useHud } from '@/lib/hud-store'

const abrirBusca = () => window.dispatchEvent(new Event('open-command-palette'))

function trilha(caminho: string) {
  const partes = caminho.split('/').filter(Boolean)
  const itens: Array<{ titulo: string; href: string }> = []
  let href = ''
  partes.forEach((p, i) => {
    href += `/${p}`
    const usuario = partes[0] === 'monitoramento' && partes[1] === 'u'
    if (usuario && i === 1) return
    itens.push({ titulo: usuario && i === 2 ? 'Usuário' : mapaRotas[p] || p, href })
  })
  return itens.length ? itens : [{ titulo: 'Visão Geral', href: '/' }]
}

export function Topo() {
  const caminho = useLocation().pathname
  const itens = trilha(caminho)
  const atual = itens[itens.length - 1]

  return (
    <header className="hud-topo">
      <div className="hud-titulo">
        {itens.slice(0, -1).map((i) => <Link key={i.href} to={i.href}>{i.titulo}</Link>)}
        <h1 key={atual.href} title={atual.titulo}>{atual.titulo}</h1>
      </div>
      <Capsula />
      <div className="hud-topo-direita">
        <Conexao />
        {window.electronAPI && (
          <div className="hud-janela" role="group" aria-label="Controles da janela">
            <button type="button" onClick={() => window.electronAPI?.window.minimize()} aria-label="Minimizar janela" title="Minimizar"><Minus size={14} /></button>
            <button type="button" onClick={() => window.electronAPI?.window.maximize()} aria-label="Maximizar ou restaurar janela" title="Maximizar ou restaurar"><Square size={11} /></button>
            <button type="button" data-fechar onClick={() => window.electronAPI?.window.close()} aria-label="Fechar janela" title="Fechar"><X size={14} /></button>
          </div>
        )}
      </div>
    </header>
  )
}

/** Parada, é a busca. Com tarefa rodando, vira o painel de progresso. No fim, mostra o resultado. */
function Capsula() {
  const { tarefas, resultado } = useHud()
  const tarefa = tarefas.find((t) => !t.pausada) ?? tarefas[0]

  if (resultado) {
    return (
      <div className="hud-capsula hud-vidro" data-modo="resultado" data-tom={resultado.tom} role="status">
        <span className="hud-selo">{resultado.tom === 'success' ? <Check size={14} strokeWidth={3} /> : <X size={14} strokeWidth={3} />}</span>
        <span className="hud-capsula-texto"><strong>{resultado.titulo}</strong><small title={resultado.detalhe}>{resultado.detalhe}</small></span>
      </div>
    )
  }

  if (tarefa) {
    const pct = porcentagem(tarefa)
    return (
      <div className="hud-capsula hud-vidro" data-modo="tarefa" data-pausada={tarefa.pausada || undefined}>
        <Link to={ROTAS_FERRAMENTAS[tarefa.tool] ?? '/tasks'} className="hud-capsula-tarefa" title="Abrir a ferramenta">
          <svg className="hud-anel" viewBox="0 0 28 28" data-indefinido={pct === null || undefined} aria-hidden="true">
            <circle cx="14" cy="14" r="11" />
            <circle cx="14" cy="14" r="11" pathLength={100} strokeDasharray={`${pct ?? 28} 100`} />
          </svg>
          <span className="hud-capsula-texto">
            <strong>{nomeFerramenta(tarefa.tool)}{tarefas.length > 1 && ` +${tarefas.length - 1}`}</strong>
            <small>{tarefa.pausada ? 'Pausada' : tarefa.alvo ? `Em ${tarefa.alvo}` : tarefa.mensagem || 'Em andamento'}</small>
          </span>
          <span className="hud-capsula-numero">
            {tarefa.pausada ? <Pause size={14} /> : pct === null ? (tarefa.progress > 0 ? tarefa.progress.toLocaleString('pt-BR') : '') : `${pct}%`}
          </span>
        </Link>
        <button type="button" onClick={abrirBusca} aria-label="Buscar páginas e ações" title="Buscar (Ctrl+K)"><Search size={14} /></button>
      </div>
    )
  }

  return (
    <button type="button" className="hud-capsula hud-vidro" data-modo="busca" onClick={abrirBusca} aria-keyshortcuts="Control+k Meta+k">
      <Search size={14} />
      <span>Buscar ferramenta</span>
      <kbd>Ctrl K</kbd>
    </button>
  )
}

function Conexao() {
  const { conectado } = useHud()
  const { activeToken, tokens, connecting } = useTokens()
  const conta = activeToken ?? tokens[0]
  const [tom, texto] = !conectado
    ? ['error', 'Painel offline'] as const
    : connecting || conta?.status === 'checking'
      ? ['warn', 'Conectando'] as const
      : !conta
        ? ['warn', 'Sem conta'] as const
        : conta.status === 'valid'
          ? ['success', 'Conectada'] as const
          : ['error', 'Conta inválida'] as const

  return <div className="hud-conexao" data-tom={tom} role="status"><i aria-hidden="true" />{texto}</div>
}
