import { useState } from 'react'
import { ArrowRight, Loader2, Plus } from 'lucide-react'
import { AddAccountModal } from '@/components/layout/add-account-modal'
import { BarraJanela } from '@/components/layout/onboarding'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { useTokens } from '@/hooks/use-tokens'
import { transicao, usePonteiro } from '@/lib/efeitos'
import { nomeConta } from '@/lib/hud-store'
import type { TokenInfo } from '@/types/discord'
import { Disco } from './disco'
import { Emblema } from './emblema'
import { Aviso } from './kit'

const PROBLEMA: Partial<Record<TokenInfo['status'], string>> = {
  invalid: 'Não deu para verificar',
  'rate-limited': 'O Discord pediu para esperar',
}

/** Abertura do app: o escudo, um botão, e a escolha da conta. Nenhuma conta conecta antes disso. */
export function Entrada({ inicio = 'capa', onEntrar }: { inicio?: 'capa' | 'contas'; onEntrar: () => void }) {
  const { tokens, loading, erro, entrar, refetch } = useTokens()
  const [etapa, setEtapa] = useState(inicio)
  const [escolhida, setEscolhida] = useState<string | null>(null)
  const [falha, setFalha] = useState<{ id: string; texto: string } | null>(null)
  const [adicionando, setAdicionando] = useState(false)
  usePonteiro()

  const escolher = async (id: string, semConectar = false) => {
    setFalha(null)
    setEscolhida(id)
    try {
      await entrar(id, semConectar)
      transicao(onEntrar)
    } catch (e) {
      setEscolhida(null)
      setFalha({ id, texto: e instanceof Error ? e.message : 'Falha ao conectar' })
    }
  }

  return (
    <div className="hud-raiz hud-entrada" data-etapa={etapa}>
      <div className="hud-fundo" aria-hidden="true"><i /><i /><div className="theme-bg-overlay absolute inset-0" /></div>
      <BarraJanela />

      {etapa === 'capa' ? (
        <main className="hud-entrada-capa">
          <div className="hud-nucleo" data-fase="idle">
            <Disco preenchido={0}><img src="/icon.png" alt="" draggable={false} style={{ viewTransitionName: 'escudo' }} /></Disco>
          </div>
          <h1>DiscGuard</h1>
          <Button autoFocus size="lg" className="hud-entrada-botao" onClick={() => transicao(() => setEtapa('contas'))}>
            Entrar<ArrowRight size={18} />
          </Button>
        </main>
      ) : (
        <main className="hud-entrada-contas">
          <img src="/icon.png" alt="" draggable={false} style={{ viewTransitionName: 'escudo' }} />
          <h1>Qual conta você quer usar?</h1>
          {loading ? (
            <p className="hud-entrada-espera" role="status"><Loader2 size={18} className="animate-spin" />Conferindo suas contas</p>
          ) : (
            <ul data-escolhida={escolhida !== null || undefined}>
              {tokens.map((t, i) => {
                const nome = nomeConta(t)
                const usuario = t.user?.username
                const badges = t.profileData?.badges ?? t.badges ?? []
                const conectando = escolhida === t.id
                return (
                  <li key={t.id} data-escolhida={conectando || undefined} style={{ animationDelay: `${120 + i * 70}ms` }}>
                    <button type="button" className="hud-cartao" disabled={escolhida !== null} onClick={() => escolher(t.id)}>
                      <span className="hud-cartao-foto">
                        <Avatar className="h-full w-full" style={conectando ? { viewTransitionName: 'conta-ativa' } : undefined}>
                          <AvatarImage src={t.avatarUrl} alt="" />
                          <AvatarFallback className="text-2xl">{nome.charAt(0).toUpperCase()}</AvatarFallback>
                        </Avatar>
                      </span>
                      <strong>{nome}</strong>
                      <small role={conectando ? 'status' : undefined}>
                        {conectando ? 'Conectando' : PROBLEMA[t.status] ?? (usuario && usuario !== nome ? `@${usuario}` : 'Conta do Discord')}
                      </small>
                      <span className="hud-cartao-emblemas">{badges.slice(0, 6).map((b) => <Emblema key={b.name} url={b.url} nome={b.tooltip} />)}</span>
                    </button>
                  </li>
                )
              })}
              <li style={{ animationDelay: `${120 + tokens.length * 70}ms` }}>
                <button type="button" className="hud-cartao hud-cartao-nova" disabled={escolhida !== null} onClick={() => setAdicionando(true)}>
                  <span className="hud-cartao-foto"><Plus size={30} /></span>
                  <strong>Adicionar conta</strong>
                </button>
              </li>
            </ul>
          )}
          {erro && <Aviso tom="erro" acao={<Button size="sm" onClick={refetch}>Tentar de novo</Button>}>{erro}</Aviso>}
          {falha && (
            <Aviso tom="erro" acao={<>
              <Button size="sm" variant="ghost" onClick={() => escolher(falha.id, true)}>Abrir sem conectar</Button>
              <Button size="sm" onClick={() => escolher(falha.id)}>Tentar de novo</Button>
            </>}>{falha.texto}</Aviso>
          )}
        </main>
      )}

      <AddAccountModal open={adicionando} onClose={() => setAdicionando(false)} onAdded={() => refetch()} />
    </div>
  )
}
