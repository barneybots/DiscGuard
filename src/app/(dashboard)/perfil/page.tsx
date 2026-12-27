import { useEffect, useState, useCallback, type ReactNode } from "react"
import { NIVEIS_BOOST, NIVEIS_NITRO, progressoNivel, type Nivel } from "@/lib/niveis"
import { Button } from "@/components/ui/button"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { api } from "@/lib/api-client"
import { nomeConta } from "@/lib/hud-store"
import { Check, Copy, Eye, EyeOff, Globe, Monitor, RefreshCw, Smartphone, User } from "lucide-react"
import { Painel, Aviso, Escolhas, Vazio } from "@/components/hud/kit"
import type { DiscordUser, Badge, CachedProfile } from "@/types/discord"

interface ProfileResponse {
  user: DiscordUser
  avatarUrl: string | null
  badges: Badge[]
  profileData: CachedProfile | null
  tokenId: string
  label: string
  addedAt: string
}

function formatDate(iso: string): string {
  const d = new Date(iso)
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
}

function formatRelative(iso: string): string {
  const now = Date.now()
  const then = new Date(iso).getTime()
  const diff = now - then
  const days = Math.floor(diff / 86400000)
  if (days === 0) return "Hoje"
  if (days === 1) return "Ontem"
  if (days < 30) return `${days} dias atrás`
  const months = Math.floor(days / 30)
  if (months < 12) return `${months} ${months === 1 ? "mês" : "meses"} atrás`
  const years = Math.floor(months / 12)
  return `${years} ${years === 1 ? "ano" : "anos"} atrás`
}

function formatDuration(startIso: string): string {
  const now = new Date()
  const start = new Date(startIso)
  const diffMs = now.getTime() - start.getTime()
  const days = Math.floor(diffMs / 86400000)
  const years = Math.floor(days / 365)
  const months = Math.floor((days % 365) / 30)
  const remainDays = days - years * 365 - months * 30
  const parts: string[] = []
  if (years > 0) parts.push(`${years} ano${years > 1 ? "s" : ""}`)
  if (months > 0) parts.push(`${months} mês${months > 1 ? "es" : ""}`)
  if (remainDays > 0 && years === 0) parts.push(`${remainDays} dia${remainDays > 1 ? "s" : ""}`)
  if (parts.length > 1) return parts.slice(0, -1).join(", ") + " e " + parts[parts.length - 1]
  return parts[0] || "Menos de 1 dia"
}

function getPremiumLabel(premiumType: number): string | null {
  switch (premiumType) {
    case 1: return "Nitro Classic"
    case 2: return "Nitro"
    case 3: return "Nitro Basic"
    default: return null
  }
}

const STATUS = [
  { id: "online", titulo: "Online", icone: <i className="hud-ponto" style={{ background: "#23a55a" }} /> },
  { id: "idle", titulo: "Ausente", icone: <i className="hud-ponto" style={{ background: "#f0b232" }} /> },
  { id: "dnd", titulo: "Não perturbe", icone: <i className="hud-ponto" style={{ background: "#f23f43" }} /> },
  { id: "invisible", titulo: "Invisível", icone: <i className="hud-ponto" style={{ background: "#80848e" }} /> },
]
const PLATAFORMAS = [
  { id: "desktop", titulo: "Desktop", icone: <Monitor size={15} /> },
  { id: "web", titulo: "Web", icone: <Globe size={15} /> },
  { id: "mobile", titulo: "Celular", icone: <Smartphone size={15} /> },
]

function Jornada({ titulo, desde, niveis }: { titulo: string; desde: string; niveis: Nivel[] }) {
  const n = progressoNivel(desde, niveis)
  return (
    <Painel titulo={titulo} descricao={`Há ${formatDuration(desde)}, desde ${formatDate(desde)}`}>
      <ol className="hud-jornada">
        {niveis.map((lvl) => (
          <li key={lvl.nome} data-feito={n.dias >= lvl.dias || undefined} data-atual={lvl === n.atual || undefined} title={`${lvl.nome}: ${Math.round(lvl.dias)} dias`}>
            <img src={lvl.img} alt="" />
            <span>{lvl.nome}</span>
          </li>
        ))}
      </ol>
      <div className="hud-assinatura">
        <div>
          <span>{n.proximo ? `Próximo: ${n.proximo.nome}` : "Nível máximo"}</span>
          {n.quando && <small>{n.faltam} {n.faltam === 1 ? "dia" : "dias"}, em {n.quando.toLocaleDateString("pt-BR")}</small>}
        </div>
        <div className="hud-barra"><i style={{ transform: `scaleX(${n.progresso})` }} /></div>
      </div>
    </Painel>
  )
}

function Dado({ rotulo, children, extra }: { rotulo: string; children: ReactNode; extra?: ReactNode }) {
  return (
    <div>
      <dt>{rotulo}</dt>
      <dd>{children}{extra && <small>{extra}</small>}</dd>
    </div>
  )
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      onClick={() => {
        navigator.clipboard.writeText(text)
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      }}
      className="hud-icone-botao"
      aria-label="Copiar"
      title="Copiar"
    >
      {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
    </button>
  )
}

function obfuscarEmail(email: string): string {
  const [local, dominio] = email.split("@")
  if (!dominio) return "••••••"
  const visivel = local.slice(0, 2)
  return `${visivel}${"•".repeat(Math.max(local.length - 2, 3))}@${dominio}`
}

function obfuscarTelefone(phone: string): string {
  const digitos = phone.replace(/\D/g, "")
  if (digitos.length <= 4) return "••••"
  return "•".repeat(digitos.length - 4) + digitos.slice(-4)
}

export default function PaginaPerfil() {
  const [profile, setProfile] = useState<ProfileResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState("")
  const [mostrarEmail, setMostrarEmail] = useState(false)
  const [mostrarTelefone, setMostrarTelefone] = useState(false)
  const [accountStatus, setAccountStatus] = useState<{ status: string; platform: string }>({ status: 'online', platform: 'desktop' })
  const [changingStatus, setChangingStatus] = useState(false)
  const [changingPlatform, setChangingPlatform] = useState(false)

  const fetchProfile = useCallback(async () => {
    try {
      const res = await api.getProfile()
      setProfile(res.data as ProfileResponse)
      setError("")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao carregar perfil")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchProfile() }, [fetchProfile])

  useEffect(() => {
    api.getAccountStatus().then((res) => {
      if (res.data) setAccountStatus({ status: (res.data as any).status, platform: (res.data as any).platform })
    }).catch(() => {})
  }, [])

  const handleStatusChange = async (status: string) => {
    setChangingStatus(true)
    try {
      const res = await api.setAccountStatus({ status })
      if (res.data) setAccountStatus({ status: (res.data as any).status, platform: (res.data as any).platform })
    } catch {}
    setChangingStatus(false)
  }

  const handlePlatformChange = async (platform: string) => {
    setChangingPlatform(true)
    try {
      const res = await api.setAccountStatus({ platform })
      if (res.data) setAccountStatus({ status: (res.data as any).status, platform: (res.data as any).platform })
    } catch {}
    setChangingPlatform(false)
  }

  const handleRefresh = async () => {
    setRefreshing(true)
    try {
      const res = await api.refreshProfile()
      setProfile(res.data as ProfileResponse)
    } catch {}
    setRefreshing(false)
  }

  if (loading) {
    return <Vazio icone={User} titulo="Carregando perfil" />
  }

  if (error || !profile) {
    return <Aviso tom="erro">{error || "Nenhuma conta selecionada"}</Aviso>
  }

  const { user, avatarUrl, badges, profileData } = profile
  const displayName = nomeConta({ user })
  const premiumLabel = getPremiumLabel(profileData?.premiumType ?? user.premium_type ?? 0)
  const createdAt = profileData?.createdAt || null
  const premiumSince = profileData?.premiumSince || null
  const boostSince = profileData?.premiumGuildSince || null
  const cachedAt = profileData?.cachedAt || null
  const bannerColor = user.accent_color ? `#${user.accent_color.toString(16).padStart(6, "0")}` : null
  const bannerUrl = user.banner && user.id
    ? `https://cdn.discordapp.com/banners/${user.id}/${user.banner}.${user.banner.startsWith("a_") ? "gif" : "png"}?size=600`
    : null

  return (
    <div className="hud-tela">
      <Painel className="hud-perfil">
        <div className="hud-perfil-capa" style={{ background: bannerUrl ? `url(${bannerUrl}) center/cover` : bannerColor ?? undefined }} />
        <div className="hud-perfil-linha">
          <Avatar className="hud-perfil-foto">
            <AvatarImage src={avatarUrl || undefined} alt="" />
            <AvatarFallback className="text-3xl">{displayName.charAt(0).toUpperCase()}</AvatarFallback>
          </Avatar>
          <div className="hud-perfil-nome">
            <h2>{displayName}</h2>
            <p>@{user.username}</p>
          </div>
          <div className="hud-perfil-emblemas">
            {badges.map((b) => <img key={b.name} src={b.url} alt={b.tooltip} title={b.tooltip} />)}
          </div>
          <Button variant="outline" onClick={handleRefresh} disabled={refreshing}>
            <RefreshCw size={15} className={refreshing ? "animate-spin" : undefined} />
            Atualizar
          </Button>
        </div>
      </Painel>

      <Painel titulo="Como você aparece" descricao="Muda na hora o que os outros veem no Discord">
        <div className="hud-perfil-presenca">
          <Escolhas rotulo="Status" valor={accountStatus.status} onChange={handleStatusChange} opcoes={STATUS} desativado={changingStatus} />
          <Escolhas rotulo="Plataforma" valor={accountStatus.platform} onChange={handlePlatformChange} opcoes={PLATAFORMAS} desativado={changingPlatform} />
        </div>
      </Painel>

      {(premiumSince && premiumLabel || boostSince) && (
        <div className="hud-colunas">
          {premiumSince && premiumLabel && <Jornada titulo={premiumLabel} desde={premiumSince} niveis={NIVEIS_NITRO} />}
          {boostSince && <Jornada titulo="Boost de servidor" desde={boostSince} niveis={NIVEIS_BOOST} />}
        </div>
      )}

      <Painel titulo="Dados da conta" descricao={cachedAt ? `Atualizados em ${formatDate(cachedAt)}` : undefined}>
        <dl className="hud-ficha">
          <Dado rotulo="ID"><code>{user.id}</code><CopyButton text={user.id} /></Dado>
          <Dado rotulo="Usuário">{user.username}<CopyButton text={user.username} /></Dado>
          {createdAt && <Dado rotulo="Conta criada" extra={`Há ${formatDuration(createdAt)}`}>{formatDate(createdAt)}</Dado>}
          <Dado rotulo="Adicionada ao app" extra={formatRelative(profile.addedAt)}>{formatDate(profile.addedAt)}</Dado>
          {user.mfa_enabled !== undefined && <Dado rotulo="Verificação em duas etapas"><b data-tom={user.mfa_enabled ? "success" : "warn"}>{user.mfa_enabled ? "Ativada" : "Desativada"}</b></Dado>}
          {user.email && (
            <Dado rotulo="E-mail" extra={user.verified === undefined ? undefined : user.verified ? "Verificado" : "Não verificado"}>
              <span className="truncate">{mostrarEmail ? user.email : obfuscarEmail(user.email)}</span>
              <button className="hud-icone-botao" onClick={() => setMostrarEmail(!mostrarEmail)} aria-label={mostrarEmail ? "Esconder e-mail" : "Mostrar e-mail"}>
                {mostrarEmail ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
              <CopyButton text={user.email} />
            </Dado>
          )}
          {user.phone && (
            <Dado rotulo="Telefone">
              {mostrarTelefone ? user.phone : obfuscarTelefone(user.phone)}
              <button className="hud-icone-botao" onClick={() => setMostrarTelefone(!mostrarTelefone)} aria-label={mostrarTelefone ? "Esconder telefone" : "Mostrar telefone"}>
                {mostrarTelefone ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </Dado>
          )}
        </dl>
      </Painel>
    </div>
  )
}
