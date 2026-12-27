import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Check, Copy, Eye, EyeOff, Globe, Monitor, RefreshCw, Smartphone } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api-client'
import { progressoNivel, type Nivel } from '@/lib/niveis'
import { useTokens } from '@/hooks/use-tokens'
import type { TokenInfo } from '@/types/discord'
import { Emblema } from './emblema'
import { Aviso, Escolhas, Painel } from './kit'

/** Blocos da conta conectada, mostrados no Início. */

/** Busca de novo no Discord os dados da conta conectada. */
function useAtualizarConta() {
  const { refetch } = useTokens()
  const [atualizando, setAtualizando] = useState(false)
  const [erro, setErro] = useState('')
  const atualizar = async () => {
    setAtualizando(true)
    setErro('')
    try {
      await api.refreshProfile()
      await refetch()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não deu para atualizar')
    }
    setAtualizando(false)
  }
  return { atualizando, erro, atualizar }
}

const NITRO: Record<number, string> = { 1: 'Nitro Classic', 2: 'Nitro', 3: 'Nitro Basic' }
export const nomeNitro = (c: TokenInfo) => NITRO[c.profileData?.premiumType ?? c.user?.premium_type ?? 0] ?? null

const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '')

function haQuantoTempo(iso: string): string {
  const inicio = new Date(iso)
  const hoje = new Date()
  let meses = (hoje.getFullYear() - inicio.getFullYear()) * 12 + hoje.getMonth() - inicio.getMonth()
  if (hoje.getDate() < inicio.getDate()) meses--
  if (meses < 1) {
    const dias = Math.max(0, Math.floor((hoje.getTime() - inicio.getTime()) / 86_400_000))
    return dias === 0 ? 'menos de 1 dia' : `${dias} ${dias === 1 ? 'dia' : 'dias'}`
  }
  const anos = Math.floor(meses / 12)
  const resto = meses % 12
  return [anos && `${anos} ${anos === 1 ? 'ano' : 'anos'}`, resto && `${resto} ${resto === 1 ? 'mês' : 'meses'}`].filter(Boolean).join(' e ')
}

const STATUS = [
  { id: 'online', titulo: 'Online', icone: <i className="hud-ponto" style={{ background: '#23a55a' }} /> },
  { id: 'idle', titulo: 'Ausente', icone: <i className="hud-ponto" style={{ background: '#f0b232' }} /> },
  { id: 'dnd', titulo: 'Não perturbe', icone: <i className="hud-ponto" style={{ background: '#f23f43' }} /> },
  { id: 'invisible', titulo: 'Invisível', icone: <i className="hud-ponto" style={{ background: '#80848e' }} /> },
]
const PLATAFORMAS = [
  { id: 'desktop', titulo: 'Desktop', icone: <Monitor size={15} /> },
  { id: 'web', titulo: 'Web', icone: <Globe size={15} /> },
  { id: 'mobile', titulo: 'Celular', icone: <Smartphone size={15} /> },
]

export function Presenca({ contaId }: { contaId: string }) {
  const [estado, setEstado] = useState({ status: 'online', platform: 'desktop' })
  const [mudando, setMudando] = useState(false)

  useEffect(() => {
    api.getAccountStatus().then((r) => { if (r.data) setEstado(r.data) }).catch(() => {})
  }, [contaId])

  const mudar = async (parte: { status?: string; platform?: string }) => {
    setMudando(true)
    try {
      const r = await api.setAccountStatus(parte)
      if (r.data) setEstado(r.data as typeof estado)
    } catch { /* fica como estava */ }
    setMudando(false)
  }

  return (
    <Painel titulo="Como você aparece" descricao="Muda na hora o que os outros veem no Discord">
      <div className="hud-perfil-presenca">
        <Escolhas rotulo="Status" valor={estado.status} onChange={(status) => mudar({ status })} opcoes={STATUS} desativado={mudando} />
        <Escolhas rotulo="Plataforma" valor={estado.platform} onChange={(platform) => mudar({ platform })} opcoes={PLATAFORMAS} desativado={mudando} />
      </div>
    </Painel>
  )
}

/** Avisa uma única vez quando a conta passou de nível desde a última visita. */
function useSubiu(chave: string, feitos: number) {
  const [subiu] = useState(() => {
    const antes = localStorage.getItem(chave)
    return antes !== null && feitos > Number(antes)
  })
  useEffect(() => { localStorage.setItem(chave, String(feitos)) }, [chave, feitos])
  return subiu
}

export function Jornada({ titulo, desde, niveis, chave }: { titulo: string; desde: string; niveis: Nivel[]; chave: string }) {
  const n = progressoNivel(desde, niveis)
  const subiu = useSubiu(chave, n.feitos)
  const alvo = n.proximo ?? n.atual!
  const trilha = n.proximo ? (n.feitos + n.progresso - 0.5) / niveis.length : (niveis.length - 0.5) / niveis.length
  const dia = (d: Date) => d.toLocaleDateString('pt-BR')

  return (
    <Painel className="hud-nivel" titulo={titulo} descricao={`Há ${haQuantoTempo(desde)}, desde ${dia(new Date(desde))}`}>
      <div className="hud-nivel-destaque" data-subiu={subiu || undefined} style={{ '--cor': (subiu && n.atual ? n.atual : alvo).cor } as CSSProperties}>
        <div className="hud-nivel-anel">
          <svg viewBox="0 0 104 104" aria-hidden="true">
            <circle cx="52" cy="52" r="47" />
            <circle cx="52" cy="52" r="47" pathLength={100} strokeDasharray={`${Math.max(1, n.progresso * 100)} 100`} />
          </svg>
          <Emblema url={(subiu && n.atual ? n.atual : alvo).img} />
        </div>
        <div>
          <small>{subiu ? 'Nível novo' : n.proximo ? 'Próximo nível' : 'Nível máximo'}</small>
          <strong>{(subiu && n.atual ? n.atual : alvo).nome}</strong>
          {n.quando && <p>{subiu ? `${alvo.nome} em ${dia(n.quando)}` : <>{n.faltam === 1 ? 'Falta 1 dia' : `Faltam ${n.faltam} dias`}, em {dia(n.quando)}</>}</p>}
        </div>
      </div>
      <ol className="hud-jornada" style={{ '--trilha': Math.max(0, trilha) } as CSSProperties}>
        {niveis.map((nivel, i) => (
          <li key={nivel.nome} data-estado={i < n.feitos ? 'feito' : i === n.feitos ? 'proximo' : 'futuro'}
            title={`${nivel.nome}: ${i < n.feitos ? 'desde' : 'em'} ${dia(n.datas[i])}`} style={{ '--cor': nivel.cor, '--i': i } as CSSProperties}>
            <span><Emblema url={nivel.img} /></span>
            <small>{nivel.nome}</small>
          </li>
        ))}
      </ol>
    </Painel>
  )
}

function Dado({ rotulo, children, extra }: { rotulo: string; children: ReactNode; extra?: ReactNode }) {
  return <div><dt>{rotulo}</dt><dd>{children}{extra && <small>{extra}</small>}</dd></div>
}

function Copiar({ texto }: { texto: string }) {
  const [copiado, setCopiado] = useState(false)
  return (
    <button type="button" className="hud-icone-botao" aria-label="Copiar" title="Copiar" onClick={() => {
      navigator.clipboard.writeText(texto)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 1500)
    }}>
      {copiado ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
    </button>
  )
}

/** Fica escondido até a pessoa pedir para ver. */
function Sigilo({ valor, escondido, nome }: { valor: string; escondido: string; nome: string }) {
  const [visivel, setVisivel] = useState(false)
  return (
    <>
      <span className="truncate">{visivel ? valor : escondido}</span>
      <button type="button" className="hud-icone-botao" onClick={() => setVisivel(!visivel)} aria-label={`${visivel ? 'Esconder' : 'Mostrar'} ${nome}`}>
        {visivel ? <EyeOff size={14} /> : <Eye size={14} />}
      </button>
    </>
  )
}

function esconderEmail(email: string): string {
  const [local, dominio] = email.split('@')
  return dominio ? `${local.slice(0, 2)}${'•'.repeat(Math.max(local.length - 2, 3))}@${dominio}` : '••••••'
}

function esconderTelefone(telefone: string): string {
  const digitos = telefone.replace(/\D/g, '')
  return digitos.length <= 4 ? '••••' : '•'.repeat(digitos.length - 4) + digitos.slice(-4)
}

export function Ficha({ conta }: { conta: TokenInfo }) {
  const { atualizando, erro, atualizar } = useAtualizarConta()
  const { user, profileData, addedAt } = conta
  if (!user) return null
  const criada = profileData?.createdAt
  return (
    <Painel titulo="Dados da conta" descricao={profileData?.cachedAt ? `Atualizados em ${dataHora(profileData.cachedAt)}` : undefined}
      acoes={<Button variant="outline" onClick={atualizar} disabled={atualizando}><RefreshCw size={15} className={atualizando ? 'animate-spin' : undefined} />Atualizar</Button>}>
      {erro && <Aviso tom="erro">{erro}</Aviso>}
      <dl className="hud-ficha">
        <Dado rotulo="ID"><code>{user.id}</code><Copiar texto={user.id} /></Dado>
        <Dado rotulo="Usuário">{user.username}<Copiar texto={user.username} /></Dado>
        {criada && <Dado rotulo="Conta criada" extra={`Há ${haQuantoTempo(criada)}`}>{dataHora(criada)}</Dado>}
        <Dado rotulo="Adicionada ao app" extra={`Há ${haQuantoTempo(addedAt)}`}>{dataHora(addedAt)}</Dado>
        {user.mfa_enabled !== undefined && <Dado rotulo="Verificação em duas etapas"><b data-tom={user.mfa_enabled ? 'success' : 'warn'}>{user.mfa_enabled ? 'Ativada' : 'Desativada'}</b></Dado>}
        {user.email && (
          <Dado rotulo="E-mail" extra={user.verified === undefined ? undefined : user.verified ? 'Verificado' : 'Não verificado'}>
            <Sigilo valor={user.email} escondido={esconderEmail(user.email)} nome="e-mail" /><Copiar texto={user.email} />
          </Dado>
        )}
        {user.phone && <Dado rotulo="Telefone"><Sigilo valor={user.phone} escondido={esconderTelefone(user.phone)} nome="telefone" /></Dado>}
      </dl>
    </Painel>
  )
}
