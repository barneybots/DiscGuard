import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Check, Plus, Trash2 } from 'lucide-react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { secoesMenu, type SecaoMenu } from '@/components/layout/menu'
import { AddAccountModal } from '@/components/layout/add-account-modal'
import { usePonyTheme } from '@/hooks/use-pony-theme'
import { useTokens } from '@/hooks/use-tokens'
import { nomeConta } from '@/lib/hud-store'
import type { TokenInfo } from '@/types/discord'
import { cn } from '@/lib/utils'

const ROTULO_CURTO: Record<string, string> = { Monitoramento: 'Monitor' }
const CONTA = '__conta'

function secaoDaRota(caminho: string): SecaoMenu | undefined {
  return secoesMenu.find((s) => s.itens.some((i) => i.href === caminho))
    ?? secoesMenu.find((s) => s.itens.some((i) => i.href !== '/' && caminho.startsWith(`${i.href}/`)))
}

/** Trilho de categorias. Cada categoria abre um painel com as ferramentas dela. */
export function Trilho() {
  const caminho = useLocation().pathname
  const [aberto, setAberto] = useState<string | null>(null)
  const [adicionando, setAdicionando] = useState(false)
  const raiz = useRef<HTMLDivElement>(null)
  const { tokens, activeToken, refetch } = useTokens()

  const ponei = usePonyTheme()

  const ativa = secaoDaRota(caminho)
  const indice = ativa ? secoesMenu.indexOf(ativa) : -1
  const secaoAberta = secoesMenu.find((s) => s.titulo === aberto)
  const conta = activeToken ?? tokens[0]

  useEffect(() => setAberto(null), [caminho])

  useEffect(() => {
    if (!aberto) return
    const fora = (e: PointerEvent) => {
      if (!raiz.current?.contains(e.target as Node)) setAberto(null)
    }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberto(null) }
    window.addEventListener('pointerdown', fora)
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('pointerdown', fora)
      window.removeEventListener('keydown', esc)
    }
  }, [aberto])

  const alternar = (id: string) => setAberto((a) => (a === id ? null : id))
  // Com um painel já aberto, passar o mouse troca de categoria.
  const deslizar = (id: string) => setAberto((a) => (a && a !== CONTA ? id : a))

  return (
    <div ref={raiz}>
      <aside className="hud-trilho hud-vidro">
        <Link to="/" className="hud-logo" aria-label="DiscGuard, ir para a Visão Geral" title="Visão Geral">
          <img src="/icon.png" alt="" draggable={false} />
        </Link>

        <nav className="hud-trilho-nav" aria-label="Menu principal">
          {indice >= 0 && <span className="hud-trilho-marca" style={{ transform: `translateY(${indice * 100}%)` }} aria-hidden="true" />}
          {secoesMenu.map((s) => (
            <button
              key={s.titulo}
              type="button"
              className="hud-trilho-item"
              data-ativo={s === ativa || undefined}
              data-aberto={s.titulo === aberto || undefined}
              aria-expanded={s.titulo === aberto}
              onClick={() => alternar(s.titulo)}
              onPointerEnter={() => deslizar(s.titulo)}
            >
              {s.icone}
              <span>{ROTULO_CURTO[s.titulo] ?? s.titulo}</span>
            </button>
          ))}
        </nav>

        {ponei && (
          <Link to="/configuracoes?personalizar=ponei" className="hud-ponei" aria-label={`Tema de ${ponei.nome}. Trocar pônei`} title="Trocar pônei">
            <img src={ponei.imagem} alt="" draggable={false} />
          </Link>
        )}

        <button
          type="button"
          className="hud-conta"
          data-status={conta?.status ?? 'nenhuma'}
          aria-expanded={aberto === CONTA}
          aria-label={conta ? `Contas. Ativa: ${nomeConta(conta)}` : 'Adicionar conta'}
          title={conta ? nomeConta(conta) : 'Adicionar conta'}
          onClick={() => (conta ? alternar(CONTA) : setAdicionando(true))}
        >
          {conta ? (
            <Avatar className="h-10 w-10">
              <AvatarImage src={conta.avatarUrl} alt="" />
              <AvatarFallback>{conta.label.charAt(0).toUpperCase()}</AvatarFallback>
            </Avatar>
          ) : <Plus size={18} />}
        </button>
      </aside>

      {secaoAberta && (
        <section key={secaoAberta.titulo} className="hud-gaveta hud-vidro" aria-label={secaoAberta.titulo}>
          <h2>{secaoAberta.titulo}</h2>
          <ul>
            {secaoAberta.itens.map((item, i) => (
              <li key={item.href} style={{ animationDelay: `${i * 28}ms` }}>
                <Link
                  to={item.href}
                  className="hud-gaveta-link"
                  aria-current={caminho === item.href ? 'page' : undefined}
                  onClick={() => setAberto(null)}
                >
                  {item.icone}
                  <span>{item.titulo}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {aberto === CONTA && (
        <PainelContas
          onAdicionar={() => { setAberto(null); setAdicionando(true) }}
          onFechar={() => setAberto(null)}
        />
      )}

      <AddAccountModal open={adicionando} onClose={() => setAdicionando(false)} onAdded={() => refetch()} />
    </div>
  )
}

function PainelContas({ onAdicionar, onFechar }: { onAdicionar: () => void; onFechar: () => void }) {
  const { tokens, activeTokenId, switchAccount, connecting, switchCooldownRemaining, removeToken } = useTokens()
  const [confirmando, setConfirmando] = useState<string | null>(null)
  const espera = Math.ceil(switchCooldownRemaining / 1000)

  const trocar = async (t: TokenInfo) => {
    onFechar()
    try {
      await switchAccount(t.id)
      window.electronAPI?.notification.show({ title: 'DiscGuard', body: `Logado como ${nomeConta(t)}`, icon: t.avatarUrl || undefined })
    } catch (err) {
      const msg = err instanceof Error ? err.message : ''
      window.electronAPI?.notification.show({
        title: 'DiscGuard',
        body: msg.startsWith('Aguarde') ? msg : `Falha ao conectar em ${nomeConta(t)}`,
      })
    }
  }

  const remover = async (id: string) => {
    if (confirmando !== id) { setConfirmando(id); return }
    setConfirmando(null)
    await removeToken(id)
  }

  return (
    <section className="hud-gaveta hud-gaveta-contas hud-vidro" aria-label="Contas">
      <h2>Contas{espera > 0 && <small>troca em {espera}s</small>}</h2>
      <ul>
        {tokens.map((t, i) => {
          const atual = t.id === activeTokenId
          return (
            <li key={t.id} className="hud-conta-linha" style={{ animationDelay: `${i * 28}ms` }}>
              <button
                type="button"
                className="hud-gaveta-link"
                aria-current={atual || undefined}
                disabled={!atual && (connecting || espera > 0)}
                onClick={() => (atual ? onFechar() : trocar(t))}
              >
                <Avatar className="h-7 w-7">
                  <AvatarImage src={t.avatarUrl} alt="" />
                  <AvatarFallback>{t.label.charAt(0).toUpperCase()}</AvatarFallback>
                </Avatar>
                <span>{nomeConta(t)}</span>
                {atual && <Check size={14} />}
              </button>
              <button
                type="button"
                className={cn('hud-conta-remover', confirmando === t.id && 'confirmar')}
                onClick={() => remover(t.id)}
                onBlur={() => setConfirmando(null)}
                aria-label={confirmando === t.id ? `Confirmar remoção de ${nomeConta(t)}` : `Remover ${nomeConta(t)}`}
              >
                {confirmando === t.id ? 'Remover?' : <Trash2 size={14} />}
              </button>
            </li>
          )
        })}
      </ul>
      <button type="button" className="hud-gaveta-link" onClick={onAdicionar}>
        <Plus size={16} />
        <span>Adicionar conta</span>
      </button>
    </section>
  )
}
